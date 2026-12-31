"""Streaming PCM and synchronized facial cues.

Local mode uses the offline speech worker. The separately configured
Fish Audio provider accepts inline prosody tags in cloud mode.

Yields a uniform event stream for the WebSocket client:
    {"type": "header", "sample_rate": 24000, "engine": "fish-audio", "emotion": ...}
    {"type": "chunk",  "data": bytes, "energy": [0.0..1.0, ...]}
    {"type": "end"}
"""
from __future__ import annotations

import base64
from contextlib import aclosing
import logging
import re
from typing import AsyncIterator

import httpx
import numpy as np

from .config import settings

log = logging.getLogger("feeling.tts")

FRAME_SECONDS = 0.04  # 40 ms mouth-energy frames for the avatar's lips

# Base speaking speed per emotion (Fish Audio prosody.speed: 0.5 ~ 2.0)
SPEED_BY_EMOTION: dict[str, float] = {
    "calm": 0.96,
    "warm": 0.95,
    "sad": 0.88,
    "hurt": 0.90,
    "tired": 0.86,
    "anxious": 0.91,
    "angry": 1.02,
    "happy": 1.04,
    "surprise": 1.02,
}

# Inline emotion/prosody tags for Fish Audio s2-pro / s3-pro
STYLE_TAGS: dict[str, str] = {
    "gentle": "[gentle]",
    "whisper": "[whisper]",
    "warm": "[warm]",
    "sigh": "[sigh]",
    "firm": "[confident]",
    "cheerful": "[happy]",
    "neutral": "",
}

EMOTION_FALLBACK_TAGS: dict[str, str] = {
    "sad": "[sad]",
    "hurt": "[soft]",
    "anxious": "[calm]",
    "angry": "[angry]",
    "happy": "[happy]",
    "tired": "[sigh]",
    "warm": "[warm]",
    "surprise": "[surprised]",
    "calm": "",
}

# Clean markdown or stray symbols that shouldn't be spoken aloud
_MARKDOWN_RE = re.compile(r"[*_`#~>]+")


def clean_speech_text(text: str) -> str:
    text = _MARKDOWN_RE.sub("", text or "")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def build_fish_text(text: str, emotion: str, intensity: float, voice_style: str = "neutral") -> str:
    """Annotate text with Fish Audio inline emotion cues when appropriate."""
    cleaned = clean_speech_text(text)
    if not cleaned:
        return ""
    tag = STYLE_TAGS.get(voice_style, "")
    if not tag and intensity >= 0.45:
        tag = EMOTION_FALLBACK_TAGS.get(emotion, "")
    # Only S2/S3 models use [bracket] tags; legacy s1 uses (parens)
    if tag and settings.fish_model.lower().startswith("s1"):
        tag = "(" + tag.strip("[]") + ")"
    return f"{tag} {cleaned}".strip() if tag else cleaned


def compute_speed(emotion: str, intensity: float, persona_voice: dict | None = None) -> float:
    base = SPEED_BY_EMOTION.get(emotion, 0.96)
    bias = float((persona_voice or {}).get("speed_bias", 1.0))
    # Slightly slower when sadness/hurt/anxiety is intense
    delta = 0.0
    if emotion in {"sad", "hurt", "tired", "anxious"}:
        delta = -0.04 * max(0.0, min(1.0, intensity))
    elif emotion in {"happy", "angry"}:
        delta = 0.03 * max(0.0, min(1.0, intensity))
    return round(max(0.72, min(1.28, base * bias + delta)), 3)


def energy_frames_from_pcm16(pcm_bytes: bytes, sample_rate: int) -> list[float]:
    """Compute 40ms normalized RMS mouth-openness frames from raw Int16 PCM."""
    if len(pcm_bytes) < 2:
        return []
    even_len = len(pcm_bytes) - (len(pcm_bytes) % 2)
    samples = np.frombuffer(pcm_bytes[:even_len], dtype=np.int16).astype(np.float32) / 32768.0
    frame = int(sample_rate * FRAME_SECONDS)
    if frame < 1 or len(samples) < frame:
        if len(samples) == 0:
            return []
        rms = float(np.sqrt(np.mean(np.square(samples))))
        return [round(min(1.0, float(np.sqrt(rms)) * 3.8), 3)]
    padded = len(samples) // frame * frame
    frames = samples[:padded].reshape(-1, frame)
    rms = np.sqrt(np.mean(np.square(frames), axis=1))
    envelope = np.clip(np.sqrt(rms) * 3.8, 0.0, 1.0)
    return [round(float(v), 3) for v in envelope]


def is_configured() -> bool:
    if settings.local_mode:
        from .local_runtime import audio
        return bool(settings.tts_enabled and audio.installed)
    return bool(settings.tts_enabled and settings.fish_api_key)


async def local_chunks(text: str, cue: dict, persona: str, voice_id: str | None = None):
    from .local_runtime import voice_for, audio
    from .performance import instruction, pitch_track, voice_frames

    text = clean_speech_text(text)
    if not text:
        return
    # Keep analysis frames continuous even if a codec chunk ends mid-frame.
    buf = bytearray()
    size = 2 * 960
    care = bool(cue.get("care") or cue.get("rest"))
    packet = {"speaker": voice_for(persona, voice_id), "text": text, "tone": cue["tone"],
              "persona": persona, "care": care,
              "instruct": instruction(persona, cue["tone"], care=care)}

    def encode(pcm):
        energy, shapes = voice_frames(pcm, calibrated=True)
        return {"type": "chunk", "energy": energy, "visemes": shapes, "hz": pitch_track(pcm),
                "data": base64.b64encode(pcm).decode("ascii")}

    async with aclosing(audio.request("tts", **packet)) as stream:
        async for event in stream:
            if event["event"] == "pcm":
                buf.extend(base64.b64decode(event["data"]))
                take = len(buf) // size * size
                if take:
                    yield encode(buf[:take])
                    del buf[:take]
    if buf:
        yield encode(buf)


async def stream_fish_chunks(
    text: str,
    emotion: str = "calm",
    intensity: float = 0.5,
    voice_style: str = "neutral",
    persona_id: str = "cheng",
    persona_voice: dict | None = None,
) -> AsyncIterator[dict]:
    """Stream raw PCM16 chunks + lip-sync energy for a single utterance/sentence."""
    if not is_configured():
        return

    annotated = build_fish_text(text, emotion, intensity, voice_style)
    if not annotated:
        return

    sample_rate = settings.fish_sample_rate
    reference_id = settings.fish_voice_for(
        persona_id,
        fallback=str((persona_voice or {}).get("fish_reference_id", "")).strip(),
    )
    payload: dict = {
        "text": annotated,
        "format": "pcm",
        "sample_rate": sample_rate,
        "latency": "balanced",
        "prosody": {
            "speed": compute_speed(emotion, intensity, persona_voice),
            "volume": float((persona_voice or {}).get("volume_bias", 0.0)),
        },
    }
    if reference_id:
        payload["reference_id"] = reference_id

    headers = {
        "Authorization": f"Bearer {settings.fish_api_key}",
        "Content-Type": "application/json",
        "model": settings.fish_model,
    }
    url = f"{settings.fish_base_url.rstrip('/')}/v1/tts"

    # Buffer chunks to ~80ms (sample_rate * 2 bytes * 0.08s) aligned to 2-byte Int16 frames
    min_chunk_bytes = int(sample_rate * 2 * 0.08)
    buf = bytearray()

    async with httpx.AsyncClient(timeout=httpx.Timeout(settings.fish_timeout, connect=10.0)) as client:
        async with client.stream("POST", url, headers=headers, json=payload) as resp:
            if resp.status_code != 200:
                body = (await resp.aread()).decode("utf-8", "ignore")[:240]
                raise RuntimeError(f"fish audio status {resp.status_code}: {body}")
            async for raw in resp.aiter_bytes():
                if not raw:
                    continue
                buf.extend(raw)
                if len(buf) >= min_chunk_bytes:
                    take = len(buf) - (len(buf) % 2)
                    chunk = bytes(buf[:take])
                    del buf[:take]
                    yield {
                        "type": "chunk",
                        "data": chunk,
                        "energy": energy_frames_from_pcm16(chunk, sample_rate),
                    }
    if len(buf) >= 2:
        take = len(buf) - (len(buf) % 2)
        chunk = bytes(buf[:take])
        yield {
            "type": "chunk",
            "data": chunk,
            "energy": energy_frames_from_pcm16(chunk, sample_rate),
        }


async def stream(
    text: str,
    emotion: str = "calm",
    intensity: float = 0.5,
    persona_voice: dict | None = None,
    voice_style: str = "neutral",
    persona_id: str = "cheng",
) -> AsyncIterator[dict]:
    """One-shot streaming helper (header -> chunks -> end) for a full text."""
    if not is_configured():
        return
    if settings.local_mode:
        from .local_runtime import VOICE_NAME
        from .performance import make_cue
        tone = {"anxious": "担心", "sad": "心疼", "happy": "高兴"}.get(emotion, "安慰")
        started = False
        for part in re.findall(r".{1,92}(?:[。！？]|$)|.{1,92}", text, re.S):
            cue = make_cue(tone, part, persona_id)
            async for event in local_chunks(part, cue, persona_id):
                if not started:
                    started = True
                    yield {"type": "header", "sample_rate": 24000, "engine": VOICE_NAME, "emotion": emotion}
                yield event
        yield {"type": "end"}
        return
    yield {
        "type": "header",
        "sample_rate": settings.fish_sample_rate,
        "engine": f"fish-audio ({settings.fish_model})",
        "emotion": emotion,
    }
    async for event in stream_fish_chunks(
        text, emotion, intensity, voice_style, persona_id, persona_voice
    ):
        yield event
    yield {"type": "end"}


async def worker_status() -> dict:
    if not settings.tts_enabled:
        return {"tts": "disabled", "engine": None}
    if settings.local_mode:
        from .local_runtime import VOICE_NAME, audio
        return {"tts": audio.status["tts"] if audio.installed else "missing", "engine": "qwen3-tts",
                "model": VOICE_NAME, "device": audio.device}
    if not settings.fish_api_key:
        return {
            "tts": "unconfigured",
            "engine": "fish-audio",
            "model": settings.fish_model,
            "error": "未配置 FISH_API_KEY",
        }
    return {
        "tts": "ready",
        "engine": "fish-audio",
        "model": settings.fish_model,
    }

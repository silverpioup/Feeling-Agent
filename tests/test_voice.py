"""Fish Audio TTS & Gemini provider helper tests (no network required)."""
import numpy as np

from backend.agent import _pop_complete_sentences
from backend.providers import _to_gemini_payload
from backend.tts import build_fish_text, clean_speech_text, compute_speed, energy_frames_from_pcm16


def test_build_fish_text_adds_style_tag():
    out = build_fish_text("没关系的，我一直都在。", emotion="sad", intensity=0.7, voice_style="gentle")
    assert out.startswith("[gentle]")
    assert "没关系的" in out


def test_build_fish_text_falls_back_to_emotion_tag():
    out = build_fish_text("太气人了。", emotion="angry", intensity=0.8, voice_style="neutral")
    assert out.startswith("[angry]")


def test_clean_speech_text_strips_markdown():
    assert clean_speech_text("**别难过**，_我陪你_。") == "别难过，我陪你。"


def test_compute_speed_respects_emotion_and_persona():
    sad_speed = compute_speed("sad", 0.8, {"speed_bias": 0.95})
    happy_speed = compute_speed("happy", 0.8, {"speed_bias": 1.0})
    assert sad_speed < happy_speed
    assert 0.72 <= sad_speed <= 1.28


def test_energy_frames_silence_is_zero():
    pcm = np.zeros(4800, dtype=np.int16).tobytes()  # 200ms at 24kHz
    energy = energy_frames_from_pcm16(pcm, 24000)
    assert energy and all(e == 0.0 for e in energy)


def test_energy_frames_loud_is_high():
    rng = np.random.default_rng(0)
    samples = ((rng.random(48000, dtype=np.float32) * 2 - 1) * 0.9 * 32767).astype(np.int16)
    energy = energy_frames_from_pcm16(samples.tobytes(), 24000)
    assert max(energy) > 0.5
    assert all(0.0 <= e <= 1.0 for e in energy)


def test_pop_complete_sentences_splits_cleanly():
    ready, tail = _pop_complete_sentences("听起来你今天真的太累了。先别急着想明天，我们")
    assert ready == ["听起来你今天真的太累了。"]
    assert tail == "先别急着想明天，我们"


def test_gemini_payload_conversion():
    payload = _to_gemini_payload(
        [
            {"role": "system", "content": "你是澄"},
            {"role": "user", "content": "我好难过"},
            {"role": "assistant", "content": "我在听"},
            {"role": "user", "content": "今天被骂了"},
        ],
        temperature=0.8,
    )
    assert payload["systemInstruction"]["parts"][0]["text"] == "你是澄"
    assert [c["role"] for c in payload["contents"]] == ["user", "model", "user"]

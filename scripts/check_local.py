"""Offline readiness check for the pinned Windows desktop installation.

No user session, database, microphone, browser or external endpoint is used.
Call via python -X utf8 -m scripts.check_local from the repository directory.
"""
import argparse
import asyncio
import base64
import json
import os
import time
import wave
from pathlib import Path

import httpx
import numpy as np

os.environ["FEELING_MODE"] = "local"
os.environ["DEMO_MODE"] = "0"
os.environ["DB_PATH"] = ":memory:"

from backend import local_runtime as runtime
from backend.performance import instruction


def sample_rate_16k(data):
    frames = np.frombuffer(data, "<i2").astype(np.float32)
    # The test sentence is synthesized at 24 kHz and has a narrow speech band.
    return np.rint(np.interp(np.arange(0, len(frames), 1.5), np.arange(len(frames)), frames)).astype("<i2").tobytes()


async def synthesize(persona, prompt, tone, folder=None):
    name = runtime.SPEAKERS[persona]
    direction = instruction(persona, tone, care=tone == "轻声")
    start = time.monotonic()
    pcm = bytearray()
    first = None
    async for part in runtime.audio.request("tts", speaker=name, persona=persona, tone=tone,
                                            text=prompt, instruct=direction):
        if part["event"] != "pcm":
            continue
        if first is None:
            first = time.monotonic() - start
        pcm.extend(base64.b64decode(part["data"]))
    generated = time.monotonic() - start
    length = len(pcm) / 48000
    if length < .32 or not any(pcm):
        raise RuntimeError("No speech received")
    if folder:
        folder.mkdir(parents=True, exist_ok=True)
        with wave.open(str(folder / (name + ".wav")), "wb") as writer:
            writer.setparams((1, 2, 24000, 0, "NONE", "PCM"))
            writer.writeframes(pcm)
    return {"voice": name, "first_pcm": round(first, 3),
            "synthesis": round(generated, 3), "duration": round(length, 3),
            "speed": round(length / generated, 2)}, sample_rate_16k(pcm)


async def probe(args):
    if args.part in ("all", "chat"):
        if not runtime.chat.installed:
            raise FileNotFoundError(runtime.CHAT_FILE)
        start = time.monotonic()
        await runtime.chat.prepare()
        # An API request without the per-process credential must be rejected.
        async with httpx.AsyncClient(timeout=3, trust_env=False) as client:
            denied = await client.post(runtime.chat.base_url + "/v1/chat/completions", json={})
            if denied.status_code not in (401, 403):
                raise RuntimeError("Missing inference access check")
        ready = time.monotonic()
        msgs = [{"role": "user", "content": "请只回答一句。今天终于做完了拖了好久的事，好开心。"}]
        words = await runtime.chat.complete(msgs, .4)
        if not words.strip() or "<think>" in words:
            raise RuntimeError("Unexpected response from conversation engine")
        print(json.dumps({"conversation": runtime.chat.gpu, "gpu_layers": runtime.chat.offloaded, "load": round(ready-start, 3),
                          "chars": len(words), "seconds": round(time.monotonic()-ready, 3)}, ensure_ascii=False), flush=True)
    if args.part in ("all", "listen"):
        if not runtime.audio.can_listen:
            raise FileNotFoundError(runtime.ASR_FILE)
        await runtime.audio.prepare("asr")
        if await runtime.audio.transcribe(bytes(8000)):
            raise RuntimeError("Silence was transcribed as speech")
        print("ASR ready", flush=True)
    if args.part in ("all", "voice"):
        if not runtime.audio.installed:
            raise FileNotFoundError(runtime.VOICE_FILE)
        start = time.monotonic()
        await runtime.audio.prepare("tts")
        print("Voice ready", runtime.audio.device, round(time.monotonic()-start, 2), flush=True)
        print("Speech pack", runtime.SPEECH_PACK, flush=True)
        for persona, text, tone in [
            ("cheng", "你来啦，今天过得怎么样呀？", "招呼"),
            ("lin", "嗯，我在听。咱们慢慢来。", "轻声"),
            ("nuan", "太棒了，你终于把那首歌弹完啦！", "高兴"),
        ]:
            info, audio = await synthesize(persona, text, tone, args.output)
            if args.part == "all":
                info["recognized"] = await runtime.audio.transcribe(audio)
                if not info["recognized"]:
                    raise RuntimeError("Voice loopback failed")
            print(json.dumps(info, ensure_ascii=False), flush=True)


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--part", choices=("listen", "voice", "chat", "all"), default="all")
    parser.add_argument("--output", type=Path, help="Write the three fixed sample lines to this directory.")
    try:
        await probe(parser.parse_args())
    finally:
        await runtime.shutdown()


if __name__ == "__main__":
    asyncio.run(main())

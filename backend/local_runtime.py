"""Own the local model processes. No cloud keys, no externally bound ports.

The inference server gets a random local port and a per-process secret. Voice
and transcription run behind a private pipe, in their own Python environment.
Only generated PCM and request IDs cross that pipe. No microphone or chat
content is written to a worker log.
"""
from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
import re
import secrets
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import AsyncIterator

import httpx

from scripts import voice_cast

from .config import ROOT, settings

log = logging.getLogger("feeling.local")
BASE = settings.engines
LLAMA_EXE = BASE / "llama" / ("llama-server.exe" if os.name == "nt" else "llama-server")
CHAT_FILE = BASE / "chat" / "Qwen3.5-9B-Q5_K_M.gguf"
SPEECH_PY = BASE / "python" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
try:
    CAST = voice_cast.installed_cast(BASE)
except (OSError, ValueError, KeyError, TypeError):
    log.warning("Invalid voice library. Only the legacy speech pack can be used.")
    CAST = {}
SPEECH_PACK = "actors" if CAST else "speech"
VOICE_FILE = BASE / SPEECH_PACK / "model.safetensors"
CODEC_FILE = BASE / SPEECH_PACK / "speech_tokenizer" / "model.safetensors"
ASR_FILE = BASE / "listen" / "model.int8.onnx"
CHAT_NAME = "Qwen3.5-9B · Q5_K_M"
VOICE_NAME = "Qwen3-TTS 1.7B · Base" if CAST else "Qwen3-TTS 1.7B · CustomVoice"
ASR_NAME = "SenseVoiceSmall"
# The first voice in each group is the default. Validate per turn so a
# switch on another tab never changes a line that is already being spoken.
VOICE_CHOICES = voice_cast.choices(CAST)
SPEAKERS = {key: next(iter(choices)) for key, choices in VOICE_CHOICES.items()}


def voice_for(persona, selected=None):
    choices = VOICE_CHOICES.get(persona, VOICE_CHOICES["cheng"])
    return selected if isinstance(selected, str) and selected in choices else next(iter(choices))


def _environment() -> dict[str, str]:
    # Neither process needs the app's environment, proxy, tokens or user keys.
    keys = {"PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "TEMP", "TMP",
            "LOCALAPPDATA", "APPDATA", "PROGRAMDATA", "USERPROFILE", "USERNAME", "COMSPEC",
            "CUDA_VISIBLE_DEVICES", "NUMBER_OF_PROCESSORS", "HOMEPATH", "HOMEDRIVE"}
    return {**{k: v for k, v in os.environ.items() if k.upper() in keys},
            "HF_HUB_OFFLINE": "1", "HF_DATASETS_OFFLINE": "1", "HF_HUB_DISABLE_TELEMETRY": "1",
            "TORCHINDUCTOR_CACHE_DIR": str(BASE / "cache" / "torch"),
            "HF_HOME": str(BASE / "cache" / "hf"),
            "GRADIO_ANALYTICS_ENABLED": "False", "HF_HUB_DISABLE_IMPLICIT_TOKEN": "1",
            "TRANSFORMERS_OFFLINE": "1", "TOKENIZERS_PARALLELISM": "false",
            "PYTHONUTF8": "1", "OMP_NUM_THREADS": "3", "MKL_NUM_THREADS": "3"}


def _make_job():
    """On Windows, a killed or reloaded app should never strand a GPU process."""
    if sys.platform != "win32":
        return None
    import ctypes as c
    from ctypes import wintypes as w

    class Limits(c.Structure):
        _fields_ = [("per_process", c.c_int64), ("per_job", c.c_int64),
                    ("flags", w.DWORD), ("min_ws", c.c_size_t), ("max_ws", c.c_size_t),
                    ("active", w.DWORD), ("affinity", c.c_size_t),
                    ("priority", w.DWORD), ("scheduling", w.DWORD),
                    ("io", c.c_uint64 * 6), ("memory", c.c_size_t * 4)]

    kernel = c.WinDLL("kernel32", use_last_error=True)
    kernel.CreateJobObjectW.restype = w.HANDLE
    kernel.SetInformationJobObject.argtypes = [w.HANDLE, c.c_int, c.c_void_p, w.DWORD]
    kernel.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
    kernel.CloseHandle.argtypes = [w.HANDLE]
    handle = kernel.CreateJobObjectW(None, None)
    limits = Limits(flags=0x2000)  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if not handle or not kernel.SetInformationJobObject(handle, 9, c.byref(limits), c.sizeof(limits)):
        if handle:
            kernel.CloseHandle(handle)
        return None
    return kernel, handle


_job = None


def _spawn(args, *, pipes=False, extra=None):
    global _job
    env = _environment()
    env.update(extra or {})
    proc = subprocess.Popen(
        args, cwd=BASE, stdin=subprocess.PIPE if pipes else subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL if pipes else subprocess.STDOUT,
        env=env, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if os.name == "nt":
        if not _job:
            _job = _make_job()
        if not _job or not _job[0].AssignProcessToJobObject(_job[1], proc._handle):
            log.warning("Windows process group unavailable. Using normal shutdown.")
    return proc


def _stop(proc):
    if not proc:
        return
    with contextlib.suppress(OSError):
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=4)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=2)
    if proc.stdin:
        with contextlib.suppress(OSError):
            proc.stdin.close()


def _port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class LocalChat:
    name = "local"

    def __init__(self):
        self.proc = None
        self.last_use = time.monotonic()
        self.state = "idle"
        self._lock = asyncio.Lock()
        self.gpu = ""
        self.offloaded = ""
        self.base_url = ""
        self.key = ""
        self._active = 0

    @property
    def installed(self):
        return CHAT_FILE.is_file() and LLAMA_EXE.is_file()

    def _drain(self, proc):
        with proc.stdout:
            for line in proc.stdout:
                if proc is not self.proc or self.state != "loading":
                    continue
                text = line.decode(errors="replace")
                name = re.search(r"using device CUDA\d+ \((NVIDIA [^)\r\n]{2,68})\)", text)
                layers = re.search(r"offloaded (\d+/\d+) layers to GPU", text)
                if name:
                    self.gpu = name[1]
                if layers:
                    self.offloaded = layers[1]
                # Deliberately retain no prompt, response, URL or request logs.

    @property
    def headers(self):
        return {"Authorization": "Bearer " + self.key}

    async def prepare(self):
        self.last_use = time.monotonic()
        async with self._lock:
            if self.proc and self.proc.poll() is None and self.state == "ready":
                return
            if not self.installed:
                self.state = "missing"
                raise RuntimeError("本地对话引擎或模型不完整")
            self.state = "loading"
            port = _port()
            self.base_url = f"http://127.0.0.1:{port}"
            self.key = secrets.token_urlsafe(32)
            self.gpu = ""
            self.offloaded = ""
            args = [str(LLAMA_EXE), "-m", str(CHAT_FILE), "--alias", "feeling",
                    "--host", "127.0.0.1", "--port", str(port), "--no-webui",
                    "-ngl", "all", "-c", str(settings.local_context), "-np", "1",
                    "-t", "6", "-b", "512", "-ub", "256", "-fa", "on",
                    "-ctk", "q8_0", "-ctv", "q8_0", "--cache-ram", "256",
                    "-lv", "4", "--no-chat-input-special", "--reasoning", "off", "--jinja",
                    "--chat-template-kwargs", '{"enable_thinking":false}']
            try:
                self.proc = _spawn(args, extra={"LLAMA_API_KEY": self.key})
                threading.Thread(target=self._drain, args=(self.proc,), daemon=True).start()
                async with httpx.AsyncClient(trust_env=False, timeout=1.5) as client:
                    deadline = time.monotonic() + 100
                    while time.monotonic() < deadline:
                        if self.proc.poll() is not None:
                            raise RuntimeError("本地对话引擎启动失败，请检查显卡和运行库")
                        try:
                            resp = await client.get(self.base_url + "/v1/models", headers=self.headers)
                            if resp.status_code == 200 and resp.json().get("data"):
                                self.state = "ready"
                                return
                        except httpx.TransportError:
                            pass
                        await asyncio.sleep(.2)
                raise TimeoutError("等待本地大模型载入超时")
            except BaseException:
                self.state = "failed"
                await asyncio.to_thread(_stop, self.proc)
                self.proc = None
                raise

    async def generate(self, messages: list[dict], temperature: float, *,
                       schema: dict | None = None, limit=576, timeout=None, grammar=None) -> AsyncIterator[str]:
        self._active += 1
        try:
            await self.prepare()
            payload = {
                "model": "feeling", "messages": messages, "stream": True,
                "max_tokens": limit, "temperature": temperature, "top_p": .87,
                "top_k": 24, "repeat_penalty": 1.045,
                "chat_template_kwargs": {"enable_thinking": False},
            }
            if grammar:
                payload["grammar"] = grammar
            elif schema:
                payload["response_format"] = {"type": "json_schema", "json_schema": {
                    "name": "companion", "strict": True, "schema": schema}}
            async with httpx.AsyncClient(trust_env=False, timeout=timeout or settings.request_timeout) as client:
                async with client.stream("POST", self.base_url + "/v1/chat/completions",
                                         headers=self.headers, json=payload) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        data = line[5:].strip()
                        if data == "[DONE]":
                            return
                        choice = json.loads(data).get("choices") or []
                        if choice:
                            content = choice[0].get("delta", {}).get("content")
                            if content:
                                yield content
        finally:
            self.last_use = time.monotonic()
            self._active -= 1

    async def stream(self, messages, temperature=.75):
        async for text in self.generate(messages, temperature):
            yield text

    async def complete(self, messages, temperature=.3, json_mode=False, timeout=None):
        parts = [s async for s in self.generate(messages, temperature, limit=384, timeout=timeout)]
        return "".join(parts)

    async def health(self):
        if self.proc and self.proc.poll() is not None:
            self.state = "failed"
        return {"provider": self.name, "model": CHAT_NAME, "state": self.state if self.installed else "missing",
                "configured": self.installed, "ready": self.state == "ready" and self.installed,
                "device": self.gpu.strip(), "gpu_layers": self.offloaded}

    async def release(self, force=False):
        if not force and (self._active or self._lock.locked() or time.monotonic() - self.last_use < settings.idle_seconds):
            return
        async with self._lock:
            proc, self.proc = self.proc, None
            self.state = "idle"
            self.key = ""
            if proc:
                await asyncio.to_thread(_stop, proc)


chat = LocalChat()


class _AudioRestart(RuntimeError):
    """The worker failed. A caller that heard no audio may start over."""


class LocalAudio:
    """Single GPU speech queue and independent CPU transcription channel.

    The reader never blocks the event loop. A cancelled consumer removes its
    mailbox before sending cancel, so its remaining packets cannot leak into
    a new utterance on the same websocket.
    """
    def __init__(self):
        self.proc = None
        self._retiring = None
        self.last_use = time.monotonic()
        self.queues = {}
        self._write_lock = threading.Lock()
        self._process_lock = asyncio.Lock()
        self.status = {"tts": "idle", "asr": "idle"}
        self.device = ""

    @property
    def installed(self):
        return SPEECH_PY.is_file() and VOICE_FILE.is_file() and CODEC_FILE.is_file()

    @property
    def can_listen(self):
        return SPEECH_PY.is_file() and ASR_FILE.is_file()

    def _send(self, proc, item):
        packet = json.dumps(item, ensure_ascii=True).encode("ascii") + b"\n"
        with self._write_lock:
            proc.stdin.write(packet)
            proc.stdin.flush()

    def _receive(self, loop, proc):
        try:
            with proc.stdout:
                for raw in proc.stdout:
                    try:
                        packet = json.loads(raw)
                        if isinstance(packet, dict) and "id" in packet:
                            loop.call_soon_threadsafe(self._deliver, proc, packet)
                    except (ValueError, UnicodeError):
                        # Libraries may write human-readable notices on startup.
                        continue
        finally:
            if not loop.is_closed():
                loop.call_soon_threadsafe(self._deliver, proc, None)

    def _deliver(self, proc, packet):
        if proc is self._retiring:
            return
        if not packet or (packet.get("event") == "error" and packet.get("recycle")):
            # A CUDA failure can arrive after the triggering turn was
            # cancelled. Quarantine the process even if its mailbox is gone.
            restart = False
            if self.proc is proc:
                self._retiring = proc
                restart = bool(packet) or "ready" in self.status.values()
                self.status = {"tts": "failed", "asr": "idle"}
                if packet:
                    log.warning("Restarting local voice worker (%s)", packet.get("reason", "device error"))
            for child, queue, _ in self.queues.values():
                if child is proc:
                    queue.put_nowait({"event": "restart" if restart else "error",
                                      "reason": "worker exited"})
            return
        mailbox = self.queues.get(packet["id"])
        if mailbox and mailbox[0] is proc:
            mailbox[1].put_nowait(packet)

    async def _start(self):
        async with self._process_lock:
            if self._retiring is not None and self._retiring is self.proc:
                # Wait for the previous CUDA allocation to be released
                # before letting any concurrent subscriber start another.
                await asyncio.to_thread(_stop, self.proc)
                self.proc = self._retiring = None
            if self.proc is None or self.proc.poll() is not None:
                self.proc = _spawn([str(SPEECH_PY), "-I", "-X", "utf8", "-u",
                                    str(ROOT / "scripts" / "voice_worker.py"), SPEECH_PACK], pipes=True)
                self.status = {"tts": "idle", "asr": "idle"}
                threading.Thread(target=self._receive,
                                 args=(asyncio.get_running_loop(), self.proc), daemon=True).start()
            return self.proc

    async def request(self, kind, **params):
        # Never replay part of a sentence. Only retry if nothing has
        # reached the speaker (or ASR consumer), at most once per request.
        delivered = False
        for attempt in range(2):
            try:
                async with contextlib.aclosing(self._request(kind, params)) as stream:
                    async for packet in stream:
                        if packet["event"] in {"pcm", "text"}:
                            delivered = True
                        yield packet
                return
            except _AudioRestart:
                # Recognition emits exactly one complete result. A GPU
                # error can land between this text and its trailing done.
                if delivered and kind == "asr":
                    return
                if delivered or attempt:
                    raise

    async def _request(self, kind, params):
        role = "asr" if kind in {"asr", "warm_asr"} else "tts"
        request_id = secrets.token_hex(10)
        self.last_use = time.monotonic()
        proc = await self._start()
        queue = asyncio.Queue()
        self.queues[request_id] = proc, queue, role
        if self.status[role] != "ready":
            self.status[role] = "loading"
        finished = False
        try:
            try:
                await asyncio.to_thread(self._send, proc, {"id": request_id, "op": kind, **params})
            except (OSError, ValueError) as exc:
                # Another job can invalidate the shared pipe while the
                # write waits for its lock. No output was consumed yet.
                if proc is self._retiring or (self.proc is not None and proc is not self.proc):
                    finished = True
                    raise _AudioRestart("本地语音引擎需要重新载入") from exc
                raise
            while True:
                packet = await asyncio.wait_for(queue.get(), 135 if role == "tts" else 45)
                event = packet["event"]
                if event == "restart":
                    finished = True
                    raise _AudioRestart("本地语音引擎需要重新载入")
                # A CPU transcript may have been completed and queued
                # before a GPU fault. Deliver that job's own packets up
                # to its terminal event, but never change a replacement
                # worker's status based on the previous process.
                active = proc is self.proc and proc is not self._retiring
                if event == "error":
                    if active:
                        self.status[role] = "failed"
                    finished = True
                    log.warning("Local %s failed (%s)", role, packet.get("reason", "unknown"))
                    raise RuntimeError("本地语音识别暂时不可用" if role == "asr" else "本地语音合成暂时不可用")
                if active:
                    self.status[role] = "ready"
                    if "device" in packet:
                        self.device = packet["device"]
                if event == "done":
                    finished = True
                    break
                yield packet
        except (OSError, TimeoutError):
            if self.proc is proc:
                self.status[role] = "failed"
            raise
        finally:
            self.queues.pop(request_id, None)
            # Cancelling an early audition may remove the only subscriber
            # before the worker reports ready. A lingering "loading" would
            # suppress the next explicit warm-up for that component.
            if (self.proc is proc and self.status[role] == "loading"
                    and not any(p is proc and r == role for p, _, r in self.queues.values())):
                self.status[role] = "idle"
            self.last_use = time.monotonic()
            if not finished and proc.poll() is None:
                with contextlib.suppress(OSError, ValueError):
                    await asyncio.to_thread(self._send, proc, {"id": request_id, "op": "cancel"})

    async def prepare(self, module="tts"):
        if self.status[module] in {"loading", "ready"}:
            return
        async for _ in self.request("warm_" + module):
            pass

    async def transcribe(self, data):
        import base64
        result = ""
        async for packet in self.request("asr", pcm=base64.b64encode(data).decode("ascii")):
            if packet["event"] == "text":
                result = packet["text"].strip()
        return result

    async def release(self, force=False):
        if not force and (self.queues or time.monotonic() - self.last_use < settings.idle_seconds):
            return
        async with self._process_lock:
            proc, self.proc = self.proc, None
            self._retiring = None
            self.status = {"tts": "idle", "asr": "idle"}
            if proc:
                await asyncio.to_thread(_stop, proc)


audio = LocalAudio()
_warming: set[asyncio.Task] = set()


def warm(voice=True, listen=False):
    if not settings.local_mode:
        return

    async def try_load(fn):
        try:
            await fn()
        except Exception as exc:
            log.warning("Local model warmup failed (%s)", type(exc).__name__)

    jobs = [chat.prepare] if chat.installed else []
    if voice and settings.tts_enabled and audio.installed:
        jobs.append(audio.prepare)
    if listen and settings.asr_enabled and audio.can_listen:
        jobs.append(lambda: audio.prepare("asr"))
    for job in jobs:
        task = asyncio.create_task(try_load(job))
        _warming.add(task)
        task.add_done_callback(_warming.discard)


async def reap():
    while True:
        await asyncio.sleep(30)
        await asyncio.gather(chat.release(), audio.release())


async def shutdown():
    for task in list(_warming):
        task.cancel()
    await asyncio.gather(*_warming, return_exceptions=True)
    await asyncio.gather(chat.release(True), audio.release(True))


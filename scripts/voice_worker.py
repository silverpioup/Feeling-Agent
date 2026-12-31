"""Local-only speech worker. Invoked with the isolated interpreter by local_runtime."""
from __future__ import annotations

import base64
import json
import os
import re
import sys
import threading
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

if __package__:
    from . import voice_cast
else:
    # In isolated mode Python deliberately does not add the script directory.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import voice_cast

HOME = Path(__file__).resolve().parents[1] / "engines"
_out = None
_send_lock = threading.Lock()
_requests = {}
_synth = None
_performers = None
_recognizer = None
_device = ""


def reply(job, event, **fields):
    payload = {"id": job, "event": event, **fields}
    with _send_lock:
        _out.write(json.dumps(payload, ensure_ascii=True, separators=(',', ':')).encode("ascii") + b"\n")
        _out.flush()


class Performers:
    """Encode each local studio performance just once per worker.

    The near take establishes the actor's identity. The decoder also hears
    the rhythm and articulation of the selected delivery. A change in the
    line's mood does not choose a different speaker embedding.
    """

    def __init__(self, model, cast):
        self.model = model
        self.cast = cast
        self.cache = {}

    def reference(self, speaker, kind):
        import numpy as np
        import soundfile as sf
        from dataclasses import replace

        key = speaker, kind
        if key not in self.cache:
            take = self.cast[speaker].takes[kind]
            signal, rate = sf.read(str(take.path), dtype="float32")
            if rate != 24000 or signal.ndim != 1 or not 24000 <= len(signal) <= 24000 * 18:
                raise ValueError("Invalid studio take")
            # Give the codec an unvoiced boundary to stop it from carrying
            # the reference's last syllable into a new utterance.
            wave = np.pad(signal, (0, 9120))
            item, = self.model.model.create_voice_clone_prompt(
                ref_audio=(wave, rate), ref_text=take.words, x_vector_only_mode=False)
            if kind != "near":
                identity = self.reference(speaker, "near").ref_spk_embedding
                item = replace(item, ref_spk_embedding=identity)
            self.cache[key] = item
        return self.cache[key]

    def stream(self, packet, **options):
        speaker = packet["speaker"]
        voice = self.cast[speaker]
        if packet.get("persona", voice.owner) != voice.owner:
            raise ValueError("speaker")
        kind = voice_cast.register(packet.get("tone"), packet.get("care"))
        item = self.reference(speaker, kind)
        # On Lin's two voices, a long prose direction + a bright opening
        # could override the speaker in the reference. Continue his actual
        # performance in ICL mode. The score still directs the reference,
        # phrasing, rests and level. Both paths stream waveform blocks.
        if voice.owner == "lin":
            options.update(instruct=None, non_streaming_mode=False)
        return self.model.generate_voice_clone_streaming(voice_clone_prompt=[item], **options)


def load_voice():
    global _synth, _device, _performers
    if _synth is not None:
        return
    import torch
    from faster_qwen3_tts import FasterQwen3TTS

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA required")
    torch.set_num_threads(2)
    _device = torch.cuda.get_device_name(0)
    # Keep the session on its original pack until the app is restarted.
    selected = sys.argv[1] if __name__ == "__main__" and len(sys.argv) > 1 else ""
    cast = {} if selected == "speech" else voice_cast.installed_cast(HOME)
    if selected == "actors" and not cast:
        raise FileNotFoundError("Studio not installed")
    model = FasterQwen3TTS.from_pretrained(
        str(HOME / ("actors" if cast else "speech")), device="cuda:0", dtype=torch.bfloat16,
        attn_implementation="sdpa", max_seq_len=768, local_files_only=True,
    )
    # Capture the CUDA graphs and exercise the same decoder used in chat.
    performers = Performers(model, cast) if cast else None
    common = dict(text="嗯，我在听。", language="Chinese", max_new_tokens=48, chunk_size=6,
                  non_streaming_mode=True, instruct="像朋友一样，温和自然。")
    with torch.inference_mode():
        if performers:
            defaults = voice_cast.choices(cast)
            for options in defaults.values():
                performers.reference(next(iter(options)), "near")
            warm = performers.stream({"speaker": next(iter(defaults["cheng"]))}, **common)
        else:
            warm = model.generate_custom_voice_streaming(speaker="Serena", **common)
        for _ in warm:
            pass
    torch.cuda.synchronize()
    _synth, _performers = model, performers


class SpeechLevel:
    """Match the cast by active speech, leaving pauses and stress intact.

    Use the already-decoded codec block for lookahead. Ignore quiet frames
    when estimating gain and keep the same gain over trailing silence.
    The last 8 ms are held until the next block or a natural fade-out.
    """

    def __init__(self, speaker, tone):
        self.base = {"Serena": 2.2, "Vivian": -2.9, "Ryan": .25, "Dylan": 3.3, "Aiden": -1.35}.get(speaker, 0.)
        self.target = -20.2 + {"轻声": -2.2, "心疼": -1.45, "担心": -.65, "安慰": -.7,
                               "高兴": .65, "惊喜": .6}.get(tone, 0.)
        self.gain = None
        self.level = None
        self.tail = None

    def mix(self, y):
        import numpy as np

        if not y.size:
            return y
        blocks = y[:y.size//480*480].reshape(-1,480)
        if blocks.size:
            power = (blocks*blocks).mean(axis=1)
            voice = power[power > max(.000110, .028*float(power.max()))]
            if voice.size >= 3:
                reading = 10*np.log10(voice.mean())
                # A noisy breath or one quiet phoneme is not a new line.
                if self.level is None:
                    self.level = reading
                else:
                    k = min(.45,voice.size*.032)
                    self.level += k*np.clip(reading-self.level,-5,5)
        db = self.base if self.level is None else .78*(self.target-self.level)+.22*self.base
        goal = 10**(np.clip(db, -7.5, 6.0)/20)
        if self.gain is None:
            self.gain=goal
        ramp = np.clip(np.arange(y.size,dtype=np.float32)/min(4100,y.size),0,1)
        y = y*(self.gain+(goal-self.gain)*ramp*ramp*(3-2*ramp))
        self.gain=goal
        # A soft knee protects bright sibilants without compressing the
        # entire phrase. No block-boundary fades within a line.
        over = np.abs(y) > .725
        if over.any():
            y[over]=np.sign(y[over])*(.725+.233*np.tanh((np.abs(y[over])-.725)/.233))
        if self.tail is not None:
            y=np.concatenate((self.tail,y))
        else:
            n=min(y.size,96)
            y[:n]*=np.linspace(0,1,n)
        self.tail=y[-192:].copy()
        return y[:-192]

    def finish(self):
        import numpy as np
        if self.tail is None:
            return np.zeros(0, dtype=np.float32)
        y, self.tail = self.tail, None
        return y*np.linspace(1,0,len(y))


class PhraseGaps:
    """Trim model padding without changing the rate or pitch of spoken sound.

    Keep any unfinished pause until the next block. A short inhale, laugh,
    consonant or lip noise must be heard intact. Only edit the *middle* of
    long runs of near silence. The Web Audio scheduler adds the authored
    inter-sentence rest once, using this exact trimmed PCM for lip sync.
    """

    STEP = 120  # 5 ms at 24 kHz

    def __init__(self, tone, text, persona):
        import numpy as np
        self.started = False
        self.pending = np.empty(0, dtype=np.float32)
        self.remainder = self.pending
        thoughtful = tone in {"安慰", "心疼", "担心", "歉意", "轻声", "倾听"}
        upbeat = tone in {"高兴", "打趣", "惊喜", "招呼"}
        ms = 365 if thoughtful else 205 if upbeat else 275
        ms += {"lin": 45, "nuan": -25}.get(persona, 0)
        if "…" in text or "..." in text:
            ms = max(ms, 530)
        elif len(text) < 12 and "。" not in text[:-1]:
            ms -= 45
        self.limit = ms * 24

    def _gap(self):
        import numpy as np
        s, self.pending = self.pending, self.pending[:0]
        if not self.started:
            return s[-840:]
        if len(s) <= self.limit:
            return s
        # Crossfade the quiet room tone, preserving both edges of the pause.
        a = self.limit // 2
        w = np.linspace(0, 1, 240, dtype=np.float32)
        return np.concatenate((s[:a], s[a:a+240]*(1-w) + s[a-self.limit:a+240-self.limit]*w,
                               s[a+240-self.limit:]))

    def push(self, samples, *, final=False):
        import numpy as np
        y = np.concatenate((self.remainder, samples)).astype(np.float32, copy=False)
        n = self.STEP
        frames = y[:len(y)//n*n].reshape(-1, n)
        self.remainder = y[frames.size:]
        parts = []
        if frames.size:
            quiet = ((frames * frames).mean(axis=1) < .0032**2) & (np.max(np.abs(frames), axis=1) < .015)
            edges = np.r_[0, np.flatnonzero(quiet[1:] != quiet[:-1]) + 1, len(quiet)]
            for start, end in zip(edges, edges[1:]):
                s = frames[start:end].reshape(-1)
                if quiet[start]:
                    self.pending = np.concatenate((self.pending, s))
                    if len(self.pending) > self.limit * 2:
                        self.pending = np.concatenate((self.pending[:self.limit], self.pending[-self.limit:]))
                else:
                    parts.extend((self._gap(), s))
                    self.started = True
        if final and self.started:
            tail = np.concatenate((self.pending, self.remainder))[:1200].copy()
            n = min(len(tail), 192)
            if n:
                tail[-n:] *= np.linspace(1, 0, n)
            parts.append(tail)
            self.pending = self.remainder = self.pending[:0]
        return np.concatenate(parts) if parts else np.empty(0, dtype=np.float32)


def speak(packet, cancel):
    import numpy as np
    import torch

    job = packet["id"]
    load_voice()
    reply(job, "ready", device=_device)
    if packet["op"] != "tts" or cancel.is_set():
        return
    text = packet["text"][:160]
    if not text.strip():
        return
    speaker = packet["speaker"]
    if _performers:
        if speaker not in _performers.cast:
            raise ValueError("speaker")
    elif not any(speaker in voices for voices in voice_cast.CLASSIC.values()):
        raise ValueError("speaker")
    count = 0
    level = SpeechLevel(speaker, packet.get("tone"))
    cadence = PhraseGaps(packet.get("tone"), text, packet.get("persona"))

    def output(samples):
        if samples.size:
            pcm = np.rint(samples * 32767).astype("<i2")
            reply(job, "pcm", data=base64.b64encode(pcm).decode("ascii"))
    # Mandarin typically takes 2-4 codec frames per written character.
    limit = min(492, max(52, 6 * len(text) + 32))
    with torch.inference_mode():
        options = dict(
            text=text, language="Chinese", instruct=packet["instruct"][:120],
            temperature=.69, top_k=35, top_p=.90, repetition_penalty=1.05,
            non_streaming_mode=True, max_new_tokens=limit, chunk_size=6,
        )
        stream = (_performers.stream(packet, **options) if _performers else
                  _synth.generate_custom_voice_streaming(speaker=speaker, **options))
        for waveform, rate, _ in stream:
            if cancel.is_set():
                return
            if rate != 24000:
                raise ValueError("Unexpected sample rate")
            wave = np.asarray(waveform, dtype=np.float32).reshape(-1)
            if not wave.size:
                continue
            if not np.all(np.isfinite(wave)):
                raise ValueError("Non-finite audio")
            output(cadence.push(level.mix(wave)))
            count += wave.size
    output(cadence.push(level.finish(), final=True))
    if not count or not cadence.started:
        raise RuntimeError("Empty speech")


def listen(packet, cancel):
    global _recognizer
    import numpy as np
    import sherpa_onnx

    if _recognizer is None:
        folder = HOME / "listen"
        _recognizer = sherpa_onnx.OfflineRecognizer.from_sense_voice(
            model=str(folder / "model.int8.onnx"), tokens=str(folder / "tokens.txt"),
            num_threads=3, provider="cpu", language="auto", use_itn=True,
        )
    if packet["op"] != "asr" or cancel.is_set():
        return
    samples = np.frombuffer(base64.b64decode(packet["pcm"], validate=True), dtype="<i2")
    audio = samples.astype(np.float32) / 32768
    if audio.size < 1920 or np.max(np.abs(audio)) < .005:
        reply(packet["id"], "text", text="")
        return
    stream = _recognizer.create_stream()
    stream.accept_waveform(16000, audio)
    _recognizer.decode_stream(stream)
    words = re.sub(r"<\|[^|]+\|>", "", stream.result.text).strip()
    if not cancel.is_set():
        reply(packet["id"], "text", text=words[:2000])


def gpu_fault(exc):
    """A failing CUDA context can also poison later, unrelated voices.

    CUDA reports some errors at the *next* transfer to the device. Treat
    the context, not the line or speaker at that location, as suspect.
    Avoid importing torch here: ASR-only workers should stay lightweight.
    """
    if type(exc).__name__ in {"AcceleratorError", "OutOfMemoryError", "CudaError"}:
        return True
    return isinstance(exc, RuntimeError) and any(token in str(exc).lower() for token in (
        "cuda error", "cuda out of memory", "cuda failure", "cublas_status_",
        "cudnn_status_", "device-side assert", "illegal memory access",
    ))


def handle(packet, cancel):
    job = packet["id"]
    try:
        if not cancel.is_set():
            fn = listen if packet["op"] in ("warm_asr", "asr") else speak
            fn(packet, cancel)
        reply(job, "done")
    except Exception as exc:
        # Only diagnostics, never include input, audio or model output.
        loc = traceback.extract_tb(exc.__traceback__)[-1]
        recycle = packet["op"] in {"tts", "warm_tts"} and gpu_fault(exc)
        reply(job, "error", reason=f"{type(exc).__name__} {Path(loc.filename).name}:{loc.lineno}",
              recycle=recycle)
    finally:
        _requests.pop(job, None)


def packets():
    """Read the private pipe without keeping a synchronous I/O request active.

    On Windows we observed a cold NumPy import blocking until the next
    packet was written to a pending read. Avoid that interaction while the
    ASR and voice DLLs are loading. One ASR packet can span many reads.
    """
    if os.name != "nt":
        yield from sys.stdin.buffer
        return
    import ctypes as c
    import msvcrt
    import time
    from ctypes import wintypes as w

    pipe = msvcrt.get_osfhandle(sys.stdin.fileno())
    kernel = c.WinDLL("kernel32", use_last_error=True)
    read = kernel.ReadFile
    read.argtypes = (w.HANDLE, c.c_void_p, w.DWORD, c.POINTER(w.DWORD), c.c_void_p)
    read.restype = w.BOOL
    peek = kernel.PeekNamedPipe
    peek.argtypes = (w.HANDLE, c.c_void_p, w.DWORD, c.c_void_p, c.POINTER(w.DWORD), c.c_void_p)
    peek.restype = w.BOOL
    size = w.DWORD()
    block = c.create_string_buffer(65536)
    used = w.DWORD()
    buf = bytearray()
    while peek(pipe, None, 0, None, c.byref(size), None):
        if not size.value:
            time.sleep(.012)
            continue
        if not read(pipe, block, min(size.value, len(block)), c.byref(used), None) or not used.value:
            return
        buf.extend(block.raw[:used.value])
        while (pos := buf.find(b"\n")) >= 0:
            yield buf[:pos]
            del buf[:pos + 1]
        if len(buf) > 4_100_000:
            raise ValueError("Invalid speech packet size")


def main():
    # Isolate native-library logging from the framed audio pipe.
    global _out
    _out = os.fdopen(os.dup(sys.stdout.fileno()), "wb")
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    with ThreadPoolExecutor(1) as gpu, ThreadPoolExecutor(1) as cpu:
        for line in packets():
            packet = json.loads(line)
            job, op = packet["id"], packet["op"]
            if op == "cancel":
                flag = _requests.get(job)
                if flag:
                    flag.set()
                continue
            flag = _requests[job] = threading.Event()
            pool = cpu if op in {"asr", "warm_asr"} else gpu
            pool.submit(handle, packet, flag)
        for flag in list(_requests.values()):
            flag.set()


if __name__ == "__main__":
    main()

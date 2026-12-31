"""An invalidated CUDA context must not poison the rest of a conversation."""
import asyncio
import threading
from types import SimpleNamespace

import pytest

from backend import local_runtime as runtime
from scripts import voice_worker


@pytest.mark.parametrize("error,recycle", [
    (type("AcceleratorError", (RuntimeError,), {})("device"), True),
    (RuntimeError("CUDA error: device-side assert triggered"), True),
    (RuntimeError("CUBLAS_STATUS_EXECUTION_FAILED"), True),
    (RuntimeError("Empty speech"), False),
    (ValueError("Unknown speaker"), False),
])
def test_gpu_failure_is_reported_without_line_content(monkeypatch, error, recycle):
    sent = []

    def fail(packet, cancel):
        raise error

    monkeypatch.setattr(voice_worker, "speak", fail)
    monkeypatch.setattr(voice_worker, "reply", lambda *a, **kw: sent.append((a, kw)))
    voice_worker.handle({"id": "spoken", "op": "tts", "text": "private phrase"}, threading.Event())
    assert len(sent) == 1 and sent[0][0] == ("spoken", "error")
    assert sent[0][1]["recycle"] is recycle
    assert "private phrase" not in str(sent) and str(error) not in str(sent)


def simulated(monkeypatch, outcomes):
    """Exercise the live mailbox, cleanup and child replacement code without a GPU."""
    audio = runtime.LocalAudio()
    loop = asyncio.get_running_loop()
    audio.proc = SimpleNamespace(name="first", poll=lambda: None)
    calls, stopped, created = [], [], []
    outcomes = iter(outcomes)

    def spawn(*args, **kwargs):
        created.append(SimpleNamespace(name="fresh", poll=lambda: None))
        return created[-1]

    def send(proc, command):
        calls.append((proc.name, command["op"]))
        if command["op"] != "cancel":
            for event in next(outcomes):
                message = dict(id=command["id"], event=event)
                if event == "retire":
                    message.update(event="error", reason="AcceleratorError", recycle=True)
                loop.call_soon_threadsafe(audio._deliver, proc, message)

    monkeypatch.setattr(runtime, "_spawn", spawn)
    monkeypatch.setattr(runtime, "_stop", stopped.append)
    monkeypatch.setattr(audio, "_receive", lambda *a: None)
    monkeypatch.setattr(audio, "_send", send)
    return audio, calls, created, stopped


def test_first_packet_retry_and_late_packets(monkeypatch):
    async def exercise():
        a, calls, created, stopped = simulated(monkeypatch, [
            ["ready", "retire", "pcm"], ["ready", "pcm", "done"],
        ])
        out = [p["event"] async for p in a.request("tts")]
        assert out.count("pcm") == 1
        assert calls == [("first", "tts"), ("fresh", "tts")]
        assert len(created) == len(stopped) == 1 and not a.queues
        a._deliver(stopped[0], None)
        assert a.status["tts"] == "ready" and a.proc is created[0]
    asyncio.run(exercise())


def test_mid_phrase_fault_does_not_repeat_speech(monkeypatch):
    async def exercise():
        a, calls, created, stopped = simulated(monkeypatch, [
            ["pcm"], ["pcm", "done"],
        ])
        stream = a.request("tts")
        packet = await anext(stream)
        assert packet["event"] == "pcm"
        a._deliver(a.proc, {"event":"error", "id":packet["id"], "recycle":True, "reason":"CUDA"})
        with pytest.raises(RuntimeError):
            await anext(stream)
        assert calls == [("first", "tts")] and not created and not a.queues
        assert [p["event"] async for p in a.request("tts")] == ["pcm"]
        assert len(stopped) == len(created) == 1
    asyncio.run(exercise())


def test_replacement_attempt_is_bounded(monkeypatch):
    async def exercise():
        a, calls, created, stopped = simulated(monkeypatch, [["retire"], ["retire"]])
        with pytest.raises(RuntimeError):
            await a.prepare()
        assert len(calls) == 2 and len(created) == len(stopped) == 1
        assert not a.queues and a.status["tts"] == "failed"
    asyncio.run(exercise())


def test_fault_after_cancellation_recycles_only_bad_worker(monkeypatch):
    async def exercise():
        a, calls, created, stopped = simulated(monkeypatch, [["ready"], ["pcm", "done"]])
        stream = a.request("tts")
        packet = await anext(stream)
        await stream.aclose()
        assert not a.queues
        a._deliver(a.proc, {"event":"error", "id":packet["id"], "recycle":True, "reason":"CUDA"})
        assert [p["event"] async for p in a.request("tts")] == ["pcm"]
        assert calls == [("first","tts"), ("first","cancel"), ("fresh","tts")]
        assert len(stopped) == len(created) == 1
    asyncio.run(exercise())


def test_normal_bad_input_does_not_reload_model(monkeypatch):
    async def exercise():
        a, calls, created, stopped = simulated(monkeypatch, [["error"], ["pcm", "done"]])
        with pytest.raises(RuntimeError):
            await anext(a.request("tts"))
        assert [p["event"] async for p in a.request("tts")] == ["pcm"]
        assert calls == [("first","tts"), ("first","tts")]
        assert not stopped and not created and not a.queues
    asyncio.run(exercise())


def test_retired_pipe_closed_while_writing(monkeypatch):
    async def exercise():
        a, _, created, stopped = simulated(monkeypatch, [["pcm", "done"]])
        old, normal, loop = a.proc, a._send, asyncio.get_running_loop()

        def send(proc, command):
            if proc is old:
                # Another job broke the CUDA context before this request
                # acquired the shared pipe's write lock.
                loop.call_soon_threadsafe(
                    a._deliver, proc, dict(event="error", id="other", recycle=True, reason="CUDA"))
                raise ValueError("write to closed file")
            normal(proc, command)

        monkeypatch.setattr(a, "_send", send)
        assert [p["event"] async for p in a.request("tts")] == ["pcm"]
        assert not a.queues and len(created) == len(stopped) == 1
    asyncio.run(exercise())


@pytest.mark.parametrize("asr_done", [False, True, "text_only"])
def test_tts_fault_during_transcription(monkeypatch, asr_done):
    """A result already sent by CPU recognition survives a GPU error.

    Pending ASR may restart once while TTS starts on that same new process.
    """
    async def exercise():
        a, _, created, stopped = simulated(monkeypatch, [])
        old = a.proc
        loop = asyncio.get_running_loop()
        requests = {}
        retries = []

        def send(proc, command):
            def deliver(**packet):
                loop.call_soon_threadsafe(a._deliver, proc, {"id": command["id"], **packet})
            if proc is old:
                requests[command["op"]] = command["id"]
            elif command["op"] == "asr":
                retries.append("asr")
                deliver(event="text", text="new transcription")
                deliver(event="done")
            elif command["op"] == "tts":
                retries.append("tts")
                deliver(event="pcm")
                deliver(event="done")

        async def speak():
            return [p["event"] async for p in a.request("tts")]

        monkeypatch.setattr(a, "_send", send)
        async with asyncio.timeout(3):
            hearing = asyncio.create_task(a.transcribe(bytes(9600)))
            voice = asyncio.create_task(speak())
            while len(requests) != 2:
                await asyncio.sleep(.001)
            if asr_done:
                a._deliver(old, dict(id=requests["asr"], event="text", text="original transcription"))
            if asr_done is True:
                a._deliver(old, dict(id=requests["asr"], event="done"))
            a._deliver(old, dict(id=requests["tts"], event="error", recycle=True, reason="CUDA"))
            heard, spoken = await asyncio.gather(hearing, voice)
        assert heard == ("original transcription" if asr_done else "new transcription")
        assert spoken == ["pcm"]
        assert sorted(retries) == (["tts"] if asr_done else ["asr", "tts"])
        assert len(created) == len(stopped) == 1 and not a.queues
        assert a.status["tts"] == "ready"

    asyncio.run(exercise())

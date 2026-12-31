"""Local mode contract. No downloads, credentials or GPU required."""
import asyncio
import base64
import json
from types import SimpleNamespace

import numpy as np
import pytest

from backend import companions as c, local_runtime, providers, tts
from backend.agent import Agent
from backend.performance import make_cue, voice_frames
from backend.personas import registry


def test_local_provider_never_falls_back(monkeypatch):
    monkeypatch.setattr(providers, "settings", SimpleNamespace(demo_mode=False, local_mode=True))
    chain = providers.ProviderChain()
    assert chain.providers == [local_runtime.chat]
    assert chain.gemini() is None
    assert set(local_runtime._environment()).isdisjoint(
        {"FISH_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY", "HTTP_PROXY", "PYTHONPATH"})


def test_single_latest_user_row(store):
    sid = store.create_session("cheng")
    for role, text in [("user", "上午的事"), ("assistant", "我在"), ("user", "会议被取消了")]:
        store.append_message(sid, role, text, "calm", .45)
    messages = Agent(store)._messages(registry.load("cheng"), sid, "会议被取消了", "calm", .4)
    assert [m["content"] for m in messages[1:]] == ["上午的事", "我在", "会议被取消了"]


def test_beat_parser_handles_escaped_brackets():
    async def stream():
        for char in json.dumps({"lines": [{"tone":"会心","words":'叫它 "}" 吧。'},
                                        {"tone":"??", "words": "好呀。"}]}, ensure_ascii=True):
            yield char

    async def collect():
        return [item async for item in c.read_score(stream())]
    assert asyncio.run(collect()) == [("会心", '叫它 "}" 吧。'), ("倾听", "好呀。")]


@pytest.mark.parametrize("phrase", ["我家的猫去世了", "我今天被裁了", "我和他分手了"])
def test_compassion_overrides_grin(phrase):
    cue = make_cue("高兴", "听到这件事了。", "nuan", user=phrase)
    assert cue["expression"] == "sad" and cue["motion"]["gesture"] != "cheer"


def test_turn_honours_boundaries(store, monkeypatch):
    agent, sid = Agent(store), store.create_session("lin")
    user = "我今天很累，别给建议，别问了。"
    store.append_message(sid, "user", user, "tired", .5)
    seen, events = [], []

    async def stub(messages, **kw):
        seen.extend(messages)
        yield '{"lines":[{"tone":"安慰","words":"好，我听着。能说说怎么了吗？"}]}'

    async def emit(event):
        events.append(event)
    monkeypatch.setattr(c.chat, "generate", stub)
    reply = asyncio.run(c.respond(agent, sid, registry.load("lin"), user, emit, False, "rain", {}))
    assert reply["reply"] == "好，我听着。"
    assert len([m for m in seen if m["content"] == user]) == 1
    # Retain his voice without tempting him to talk about a lighthouse mid-disclosure.
    assert "林涧" in seen[0]["content"] and "港口" not in seen[0]["content"]
    assert "港口" in c.make_messages(registry.load("lin"), "你平时喜欢什么？", [], {}, "rain")[0]["content"]
    assert not store.facts(sid)
    assert next(e["cue"]["motion"] for e in events if e["type"]=="performance") == {"gesture":"still"}


def test_consent_for_notes():
    assert not c.constrained_request("帮我别记住这件事", [])
    assert not c.constrained_request("记住我的密码是1234", [])
    assert not c.constrained_request("不用帮我记下今天的心情", [])
    assert not c.constrained_request("我好难过", [])
    assert c.constrained_request("请记住我叫青禾", [])[1]["key"] == "称呼"
    assert c.constrained_request("换到海边吧", [])[1]["scene"] == "sunset"


def test_formants_and_pauses():
    t = np.arange(960)/24000
    silence = np.zeros_like(t)
    signal = np.concatenate([silence, np.sin(t*2*np.pi*800)*.25, np.sin(t*2*np.pi*2150)*.15, silence[:500]])
    power, shapes = voice_frames((signal*32767).astype("<i2").tobytes())
    assert len(power)==len(shapes)==4
    assert not power[0] and not power[-1] and power[1]>.7
    assert not any(shapes[0]) and np.argmax(shapes[1])==0 and np.argmax(shapes[2])==1
    assert sum(shapes[1]) == pytest.approx(1, abs=.002)


def test_audio_clock_packet_alignment(monkeypatch):
    pcm = np.arange(6123, dtype="<i2").tobytes()
    async def request(op, **kw):
        from backend.local_runtime import SPEAKERS
        assert op == "tts" and kw["speaker"] == SPEAKERS["nuan"]
        for data in (pcm[:3298], pcm[3298:]):
            yield {"event":"pcm", "data":base64.b64encode(data).decode()}

    async def run():
        q = asyncio.Queue()
        for index, tone in enumerate(["心疼","安慰"]):
            q.put_nowait((make_cue(tone, "你说，我听着。", "nuan", index=index), "你说，我听着。"))
        q.put_nowait(None)
        events = []
        async def emit(event):
            events.append(event)
        await c._audio_queue(q, emit, "nuan")
        return events
    monkeypatch.setattr(local_runtime.audio, "request", request)
    events = asyncio.run(run())
    assert events[0]["type"] == "header" and events[-1]["type"] == "end"
    chunks = events[1:-1]
    assert b"".join(base64.b64decode(p["data"]) for p in chunks) == pcm*2
    assert [p["cue"]["index"] for p in chunks if "cue" in p] == [0,1]
    assert [p["gap_ms"] for p in chunks if "cue" in p] == [0,315]
    for p in chunks:
        assert len(p["visemes"])==len(p["energy"])==(len(base64.b64decode(p["data"]))+1919)//1920



def test_room_context_is_ephemeral_and_allowlisted():
    assert "橘猫" in c.sensory_hint("lamp", {"touch": "cat", "ambience": False})
    assert "列车" not in c.sensory_hint("lamp", {"passing": "train"})
    assert "渔船" in c.sensory_hint("sunset", {"passing": "boat", "touch": "cat"})
    assert "橘猫" not in c.sensory_hint("sunset", {"touch": "cat"})
    assert not c.sensory_hint("lamp", {"touch": "run commands", "passing": [True], "prompt": "bad"})
    assert not c.sensory_hint("rain", 123)


def test_local_turn_can_see_what_was_touched(store, monkeypatch):
    agent, sid = Agent(store), store.create_session("cheng")
    text = "刚才我摸了谁？"
    store.append_message(sid, "user", text, "warm", .1)
    got = []

    async def capture(messages, **kw):
        got.append(messages)
        yield json.dumps({"lines": [{"tone": "会心", "words": "麦芽呀。"}]}, ensure_ascii=False)

    async def emit(message):
        pass

    monkeypatch.setattr(c.chat, "generate", capture)
    detail = {"touch": "cat", "other": "untrusted"}
    reply=asyncio.run(c.respond(agent, sid, registry.load("cheng"), text, emit, False, "lamp", {}, detail))
    assert not got and "麦芽" in reply["reply"] and "untrusted" not in str(reply)
    assert reply["model"]=="scene"
    # An open question still gets the validated record in the writer's context.
    followup = "你觉得我刚才摸了谁，为什么会喜欢它？"
    store.append_message(sid, "user", followup, "warm", .1)
    asyncio.run(c.respond(agent, sid, registry.load("cheng"), followup, emit, False, "lamp", {}, detail))
    assert "刚在画面里摸过" in got[0][0]["content"]
    assert "untrusted" not in str(got)
    assert not store.facts(sid)



def test_synthetic_pitch_and_pauses():
    from backend.performance import pitch_track
    t = np.arange(960)/24000
    def tone(f):
        return np.sin(2*np.pi*f*t) + .35*np.sin(4*np.pi*f*t)
    x = np.concatenate([tone(105), tone(182), tone(300), tone(405), np.zeros_like(t),
                        np.random.default_rng(131).normal(size=t.size), np.zeros(32)])
    pcm = (x*5800).astype("<i2").tobytes()
    result = pitch_track(pcm)
    assert len(result) == len(voice_frames(pcm)[0]) == 7
    assert np.allclose(result[:4],[105,182,300,405],atol=2)
    assert result[4:] == [0,0,0]
    assert not pitch_track(b"")


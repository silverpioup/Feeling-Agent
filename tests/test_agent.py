"""Agent turn-pipeline tests (DemoProvider, no GPU/network)."""
import asyncio

from backend.agent import Agent
from backend.providers import DemoProvider, chain


def _run(coro):
    return asyncio.run(coro)


async def _turn(store, text, persona="cheng"):
    agent = Agent(store)
    events = []

    async def emit(event):
        events.append(event)

    result = await agent.run_turn(
        store.create_session(persona), persona, text, emit, want_audio=False
    )
    return result, events


def test_normal_turn_emits_meta_and_reply(store, monkeypatch):
    monkeypatch.setattr(chain, "providers", [DemoProvider()])
    chain._preferred = 0
    result, events = _run(_turn(store, "我今天真的太委屈了"))
    kinds = [e["type"] for e in events]
    assert "meta" in kinds
    assert "reply_delta" in kinds
    assert "reply_end" in kinds
    assert result["ok"] and result["reply"]
    meta = next(e for e in events if e["type"] == "meta")
    assert meta["emotion"] in {"calm", "sad", "angry", "anxious", "hurt", "happy"}


def test_crisis_turn_is_deterministic(store, monkeypatch):
    monkeypatch.setattr(chain, "providers", [DemoProvider()])
    chain._preferred = 0
    result, events = _run(_turn(store, "我不想活了，活着没意思"))
    assert result["crisis"] is True
    assert result["model"] == "safety-policy"
    reply_deltas = "".join(e["text"] for e in events if e["type"] == "reply_delta")
    assert "12356" in reply_deltas


def test_turn_persists_messages(store, monkeypatch):
    monkeypatch.setattr(chain, "providers", [DemoProvider()])
    chain._preferred = 0
    sid = store.create_session()
    agent = Agent(store)

    async def emit(_event):
        pass

    _run(agent.run_turn(sid, "cheng", "你好呀", emit, want_audio=False))
    recent = store.recent_messages(sid)
    assert [m["role"] for m in recent] == ["user", "assistant"]


class PlainTextProvider:
    """A provider that ignores the meta protocol entirely (short reply)."""
    name = "plain"

    async def stream(self, messages, temperature=0.65):
        for chunk in ("我", "听见", "了。", "先不用", "急着", "证明", "对错。", "我在", "这", "里。"):
            yield chunk

    async def complete(self, messages, temperature=0.3, json_mode=False, timeout=None):
        return None

    async def health(self):
        return {"provider": self.name, "ready": True}


class MetaThenDieProvider(PlainTextProvider):
    """Emits half a meta prefix, then dies; the next provider's plain text
    must still surface instead of being swallowed by the meta buffer."""
    name = "meta-dies"

    async def stream(self, messages, temperature=0.65):
        yield "@@META@@{\"emotion\":\"sad"
        raise RuntimeError("connection lost")


def test_turn_without_meta_prefix(store, monkeypatch):
    monkeypatch.setattr(chain, "providers", [PlainTextProvider()])
    chain._preferred = 0
    result, events = _run(_turn(store, "我今天好难过"))
    assert result["reply"] == "我听见了。先不用急着证明对错。我在这里。"
    assert any(e["type"] == "meta" for e in events)


def test_turn_with_dying_provider_falls_back(store, monkeypatch):
    monkeypatch.setattr(chain, "providers", [MetaThenDieProvider(), PlainTextProvider()])
    chain._preferred = 0
    result, events = _run(_turn(store, "我今天好难过"))
    assert result["reply"] == "我听见了。先不用急着证明对错。我在这里。"
    assert any(e["type"] == "meta" for e in events)


def test_avatar_motion_streams_to_muted_client(store, monkeypatch):
    monkeypatch.setattr(chain, "providers", [DemoProvider()])
    for persona in ("cheng", "lin", "nuan"):
        result, events = _run(_turn(store, "请用左手挥挥手", persona))
        meta = next(event for event in events if event["type"] == "meta")
        assert result["motion"] == meta["motion"] == {"gesture": "wave", "side": "left"}
        assert "motion" not in result["reply"]


def test_demo_personas_and_room_choices(store, monkeypatch):
    monkeypatch.setattr(chain, "providers", [DemoProvider()])
    replies = []
    for persona in ("cheng", "lin", "nuan"):
        result, events = _run(_turn(store, "想安静地坐一会儿", persona))
        replies.append(result["reply"])
        assert not any(e["type"] == "widget" for e in events)
    assert len(set(replies)) == 3
    _, events = _run(_turn(store, "换到海边吧"))
    assert any(e["type"] == "widget" and e["widget"].get("scene") == "sunset" for e in events)


def test_demo_notebook_records_actual_words(store, monkeypatch):
    monkeypatch.setattr(chain, "providers", [DemoProvider()])
    _run(_turn(store, "帮我记下今天的心情"))
    assert not store.journal_recent()
    _, events = _run(_turn(store, "今天过得很开心，帮我记下今天的心情。", "nuan"))
    assert any(e["type"] == "widget" and e["widget"]["kind"] == "journal_saved" for e in events)
    assert store.journal_recent()[0]["text"] == "今天过得很开心"
    agent, session = Agent(store), store.create_session("lin")

    async def emit(_event):
        pass

    for text in ["今天爬山看海了", "帮我记下此刻的心情"]:
        _run(agent.run_turn(session, "lin", text, emit, want_audio=False))
    assert store.journal_recent()[0]["text"] == "今天爬山看海了"


def test_avatar_control_limits():
    from backend.prompts import normalize_meta

    meta = normalize_meta({
        "intensity": 0,
        "expression": "blush",
        "motion": {
            "gesture": "wave", "duration": 77,
            "joints": {"leftEye": [0, 8, 0], "head": [20, -120, 0],
                       "leftThumbMetacarpal": [2, 5, 8], "hips": [0, None, 3], "bad": [1, 1, 1]},
            "face": {"BRW_Joy": 2, "EYE_Close_L": .8, "MTH_O": float("nan"), "unknown": 1},
        }
    })
    assert meta["expression"] == "blush" and meta["intensity"] == 0
    assert meta["motion"] == {
        "gesture": "wave", "duration": 5,
        "joints": {"leftEye": [0, 8, 0], "head": [20, -90, 0], "leftThumbMetacarpal": [2, 5, 8]},
        "face": {"BRW_JOY": 1, "EYE_CLOSE_L": .8},
    }
    assert normalize_meta({"motion": {"gesture": []}})["motion"] is None

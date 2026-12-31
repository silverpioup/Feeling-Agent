"""Tool execution tests."""
from backend.tools import execute


def _seed(store):
    sid = store.create_session()
    store.append_message(sid, "user", "我最近在准备考研，压力很大", "anxious", 0.7)
    store.append_message(sid, "assistant", "备考确实很累，我们一起拆解。", "calm", 0.4)
    return sid


def test_journal_tools(store):
    sid = _seed(store)
    out = execute(store, sid, "journal_add", {"text": "今天效率不错", "emotion": "happy", "intensity": 0.7})
    assert "已记下" in out
    recent = execute(store, sid, "journal_recent", {})
    assert "效率不错" in recent


def test_habit_tools(store):
    sid = _seed(store)
    assert "已创建" in execute(store, sid, "habit_create", {"name": "喝水"})
    assert "打卡成功" in execute(store, sid, "habit_check", {"name": "喝水"})
    assert "已经打过卡" in execute(store, sid, "habit_check", {"name": "喝水"})
    assert "喝水" in execute(store, sid, "habit_list", {})


def test_recall_finds_past_conversation(store):
    sid = _seed(store)
    out = execute(store, sid, "recall", {"query": "考研 压力"})
    assert "过往对话片段" in out
    assert "考研" in out


def test_unknown_tool(store):
    sid = _seed(store)
    assert "未知工具" in execute(store, sid, "fly_to_moon", {})

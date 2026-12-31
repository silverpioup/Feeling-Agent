"""Memory store tests (in-memory SQLite)."""
from backend.memory import MemoryStore


def test_sessions_and_messages(store):
    sid = store.create_session("cheng")
    store.append_message(sid, "user", "你好", "calm", 0.3)
    store.append_message(sid, "assistant", "我在。", "calm", 0.4)
    recent = store.recent_messages(sid)
    assert [m["role"] for m in recent] == ["user", "assistant"]
    assert store.count_user_messages(sid) == 1
    assert store.get_session(sid)["persona"] == "cheng"
    store.delete_session(sid)
    assert store.get_session(sid) is None


def test_summaries_and_facts(store):
    sid = store.create_session()
    for i in range(8):
        store.append_message(sid, "user" if i % 2 == 0 else "assistant", f"消息{i}")
    store.set_summary(sid, 1, 8, "这是一段摘要")
    summary = store.latest_summary(sid)
    assert summary["text"] == "这是一段摘要"
    assert store.last_summary_end(sid) == 8
    store.upsert_fact(sid, "宠物", "养了一只猫")
    store.upsert_fact(sid, "宠物", "养了两只猫")
    facts = store.facts(sid)
    assert len(facts) == 1 and facts[0]["value"] == "养了两只猫"


def test_journal(store):
    store.add_journal("今天很开心", "happy", 0.8)
    store.add_journal("有点难过", "sad", 0.5)
    assert len(store.journal_recent(10)) == 2
    assert len(store.journal_since(1.0)) == 2


def test_habits_and_streak(store):
    habit = store.habit_create("晨跑")
    assert store.habit_check(habit["id"]) is True
    assert store.habit_check(habit["id"]) is False  # already checked today
    habits = store.habit_list()
    assert habits[0]["today_checked"] is True
    assert habits[0]["streak"] >= 1


def test_export_and_clear(store):
    sid = store.create_session()
    store.append_message(sid, "user", "秘密", "calm", 0.1)
    payload = store.export_all()
    assert payload["messages"]
    store.clear_all()
    assert not store.list_sessions()

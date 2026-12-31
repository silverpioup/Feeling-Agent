"""Prompt protocol (meta prefix) parsing tests."""
from backend.prompts import build_system, build_user, normalize_meta, parse_meta


def test_parse_meta_complete():
    buffer = '@@META@@{"emotion":"sad","intensity":0.7,"expression":"sad","voice_style":"gentle","action":null,"tool":null}@@END@@我听见了。'
    meta, rest = parse_meta(buffer)
    assert meta["emotion"] == "sad"
    assert meta["voice_style"] == "gentle"
    assert rest == "我听见了。"


def test_parse_meta_incomplete():
    buffer = '@@META@@{"emotion":"sa'
    meta, rest = parse_meta(buffer)
    assert meta is None
    assert rest == buffer


def test_parse_meta_tolerates_markdown():
    buffer = '@@META@@```json{"emotion":"happy","intensity":0.5}```@@END@@真好。'
    meta, rest = parse_meta(buffer)
    assert meta is not None
    assert rest == "真好。"


def test_normalize_meta_filters_garbage():
    meta = normalize_meta({"emotion": "furious", "intensity": "xx", "action": "null", "tool": {"name": ""}})
    assert meta["emotion"] is None
    assert meta["intensity"] == 0.55
    assert meta["expression"] == "neutral"
    assert meta["voice_style"] == "warm"
    assert meta["action"] is None
    assert meta["tool"] is None


def test_normalize_meta_valid_tool():
    meta = normalize_meta({
        "emotion": "happy",
        "intensity": 0.8,
        "expression": "happy",
        "voice_style": "cheerful",
        "tool": {"name": "journal_add", "args": {"text": "好"}},
    })
    assert meta["tool"]["name"] == "journal_add"
    assert meta["expression"] == "happy"
    assert meta["voice_style"] == "cheerful"


def test_system_prompt_contains_persona_and_tools():
    system = build_system(
        {"name": "暖阳", "tagline": "温柔", "reply_rules": ["温柔", "不评判"]},
        {"summary": "用户在备考", "facts": [{"key": "宠物", "value": "猫"}]},
    )
    assert "暖阳" in system
    assert "不评判" in system
    assert "备考" in system
    assert "journal_add" in system
    assert "@@META@@" in system


def test_user_message_passes_clean_text():
    text = build_user("我好难过", "sad", 0.8)
    assert text == "我好难过"

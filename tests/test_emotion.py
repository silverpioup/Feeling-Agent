"""Emotion engine v2 tests."""
from backend.emotion import classify, classify_reply


def test_detects_emotions():
    assert classify("我真的很委屈，他根本不理解我")[0] == "hurt"
    assert classify("太好了，我终于成功了")[0] == "happy"
    assert classify("我难过得想哭")[0] == "sad"
    assert classify("凭什么这么对我，气死我了")[0] == "angry"
    assert classify("我明天要考试，紧张得睡不着")[0] == "anxious"


def test_returns_calm_for_neutral_text():
    emotion, intensity = classify("今天下午去超市买了菜")
    assert emotion == "calm"
    assert 0 <= intensity <= 0.5


def test_negation_suppresses_emotion():
    # "不开心" should not be classified as strong happiness
    emotion, intensity = classify("我也没有不开心")
    assert emotion != "happy"


def test_intensifier_boosts():
    _, weak = classify("我有点难过")
    _, strong = classify("我特别难过")
    assert strong > weak


def test_emoji_support():
    assert classify("今天被老板骂了😭")[0] in {"sad", "hurt"}
    assert classify("终于发工资了😄")[0] == "happy"


def test_intensity_bounds():
    for text in ["气死我了！！！", "我崩溃了", "太开心了", "正常的一天"]:
        _, intensity = classify(text)
        assert 0 <= intensity <= 1


def test_classify_reply_defaults_calm():
    assert classify_reply("我在听。")[0] == "calm"
    assert classify_reply("这确实太让人生气了。")[0] == "angry"

def test_mixed_messages_and_negated_intensifiers():
    for text in ("不是特别开心", "不太高兴", "我一点也不开心", "我其实有点舍不得"):
        assert classify(text)[0] != "happy"
    assert classify("这礼物我特别喜欢")[0] == "happy"
    assert classify("我没有不开心")[0] == "calm"


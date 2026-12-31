"""Emotion engine v2.

A dependency-free weighted lexicon classifier with negation windows, degree
modifiers, emoji support and intensity regression. Deterministic and instant —
the LLM may later refine it, but never be the only layer.

Two entry points:
  classify(text)  -> user utterance emotion  ("calm" if nothing matches)
  classify_reply(text) -> companion display emotion for the avatar/voice
"""
from __future__ import annotations

import re

EMOTIONS = ("calm", "sad", "angry", "anxious", "hurt", "happy")

# emotion -> [(phrase, weight)] ordered longest-first for greedy matching
LEXICON: dict[str, list[tuple[str, float]]] = {
    "angry": [
        ("忍无可忍", 1.6), ("气死我了", 1.6), ("不可理喻", 1.3), ("太欺负人", 1.5),
        ("凭什么", 1.2), ("凭什么啊", 1.4), ("生气", 1.0), ("愤怒", 1.4), ("气死", 1.4),
        ("火大", 1.2), ("发火", 1.0), ("恼火", 1.1), ("气人", 0.9), ("混蛋", 1.2),
        ("离谱", 0.9), ("烦死", 1.0), ("讨厌", 0.8), ("厌烦", 0.8), ("暴躁", 1.2),
        ("窝火", 1.0), ("不爽", 0.7), ("来气", 0.9), ("过分", 0.7), ("气炸", 1.4),
    ],
    "anxious": [
        ("睡不着", 1.0), ("怎么办", 0.7), ("压力好大", 1.2), ("喘不过气", 1.1),
        ("焦虑", 1.3), ("担心", 0.9), ("害怕", 1.0), ("紧张", 0.8), ("压力", 0.7),
        ("不安", 0.8), ("心慌", 1.0), ("忐忑", 1.0), ("恐惧", 1.3), ("恐慌", 1.2),
        ("没底", 0.8), ("慌", 0.8), ("提心吊胆", 1.2), ("坐立不安", 1.2), ("失眠", 0.9),
        ("紧绷", 0.8), ("慌乱", 1.0), ("六神无主", 1.2), ("怕", 0.6),
    ],
    "sad": [
        ("撑不下去", 1.5), ("撑不住", 1.4), ("没意义", 1.2), ("不想说话", 0.8),
        ("难过", 1.0), ("伤心", 1.0), ("想哭", 1.1), ("哭", 0.8), ("失去", 0.9),
        ("孤独", 0.9), ("低落", 0.9), ("沮丧", 1.1), ("绝望", 1.5), ("心碎", 1.2),
        ("崩溃", 1.2), ("无力", 0.8), ("疲惫", 0.7), ("累", 0.5), ("空虚", 0.9),
        ("舍不得", 0.73), ("不开心", .94), ("不高兴", .88), ("麻木", 0.8), ("低落", 0.9), ("忧郁", 1.1), ("悲伤", 1.2), ("压抑", 0.9),
    ],
    "hurt": [
        ("不理解我", 1.3), ("没人理解", 1.1), ("被忽视", 1.2), ("被冷落", 1.2),
        ("委屈", 1.1), ("背叛", 1.4), ("不公平", 0.9), ("被骂", 1.1), ("欺负", 1.0),
        ("心痛", 1.1), ("寒心", 1.2), ("冤枉", 1.1), ("失望", 0.8), ("冷落", 1.0),
        ("敷衍", 0.8), ("不被重视", 1.2), ("辜负", 1.1), ("受伤", 0.8), ("心凉", 1.1),
        ("酸", 0.5), ("咽不下去", 0.9), ("针对我", 0.9),
    ],
    "happy": [
        ("太好了", 1.1), ("好开心", 1.3), ("太棒了", 1.1), ("成功了", 1.1),
        ("开心", 0.9), ("高兴", 0.9), ("喜欢", 0.6), ("期待", 0.7), ("终于", 0.4),
        ("兴奋", 1.1), ("幸福", 1.1), ("惊喜", 1.0), ("满意", 0.8), ("自豪", 1.0),
        ("骄傲", 0.8), ("激动", 1.0), ("顺利", 0.6), ("棒", 0.5), ("美好", 0.6),
    ],
}

NEGATORS = ("一点也不", "并不", "不是", "没那么", "没有", "别再", "不要", "不想", "不再", "不", "没", "别", "无", "否")
INTENSIFIERS_HIGH = ("特别", "超级", "非常", "极其", "极度", "太", "好", "真的", "实在", "巨", "贼")
INTENSIFIERS_LOW = ("有点", "有些", "稍微", "略", "一点点", "轻微")
LOW_BY_EMOTION: dict[str, list[tuple[str, float]]] = {e: sorted(v, key=lambda x: -len(x[0])) for e, v in LEXICON.items()}

EMOJI: dict[str, tuple[str, float]] = {
    "😭": ("sad", 1.3), "😢": ("sad", 1.0), "😞": ("sad", 0.9), "🥀": ("sad", 0.8),
    "😡": ("angry", 1.3), "🤬": ("angry", 1.5), "😤": ("angry", 0.9), "💢": ("angry", 0.9),
    "😰": ("anxious", 1.0), "😨": ("anxious", 1.1), "😱": ("anxious", 1.3), "😟": ("anxious", 0.8),
    "🥺": ("hurt", 1.0), "💔": ("hurt", 1.1), "😔": ("hurt", 0.7),
    "😊": ("happy", 0.8), "😄": ("happy", 1.0), "🥰": ("happy", 1.1), "🎉": ("happy", 1.0), "✨": ("happy", 0.5),
}

_WINDOW = re.compile(r".{0,6}$", re.S)


def _window_before(text: str, pos: int, width: int = 6) -> str:
    return text[max(0, pos - width):pos]


def _modified_weight(emotion: str, phrase: str, text: str, pos: int, base: float) -> float:
    window = _window_before(text, pos)
    # Intensifiers first: some end in a negator-looking char ("特别" ends in 别).
    for word in INTENSIFIERS_HIGH:
        if window.endswith(word):
            if window[:-len(word)].endswith(NEGATORS):
                return -base * .8
            return base * 1.55
    for word in INTENSIFIERS_LOW:
        if window.endswith(word):
            if window[:-len(word)].endswith(NEGATORS):
                return -base * .8
            return base * 0.65
    for neg in NEGATORS:
        if window.endswith(neg):
            # "不生气"/"别怕" — the emotion is being negated or managed.
            return -base * 0.8
    if "好多了" in window:
        return -base * 0.6
    return base


def classify(text: str) -> tuple[str, float]:
    """Return (emotion, intensity) for a user utterance."""
    text = (text or "").strip()
    if not text:
        return "calm", 0.1
    scores = {e: 0.0 for e in EMOTIONS if e != "calm"}

    for emotion, entries in LOW_BY_EMOTION.items():
        for phrase, weight in entries:
            start = 0
            while True:
                idx = text.find(phrase, start)
                if idx < 0:
                    break
                scores[emotion] += _modified_weight(emotion, phrase, text, idx, weight)
                start = idx + max(1, len(phrase))

    for char, (emotion, weight) in EMOJI.items():
        scores[emotion] += weight * text.count(char)

    # laughter / crying onomatopoeia
    if re.search(r"(哈哈|嘿嘿|嘻嘻|haha|233){1,}", text):
        scores["happy"] += 0.8
    if re.search(r"(呜呜|555+|嘤嘤)", text):
        scores["sad"] += 1.0

    # punctuation pressure: exclamations raise intensity, question marks lean anxious
    bang = text.count("！") + text.count("!")
    question = text.count("？") + text.count("?")
    if bang:
        top = max(scores, key=scores.get)
        if top != "calm" and scores[top] > 0:
            scores[top] += min(bang, 4) * 0.12
    if question >= 2:
        scores["anxious"] += 0.15 * min(question, 4)

    best = max(scores, key=scores.get)
    best_score = scores[best]
    if best_score <= 0.2:
        return "calm", round(min(0.5, 0.15 + bang * 0.05 + question * 0.03), 2)

    # intensity regression: log-ish normalization of the score
    raw = 0.34 + min(1.4, best_score) * 0.42 + min(bang, 4) * 0.05
    intensity = round(min(0.98, max(0.15, raw)), 2)
    return best, intensity


def classify_reply(text: str) -> tuple[str, float]:
    """Classify the *companion's own reply* for avatar/voice display."""
    emotion, intensity = classify(text)
    if emotion != "calm":
        # The companion mirrors the user's feeling; keep the same six labels.
        return emotion, min(0.95, intensity)
    # companion tone cues that are not user emotions
    cues = {
        "happy": ("开心", "太好了", "恭喜", "真棒", "值得庆祝", "替你高兴", "喜欢"),
        "sad": ("难过", "心疼", "沉重", "遗憾", "舍不得"),
        "anxious": ("别急", "先缓一缓", "放松", "深呼吸", "慢慢来"),
        "angry": ("过分", "太不公平", "不该这样", "凭什么"),
        "hurt": ("委屈", "心疼", "站在你这边", "不是你的错"),
    }
    for emotion, words in cues.items():
        if any(w in text for w in words):
            return emotion, 0.55
    return "calm", 0.4

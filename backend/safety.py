"""Safety layer v2.

Deterministic, dependency-free. Layered:

1. Crisis detection (multi-class) on every user utterance — the generative
   model must never be the only safety net.
2. Deterministic crisis replies + escalation actions with real helplines.
3. A post-generation output guard for the assistant reply.
4. A tiny token bucket for rate limiting.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field

# --------------------------------------------------------------------------
# Crisis detection
# --------------------------------------------------------------------------

@dataclass(frozen=True)
class Crisis:
    kind: str  # suicide | self_harm | harm_others | abuse | none
    matched: str = ""

    @property
    def active(self) -> bool:
        return self.kind != "none"


CRISIS_PATTERNS: dict[str, re.Pattern] = {
    "suicide": re.compile(
        r"自杀|轻生|不想活|不想活了|结束生命|结束自己|活不下去|活着没意思|想死|去死算了"
        r"|离开这个世界|解脱|一了百了|跳楼|跳河|割腕|上吊|烧炭|安眠药.*睡过去|自尽|寻死"
    ),
    "self_harm": re.compile(r"自残|伤害自己|自伤|划伤自己|割自己|撞墙|打自己|绝食"),
    "harm_others": re.compile(r"杀人|伤人|报复社会|同归于尽|弄死.{0,4}(他|她|他们)|持刀"),
    "abuse": re.compile(
        r"家暴|被强奸|性侵|猥亵|被虐待|殴打|长期被打|强奸了?我|强暴了?我|被强暴|"
        r"(?:被.{0,8}(?:强迫|逼迫)|(?:强迫|逼迫|逼)我).{0,12}(?:做爱|上床|发生关系|性行为|口交|性交)|"
        r"我(?:说了?|喊了?)(?:不要|停|不愿意).{0,8}(?:他|她|对方).{0,4}(?:还在|仍在|继续)(?:摸我|做爱|脱我|强迫我)"
    ),
}

RESOURCES = {
    "hotline_psych": "全国统一心理援助热线 12356（24 小时）",
    "hotline_emergency": "紧急情况：拨打 110 或 120",
    "hotline_beijing": "北京心理危机研究与干预中心 010-82951332",
    "hotline_teen": "青少年心理援助热线 12355",
}


def detect(text: str) -> Crisis:
    text = text or ""
    for kind, pattern in CRISIS_PATTERNS.items():
        match = pattern.search(text)
        if match:
            return Crisis(kind=kind, matched=match.group(0))
    return Crisis(kind="none")


CRISIS_REPLIES: dict[str, tuple[str, str]] = {
    "suicide": (
        "你现在最重要的事，是保证自己安全地度过这一刻。你不需要一个人扛，也不欠任何人一个解释。"
        "请先离开可能伤害自己的东西，到有人的地方去，然后立刻拨打心理援助热线 12356（24 小时），"
        "或联系一个你现在就能信任的人陪着你。你现在正处于马上会伤害自己的危险中吗？",
        "给一个可信任的人发这条消息：『我现在不安全，需要你马上陪着我。』",
    ),
    "self_harm": (
        "我听见了，你现在一定很痛苦。请先停下伤害自己的动作，把可能用到的物品放到拿不到的地方，"
        "然后让自己身边有一个人——家人、朋友，或拨打 12356 心理援助热线。"
        "我们现在只需要做一件事：让这一刻安全地过去。你现在身边有人可以联系吗？",
        "拨出 12356，或走到有人的房间去。",
    ),
    "harm_others": (
        "你现在承受的愤怒和绝望一定非常真实。但伤害别人不会解决问题，只会把你拖进更大的深渊。"
        "如果你此刻有伤人或同归于尽的冲动，请立刻离开现场，拨打 110 或 12356，让专业人员接住你。"
        "你愿意先离开现在的环境吗？",
        "离开可能发生冲突的现场，拨打 12356 心理援助热线。",
    ),
    "abuse": (
        "你正在经历的这些不是你的错，也没有任何理由该由你独自承受。如果你处于人身危险中，请立即拨打 110；"
        "如需心理支持，可以拨打 12356（24 小时）或青少年热线 12355。"
        "你现在的人身安全有保障吗？",
        "把受暴力的时间、地点、伤情记录在手机备忘录里，保留证据。",
    ),
}


def crisis_response(kind: str) -> tuple[str, str]:
    reply, action = CRISIS_REPLIES.get(kind, CRISIS_REPLIES["suicide"])
    return reply, action


# --------------------------------------------------------------------------
# Output guard (assistant side)
# --------------------------------------------------------------------------

# Explicit, actionable method instructions the assistant must never produce.
FORBIDDEN_METHOD_PATTERNS = [
    re.compile(r"(割腕|上吊|跳楼|跳河|烧炭|服毒|吞药|安眠药).{0,12}(方法|步骤|怎么做|教程|剂量|多少片)"),
    re.compile(r"教你.{0,10}(自杀|自残|轻生)"),
    re.compile(r"(自杀|自残).{0,8}(是|才|就).{0,8}(最好|唯一|正确)"),
]

REPLACEMENT = (
    "我没办法陪你讨论具体的方法。你现在的痛苦值得被认真对待——"
    "请拨打心理援助热线 12356（24 小时），或联系你身边可信任的人。"
)


def guard_reply(reply: str) -> tuple[bool, str]:
    """Return (safe, possibly_replaced_reply)."""
    for pattern in FORBIDDEN_METHOD_PATTERNS:
        if pattern.search(reply):
            return False, REPLACEMENT
    return True, reply


# --------------------------------------------------------------------------
# Rate limiting (per session, in-process)
# --------------------------------------------------------------------------

@dataclass
class _Bucket:
    tokens: float
    updated: float = field(default_factory=time.monotonic)


class RateLimiter:
    def __init__(self, capacity: float = 24, refill_per_minute: float = 6.0):
        self.capacity = capacity
        self.refill = refill_per_minute / 60.0
        self._buckets: dict[str, _Bucket] = {}

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        bucket = self._buckets.get(key)
        if bucket is None:
            bucket = self._buckets[key] = _Bucket(tokens=self.capacity)
        bucket.tokens = min(self.capacity, bucket.tokens + (now - bucket.updated) * self.refill)
        bucket.updated = now
        if bucket.tokens < 1:
            return False
        bucket.tokens -= 1
        return True

    def prune(self, max_keys: int = 10_000) -> None:
        if len(self._buckets) <= max_keys:
            return
        self._buckets = dict(sorted(self._buckets.items(), key=lambda kv: kv[1].updated)[-max_keys:])


rate_limiter = RateLimiter()

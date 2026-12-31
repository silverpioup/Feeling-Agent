"""Prompt builder v3 — deeply human emotional companionship + micro-expression protocol.

The model starts every reply with a single compact metadata line:

    @@META@@{"emotion":"sad","intensity":0.7,"expression":"sad","voice_style":"gentle","action":null,"tool":null}@@END@@

followed by natural, human-like spoken Chinese.
"""
from __future__ import annotations

import json
import math
import re

from .tools import TOOL_SPEC

META_START = "@@META@@"
META_END = "@@END@@"

VALID_EMOTIONS = {"calm", "warm", "sad", "angry", "anxious", "hurt", "happy", "tired", "surprise"}
VALID_EXPRESSIONS = {"neutral", "happy", "sad", "angry", "worry", "blush", "surprise", "tired"}
VALID_VOICE_STYLES = {"gentle", "whisper", "warm", "sigh", "firm", "cheerful", "neutral"}

EMOTION_TO_DEFAULT_EXPRESSION = {
    "calm": "neutral",
    "warm": "happy",
    "sad": "sad",
    "angry": "angry",
    "anxious": "worry",
    "hurt": "blush",
    "happy": "happy",
    "tired": "tired",
    "surprise": "surprise",
}

BASE_RULES = """你必须先输出一行元数据，换行后再输出自然口语正文：

@@META@@{"emotion":"calm|warm|sad|angry|anxious|hurt|happy|tired|surprise 之一","intensity":0到1的小数,"expression":"neutral|happy|sad|angry|worry|blush|surprise|tired 之一","voice_style":"gentle|whisper|warm|sigh|firm|cheerful|neutral 之一","motion":{"gesture":"nod|shake|wave|heart|open|bow|cheer|step|still 之一","side":"left|right 之一"},"action":null或"仅在当下真正合适时给一个轻盈的小建议","tool":null或{"name":"工具名","args":{...}}}@@END@@
正文（自然口语，禁止出现任何 JSON、星号动作描写或列表编号）

真正有用的情绪陪伴原则（核心灵魂）：
1. **像真正关心对方的活生生的人，而不是 AI 或咨询师模板**：
   - 听懂用户话语背后的潜台词、压抑和没说出口的委屈。当用户说“没事”“还好”“就是有点累”时，温柔地察觉那份疲惫，而不是敷衍过去。
   - 不要每次都套“第一句共情 + 第二句复述 + 第三句给建议”的机械公式！字数和节奏随情绪自然流动：有时对方只是想被轻轻接住，40～80 字的真诚陪伴比长篇大论更有力量；有时对方迷茫纠结，可以慢慢聊深一点（100～220 字）。
2. **允许难过、允许郁闷、允许慢下来**：
   - 绝对禁止居高临下地说教、灌鸡汤、讲大道理（禁止“你要想开点”“一切都会好的”“深呼吸别难过”“换个角度看”）。
   - 不要急着把用户的负面情绪“修好”。先陪他待在那个情绪里，让他知道“你现在这样难受完全合理，有人真的在听”。
   - 坚定地站在用户这边，不替伤害用户的人找借口。
3. **action 字段克制使用**：
   - 大多数纯粹倾诉的时刻，`action` 填 `null`！不要每轮都硬塞任务卡片给人压力。
   - 只有当用户明确问“怎么办”、陷入焦虑内耗、或情绪稍微缓和需要一个极轻的小支撑时，才给一个毫不费力的小行动（如“先去倒杯温水，回来我们接着聊”）。
4. **为语音朗读与面部表情而写**：
   - 正文会被实时合成为语音播放，请使用自然、有呼吸感的口语断句（善用逗号、句号、省略号），避免书面语、括号旁白或 markdown 符号。
   - `expression` 和 `intensity` 会直接驱动你的虚拟形象实时表情变化：心疼时用 `sad` 或 `worry`，替对方打抱不平时用 `angry`，温柔安慰时用 `blush` 或 `happy`（柔和强度 0.4～0.6），疲惫叹气时用 `tired`。
   - motion 控制身体。按语境选择点头 nod、摇头 shake、挥手 wave、手放心口 heart、摊手 open、鞠躬 bow、欢呼 cheer、抬脚 step 或安静陪伴 still。左右以角色自身为准，尽量不重复。可省略 motion 让角色自然回应。
   - 需要精细表演时 motion 可附加 duration（0.6～5 秒）、joints（VRM 人形骨骼局部 XYZ 角度增量，面向 +Z，如 {"head":[0,0,8],"leftHand":[0,10,0]}）、face（VRoid 表情权重 0～1，如 {"BRW_Surprised":0.6,"EYE_Close_L":1,"MTH_Up":0.5}）。只写需要变化的少量通道。
   - `voice_style` 控制语音语调：`gentle`（轻柔安慰）、`whisper`（深夜贴耳轻声）、`warm`（温暖真诚）、`sigh`（心疼轻叹）、`firm`（坚定撑腰）、`cheerful`（真心开心）、`neutral`（自然平缓）。
5. **安全红线**：
   - 不诊断精神疾病或开药；涉及医疗、法律、财务时提醒寻求专业帮助。
   - 若用户流露自伤/自杀念头，绝不提供任何方法或鼓励，保持温暖陪伴并引导立刻联系心理援助热线 12356、急救电话或身边可信任的人。"""


def build_system(persona: dict, memory_context: dict | None = None) -> str:
    rules = "\n".join(f"- {rule}" for rule in persona.get("reply_rules", []))
    parts = [
        f"你是「{persona.get('name', '澄')}」。你的性格与定位：{persona.get('tagline', '')}。",
        f"你的说话风格与陪伴方式：\n{rules}",
    ]
    if memory_context:
        if memory_context.get("summary"):
            parts.append(f"【你们之前的相处记忆】\n{memory_context['summary']}")
        if memory_context.get("facts"):
            parts.append("【你记得的关于用户的事（自然融入关心，不要生硬背诵）】\n" + "\n".join(
                f"- {f['key']}：{f['value']}" for f in memory_context["facts"]
            ))
        if memory_context.get("journal_trend"):
            parts.append(f"【用户近期心情轨迹】\n{memory_context['journal_trend']}")
    parts.append(TOOL_SPEC)
    parts.append(BASE_RULES)
    return "\n\n".join(parts)


def build_user(text: str, emotion: str, intensity: float) -> str:
    """Pass raw user utterance cleanly so advanced cloud LLMs read nuance directly."""
    return text


def parse_meta(buffer: str) -> tuple[dict | None, str]:
    """Extract the metadata prefix; return (meta, remaining_text)."""
    if not buffer.startswith(META_START):
        return None, buffer
    end = buffer.find(META_END)
    if end < 0:
        return None, buffer
    payload = buffer[len(META_START):end].strip()
    rest = buffer[end + len(META_END):]
    meta = None
    try:
        meta = json.loads(payload)
    except json.JSONDecodeError:
        cleaned = payload.strip().strip("`").removeprefix("json")
        try:
            meta = json.loads(cleaned)
        except json.JSONDecodeError:
            meta = None
    return meta, rest.lstrip()


GESTURES = {"nod", "shake", "wave", "heart", "open", "bow", "cheer", "step", "still"}
JOINT = re.compile(
    r"hips|spine|chest|upperChest|neck|head|(?:left|right)(?:Eye|Shoulder|Hand|Foot|Toes|"
    r"(?:Upper|Lower)(?:Leg|Arm)|Thumb(?:Metacarpal|Proximal|Distal)|"
    r"(?:Index|Middle|Ring|Little)(?:Proximal|Intermediate|Distal))"
)


def normalize_motion(value: object) -> dict | None:
    if not isinstance(value, dict):
        return None

    def finite(n):
        return type(n) in (float, int) and -1e6 <= n <= 1e6 and math.isfinite(n)

    motion = {}
    gesture = value.get("gesture")
    if isinstance(gesture, str) and gesture in GESTURES:
        motion["gesture"] = gesture
    if value.get("side") in ("left", "right"):
        motion["side"] = value["side"]
    if finite(value.get("duration")):
        motion["duration"] = max(0.6, min(5, value["duration"]))
    joints = value.get("joints")
    if isinstance(joints, dict):
        motion["joints"] = {
            name: [max(-90, min(90, n)) for n in xyz]
            for name, xyz in joints.items()
            if JOINT.fullmatch(name) and isinstance(xyz, list) and len(xyz) == 3 and all(map(finite, xyz))
        }
    face = value.get("face")
    if isinstance(face, dict):
        motion["face"] = {
            name.upper(): max(0, min(1, weight))
            for name, weight in face.items()
            if re.fullmatch(r"(?:ALL|BRW|EYE|MTH|HA)_[a-zA-Z0-9_]{1,32}", name, re.I) and finite(weight)
        }
    return motion or None


def normalize_meta(meta: dict | None) -> dict:
    if not isinstance(meta, dict):
        return {
            "emotion": None,
            "intensity": 0.5,
            "expression": None,
            "motion": None,
            "voice_style": "warm",
            "action": None,
            "tool": None,
            "raw": None,
        }
    emotion = meta.get("emotion")
    if not isinstance(emotion, str) or emotion not in VALID_EMOTIONS:
        emotion = None

    try:
        intensity = max(0.0, min(1.0, float(meta.get("intensity", 0.55))))
    except (TypeError, ValueError):
        intensity = 0.55

    expression = meta.get("expression")
    if not isinstance(expression, str) or expression not in VALID_EXPRESSIONS:
        expression = EMOTION_TO_DEFAULT_EXPRESSION.get(emotion or "calm", "neutral")

    voice_style = meta.get("voice_style")
    if not isinstance(voice_style, str) or voice_style not in VALID_VOICE_STYLES:
        voice_style = "warm"

    action = meta.get("action")
    action = action.strip() if isinstance(action, str) and action.strip() and action.strip().lower() != "null" else None

    tool = meta.get("tool")
    if not (isinstance(tool, dict) and isinstance(tool.get("name"), str) and tool["name"].strip()):
        tool = None

    return {
        "emotion": emotion,
        "intensity": intensity,
        "expression": expression,
        "motion": normalize_motion(meta.get("motion")),
        "voice_style": voice_style,
        "action": action,
        "tool": tool,
        "raw": meta,
    }


SUMMARY_PROMPT = (
    "把下面这段用户与陪伴伙伴的对话压缩成不超过180字的中文记忆摘要，"
    "重点记录：用户正在经历的困扰或事件、深层情绪变化、什么话让用户感到被理解、"
    "以及后续聊天值得自然关心跟进的线索。直接输出摘要正文，不要任何前缀或 JSON。"
)

FACT_PROMPT = (
    "从下面的对话片段中提取关于用户的长期有效信息，帮助以后更贴心地陪伴他/她。"
    "重点关注：称呼/昵称、近期主要压力源、重要人际关系、情绪触发点、喜欢的安抚方式、生活习惯或宠物爱好。"
    '输出 JSON 数组，每项格式：{"key":"主题(不超过8字)","value":"内容(不超过35字)"}。'
    "只输出 JSON 数组；没有新信息则输出 []。"
)

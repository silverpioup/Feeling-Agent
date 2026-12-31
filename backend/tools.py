"""Emotional Companion Agent Tools.

Unlike a passive chatbot, the Agent proactively executes interactive emotional-care
actions and renders rich UI companions (guided breathing synced with the 3D avatar,
structured thought-unpacking cards, 5-4-3-2-1 sensory grounding, sanctuary atmosphere
shifts, persistent memory cards, and mood journal).
"""
from __future__ import annotations

import re
from datetime import datetime

from .memory import MemoryStore


def _tokenize(text: str) -> list[str]:
    text = re.sub(r"[^\u4e00-\u9fffA-Za-z0-9]+", " ", text.lower())
    grams = [text[i:i + 2] for i in range(len(text) - 1) if text[i:i + 2].strip()]
    words = [w for w in re.split(r"\s+", text) if len(w) > 1]
    return grams + words


def recall(memory: MemoryStore, session_id: str, query: str, limit: int = 3) -> str:
    q_grams = set(_tokenize(query))
    if not q_grams:
        return "没有找到相关的过往记录。"
    messages = memory.message_range(session_id, 1, memory.last_message_id(session_id))
    scored = []
    for msg in messages:
        m_grams = _tokenize(msg["content"])
        if not m_grams:
            continue
        overlap = len(q_grams & set(m_grams))
        if overlap:
            scored.append((overlap, msg))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    hits = scored[:limit]
    if not hits:
        facts = memory.facts(session_id, limit=limit)
        if not facts:
            return "没有找到相关的过往记录。"
        return "记忆卡片：" + "；".join(f"{f['key']}：{f['value']}" for f in facts)
    lines = [f"（{m[1]['role']}）{m[1]['content'][:120]}" for m in hits]
    return "过往对话片段：\n" + "\n".join(lines)


def journal_add(memory: MemoryStore, text: str, emotion: str, intensity: float) -> str:
    memory.add_journal(text, emotion, intensity)
    label = {
        "sad": "难过", "angry": "生气", "anxious": "焦虑",
        "hurt": "委屈", "happy": "开心", "tired": "疲惫", "warm": "温暖",
    }.get(emotion, "平静")
    return f"已记下这一刻（心情：{label}）。"


def journal_recent(memory: MemoryStore, n: int = 5) -> str:
    entries = memory.journal_recent(n)
    if not entries:
        return "还没有心情记录。"
    lines = []
    for e in entries:
        when = datetime.fromtimestamp(e["created_at"]).strftime("%m月%d日 %H:%M")
        lines.append(f"{when}（{e['emotion']}）{e['text'][:60]}")
    return "最近的心情记录：\n" + "\n".join(lines)


def habit_create(memory: MemoryStore, name: str) -> str:
    habit = memory.habit_create(name)
    return f"已创建习惯「{habit['name']}」，从今天开始打卡。"


def habit_list(memory: MemoryStore) -> str:
    habits = memory.habit_list()
    if not habits:
        return "还没有任何习惯。"
    lines = [f"「{h['name']}」连续 {h['streak']} 天，今天{'已' if h['today_checked'] else '未'}打卡" for h in habits]
    return "习惯列表：\n" + "\n".join(lines)


def habit_check(memory: MemoryStore, name: str) -> str:
    habits = memory.habit_list()
    target = next((h for h in habits if h["name"] == name), None)
    if target is None:
        return f"没有找到习惯「{name}」。"
    if target["today_checked"]:
        return f"「{name}」今天已经打过卡了，很棒。"
    memory.habit_check(target["id"])
    return f"「{name}」打卡成功，连续 {target['streak'] + 1} 天。"


TOOL_SPEC = """你是真正能采取陪伴行动的 Agent，而不只是聊天机器人。需要时可以调用以下工具（每次最多调一个）：
- start_breathing {"pattern": "4-7-8|box|sigh", "cycles": 3, "reason": "简短陪伴说明"} — 当用户极度焦虑、胸闷、睡不着、情绪上头时，主动启动同步呼吸引导组件，3D 人物会陪用户一起慢下来呼吸
- unpack_thought {"situation": "发生了什么", "hurt": "真正刺痛/委屈的点", "reframe": "温柔客观的视角（绝不指责用户）", "let_go": "今晚可以先放下不扛的事"} — 当用户深陷委屈、自责、内耗、思绪打结时，帮他整理成一张清晰的思绪减负卡并存入陪伴手账
- start_grounding {"reason": "简短陪伴说明"} — 当用户感到麻木、惊恐、失控或大脑一片空白时，启动 5-4-3-2-1 感官着陆互动练习
- set_atmosphere {"scene": "rain|lamp|sunset|morning", "reason": "简短说明"} — 主动切换陪伴空间的灯光与环境氛围（雨夜窗边 / 暖灯书房 / 黄昏海边 / 清晨湖畔）
- remember_fact {"key": "记忆主题(不超过8字)", "value": "记住的内容(不超过35字)"} — 主动记下用户提到的重要人际、困扰、偏好或有效安抚方式
- journal_add {"text": "记录内容", "emotion": "情绪", "intensity": 0.6} — 为用户记录一条心情手账
- journal_recent {} — 查看用户最近的心情记录
- habit_create {"name": "习惯名"} — 创建温柔的小习惯
- habit_check {"name": "习惯名"} — 为习惯打卡
- habit_list {} — 查看习惯列表
- recall {"query": "关键词"} — 回忆你们之前聊过的具体内容"""


def execute_with_widget(memory: MemoryStore, session_id: str, name: str, args: dict) -> tuple[str, dict | None]:
    """Execute a tool and return (text_for_llm, optional_interactive_widget_for_ui)."""
    name = (name or "").strip()
    args = args if isinstance(args, dict) else {}

    if name == "start_breathing":
        pattern = str(args.get("pattern", "4-7-8"))
        if pattern not in {"4-7-8", "box", "sigh"}:
            pattern = "4-7-8"
        cycles = max(2, min(6, int(args.get("cycles", 3) or 3)))
        reason = str(args.get("reason", "跟着我一起慢慢呼气，先把紧绷的肩膀松下来。"))[:120]
        widget = {
            "kind": "breathing",
            "pattern": pattern,
            "cycles": cycles,
            "reason": reason,
        }
        return f"已为用户启动 {pattern} 呼吸引导（{cycles} 轮），你的 3D 形象正在同步呼吸节奏。", widget

    if name == "unpack_thought":
        situation = str(args.get("situation", "")).strip()[:160] or "刚刚让你心里很堵的那件事"
        hurt = str(args.get("hurt", "")).strip()[:160]
        reframe = str(args.get("reframe", "")).strip()[:180]
        let_go = str(args.get("let_go", "")).strip()[:140]
        card = memory.add_thought_card(session_id, situation, hurt, reframe, let_go)
        widget = {"kind": "thought_card", "card": card}
        return f"已生成并保存思绪减负卡：「{situation}」。", widget

    if name == "start_grounding":
        reason = str(args.get("reason", "我们不急着想那么多，先把注意力轻轻带回此刻的身体和房间里。"))[:140]
        widget = {"kind": "grounding", "reason": reason}
        return "已启动 5-4-3-2-1 感官着陆互动练习，引导用户回到当下。", widget

    if name == "set_atmosphere":
        scene = str(args.get("scene", "lamp")).strip().lower()
        if scene not in {"rain", "lamp", "sunset", "morning"}:
            scene = "lamp"
        labels = {"rain": "雨夜窗边", "lamp": "暖灯书房", "sunset": "黄昏海边", "morning": "清晨湖畔"}
        reason = str(args.get("reason", f"已为你把房间切到「{labels[scene]}」"))[:120]
        widget = {"kind": "atmosphere", "scene": scene, "label": labels[scene], "reason": reason}
        return f"已将陪伴空间氛围切换为「{labels[scene]}」。", widget

    if name == "remember_fact":
        key = str(args.get("key", "")).strip()[:20]
        value = str(args.get("value", "")).strip()[:80]
        if key and value:
            memory.upsert_fact(session_id, key, value)
            widget = {"kind": "memory_saved", "key": key, "value": value}
            return f"已牢牢记住：{key} — {value}。", widget
        return "记忆内容为空，未保存。", None

    if name == "journal_add":
        text = str(args.get("text", ""))[:500]
        emotion = str(args.get("emotion", "calm"))
        intensity = float(args.get("intensity", 0.5))
        res = journal_add(memory, text, emotion, intensity)
        return res, {"kind": "journal_saved", "text": text, "emotion": emotion}

    if name == "journal_recent":
        return journal_recent(memory, int(args.get("n", 5))), None

    if name == "habit_create":
        return habit_create(memory, str(args.get("name", ""))[:40]), None

    if name == "habit_check":
        return habit_check(memory, str(args.get("name", ""))[:40]), None

    if name == "habit_list":
        return habit_list(memory), None

    if name == "recall":
        return recall(memory, session_id, str(args.get("query", ""))[:100]), None

    return f"未知工具：{name}", None


def execute(memory: MemoryStore, session_id: str, name: str, args: dict) -> str:
    text, _ = execute_with_widget(memory, session_id, name, args)
    return text

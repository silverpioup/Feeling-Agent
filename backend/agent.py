"""Agent orchestrator with interactive Agent widgets & pipelined Fish Audio streaming TTS.

One turn = safety check -> prompt assembly (persona + memory) -> streaming LLM
with structured emotion/expression/voice_style/tool meta -> interactive Agent
tool execution (breathing guide, thought-unpacking card, grounding, atmosphere,
memory) -> concurrent Fish Audio sentence streaming -> persistence.
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import re
from datetime import datetime
from typing import Awaitable, Callable

from .config import settings
from .emotion import classify, classify_reply
from .memory import MemoryStore
from .personas import registry as personas
from .prompts import (
    EMOTION_TO_DEFAULT_EXPRESSION,
    FACT_PROMPT,
    META_END,
    META_START,
    SUMMARY_PROMPT,
    build_system,
    build_user,
    normalize_meta,
    parse_meta,
)
from .providers import chain
from .safety import crisis_response, detect, guard_reply, rate_limiter
from .tools import execute_with_widget
from . import intimacy, tts

log = logging.getLogger("feeling.agent")

Emit = Callable[[dict], Awaitable[bool | None]]

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[。！？!?…\n])")


class TurnCancelled(Exception):
    pass


def _strip_partial_meta(text: str) -> str:
    if text.startswith(META_START) and META_END not in text:
        newline = text.find("\n")
        if newline != -1:
            return text[newline + 1:].lstrip()
        return ""
    return text


def _pop_complete_sentences(buf: str, min_chars: int = 10) -> tuple[list[str], str]:
    parts = _SENTENCE_SPLIT_RE.split(buf)
    if len(parts) <= 1:
        return [], buf
    ready: list[str] = []
    carry = ""
    for seg in parts[:-1]:
        candidate = (carry + seg).strip()
        if len(candidate) >= min_chars:
            ready.append(candidate)
            carry = ""
        else:
            carry = candidate
    tail = (carry + parts[-1]) if carry else parts[-1]
    return ready, tail


class _PipelinedTTS:
    def __init__(self, emit: Emit, persona: dict, emotion: str, intensity: float, voice_style: str):
        self.emit = emit
        self.persona = persona
        self.emotion = emotion
        self.intensity = intensity
        self.voice_style = voice_style
        self.queue: asyncio.Queue[str | None] = asyncio.Queue()
        self.header_sent = False
        self.failed = False
        self._task: asyncio.Task | None = None

    def start(self) -> None:
        if not tts.is_configured():
            return
        self._task = asyncio.create_task(self._run())

    def enqueue(self, sentence: str) -> None:
        if self._task is None or self.failed:
            return
        cleaned = tts.clean_speech_text(sentence)
        if cleaned:
            self.queue.put_nowait(cleaned)

    async def finish(self) -> None:
        if self._task is None:
            return
        await self.queue.put(None)
        await self._task

    def cancel(self) -> None:
        if self._task and not self._task.done():
            self._task.cancel()

    async def _run(self) -> None:
        voice_profile = self.persona.get("voice") or {}
        persona_id = self.persona.get("id", "cheng")
        try:
            while True:
                sentence = await self.queue.get()
                if sentence is None:
                    break
                if not self.header_sent:
                    self.header_sent = True
                    await self.emit({
                        "type": "header",
                        "sample_rate": settings.fish_sample_rate,
                        "engine": f"fish-audio ({settings.fish_model})",
                        "emotion": self.emotion,
                    })
                async for event in tts.stream_fish_chunks(
                    sentence,
                    emotion=self.emotion,
                    intensity=self.intensity,
                    voice_style=self.voice_style,
                    persona_id=persona_id,
                    persona_voice=voice_profile,
                ):
                    if event.get("type") == "chunk" and isinstance(event.get("data"), bytes):
                        event["data"] = base64.b64encode(event["data"]).decode("ascii")
                    await self.emit(event)
            if self.header_sent:
                await self.emit({"type": "end"})
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            self.failed = True
            log.warning("pipelined Fish Audio TTS failed: %s", exc)
            if self.header_sent:
                await self.emit({"type": "end"})
            else:
                await self.emit({"type": "audio_error", "message": str(exc)[:120]})


class Agent:
    def __init__(self, memory: MemoryStore):
        self.memory = memory
        self._summary_tasks: dict[str, asyncio.Task] = {}
        self._pending_summaries: set[str] = set()

    # ------------------------------------------------------------------ proactive check-in

    def build_checkin(self, session_id: str | None, persona_id: str) -> dict:
        """Build a time-aware, memory-aware opening greeting from the companion."""
        persona = personas.load(persona_id)
        hour = datetime.now().hour
        if 0 <= hour < 5:
            period = "深夜"
            default_scene = "rain"
        elif 5 <= hour < 11:
            period = "清晨"
            default_scene = "morning"
        elif 11 <= hour < 17:
            period = "午后"
            default_scene = "lamp"
        elif 17 <= hour < 21:
            period = "傍晚"
            default_scene = "sunset"
        else:
            period = "夜里"
            default_scene = "lamp"

        facts = self.memory.facts(session_id, limit=3) if session_id else []
        recent = self.memory.recent_messages(session_id, 4) if session_id else []
        last_user = next((m for m in reversed(recent) if m["role"] == "user"), None)

        if settings.local_mode and (last_user or facts):
            # Never use a personal disclosure or a fact key as a public
            # greeting. Display only a name the user chose to save.
            from .listening import short_name
            name = short_name(facts)
            opening = f"{name}，你来啦。" if name else (
                "又见面了。" if persona_id != "lin" else "你来了。"
            )
            heavy = last_user and last_user.get("emotion") in {"sad", "hurt", "anxious", "tired"}
            if heavy:
                line = {
                    "cheng":"上次的事先放一放也好，今天听你的。",
                    "lin":"咱们先坐一会儿，等你想说了再说。",
                    "nuan":"今天想安静点的话，我陪你。"
                }.get(persona_id)
            elif hour >= 23 or hour < 5:
                line = {"cheng":"夜深了，挑一件还在心里打转的事聊吧。",
                        "lin":"这么晚了，慢慢说。", "nuan":"夜里好安静。我们小声聊。"}.get(persona_id)
            else:
                line = {"cheng":"接着上次聊，还是从今天说起？",
                        "lin":"想从哪儿说起都行。", "nuan":"今天有没有哪个瞬间，特别想找人分享？"}.get(persona_id)
            greeting = opening + "\n" + (line or "慢慢说，我在听。")
            emotion = "calm" if heavy or persona_id=="lin" else "warm"
        elif last_user and last_user.get("emotion") in {"sad", "hurt", "anxious", "tired"}:
            greeting = (
                f"{period}好，你回来了。上次感觉你心里一直压着事，"
                f"今天有没有稍微松一点？不想提也没关系，坐一会儿就行。"
            )
            emotion = "warm"
        elif facts:
            fact = facts[0]
            greeting = (
                f"{period}好。我一直记得你之前提过的「{fact['key']}」，"
                f"最近还好吗？今天想随便聊聊，还是需要我陪你静一静？"
            )
            emotion = "warm"
        else:
            greeting = persona.get("greeting") or f"{period}好，我在呢。不用强撑，慢慢说就好。"
            emotion = "warm" if persona_id != "lin" else "calm"

        return {
            "greeting": greeting,
            "period": period,
            "emotion": emotion,
            "suggested_scene": persona.get("default_scene") or default_scene,
            "remembered_count": len(facts),
        }

    # ------------------------------------------------------------------ utils

    def _memory_context(self, session_id: str, *, local=False) -> dict:
        context: dict = {}
        summary = self.memory.latest_summary(session_id)
        if summary:
            context["summary"] = summary["text"]
        facts = self.memory.facts(session_id, limit=15)
        if facts:
            context["facts"] = facts
        if local:
            return context
        journal = self.memory.journal_since(7.0)
        if journal:
            by_emotion: dict[str, int] = {}
            for entry in journal:
                by_emotion[entry["emotion"]] = by_emotion.get(entry["emotion"], 0) + 1
            top = max(by_emotion, key=by_emotion.get)
            labels = {
                "sad": "难过", "angry": "生气", "anxious": "焦虑",
                "hurt": "委屈", "happy": "开心", "calm": "平静",
                "tired": "疲惫", "warm": "温暖",
            }
            context["journal_trend"] = f"近 7 天记了 {len(journal)} 条心情，最多的是{labels.get(top, top)}"
        return context

    def _messages(self, persona: dict, session_id: str, user_text: str, emotion: str, intensity: float) -> list[dict]:
        messages = [{"role": "system", "content": build_system(persona, self._memory_context(session_id))}]
        # run_turn has already persisted the incoming line. Include it once.
        for item in self.memory.recent_messages(session_id, settings.history_window + 1)[:-1]:
            if item.get("private_topic"):
                continue
            messages.append({"role": item["role"], "content": item["content"]})
        messages.append({"role": "user", "content": build_user(user_text, emotion, intensity)})
        return messages

    # ------------------------------------------------------------------ turn

    async def run_turn(
        self,
        session_id: str,
        persona_id: str,
        text: str,
        emit: Emit,
        want_audio: bool = True,
        scene: str = "",
        moment: dict | None = None,
        voice_id: str | None = None,
        reading: dict | None = None,
        adult: bool = False,
        adult_fresh: bool = False,
    ) -> dict:
        persona = personas.load(persona_id)
        if not rate_limiter.allow(session_id):
            await emit({"type": "error", "message": "说得太快啦，先缓一缓。"})
            return {"ok": False, "reason": "rate-limited"}
        rate_limiter.prune()

        if settings.local_mode:
            # There is just one local model slot. Yield that slot to a
            # person speaking, even if an older session is being condensed.
            self.pause_maintenance()
        user_emotion, user_intensity = classify(text)
        crisis = detect(text)
        topic = intimacy.Topic()
        if settings.local_mode:
            prior = self.memory.recent_messages(session_id, 160 if adult is True else 2)
            topic = intimacy.decide(text, prior, adult, fresh=adult_fresh)
            if topic.reset:
                await emit({"type":"adult_off"})
            if reading and (topic.private or topic.reset or crisis.active):
                reading.get("shelf", {}).clear()
        self.memory.append_message(session_id, "user", text, user_emotion, user_intensity,
                                   persona=persona["id"], private_topic=topic.private, private_start=topic.fresh)
        self.memory.touch_session(session_id)

        result: dict = {
            "ok": True,
            "emotion": "calm",
            "intensity": 0.5,
            "expression": "neutral",
            "voice_style": "warm",
            "action": None,
            "crisis": crisis.active,
            "model": "none",
            "reply": "",
        }

        if crisis.active:
            reply, action = crisis_response(crisis.kind)
            result.update({
                "emotion": "anxious",
                "intensity": 0.85,
                "expression": "worry",
                "voice_style": "gentle",
                "action": action,
                "model": "safety-policy",
            })
            if settings.local_mode:
                from .listening import boundaries
                history = self.memory.recent_messages(session_id, 16)[:-1]
                limit = boundaries(text, history, self.memory.facts(session_id))
                want_audio = bool(want_audio and not limit.mute and tts.is_configured())
            await emit({"type": "status", "state": "thinking", "label": "此刻最重要的是你的安全"})
            await emit({
                "type": "meta",
                "emotion": "anxious",
                "intensity": 0.85,
                "expression": "worry",
                "voice_style": "gentle",
                "action": action,
                "crisis": True,
                "kind": crisis.kind,
                "model": "safety-policy",
            })
            await emit({"type": "reply_delta", "text": reply})
            await emit({"type": "reply_end", "audible": bool(want_audio)})
            self.memory.append_message(session_id, "assistant", reply, "anxious", 0.85, persona=persona["id"],
                                       private_topic=topic.private)
            if want_audio and settings.local_mode:
                from .companions import speak_priority
                await speak_priority(reply, persona.get("id", "cheng"), emit, voice_id)
            elif want_audio:
                await self._stream_audio_once(reply, "anxious", 0.85, "gentle", persona, emit)
            result["reply"] = reply
            return result

        await emit({"type": "status", "state": "thinking", "label": "在认真听你说…"})
        if settings.local_mode and chain.providers and chain.providers[0].name == "local":
            from .companions import respond
            return await respond(self, session_id, persona, text, emit, want_audio, scene, result, moment, voice_id,
                                 reading=reading, topic=topic)
        messages = self._messages(persona, session_id, text, user_emotion, user_intensity)

        reply_parts: list[str] = []
        meta = normalize_meta(None)
        buffer = ""
        meta_provider: str | None = None
        meta_emitted = False
        model_label = "none"

        tts_pipe: _PipelinedTTS | None = None
        speech_buf = ""

        def start_tts_if_needed() -> None:
            nonlocal tts_pipe
            if want_audio and tts.is_configured() and tts_pipe is None:
                tts_pipe = _PipelinedTTS(
                    emit=emit,
                    persona=persona,
                    emotion=meta.get("emotion") or "calm",
                    intensity=float(meta["intensity"]),
                    voice_style=meta.get("voice_style") or "warm",
                )
                tts_pipe.start()

        def feed_speech(chunk_text: str) -> None:
            nonlocal speech_buf
            if tts_pipe is None or not chunk_text:
                return
            speech_buf += chunk_text
            ready, speech_buf = _pop_complete_sentences(speech_buf)
            for s in ready:
                tts_pipe.enqueue(s)

        try:
            async for delta, provider_name in chain.stream_with_label(
                messages, float(persona.get("temperature", 0.78)), persona_id=persona_id
            ):
                model_label = provider_name
                if not delta:
                    continue
                if not meta_emitted:
                    if buffer and meta_provider != provider_name:
                        meta_emitted = True
                        meta = normalize_meta(None)
                        meta["emotion"] = classify_reply(text)[0]
                        meta["expression"] = EMOTION_TO_DEFAULT_EXPRESSION.get(meta["emotion"], "neutral")
                        await emit({
                            "type": "meta",
                            "emotion": meta["emotion"],
                            "intensity": user_intensity,
                            "expression": meta["expression"],
                            "voice_style": meta["voice_style"],
                            "action": None,
                            "tool": None,
                            "crisis": False,
                            "model": provider_name,
                        })
                        start_tts_if_needed()
                        buffer = ""
                        reply_parts.append(delta)
                        await emit({"type": "reply_delta", "text": delta})
                        feed_speech(delta)
                        continue

                    buffer += delta
                    if meta_provider is None:
                        meta_provider = provider_name

                    if not META_START.startswith(buffer) and not buffer.startswith(META_START):
                        meta_emitted = True
                        meta = normalize_meta(None)
                        meta["emotion"] = classify_reply(text)[0]
                        meta["expression"] = EMOTION_TO_DEFAULT_EXPRESSION.get(meta["emotion"], "neutral")
                        await emit({
                            "type": "meta",
                            "emotion": meta["emotion"],
                            "intensity": user_intensity,
                            "expression": meta["expression"],
                            "voice_style": meta["voice_style"],
                            "action": None,
                            "tool": None,
                            "crisis": False,
                            "model": provider_name,
                        })
                        start_tts_if_needed()
                        reply_parts.append(buffer)
                        await emit({"type": "reply_delta", "text": buffer})
                        feed_speech(buffer)
                    elif META_END in buffer:
                        raw_meta, rest = parse_meta(buffer)
                        meta = normalize_meta(raw_meta)
                        if meta.get("emotion") is None:
                            meta["emotion"] = classify_reply(text)[0]
                            meta["expression"] = EMOTION_TO_DEFAULT_EXPRESSION.get(meta["emotion"], "neutral")
                        await emit({
                            "type": "meta",
                            "emotion": meta["emotion"],
                            "intensity": meta["intensity"],
                            "expression": meta["expression"],
                            "voice_style": meta["voice_style"],
                            "motion": meta["motion"],
                            "action": meta["action"],
                            "tool": meta["tool"],
                            "crisis": False,
                            "model": provider_name,
                        })
                        meta_emitted = True
                        start_tts_if_needed()
                        if rest:
                            reply_parts.append(rest)
                            await emit({"type": "reply_delta", "text": rest})
                            feed_speech(rest)
                    # A detailed pose may name all 54 bones and multiple face channels.
                    elif len(buffer) > 8192:
                        flushed = _strip_partial_meta(buffer)
                        meta_emitted = True
                        meta = normalize_meta(None)
                        meta["emotion"] = classify_reply(text)[0]
                        meta["expression"] = EMOTION_TO_DEFAULT_EXPRESSION.get(meta["emotion"], "neutral")
                        await emit({
                            "type": "meta",
                            "emotion": meta["emotion"],
                            "intensity": user_intensity,
                            "expression": meta["expression"],
                            "voice_style": meta["voice_style"],
                            "action": None,
                            "tool": None,
                            "crisis": False,
                            "model": provider_name,
                        })
                        start_tts_if_needed()
                        if flushed:
                            reply_parts.append(flushed)
                            await emit({"type": "reply_delta", "text": flushed})
                            feed_speech(flushed)
                else:
                    if not reply_parts:
                        delta = delta.lstrip()
                        if not delta:
                            continue
                    reply_parts.append(delta)
                    await emit({"type": "reply_delta", "text": delta})
                    feed_speech(delta)
        except asyncio.CancelledError:
            if tts_pipe:
                tts_pipe.cancel()
            raise TurnCancelled()

        reply = "".join(reply_parts).strip()
        reply = re.sub(r"@@META@@.*?@@END@@", "", reply, flags=re.S).strip()

        if not reply:
            recovered = await chain.complete(messages, float(persona.get("temperature", 0.78)))
            if recovered:
                recovered = recovered.strip()
                if recovered.startswith(META_START):
                    raw_meta, recovered = parse_meta(recovered)
                    if not meta_emitted and raw_meta:
                        meta = normalize_meta(raw_meta)
                recovered = _strip_partial_meta(recovered)
                reply = recovered.strip()
        if not reply:
            reply = DEMO_REPLY

        if not meta_emitted:
            if not meta["emotion"]:
                meta["emotion"] = classify_reply(reply)[0] or user_emotion
                meta["expression"] = EMOTION_TO_DEFAULT_EXPRESSION.get(meta["emotion"], "neutral")
                meta["intensity"] = user_intensity
            await emit({
                "type": "meta",
                "emotion": meta["emotion"],
                "intensity": meta["intensity"],
                "expression": meta["expression"],
                "voice_style": meta["voice_style"],
                "motion": meta["motion"],
                "action": meta["action"],
                "tool": meta["tool"],
                "crisis": False,
                "model": model_label,
            })
            start_tts_if_needed()

        if not reply_parts:
            await emit({"type": "reply_delta", "text": reply})
            feed_speech(reply)

        # ---- interactive Agent tool execution ----
        if meta.get("tool"):
            tool = meta["tool"]
            tool_name = tool.get("name", "")
            tool_args = tool.get("args", {})
            await emit({"type": "tool", "name": tool_name, "args": tool_args})
            tool_result, widget = execute_with_widget(self.memory, session_id, tool_name, tool_args)
            if widget:
                await emit({"type": "widget", "widget": widget})

            # Only invoke a follow-up LLM continuation for query/recall tools (or when reply was empty)
            if model_label != "demo" and (tool_name in {"recall", "journal_recent", "habit_list"} or not reply):
                follow_up = messages + [
                    {"role": "assistant", "content": reply},
                    {
                        "role": "system",
                        "content": (
                            f"工具执行结果：{tool_result}。请基于这个结果自然接续回复用户，"
                            "保持温暖口语，不要输出 @@META@@ 前缀，不要生硬复述工具原文。"
                        ),
                    },
                ]
                continuation: list[str] = []
                try:
                    async for delta, _label in chain.stream_with_label(
                        follow_up, float(persona.get("temperature", 0.78))
                    ):
                        continuation.append(delta)
                        await emit({"type": "reply_delta", "text": delta})
                        feed_speech(delta)
                except asyncio.CancelledError:
                    if tts_pipe:
                        tts_pipe.cancel()
                    raise TurnCancelled()
                reply = (reply + "\n" + "".join(continuation)).strip()

        safe, reply = guard_reply(reply)
        if not reply:
            reply = "我在呢。不用急，想什么时候说都可以。"
        if not safe:
            await emit({"type": "reply_delta", "text": reply})

        emotion = meta.get("emotion") or "calm"
        intensity = float(meta["intensity"])
        expression = meta.get("expression") or EMOTION_TO_DEFAULT_EXPRESSION.get(emotion, "neutral")
        voice_style = meta.get("voice_style") or "warm"

        await emit({"type": "reply_end"})
        self.memory.append_message(session_id, "assistant", reply, emotion, intensity, persona=persona["id"])

        result.update({
            "emotion": emotion,
            "intensity": intensity,
            "expression": expression,
            "motion": meta.get("motion"),
            "voice_style": voice_style,
            "action": meta.get("action"),
            "reply": reply,
            "model": model_label,
        })

        try:
            if tts_pipe is not None:
                if speech_buf.strip():
                    tts_pipe.enqueue(speech_buf.strip())
                    speech_buf = ""
                await tts_pipe.finish()
            elif want_audio and not tts.is_configured():
                await emit({"type": "audio_error", "message": "未配置 FISH_API_KEY，已使用浏览器备用语音"})
        except asyncio.CancelledError:
            if tts_pipe:
                tts_pipe.cancel()
            raise TurnCancelled()

        self._schedule_memory_maintenance(session_id)
        return result

    # ------------------------------------------------------------------ audio helper

    async def _stream_audio_once(
        self,
        text: str,
        emotion: str,
        intensity: float,
        voice_style: str,
        persona: dict,
        emit: Emit,
    ) -> None:
        if not tts.is_configured():
            await emit({"type": "audio_error", "message": "语音未就绪，已保留文字。"})
            return
        voice_profile = persona.get("voice") or {}
        try:
            async for event in tts.stream(
                text,
                emotion=emotion,
                intensity=intensity,
                persona_voice=voice_profile,
                voice_style=voice_style,
                persona_id=persona.get("id", "cheng"),
            ):
                if event.get("type") == "chunk" and isinstance(event.get("data"), bytes):
                    event["data"] = base64.b64encode(event["data"]).decode("ascii")
                await emit(event)
        except Exception as exc:  # noqa: BLE001
            log.warning("audio stream failed: %s", exc)
            await emit({"type": "audio_error", "message": str(exc)[:120]})

    # ------------------------------------------------------------------ memory upkeep

    def pause_maintenance(self, *, clear=False):
        for task in self._summary_tasks.values():
            task.cancel()
        self._summary_tasks.clear()
        if clear:
            self._pending_summaries.clear()

    async def _during_pause(self, sid):
        try:
            await asyncio.sleep(12)
            if self.memory.get_session(sid):
                await self._summarize(sid)
            self._pending_summaries.discard(sid)
        finally:
            if self._summary_tasks.get(sid) is asyncio.current_task():
                self._summary_tasks.pop(sid, None)

    def _schedule_memory_maintenance(self, session_id: str) -> None:
        user_count = self.memory.count_user_messages(session_id)
        due = settings.summary_every > 0 and user_count and user_count % settings.summary_every == 0
        if settings.local_mode:
            if due:
                self._pending_summaries.add(session_id)
            for sid in self._pending_summaries:
                if sid not in self._summary_tasks:
                    self._summary_tasks[sid] = asyncio.create_task(self._during_pause(sid))
            return
        if due:
            asyncio.get_running_loop().create_task(self._summarize(session_id))
        if not settings.local_mode and settings.fact_every > 0 and user_count and user_count % settings.fact_every == 0:
            asyncio.get_running_loop().create_task(self._extract_facts(session_id))

    async def _summarize(self, session_id: str) -> None:
        try:
            start = self.memory.last_summary_end(session_id) + 1
            end = self.memory.last_message_id(session_id)
            rows = self.memory.message_range(session_id, start, end)
            if len(rows) < 6:
                return
            authors = {"cheng": "澄", "lin": "林涧", "nuan": "暖阳"}
            transcript = "\n".join(
                f"{'用户' if r['role']=='user' else authors.get(r['persona'], '陪伴伙伴')}：{r['content']}"
                for r in rows
            )
            summary = await chain.complete(
                [{"role": "user", "content": f"{SUMMARY_PROMPT}\n\n{transcript[:6000]}"}],
                temperature=0.3,
            )
            if summary and "演示模式" not in summary:
                self.memory.set_summary(session_id, start, end, summary.strip())
        except Exception as exc:  # noqa: BLE001
            log.warning("summarize failed: %s", exc)

    async def _extract_facts(self, session_id: str) -> None:
        try:
            start = max(1, self.memory.last_message_id(session_id) - 18)
            rows = self.memory.message_range(session_id, start, self.memory.last_message_id(session_id))
            if not rows:
                return
            transcript = "\n".join(f"{'用户' if r['role'] == 'user' else '陪伴伙伴'}：{r['content']}" for r in rows)
            raw = await chain.complete(
                [{"role": "user", "content": f"{FACT_PROMPT}\n\n{transcript[:6000]}"}],
                temperature=0.2,
                json_mode=True,
            )
            if not raw:
                return
            match = re.search(r"\[.*\]", raw, re.S)
            if not match:
                return
            facts = json.loads(match.group(0))
            for fact in facts:
                if isinstance(fact, dict) and fact.get("key") and fact.get("value"):
                    self.memory.upsert_fact(session_id, str(fact["key"])[:20], str(fact["value"])[:80])
        except Exception as exc:  # noqa: BLE001
            log.warning("fact extraction failed: %s", exc)


DEMO_REPLY = (
    "我还在，只是云端模型刚才没连上。你可以检查一下 .env 里的 GEMINI_API_KEY 或网络代理，我一直在这里等你。"
)

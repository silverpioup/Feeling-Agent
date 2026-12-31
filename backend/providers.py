"""Streaming cloud LLM providers (Gemini primary, OpenAI-compatible optional, Demo fallback).

Each provider exposes:
  stream(messages, temperature) -> AsyncIterator[str]
  complete(messages, temperature, json_mode) -> str
  health() -> dict

No local models required.
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import re
from typing import AsyncIterator

import httpx

from .config import settings
from .emotion import classify

log = logging.getLogger("feeling.providers")


class ProviderError(RuntimeError):
    pass


# --------------------------------------------------------------------------
# Gemini (Native REST API)
# --------------------------------------------------------------------------

def _to_gemini_payload(messages: list[dict], temperature: float, json_mode: bool = False) -> dict:
    """Convert OpenAI-style chat messages to Gemini generateContent payload."""
    system_parts: list[str] = []
    contents: list[dict] = []

    for msg in messages:
        role = msg.get("role", "user")
        text = str(msg.get("content", "")).strip()
        if not text:
            continue
        if role == "system":
            system_parts.append(text)
            continue
        gemini_role = "model" if role == "assistant" else "user"
        if contents and contents[-1]["role"] == gemini_role:
            contents[-1]["parts"].append({"text": text})
        else:
            contents.append({"role": gemini_role, "parts": [{"text": text}]})

    if not contents:
        contents = [{"role": "user", "parts": [{"text": "你好"}]}]

    gen_config: dict = {
        "temperature": temperature,
        "topP": 0.92,
        "maxOutputTokens": 1024,
    }
    if json_mode:
        gen_config["responseMimeType"] = "application/json"

    payload: dict = {
        "contents": contents,
        "generationConfig": gen_config,
        # Allow candid emotional venting without false-positive safety blocks;
        # crisis / self-harm protection is enforced deterministically in safety.py.
        "safetySettings": [
            {"category": "HARM_CATEGORY_HARASSMENT", "threshold": "BLOCK_ONLY_HIGH"},
            {"category": "HARM_CATEGORY_HATE_SPEECH", "threshold": "BLOCK_ONLY_HIGH"},
            {"category": "HARM_CATEGORY_SEXUALLY_EXPLICIT", "threshold": "BLOCK_ONLY_HIGH"},
            {"category": "HARM_CATEGORY_DANGEROUS_CONTENT", "threshold": "BLOCK_ONLY_HIGH"},
        ],
    }
    if system_parts:
        payload["systemInstruction"] = {"parts": [{"text": "\n\n".join(system_parts)}]}
    return payload


class GeminiProvider:
    name = "gemini"

    def __init__(self, api_key: str = "", model: str = "", base_url: str = ""):
        self.api_key = (api_key or settings.gemini_api_key).strip()
        self.model = (model or settings.gemini_model).strip()
        self.base_url = (base_url or settings.gemini_base_url).rstrip("/")

    @property
    def configured(self) -> bool:
        return bool(self.api_key and self.model)

    def _headers(self) -> dict:
        return {
            "Content-Type": "application/json",
            "x-goog-api-key": self.api_key,
        }

    async def stream(self, messages: list[dict], temperature: float = 0.75) -> AsyncIterator[str]:
        if not self.configured:
            raise ProviderError("gemini provider not configured (missing GEMINI_API_KEY)")
        url = f"{self.base_url}/v1beta/models/{self.model}:streamGenerateContent?alt=sse"
        payload = _to_gemini_payload(messages, temperature)
        async with httpx.AsyncClient(timeout=httpx.Timeout(settings.request_timeout, connect=10.0)) as client:
            async with client.stream("POST", url, json=payload, headers=self._headers()) as resp:
                if resp.status_code != 200:
                    body = (await resp.aread()).decode("utf-8", "ignore")[:300]
                    raise ProviderError(f"gemini status {resp.status_code}: {body}")
                async for line in resp.aiter_lines():
                    if not line or not line.startswith("data:"):
                        continue
                    data = line[len("data:"):].strip()
                    if not data or data == "[DONE]":
                        continue
                    try:
                        event = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    for cand in event.get("candidates", []):
                        parts = cand.get("content", {}).get("parts", [])
                        for part in parts:
                            # Skip internal thought summaries if thinking models emit them
                            if part.get("thought"):
                                continue
                            delta = part.get("text")
                            if delta:
                                yield delta

    async def complete(self, messages: list[dict], temperature: float = 0.3,
                       json_mode: bool = False, timeout: int | None = None) -> str:
        if not self.configured:
            raise ProviderError("gemini provider not configured")
        url = f"{self.base_url}/v1beta/models/{self.model}:generateContent"
        payload = _to_gemini_payload(messages, temperature, json_mode=json_mode)
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout or settings.request_timeout, connect=10.0)) as client:
            resp = await client.post(url, json=payload, headers=self._headers())
            if resp.status_code != 200:
                raise ProviderError(f"gemini status {resp.status_code}: {resp.text[:200]}")
            data = resp.json()
            texts: list[str] = []
            for cand in data.get("candidates", []):
                for part in cand.get("content", {}).get("parts", []):
                    if not part.get("thought") and part.get("text"):
                        texts.append(part["text"])
            return "".join(texts)

    async def transcribe_audio(self, audio_bytes: bytes, mime_type: str = "audio/webm") -> str:
        """Use Gemini native audio understanding to transcribe user speech cleanly."""
        if not self.configured:
            raise ProviderError("gemini provider not configured")
        url = f"{self.base_url}/v1beta/models/{self.model}:generateContent"
        b64 = base64.b64encode(audio_bytes).decode("ascii")
        payload = {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": (
                                "请把这段语音准确转写为简体中文文本（保留口语自然标点）。"
                                "只输出用户说的话，不要加任何解释、引号或前缀；如果听不到人声就输出空字符串。"
                            )
                        },
                        {"inline_data": {"mime_type": mime_type, "data": b64}},
                    ],
                }
            ],
            "generationConfig": {"temperature": 0.0, "maxOutputTokens": 512},
        }
        async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=10.0)) as client:
            resp = await client.post(url, json=payload, headers=self._headers())
            if resp.status_code != 200:
                raise ProviderError(f"gemini asr status {resp.status_code}: {resp.text[:200]}")
            data = resp.json()
            texts = [
                part["text"]
                for cand in data.get("candidates", [])
                for part in cand.get("content", {}).get("parts", [])
                if not part.get("thought") and part.get("text")
            ]
            return "".join(texts).strip()

    async def health(self) -> dict:
        if not self.configured:
            return {"provider": self.name, "ready": False, "configured": False, "error": "未配置 GEMINI_API_KEY"}
        return {"provider": self.name, "ready": True, "configured": True, "model": self.model}


# --------------------------------------------------------------------------
# OpenAI-compatible (DeepSeek / OpenAI / OpenRouter / Doubao etc.)
# --------------------------------------------------------------------------

class OpenAIProvider:
    name = "openai"

    def __init__(self, base_url: str = "", api_key: str = "", model: str = ""):
        self.base_url = (base_url or settings.openai_base_url).rstrip("/")
        self.api_key = api_key or settings.openai_api_key
        self.model = model or settings.openai_model

    @property
    def configured(self) -> bool:
        return bool(self.base_url and self.model and self.api_key)

    def _headers(self) -> dict:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    def _chat_url(self) -> str:
        if self.base_url.endswith("/v1"):
            return f"{self.base_url}/chat/completions"
        return f"{self.base_url}/v1/chat/completions"

    async def stream(self, messages: list[dict], temperature: float = 0.75) -> AsyncIterator[str]:
        if not self.configured:
            raise ProviderError("openai provider not configured")
        payload = {
            "model": self.model,
            "messages": messages,
            "stream": True,
            "temperature": temperature,
            "top_p": 0.92,
        }
        async with httpx.AsyncClient(timeout=httpx.Timeout(settings.request_timeout, connect=10.0)) as client:
            async with client.stream("POST", self._chat_url(), json=payload, headers=self._headers()) as resp:
                if resp.status_code != 200:
                    body = (await resp.aread()).decode("utf-8", "ignore")[:200]
                    raise ProviderError(f"openai status {resp.status_code}: {body}")
                async for line in resp.aiter_lines():
                    if not line or not line.startswith("data:"):
                        continue
                    data = line[len("data:"):].strip()
                    if data == "[DONE]":
                        break
                    try:
                        event = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    delta = event.get("choices", [{}])[0].get("delta", {}).get("content")
                    if delta:
                        yield delta

    async def complete(self, messages: list[dict], temperature: float = 0.3,
                       json_mode: bool = False, timeout: int | None = None) -> str:
        if not self.configured:
            raise ProviderError("openai provider not configured")
        payload: dict = {
            "model": self.model,
            "messages": messages,
            "stream": False,
            "temperature": temperature,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout or settings.request_timeout, connect=10.0)) as client:
            resp = await client.post(self._chat_url(), json=payload, headers=self._headers())
            resp.raise_for_status()
            data = resp.json()
            return data.get("choices", [{}])[0].get("message", {}).get("content", "")

    async def health(self) -> dict:
        if not self.configured:
            return {"provider": self.name, "ready": False, "configured": False}
        return {"provider": self.name, "ready": True, "configured": True, "model": self.model}


# --------------------------------------------------------------------------
# Demo (deterministic, offline fallback when no API key is configured)
# --------------------------------------------------------------------------

def demo_motion(text: str) -> dict | None:
    """Support short, direct requests even without a cloud model."""
    match = re.fullmatch(
        r"(?:请你?|能不能|可以|你能)?(?:跟我|对我|给我|向我)?(?:用)?(左|右)?(?:手)?"
        r"(挥挥手|挥手|点点头|点头|摇摇头|摇头|鞠躬|欢呼|摊手|眨眨眼|眨眼|抬脚)"
        r"(?:一下|看看)?[呀吧吗嘛呢~～？?！!。]*", text.strip()
    )
    if not match:
        return None
    side = "left" if match[1] == "左" else "right"
    verb = match[2][0]
    if verb == "眨":
        key = "EYE_Close_L" if side == "left" else "EYE_Close_R"
        return {"gesture": "still", "face": {key: 1, "MTH_Up": .75}, "duration": 1}
    if verb == "抬":
        return {"gesture": "step", "side": side}
    gestures = {"挥": "wave", "点": "nod", "摇": "shake", "鞠": "bow", "欢": "cheer", "摊": "open"}
    return {"gesture": gestures[verb], "side": side}


class DemoProvider:
    name = "demo"

    OPENINGS = {
        "angry": "听你这么说我都替你气得不行，这种事换谁都咽不下这口气。你现在不用急着讲理，先把火气倒出来。",
        "anxious": "脑子里像缠了一团线停不下来对不对？先别逼自己现在想明白，我陪你跟着节奏慢慢把这口气呼出来。",
        "sad": "听得出来你心里沉甸甸的，好像一个人默默扛了很久。我帮你把缠在一起的情绪轻轻理开一点，好不好？",
        "hurt": "被在意的人或事这样对待，心里肯定又酸又委屈。这不是你太敏感，你本来就值得被好好对待。",
        "happy": "哇，听起来真的很让人开心，这份轻松和好心情值得被好好记住。",
        "calm": "我在呢，不用组织语言，想到哪儿就说到哪儿。",
    }

    # Offline responses use the same explicit persona as the voice and rig.
    # Don't try to infer it from names mentioned in conversation history.
    REPLIES = {
        "cheng": {**OPENINGS, "motion": "好，看我这边。", "journal": "好，帮你把这一刻留在手账里。"},
        "lin": {
            "calm": "嗯。我在听，慢慢来。",
            "angry": "确实窝火。哪句话最让你过不去？",
            "anxious": "先停一会儿。那些事可以等一口气的时间。",
            "sad": "难过就先难过一会儿。这里不用打起精神。",
            "hurt": "被这样对待，换谁都会委屈。说吧，我听着。",
            "tired": "累了就歇会儿。我陪你坐着。",
            "happy": "听出来了。今天这件好事，值得留一笔。",
            "motion": "嗯。这样？",
            "journal": "好。给今天留一笔。",
        },
        "nuan": {
            "calm": "来啦！今天有没有一件小事，想和我一起慢慢回味？",
            "angry": "哎呀，听得我都替你生气了。想吐槽就跟我说吧。",
            "anxious": "来，跟着我一起呼口气。慢一点也没关系，我等你。",
            "sad": "抱抱你。要是眼泪掉下来了，也不用急着擦掉。",
            "hurt": "听着就好心疼。靠过来歇一小会儿，好吗？",
            "tired": "今天辛苦啦。我们一起松松肩膀，歇一会儿吧。",
            "happy": "快来击个掌！哪一秒你最想笑呀？",
            "motion": "好呀！轮到你啦。",
            "journal": "好呀，把这份心情夹在今天这一页里。",
        },
    }

    async def stream(self, messages: list[dict], temperature: float = 0.75, *,
                     persona_id: str = "cheng") -> AsyncIterator[str]:
        user_text = messages[-1]["content"] if messages else ""
        emotion, intensity = classify(user_text)
        tool = None
        journal = re.fullmatch(
            r"(?:(.+?)[，,。！!\s]+)?(?:请)?帮我记下(?:今天|此刻)的心情[吧。！!]*[：:]?(.*)",
            user_text.strip(), re.S
        )
        if journal:
            note = (journal[2] or journal[1] or "").strip()
            if not note:
                note = next((m["content"] for m in reversed(messages[:-1]) if m["role"] == "user"
                             and "帮我记下" not in m["content"]), "")
            if note:
                emotion, intensity = classify(note)
                tool = {"name": "journal_add", "args": {
                    "text": note, "emotion": emotion, "intensity": intensity,
                }}
        elif emotion == "anxious" or any(w in user_text for w in ("呼吸", "喘不过气", "睡不着", "慌")):
            tool = {
                "name": "start_breathing",
                "args": {"pattern": "4-7-8", "cycles": 3, "reason": "先别急着想明天，跟着我的节奏做三轮慢呼吸。"},
            }
        elif emotion in {"sad", "hurt"} or any(w in user_text for w in ("委屈", "难受", "郁闷", "堵得慌", "自责")):
            tool = {
                "name": "unpack_thought",
                "args": {
                    "situation": user_text[:45],
                    "hurt": "一直硬撑着不被理解、还要一个人消化那份委屈",
                    "reframe": "感到难受并不代表你脆弱，而是这件事本身就已经超出了你该承受的重量",
                    "let_go": "今晚不用逼自己立刻想通或振作，先允许自己歇一会儿",
                },
            }
        elif any(w in user_text for w in ("切换", "听听", "换成", "换到", "想听", "打开", "换个")):
            for keyword, scene in (("雨", "rain"), ("灯", "lamp"), ("海", "sunset"), ("清晨", "morning"), ("鸟鸣", "morning")):
                if keyword in user_text:
                    tool = {"name": "set_atmosphere", "args": {"scene": scene}}
                    break

        motion = demo_motion(user_text)
        meta = json.dumps(
            {
                "motion": motion,
                "emotion": emotion,
                "intensity": max(0.65, intensity),
                "voice_style": "gentle" if emotion in {"sad", "hurt", "anxious"} else "warm",
                "action": None,
                "tool": tool,
            },
            ensure_ascii=False,
        )
        lines = self.REPLIES.get(persona_id, self.REPLIES["cheng"])
        key = "motion" if motion else "journal" if journal else emotion
        text = lines.get(key, lines["calm"])
        if journal and not tool:
            text = "想留下一句什么？可以说「帮我记下今天的心情」再接上你的话。"
        reply = f"@@META@@{meta}@@END@@\n{text}"
        for i in range(0, len(reply), 4):
            yield reply[i:i + 4]
            await asyncio.sleep(0.012)

    async def complete(self, messages: list[dict], temperature: float = 0.3,
                       json_mode: bool = False, timeout: int | None = None) -> str:
        return "（演示模式：这是一段占位摘要。）" if not json_mode else "[]"

    async def health(self) -> dict:
        return {"provider": self.name, "ready": True, "model": "demo"}


# --------------------------------------------------------------------------
# Chain
# --------------------------------------------------------------------------

def build_chain() -> list:
    providers: list = []
    if settings.demo_mode:
        providers.append(DemoProvider())
        return providers
    if settings.local_mode:
        from .local_runtime import chat
        return [chat]

    gemini = GeminiProvider()
    openai = OpenAIProvider()

    if settings.llm_provider == "openai":
        if openai.configured:
            providers.append(openai)
        if gemini.configured:
            providers.append(gemini)
    else:
        if gemini.configured:
            providers.append(gemini)
        if openai.configured:
            providers.append(openai)

    providers.append(DemoProvider())
    return providers


class ProviderChain:
    """Streams from the first configured healthy cloud provider; falls back gracefully."""

    def __init__(self):
        self.providers = build_chain()

    def gemini(self) -> GeminiProvider | None:
        if settings.local_mode or settings.demo_mode:
            return None
        for p in self.providers:
            if isinstance(p, GeminiProvider) and p.configured:
                return p
        g = GeminiProvider()
        return g if g.configured else None

    async def stream(self, messages: list[dict], temperature: float = 0.75) -> AsyncIterator[str]:
        async for delta, _ in self.stream_with_label(messages, temperature):
            yield delta

    async def stream_with_label(self, messages: list[dict], temperature: float = 0.75, *,
                                persona_id: str = "cheng") -> AsyncIterator[tuple[str, str]]:
        for provider in self.providers:
            try:
                options = {"persona_id": persona_id} if isinstance(provider, DemoProvider) else {}
                async for delta in provider.stream(messages, temperature, **options):
                    yield delta, provider.name
                return
            except Exception as exc:  # noqa: BLE001
                log.warning("LLM provider %s failed: %s", provider.name, exc)
                continue

    async def complete(self, messages: list[dict], temperature: float = 0.3,
                       json_mode: bool = False) -> str | None:
        for provider in self.providers:
            try:
                return await provider.complete(messages, temperature, json_mode)
            except Exception as exc:  # noqa: BLE001
                log.warning("LLM complete %s failed: %s", provider.name, exc)
                continue
        return None

    async def health(self) -> list[dict]:
        # Report configured primary providers cleanly
        if settings.local_mode or settings.demo_mode:
            return [await p.health() for p in self.providers]
        reported = [GeminiProvider(), OpenAIProvider()]
        results = [await p.health() for p in reported]
        if not any(r.get("ready") for r in results):
            results.append(await DemoProvider().health())
        return results


chain = ProviderChain()

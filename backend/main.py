"""Feeling Agent — async FastAPI entrypoint (local inference or cloud services).

- REST: health, config, personas, checkin, insights, sessions, memory facts,
  thought cards, journal, habits, export, speech recognition
- WS /ws/chat: streaming turns (reply deltas + interactive Agent widgets +
  speech PCM, phonetic cues and expressions)
- static: frontend shell, vendored Three.js/VRM, 3D anime VRM models
"""
from __future__ import annotations

import asyncio
import contextlib
import json
import logging

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .agent import Agent
from .config import settings
from .memory import MemoryStore
from .personas import registry as personas
from .providers import chain
from .schemas import ChatRequest, ChatResponse, HabitCreate, JournalEntry, SessionCreate
from .tts import is_configured as speech_configured, worker_status
from . import local_runtime

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("feeling.main")

FRONTEND = settings.frontend_dir
memory = MemoryStore(settings.db_path)
agent = Agent(memory)


class FactUpsert(BaseModel):
    session_id: str
    key: str = Field(min_length=1, max_length=24)
    value: str = Field(min_length=1, max_length=120)


class ThoughtCardCreate(BaseModel):
    session_id: str = ""
    situation: str = Field(min_length=1, max_length=200)
    hurt: str = Field(default="", max_length=200)
    reframe: str = Field(default="", max_length=240)
    let_go: str = Field(default="", max_length=180)


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    reaper = asyncio.create_task(local_runtime.reap()) if settings.local_mode else None
    try:
        yield
    finally:
        if reaper:
            agent.pause_maintenance(clear=True)
            reaper.cancel()
            await asyncio.gather(reaper, return_exceptions=True)
            await local_runtime.shutdown()
        memory.close()


app = FastAPI(title="Feeling Agent", version="4.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)


# ---------------------------------------------------------------------------
# REST
# ---------------------------------------------------------------------------

@app.get("/api/health")
async def health():
    providers = await chain.health()
    tts = await worker_status()
    active_model = (
        settings.gemini_model
        if settings.llm_provider == "gemini" and settings.gemini_api_key
        else (settings.openai_model if settings.openai_api_key else "demo")
    )
    return {
        "status": "ok",
        "app": "feeling-agent",
        "version": "4.0.0",
        "cloud_api": not (settings.local_mode or settings.demo_mode),
        "local": settings.local_mode,
        "model": local_runtime.CHAT_NAME if settings.local_mode else active_model,
        "providers": providers,
        "tts": tts,
        "asr_enabled": settings.asr_enabled,
        "cloud_asr_ready": not settings.local_mode and bool(settings.gemini_api_key),
        "asr": (local_runtime.audio.status["asr"] if local_runtime.audio.can_listen else "missing") if settings.local_mode else None,
    }


@app.get("/api/config")
def config():
    return {
        "personas": personas.list(),
        "local": settings.local_mode,
        "temporary_data": str(settings.db_path) == ":memory:",
        "tts_engine": "qwen3-tts" if settings.local_mode else "fish-audio",
        "asr_engine": "sensevoice" if settings.local_mode else "browser",
        "tts_enabled": settings.tts_enabled,
        "tts_ready": speech_configured(),
        "voice_options": local_runtime.VOICE_CHOICES if settings.local_mode else {},
        "asr_enabled": settings.asr_enabled,
        "cloud_asr_ready": not settings.local_mode and bool(settings.gemini_api_key),
        "llm_provider": settings.llm_provider,
        "demo_mode": settings.demo_mode,
    }


@app.get("/api/personas")
def list_personas():
    return personas.list()


@app.get("/api/checkin")
def checkin(session_id: str = "", persona: str = "cheng"):
    return agent.build_checkin(session_id or None, persona)


@app.get("/api/insights")
def insights(session_id: str = ""):
    return {
        "facts": memory.facts(session_id, limit=-1) if session_id else [],
        "summary": memory.latest_summary(session_id) if session_id else None,
        "mood_timeline": memory.mood_timeline(session_id or None, days=14.0, limit=30),
        "thought_cards": memory.thought_cards(session_id or None, limit=20),
        "journal": memory.journal_since(30.0),
        "habits": memory.habit_list(),
    }


# ---- Local PCM recognition or cloud audio transcription ----

@app.post("/api/asr")
async def transcribe_audio(request: Request):
    if not settings.asr_enabled:
        raise HTTPException(status_code=403, detail="语音输入已关闭")
    if settings.local_mode:
        if request.headers.get("content-type", "").split(";")[0] != "audio/pcm":
            raise HTTPException(status_code=415, detail="需要单声道 16 kHz PCM16 音频")
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > 16000 * 2 * 90:
                raise HTTPException(status_code=413, detail="单次录音请限制在 90 秒内")
            data.extend(chunk)
        if not data or len(data) % 2:
            return {"text": ""}
        try:
            return {"text": await local_runtime.audio.transcribe(data)}
        except (RuntimeError, OSError, TimeoutError) as exc:
            raise HTTPException(status_code=503, detail="本地识别未就绪，请稍后重试") from exc
    gemini = chain.gemini()
    if gemini is None:
        raise HTTPException(status_code=503, detail="未配置 GEMINI_API_KEY，无法使用云端语音识别")
    data = await request.body()
    if not data:
        return {"text": ""}
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="音频文件过大")
    mime = (request.headers.get("content-type") or "audio/webm").split(";")[0].strip()
    try:
        text = await gemini.transcribe_audio(data, mime_type=mime)
        return {"text": text}
    except Exception as exc:  # noqa: BLE001
        log.warning("cloud ASR failed: %s", exc)
        raise HTTPException(status_code=502, detail=f"语音识别失败：{str(exc)[:120]}") from exc


# ---- sessions ----

@app.post("/api/sessions")
def create_session(request: SessionCreate):
    session_id = memory.create_session(request.persona)
    return {"session_id": session_id, "persona": request.persona}


@app.get("/api/sessions")
def list_sessions():
    return memory.list_sessions()


@app.get("/api/sessions/{session_id}/messages")
def session_messages(session_id: str):
    return memory.recent_messages(session_id, 200)


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str):
    memory.delete_session(session_id)
    return {"ok": True}


# ---- chat (REST compatibility) ----

@app.post("/api/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    session_id = request.session_id or memory.create_session(request.persona)
    state: dict = {}

    async def emit(event: dict) -> None:
        if event.get("type") == "reply_delta":
            state["reply"] = state.get("reply", "") + event["text"]
        elif event.get("type") == "meta":
            state.update({k: event[k] for k in ("emotion", "intensity", "action") if k in event})
        elif event.get("type") == "reply_end":
            state["done"] = True

    result = await agent.run_turn(session_id, request.persona, request.message, emit, want_audio=False)
    return ChatResponse(
        reply=state.get("reply", result.get("reply", "")),
        emotion=result.get("emotion", "calm"),
        intensity=result.get("intensity", 0.5),
        action=result.get("action"),
        crisis=result.get("crisis", False),
        model=result.get("model", "none"),
        session_id=session_id,
    )


# ---- journal / habits / facts / thought cards ----

@app.get("/api/journal")
def journal(days: int = 30):
    return memory.journal_since(float(min(days, 365)))


@app.post("/api/journal")
def add_journal(entry: JournalEntry):
    return memory.add_journal(entry.text, entry.emotion, entry.intensity)


@app.get("/api/habits")
def habits():
    return memory.habit_list()


@app.post("/api/habits")
def create_habit(request: HabitCreate):
    return memory.habit_create(request.name, request.goal)


@app.post("/api/habits/{habit_id}/check")
def check_habit(habit_id: int):
    return {"ok": memory.habit_check(habit_id)}


@app.get("/api/memory/facts")
def facts(session_id: str):
    return memory.facts(session_id, limit=-1)


@app.post("/api/memory/facts")
def upsert_fact(item: FactUpsert):
    memory.upsert_fact(item.session_id, item.key.strip(), item.value.strip())
    return {"ok": True}


@app.delete("/api/memory/facts")
def remove_fact(session_id: str, key: str):
    memory.delete_fact(session_id, key)
    return {"ok": True}


@app.post("/api/thought-cards")
def create_thought_card(card: ThoughtCardCreate):
    return memory.add_thought_card(
        card.session_id or "default",
        card.situation,
        card.hurt,
        card.reframe,
        card.let_go,
    )


@app.get("/api/export")
def export():
    return memory.export_all()


@app.post("/api/memory/clear")
async def clear_memory():
    agent.pause_maintenance(clear=True)
    memory.clear_all()
    if settings.local_mode:
        from .knowledge import clear_cache
        clear_cache()
        for shelf in _reading_shelves.values():
            shelf.clear()
    return {"ok": True}


# ---------------------------------------------------------------------------
# WebSocket
# ---------------------------------------------------------------------------

_reading_shelves: dict[int, dict] = {}


@app.websocket("/ws/chat")
async def ws_chat(websocket: WebSocket):
    if settings.local_mode:
        from urllib.parse import urlparse
        origin = websocket.headers.get("origin")
        if origin and urlparse(origin).netloc != websocket.headers.get("host"):
            await websocket.close(code=1008)
            return
    await websocket.accept()
    persona_id = websocket.query_params.get("persona", "cheng")
    session_id = websocket.query_params.get("session_id")
    if not session_id or not memory.get_session(session_id):
        session_id = memory.create_session(persona_id)
    turn_task: asyncio.Task | None = None
    turn_counter = 0
    muted_turn = -1
    from . import reading
    shelf = {}
    _reading_shelves[id(websocket)] = shelf

    async def send(event: dict) -> None:
        await websocket.send_text(json.dumps(event, ensure_ascii=False))

    await send({
        "type": "hello",
        "session_id": session_id,
        "persona": personas.load(persona_id),
        "config": {
            "asr_enabled": settings.asr_enabled,
            "tts_engine": "qwen3-tts" if settings.local_mode else "fish-audio",
        },
    })

    async def run_turn(who, incoming, emit, voice, scene, moment, voice_id, research, adult, adult_fresh):
        try:
            if research and research.get("ticket") is not None:
                research["shelf"].clear()
                ticket = reading.request(research["ticket"])
                query = reading.valid(ticket[0], ticket[1]) if ticket else ""
                if not query:
                    await emit({"type": "sources", "kind": ticket[0] if ticket else "wiki",
                                "query": "", "items": [], "error": "请只填公开主题或城市名，去掉联系方式和私人信息。"})
                    await emit({"type": "reply_end", "audible": False, "silent": True})
                    return
                incoming = "查" + reading.LABEL[ticket[0]] + " · " + query
            await agent.run_turn(session_id, who, incoming, emit, voice, scene=scene, moment=moment,
                                 voice_id=voice_id, reading=research, adult=adult, adult_fresh=adult_fresh)
        except (WebSocketDisconnect, asyncio.CancelledError):
            raise
        except Exception as exc:
            log.warning("Turn failed (%s)", type(exc).__name__)
            with contextlib.suppress(WebSocketDisconnect, RuntimeError):
                await emit({"type": "error", "message": "刚才那句没能回应，请再试一次。"})

    def _done(_task: asyncio.Task) -> None:
        nonlocal turn_task
        if not _task.cancelled() and _task.exception():
            log.warning("Turn ended early (%s)", type(_task.exception()).__name__)
        if turn_task is _task:
            turn_task = None

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                message = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if not isinstance(message, dict):
                continue
            kind = message.get("type")

            if kind == "ping":
                await send({"type": "pong"})

            elif kind == "warm" and settings.local_mode:
                local_runtime.warm(bool(message.get("voice")), bool(message.get("listen")))

            elif kind == "forget_lookup":
                shelf.clear()

            elif kind == "set_persona":
                new_persona = str(message.get("persona", "cheng"))[:40]
                persona_id = new_persona
                memory.set_session_persona(session_id, new_persona)
                await send({"type": "persona_changed", "persona": personas.load(new_persona)})

            elif kind == "mute_turn" and settings.local_mode:
                if message.get("turn") == turn_counter:
                    muted_turn = turn_counter

            elif kind == "interrupt":
                if turn_task and not turn_task.done():
                    turn_task.cancel()
                    turn_task = None
                await send({"type": "interrupted", "turn": turn_counter})

            elif kind == "user_text" or (kind == "voice_sample" and settings.local_mode):
                preview = kind == "voice_sample"
                text = str(message.get("text", "")).strip()[:4000]
                if not preview and not text:
                    continue
                # A muted client can start another turn during pending audio.
                if turn_task and not turn_task.done():
                    turn_task.cancel()
                want_audio = bool(message.get("want_audio", True))
                turn_counter += 1

                async def emit(event: dict, turn: int = turn_counter) -> bool | None:
                    if turn != turn_counter:
                        return False
                    if turn == muted_turn and event.get("type") in {"chunk", "header", "audio_error", "end"}:
                        return False
                    payload = {**event, "turn": turn}
                    await websocket.send_text(json.dumps(payload, ensure_ascii=False))

                voice_id = (local_runtime.voice_for(persona_id, message.get("voice_id"))
                            if settings.local_mode else None)
                if preview:
                    from .companions import preview as sound_check
                    turn_task = asyncio.create_task(sound_check(persona_id, emit, voice_id, message.get("situation")))
                else:
                    turn_task = asyncio.create_task(
                        run_turn(persona_id, text, emit, want_audio, str(message.get("scene", ""))[:12],
                                 message.get("moment") if settings.local_mode else None, voice_id,
                                 reading.options(message, shelf) if settings.local_mode else None,
                                 settings.local_mode and message.get("adult") is True,
                                 settings.local_mode and message.get("adult_fresh") is True)
                    )
                turn_task.add_done_callback(_done)

    except WebSocketDisconnect:
        pass
    finally:
        _reading_shelves.pop(id(websocket), None)
        if turn_task and not turn_task.done():
            turn_task.cancel()
            await asyncio.gather(turn_task, return_exceptions=True)


# ---------------------------------------------------------------------------
# static frontend + 3D VRM assets
# ---------------------------------------------------------------------------

app.mount("/assets", StaticFiles(directory=FRONTEND / "assets"), name="assets")
app.mount("/vrm", StaticFiles(directory=FRONTEND / "vrm"), name="vrm")
app.mount("/vendor", StaticFiles(directory=FRONTEND / "vendor"), name="vendor")


@app.get("/{path:path}")
def spa(path: str):
    requested = FRONTEND / path
    headers = {}
    if path.endswith((".html", ".js", ".css", ".json")) or path == "":
        headers["Cache-Control"] = "no-cache"
    if path and requested.is_file() and FRONTEND in requested.resolve().parents:
        return FileResponse(requested, headers=headers)
    return FileResponse(FRONTEND / "index.html", headers=headers)

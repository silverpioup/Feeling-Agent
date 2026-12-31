"""API schemas: REST models and the WebSocket event vocabulary."""
from __future__ import annotations

from typing import Literal, TypedDict

from pydantic import BaseModel, Field

Emotion = Literal["calm", "sad", "angry", "anxious", "hurt", "happy", "warm", "tired", "surprise"]


# ---------------------------------------------------------------------------
# REST
# ---------------------------------------------------------------------------

class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=6000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    history: list[Message] = Field(default_factory=list, max_length=20)
    persona: str = Field(default="cheng", max_length=40)
    session_id: str | None = None


class ChatResponse(BaseModel):
    reply: str
    emotion: Emotion
    intensity: float = Field(ge=0, le=1)
    action: str | None = None
    crisis: bool = False
    model: str
    session_id: str


class SessionCreate(BaseModel):
    persona: str = Field(default="cheng", max_length=40)


class JournalEntry(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    emotion: Emotion = "calm"
    intensity: float = Field(default=0.5, ge=0, le=1)


class HabitCreate(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    goal: str = Field(default="", max_length=200)


# ---------------------------------------------------------------------------
# WebSocket protocol (documentation via TypedDict; events are plain dicts)
#
# client -> server:
#   {"type":"user_text","text":str,"want_audio":bool}
#   {"type":"interrupt"}
#   {"type":"ping"}
#
# server -> client:
#   {"type":"hello","session_id":str,"persona":dict,"config":dict}
#   {"type":"status","state":"thinking|speaking|listening|idle","label":str}
#   {"type":"meta","emotion":str,"intensity":float,"action":str|None,
#    "expression":str,"motion":dict|None,"tool":dict|None,"crisis":bool,"kind":str|None,"model":str}
#   {"type":"reply_delta","text":str}
#   {"type":"reply_end"}
#   {"type":"tool","name":str,"args":dict}
#   {"type":"audio","type":"header|chunk|end","...":any}
#   {"type":"interrupted"}
#   {"type":"error","message":str}
# ---------------------------------------------------------------------------

class WsUserText(TypedDict):
    type: Literal["user_text"]
    text: str
    want_audio: bool


class WsInterrupt(TypedDict):
    type: Literal["interrupt"]

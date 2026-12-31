"""Central settings. Loaded once from .env; everything else imports `settings`."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")


def _bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    # ---- runtime ----
    host: str = os.getenv("HOST", "127.0.0.1")
    port: int = _int("PORT", 8000)

    # Local installs keep the existing cloud .env untouched. The marker is
    # written only after the engine, weights and dependencies have passed QA.
    engines: Path = ROOT / "engines"
    mode: str = os.getenv("FEELING_MODE", "auto").strip().lower()
    demo_mode: bool = _bool("DEMO_MODE", False) or mode == "demo"
    local_mode: bool = not demo_mode and (
        mode == "local" or (mode == "auto" and (
            (engines / "use-local").is_file() or os.getenv("LLM_PROVIDER", "").lower() == "local"
        ))
    )
    idle_seconds: int = max(60, _int("LOCAL_IDLE_SECONDS", 600))
    local_context: int = max(4096, min(32768, _int("LOCAL_CONTEXT", 8192)))
    llm_provider: str = "local" if local_mode else os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "").strip()
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
    gemini_base_url: str = os.getenv("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com").strip()

    openai_base_url: str = os.getenv("OPENAI_BASE_URL", "").strip()
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "").strip()
    openai_model: str = os.getenv("OPENAI_MODEL", "").strip()

    request_timeout: int = _int("MODEL_TIMEOUT", 60)

    # ---- TTS (Fish Audio API) ----
    tts_enabled: bool = _bool("TTS_ENABLED", True)
    fish_api_key: str = os.getenv("FISH_API_KEY", "").strip()
    fish_base_url: str = os.getenv("FISH_BASE_URL", "https://api.fish.audio").strip()
    fish_model: str = os.getenv("FISH_MODEL", "s2-pro").strip()
    fish_sample_rate: int = _int("FISH_SAMPLE_RATE", 24000)
    fish_timeout: int = _int("FISH_TIMEOUT", 45)
    fish_reference_id: str = os.getenv("FISH_REFERENCE_ID", "").strip()
    fish_voice_cheng: str = os.getenv("FISH_VOICE_CHENG", "").strip()
    fish_voice_nuan: str = os.getenv("FISH_VOICE_NUAN", "").strip()
    fish_voice_lin: str = os.getenv("FISH_VOICE_LIN", "").strip()

    # ---- ASR ----
    asr_enabled: bool = _bool("ASR_ENABLED", True)

    # ---- memory / data ----
    data_dir: Path = Path(os.getenv("DATA_DIR", ROOT / "data"))
    db_path: Path = Path(os.getenv("DB_PATH", ROOT / "data" / "feeling_agent.db"))
    personas_dir: Path = Path(os.getenv("PERSONAS_DIR", ROOT / "data" / "personas"))

    # ---- agent ----
    history_window: int = _int("HISTORY_WINDOW", 20)
    summary_every: int = _int("SUMMARY_EVERY", 8)
    fact_every: int = _int("FACT_EVERY", 3)
    max_reply_chars: int = _int("MAX_REPLY_CHARS", 400)
    max_requests_per_minute: int = _int("MAX_REQUESTS_PER_MINUTE", 30)

    # ---- frontend ----
    frontend_dir: Path = ROOT / "frontend"

    def fish_voice_for(self, persona_id: str, fallback: str = "") -> str:
        mapping = {
            "cheng": self.fish_voice_cheng,
            "nuan": self.fish_voice_nuan,
            "lin": self.fish_voice_lin,
        }
        return mapping.get(persona_id, "") or fallback or self.fish_reference_id


settings = Settings()

__all__ = ["settings", "ROOT"]

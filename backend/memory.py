"""Local-first memory store (SQLite, WAL).

Stores:
- sessions + messages
- rolling summaries & key user facts (editable by user and updated by Agent)
- thought_cards (structured emotional unpacking cards created by the Agent)
- mood journal entries, habits and check-ins
- mood timeline aggregation for the companion sanctuary
"""
from __future__ import annotations

import sqlite3
import threading
import time
import uuid
from datetime import datetime
from pathlib import Path

_SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    persona TEXT NOT NULL DEFAULT 'cheng',
    title TEXT NOT NULL DEFAULT '',
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    persona TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    response_goal TEXT NOT NULL DEFAULT '',
    response_beat TEXT NOT NULL DEFAULT '',
    private_topic INTEGER NOT NULL DEFAULT 0,
    private_start INTEGER NOT NULL DEFAULT 0,
    emotion TEXT NOT NULL DEFAULT 'calm',
    intensity REAL NOT NULL DEFAULT 0,
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, id);
CREATE TABLE IF NOT EXISTS summaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    start_id INTEGER NOT NULL,
    end_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS facts (
    session_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    updated_at REAL NOT NULL,
    PRIMARY KEY (session_id, key)
);
CREATE TABLE IF NOT EXISTS thought_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    situation TEXT NOT NULL,
    hurt TEXT NOT NULL DEFAULT '',
    reframe TEXT NOT NULL DEFAULT '',
    let_go TEXT NOT NULL DEFAULT '',
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_thought_cards_session ON thought_cards(session_id, id);
CREATE TABLE IF NOT EXISTS journal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    emotion TEXT NOT NULL DEFAULT 'calm',
    intensity REAL NOT NULL DEFAULT 0,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    goal TEXT NOT NULL DEFAULT '',
    created_at REAL NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS habit_checks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    checked_at REAL NOT NULL,
    note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_checks_habit ON habit_checks(habit_id, checked_at);
"""


def _now() -> float:
    return time.time()


class MemoryStore:
    def __init__(self, db_path: Path | str):
        self.path = Path(db_path) if db_path != ":memory:" else Path(":memory:")
        self._in_memory = str(db_path) == ":memory:"
        if not self._in_memory:
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        if not self._in_memory:
            self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA busy_timeout=5000")
        with self._lock:
            self._conn.executescript(_SCHEMA)
            # Session.persona is the current participant, not necessarily
            # the author of old lines. Do not guess legacy speaker names.
            with self._conn:
                self._conn.execute("BEGIN IMMEDIATE")
                cols = {r["name"] for r in self._conn.execute("PRAGMA table_info(messages)")}
                if "persona" not in cols:
                    self._conn.execute("ALTER TABLE messages ADD COLUMN persona TEXT NOT NULL DEFAULT ''")
                # Only the chosen conversational act and visible gesture are
                # remembered. No private reasoning or retrieved document.
                for key in ("response_goal", "response_beat"):
                    if key not in cols:
                        self._conn.execute(f"ALTER TABLE messages ADD COLUMN {key} TEXT NOT NULL DEFAULT ''")
                for key in ("private_topic", "private_start"):
                    if key not in cols:
                        self._conn.execute(f"ALTER TABLE messages ADD COLUMN {key} INTEGER NOT NULL DEFAULT 0")

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    # ---------------- sessions ----------------
    def create_session(self, persona: str = "cheng", title: str = "") -> str:
        session_id = uuid.uuid4().hex[:16]
        now = _now()
        with self._lock:
            self._conn.execute(
                "INSERT INTO sessions (id, persona, title, created_at, updated_at) VALUES (?,?,?,?,?)",
                (session_id, persona, title, now, now),
            )
            self._conn.commit()
        return session_id

    def get_session(self, session_id: str) -> dict | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        return dict(row) if row else None

    def list_sessions(self, limit: int = 50) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM sessions ORDER BY updated_at DESC LIMIT ?", (limit,)
            ).fetchall()
        return [dict(r) for r in rows]

    def delete_session(self, session_id: str) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
            self._conn.commit()

    def touch_session(self, session_id: str, title: str | None = None) -> None:
        with self._lock:
            if title is None:
                self._conn.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (_now(), session_id))
            else:
                self._conn.execute(
                    "UPDATE sessions SET updated_at = ?, title = ? WHERE id = ?",
                    (_now(), title, session_id),
                )
            self._conn.commit()

    def set_session_persona(self, session_id: str, persona: str) -> None:
        with self._lock:
            self._conn.execute(
                "UPDATE sessions SET persona = ?, updated_at = ? WHERE id = ?",
                (persona, _now(), session_id),
            )
            self._conn.commit()

    # ---------------- messages ----------------
    def append_message(
        self,
        session_id: str,
        role: str,
        content: str,
        emotion: str = "calm",
        intensity: float = 0.0,
        *, persona: str = "", goal: str = "", beat: str = "", private_topic: bool = False,
        private_start: bool = False,
    ) -> int:
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO messages (session_id, role, content, emotion, intensity, created_at, persona, "
                "response_goal, response_beat, private_topic, private_start) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (session_id, role, content, emotion, intensity, _now(), persona, goal, beat,
                 int(private_topic), int(private_start)),
            )
            self._conn.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (_now(), session_id))
            self._conn.commit()
        return int(cur.lastrowid)

    def recent_messages(self, session_id: str, n: int = 16) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT role, content, emotion, intensity, created_at, persona, response_goal, response_beat, "
                "private_topic, private_start FROM messages WHERE session_id = ? "
                "ORDER BY id DESC LIMIT ?",
                (session_id, n),
            ).fetchall()
        return [dict(r) for r in reversed(rows)]

    def message_range(self, session_id: str, start_id: int, end_id: int) -> list[dict]:
        """For summary, fact extraction and recall tools. Exclude private turns."""
        with self._lock:
            rows = self._conn.execute(
                "SELECT id, role, content, emotion, intensity, persona FROM messages "
                "WHERE session_id = ? AND id >= ? AND id <= ? AND private_topic = 0 ORDER BY id",
                (session_id, start_id, end_id),
            ).fetchall()
        return [dict(r) for r in rows]

    def count_user_messages(self, session_id: str) -> int:
        with self._lock:
            row = self._conn.execute(
                "SELECT COUNT(*) AS n FROM messages WHERE session_id = ? AND role = 'user'",
                (session_id,),
            ).fetchone()
        return int(row["n"])

    def last_message_id(self, session_id: str) -> int:
        with self._lock:
            row = self._conn.execute(
                "SELECT MAX(id) AS m FROM messages WHERE session_id = ?", (session_id,)
            ).fetchone()
        return int(row["m"] or 0)

    def mood_timeline(self, session_id: str | None = None, days: float = 14.0, limit: int = 40) -> list[dict]:
        cutoff = _now() - days * 86400
        with self._lock:
            if session_id:
                rows = self._conn.execute(
                    "SELECT emotion, intensity, created_at, substr(content, 1, 36) AS snippet "
                    "FROM messages WHERE session_id = ? AND role = 'user' AND private_topic = 0 AND created_at >= ? "
                    "ORDER BY id DESC LIMIT ?",
                    (session_id, cutoff, limit),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT emotion, intensity, created_at, substr(content, 1, 36) AS snippet "
                    "FROM messages WHERE role = 'user' AND private_topic = 0 AND created_at >= ? "
                    "ORDER BY id DESC LIMIT ?",
                    (cutoff, limit),
                ).fetchall()
        return [dict(r) for r in reversed(rows)]

    # ---------------- summaries ----------------
    def set_summary(self, session_id: str, start_id: int, end_id: int, text: str) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO summaries (session_id, start_id, end_id, text, created_at) VALUES (?,?,?,?,?)",
                (session_id, start_id, end_id, text, _now()),
            )
            self._conn.commit()

    def latest_summary(self, session_id: str) -> dict | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM summaries WHERE session_id = ? ORDER BY id DESC LIMIT 1",
                (session_id,),
            ).fetchone()
        return dict(row) if row else None

    def last_summary_end(self, session_id: str) -> int:
        row = self.latest_summary(session_id)
        return int(row["end_id"]) if row else 0

    # ---------------- facts ----------------
    def upsert_fact(self, session_id: str, key: str, value: str) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO facts (session_id, key, value, updated_at) VALUES (?,?,?,?) "
                "ON CONFLICT(session_id, key) DO UPDATE SET value = excluded.value, "
                "updated_at = excluded.updated_at",
                (session_id, key, value, _now()),
            )
            self._conn.commit()

    def fact_value(self, session_id: str, key: str) -> str:
        with self._lock:
            row = self._conn.execute(
                "SELECT value FROM facts WHERE session_id = ? AND key = ?", (session_id, key)
            ).fetchone()
        return row["value"] if row else ""

    def delete_fact(self, session_id: str, key: str) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM facts WHERE session_id = ? AND key = ?", (session_id, key))
            self._conn.commit()

    def facts(self, session_id: str, limit: int = 20) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT key, value, updated_at FROM facts WHERE session_id = ? ORDER BY updated_at DESC LIMIT ?",
                (session_id, limit),
            ).fetchall()
        return [dict(r) for r in rows]

    # ---------------- thought cards ----------------
    def add_thought_card(
        self,
        session_id: str,
        situation: str,
        hurt: str = "",
        reframe: str = "",
        let_go: str = "",
    ) -> dict:
        now = _now()
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO thought_cards (session_id, situation, hurt, reframe, let_go, created_at) "
                "VALUES (?,?,?,?,?,?)",
                (session_id, situation, hurt, reframe, let_go, now),
            )
            self._conn.commit()
            return {
                "id": int(cur.lastrowid),
                "session_id": session_id,
                "situation": situation,
                "hurt": hurt,
                "reframe": reframe,
                "let_go": let_go,
                "created_at": now,
            }

    def thought_cards(self, session_id: str | None = None, limit: int = 20) -> list[dict]:
        with self._lock:
            if session_id:
                rows = self._conn.execute(
                    "SELECT * FROM thought_cards WHERE session_id = ? ORDER BY id DESC LIMIT ?",
                    (session_id, limit),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM thought_cards ORDER BY id DESC LIMIT ?",
                    (limit,),
                ).fetchall()
        return [dict(r) for r in rows]

    # ---------------- journal ----------------
    def add_journal(self, text: str, emotion: str, intensity: float) -> dict:
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO journal (text, emotion, intensity, created_at) VALUES (?,?,?,?)",
                (text, emotion, intensity, _now()),
            )
            self._conn.commit()
            return {"id": int(cur.lastrowid), "text": text, "emotion": emotion, "intensity": intensity}

    def journal_recent(self, n: int = 10) -> list[dict]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM journal ORDER BY id DESC LIMIT ?", (n,)).fetchall()
        return [dict(r) for r in rows]

    def journal_since(self, days: float) -> list[dict]:
        cutoff = _now() - days * 86400
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM journal WHERE created_at >= ? ORDER BY id", (cutoff,)
            ).fetchall()
        return [dict(r) for r in rows]

    # ---------------- habits ----------------
    def habit_create(self, name: str, goal: str = "") -> dict:
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO habits (name, goal, created_at) VALUES (?,?,?)",
                (name, goal, _now()),
            )
            self._conn.commit()
            return {"id": int(cur.lastrowid), "name": name, "goal": goal}

    def habit_list(self) -> list[dict]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM habits WHERE archived = 0 ORDER BY id").fetchall()
        habits = []
        for row in rows:
            item = dict(row)
            checks = self._conn.execute(
                "SELECT checked_at FROM habit_checks WHERE habit_id = ? AND checked_at >= ? ORDER BY checked_at",
                (item["id"], _now() - 86400),
            ).fetchall()
            today = datetime.fromtimestamp(_now()).date()
            item["today_checked"] = any(
                datetime.fromtimestamp(c["checked_at"]).date() == today for c in checks
            )
            item["streak"] = self._streak_locked(item["id"])
            habits.append(item)
        return habits

    def _streak_locked(self, habit_id: int) -> int:
        rows = self._conn.execute(
            "SELECT checked_at FROM habit_checks WHERE habit_id = ? ORDER BY checked_at DESC",
            (habit_id,),
        ).fetchall()
        days = sorted({datetime.fromtimestamp(r["checked_at"]).date() for r in rows}, reverse=True)
        today = datetime.fromtimestamp(_now()).date()
        if not days or (today - days[0]).days > 1:
            return 0
        streak = 1
        for prev, cur in zip(days, days[1:]):
            if (prev - cur).days == 1:
                streak += 1
            else:
                break
        return streak

    def habit_check(self, habit_id: int, note: str = "") -> bool:
        today = datetime.fromtimestamp(_now()).date()
        with self._lock:
            row = self._conn.execute("SELECT id FROM habits WHERE id = ?", (habit_id,)).fetchone()
            if not row:
                return False
            done = self._conn.execute(
                "SELECT id, checked_at FROM habit_checks WHERE habit_id = ? AND checked_at >= ?",
                (habit_id, _now() - 86400),
            ).fetchone()
            if done and datetime.fromtimestamp(done["checked_at"]).date() == today:
                return False
            self._conn.execute(
                "INSERT INTO habit_checks (habit_id, checked_at, note) VALUES (?,?,?)",
                (habit_id, _now(), note),
            )
            self._conn.commit()
        return True

    # ---------------- privacy ----------------
    def export_all(self) -> dict:
        with self._lock:
            tables = (
                "sessions", "messages", "summaries", "facts",
                "thought_cards", "journal", "habits", "habit_checks",
            )
            payload: dict = {}
            for table in tables:
                rows = self._conn.execute(f"SELECT * FROM {table}").fetchall()
                payload[table] = [dict(r) for r in rows]
        return payload

    def clear_all(self) -> None:
        with self._lock:
            for table in (
                "messages", "summaries", "facts", "thought_cards",
                "journal", "habit_checks", "habits", "sessions",
            ):
                self._conn.execute(f"DELETE FROM {table}")
            self._conn.commit()

    # ---------------- housekeeping ----------------
    def prune(self, max_messages_per_session: int = 4000) -> None:
        with self._lock:
            rows = self._conn.execute(
                "SELECT session_id, COUNT(*) AS n FROM messages GROUP BY session_id"
            ).fetchall()
            for row in rows:
                if row["n"] > max_messages_per_session:
                    excess = row["n"] - max_messages_per_session
                    self._conn.execute(
                        "DELETE FROM messages WHERE id IN ("
                        "SELECT id FROM messages WHERE session_id = ? ORDER BY id LIMIT ?)",
                        (row["session_id"], excess),
                    )
            self._conn.commit()

"""Voice casting shared by the app, the isolated GPU worker and setup.

Only authored, checksummed synthetic takes can be used as acoustic prompts.
Nothing in a request is a path, speaker embedding or reference recording.
"""
from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STUDIO = ROOT / "data" / "voice_cast"
SCORES = ("near", "soft", "bright")
# A pre-studio installation can still speak until its single TTS model is upgraded.
CLASSIC = {
    "cheng": {"Serena": "温柔 · Serena", "Vivian": "明亮 · Vivian"},
    "lin": {"Ryan": "低缓 · Ryan", "Aiden": "清朗 · Aiden", "Dylan": "京腔 · Dylan"},
    "nuan": {"Vivian": "明亮 · Vivian", "Serena": "温柔 · Serena"},
}


@dataclass(frozen=True)
class Take:
    path: Path
    words: str


@dataclass(frozen=True)
class Voice:
    owner: str
    label: str
    takes: dict[str, Take]


def register(tone, care=False):
    if care or tone in {"轻声", "安慰", "担心", "心疼", "歉意"}:
        return "soft"
    if tone in {"高兴", "惊喜", "打趣"}:
        return "bright"
    return "near"


def read_cast(directory=STUDIO):
    manifest = json.loads((directory / "cast.json").read_text(encoding="utf-8"))
    if manifest["version"] != 1:
        raise ValueError("Unsupported local voice manifest")
    cast = {}
    for row in manifest["voices"]:
        key, owner = row["id"], row["persona"]
        if owner not in CLASSIC or not re.fullmatch(owner + r"_[a-z0-9]{1,18}", key) or key in cast:
            raise ValueError("Invalid voice ID")
        takes = {}
        for kind in SCORES:
            data = row["takes"][kind]
            words = data["text"]
            path = (directory / f"{key}-{kind}.flac").resolve()
            if (path.parent != directory.resolve() or not path.is_file() or
                    not 2000 < path.stat().st_size < 2_000_000 or
                    not isinstance(words, str) or not 2 <= len(words) <= 90 or
                    hashlib.sha256(path.read_bytes()).hexdigest() != data["sha256"]):
                raise ValueError("Missing or damaged voice take " + path.name)
            takes[kind] = Take(path, words)
        cast[key] = Voice(owner, row["label"], takes)
    if {voice.owner for voice in cast.values()} != set(CLASSIC):
        raise ValueError("The local cast is incomplete")
    return cast


def installed_cast(engines, directory=STUDIO):
    # Both binary and score must be present. A partial download (.part or
    # .ranges) is never used. Installer also verifies the full weight hashes.
    pack = engines / "actors"
    if not (pack / "model.safetensors").is_file() or not (directory / "cast.json").is_file():
        return {}
    return read_cast(directory)


def choices(cast):
    if not cast:
        return CLASSIC
    return {
        who: {key: entry.label for key, entry in cast.items() if entry.owner == who}
        for who in CLASSIC
    }


"""Offline contracts for the synthetic studio and sound-driven articulation."""
from dataclasses import dataclass
from hashlib import sha256
import json
import sys
from types import SimpleNamespace

import numpy as np
import pytest

from backend import articulation as art, local_runtime as runtime
from backend.performance import voice_frames
from scripts import voice_cast as cast, voice_worker


@pytest.fixture
def library(tmp_path):
    folder = tmp_path / "studio"
    folder.mkdir()
    records = []
    for name in ("cheng", "lin", "nuan", "cheng"):
        key = name + "_" + str(len(records))
        takes = {}
        for mode in cast.SCORES:
            clip = (key + mode).encode("ascii") * 400
            (folder / f"{key}-{mode}.flac").write_bytes(clip)
            takes[mode] = {"text": "测试" + mode, "sha256": sha256(clip).hexdigest()}
        records.append({"id": key, "persona": name, "label": name, "takes": takes})
    (folder / "cast.json").write_text(json.dumps({"version": 1, "voices": records}), encoding="utf8")
    return folder


def test_cast_is_only_available_with_installed_pack(library, monkeypatch):
    pack = library.parent / "actors"
    pack.mkdir()
    (pack / "model.safetensors.part").touch()
    assert not cast.installed_cast(library.parent, library)
    (pack / "model.safetensors").touch()
    bank = cast.installed_cast(library.parent, library)
    assert len(bank) == 4
    monkeypatch.setattr(runtime, "VOICE_CHOICES", cast.choices(bank))
    assert runtime.voice_for("cheng", "cheng_3") == "cheng_3"
    for old in (None, "Serena", "lin_1", [], "../../other", "nuan_2"):
        assert runtime.voice_for("cheng", old) == "cheng_0"
    assert runtime.voice_for("nuan", "cheng_0") == "nuan_2"
    file = bank["cheng_0"].takes["near"].path
    clip = file.read_bytes()
    file.write_bytes(clip[:10] + b"!" + clip[11:])
    with pytest.raises(ValueError, match="damaged voice take"):
        cast.read_cast(library)


@pytest.mark.parametrize("mutation", ["cheng_../test", "lin_9", "cheng_0", "cheng_", "unrelated"])
def test_invalid_or_duplicate_actor_keys(library, mutation):
    file = library / "cast.json"
    payload = json.loads(file.read_text(encoding="utf8"))
    payload["voices"][-1]["id"] = mutation
    file.write_text(json.dumps(payload), encoding="utf8")
    with pytest.raises(ValueError, match="Invalid voice ID"):
        cast.read_cast(library)


def test_kind_tracks_the_person_not_the_phrase():
    assert cast.register("会心") == "near"
    assert cast.register("心疼") == cast.register("歉意") == "soft"
    assert cast.register("打趣") == cast.register("惊喜") == "bright"
    assert cast.register("高兴", care=True) == "soft"


def test_expression_retains_the_same_speaker_identity(library, monkeypatch):
    fake_audio = SimpleNamespace(read=lambda path, dtype: (np.ones(32000, dtype=dtype), 24000))
    monkeypatch.setitem(sys.modules, "soundfile", fake_audio)
    references = []

    @dataclass
    class Item:
        ref_spk_embedding: object
        ref_code: str

    def encode(ref_audio, ref_text, x_vector_only_mode):
        padded, rate = ref_audio
        assert not x_vector_only_mode and rate == 24000
        assert np.all(padded[:32000]) and not np.any(padded[32000:]) and len(padded) >= 38000
        item = Item(object(), ref_text)
        references.append(item)
        return [item]

    requests = []

    def speak(**options):
        requests.append(options)
        return options["voice_clone_prompt"][0]

    model = SimpleNamespace(model=SimpleNamespace(create_voice_clone_prompt=encode),
                            generate_voice_clone_streaming=speak)
    company = voice_worker.Performers(model, cast.read_cast(library))
    packet = {"speaker": "cheng_0", "persona": "cheng", "tone": "高兴"}
    bright = company.stream(packet)
    soft = company.stream(dict(packet, care=True))
    near = company.stream(dict(packet, tone="会心"))
    assert company.stream(packet) is bright and len(references) == 3
    assert bright.ref_spk_embedding is soft.ref_spk_embedding is near.ref_spk_embedding
    assert len({v.ref_code for v in (bright, soft, near)}) == 3
    assert company.reference("lin_1", "near").ref_spk_embedding is not near.ref_spk_embedding
    choices = dict(instruct="真诚地说", non_streaming_mode=True)
    lin = company.stream(dict(packet, speaker="lin_1", persona="lin", tone="安慰"), **choices)
    assert lin.ref_code == "测试soft"
    assert requests[-1]["instruct"] is None and not requests[-1]["non_streaming_mode"]
    company.stream(dict(packet, speaker="nuan_2", persona="nuan"), **choices)
    assert requests[-1]["instruct"] == "真诚地说" and requests[-1]["non_streaming_mode"]
    with pytest.raises(ValueError):
        company.stream(dict(packet, persona="nuan"))


def test_mouth_weights_and_silence():
    assert [a.shape for a in art._load()] == [(36, 48), (48,), (48, 22), (22,), (22, 6), (6,)]
    signal = np.random.default_rng(18).normal(0, .007, 960 * 8)
    pcm = np.r_[np.zeros(960), signal, np.zeros(177)].reshape(-1)
    energy, shapes = voice_frames((pcm*32767).astype("<i2").tobytes(), calibrated=True)
    assert len(energy) == len(shapes) == 10
    assert np.isfinite(shapes).all()
    assert not energy[0] and not energy[-1] and not any(shapes[0]+shapes[-1])
    for power, shape in zip(energy, shapes):
        assert 0 <= power <= 1 and len(shape) == 5
        assert sum(shape) == pytest.approx(1 if power >= .03 else 0, abs=.003)


def test_hum_closes_mouth_without_opening_other_vowels(monkeypatch):
    votes = np.eye(6)
    monkeypatch.setattr(art, "likelihood", lambda _: votes)
    jaw, shape = art.blend(None, np.ones(6), np.full((6, 5), .2))
    assert np.allclose(jaw[:5], 1) and jaw[5] < .05
    assert np.argmax(shape[:5], axis=1).tolist() == [0, 1, 2, 3, 4]
    assert shape[2, 4] > .2  # A rounded U remains just open on the current faces.


def test_calibration_absent_falls_back_to_spectral_estimate(monkeypatch):
    signal = np.sin(np.arange(960) * np.pi * 2 * 800 / 24000)
    pcm = (signal * 5000).astype("<i2").tobytes()
    monkeypatch.setattr(art, "_load", lambda: None)
    assert voice_frames(pcm, calibrated=True) == voice_frames(pcm)
    assert voice_frames(pcm, 16000, calibrated=True) == voice_frames(pcm, 16000)

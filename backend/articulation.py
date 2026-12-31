"""Map one 40 ms frame of *synthesized* Mandarin to facial controls.

The small feed-forward layer is calibrated on generated vowels and a closed
hum, never the listener's microphone. It has no text input or personal data.
The same windows and envelope are used for the analytical fallback.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import numpy as np


DATA = Path(__file__).with_name("articulation.npz")
CLASSES = "aiueom"


def _bank():
    hz = np.fft.rfftfreq(960, 1/24000)
    # A broad envelope spans several harmonics, particularly on high voices.
    centers = np.geomspace(140 + 720, 6350 + 720, 36) - 720
    width = 99 + centers * .088
    kernel = np.exp(-.5 * ((hz[:, None] - centers[None, :]) / width) ** 2)
    kernel[hz < 60] = 0
    return (kernel / (kernel.sum(axis=0) + 1e-9)).astype(np.float32)


_FILTERS = _bank()


def features(power):
    spectrum = np.log(np.maximum(1e-10, power.astype(np.float32) @ _FILTERS))
    # Relative log energy keeps the articulator independent of speaker gain.
    return np.clip(spectrum - spectrum.max(axis=1, keepdims=True), -14., 0.)


@lru_cache(maxsize=1)
def _load():
    if not DATA.is_file():
        return None
    with np.load(DATA, allow_pickle=False) as archive:
        return tuple(archive[k] for k in ("w0", "b0", "w1", "b1", "w2", "b2"))


def likelihood(power):
    weights = _load()
    if weights is None:
        return None
    w0, b0, w1, b1, w2, b2 = weights
    x = np.tanh(features(power) @ w0 + b0)
    x = np.tanh(x @ w1 + b1)
    x = x @ w2 + b2
    probability = np.exp(x - x.max(axis=1, keepdims=True))
    return probability / probability.sum(axis=1, keepdims=True)


# Rows are vowels, columns are VRM targets. A round Chinese "u" keeps a
# little jaw opening. Pure VRM U on the current meshes purses the lips shut.
_TARGETS = np.array([
    [.855, .012, .012, .066, .055],
    [.037, .825, .033, .105, .000],
    [.036, .012, .676, .018, .258],
    [.116, .165, .008, .649, .062],
    [.087, .000, .130, .033, .750],
], dtype=np.float32)


def blend(power, jaw, estimate):
    votes = likelihood(power)
    if votes is None:
        return jaw, estimate
    voiced = votes[:, :5]
    # Keep the broad-band fallback in uncertain frames and transitions.
    # The sixth class is a voiced lip seal, not a sixth open vowel.
    trust = np.clip(.24 + .71*voiced.max(axis=1, keepdims=True), .24, .94)
    shapes = (voiced @ _TARGETS) / np.maximum(1e-6, voiced.sum(axis=1, keepdims=True))
    closed = np.clip((votes[:, 5] - .39) * 1.8, 0, 1)
    jaw = jaw * (1. - .955 * closed)
    return jaw, trust*shapes + (1.-trust)*estimate


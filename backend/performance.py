"""A small performance vocabulary shared by the writer, voice and actor.

The speaker chooses an intention per breath. It belongs to the companion,
not to the person talking to them. Gestures are bounded by the authored rig.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

import numpy as np

from .utterance import direct_request


@dataclass(frozen=True)
class Direction:
    mood: str
    face: str
    level: float
    style: str
    motion: tuple[str, str, str]  # Cheng, Lin, Nuan
    voice: str
    pause_ms: int


NOTES = {
    "倾听": Direction("calm", "neutral", .54, "neutral", ("nod", "still", "nod"), "语速自然，像刚刚接到朋友的话，有回应感，句尾稍轻。", 240),
    "心疼": Direction("sad", "sad", .57, "gentle", ("heart", "nod", "heart"), "听见朋友受了委屈，心疼地放轻声音，气息稳，收尾柔和。", 315),
    "担心": Direction("anxious", "worry", .44, "gentle", ("still", "still", "nod"), "有点担心，但声音很稳，柔和地说清楚每个字。", 260),
    "轻声": Direction("calm", "neutral", .41, "whisper", ("still", "still", "still"), "像夜里和朋友轻声聊天，轻柔清晰，连贯说完，尾音轻落。", 380),
    "安慰": Direction("warm", "warm", .32, "gentle", ("nod", "still", "heart"), "很心疼面前的朋友，用柔软的真声温柔地安慰，靠近一点，慢慢收声。", 250),
    "认真": Direction("calm", "neutral", .73, "neutral", ("open", "nod", "still"), "温和专注，边想边跟熟悉的朋友说，重点自然一些。", 180),
    "好奇": Direction("calm", "surprise", .24, "warm", ("still", "still", "open"), "真的有点好奇，带着笑问朋友，尾音轻轻扬起。", 275),
    "坚定": Direction("calm", "neutral", .75, "firm", ("shake", "nod", "nod"), "语调稳，温柔又肯定，关键几个字稍稍加重。", 200),
    "不平": Direction("angry", "angry", .36, "firm", ("shake", "shake", "still"), "有些替朋友抱不平，语速稍快，最后几个字放轻。", 215),
    "歉意": Direction("hurt", "worry", .46, "gentle", ("bow", "nod", "bow"), "真诚地跟朋友道歉，轻轻放慢，语调柔和。", 285),
    "释然": Direction("warm", "warm", .56, "sigh", ("still", "nod", "still"), "松了口气，接着自然地笑着说。", 245),
    "会心": Direction("warm", "warm", .62, "warm", ("nod", "still", "open"), "嘴角带着一点笑，语气亲昵松弛，轻快连贯。", 170),
    "打趣": Direction("happy", "warm", .76, "cheerful", ("open", "still", "open"), "忍着一点笑意，随口和朋友开个小玩笑，灵动俏皮。", 155),
    "惊喜": Direction("surprise", "surprise", .58, "cheerful", ("open", "nod", "open"), "刚听到好消息，惊喜地轻轻扬起声音，带着真切的笑意。", 140),
    "高兴": Direction("happy", "happy", .7, "cheerful", ("nod", "open", "cheer"), "朋友盼的事终于成了，声音里都是开心的笑意，说得轻快有起伏。", 175),
    "招呼": Direction("warm", "warm", .49, "warm", ("wave", "nod", "wave"), "熟悉的人刚刚出现，眼睛一亮，笑着自然地接话。", 190),
}

TRAITS = {
    "cheng": "二十岁女生，清甜温软的少女音，像青梅竹马的朋友在身边轻轻说话，熟悉又自然。",
    "lin": "二十四岁男生，温柔清朗的青年音，中音带一点暖意，像慢热的理工男和好朋友聊天。",
    "nuan": "二十岁女生，明亮清甜的少女音，灵动可爱，语调有弹性，像跟要好的朋友聊天。",
}
SOFT = re.compile(r"只想.{0,4}(倾诉|说说|安静|静静|听我)|别(问|劝|分析|给建议|说话)|不用(说|劝|安慰)|不要(说话|建议|劝|问)|静静地?陪|安静地?陪")
HEAVY = re.compile(r"去世|离世|葬礼|过世|确诊|被裁|霸凌|崩溃|好难过|好痛苦|分手了|没人要我|哭了很久")


def serious(text):
    """Distinguish bad news from a negation or a clear reversal."""
    for m in HEAVY.finditer(text):
        before = text[max(0, m.start()-7):m.start()]
        after = text[m.end():]
        if re.search(r"(?:没有|没|还没|并未|并不是|不会|不是|差点|担心会|以为会)(?:真的|再|又|要)?$", before):
            continue
        if re.search(r"(?:不过|但是|好在|但|现在|其实).{0,10}(?:很开心|特别开心|终于好了|如释重负|松了口气|太好了)", after):
            continue
        return True
    return False


def make_cue(tone, words, persona, *, index=0, user="", last="", explicit=None):
    """Shield a painful disclosure from a misplaced grin or victory gesture."""
    if tone not in NOTES:
        tone = "倾听"
    quiet = bool(SOFT.search(direct_request(user)))
    if quiet and tone in {"打趣", "惊喜", "高兴", "会心", "招呼", "好奇"}:
        tone = "轻声"
    elif serious(user) and tone in {"打趣", "惊喜", "高兴", "招呼", "会心", "安慰", "好奇", "释然"}:
        tone = "心疼" if not index else "倾听"
    if serious(words) and tone in {"高兴", "会心", "打趣", "招呼", "安慰", "惊喜"}:
        tone = "心疼"
    if tone in {"打趣", "高兴", "招呼", "惊喜", "会心"} and re.search(
            r"很抱歉|我听错了|是我(?:说|弄)错|我误会你了|对不起|我不该那么说", words):
        tone = "歉意"
    if tone in {"打趣", "高兴", "招呼", "惊喜", "会心"} and re.search(
            r"听起来很难受|真让人难受|很委屈吧|一定很疼|难怪你会哭|真的很累|让你受委屈", words):
        tone = "心疼"
    note = NOTES[tone]
    who = {"cheng": 0, "lin": 1, "nuan": 2}.get(persona, 0)
    gesture = note.motion[who]
    if quiet or gesture == last or index > 1:
        gesture = "still"
    if gesture == "shake" and tone == "坚定" and not re.search("不|没|别|拒绝|放下", words):
        gesture = "nod"
    scale = (1.0, .8, 1.08)[who]
    level = min(.92, note.level * scale)
    duration = min(2.35, .88 + .084 * len(words)) * (1, 1.16, .95)[who]
    return {
        "tone": tone, "index": index, "emotion": note.mood, "expression": note.face,
        "intensity": round(level, 3), "voice_style": note.style,
        "motion": explicit or {"gesture": gesture, "duration": round(duration, 2)},
        "pause_ms": phrase_pause(note, tone, persona, words),
        "read_ms": min(7200, max(1300, 490 + len(words) * 150)),
    }


def phrase_pause(note, tone, persona, words):
    """Space between turns of inflection, on top of the retained sound edges."""
    beats = len(re.sub(r"[\W_]", "", words))
    ms = note.pause_ms
    if tone in {"招呼", "会心", "惊喜", "高兴", "好奇", "打趣"}:
        ms -= 32 if beats < 7 else 12
        if persona == "nuan":
            ms -= 26
    elif tone in {"倾听", "认真"} and beats < 7:
        ms -= 48
    if persona == "lin":
        ms += 48
    if words.rstrip().endswith(("…", "...")):
        ms += 86
    return max(85, min(500, ms))


def instruction(persona, tone, *, care=False):
    profile = TRAITS.get(persona, TRAITS["cheng"])
    direction = NOTES.get(tone, NOTES["倾听"]).voice
    if care:
        # Keep a clear, recognizable speaking voice even in a quiet moment.
        # Brightness is a character trait, not a mandate to smile at a loss.
        profile = {
            "cheng": "二十岁女生，熟悉亲切的清甜少女音，声音柔软，真心关心自己的好朋友。",
            "lin": "二十四岁男生，清澈温润的青年音，放低一点音量，体贴地和朋友说话。",
            "nuan": "二十岁女生，清甜的少女音，收起俏皮的语气，温柔安静地陪着朋友。",
        }.get(persona, profile)
        if tone in {"高兴", "招呼", "惊喜", "打趣", "会心", "好奇"}:
            direction = NOTES["轻声"].voice
    return "自然普通话。" + profile + direction


def clean_line(text):
    text = re.sub(r"<think>[\s\S]*?</think>|<\|[^|]*\|>|@@.*?@@|[\x00-\x08]", "", text)
    text = re.sub(r"[（(【\[][^）)】\]]{0,40}(?:摸|抱|笑|拍|摇头|点头|叹|轻声|低声|靠近|望着|抬头|挥手|眨眼)[^）)】\]]{0,28}[）)】\]]", "", text)
    text = re.sub(r"\*[^*]{1,35}\*|[`#*]", "", text)
    return re.sub(r"\s+", " ", text).strip()


def voice_frames(pcm: bytes, rate=24000, *, calibrated=False) -> tuple[list[float], list[list[float]]]:
    """Estimate A/I/U/E/O blends from the audible formant envelope in 40 ms bins.

    Voiceless consonants and pauses relax the jaw. This is a sound-driven
    estimate, not a clock, text-length estimate or a phoneme transcription.
    """
    n = round(rate * .04)
    x = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    if not x.size:
        return [], []
    x = np.pad(x, (0, -len(x) % n)).reshape(-1, n)
    x -= x.mean(axis=1, keepdims=True)
    rms = np.sqrt((x * x).mean(axis=1))
    power = np.abs(np.fft.rfft(x * np.hanning(n), axis=-1)) ** 2
    hz = np.fft.rfftfreq(n, 1 / rate)

    def band(a, b):
        return power[:, (hz >= a) & (hz < b)].sum(axis=1)

    voice = band(90, 3050)
    # Relative level keeps the jaw from hitting its limit on every strong vowel.
    voicing = voice / (voice + 1.65 * band(3050, 9200) + 1e-7)
    jaw = np.clip((np.sqrt(rms) - .043) * 2.95, 0, 1) * np.sqrt(voicing)
    # Broad bands are more robust to pitch variation than picking a single peak.
    bands = np.stack([band(180, 420), band(420, 620), band(620, 970),
                      band(970, 1450), band(1450, 2020), band(2020, 3350)], axis=1)
    bands = np.log1p(240 * bands / (voice[:, None] + 1e-7))
    low, mid, opened, back, central, front = bands.T
    scores = np.stack([
        opened + .44 * back - .34 * low,
        .55 * low + .89 * front - .28 * opened,
        .76 * low + .38 * opened - .51 * front - .21 * central,
        .61 * mid + .79 * central - .21 * back,
        .77 * mid + .56 * back - .34 * front,
    ], axis=1)
    weights = np.exp(1.16 * (scores - scores.max(axis=1, keepdims=True)))
    weights /= weights.sum(axis=1, keepdims=True)
    if calibrated and rate == 24000:
        from .articulation import blend
        jaw, weights = blend(power, jaw, weights)
    weights[jaw < .03] = 0
    return np.round(jaw.astype(float), 3).tolist(), np.round(weights, 3).tolist()


def pitch_track(pcm: bytes) -> list[int]:
    """Fundamental frequency of the synthesized line, on the same 40 ms grid.

    Use the shortest strong peak of normalized autocorrelation. A breath,
    fricative, click or pause is unvoiced. Nothing here examines mic input.
    """
    audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    if not audio.size:
        return []
    windows = np.pad(audio, (0, -audio.size % 960)).reshape(-1, 320, 3).mean(axis=2)
    windows -= windows.mean(axis=1, keepdims=True)
    # 8 kHz after the short anti-alias filter. Use a zero-padded spectrum
    # so long lags cannot wrap around into a different syllable.
    power = np.abs(np.fft.rfft(windows, n=1024, axis=1)) ** 2
    correlation = np.fft.irfft(power, axis=1)[:, :118]
    integral = np.pad(np.cumsum(windows * windows, axis=1), ((0, 0), (1, 0)))
    lag = np.arange(correlation.shape[1])
    score = 2 * correlation / (1e-7 + integral[:, 320-lag] + integral[:, -1:] - integral[:, lag])
    result = []
    for row, strength in zip(score, integral[:, -1]):
        if strength < 320 * .003 ** 2:
            result.append(0)
            continue
        peaks, = np.nonzero((row[17:-1] >= row[16:-2]) & (row[17:-1] > row[18:]))
        peaks += 17
        peaks = peaks[row[peaks] > .54]
        if not peaks.size:
            result.append(0)
            continue
        k = peaks[row[peaks] >= .88 * row[peaks].max()][0]
        left, center, right = row[k-1:k+2]
        offset = .5 * (right - left) / max(1e-8, 2 * center - left - right)
        result.append(round(8000 / (k + offset)))
    return result

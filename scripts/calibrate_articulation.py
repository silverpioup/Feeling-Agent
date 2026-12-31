"""Rebuild the small, synthetic-only facial calibration.

Run with engines/python/Scripts/python.exe -I scripts/calibrate_articulation.py
and --generate to synthesize the corpus (requires the optional CustomVoice
pack). --holdout is a report only. The usual runtime never runs this file.
"""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import random
import sys

import numpy as np
import soundfile as sf
import torch
from torch import nn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.articulation import CLASSES, DATA, features
from backend.performance import pitch_track, voice_frames


# Scripted utterances dominated by a vowel or hum. They are weak labels,
# not hand-aligned phonetic transcripts of spontaneous conversation.
LEXICON = {
    "a": (
        "妈妈，擦擦沙发。", "茶洒啦，擦擦呀。", "爸爸怕辣，妈妈怕麻。", "娜娜，拿茶吧。", "大巴发达啦。",
        "啊？哪怕他骂他吗？", "沙沙，擦擦它，擦吧。", "大妈夸她画鸭。", "哈哈，爸爸拿茶啦！", "妈妈，拿下它吧。",
    ),
    "i": (
        "弟弟提笔，一笔一笔。", "秘密，一起记一记。", "七匹，一匹一匹比。", "你比弟弟低一级。", "妮妮洗衣，莉莉洗笔。",
        "弟弟，你理一理笔记。", "提提笔，一起比一比。", "第一题，以及第七题。", "一起比一比力气。", "你提议，一起骑一骑。",
    ),
    "u": (
        "叔叔读书，姑姑煮菇。", "路途不熟，不如徒步。", "竹屋，瀑布，古树。", "叔叔不住竹屋。", "姑姑，书读不熟。",
        "服务部，图书部。", "不不不，不哭，不哭。", "叔叔，煮竹菇。", "读书不如徒步？", "五五步，步步数。",
    ),
    "e": (
        "哥哥喝可乐。", "哥哥，这盒可乐。", "喝了这个可乐。", "渴了，喝可乐。", "这个歌可热了。",
        "可可渴了，哥哥饿了。", "哥哥，喝这个。", "这可乐热了。", "哥哥和鹅，隔着河。", "这盒和这盒。",
    ),
    "o": (
        "婆婆摸摸，默默摸摸。", "摸摸，摸摸脖。", "波波，泼墨。", "伯伯磨墨，膜破。", "喔，默默，婆婆。",
        "磨墨，磨磨墨。", "我握过薄膜。", "默默，波波。", "喔，婆婆剥薄膜。", "波波默默磨墨。",
    ),
    "m": (
        "嗯。嗯嗯，嗯。", "嗯？嗯，嗯嗯。", "唔。嗯，嗯。", "嗯……嗯嗯。", "嗯哼，嗯。",
        "嗯，嗯。",
    ),
}
VOICES = ("Serena", "Ryan", "Vivian", "Aiden", "Ono_Anna", "Sohee", "Eric", "Uncle_Fu", "Dylan")
STYLES = (
    "语速自然，认真地跟朋友聊天。", "标准普通话，轻声说，音量轻柔而清楚。",
    "微笑着轻快地说，说得连贯自然。", "自然清晰，说话温柔、有兴趣，语尾稍稍上扬。", "普通话聊天，发音自然。",
)


def _trim(y):
    blocks = y[:len(y)//240*240].reshape(-1, 240)
    rms = 20 * np.log10(np.sqrt((blocks**2).mean(axis=1)) + 1e-8)
    active = np.flatnonzero(rms >= max(-57, min(-42, rms.max() - 32)))
    if not len(active):
        raise ValueError("No speech detected")
    first = max(0, active[0] - 5)
    last = active[-1] + 7
    voiced = blocks[rms > max(-46, rms.max() - 21)]
    level = round(float(20 * np.log10(np.sqrt((voiced**2).mean()) + 1e-8)), 1)
    z = np.array(y[first*240:last*240], dtype=np.float32)
    z *= min(.934 / max(float(abs(z).max()), 1e-5), 10**((-20.5 - level) / 20))
    z[:288] *= np.linspace(0, 1, 288)
    z[-288:] *= np.linspace(1, 0, 288)
    return z


@torch.inference_mode()
def generate(folder):
    os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1")
    from faster_qwen3_tts import FasterQwen3TTS
    pack = ROOT / "engines" / "speech"
    if not (pack / "model.safetensors").is_file():
        raise FileNotFoundError("Only corpus generation needs the optional CustomVoice pack in engines/speech")
    engine = FasterQwen3TTS.from_pretrained(
        str(pack), device="cuda:0", dtype=torch.bfloat16, attn_implementation="sdpa",
        max_seq_len=768, local_files_only=True,
    )
    folder.mkdir(parents=True, exist_ok=True)
    for idx, voice in enumerate(VOICES):
        for take, style in enumerate(STYLES):
            for v, (unit, choices) in enumerate(LEXICON.items()):
                if unit == "m" and take > 2:
                    continue
                target = folder / f"{voice}-{unit}{take}.wav"
                if target.is_file():
                    continue
                line = choices[(idx*3 + take) % len(choices)]
                seed = 32421 + idx*27 + take*1139 + v*9255
                torch.manual_seed(seed)
                random.seed(seed)
                np.random.seed(seed)
                waves, rate = engine.generate_custom_voice(
                    text=line, speaker=voice, instruct=style, language="Chinese",
                    non_streaming_mode=True, max_new_tokens=min(88, 6*len(line) + 26),
                    temperature=.7, repetition_penalty=1.05, top_k=35, top_p=.90,
                )
                if len(waves[0]) < 7200 or rate != 24000:
                    raise ValueError(f"Unexpected sample {target.name}")
                sf.write(target, _trim(waves[0]), rate)


def samples(source):
    frames, targets, linear, identity = [], [], [], []
    files = sorted(source / f"{voice}-{unit}{i}.wav" for voice in VOICES
                   for unit in CLASSES for i in range(3 if unit == "m" else 5))
    for file in files:
        voice, label = file.stem.split("-")
        kind = CLASSES.index(label[0])
        raw, rate = sf.read(file, dtype="int16")
        assert rate == 24000 and raw.ndim == 1
        for start in (0, 480):
            pcm = raw[start:start + ((len(raw)-start)//960)*960]
            if len(pcm) < 3 * 960:
                continue
            envelope, old = voice_frames(pcm.tobytes(), calibrated=False)
            y = pcm.astype(np.float32).reshape(-1, 960) / 32768
            y -= y.mean(axis=1, keepdims=True)
            power = np.abs(np.fft.rfft(y * np.hanning(960), axis=1)) ** 2
            feature = features(power)
            rms = np.sqrt((y*y).mean(axis=1))
            voiced = np.asarray(pitch_track(pcm.tobytes())) > 68
            keep = (rms > max(.023, rms.max()*.226)) & voiced & (np.array(envelope) > .265)
            frames.extend(feature[keep])
            linear.extend(np.array(old)[keep])
            targets.extend([kind] * int(keep.sum()))
            identity.extend([voice] * int(keep.sum()))
    return tuple(np.asarray(a) for a in (frames, targets, linear, identity))


def learn(data, hold, out, epochs=64, seed=28178):
    torch.set_num_threads(2)
    torch.manual_seed(seed)
    x, y, before, who = data
    test = np.isin(who, hold)
    use = ~test
    print("frames", len(x), "training", sum(use), "held", sum(test), "classes", np.bincount(y[use]), flush=True)
    mean = x[use].mean(axis=0)
    std = x[use].std(axis=0).clip(.8)
    xx = torch.tensor((x-mean)/std)
    train = xx[use]
    target = torch.tensor(y[use],dtype=torch.long)
    model = nn.Sequential(nn.Linear(x.shape[1],48),nn.Tanh(),nn.Dropout(.14),
                          nn.Linear(48,22),nn.Tanh(),nn.Dropout(.09),nn.Linear(22,6))
    optimiser = torch.optim.AdamW(model.parameters(), lr=.0057, weight_decay=.012)
    counts = torch.bincount(target,minlength=6).float().clamp(min=1)
    prior = (counts.mean()/counts)**.67
    loss = nn.CrossEntropyLoss(weight=prior,label_smoothing=.034)
    freq = torch.tensor(np.geomspace(860.,7070.,36),dtype=torch.float32)
    center = torch.arange(36,dtype=torch.float32)[None,:]
    grid = (1 - 720 / freq[None,:]) / float(np.log(7070./860.)/35)
    for i in range(epochs):
        if i==epochs*3//4:
            optimiser.param_groups[0]["lr"]*=.35
        for indices in torch.randperm(len(train)).split(256):
            xb=train[indices]
            # Vocal-tract length varies across actors. Perturb frequencies
            # smoothly across the bank, then scale in the original units.
            batch = len(indices)
            at = (center + grid * (torch.rand((batch,1))-.5) * .174).clamp(0,34.999)
            left = at.long()
            raw = xb*torch.tensor(std)+torch.tensor(mean)
            bent=raw.gather(1,left).lerp(raw.gather(1,left+1),at-left)
            xb=(bent-torch.tensor(mean))/torch.tensor(std)
            noise=torch.randn_like(xb)*.085
            tilt=torch.randn((len(xb),1))*torch.linspace(0.,.246,xb.shape[1])
            objective=loss(model(xb+noise+tilt),target[indices])
            optimiser.zero_grad(set_to_none=True)
            objective.backward()
            optimiser.step()
    model.eval()
    with torch.no_grad():
        predicted=model(xx).argmax(1).numpy()
    result={}
    if np.any(test):
        for name in list(hold)+["ALL"]:
            idx=test if name=="ALL" else (who==name)
            if not idx.any():
                continue
            older=before[idx].argmax(1)
            rows=np.column_stack((y[idx],older,predicted[idx]))
            cm=np.zeros((6,6),int)
            np.add.at(cm,(rows[:,0],rows[:,2]),1)
            vowels=rows[rows[:,0]<5]
            a=float((vowels[:,1]==vowels[:,0]).mean())
            b=float((vowels[:,2]==vowels[:,0]).mean())
            print(name,len(vowels),round(a,3),"->",round(b,3), "closed", round(cm[5,5]/max(1,cm[5].sum()),3))
            result[name]=dict(matrix=cm.tolist(),vowels=len(vowels),before=a,after=b)
            if name=="ALL":
                print(cm)
    if out:
        weights={}
        for n,i in enumerate((0,3,6)):
            w=model[i].weight.detach().numpy().T
            b=model[i].bias.detach().numpy()
            if i==0:
                w=w/std[:,None]
                b=b-mean@w
            weights[f"w{n}"]=w.astype("float32")
            weights[f"b{n}"]=b.astype("float32")
        np.savez_compressed(out,**weights)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--holdout", action="store_true", help="Test on three unseen voices without writing weights")
    parser.add_argument("--samples", type=Path, default=ROOT / "engines" / "cache" / "vowels")
    parser.add_argument("--out", type=Path, default=DATA)
    args = parser.parse_args()
    torch.set_num_threads(2)
    if args.generate:
        generate(args.samples)
    if not args.samples.is_dir():
        parser.error("Supply the generated clips using --samples, or generate them first with --generate")
    dataset = samples(args.samples)
    if args.holdout:
        learn(dataset, VOICES[:3], None, epochs=74)
    else:
        learn(dataset, (), args.out, epochs=74)
        print("Saved", args.out)

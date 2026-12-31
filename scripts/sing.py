"""Offline sampler for the companion's original miniatures.

Work from synthetic role takes only. Each WAV is an isolated phrase of the
original lyrics at 24 kHz, paired with local SenseVoice CTC timestamps (ts).
Lengthen only pitched vowel nuclei, preserving consonants, formant envelopes
and transitions. Record pitch and lip movements from the finished dry vocal.
"""
from pathlib import Path
import json
import numpy as np
import soundfile as sf
import pyworld as pw
from scipy import signal
from scipy.ndimage import gaussian_filter1d
from backend.performance import voice_frames, pitch_track

ROOT = Path(__file__).resolve().parents[1]/"frontend"/"assets"/"songs"
RATE = 24000
STEP = .005


def ease(x):
    x = np.clip(x, 0, 1)
    return x*x*(3-2*x)


def clean(x):
    return signal.sosfilt(signal.butter(2,72,btype="highpass",fs=RATE,output="sos"),x)


def syllables(y, stamps, f0, power):
    # Choose minimum-energy boundaries near token onsets. Some onsets
    # (e.g. y or w) remain pitched across the actual phonetic boundary.
    rel = gaussian_filter1d(power,1.6)
    rel /= max(np.percentile(rel,94),1e-7)
    voiced = (f0>0).astype(float)
    idx = np.arange(len(f0))
    active = np.flatnonzero(rel>.039)
    first = max(0,min(active[0]-18,round(stamps[0]/STEP)-15))
    last = min(len(f0)-1,max(active[-1]+17,round(stamps[-1]/STEP)+30))
    borders = [first]
    for a,b in zip(stamps,stamps[1:]):
        center = round(b/STEP)
        lo = max(borders[-1]+13, round((b-min(.095,.39*(b-a)))/STEP))
        hi = min(last-13, center+16)
        near = idx[lo:hi]
        cost = rel[near]*.71 + .14*voiced[near] + ((near-center)/17)**2*.59
        borders.append(int(near[np.argmin(cost)]))
    borders.append(last)
    return borders


def line(wav, score, i):
    y,sr = sf.read(wav)
    assert sr==RATE and y.ndim==1
    data=json.loads(wav.with_suffix(".json").read_text(encoding="utf-8"))
    times=data["ts"]
    notes=score["notes"][i]
    beats=np.array(score["rhythms"][i])*60/score["bpm"]
    assert len(notes)==len(times)==len(beats)-1
    y=clean(y)
    f,t = pw.dio(y,sr,f0_floor=65.,f0_ceil=720.,frame_period=5.)
    f=pw.stonemask(y,f,t,sr)
    spec=pw.cheaptrick(y,f,t,sr,f0_floor=67.)
    noise=pw.d4c(y,f,t,sr,fft_size=(spec.shape[1]-1)*2)
    rms=np.sqrt(np.maximum(1e-10,gaussian_filter1d(y*y,94)[np.minimum((t*sr).astype(int),len(y)-1)]))
    bounds=syllables(y,times,f,rms)
    # Spectral flux distinguishes a stable vowel from a rapidly changing
    # diphthong. Do not stretch the initial consonant to fill a long note.
    bands=np.log(np.maximum(spec[:,:245:4],1e-9))
    flux=gaussian_filter1d(np.mean(abs(np.gradient(bands,axis=0)),axis=1),1)
    idx=np.arange(len(f))
    voice=(f>0)*(rms>np.max(rms)*.025)
    travel=[]; tune=[]; level=[]; support=[]
    rng=np.random.default_rng((data["seed"]*37)%123455)
    for j,n in enumerate(notes):
        start,end=bounds[j:j+2]
        ix=idx[start:end]
        local=rms[ix]
        strength=local/max(np.max(local),1.e-7)
        hold=np.power(strength,1.27)*voice[ix]*np.exp(-1.9*flux[ix])
        if not np.any(hold):
            hold=strength**2
        hold *= ease((ix-start)/5)*ease((end-ix)/6)
        hold=gaussian_filter1d(hold,.7)
        if not hold.sum(): raise ValueError("empty syllable")
        # Source phase is integrated with a lower bound on natural speed.
        frames=round(beats[j+1]/STEP)-round(beats[j]/STEP)
        pos=np.arange(frames);s=pos*STEP
        duration=frames*STEP
        reserve=min(frames*.74,(end-start)*.97)
        w=reserve/(end-start)+(frames-reserve)*hold/hold.sum()
        at=np.interp(pos,np.r_[0,np.cumsum(w)],np.arange(start,end+1))
        travel.extend(at)
        support.append(round(float(voice[ix].sum())*STEP,3))
        # A small leading scoop, connected pitch, breath and delayed vibrato.
        prev=notes[j-1] if j else n-3
        nxt=notes[j+1] if j+1<len(notes) else n-2
        approach=.33*(prev-n)*(1-ease(s/.142))
        glide=.48*(nxt-n)*ease((s-duration+.092)/.093)
        vib=ease((s-.136)/.264)*(.183*np.sin(2*np.pi*rng.uniform(4.6,5.48)*s+rng.uniform(-.25,.25)))
        inflect=.116*np.sin(s*10-.6)+.082*np.sin(s*23)
        source=f[ix][voice[ix]]
        if source.size:
            natural=np.interp(at,ix[voice[ix]],12*np.log2(source/np.median(source)))
            inflect+=np.clip(natural,-3,3)*.095
        tune.extend(n+approach+glide+vib+inflect)
        amp=1-.14*ease((s-duration*.60)/(duration*.4))+.036*np.sin(s*13)
        if j+1==len(notes):amp*=1-.58*ease((s-duration*.49)/(.52*duration))
        level.extend(amp)
    at=np.array(travel)
    ix=np.clip(at.astype(int),0,len(t)-2)
    mix=(at-ix)[:,None]
    interp=lambda values: values[ix]*(1-mix)+values[ix+1]*mix
    envelope=interp(spec)
    ap=np.clip(interp(noise),0.001,1.)
    sung=440*2**((gaussian_filter1d(np.asarray(tune),2.3)-69)/12)
    sung *= np.interp(at,idx,voice)>.46
    # Preserve some noise in breathy releases. Compress syllable dynamics,
    # leaving the natural silence between separate words.
    env=np.interp(at,idx,rms)
    gain=(np.percentile(env,76)/(np.maximum(env,.014)+.023))**.63
    gain=gaussian_filter1d(np.clip(gain,.44,2.47),4)*np.asarray(level)
    envelope*=(gain*gain)[:,None]
    audio=clean(pw.synthesize(sung,envelope,ap,RATE,5.))
    audio *= ease(np.arange(len(audio))/350)*ease(np.arange(len(audio))[::-1]/970)
    audio *= .14/(np.sqrt(np.mean(audio**2))+1e-7)
    return audio,support


def mix(track):
    # Short studio reflections, added after extracting the lips.
    rng=np.random.default_rng(471)
    t=np.arange(int(RATE*1.65))/RATE
    ir=signal.sosfilt(signal.butter(2,[240,6700],fs=RATE,btype='bandpass',output='sos'),rng.normal(size=len(t)))
    ir*=np.exp(-t*4.05)*ease((t-.016)/.032)
    ir/=np.linalg.norm(ir)
    wet=signal.fftconvolve(track,ir)[:len(track)]
    out=track.copy()+wet*.163
    for lag,scale in ((.024,.053),(.044,.045),(.13,.055),(.273,.034)):
        n=int(RATE*lag);out[n:]+=scale*track[:-n]
    return np.tanh(.896*out)


def album(folder, choices, target=ROOT):
    scores=json.loads((ROOT/"score.json").read_text(encoding="utf8"))
    for name,ids in choices.items():
        song=scores[name];unit=60/song["bpm"]
        dry=np.zeros(round(RATE*40*unit))
        for i,index in enumerate(ids):
            phrase,support=line(folder/f"{name}{i}-{index}.wav",song,i)
            pos=round((4+8*i)*unit*RATE-.042*RATE)
            dry[pos:pos+len(phrase)]+=phrase
            print(name,i,index,support)
        pcm=(np.clip(dry,-.98,.98)*32767).astype("<i2").tobytes()
        # Speech calibration expects the lower level of a live TTS packet.
        energy,shapes=voice_frames((np.clip(dry*.48,-.98,.98)*32767).astype('<i2').tobytes(),calibrated=True)
        lips=[[e,h,*s] for e,h,s in zip(energy,pitch_track(pcm),shapes)]
        (target/f"{name}-lips.json").write_text(json.dumps(lips,separators=(',',':')),encoding="utf8")
        sf.write(target/f"{name}-voice.flac",mix(dry),RATE,subtype="PCM_16")

if __name__=="__main__":
    folder=ROOT.parents[2]/"data"/"song_sources"
    album(folder, {"cheng":[1,3,3,5],"lin":[4,3,0,4],"nuan":[1,3,4,4]})

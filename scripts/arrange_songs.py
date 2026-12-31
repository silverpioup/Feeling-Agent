"""Render the three original arrangements. Offline build, not a server dependency.

Run with a Python environment containing numpy, scipy and soundfile.
All sound sources here are oscillators and filtered noise. score.json
uses MIDI semitones and quarter-note offsets, with 4 beats of lead-in.
"""
from functools import lru_cache
from pathlib import Path
import json
import numpy as np
from scipy import signal
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1] / "frontend" / "assets" / "songs"
RATE = 32000
TAU = 2 * np.pi


def env(t, rise=.012, release=.09):
    return (1-np.exp(-t/rise)) * np.minimum(1, (t[-1]-t)/release)**1.5


def eq(wave, freq, kind, order=2):
    return signal.sosfilt(signal.butter(order, freq, kind, fs=RATE, output="sos"), wave, axis=0)


@lru_cache(maxsize=240)
def pitched(kind, key, duration):
    r = np.random.default_rng(int(key*144+duration*224))
    t = np.arange(round(RATE*duration))/RATE
    f = 440*2**((key-69)/12)
    phase = TAU*f*t
    if kind == "bass":
        attack = phase + .42*(1-np.exp(-t*85))
        w = (np.sin(attack)+.37*np.exp(-2*t)*np.sin(2*attack)+.14*np.sin(3*attack)*np.exp(-4*t))
        return env(t,.006,.12)*np.exp(-t*.99)*w
    if kind == "reed":
        # Breath before the note. Slight instability in the slow air column.
        a = phase + .087*np.sin(t*31)*(1-np.exp(-t*4)) - .6*(1-np.exp(-t*55))
        hiss = eq(r.normal(size=len(t)), [1150,5200], "bandpass")
        return env(t,.046,.187)*(.92+.07*np.sin(4*t))*(np.sin(a)+.16*np.sin(2*a)+.053*np.sin(3*a)+hiss*.024)
    if kind == "rhodes":
        mod = 1.45*np.exp(-t*7.4)*np.sin(phase*2.002+.3)
        w = np.sin(phase+mod)+.24*np.sin(phase*1.0023+.4)+.22*np.sin(3*phase+mod)*np.exp(-t*2.7)
        return w*env(t,.012,.24)*np.exp(-1.34*t)
    if kind == "wood":
        w = np.sin(phase)+.31*np.sin(3.995*phase+.33)*np.exp(-27*t)+.16*np.sin(9.7*phase)*np.exp(-46*t)
        return env(t,.002,.047)*np.exp(-3.57*t)*w
    # Two detuned felt strings, or the darker spectrum of a plucked nylon.
    felt = kind == "piano"
    w = np.zeros_like(t)
    strike = .176 if felt else .24
    for j in range(1,13):
        if j*f>12000: break
        harm = phase*j*(1+(.000084 if felt else .00002)*j*j)
        strength = np.sin(j*np.pi*strike)/j**1.02
        release = .87 + np.sqrt(f/470)*(.42+j*.32) + (0 if felt else 1.2)
        shape = np.sin(harm) + (.87*np.sin(harm*1.00146+.12) if felt else .6*np.sin(harm*.998))
        w += strength*shape*np.exp(-release*t)
    w += eq(r.normal(size=len(t)),[260,1900],"bandpass")*.13*np.exp(-t*75)
    return w*env(t,.005 if felt else .002,.16)


def hit(kind, rng):
    t = np.arange(int(.63*RATE))/RATE
    n = rng.normal(size=len(t))
    if kind=="kick":
        phase=TAU*(59*t+2.43*(1-np.exp(-34*t)))
        return env(t,.003)*np.exp(-9.2*t)*(np.sin(phase)+.29*np.sin(phase*2)*np.exp(-12*t))
    if kind=="brush":
        return eq(n,[1100,7300],"bandpass")*env(t,.026)*np.exp(-10*t)
    if kind=="rim":
        return env(t,.001)*np.exp(-25*t)*(.34*np.sin(486*TAU*t)+.48*np.sin(810*TAU*t)+.28*np.sin(1617*TAU*t)+eq(n,[620,3200],"bandpass")*.49)
    if kind=="shaker":
        return eq(n,[6810,11900],"bandpass")*env(t,.012)*np.exp(-35*t)
    return env(t,.003)*np.exp(-17*t)*(eq(n,[500,11500],"bandpass")*.7+np.sin(203*TAU*t)*.5)


def reverb(y, rt=1.42, width=.14):
    out=y.copy()
    rng=np.random.default_rng(779)
    mono=y.mean(axis=1)
    t=np.arange(round(RATE*rt))/RATE
    for k in range(2):
        ir=eq(rng.normal(size=len(t)),[210,5500],"bandpass")
        ir*=np.exp(-6.2*t/rt)*env(t,.034)*(t>.021+k*.002)
        ir/=np.sqrt(np.sum(ir**2))
        for i in range(5):
            ir[int((.027+rng.uniform(0,.056))*RATE)]+=.36*(-1)**(k+i)
        out[:,k] += width*signal.fftconvolve(mono,ir)[:len(y)]
    return out


def arrange(person, song):
    sec=60/song["bpm"]
    rng=np.random.default_rng(19941)
    bed=np.zeros((round(RATE*sec*40),2))
    tune=np.zeros_like(bed)
    def put(w,beat,vol,pan=0,to=bed):
        i=max(0,round(RATE*sec*beat))
        l=min(len(w),len(to)-i)
        if l<=0: return
        to[i:i+l] += w[:l,None]*vol*np.sqrt(np.array([1-pan,1+pan]))*.707
    def note(kind,key,t,b,volume,pan=0,to=bed):
        put(pitched(kind,key,round(b*sec,3)),t,volume,pan,to)

    soft=person=="cheng"
    sway=person=="lin"
    jump=person=="nuan"
    for bar,(root,ch) in enumerate(zip(song["bass"],song["chords"])):
        t=4*bar
        last=bar==9
        accent=1 if 0<bar<8 else .92
        for b,k,l,a in [(0,root,3.65 if last else 2.2,.65)]+([] if last else
             [(2.55 if jump else 2.1,root+7 if jump else root+12,1.35,.38)]):
            note("bass",k,t+b,l,a*accent)
        if soft:
            for j,a in enumerate([0,2,1,3,2,1,3,1] if not last else [0,1,2,3]):
                off=j*(.13 if last else .5)+rng.uniform(-.018,.018)
                note("piano",ch[a],t+off,2.32,.39*(1 if j%4==0 else .65),-.34+.19*a)
            note("piano",root+12,t,3.38,.34,-.44)
            if bar in (0,2,4,6,8): note("wood",ch[1]+12,t+3.54,.86,.09,.59)
        elif sway:
            for a,k in enumerate(ch):
                note("rhodes",k,t+.013*a,3.6 if last else 1.74,.184,-.43+.167*a)
                if not last:
                    note("nylon",k,t+1.63+.022*(3-a),1.47,.169,.32-.113*a)
                    note("rhodes",k,t+3.31+.008*a,.67,.104,.38)
            if not last:
                put(hit("kick",rng),t,.28)
                put(hit("brush",rng),t+1.03,.088,-.35)
                put(hit("rim",rng),t+3.04,.10,-.15)
                for offset in [.66,1.68,2.66,3.67]: put(hit("shaker",rng),t+offset,.10,.43)
        else:
            for b,vol in ([(0,.19)] if last else [(0,.162),(.78,.085),(1.52,.153),(2.55,.094),(3.48,.128)]):
                for a,k in enumerate(ch):
                    note("nylon",k,t+b+.021*(a if b==0 else 3-a),1.42 if b==0 else .79,vol,.32-.16*a)
            if not last:
                for off in [0,2.49]:put(hit("kick",rng),t+off,.6)
                for off in [1.01,3.02]:
                    put(hit("rim",rng),t+off,.27,-.19)
                    put(hit("snare",rng),t+off+.008,.124,.25)
                for a in range(8):
                    put(hit("shaker",rng),t+a*.5+rng.uniform(-.015,.015),.098 if a%2==0 else .165,.5)
                for a in (1,3):note("wood",ch[a]+12,t+1+.53*a,.91,.105,.42)
        if bar in (0,9):
            for j,k in enumerate(([ch[0]+12,ch[1]+12,ch[2]+12,ch[1]+12] if not last else [ch[2]+12,ch[0]+12,root+36])):
                note("wood" if jump else "piano",k,t+(.32 if last else .45)+(.51 if last else .77)*j,1.92,.29 if jump else .20,.29-.27*j)
        if last: continue
        if bar in (2,4,6):
            note("wood" if jump else "nylon",ch[-1]+12,t+3.34,.74,.14,.37)
    # The separate melody voice also carries the tune during an instrumental dance.
    for i,(keys,offsets) in enumerate(zip(song["notes"],song["rhythms"])):
        for j,k in enumerate(keys):
            b=offsets[j]
            length=max(.32,offsets[j+1]-b)
            kind="wood" if jump else ("rhodes" if sway else "reed")
            note(kind,k+(12 if sway else 0),4+8*i+b,length+.24,.5,(-.1 if i%2 else .13),tune)
            if jump: note("nylon",k,4+8*i+b+.04,length+.27,.21,-.19,tune)
    for name,y,rms,rt in [("band",bed,.092 if jump else .078,1.12),("lead",tune,.072,1.4)]:
        y=reverb(eq(y,36,"highpass"),rt,.154 if name=="band" else .244)
        y*=rms/np.sqrt(np.mean(y*y))
        y=np.tanh(y)
        y*=np.clip((np.arange(len(y))[::-1]/RATE/.77),0,1)[:,None]**1.5
        sf.write(ROOT/f"{person}-{name}.flac",y,RATE,subtype="PCM_16")

if __name__=="__main__":
    for role,score in json.loads((ROOT/"score.json").read_text(encoding="utf-8")).items():
        arrange(role,score)

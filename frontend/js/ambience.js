// A soundscape is a set of independent clocks. They schedule against the audio
// clock, so animation load does not change the rhythm of a wave or a pendulum.
const rand = (lo, hi) => lo + (hi - lo) * Math.random();
const side = () => Math.random() < .5 ? -1 : 1;
const FADE_IN = 1.15;
const FADE_OUT = .78;
const SWELL = Math.PI * 2 / .91;
// 48 kHz stereo location ambiences, mixed to -19.6 dBFS RMS before the faders.
// Early arrivals in milliseconds and RT60 in seconds for the close, live layer.
const ROOMS = {
  lamp:    { level:.166, details:.78, wash:.15, sends:.34, taps:[6,11,15,24], decay:.32, turn:.23 },
  rain:    { level:.245, details:.47, wash:.19, sends:.23, taps:[8,12,22,31], decay:.41, turn:.31 },
  sunset:  { level:.235, details:.56, wash:.19, sends:.09, taps:[9,45,79],    decay:.17, turn:.17 },
  morning: { level:.179, details:.54, wash:.13, sends:.21, taps:[5,11,37,63], decay:.28, turn:.24 },
};

// Taper the tail into the head in decoded PCM. The next sample after the end
// of the loop is the original sample immediately following the head overlap.
// Each channel uses the exact same gain curve to preserve image location.
function joinBed(buffer, place) {
  const sr = buffer.sampleRate;
  const pad = Math.round(.35 * sr);
  const end = buffer.length - pad;
  const start = place === 'sunset' ? end - Math.round(SWELL * 7 * sr) : pad + Math.round(4 * sr);
  const n = start - pad;
  if (buffer.numberOfChannels !== 2 || n < sr || start + n >= end) throw Error("Invalid ambience buffer");
  const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
  for(let i=0; i<n; i++) {
    const angle = Math.PI / 2 * i / (n - 1);
    const head = Math.sin(angle), tail = Math.cos(angle);
    for (const samples of channels) {
      samples[end - n + i] = samples[end - n + i] * tail + samples[pad + i] * head;
    }
  }
  return {buffer, start:start/sr, end:end/sr};
}

function reflections(ctx, profile) {
  const impulse = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * profile.decay), ctx.sampleRate);
  // A fixed impulse per room. The far ear receives a quieter, later reflection.
  let seed=37091;
  for (let c=0; c<2; c++) {
    const samples=impulse.getChannelData(c);
    let noise=0;
    for(let i=Math.round(ctx.sampleRate*.017); i<samples.length; i++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      noise=.73*noise+.27*(seed/2147483648-1);
      samples[i]=noise * .046 * Math.exp(-6.91*i/samples.length);
    }
    profile.taps.forEach((ms,i)=>{
      const far=(c+i)%2;
      samples[Math.round((ms+.54*far)*.001*ctx.sampleRate)]+= (far ? .29 : .54)/(i+1);
    });
  }
  const room=ctx.createConvolver();
  room.normalize=false;
  room.buffer=impulse;
  return room;
}

// The person stays in the same room as the other sounds. Direct speech
// has no artificial delay. Only the quieter reflected sound takes the
// path to the shelves, window or water. A fresh bus belongs to one turn.
export class DialogueRoom {
  constructor(ctx, output) {
    this.ctx=ctx;
    this.input=ctx.createBiquadFilter();
    this.input.type="highpass";
    this.input.frequency.value=58;
    this.input.Q.value=-3;
    this.direct=ctx.createGain();
    this.direct.gain.value=.957;
    this.exit=ctx.createGain();
    this.input.connect(this.direct).connect(this.exit).connect(output);
    this.absorb=ctx.createBiquadFilter();
    this.absorb.type="lowpass";
    this.absorb.frequency.value=5100;
    this.absorb.Q.value=-4;
    this.input.connect(this.absorb);
    this.returns=new Map();
  }

  setPerspective(place, frame) {
    const now=this.ctx.currentTime;
    const room=ROOMS[place] ? place : "lamp";
    const profile=ROOMS[room];
    if(!this.returns.has(room)) {
      const response=reflections(this.ctx,profile);
      const send=this.ctx.createGain();
      send.gain.value=0;
      this.absorb.connect(response).connect(send).connect(this.exit);
      this.returns.set(room,send);
    }
    const amount={close:.24,portrait:.36,half:.47,full:.59}[frame] ?? .36;
    for (const [key,send] of this.returns) {
      const value=key===room?profile.sends*amount:0;
      if(this.place) {
        send.gain.cancelScheduledValues(now);
        send.gain.setTargetAtTime(value,now,.097);
      } else send.gain.value=value;
    }
    this.place=room;
  }

  close() {
    const t=this.ctx.currentTime;
    this.exit.gain.setValueAtTime(1,t);
    this.exit.gain.linearRampToValueAtTime(0,t+.009);
    // An interrupted line must not echo over a new speaker.
    setTimeout(()=>{
      this.input.disconnect();
      this.absorb.disconnect();
      for(const send of this.returns.values())send.disconnect();
      this.returns.clear();
      this.exit.disconnect();
    },36);
  }
}

class Soundscape {
  constructor(engine) {
    this.place=engine.scene;
    this.profile=ROOMS[this.place];
    this.ctx = engine.ctx;
    this.noise = engine.noise;
    this.start = this.ctx.currentTime;
    this.phase = engine.phase || 0;
    this.output = this.ctx.createGain();
    this.output.gain.setValueAtTime(0, this.start);
    this.output.gain.linearRampToValueAtTime(1, this.start + FADE_IN);
    this.output.connect(engine.listener || engine.master);
    this.close = this.ctx.createGain();
    // Interaural timing applies to nearby sounds. A room's diffuse bed keeps
    // the arrival differences captured in the original two-channel take.
    const split = this.ctx.createChannelSplitter(2);
    const combine = this.ctx.createChannelMerger(2);
    this.close.connect(split);
    this.ears = [0,1].map(i=>{
      const delay = this.ctx.createDelay(.002);
      delay.delayTime.value = .00034;
      split.connect(delay,i);
      delay.connect(combine,0,i);
      return delay;
    });
    combine.connect(this.output);
    this.room = reflections(this.ctx, this.profile);
    this.send = this.ctx.createGain();
    this.send.gain.value = this.profile.sends;
    this.close.connect(this.send).connect(this.room).connect(this.output);
    this.distant = this.ctx.createGain();
    this.distant.connect(this.output);
    // Soft surfaces and the window absorb the top end of the background,
    // while close transients keep their detail.
    this.background = this.ctx.createBiquadFilter();
    this.background.type = 'highshelf';
    this.background.frequency.value = { lamp: 770, rain: 3300, morning: 1240, sunset: 1570 }[engine.scene];
    this.background.gain.value = -8;
    this.background.connect(this.distant);
    this.sources = new Map();
    this.events = [];
    this[engine.scene]();
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 600);
    this.abort = new AbortController();
    this.ready = this.loadBed();
  }

  async loadBed() {
    // Local hosted assets only. Procedural voices cover decoding, unsupported
    // codecs, failed requests and standalone embeds without an asset origin.
    if (!/^https?:$/.test(location.protocol)) return false;
    const {signal} = this.abort;
    try {
      const response = await fetch('/assets/ambience/' + this.place + '.mp3', {signal});
      if (!response.ok) return false;
      const data = await response.arrayBuffer();
      if (signal.aborted) return false;
      const raw = await this.ctx.decodeAudioData(data);
      if (signal.aborted) return false;
      const {buffer, start, end} = joinBed(raw, this.place);
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = start;
      src.loopEnd = end;
      const gain = this.bedGain = this.ctx.createGain();
      const now = this.ctx.currentTime + .025;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(this.profile.level, now+1.2);
      this.nextAir = now+1.3;
      this.close.gain.setTargetAtTime(this.profile.details, now, .39);
      this.distant.gain.setTargetAtTime(this.profile.wash, now, .39);
      src.connect(gain).connect(this.output);
      this.sources.set(src, Infinity);
      src.onended = () => {
        src.disconnect();
        gain.disconnect();
        this.sources.delete(src);
        this.bedSource = null;
        if (!this.sources.size) this.onEmpty?.();
      };
      this.bedSource = src;
      src.start(now, start + ((this.phase + now - this.start) % (end - start)));
      return true;
    } catch {
      // The live layer remains available if this room was cancelled or offline.
      return false;
    }
  }

  every(delay, play) {
    this.events.push({ next: this.start + delay, play });
  }

  schedule(until = this.ctx.currentTime + 2.6) {
    for (const event of this.events) {
      // Don't replay overdue drops all at once after a background tab wakes.
      event.next = Math.max(event.next, this.ctx.currentTime + .01);
      while (event.next < until) event.next += event.play(event.next);
    }
  }

  retire(done) {
    this.abort.abort();
    clearInterval(this.timer);
    this.events.length = 0;
    const now = this.ctx.currentTime;
    const end = now + FADE_OUT;
    // The incoming ramp might still be in progress on rapid scene changes.
    this.output.gain.cancelScheduledValues(now);
    this.output.gain.setValueAtTime(Math.min(1, (now - this.start) / FADE_IN), now);
    this.output.gain.linearRampToValueAtTime(0, end);
    this.onEmpty = () => {
      this.onEmpty = null;
      this.background.disconnect();
      this.distant.disconnect();
      this.close.disconnect();
      for (const ear of this.ears) ear.disconnect();
      this.send.disconnect();
      this.room.disconnect();
      this.output.disconnect();
      done();
    };
    for (const [source, stop] of this.sources) {
      if (stop > end) source.stop(end);
    }
    if (!this.sources.size) this.onEmpty();
  }

  // All levels below are approximate mono RMS, before panning and user volume.
  voice(src, signal, t, attack, decay, level, from, to, offset = 0, output = this.close) {
    const end = t + attack + decay;
    const amp = this.ctx.createGain();
    const pan = this.ctx.createStereoPanner();
    pan.pan.setValueAtTime(from, t);
    pan.pan.linearRampToValueAtTime(to, end);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(level, t + attack);
    if (signal !== src && attack < .05) {
      // Impacts die away quickly, leaving a much quieter, resonant tail.
      amp.gain.exponentialRampToValueAtTime(.01 * level, end - .004);
    } else {
      amp.gain.linearRampToValueAtTime(.8 * level, t + attack + .32 * decay);
    }
    amp.gain.linearRampToValueAtTime(0, end);
    signal.connect(amp).connect(pan).connect(output);
    this.sources.set(src, end + .01);
    src.onended = () => {
      src.onended = null;
      this.sources.delete(src);
      src.disconnect();
      if (signal !== src) signal.disconnect();
      amp.disconnect();
      pan.disconnect();
      if (!this.sources.size) this.onEmpty?.();
    };
    if (signal !== src) src.start(t, offset);
    else src.start(t);
    src.stop(end + .01);
  }

  // Each sound takes a different slice of one unlooped buffer. Compensate for
  // the change in noise energy when a band gets narrower or moves in pitch.
  air(t, attack, decay, hz, q, level, pan, endPan = pan, endHz = hz, output) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = q;
    band.frequency.setValueAtTime(hz, t);
    band.frequency.exponentialRampToValueAtTime(endHz, t + attack + decay);
    src.connect(band);
    const normal = Math.sqrt(3 * q * this.noise.sampleRate / (Math.PI * hz));
    this.voice(src, band, t, attack, decay, normal * level, pan, endPan,
      rand(0, this.noise.duration - attack - decay - .02), output);
  }

  note(t, length, contour, level, pan) {
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(contour[0], t);
    for (let i = 1; i < contour.length; i++) {
      osc.frequency.exponentialRampToValueAtTime(contour[i], t + i * length / (contour.length - 1));
    }
    this.voice(osc, osc, t, length * .24, length * .76, 1.414 * level, pan, pan);
  }

  // Staggered gusts on both sides make a continuous, gently changing field.
  bed(hz, q, level, width = .67) {
    for (const pan of [-width, width]) {
      let first = true;
      this.every(0, t => {
        const attack = first ? .55 : rand(3, 4.8);
        const decay = rand(5.6, 7.9);
        first = false;
        this.air(t, attack, decay, hz * rand(.85, 1.15), q, level * rand(.85, 1.15),
          pan, pan * .8, hz * rand(.82, 1.18), this.background);
        return attack + decay * (pan < 0 ? .28 : .42);
      });
    }
  }

  lamp() {
    this.bed(170, .95, .0118, .46);
    this.bed(580, 1.1, .0036);
    let tick = false;
    this.every(.45, t => {
      tick = !tick;
      this.air(t, .002, .047, tick ? 2810 : 2120, 3.8, .0085, -.43);
      this.air(t + .006, .003, .089, tick ? 990 : 865, 12, .007, -.42);
      return 1;
    });
    this.every(rand(1.5, 4), t => {
      // A vehicle passes behind a closed pane.
      const p = side() * .74;
      this.air(t, 3.2, 5, 215, 1.7, .012, p, -p, 126, this.background);
      this.air(t + 1, 2.4, 3.6, 585, 1.2, .003, p, -p, 370, this.background);
      return rand(13, 32);
    });
    this.every(rand(6, 12), t => {
      // Lift, turn, then the loose edge settles against the book.
      this.air(t, .13, .26, 2050, 1.4, .005, .49, .36, 3300);
      this.air(t + .22, .19, .38, 2750, .8, .0063, .38, -.13, 1180);
      this.air(t + .56, .012, .21, 720, 1, .009, -.12);
      return rand(23, 56);
    });
  }

  rain() {
    this.bed(480, .65, .016);
    this.bed(2130, .81, .012, .79);
    this.bed(4800, .85, .006);
    this.every(0, t => {
      const wet = .5 + .5 * Math.sin(.43 * (t - this.start));
      const pan = rand(-.84, .84);
      const hz = rand(1450, 4870);
      const strength = rand(.009, .027) * (1 + wet * .25);
      this.air(t, .0015, rand(.04, .11), hz, rand(1.1, 4), strength, pan);
      if (Math.random() < .45) {
        // The glass rings briefly under larger drops.
        this.air(t + .003, .003, .125, hz * .39, 15, strength * .62, pan);
      }
      return rand(.056, .36) / (.62 + wet);
    });
    // Roll follows the distant cloud illumination by a few seconds.
    this.every((24.7 - this.phase % 37 + 37) % 37, t => {
      // A distant roll arrives in several reflected bands, never a sharp crack.
      const p = side() * .46;
      this.air(t, .92, 5.7, 114, 1.4, .029, p, -.6 * p, 62);
      for (let i = 0; i < 5; i++) {
        this.air(t + rand(.32, 4.5), rand(.08, .6), rand(1, 2.1),
          rand(80, 170), 1.65, .012, p * rand(-1, 1));
      }
      return 37;
    });
  }

  sunset() {
    this.bed(210, .86, .014);
    this.bed(930, .86, .006);
    // Match the visible swash. The surge starts before its leading edge
    // reaches shore, with a quieter retreat across wet sand.
    const period = SWELL;
    this.every((period + 2.02 - this.phase % period) % period, t => {
      const height = rand(.72, 1.12);
      const p = side() * rand(.52, .86);
      const crest = rand(2.2, 2.76);
      this.air(t, crest, 4.3, 132, .91, .026 * height, p, -p, 285);
      // Aerated water, then a thinner wash running back through fine sand.
      this.air(t + crest - .57, .79, 3.9, 588, .7, .020 * height, p, -p, 1550);
      this.air(t + crest + .25, 1.45, 4.2, 2570, .65, .011 * height, -p, p, 3730);
      for (let i = 0; i < 12; i++) {
        this.air(t + crest + rand(1, 3.8), .009, rand(.06, .27),
          rand(1500, 4700), 2, rand(.004, .011), rand(-.85, .85));
      }
      return period;
    });
    this.every(rand(4, 9), t => {
      const p = side() * rand(.35, .76);
      const f = rand(683, 810);
      const contour = [.76, 1.03, 1.15, 1.13, 1.09, 1.04, .95, .69, .55];
      for (let i = 0; i < 2; i++) {
        const pitch = f * (1 - i * .1);
        const length = i ? .43 : .71;
        const pan = p * (1 - i * .29);
        this.note(t, length, contour.map(x => x * pitch), .008, pan);
        this.note(t, length, contour.map(x => 2.01 * x * pitch), .0063, pan);
        this.air(t, .12, .48, pitch * 1.2, 6, .0038, pan);
        t += rand(.82, 1.08);
      }
      return rand(19, 42);
    });
  }

  morning() {
    this.bed(312, 1.15, .012);
    this.bed(1260, .93, .005);
    // A thin glass bell strikes only on the strongest swings of its sail.
    const swing = Math.PI * 2 / 1.57;
    this.every((swing * 1.25 - this.phase % swing) % swing, t => {
      for (const [pitch, volume, decay] of [[1280,.0044,1.1], [3056,.0019,.54], [4820,.0008,.18]]) {
        const glass = this.ctx.createOscillator();
        glass.frequency.value = pitch;
        this.voice(glass, glass, t, .005, decay, volume, .48, .47);
      }
      return swing * (Math.random() < .52 ? 3 : 5);
    });
    this.every(.2, t => {
      const p = side() * .77;
      this.air(t, 1.64, 3.9, 1140, 1, .007, p, -p, 2380, this.background);
      for (let i = 0; i < 16; i++) {
        this.air(t + rand(.4, 3.4), rand(.031, .095), rand(.1, .26),
          rand(2460, 5300), .93, rand(.0018, .0043), p * rand(-1, 1));
      }
      return rand(5, 10);
    });
    this.every(rand(.8, 2.1), t => {
      if (this.bedSource) return rand(9, 17);
      // The near bird repeats a motif. A quieter bird across the street
      // sometimes answers at a lower pitch and a different cadence.
      const pan = side() * rand(.41, .74);
      const pitch = rand(2190, 2870);
      this.note(t, .19, [1, 1.23, 1.21, .84].map(x => x * pitch), .0067, pan);
      this.note(t + .24, .25, [.78, .91, 1.17, 1.28, 1.14].map(x => x * pitch), .0072, pan);
      if (Math.random() < .68) {
        const count = Math.floor(rand(2, 5));
        for (let i = 0; i < count; i++) {
          const f = pitch * rand(1.01, 1.09);
          this.note(t + .56 + i * .103, .095, [f, f * .87, f * .76], .0035, pan);
        }
      }
      if (Math.random() < .74) {
        const reply = t + rand(1.4, 3.1);
        const f = rand(1510, 1740);
        this.note(reply, .33, [f, f * 1.34, f, f * .81], .0034, -pan);
        this.note(reply + .42, .21, [f * .95, f * 1.24, f * .81], .0031, -pan);
      }
      return rand(5.3, 13);
    });
  }
}

export class AmbienceEngine {
  constructor() {
    this.ctx = null;
    this.current = null;
    this.enabled = false;
    this.scene = 'lamp';
    this.phase = 0;
    this.volume = .65;
    this.ducking = false;
    this.retiring = 0;
  }

  _ensureCtx() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      try {
        this.ctx = new Ctx();
      } catch {
        return false;
      }
      this.master = this.ctx.createGain();
      this.listener = this.ctx.createStereoPanner();
      this.speechSpace = this.ctx.createBiquadFilter();
      this.speechSpace.type = 'peaking';
      this.speechSpace.frequency.value = 1850;
      this.speechSpace.Q.value = .68;
      this.speechSpace.gain.value = this.ducking ? -3.5 : 0;
      this.listener.connect(this.speechSpace).connect(this.master);
      this.master.gain.value = this._level();
      const rumble = this.ctx.createBiquadFilter();
      rumble.type = 'highpass';
      rumble.frequency.value = 46;
      this.master.connect(rumble).connect(this.ctx.destination);
      this.noise = this.ctx.createBuffer(1, 32000 * 16, 32000);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = rand(-1, 1);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  _level() {
    return this.volume * (this.ducking ? .28 : 1);
  }

  _ramp(seconds) {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this._level(), this.ctx.currentTime, seconds);
  }

  setVolume(level) {
    if (Number.isFinite(level)) this.volume = Math.max(0, Math.min(1, level));
    this._ramp(.032);
    return this.volume;
  }

  setDucking(active) {
    this.ducking = !!active;
    const time = this.ducking ? .058 : .36;
    if (this.speechSpace) {
      this.speechSpace.gain.setTargetAtTime(this.ducking ? -3.5 : 0, this.ctx.currentTime, time);
    }
    this._ramp(time);
  }

  worldTime() {
    return this.current ? this.current.phase + this.ctx.currentTime - this.current.start : this.phase;
  }

  setWeather(air) {
    const layer=this.current;
    if (!layer?.bedSource || layer.place==="lamp" || this.ctx.currentTime<layer.nextAir) return;
    const now=this.ctx.currentTime;
    layer.nextAir=now+.12;
    const drift=layer.place==="rain" ? (air.rain-.71)*.68 : (air.gust-.5)*.24;
    layer.bedGain.gain.setTargetAtTime(layer.profile.level*(1+drift),now,.34);
  }

  // A very short, damped palm or knuckle transient. Only on contact,
  // using the same room gain, reverb and mute setting as the surroundings.
  meet(kind,x) {
    const c=this.ctx, room=this.current;
    if(!c || c.state!=="running" || !this.enabled || !room)return;
    const t=c.currentTime+.006, pan=.7*x, palm=kind==="five";
    room.air(t,.001,.066,palm?1035:421,.78,.178,pan,pan,palm?2600:530);
    if(palm)room.air(t+.009,.002,.081,2240,.65,.121,pan,pan,790);
    const skin=c.createOscillator(), gain=c.createGain();
    skin.frequency.setValueAtTime(palm?451:285,t);
    skin.frequency.exponentialRampToValueAtTime(palm?201:106,t+.053);
    skin.connect(gain);
    room.voice(skin,gain,t,.002,.071,palm?.104:.137,pan,pan);
  }

  skip(delays,x,speed){
    const c=this.ctx,room=this.current;
    if(!c||c.state!=="running"||!this.enabled||room?.place!=="sunset"||!delays)return;
    const now=c.currentTime, pan=x*.83;
    for(let i=0;i<delays.length;i++){
      const t=now+delays[i]/speed+.032+i*.009;
      const power=1-i*.176;
      room.air(t,.003,.169,810,1.13,.105*power,pan,pan,3417);
      room.air(t+.031,.019,.23,1926,1.27,.049*power,pan,pan,628);
      const drop=c.createOscillator(), amp=c.createGain();
      drop.frequency.setValueAtTime(319+57*i,t);
      drop.frequency.exponentialRampToValueAtTime(628+139*i,t+.067);
      drop.connect(amp);
      room.voice(drop,amp,t,.006,.094,.091*power,pan,pan);
    }
  }

  keepsake(item,x){
    const c=this.ctx,room=this.current;
    const place={lamp:"lamp",teru:"rain",float:"sunset"}[item.key];
    if(!place || !c || c.state!=="running" || !this.enabled || room?.place!==place)return;
    const now=c.currentTime+.003,pan=.73*x;
    if(now<(room.tickUntil||0))return;
    room.tickUntil=now+.164;
    function strike(delay,frequency,amplitude,decay){
      const tone=c.createOscillator(),gain=c.createGain();
      tone.frequency.value=frequency;
      tone.connect(gain);
      room.voice(tone,gain,now+delay,.0023,decay,amplitude,pan,pan*.945);
    }
    if(item.key==="lamp"){
      // A spring switch with two detents, followed by the quick, loose
      // run of the ball chain against the brass mouth of the lamp.
      room.air(now,.001,.046,609,1.4,.079,pan,pan,912);
      room.air(now+.083,.002,.052,1193,1.39,.065,pan,pan,642);
      const click=item.dimmed?647:809;
      strike(.004,click,.039,.092);
      strike(.079,click*.741,.051,.146);
      for(const delay of [.111,.134,.177,.234])
        strike(delay,2523+delay*704,.018*(1.-delay*3.),.086);
    }else if(item.key==="teru"){
      room.air(now,.022,.26,844,1.32,.013,pan,pan,1306);
      for(const [delay,k] of [[.039,1],[.249,.51],[.473,.209]]){
        strike(delay,1812,.043*k,.341);
        strike(delay+.001,1877,.019*k,.219);
        strike(delay,4338,.011*k,.123);
      }
    }else{
      // Short hollow ring. The knotted rope damps the high partials.
      room.air(now,.005,.161,306,.65,.057,pan,pan,157);
      strike(.006,426,.064,.353);
      strike(.007,911,.035,.258);
      strike(.007,1986,.017,.166);
      room.air(now+.146,.053,.358,516,1.6,.019,pan,pan,371);
    }
  }

  ring(){
    const c=this.ctx,room=this.current;
    if(!c||c.state!=="running"||!this.enabled||room?.place!=="morning")return;
    const t=c.currentTime;
    if(t<(room.strikeUntil??0))return;
    room.strikeUntil=t+.48;
    for(const [delay,amp] of [[.061,1],[.314,.49],[.617,.14]]){
      for(const [hz,level,hang] of [[1280,.048,1.67],[1293,.016,1.12],[3056,.017,.64],[4820,.008,.315]]){
        const stem=c.createOscillator(), resonator=c.createGain();
        stem.frequency.value=hz;stem.connect(resonator);
        room.voice(stem,resonator,t+delay,.004,hang,level*amp,.38,.42);
      }
    }
  }

  tune(station=0){
    const c=this.ctx,room=this.current;
    if(!c||c.state!=="running"||!this.enabled||room?.place!=="rain")return;
    const t=c.currentTime;
    if(t<(room.tuningUntil??0))return;
    room.tuningUntil=t+1.75;
    room.air(t,.041,.49,742,.89,.037,.41,.4,2378);
    const intervals=[[0,7,11,12],[0,4,11,7],[5,9,12,7],[7,11,2,0]][station%4];
    for(let i=0;i<4;i++){
      const note=293.66*Math.pow(2,intervals[i]/12);
      for(let j=1;j<=3;j++){
        const when=t+.344+[0,.293,.473,.882][i];
        const osc=c.createOscillator();
        osc.frequency.setValueAtTime(note*(j+(j-1)*.003),when);
        osc.detune.setValueAtTime(-6,when);
        osc.detune.linearRampToValueAtTime(0,when+.09);
        const filter=c.createBiquadFilter();
        filter.type="lowpass";filter.frequency.value=1612;filter.Q.value=.42;
        osc.connect(filter);
        room.voice(osc,filter,when,.012,i===3?1.44:.9,.084/(j*j),.42,.42);
      }
    }
  }

  purr(){
    const c=this.ctx, room=this.current;
    if(!c||c.state!=="running"||!this.enabled||room?.place!=="lamp")return;
    const t=c.currentTime;
    if(t<(room.purrUntil??0))return;
    room.purrUntil=t+2.57;
    // A laryngeal pulse excites a handful of low resonances. The pause
    // between exhale and inhale stays audible even on small speakers.
    const buffer=c.createBuffer(1,Math.ceil(3.35*c.sampleRate),c.sampleRate);
    const data=buffer.getChannelData(0);
    let angle=0, turbulence=0;
    for(let i=0;i<data.length;i++){
      const u=i/c.sampleRate;
      const breath=Math.sin(4.09*u+.23*Math.sin(u*2.78)+.25);
      angle+=2*Math.PI*(25.4+1.74*breath+.64*Math.sin(u*11.7))/c.sampleRate;
      const flutter=.5+.5*Math.sin(angle);
      turbulence=.955*turbulence+.045*rand(-1,1);
      const signal=.41*Math.sin(angle*3)+.27*Math.sin(angle*4+.3)+.122*Math.sin(angle*5);
      data[i]=(.21+.67*Math.abs(breath))*(.39*signal+flutter*turbulence*2.32);
    }
    const src=c.createBufferSource();
    src.buffer=buffer;
    room.voice(src,src,t+.043,.209,3.08,.29,.38,.26);
  }

  setView(yaw) {
    if (!this.current || !this.listener || Math.abs(yaw - (this.lastYaw ?? Infinity)) < .006) return;
    this.lastYaw = yaw;
    const now = this.ctx.currentTime, sine = Math.sin(yaw);
    this.listener.pan.setTargetAtTime(sine * this.current.profile.turn, now, .09);
    this.current.ears.forEach((ear,i)=>{
      ear.delayTime.setTargetAtTime(.00034 + (i ? -1 : 1)*.00032*sine, now, .09);
    });
  }

  _replace() {
    if (this.current) {
      const ctx = this.ctx;
      this.retiring++;
      this.current.retire(() => {
        if (ctx !== this.ctx) return;
        this.retiring--;
        if (!this.enabled && !this.retiring) ctx.suspend();
      });
    }
    this.current = this.enabled ? new Soundscape(this) : null;
    this.lastYaw = null;
  }

  setScene(scene) {
    if (!['lamp', 'rain', 'sunset', 'morning'].includes(scene)) scene = 'lamp';
    if (this.scene === scene) return;
    this.scene = scene;
    this.phase = 0;
    if (this.enabled) this._replace();
  }

  toggle(force) {
    const next = typeof force === 'boolean' ? force : !this.enabled;
    if (this.enabled === next) return this.enabled;
    if (next && !this._ensureCtx()) return false;
    this.enabled = next;
    this._replace();
    return this.enabled;
  }

  dispose() {
    this.toggle(false);
    const ctx = this.ctx;
    this.retiring = 0;
    this.ctx = this.master = this.noise = this.listener = this.speechSpace = null;
    return ctx?.close();
  }
}

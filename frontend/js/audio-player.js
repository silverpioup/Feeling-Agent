import { DialogueRoom } from "./ambience.js";

/** StreamPlayer — plays a stream of raw PCM16 chunks through Web Audio with
 *  click-free scheduling, and exposes a frame-accurate mouth-energy timeline
 *  so the avatar's lips track the *actual* audio being heard.
 *
 *  Scheduling rules that keep playback clean:
 *   - one audio stream at a time (start() kills the previous one)
 *   - every chunk starts exactly where the previous one ended (no overlaps,
 *     no inserted delay — the chunks are one contiguous PCM stream)
 *   - if the network stalls, the gap is real silence, never duplicated audio
 */
export class StreamPlayer {
  constructor() {
    this.ctx = null;
    this.place = "lamp";
    this.framing = "portrait";
    this.room = null;
    this.output = null;
    this.sampleRate = 24000;
    this.chunks = [];          // {buffer, start, duration}
    this.previous = null;
    this.timeline = [];        // {t0, energy} 40ms frames
    this.cues = [];
    this.frameSeconds = 0.04;
    this.nextTime = 0;
    this.onended = null;
    this.playing = false;
    this.streamId = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();
      this.output = this.ctx.createGain();
      this.output.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return true;
  }

  setPerspective(place=this.place, framing=this.framing) {
    this.place = place;
    this.framing = framing;
    this.room?.setPerspective(place, framing);
  }

  start(sampleRate = 24000) {
    if (!this.ensureContext()) return false;
    this.stop();
    this.room = new DialogueRoom(this.ctx, this.output);
    this.room.setPerspective(this.place, this.framing);
    this.sampleRate = sampleRate;
    this.streamId += 1;
    // small lead time; everything is contiguous from here
    this.nextTime = this.ctx.currentTime + 0.06;
    this.playing = true;
    return true;
  }

  feed(bytes, energy = [], { visemes, hz, cue, gap_ms: gapMs = 0 } = {}) {
    if (!this.ctx || !this.playing || !bytes || !bytes.byteLength) return;
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
    if (!pcm.length) return;
    const buffer = this.ctx.createBuffer(1, pcm.length, this.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768.0;
    const duration = pcm.length / this.sampleRate;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.room.input);
    // never schedule in the past (avoids overlap clicks); otherwise strictly
    // contiguous with the previous chunk
    const gap = Math.max(0, Math.min(.8, gapMs / 1000));
    // A brief breath or 嗯 can be the only usable sound in the first
    // codec block. Allow the next one to arrive before that syllable
    // runs out. Use the same schedule for the face and the direct path.
    const initial = cue && !this.chunks.length;
    // One ordinary PCM block is about 480 ms. After a short first
    // block the silence trimmer can hold a breath until the next vowel.
    const lead = initial ? Math.max(.06, Math.min(.22, .48 - duration)) : .03;
    const start = Math.max(this.nextTime + gap, this.ctx.currentTime + lead);
    this.nextTime = start + duration;
    source.start(start);
    this.chunks.push({ buffer: source, start, duration });
    if (cue) this.cues.push({ start, cue });
    if (energy && energy.length) {
      const t0 = start;
      for (let i = 0; i < energy.length; i++) {
        const at = t0 + i * this.frameSeconds;
        this.timeline.push({ t0: at, until: Math.min(at + this.frameSeconds, start + duration),
          energy: Math.min(1, Math.max(0, energy[i])), shape: visemes?.[i], hz: hz?.[i] || 0 });
      }
    }
  }

  // AudioContext.currentTime can lead the actual speaker, particularly
  // on wireless headsets. Both animation and release must use the same clock.
  audibleTime() {
    const t=this.ctx.currentTime;
    const stamp=this.ctx.getOutputTimestamp?.();
    if(stamp?.contextTime>0 && stamp.performanceTime>0){
      const speaker=stamp.contextTime+(performance.now()-stamp.performanceTime)*.001;
      if(speaker<=t && t-speaker<.65)return speaker;
    }
    return t - Math.min(.55, this.ctx.outputLatency || 0);
  }

  /** Cues and mouth shapes use the audio clock. The eyes lead articulation. */
  sample(perform) {
    if (!this.playing || this.ctx?.state !== "running") return null;
    const t = this.audibleTime();
    while (perform && this.cues.length && this.cues[0].start <= t + .095) {
      perform(this.cues.shift().cue);
    }
    // Account for jaw easing. During real pauses the mouth gets zero energy.
    const read = t + .026;
    while (this.timeline.length && this.timeline[0].until <= read) this.previous = this.timeline.shift();
    const [frame, next] = this.timeline;
    if (!frame || read < frame.t0) return null;
    // Coarticulate successive vowels between the 40 ms analysis centres.
    // Neither a closed hum nor an actual scheduling gap is an open vowel.
    const centre = (frame.t0 + frame.until) * .5;
    const before = read < centre;
    const other = before ? this.previous : next;
    if (!other || frame.energy < .07 || other.energy < .07 ||
        !frame.hz || !other.hz || frame.shape?.length !== 5 || other.shape?.length !== 5) return frame;
    const gap = before ? frame.t0 - other.until : other.t0 - frame.until;
    if (Math.abs(gap) > .0001) return frame;
    const ratio = (read - centre) / ((other.t0 + other.until) * .5 - centre);
    const shape = frame.shape.map((v, i) => v + (other.shape[i] - v) * ratio);
    return { ...frame, shape, energy: frame.energy + (other.energy - frame.energy) * ratio };
  }

  mouthValue() { return this.sample()?.energy || 0; }

  get ended() {
    if (!this.ctx) return true;
    const t = this.audibleTime();
    while (this.chunks.length && this.chunks[0].start + this.chunks[0].duration + 0.05 < t) {
      this.chunks.shift();
    }
    if (this.chunks.length) return false;
    this.previous = null;
    this.timeline.length = 0;
    return true;
  }

  stop() {
    this.playing = false;
    this.room?.close();
    this.room = null;
    for (const entry of this.chunks) {
      try { entry.buffer.stop(this.ctx.currentTime+.010); } catch (e) { /* already stopped */ }
    }
    this.chunks = [];
    this.previous = null;
    this.timeline = [];
    this.cues = [];
    this.nextTime = 0;
  }
}

/** Explicit, on-device voice input. Never touches browser speech services. */
export class LocalMic {
  constructor(client, callbacks) {
    this.client = client;
    this.onBeat = callbacks.onBeat;
    this.talking = callbacks.talking || (() => false);
    this.stopped = callbacks.stopped || (() => {});
    this.session = 0;
    this.revision = 0;
    this.requests = new Set();
    this.resetSegment();
  }

  resetSegment() {
    this.audio = [];
    this.leading = [];
    this.hot = this.silent = 0;
    this.inSpeech = false;
    this.lastPartial = 0;
  }

  async start(auto) {
    const client = this.client;
    if (client.active) return;
    this.cancelPending();
    const generation = ++this.session;
    this.resetSegment();
    this.auto = auto;
    this.noise = .0013;
    client.active = true;
    try {
      const ctx = this.ctx = new AudioContext({ latencyHint:"interactive" });
      if (ctx.state === "suspended") await ctx.resume();
      if (generation !== this.session) return;
      const stream = await navigator.mediaDevices.getUserMedia({audio:{
        channelCount:1, echoCancellation:true, noiseSuppression:true, autoGainControl:true
      }});
      if (generation !== this.session) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      this.stream = stream;
      await ctx.audioWorklet.addModule("/js/microphone-worklet.js");
      if (generation !== this.session) return;
      this.source = ctx.createMediaStreamSource(stream);
      this.worklet = new AudioWorkletNode(ctx, "feeling-mic", { numberOfInputs:1, numberOfOutputs:0 });
      this.worklet.port.onmessage = e => {
        if (this.session === generation) this.frame(e.data);
      };
      this.source.connect(this.worklet);
      stream.getAudioTracks()[0].addEventListener("ended", () => {
        if (generation !== this.session) return;
        this.stop(false);
        client.mode = "off";
        this.stopped();
        client.onError("麦克风已断开。");
      });
      if (!auto) client.onVad(true);
    } catch (error) {
      if (generation !== this.session) return;
      this.stop(false);
      client.mode = "off";
      this.stopped();
      client.onError(error.name === "NotAllowedError"
        ? "浏览器未获得麦克风权限" : "无法使用麦克风，请确认设备已连接。");
    }
  }

  frame(data) {
    let energy = 0;
    for (const x of data) energy += x*x;
    const rms = Math.sqrt(energy / data.length) / 32768;
    const threshold = Math.max(this.talking() ? .019 : .009, Math.min(.057, this.noise * 3.5));
    if (this.auto && !this.inSpeech) {
      this.leading.push(data);
      if (this.leading.length > 14) this.leading.shift();
      this.hot = rms >= threshold ? this.hot+1 : Math.max(0,this.hot-2);
      if (rms < threshold) this.noise += (rms-this.noise)*.035;
      if (this.hot < (this.talking() ? 9 : 4)) return;
      this.audio = this.leading;
      this.leading = [];
      this.inSpeech = true;
      this.client.onVad(true);
    } else {
      this.audio.push(data);
    }
    this.onBeat?.(rms>threshold*.71);
    this.silent = rms > threshold*.56 ? 0 : this.silent+1;
    if (this.audio.length >= 4400 || (this.auto && this.silent >= 37)) {
      if (!this.auto) return this.stop(true);
      const samples = this.audio;
      this.resetSegment();
      this.client.onVad(false);
      this.recognize(samples, true);
    } else if (this.audio.length - this.lastPartial >= 72 && !this.requests.size) {
      this.lastPartial = this.audio.length;
      this.recognize(this.audio, false);
    }
  }

  async recognize(packets, final) {
    if (!packets.length) return;
    const revision = ++this.revision;
    const abort = new AbortController();
    this.requests.add(abort);
    const pcm = new Int16Array(packets.length * 320);
    for (let i=0;i<packets.length;i++) pcm.set(packets[i], i*320);
    try {
      const response = await fetch("/api/asr", { method:"POST", headers:{
        "Content-Type":"audio/pcm;rate=16000;channels=1"
      }, body:pcm, signal:abort.signal });
      if (!response.ok) throw Error("ASR");
      const { text } = await response.json();
      if (abort.signal.aborted || this.client.closed) return;
      if (final) this.client.onFinal(text || "");
      else if (text && revision === this.revision) this.client.onPartial(text);
    } catch {
      if (!abort.signal.aborted && final) this.client.onError("本机未能识别这段声音，请再试一次。");
    } finally {
      this.requests.delete(abort);
    }
  }

  cancelPending() {
    for (const r of this.requests) r.abort();
    this.requests.clear();
  }

  stop(submit) {
    ++this.session;
    this.client.active = false;
    if(!this.auto)this.client.mode="off";
    this.client.onVad(false);
    this.source?.disconnect();
    this.worklet?.port.close();
    this.worklet?.disconnect();
    this.stream?.getTracks().forEach(t => t.stop());
    this.ctx?.close().catch(() => {});
    this.ctx = this.source = this.stream = this.worklet = null;
    this.cancelPending();
    if (submit) this.recognize(this.audio, true);
    this.resetSegment();
  }
}

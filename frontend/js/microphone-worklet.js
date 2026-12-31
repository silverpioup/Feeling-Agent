// Send exactly 20 ms of mono PCM16. Integrate samples over each output
// interval so the fallback works on 44.1/48 kHz devices without clock drift.
class FeelingMicrophone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.width = sampleRate / 16000;
    this.left = this.width;
    this.sum = this.offset = 0;
    this.packet = new Int16Array(320);
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (const sample of input) {
      let rest = 1;
      while (rest > 1e-8) {
        const portion = Math.min(rest, this.left);
        this.sum += portion * sample;
        this.left -= portion;
        rest -= portion;
        if (this.left > 1e-8) continue;
        const value = Math.min(1, Math.max(-1, this.sum / this.width));
        this.packet[this.offset++] = Math.round(value * 32767);
        if (this.offset === 320) {
          this.port.postMessage(this.packet, [this.packet.buffer]);
          this.packet = new Int16Array(320);
          this.offset = 0;
        }
        this.left = this.width;
        this.sum = 0;
      }
    }
    return true;
  }
}
registerProcessor("feeling-mic", FeelingMicrophone);

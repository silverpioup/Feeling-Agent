import { LocalMic } from "./local-mic.js";
/** AsrClient. The local profile uses an isolated PCM path.
 *
 *  Primary: Browser native Web Speech API (SpeechRecognition / webkitSpeechRecognition)
 *           for instant, streaming Chinese speech-to-text & hands-free auto mode.
 *  Fallback: MediaRecorder + backend `/api/asr` (Gemini native audio transcription)
 *            when Web Speech API is unavailable.
 */
export class AsrClient {
  constructor(callbacks = {}) {
    this.onVad = callbacks.onVad || (() => {});
    this.onPartial = callbacks.onPartial || (() => {});
    this.onFinal = callbacks.onFinal || (() => {});
    this.onError = callbacks.onError || (() => {});
    this.local = callbacks.local ? new LocalMic(this, callbacks) : null;

    this.mode = "off";       // "off" | "push" | "auto"
    this.active = false;
    this.closed = false;

    this.SpeechRec = this.local ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null;
    this.recognition = null;
    this.mediaRecorder = null;
    this.stream = null;
    this.chunks = [];
    this._latestTranscript = "";
  }

  get supported() {
    if (this.local) return !!(navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode);
    return Boolean(this.SpeechRec || (navigator.mediaDevices && window.MediaRecorder));
  }

  get engineName() {
    if (this.local) return "SenseVoiceSmall · 本机";
    return this.SpeechRec ? "浏览器原生语音识别" : "云端语音识别 (Gemini)";
  }

  async enable() {
    return this.supported;
  }

  ensureSocket() {
    // Kept as a no-op for API compatibility
  }

  setMode(mode) {
    if (mode==="auto" && this.mode!=="auto" && this.active) this._stopListening(false);
    this.mode = mode;
    if (mode === "auto") {
      this._startListening(true);
    } else if (mode === "off") {
      this._stopListening(false);
    }
  }

  setPressed(pressed) {
    if (this.mode === "auto") return;
    if (pressed) {
      this.mode = "push";
      this._startListening(false);
    } else {
      if(this.local && !this.active)return;
      this.mode = "off";
      this._stopListening(true);
    }
  }

  _startListening(continuous) {
    if (this.closed || this.active) return;
    if (this.local) return this.local.start(continuous);
    if (this.SpeechRec) {
      this._startWebSpeech(continuous);
    } else {
      this._startRecorder();
    }
  }

  _stopListening(emitResult) {
    if (this.local) return this.local.stop(emitResult);
    if (!this.active) return;
    this.active = false;
    if (this.recognition) {
      try {
        if (emitResult) this.recognition.stop();
        else this.recognition.abort();
      } catch (e) { /* noop */ }
      this.recognition = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== "inactive") {
      this._shouldUpload = emitResult;
      try { this.mediaRecorder.stop(); } catch (e) { /* noop */ }
    }
    this.onVad(false);
  }

  _startWebSpeech(continuous) {
    const rec = new this.SpeechRec();
    rec.lang = "zh-CN";
    rec.interimResults = true;
    rec.continuous = continuous;
    rec.maxAlternatives = 1;

    this.recognition = rec;
    this.active = true;
    this._latestTranscript = "";

    rec.onspeechstart = () => this.onVad(true);
    rec.onspeechend = () => this.onVad(false);

    rec.onresult = (event) => {
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = (res[0]?.transcript || "").trim();
        if (res.isFinal) finalChunk += text;
        else interim += text;
      }
      if (interim) {
        this._latestTranscript = interim;
        this.onVad(true);
        this.onPartial(interim);
      }
      if (finalChunk) {
        this._latestTranscript = "";
        this.onVad(false);
        this.onFinal(finalChunk);
      }
    };

    rec.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      if (event.error === "not-allowed") {
        this.onError("请允许浏览器使用麦克风权限");
        this.mode = "off";
      } else {
        this.onError(`语音识别提示：${event.error}`);
      }
    };

    rec.onend = () => {
      this.active = false;
      this.onVad(false);
      if (this._latestTranscript) {
        const left = this._latestTranscript;
        this._latestTranscript = "";
        this.onFinal(left);
      }
      // In hands-free auto mode, keep listening continuously
      if (!this.closed && this.mode === "auto") {
        setTimeout(() => {
          if (!this.closed && this.mode === "auto" && !this.active) {
            this._startWebSpeech(true);
          }
        }, 250);
      }
    };

    try {
      rec.start();
    } catch (error) {
      this.active = false;
      this.onError(`无法启动语音识别：${error.message}`);
    }
  }

  async _startRecorder() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      this.onError(`无法访问麦克风：${error.message}`);
      return;
    }
    this.chunks = [];
    this._shouldUpload = true;
    this.active = true;
    this.onVad(true);
    const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
    this.mediaRecorder = new MediaRecorder(this.stream, { mimeType: mime });
    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    this.mediaRecorder.onstop = async () => {
      this.active = false;
      this.onVad(false);
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
      if (!this._shouldUpload || !this.chunks.length) return;
      const blob = new Blob(this.chunks, { type: mime });
      try {
        const resp = await fetch("/api/asr", {
          method: "POST",
          headers: { "Content-Type": mime },
          body: blob,
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (data.text) this.onFinal(data.text);
      } catch (error) {
        this.onError(`云端语音识别失败：${error.message}`);
      }
    };
    this.mediaRecorder.start();
  }

  dispose() {
    this.closed = true;
    this.mode = "off";
    this._stopListening(false);
  }
}

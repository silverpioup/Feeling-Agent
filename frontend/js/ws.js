/** ChatSocket — resilient WebSocket client for /ws/chat with heartbeat and
 *  auto-reconnect that re-attaches to the same session. */
export class ChatSocket {
  constructor(sessionId, persona) {
    this.sessionId = sessionId;
    this.persona = persona;
    this.handlers = new Map();
    this.ws = null;
    this.closed = false;
    this.retryDelay = 700;
    this.heartbeat = null;
    this.onReconnected = null;
  }

  on(type, handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(handler);
    return this;
  }

  connect() {
    if (this.closed) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${location.host}/ws/chat?session_id=${encodeURIComponent(this.sessionId || "")}&persona=${encodeURIComponent(this.persona)}`;
    try {
      this.ws = new WebSocket(url);
    } catch (error) {
      this._scheduleReconnect();
      return;
    }
    this.ws.onopen = () => {
      this.retryDelay = 700;
      clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => this.send({ type: "ping" }), 25000);
      if (this._wasDropped) {
        this._wasDropped = false;
        this.onReconnected?.();
      }
    };
    this.ws.onclose = () => {
      clearInterval(this.heartbeat);
      this._wasDropped = true;
      this.onDisconnected?.();
      this._scheduleReconnect();
    };
    this.ws.onerror = () => { /* onclose follows */ };
    this.ws.onmessage = (event) => {
      let message;
      try { message = JSON.parse(event.data); } catch (error) { return; }
      // hello assigns a newly created session on first visit or after a
      // reset. Automatic reconnect must reuse that id too.
      if(message?.type==="hello" && message.session_id)this.sessionId=message.session_id;
      for (const handler of this.handlers.get(message.type) || []) {
        try { handler(message); } catch (error) { console.error("[ws]", error); }
      }
    };
  }

  _scheduleReconnect() {
    if (this.closed) return;
    setTimeout(() => this.connect(), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 1.7, 9000);
  }

  send(message) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
      return true;
    }
    return false;
  }

  setPersona(persona) {
    this.persona = persona;
  }

  close() {
    this.closed = true;
    clearInterval(this.heartbeat);
    if (this.ws) { try { this.ws.close(); } catch (e) { /* noop */ } }
    this.ws = null;
  }
}

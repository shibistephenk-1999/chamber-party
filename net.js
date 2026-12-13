// Compact WebSocket Client for Chamber Party 3D
const ChamberNet = (() => {
  let ws = null;
  let myId = null;
  let connected = false;
  let pingMs = 0;
  let pingTimer = null;
  let sendAccum = 0;
  let reconnectTimer = null;
  const listeners = {};

  function on(type, fn) { (listeners[type] = listeners[type] || []).push(fn); }
  function emit(type, data) { (listeners[type] || []).forEach((fn) => fn(data)); }

  function wsUrl() {
    if (location.protocol === "http:" || location.protocol === "https:") {
      return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws`;
    }
    return "ws://localhost:8080/ws";
  }

  function connect() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) ws.close();
    clearTimeout(reconnectTimer);
    emit("status", "connecting");
    try { ws = new WebSocket(wsUrl()); } catch { emit("status", "offline"); return; }

    ws.onopen = () => {
      connected = true;
      emit("status", "connected");
      clearInterval(pingTimer);
      pingTimer = setInterval(() => send({ t: "ping", c: performance.now() }), 2500);
      send({ t: "ping", c: performance.now() });
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.t === "welcome") { myId = msg.id; emit("welcome", msg); }
      else if (msg.t === "pong") {
        pingMs = Math.max(1, Math.round(performance.now() - (msg.c || performance.now())));
        emit("ping", pingMs);
      } else emit(msg.t, msg);
    };
    ws.onclose = () => {
      const was = connected;
      connected = false;
      clearInterval(pingTimer);
      emit("status", "offline");
      if (was) reconnectTimer = setTimeout(connect, 3000);
    };
  }

  function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) { ws.send(JSON.stringify(obj)); return true; }
    return false;
  }

  function sendPlayerState(dt, p) {
    if (!connected || !p) return;
    sendAccum += dt;
    if (sendAccum < 0.05) return;
    sendAccum = 0;
    send({
      t: "u",
      d: [
        Math.round(p.x * 100) / 100,
        Math.round(p.y * 100) / 100,
        Math.round(p.z * 100) / 100,
        Math.round(p.yaw * 100) / 100,
        p.alive ? 1 : 0,
        p.knockdownTimer > 0 ? 2 : (p.shoveAnim > 0 ? 1 : 0)
      ]
    });
  }

  return {
    on, connect, send, sendPlayerState,
    isConnected: () => connected,
    getId: () => myId,
    getPing: () => pingMs,
    getInviteUrl: (code) =>
      (location.protocol === "http:" || location.protocol === "https:")
        ? `${location.origin}${location.pathname}?room=${code}`
        : `http://localhost:8080/?room=${code}`
  };
})();

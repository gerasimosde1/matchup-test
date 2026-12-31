// Live connection for the party game. No server and no accounts:
// the host's phone keeps the game, guests talk to it through public MQTT relays.
// Everything is encrypted with a key that exists only in the invite link (after the #).
window.FlouriNet = function () {
  const RELAYS = window.FLOURI_RELAYS || [
    "wss://broker.emqx.io:8084/mqtt",
    "wss://broker.hivemq.com:8884/mqtt",
    "wss://test.mosquitto.org:8081/mqtt",
    "wss://mqtt.eclipseprojects.io:443/mqtt",
  ];
  const mem = {};
  const store = {
    get(k) { try { return localStorage.getItem("flouri." + k) ?? mem[k] ?? null; } catch { return mem[k] ?? null; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem("flouri." + k, v); } catch {} },
  };
  const rand = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const clone = (v) => (v == null ? null : JSON.parse(JSON.stringify(v)));

  // ---- who am I: opening the plain page hosts a party, opening an invite link joins one
  // (a link that also names a player, #room-player, puts that person straight back in their place)
  const [, invited, returning] = /^#([a-z0-9]{12,40})(?:-(k[a-z0-9]{6,30}))?$/.exec(location.hash) || [];
  let mine = null;
  try { mine = JSON.parse(store.get("host")); } catch {}
  if (mine && Date.now() - mine.at > 4 * 864e5) mine = null;
  const isHost = !invited || mine?.room === invited;
  if (isHost && !mine) store.set("host", JSON.stringify((mine = { room: rand(16), at: Date.now() })));
  const room = isHost ? mine.room : invited;
  let uid = store.get("uid");
  if (!uid) store.set("uid", (uid = "u" + rand(12)));
  const inst = { id: rand(8), at: Date.now() };

  const S = { ready: isHost, connected: false, uid, isHost, hostKnown: isHost, hostAway: false, returning: isHost ? null : returning || null, pub: {}, error: null };
  if (returning) history.replaceState(null, "", "#" + invited);
  let V = { pub: {} };
  if (isHost) { try { V = JSON.parse(store.get("state." + room)) || V; } catch {} V.pub ||= {};
    // Raise this number to start the party over: everyone is signed out once, coins and games cleared.
    const RESET = 2;
    if (V.reset !== RESET) { V = { pub: {}, reset: RESET }; store.set("state." + room, JSON.stringify(V)); }
    // Raise this one to clear only the coins, once.
    const SCORES = 1;
    if (V.scores !== SCORES) { delete V.pub.awards; V.scores = SCORES; store.set("state." + room, JSON.stringify(V)); }
  }

  const views = new Set(), secretViews = new Set();
  const at = (path) => path.split("/").reduce((o, k) => o?.[k], V);
  const me = () => Object.keys(V.pub.players || {}).find((p) => V.pub.players[p].uid === uid) || null;
  const newId = () => "k" + Date.now().toString(36) + rand(5);
  function put(path, value) {
    const keys = path.split("/"), last = keys.pop();
    let o = V;
    for (const k of keys) o = o[k] && typeof o[k] === "object" ? o[k] : (o[k] = {});
    if (value == null) delete o[last]; else { if (keys[0] === "inputs") delete o[last]; o[last] = clone(value); } // a changed answer goes to the back of the queue
  }
  let saving;
  function changed() {
    S.pub = clone(V.pub);
    views.forEach((f) => f());
    secretViews.forEach((f) => f(clone(V.secret?.[me()])));
    if (isHost) saving ||= setTimeout(save, 300);
  }
  function save() { clearTimeout(saving); saving = null; if (isHost && !S.error) store.set("state." + room, JSON.stringify(V)); }
  const status = (patch) => { if (Object.keys(patch).some((k) => S[k] !== patch[k])) { Object.assign(S, patch); views.forEach((f) => f()); } };

  // ---- encryption
  const enc = new TextEncoder(), dec = new TextDecoder();
  const keys = (async () => {
    const h = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s + room)));
    return {
      topic: "fl27/" + [...(await h("topic:"))].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join(""),
      key: await crypto.subtle.importKey("raw", await h("key:"), "AES-GCM", false, ["encrypt", "decrypt"]),
    };
  })();
  const seen = new Set();
  const fresh = (id) => !seen.has(id) && (seen.add(id), seen.size > 3000 && seen.delete(seen.values().next().value), true);

  // Sends run one after another so messages leave in the order they were made.
  let line = Promise.resolve();
  function send(lane, msg) {
    msg.m = rand(10); msg.f = inst.id;
    line = line.then(async () => {
      const { key, topic } = await keys, iv = crypto.getRandomValues(new Uint8Array(12));
      const box = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(msg))));
      const out = new Uint8Array(12 + box.length);
      out.set(iv); out.set(box, 12);
      relays.forEach((r) => r.publish(`${topic}/${lane}`, out));
    }).catch((e) => console.warn("send", e));
  }
  let inbox = Promise.resolve();
  function received(bytes) {
    inbox = inbox.then(async () => {
      let msg;
      try {
        const { key } = await keys;
        msg = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12))));
      } catch { return; } // not ours
      if (msg.f !== inst.id && fresh(msg.m)) (isHost ? hostHears : guestHears)(msg);
    }).catch((e) => console.error(e));
  }

  // ---- a very small MQTT 3.1.1 client, one per relay
  const str = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  const packet = (type, ...parts) => {
    let n = parts.reduce((a, p) => a + p.length, 0);
    const len = [];
    do { let b = n & 127; n >>= 7; len.push(n ? b | 128 : b); } while (n);
    const out = new Uint8Array(1 + len.length + parts.reduce((a, p) => a + p.length, 0));
    out[0] = type; out.set(len, 1);
    let i = 1 + len.length;
    for (const p of parts) { out.set(p, i); i += p.length; }
    return out;
  };
  function relay(url) {
    const r = { up: false, heard: 0 };
    let ws, buf = new Uint8Array(0), tries = 0, again, slow;
    r.open = async () => {
      clearTimeout(again);
      const { topic } = await keys;
      if (ws && ws.readyState < 2) return;
      let w;
      try { w = ws = new WebSocket(url, "mqtt"); } catch { return; }
      w.binaryType = "arraybuffer"; buf = new Uint8Array(0); r.heard = Date.now();
      w.onopen = () => w.send(packet(0x10, str("MQTT"), [4, 2, 0, 40], str("fl" + rand(16))));
      clearTimeout(slow);
      slow = setTimeout(() => { if (ws === w && !r.up) { ws = null; try { w.close(); } catch {} again = setTimeout(r.open, Math.min(r.ever ? 500 : 60000, 500 * 2 ** tries++)); } }, 9000); // never hang on a half-open connection
      w.onclose = () => {
        if (ws !== w) return;
        ws = null; r.up = false; check();
        again = setTimeout(r.open, Math.min(r.ever ? 5000 : 60000, 500 * 2 ** tries++) + Math.random() * 700);
      };
      w.onmessage = (e) => {
        if (ws !== w) return;
        r.heard = Date.now();
        const add = new Uint8Array(e.data), all = new Uint8Array(buf.length + add.length);
        all.set(buf); all.set(add, buf.length); buf = all;
        for (;;) {
          let n = 0, i = 1, shift = 0, b;
          do { if (i >= buf.length) return; b = buf[i++]; n |= (b & 127) << shift; shift += 7; } while (b & 128);
          if (buf.length < i + n) return;
          const type = buf[0] >> 4, qos = (buf[0] >> 1) & 3, body = buf.slice(i, i + n);
          buf = buf.slice(i + n);
          if (type === 2) {
            if (body[1]) { w.close(); return; }
            w.send(packet(0x82, [0, 1], ...(isHost ? ["h", "g"] : ["g"]).flatMap((l) => [str(`${topic}/${l}`), [0]])));
          } else if (type === 9) { r.up = r.ever = true; tries = 0; check(); if (isHost) snapshotSoon(); else hello(); }
          else if (type === 3) received(body.slice(2 + (body[0] << 8) + body[1] + (qos ? 2 : 0)));
        }
      };
    };
    r.publish = (topic, bytes) => { if (r.up && ws?.readyState === 1 && ws.bufferedAmount < 1e6) ws.send(packet(0x30, str(topic), bytes)); };
    r.ping = () => { if (r.up && ws?.readyState === 1) ws.send(new Uint8Array([0xc0, 0])); };
    r.drop = () => { const w = ws; if (w) { ws = null; r.up = false; try { w.close(); } catch {} } tries = 0; r.open(); };
    return r;
  }
  const relays = RELAYS.map(relay);
  let hostHeard = 0;
  function check() {
    const up = relays.some((r) => r.up);
    // two different troubles: my own line is down, or the host's phone is asleep / on another page
    const quiet = !isHost && S.hostKnown && Date.now() - hostHeard > 14000;
    status({ connected: up && !quiet, hostAway: up && quiet });
  }

  // ---- host side
  let seq = 0, queue = [], acks = [], flushing, snapping;
  const lastSeen = {}, doneOps = new Map();
  function apply(patch) { for (const [k, v] of Object.entries(patch)) put(k, v); }
  function hostWrite(patch, ack) {
    apply(patch); changed();
    const open = Object.fromEntries(Object.entries(patch).filter(([k]) => !/^inputs(\/|$)/.test(k)));
    if (Object.keys(open).length) queue.push(clone(open));
    if (ack) acks.push(ack);
    flushing ||= setTimeout(flush, 90);
  }
  function flush() {
    flushing = null;
    send("g", { t: "p", seq: ++seq, i: inst, now: Date.now(), ps: queue, ok: acks });
    queue = []; acks = [];
  }
  function snapshotSoon() {
    snapping ||= setTimeout(() => {
      snapping = null;
      if (flushing) { clearTimeout(flushing); flush(); }
      send("g", { t: "s", seq, i: inst, now: Date.now(), pub: V.pub, secret: V.secret || null });
    }, 250);
  }
  const NAME = /^[A-Za-z0-9]{1,40}$/;
  // A guest may change players, their own presence, and answers of the open round. Nothing else.
  function allowed(path, value) {
    const p = path.split("/"), g = V.pub.game;
    if (p.some((k) => !NAME.test(k) || k in Object.prototype) || JSON.stringify(value ?? null).length > 600) return false;
    if (p[0] === "inputs") return p.length === 3 && g?.rk === p[1] && g.open === true;
    if (p[0] !== "pub") return false;
    if (p[1] === "done" || p[1] === "live") return p.length === 4 && g?.rk === p[2] && g.open === true;
    if (!/^kfamily(0[1-9]|1[0-3])$/.test(p[2])) return false; // only the thirteen on the list
    if (p[1] === "online") return p.length === 3;
    if (p[1] === "players") return (p.length === 3 && typeof value?.name === "string") || (p.length === 4 && p[3] === "uid" && value == null && !!V.pub.players?.[p[2]]);
    return false;
  }
  function hostHears(msg) {
    if (S.error) return;
    if (msg.i && msg.i.id !== inst.id) { // this party is also open in another tab: the newest one runs it
      if (msg.i.at > inst.at) { save(); S.error = "Το παιχνίδι άνοιξε σε άλλη καρτέλα. · Il gioco è aperto in un’altra scheda."; S.ready = false; views.forEach((f) => f()); }
      return;
    }
    if (typeof msg.u !== "string") return;
    lastSeen[msg.u] = Date.now();
    if (msg.t === "hi") snapshotSoon();
    if (msg.t === "op") {
      if (doneOps.has(msg.id)) send("g", { t: "a", id: msg.id, bad: doneOps.get(msg.id) });
      else {
        const bad = !msg.patch || !Object.entries(msg.patch).every(([k, v]) => allowed(k, v));
        doneOps.set(msg.id, bad);
        if (doneOps.size > 2000) doneOps.delete(doneOps.keys().next().value);
        if (bad) send("g", { t: "a", id: msg.id, bad });
        else hostWrite(msg.patch, msg.id);
      }
    }
    presence();
  }
  function presence() {
    const patch = {};
    for (const [id, p] of Object.entries(V.pub.players || {})) {
      const on = !!p.uid && (p.uid === uid || Date.now() - (lastSeen[p.uid] || 0) < 20000);
      if (on !== !!V.pub.online?.[id]) patch[`pub/online/${id}`] = on ? { x: true } : null;
    }
    if (Object.keys(patch).length) hostWrite(patch);
  }

  // ---- guest side
  let known = null, have = 0, offset = null, lastHi = 0;
  const waiting = new Map();
  function hello() {
    if (Date.now() - lastHi < 700) return;
    lastHi = Date.now();
    send("h", { t: "hi", u: uid });
  }
  function guestHears(msg) {
    if (msg.t === "a") { settle(msg.id, msg.bad); return; }
    if (!msg.i || (known && known.at > msg.i.at)) return;
    hostHeard = Date.now();
    const o = msg.now - hostHeard;
    if (offset == null || known?.id !== msg.i.id || o > offset) offset = o;
    if (msg.t === "s") {
      if (known?.id !== msg.i.id || msg.seq >= have) {
        known = msg.i; have = msg.seq; V = { pub: msg.pub || {}, secret: msg.secret };
        S.ready = S.hostKnown = true; comeBack(); changed();
      }
    } else if (known?.id !== msg.i.id || (msg.t === "b" ? msg.seq > have : msg.seq > have + 1)) hello();
    else if (msg.t === "p" && msg.seq === have + 1) { have = msg.seq; msg.ps.forEach(apply); if (msg.ps.length) changed(); }
    if (msg.t === "p") msg.ok.forEach((id) => settle(id));
    check();
  }
  let coming = false;
  function comeBack() {
    const id = S.returning, done = () => { S.returning = null; coming = false; views.forEach((f) => f()); };
    if (!id || coming) return;
    const p = V.pub.players?.[id];
    if (!p?.avatar || p.uid === uid) { S.returning = null; return; }
    coming = true;
    claim(id, {}).then(done, done); // if it fails, they simply see the list of names
  }
  function settle(id, bad) {
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id); clearInterval(w.timer);
    bad ? w.reject(new Error("refused")) : w.resolve();
  }
  let answering = null; // a changed answer replaces the one still being delivered
  function guestWrite(patch) {
    const id = rand(12), msg = () => ({ t: "op", u: uid, id, patch });
    if (Object.keys(patch).some((k) => k.startsWith("inputs/"))) { if (answering) settle(answering); answering = id; }
    return new Promise((resolve, reject) => {
      let n = 0;
      const timer = setInterval(() => { if (++n > 7) { waiting.delete(id); clearInterval(timer); reject(new Error("no answer")); } else send("h", msg()); }, 1300);
      waiting.set(id, { resolve, reject, timer });
      send("h", msg());
    });
  }

  // ---- upkeep
  let lastPing = 0, turn = 0;
  setInterval(() => {
    const now = Date.now();
    if (isHost) { if (S.error) return; presence(); send("g", { t: "b", seq, i: inst, now }); }
    else if (!S.hostKnown) hello();
    else if (now - hostHeard > 7000) hello();
    else if (turn++ % 2) send("h", { t: "on", u: uid });
    if (now - lastPing > 5500) { lastPing = now; relays.forEach((r) => r.ping()); }
    relays.forEach((r) => { if (r.up && now - r.heard > 16000) r.drop(); });
    check();
  }, 3000);
  const wake = () => {
    if (document.visibilityState !== "visible") { save(); return; }
    relays.forEach((r) => { if (!r.up || Date.now() - r.heard > 6000) r.drop(); });
    if (isHost) snapshotSoon(); else hello();
  };
  document.addEventListener("visibilitychange", wake);
  addEventListener("online", wake);
  addEventListener("pageshow", (e) => e.persisted && wake());
  addEventListener("pagehide", save);
  addEventListener("hashchange", () => location.reload());

  const write = (patch) => (isHost ? (hostWrite(patch), Promise.resolve()) : guestWrite(patch));
  const now = () => Date.now() + (isHost ? 0 : offset || 0);
  const claim = (id, extra) => {
    const old = me();
    return write({
      ...(old && old !== id && { [`pub/players/${old}/uid`]: null }),
      [`pub/online/${id}`]: { x: true },
      [`pub/players/${id}`]: { ...at(`pub/players/${id}`), ...extra, uid },
    });
  };
  let liveValue, liveTimer = null;
  const input = (value) => {
    const rk = V.pub.game.rk, id = me();
    return write({ [`inputs/${rk}/${id}`]: value, [`pub/done/${rk}/${id}`]: true }).then(() => { if (!isHost) store.set("answer", JSON.stringify([rk, value])); });
  };
  return {
    state: S, views, me, newId, write, claim, input, now, storage: store, _relays: relays,
    start() { changed(); relays.forEach((r) => r.open()); },
    read: async (path) => clone(at(path)),
    leave: () => write({ [`pub/players/${me()}/uid`]: null }),
    // Fast-changing progress (taps): only the newest value matters, so send at most 4 a second.
    live(value) {
      liveValue = [`pub/live/${V.pub.game.rk}/${me()}`, value];
      liveTimer ||= setTimeout(() => { liveTimer = null; write({ [liveValue[0]]: liveValue[1] }).catch(() => {}); }, 250);
      return Promise.resolve();
    },
    // Counts down to the real New Year. After that, a short countdown so it can be played again.
    midnight() {
      const t = new Date(2027, 0, 1).getTime();
      return t > Date.now() ? t : Date.now() + 15000;
    },
    onSecret(f) { secretViews.add(f); f(clone(V.secret?.[me()])); return () => secretViews.delete(f); },
    async myInput(rk) {
      if (isHost) return clone(at(`inputs/${rk}/${me()}`));
      try { const [r, v] = JSON.parse(store.get("answer")); return r === rk ? v : null; } catch { return null; }
    },
    link: (id) => location.origin + location.pathname.replace(/index\.html$/, "") + "#" + room + (typeof id === "string" ? "-" + id : ""),
  };
};

// Sounds. Everything short is made on the spot; only the film has a recorded track.
// Phones allow sound only after a touch, so the first tap anywhere switches it on.
window.FlouriSound = function (storage) {
  let ctx, out, on = storage.get("sound") !== "off", track;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  function unlock() {
    if (!Ctx) return;
    try {
      if (!ctx) {
        if (navigator.audioSession) navigator.audioSession.type = "playback"; // iPhone: play even with the silent switch on
        ctx = new Ctx();
        const soft = ctx.createDynamicsCompressor();
        out = ctx.createGain(); out.gain.value = on ? 0.9 : 0;
        out.connect(soft); soft.connect(ctx.destination);
      }
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    } catch {}
  }
  for (const e of ["pointerdown", "touchend", "click", "keydown"]) addEventListener(e, unlock, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => { if (ctx && !document.hidden) ctx.resume().catch(() => {}); });
  const live = () => on && ctx?.state === "running" && !document.hidden;
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  function note(m, at = 0, len = 0.3, vol = 0.2, type = "triangle", to) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(hz(m), t);
    if (to != null) o.frequency.exponentialRampToValueAtTime(hz(to), t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.03);
  }
  function hiss(at, len, vol, from, to) {
    const t = ctx.currentTime + at, b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = b; f.type = "bandpass"; f.Q.value = 0.8;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + len * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f); f.connect(g); g.connect(out); s.start(t);
  }
  const chord = (ms, at, len, vol) => ms.forEach((m) => { note(m, at, len, vol, "sawtooth"); note(m + 12, at, len, vol * 0.5, "triangle"); });
  const sounds = {
    tap() { note(79, 0, 0.09, 0.16); note(86, 0.05, 0.12, 0.12); },
    join() { note(72, 0, 0.12, 0.2, "sine", 79); note(84, 0.1, 0.2, 0.16, "sine"); },
    question() { hiss(0, 0.45, 0.18, 400, 3500); note(67, 0.3, 0.16, 0.16); note(74, 0.42, 0.3, 0.18); },
    right() { [72, 76, 79, 84].forEach((m, i) => note(m, i * 0.085, 0.35, 0.2)); note(96, 0.36, 0.5, 0.07, "sine"); },
    wrong() { note(58, 0, 0.24, 0.16, "square", 55); note(53, 0.22, 0.45, 0.16, "square", 48); },
    up() { [79, 83, 86, 91].forEach((m, i) => note(m, i * 0.06, 0.2, 0.13, "sine")); },
    tick() { note(84, 0, 0.07, 0.2, "square"); },
    beat() { note(60, 0, 0.22, 0.32, "triangle", 48); note(84, 0, 0.09, 0.16, "square"); },
    go() { note(84, 0, 0.45, 0.24, "square"); note(91, 0, 0.45, 0.12, "square"); },
    coin() { note(83, 0, 0.1, 0.2, "square"); note(88, 0.09, 0.7, 0.2, "square"); [88, 92, 95, 100].forEach((m, i) => note(m, 0.3 + i * 0.09, 0.4, 0.12, "sine")); },
    win() { chord([60, 64, 67], 0, 0.2, 0.09); chord([60, 64, 67], 0.2, 0.2, 0.09); chord([65, 69, 72], 0.4, 0.32, 0.09); chord([67, 72, 76], 0.74, 1.5, 0.1); [84, 88, 91, 96].forEach((m, i) => note(m, 0.9 + i * 0.09, 0.7, 0.09, "sine")); },
    newyear() { for (let i = 0; i < 6; i++) { note(67, i * 0.75, 1.6, 0.2, "sine"); note(79.3, i * 0.75, 1.1, 0.09, "sine"); note(55, i * 0.75, 1.8, 0.16); } sounds.win(); [0.6, 1.5, 2.3, 3.2].forEach((a) => { hiss(a, 0.7, 0.3, 2500, 200); hiss(a + 0.25, 0.8, 0.12, 5000, 7000); }); },
  };
  return {
    play(name) { if (live()) try { sounds[name](); } catch (e) { console.warn("sound", e); } },
    get on() { return on; },
    set(v) { on = v; storage.set("sound", v ? "on" : "off"); if (out) out.gain.setTargetAtTime(v ? 0.9 : 0, ctx.currentTime, 0.02); if (v) setTimeout(() => this.play("tap"), 60); },
    load: () => (track ||= fetch("film.mp3").then((r) => { if (!r.ok) throw r.status; return r.arrayBuffer(); }).catch((e) => { track = null; throw e; })),
    // Follows the film's clock; if sound becomes available late, it joins in at the right moment.
    film(clock) {
      let src, stopped = false, buffer, busy = false;
      const step = () => {
        if (stopped || src || ctx?.state !== "running") return;
        if (!buffer) {
          if (!busy) { busy = true; this.load().then((b) => new Promise((ok, no) => ctx.decodeAudioData(b.slice(0), ok, no))).then((b) => { buffer = b; step(); }).catch(() => { busy = false; }); }
          return;
        }
        const now = clock();
        if (now > buffer.duration) return;
        src = ctx.createBufferSource(); src.buffer = buffer; src.connect(out);
        src.start(ctx.currentTime + Math.max(0, -now), Math.max(0, now));
      };
      const timer = setInterval(step, 200);
      step();
      return () => { stopped = true; clearInterval(timer); try { src?.stop(); } catch {} };
    },
    _state: () => ctx?.state,
  };
};

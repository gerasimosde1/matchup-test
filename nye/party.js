// The sky behind the game: stars, the Acropolis at night and fireworks that answer to what happens.
(() => {
  const box = document.createElement("div"); box.id = "sky"; box.setAttribute("aria-hidden", "true");
  const back = document.createElement("canvas"), front = document.createElement("canvas");
  box.append(back, front); document.body.prepend(box);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const c = front.getContext("2d"), colors = ["#ffb81c", "#ff5a6e", "#fff3c9", "#4fd6c4", "#7fb2ff", "#ff9ad0"];
  let w, h, d, sparks = [], rockets = [], queue = 0, next = 0, party = 0, last = 0, raf = 0;
  const R = (a, b) => a + Math.random() * (b - a);
  function paint() {
    d = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = box.clientHeight || innerHeight;
    back.width = w * d; back.height = h * d; front.width = w; front.height = h;
    const g = back.getContext("2d"); g.scale(d, d);
    let seed = 27; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 110; i++) { g.globalAlpha = 0.25 + r() * 0.7; g.fillStyle = r() > 0.85 ? "#ffd98a" : "#fff"; g.beginPath(); g.arc(r() * w, r() * h * 0.7, 0.5 + r() * 1.1, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    // rock and Parthenon
    const u = Math.min(w, 560) / 390, x = w / 2, y = h - 92 * u, glow = g.createRadialGradient(x, y, 0, x, y, 150 * u);
    glow.addColorStop(0, "#ffb84d80"); glow.addColorStop(1, "#ffb84d00"); g.fillStyle = glow; g.fillRect(0, y - 160 * u, w, 320 * u);
    g.fillStyle = "#1c1038"; g.beginPath(); g.moveTo(x - 175 * u, h); g.lineTo(x - 128 * u, y + 34 * u); g.lineTo(x - 98 * u, y + 8 * u); g.lineTo(x - 62 * u, y); g.lineTo(x + 70 * u, y); g.lineTo(x + 104 * u, y + 13 * u); g.lineTo(x + 132 * u, y + 40 * u); g.lineTo(x + 180 * u, h); g.fill();
    g.fillStyle = "#ffcf7d"; g.fillRect(x - 46 * u, y - 4 * u, 92 * u, 4 * u); g.fillRect(x - 43 * u, y - 29 * u, 86 * u, 5 * u);
    for (let i = 0; i < 8; i++) g.fillRect(x + (-41 + i * 11.1) * u, y - 24 * u, 4.6 * u, 20 * u);
    g.beginPath(); g.moveTo(x - 45 * u, y - 30 * u); g.lineTo(x, y - 42 * u); g.lineTo(x + 45 * u, y - 30 * u); g.fill();
    // rooftops
    for (const [base, tone] of [[50, "#170d31"], [28, "#0e0823"]])
      for (let bx = -8; bx < w; ) { const bw = 24 + r() * 32, bh = (base + r() * 22) * u; g.fillStyle = tone; g.fillRect(bx, h - bh, bw + 1, bh); g.fillStyle = "#ffcf7d"; for (let wy = h - bh + 7; wy < h; wy += 10) for (let wx = bx + 5; wx < bx + bw - 6; wx += 9) if (r() > 0.68) { g.globalAlpha = 0.35 + r() * 0.5; g.fillRect(wx, wy, 4, 5); } g.globalAlpha = 1; bx += bw; }
  }
  function burst(x, y, size) {
    const n = Math.min(46, 420 - sparks.length), a = colors[(Math.random() * 6) | 0], b = colors[(Math.random() * 6) | 0];
    for (let i = 0; i < n; i++) { const t = (i / n) * 6.283, s = size * (i % 2 ? R(0.85, 1.05) : R(0.35, 0.65)); sparks.push({ x, y, vx: Math.cos(t) * s, vy: Math.sin(t) * s, l: 1, f: R(0.016, 0.026), c: i % 2 ? a : b }); }
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 30) return; // about 30 pictures a second is plenty, and kind to the battery
    last = now;
    const game = document.body.dataset.game, covered = document.querySelector(".film, .intro.flying, .intro.loading");
    if (!covered && now > next && (queue > 0 || now < party || !game)) {
      if (queue > 0) queue--;
      next = now + (queue > 0 || now < party ? R(120, 420) : R(2200, 4200));
      rockets.push({ x: R(0.12, 0.88) * w, y: h, to: R(0.1, 0.46) * h, c: colors[(Math.random() * 6) | 0] });
    }
    if (!sparks.length && !rockets.length) { c.clearRect(0, 0, w, h); return; }
    c.globalCompositeOperation = "destination-out"; c.fillStyle = "#0000003d"; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = "lighter";
    rockets = rockets.filter((p) => { const o = p.y; p.y -= Math.max(5, (p.y - p.to) * 0.09); c.strokeStyle = p.c; c.lineWidth = 2; c.beginPath(); c.moveTo(p.x, o); c.lineTo(p.x, p.y); c.stroke(); if (p.y > p.to) return true; burst(p.x, p.y, R(3.4, 5.6)); return false; });
    sparks = sparks.filter((p) => { const x = p.x, y = p.y; p.vx *= 0.955; p.vy = p.vy * 0.955 + 0.07; p.x += p.vx; p.y += p.vy; p.l -= p.f; if (p.l <= 0) return false; c.globalAlpha = p.l; c.strokeStyle = p.c; c.lineWidth = 2.2; c.beginPath(); c.moveTo(x, y); c.lineTo(p.x, p.y); c.stroke(); return true; });
    c.globalAlpha = 1;
  }
  const run = () => { cancelAnimationFrame(raf); if (!calm && !document.hidden) raf = requestAnimationFrame(frame); };
  paint(); run();
  let width = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== width || Math.abs(box.clientHeight - h) > 120) { width = innerWidth; paint(); } });
  document.addEventListener("visibilitychange", run);
  // Every sound also has a feel (Android vibrates) and a place in the sky.
  const buzz = { tap: 12, right: [30, 40, 60], wrong: 140, beat: 25, go: 90, coin: [40, 40, 40, 40, 160], win: [50, 50, 120], newyear: [200, 100, 200, 100, 400] };
  const boom = { right: 4, win: 14, coin: 18 };
  const make = window.FlouriSound;
  window.FlouriSound = (storage) => {
    const s = make(storage), play = s.play.bind(s);
    s.play = (name) => { play(name); try { buzz[name] && navigator.vibrate?.(buzz[name]); } catch {} if (boom[name]) queue = Math.max(queue, boom[name]); if (name === "newyear") party = performance.now() + 45000; };
    return s;
  };
})();

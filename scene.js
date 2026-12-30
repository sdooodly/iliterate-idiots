// The road at night: lamp, light, moths, dust, trees and wind, all on one fixed canvas.
// Everything here is decoration. The page works without it.
const scene = (() => {
  const canvas = document.getElementById("night");
  const ctx = canvas.getContext("2d");
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const TAU = Math.PI * 2;
  let W = 0, H = 0, ground = 0, lamp = { x: 0, y: 0 };
  let still = calm.matches;
  let share = 0, glow = 0, dawn = 0, dawnTarget = 0;
  let dimmed = -9999;
  let sharp = 2, slow = 0, seen = 0;
  let trees = [], stars = [], start = performance.now(), last = 0;

  // Same "random" numbers every time, so the road looks the same on each visit.
  let seed = 7;
  const rand = (a = 0, b = 1) => {
    seed = (seed * 16807) % 2147483647;
    return a + (b - a) * (seed / 2147483647);
  };
  const moths = Array.from({ length: 8 }, () => ({
    a: rand(16, 62), b: rand(12, 44), drop: rand(8, 60), s: rand(0.7, 1.5), p: rand(0, TAU), q: rand(0, TAU), size: rand(1.7, 3),
  }));
  const dust = Array.from({ length: 16 }, () => ({ x: rand(-1, 1), y: rand(), v: rand(0.012, 0.03), p: rand(0, TAU), r: rand(0.5, 1.4) }));
  const leaves = Array.from({ length: 3 }, (_, i) => ({ delay: i * 0.9, h: rand(20, 90), p: rand(0, TAU), size: rand(3, 5) }));

  function layout() {
    const box = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, sharp);
    W = box.width;
    H = box.height;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ground = H - 26;
    // The lamp hangs over the current book, just below the greeting on phones.
    const welcome = document.querySelector(".welcome"), current = document.querySelector(".current");
    const wide = innerWidth >= 768;
    const c = current.getBoundingClientRect();
    lamp.x = c.left + c.width / 2;
    lamp.y = wide ? H * 0.17 : Math.min(welcome.offsetTop + welcome.offsetHeight + 24, H * 0.56);
    seed = 11;
    trees = [];
    for (const [far, count] of [[1, Math.ceil(W / 58)], [0, Math.ceil(W / 92)]]) {
      for (let i = 0; i < count; i++) {
        trees.push({ far, x: (W * (i + rand(0.1, 0.9))) / count, s: far ? rand(0.5, 0.85) : rand(0.75, 1.3), tall: rand() < 0.55, p: rand(0, TAU) });
      }
    }
    stars = Array.from({ length: Math.round(W / 12) }, () => ({ x: rand(0, W), y: rand(0, H * 0.55), r: rand(0.4, 1.1), a: rand(0.15, 0.6) }));
    paintLight();
    if (still) draw(performance.now());
  }

  // A cone, a halo at the bulb and a pool on the road, worked out pixel by pixel.
  // The speck of noise stops the soft fades from showing as bands.
  const FULL = 1.12;
  const light = document.createElement("canvas");
  function paintLight() {
    const w = (light.width = Math.max(1, Math.ceil(W / 2))), h = (light.height = Math.max(1, Math.ceil(H / 2)));
    const pen = light.getContext("2d"), image = pen.createImageData(w, h), px = image.data;
    const bulb = lamp.y + 13, reach = Math.min(W * 0.56, 285), drop = ground - bulb;
    const ease = (v) => { const u = Math.min(1, Math.max(0, v)); return u * u * (3 - 2 * u); };
    for (let j = 0, i = 0; j < h; j++) {
      const dy = j * 2 - bulb, v = dy / drop;
      const half = 20 + (reach - 20) * v;
      const strength = v < 0.4 ? 0.72 - 0.34 * ease(v / 0.4) : 0.38 - 0.1 * (v - 0.4);
      for (let k = 0; k < w; k++, i += 4) {
        const dx = k * 2 - lamp.x;
        const cone = v >= 0 && v <= 1 ? strength * ease((1 - Math.abs(dx) / half) / 0.75) * ease(dy / 5) : 0;
        const r = Math.hypot(dx, dy);
        const halo = 0.7 * Math.exp(-r / 17) + 0.2 * ease(1 - r / 170);
        const pool = 0.5 * ease(1 - Math.hypot(dx / reach, (dy - drop - 9) / 24));
        const a = 1 - (1 - cone) * (1 - halo) * (1 - pool);
        if (a < 0.002) continue;
        px[i] = 255;
        px[i + 1] = 200 + 28 * halo;
        px[i + 2] = 112 + 60 * halo;
        px[i + 3] = a * 255 + Math.random() - 0.5;
      }
    }
    pen.putImageData(image, 0, 0);
  }

  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  function wind(t) {
    // A light breeze, with a slow gust now and then.
    const gust = Math.max(0, Math.sin(t * 0.42)) ** 6;
    return { gust, at: (p) => Math.sin(t * 0.9 + p) * 0.014 + Math.sin(t * 2.3 + p * 2) * 0.006 + gust * (0.05 + Math.sin(t * 5 + p) * 0.012) };
  }

  function drawTree(tree, bend) {
    const { s, x } = tree;
    const near = Math.max(0, 1 - Math.abs(x - lamp.x) / (H * 0.42)) * (1 - dawn) * glow;
    const base = mix(tree.far ? [19, 44, 54] : [27, 58, 64], tree.far ? [74, 52, 74] : [48, 36, 56], dawn);
    ctx.fillStyle = rgb(mix(base, [122, 112, 66], near * (tree.far ? 0.3 : 0.45)));
    ctx.save();
    ctx.translate(x, ground + 2);
    ctx.transform(1, 0, -bend * (tree.tall ? 1 : 1.6), 1, 0, 0);
    ctx.beginPath();
    const blob = (bx, by, r) => { ctx.moveTo((bx + r) * s, by * s); ctx.arc(bx * s, by * s, r * s, 0, TAU); };
    if (tree.tall) {
      ctx.rect(-2.2 * s, -50 * s, 4.4 * s, 50 * s);
      blob(-13, -50, 15); blob(13, -53, 14); blob(0, -68, 18);
    } else {
      blob(-17, -6, 13); blob(0, -9, 18); blob(18, -6, 14);
    }
    ctx.fill();
    ctx.restore();
  }

  function draw(now) {
    const t = still ? 12 : (now - start) / 1000;
    ctx.clearRect(0, 0, W, H);
    dawn += (dawnTarget - dawn) * (still ? 1 : 0.015);
    glow += (0.62 + share * 0.5 - glow) * (still ? 1 : 0.04);

    // The bulb catches on arrival, then only wavers.
    let power = glow * (1 - dawn * 0.85);
    if (!still) {
      if (t < 1.5) power *= t < 0.35 ? 0 : t < 0.6 ? 0.55 : t < 0.95 ? 0.12 : Math.min(1, 0.4 + (t - 0.95) * 1.1);
      power *= 0.965 + Math.sin(t * 1.7) * 0.02 + Math.sin(t * 7.3) * Math.sin(t * 0.6) * 0.025;
    }

    // A short dip when the reader asks for the next book.
    const since = (now - dimmed) / 1000;
    if (!still && since >= 0 && since < 1.1) power *= 0.12 + 0.88 * Math.min(1, Math.abs(since - 0.4) / 0.4) ** 1.5;

    for (const s of stars) {
      ctx.fillStyle = `rgba(255,244,214,${s.a * (1 - dawn)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }

    const air = wind(t);
    for (const tree of trees) drawTree(tree, still ? 0 : air.at(tree.p));
    ctx.fillStyle = rgb(mix([4, 9, 13], [38, 27, 38], dawn));
    ctx.fillRect(0, ground, W, H - ground);

    const { x, y } = lamp, bulb = y + 13;
    const reach = Math.min(W * 0.52, 260), pole = x + Math.min(W * 0.39, 210);

    // The light is painted once in layout() and only dimmed or brightened here.
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, power / FULL);
    ctx.drawImage(light, 0, 0, W, H);
    ctx.globalAlpha = 1;

    for (const d of dust) {
      const fall = still ? d.y : (d.y + t * d.v) % 1;
      const half = 17 + (reach * 0.8 - 17) * fall;
      ctx.fillStyle = `rgba(255,232,180,${0.5 * power * Math.sin(fall * Math.PI)})`;
      ctx.beginPath();
      ctx.arc(x + d.x * half + Math.sin(t * 0.5 + d.p) * 8 + air.gust * 18, bulb + (ground - bulb) * fall, d.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";

    // Post and shade.
    ctx.strokeStyle = rgb(mix([92, 116, 122], [52, 40, 56], dawn));
    ctx.lineWidth = 5;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pole, ground);
    ctx.lineTo(pole, y + 12);
    ctx.quadraticCurveTo(pole, y - 12, pole - 26, y - 12);
    ctx.lineTo(x, y - 12);
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fillRect(pole - 7, ground - 12, 14, 12);
    ctx.fillStyle = `rgba(255,243,209,${Math.min(1, 0.25 + power)})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 10, 18, 6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.moveTo(x - 26, y + 10);
    ctx.quadraticCurveTo(x - 24, y - 14, x, y - 15);
    ctx.quadraticCurveTo(x + 24, y - 14, x + 26, y + 10);
    ctx.closePath();
    ctx.fill();

    // Moths go to bed at dawn.
    if (dawn < 0.95) {
      for (const m of moths) {
        const u = t * m.s;
        const mx = x + Math.cos(u * 1.3 + m.p) * m.a + Math.sin(u * 3.7 + m.q) * 7 + air.gust * 10;
        const my = bulb + m.drop + Math.sin(u * 1.9 + m.q) * m.b * 0.6 + Math.cos(u * 4.3 + m.p) * 5;
        const flap = still ? 0.8 : 0.25 + Math.abs(Math.sin(t * 17 + m.p)) * 0.75;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(Math.sin(u * 2 + m.p) * 0.7);
        ctx.fillStyle = `rgba(255,246,220,${0.95 * (1 - dawn) * Math.min(1, power * 1.6)})`;
        ctx.beginPath();
        ctx.ellipse(-m.size * 0.8 * flap, 0, m.size * flap, m.size * 0.75, 0.5, 0, TAU);
        ctx.ellipse(m.size * 0.8 * flap, 0, m.size * flap, m.size * 0.75, -0.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(70,48,24,${1 - dawn})`;
        ctx.fillRect(-0.5, -m.size * 0.7, 1, m.size * 1.4);
        ctx.restore();
      }
    }

    // Leaves cross the road on the gust.
    if (!still) {
      const cycle = 14.96; // the gust's own period
      for (const l of leaves) {
        const k = ((t - l.delay) % cycle) / 6.5;
        if (k <= 0 || k >= 1) continue;
        ctx.save();
        ctx.translate(-20 + (W + 40) * k, ground - l.h * (1 - k * 0.5) + Math.sin(k * 14 + l.p) * 12);
        ctx.rotate(k * 9 + l.p);
        ctx.fillStyle = "rgba(196,142,70,.85)";
        ctx.beginPath();
        ctx.ellipse(0, 0, l.size, l.size * 0.42, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Half speed once the pages cover most of the road, to be kind to phone batteries.
  function frame(now) {
    if (still || document.hidden) return;
    if (now - last > (scrollY < H * 0.7 && sharp > 1 ? 0 : 32)) {
      // On a phone that can't keep up, draw fewer pixels at half the rate.
      if (sharp > 1 && last && now - last < 500) {
        seen++;
        if (scrollY < H * 0.7 && now - last > 30) slow++;
        if (seen >= 90) {
          if (slow > 45) { sharp = 1; layout(); }
          seen = slow = 0;
        }
      }
      last = now;
      draw(now);
    }
    requestAnimationFrame(frame);
  }

  // The quill follows the reader down the margin, leaving an ink line.
  const main = document.querySelector("main"), hero = document.querySelector(".hero");
  const thread = document.querySelector(".thread"), line = thread.firstElementChild, guide = document.querySelector(".guide");
  let tip = 0, moving = false, length = 0;
  const wave = (y) => 11 + Math.sin(y / 46) * 3.5 + Math.sin(y / 171) * 2.5;

  function ink() {
    length = main.offsetHeight;
    thread.setAttribute("height", length);
    let d = `M${wave(0)} 0`;
    for (let y = 12; y <= length; y += 12) d += `L${wave(y).toFixed(1)} ${y}`;
    line.setAttribute("d", d);
    follow();
  }
  function follow() {
    root.style.setProperty("--fade", Math.max(0, 1 - scrollY / (innerHeight * 0.45)).toFixed(3));
    if (still) {
      thread.style.clipPath = "none";
      return;
    }
    if (!moving) {
      moving = true;
      requestAnimationFrame(glide);
    }
  }
  function glide() {
    const goal = Math.min(length, Math.max(0, scrollY + innerHeight * 0.58 - main.offsetTop));
    tip += (goal - tip) * 0.14;
    const done = Math.abs(goal - tip) < 0.5;
    if (done) tip = goal;
    thread.style.clipPath = `inset(0 0 ${length - tip}px 0)`;
    guide.style.transform = `translate(${wave(tip)}px, ${tip}px) rotate(${(8 + Math.sin(tip / 28) * 5).toFixed(1)}deg)`;
    if (done || still) moving = false;
    else requestAnimationFrame(glide);
  }

  // Writes the greeting once, then leaves the quill resting beside it.
  let written = "";
  function write(text) {
    const node = document.getElementById("hello"), quill = document.getElementById("hello-quill");
    if (text === written) return;
    written = text;
    node.textContent = text;
    layout();
    if (still || !node.animate) return;
    const w = node.offsetWidth, time = 500 + text.length * 95;
    node.animate([{ clipPath: "inset(-20% 100% -20% 0)" }, { clipPath: "inset(-20% -4% -20% 0)" }], { duration: time, easing: "linear" });
    const steps = 16;
    quill.animate(Array.from({ length: steps + 1 }, (_, i) => ({
      transform: `translate(${-w * (1 - i / steps)}px, ${i === steps ? 0 : i % 2 ? -7 : 2}px) rotate(${i === steps ? 24 : i % 2 ? 30 : 20}deg)`,
    })), { duration: time, easing: "linear" });
  }

  const button = document.getElementById("motion");
  function setStill(value) {
    still = value;
    root.classList.toggle("still", still);
    button.textContent = still ? "Play motion" : "Pause motion";
    if (still) draw(performance.now());
    else requestAnimationFrame(frame);
    follow();
  }
  button.addEventListener("click", () => setStill(!still));
  calm.addEventListener("change", () => setStill(calm.matches));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !still) requestAnimationFrame(frame); });
  addEventListener("scroll", follow, { passive: true });
  let width = 0;
  const resize = () => { layout(); ink(); };
  addEventListener("resize", () => { if (innerWidth !== width || innerWidth >= 768) { width = innerWidth; resize(); } });
  new ResizeObserver(ink).observe(main);
  document.fonts.ready.then(resize);
  width = innerWidth;
  resize();
  setStill(still);

  return {
    write,
    dim() { dimmed = performance.now(); },
    // share: how much of the year the whole club has read, 0 to 1. finished: this member has read all twelve.
    mood(clubShare, finished) {
      share = clubShare;
      dawnTarget = finished ? 1 : 0;
      root.classList.toggle("dawned", finished);
      if (still) draw(performance.now());
    },
  };
})();

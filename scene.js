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
  let red = 0, redTarget = 0; // how many people missed the last book, 0 to 1
  let night = 0, nightTarget = 0; // how far the moon has crossed the sky, east (left) to west (right)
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
    const wide = innerWidth >= 768 || matchMedia("(min-width: 40rem) and (max-height: 32rem)").matches;
    const c = current.getBoundingClientRect();
    lamp.x = c.left + c.width / 2;
    lamp.y = wide ? H * 0.17 : Math.min(welcome.offsetTop + welcome.offsetHeight + 36, H * 0.56);
    // On phones the moon crosses between the lamp and the book. On wide screens it has the whole sky.
    if (wide) {
      const title = document.createRange(), block = welcome.getBoundingClientRect();
      const right = Math.max(...[...welcome.children].map((e) => { const q = document.createRange(); q.selectNodeContents(e); return q.getBoundingClientRect().right; }));
      title.selectNodeContents(document.querySelector("h1"));
      const short = H < 520;
      sky = { x0: short ? right + 24 : W * 0.04, x1: W * 0.97, top: Math.max(H * 0.09, document.querySelector("nav").offsetHeight + (short ? 13 : 23) + 6), low: H * 0.58, r: short ? 13 : 23, text: { left: block.left, right, top: title.getBoundingClientRect().top + scrollY } };
    } else {
      sky = { x0: 14, x1: W - 14, top: lamp.y + 62, low: Math.max(lamp.y + 120, document.getElementById("current").getBoundingClientRect().top + scrollY - 6), r: 15, text: null };
    }
    words = document.getElementById("current").getBoundingClientRect().top + scrollY;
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
  const light = document.createElement("canvas"), ember = document.createElement("canvas"), extra = document.createElement("canvas");
  function paintLight() {
    tintLight(light, 200, 112);
    tintLight(ember, 84, 44);
    tintLight(extra, 206, 120, true);
  }
  // The extra light of a well-read club fades out above the book's name, so the words stay easy to read.
  function tintLight(light, green, blue, high = false) {
    const w = (light.width = Math.max(1, Math.ceil(W / 2))), h = (light.height = Math.max(1, Math.ceil(H / 2)));
    const pen = light.getContext("2d"), image = pen.createImageData(w, h), px = image.data;
    const bulb = lamp.y + 13, reach = Math.min(W * 0.56, 285), drop = ground - bulb;
    const ease = (v) => { const u = Math.min(1, Math.max(0, v)); return u * u * (3 - 2 * u); };
    for (let j = 0, i = 0; j < h; j++) {
      const dy = j * 2 - bulb, v = dy / drop;
      const half = 20 + (reach - 20) * v;
      let strength = v < 0.4 ? 0.72 - 0.34 * ease(v / 0.4) : 0.38 - 0.1 * (v - 0.4);
      if (high) strength *= 1.25 * ease((words - 14 - j * 2) / (drop * 0.5));
      for (let k = 0; k < w; k++, i += 4) {
        const dx = k * 2 - lamp.x;
        const cone = v >= 0 && v <= 1 ? strength * ease((1 - Math.abs(dx) / half) / 0.75) * ease(dy / 5) : 0;
        const r = Math.hypot(dx, dy);
        const halo = 0.7 * Math.exp(-r / 17) + 0.2 * ease(1 - r / 170);
        const pool = 0.5 * ease(1 - Math.hypot(dx / reach, (dy - drop - 9) / 24));
        const a = 1 - (1 - cone) * (1 - halo) * (1 - pool);
        if (a < 0.002) continue;
        px[i] = 255;
        px[i + 1] = green + 28 * halo;
        px[i + 2] = blue + 60 * halo;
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

  // The real moon: Meeus, Astronomical Algorithms, ch. 48. Returns the angle between sun and moon,
  // 0 at new moon, 180 at full, and whether it is growing.
  function moonPhase(date) {
    const T = (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525, rad = Math.PI / 180;
    const D = 297.8501921 + 445267.1114034 * T, M = 357.5291092 + 35999.0502909 * T, N = 134.9633964 + 477198.8675055 * T;
    const s = (a) => Math.sin(a * rad);
    const angle = D + 6.289 * s(N) - 2.1 * s(M) + 1.274 * s(2 * D - N) + 0.658 * s(2 * D) + 0.214 * s(2 * N) + 0.11 * s(D);
    const e = ((angle % 360) + 360) % 360;
    return { angle: e, lit: (1 - Math.cos(e * rad)) / 2, growing: e < 180 };
  }

  // Seen from India, looking south: the moon rises on the left and sets on the right,
  // and a growing moon is lit on its right side.
  const seas = [[-0.3, -0.25, 0.3], [0.2, -0.35, 0.2], [0.34, 0.02, 0.17], [-0.42, 0.22, 0.2], [0.02, 0.45, 0.13]];
  let words = 0; // where the book's name begins
  let sky = { x0: 0, x1: 0, top: 0, low: 0, r: 15, text: null };
  function drawMoon() {
    const { x0, x1, top, low, r, text } = sky;
    const a = Math.PI * (0.11 + 0.78 * night), mid = (x0 + x1) / 2;
    const x = mid - ((x1 - x0) / 2) * Math.cos(a);
    let y = low - (low - top) * Math.sin(a) ** 0.42;
    // Keep clear of the title.
    if (text && x + r > text.left - 14 && x - r < text.right && y + r > text.top - 8) y = Math.max(top, text.top - r - 8);
    const { angle, growing } = moonPhase(new Date());
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = 1 - dawn * 0.45;
    const glowing = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 3);
    glowing.addColorStop(0, "rgba(214,226,232,.16)");
    glowing.addColorStop(1, "rgba(214,226,232,0)");
    ctx.fillStyle = glowing;
    ctx.fillRect(-r * 3, -r * 3, r * 6, r * 6);
    ctx.rotate(-(Math.PI / 2 - a) * 0.8); // it tips over as it crosses, as it does in the tropics
    ctx.fillStyle = rgb(mix([28, 50, 62], [82, 66, 98], dawn));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    // The lit part: half the disc, plus or minus the curve of the shadow's edge.
    const edge = Math.cos((angle * Math.PI) / 180) * r;
    if (!growing) ctx.scale(-1, 1);
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
    ctx.ellipse(0, 0, Math.abs(edge), r, 0, Math.PI / 2, -Math.PI / 2, edge > 0);
    ctx.fillStyle = "#efe7cf";
    ctx.fill();
    ctx.clip();
    if (!growing) ctx.scale(-1, 1);
    ctx.fillStyle = "rgba(150,146,130,.38)";
    for (const [sx, sy, sr] of seas) {
      ctx.beginPath();
      ctx.arc(sx * r, sy * r, sr * r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTree(tree, bend) {
    const { s, x } = tree;
    const near = Math.max(0, 1 - Math.abs(x - lamp.x) / (H * 0.42)) * (1 - dawn) * Math.min(glow, 0.65);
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
    glow += ((0.58 + share * 0.54) * (1 - redTarget * 0.25) - glow) * (still ? 1 : 0.04);
    red += (redTarget * 0.9 - red) * (still ? 1 : 0.03);
    night += (nightTarget - night) * (still ? 1 : 0.02);

    // The bulb catches on arrival, then only wavers.
    let power = glow * (1 - Math.max(0, dawn - 0.3) * 1.2);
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

    drawMoon();

    const air = wind(t);
    for (const tree of trees) drawTree(tree, still ? 0 : air.at(tree.p));
    ctx.fillStyle = rgb(mix([4, 9, 13], [38, 27, 38], dawn));
    ctx.fillRect(0, ground, W, H - ground);

    const { x, y } = lamp, bulb = y + 13;
    const reach = Math.min(W * 0.52, 260), pole = Math.min(x + Math.min(W * 0.39, 210), W - 14);

    // The light is painted once in layout() and only dimmed or brightened here.
    ctx.globalCompositeOperation = "lighter";
    const BASE = 0.6, strength = Math.min(power, BASE) / FULL;
    ctx.globalAlpha = strength * (1 - red);
    ctx.drawImage(light, 0, 0, W, H);
    if (red > 0.01) {
      ctx.globalAlpha = strength * red;
      ctx.drawImage(ember, 0, 0, W, H);
    }
    if (power > BASE) {
      ctx.globalAlpha = Math.min(1, (power - BASE) * 1.7);
      ctx.drawImage(extra, 0, 0, W, H);
    }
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
    ctx.fillStyle = rgb(mix([255, 243, 209], [255, 150, 110], red), Math.min(1, 0.25 + power));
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
        ctx.fillStyle = `rgba(255,246,220,${0.95 * Math.min(1, (1 - dawn) * 1.7) * Math.min(1, power * 1.6)})`;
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
  let loop = 0; // the one pending frame, so pausing or switching tabs can never start a second loop
  function run() {
    cancelAnimationFrame(loop);
    loop = still || document.hidden ? 0 : requestAnimationFrame(frame);
  }
  function frame(now) {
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
    run();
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
  // Marks the section being read in the menu.
  const links = [...document.querySelectorAll("nav a")], places = links.map((a) => document.querySelector(a.hash));
  function mark() {
    const line = innerHeight * 0.4;
    const at = places.findIndex((p) => { const r = p.getBoundingClientRect(); return r.top <= line && r.bottom > line; });
    links.forEach((a, i) => (i === at ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
  }
  function follow() {
    mark();
    root.style.setProperty("--fade", Math.max(0, 1 - scrollY / (innerHeight * 0.35)).toFixed(3));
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

  // The greeting is written across the page the first time it comes into view.
  const hello = document.getElementById("hello");
  new IntersectionObserver(([entry], watcher) => {
    if (!entry.isIntersecting) return;
    watcher.disconnect();
    if (!still && hello.animate) hello.animate([{ clipPath: "inset(-20% 100% -20% 0)" }, { clipPath: "inset(-20% -5% -20% 0)" }], { duration: 1300, easing: "ease-in-out" });
  }, { rootMargin: "0px 0px -15% 0px" }).observe(hello);

  const button = document.getElementById("motion");
  function setStill(value) {
    still = value;
    root.classList.toggle("still", still);
    button.textContent = still ? "Play motion" : "Pause motion";
    if (still) draw(performance.now());
    run();
    follow();
  }
  button.addEventListener("click", () => setStill(!still));
  calm.addEventListener("change", () => setStill(calm.matches));
  document.addEventListener("visibilitychange", run);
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
    dim() { dimmed = performance.now(); },
    moonPhase,
    // share: how much of the year the whole club has read, 0 to 1.
    // moon: how far through its night the moon is. missed: the part of the club that missed the last book.
    // done: the year is finished, for this member or for everyone.
    mood({ share: clubShare, moon, missed, done }) {
      share = clubShare;
      redTarget = missed;
      if (moon < nightTarget) night = 0; // a new night starts in the east
      nightTarget = moon;
      dawnTarget = done ? 1 : clubShare * 0.3;
      root.style.setProperty("--dawn", dawnTarget);
      root.classList.toggle("dawned", done);
      if (still) draw(performance.now());
    },
  };
})();

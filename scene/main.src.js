import { createWorld } from './scene.src.js';

const canvas = document.querySelector('canvas'), scrim = document.querySelector('.scrim');
const root = document.documentElement;
const sections = [...document.querySelectorAll('main > section')];
const still = matchMedia('(prefers-reduced-motion: reduce)');
const CODE = 'アカサタナハマヤラワ0123456789<>{}=+*';

/* headings decode themselves when they arrive */
const titles = new Map();
for (const s of sections) {
  const h = s.querySelector('h2'); if (!h) continue;
  const text = h.textContent, live = document.createElement('span'), real = document.createElement('span');
  live.textContent = text; live.setAttribute('aria-hidden', 'true'); real.textContent = text; real.className = 'sr';
  h.replaceChildren(real, live); titles.set(s, { live, text, start: -1 });
}
const decode = (s, visible, now) => {
  const t = titles.get(s); if (!t || still.matches) return;
  if (!visible) { t.start = -1; return; }
  if (t.start < 0) t.start = now;
  const n = (now - t.start) / 55 - 3;
  if (n > t.text.length + 2) { if (t.live.textContent !== t.text) t.live.textContent = t.text; return; }
  t.live.textContent = [...t.text].map((c, i) => (i < n || c === ' ' ? c : CODE[(Math.random() * CODE.length) | 0])).join('');
};

// From sharpest to lightest; the loop steps down if the device cannot keep up.
const dpr = devicePixelRatio, TIERS = [Math.min(dpr, 1.5), Math.min(dpr, 1), 0.75, 0.55];
let world;
try { world = createWorld(canvas, { pixelRatio: TIERS[0] }); } catch { root.classList.add('no-webgl'); }

if (world) {
  const { state } = world;
  let tier = 0, target = 0, tx = 0, ty = 0, time = 14, last = 0, slow = 0, count = 0, raf = 0;

  // each section maps to one camera stop, whatever its height
  const measure = () => {
    let u = 0;
    for (let i = 0; i < sections.length - 1; i++) {
      const a = sections[i].offsetTop, b = Math.min(sections[i + 1].offsetTop, root.scrollHeight - innerHeight);
      if (scrollY >= a) u = i + Math.min(1, (scrollY - a) / Math.max(1, b - a));
    }
    target = u / (world.stops - 1);
  };
  const fit = () => {
    const wide = innerWidth > innerHeight;
    state.shiftX = wide ? 0.12 : -0.12; state.shiftY = wide ? 0 : 0.10;
    world.setPixelRatio(TIERS[tier]); world.resize(innerWidth, innerHeight); measure();
  };
  const text = (now) => {
    scrim.style.opacity = Math.min(1, state.progress * (world.stops - 1) * 1.4).toFixed(3);
    for (const s of sections) {
      const d = Math.abs(s.getBoundingClientRect().top) / innerHeight, o = Math.max(0, Math.min(1, 1.55 - d * 2.6));
      s.style.opacity = o.toFixed(3); decode(s, o > 0.05, now);
    }
  };
  const paintOnce = () => { state.progress = target; state.px = state.py = state.walk = 0; world.render(time); text(0); };
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; time += dt;
    const k = 1 - Math.exp(-dt * 3.2), step = (target - state.progress) * k;
    state.progress += step; state.walk += (Math.min(1, Math.abs(step) / dt * 14) - state.walk) * k * 2;
    state.px += (tx - state.px) * k * 0.7; state.py += (ty - state.py) * k * 0.7;
    world.render(time); text(now);
    if (++count > 20) slow += dt;
    if (count === 65) {
      // battery savers cap browsers at 30 fps (33 ms): that is not a slow device
      if (slow / 45 > 0.038 && tier < TIERS.length - 1) { tier++; fit(); }
      count = 0; slow = 0;
    }
  };
  const start = () => {
    cancelAnimationFrame(raf); raf = 0; count = 0; slow = 0;
    if (still.matches) paintOnce();
    else if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); }
  };
  addEventListener('scroll', () => { measure(); if (still.matches) paintOnce(); }, { passive: true });
  addEventListener('resize', () => { fit(); if (still.matches) paintOnce(); });
  addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  document.addEventListener('visibilitychange', start);
  still.addEventListener('change', start);
  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); root.classList.add('no-webgl'); });
  fit(); state.progress = target; start();
  requestAnimationFrame(() => root.classList.add('ready'));
}

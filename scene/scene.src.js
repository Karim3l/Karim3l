// A world of blocks that remembers it is made of code.
// Every texture is computed in the shaders or on a tiny canvas: no image files, no 3D models.
import {
  WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, Mesh, InstancedMesh, Group, Color,
  BufferGeometry, PlaneGeometry, BoxGeometry, BufferAttribute, InstancedBufferAttribute, ShaderMaterial,
  WebGLRenderTarget, CanvasTexture, Object3D, Vector2, Vector3, Matrix4,
  HalfFloatType, LinearFilter, NearestFilter, LinearMipmapLinearFilter, NoColorSpace,
  AdditiveBlending, DoubleSide, NoToneMapping, LinearSRGBColorSpace,
} from 'three';

/* ---------- blocks ---------- */
const B = { grass: 0, dirt: 1, stone: 2, path: 3, log: 4, leaf: 5, plank: 6, lamp: 7, dark: 8, wall: 9, glass: 10, roof: 11, snow: 12, data: 13, gold: 14, name: 15 };

const hash = (x, y, z = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647 - 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const noise = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), u = sm(0, 1, x - X), v = sm(0, 1, y - Y); const a = hash(X, Y), b = hash(X + 1, Y), c = hash(X, Y + 1), d = hash(X + 1, Y + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };

// The path winds and climbs to the portal.
export const END = -292;
const pathX = (z) => 7 * Math.sin((z - 8) * 0.026) * sm(30, -30, z) * sm(END + 6, END + 60, z);
const pathY = (z) => 4 + 34 * sm(-60, END + 14, z) * 1.0;

const GLYPH = {
  K: ['#..##', '#.##.', '###..', '##...', '###..', '#.##.', '#..##'],
  A: ['.###.', '##.##', '##.##', '#####', '##.##', '##.##', '##.##'],
  R: ['####.', '##.##', '##.##', '####.', '####.', '##.##', '##.##'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  M: ['#...#', '##.##', '#####', '#.#.#', '#...#', '#...#', '#...#'],
};

function buildWorld() {
  const X0 = -62, X1 = 62, Z0 = END - 40, Z1 = 62, W = X1 - X0 + 1, D = Z1 - Z0 + 1;
  const H = new Int16Array(W * D), T = new Uint8Array(W * D);
  const at = (x, z) => (x - X0) + W * (z - Z0);
  for (let z = Z0; z <= Z1; z++) for (let x = X0; x <= X1; x++) {
    const py = pathY(z), d = Math.abs(x - pathX(z));
    const big = noise(x * 0.035 + 9, z * 0.035) * 26 + noise(x * 0.09, z * 0.09 + 40) * 8 - 12;
    const side = sm(14, 58, d) * 16;
    let h = py + (big + side) * sm(2.5, 24, d);
    const ravine = sm(-128, -133, z + noise(x * 0.2, 1) * 5) * sm(-157, -151, z + noise(x * 0.2, 7) * 5);
    h -= ravine * 30;
    // keep the name in clear view
    const open = sm(-66, -52, z) * sm(46, 34, Math.abs(x)); h = h * (1 - open) + Math.min(h, py + 6 + Math.max(0, d - 18) * 0.12) * open;
    if (z < END - 3) h -= (END - 3 - z) * 0.8;
    const y = Math.round(h); H[at(x, z)] = y;
    T[at(x, z)] = d < 1.8 && ravine < 0.02 ? B.path : y > py + 19 ? B.snow : y > py + 12 || ravine > 0.1 ? B.stone : B.grass;
  }
  const ground = (x, z) => H[at(x, z)];
  const vox = new Map(), key = (x, y, z) => (x + 512) + 1024 * ((y + 128) + 512 * (z + 512));
  const put = (x, y, z, t) => vox.set(key(x, y, z), [x, y, z, t]);
  const box = (x0, y0, z0, x1, y1, z1, t, hollow) => { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) if (!hollow || x === x0 || x === x1 || y === y0 || y === y1 || z === z0 || z === z1) put(x, y, z, t); };
  const lamps = [];
  const lamp = (x, y, z, p = 1) => { put(x, y, z, B.lamp); lamps.push([x, y, z, p]); };
  const P = (z) => [Math.round(pathX(z)), Math.round(pathY(z))];

  // KARIM, two blocks to the pixel, hanging over the valley.
  { const word = 'KARIM', s = 2, z = -46; let w = -1.5; for (const c of word) w += GLYPH[c][0].length + 1.5;
    let cx = -Math.round(w * s / 2);
    for (const c of word) { const g = GLYPH[c];
      g.forEach((row, r) => [...row].forEach((v, i) => { if (v === '#') for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) for (let k = 0; k < 4; k++) { const y = 20 + (6 - r) * s + b; const top = b === s - 1 && (r === 0 || g[r - 1][i] !== '#'); put(cx + i * s + a, y, z - k, top ? B.grass : B.name); } }));
      cx += (g[0].length + 1.5) * s; } }

  // Trees, scattered away from the path.
  for (let i = 0; i < 520; i++) {
    const x = Math.floor(X0 + 5 + hash(i, 1) * (W - 10)), z = Math.floor(Z0 + 40 + hash(i, 2) * (D - 48));
    const d = Math.abs(x - pathX(z)); if (d < 13 || T[at(x, z)] !== B.grass || (z > -60 && Math.abs(x) < 38) || (z < -80 && x > pathX(z) && d < 25)) continue;
    const y = ground(x, z), h = 4 + Math.floor(hash(i, 3) * 3);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = 0; c < 4; c++) { const r = c < 2 ? 2 : 1; if (Math.abs(a) > r || Math.abs(b) > r || (Math.abs(a) === r && Math.abs(b) === r && hash(x + a, z + b, c) > 0.35)) continue; put(x + a, y + h - 1 + c, z + b, B.leaf); }
    for (let k = 1; k <= h; k++) put(x, y + k, z, B.log);
  }
  // Lanterns along the way.
  for (let z = 14; z > END + 12; z -= 13) { if (z < -126 && z > -160) continue; const [x, ] = P(z), s = (z / 13 | 0) % 2 ? 3 : -3, y = ground(x + s, z); put(x + s, y + 1, z, B.log); put(x + s, y + 2, z, B.log); lamp(x + s, y + 3, z); }

  // PRODUCT: a lighthouse, to see far.
  { const z = -104, x = Math.round(pathX(z)) + 13, y = ground(x, z);
    for (let k = -3; k < 22; k++) { const r = k < 3 ? 3 : 2; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.abs(a) + Math.abs(b) < r * 2) put(x + a, y + k, z + b, (Math.floor((k + 60) / 4) % 2) ? B.wall : B.roof); }
    box(x - 3, y + 22, z - 3, x + 3, y + 22, z + 3, B.dark); box(x - 1, y + 23, z - 1, x + 1, y + 25, z + 1, B.lamp); lamps.push([x, y + 24, z, 5]);
    box(x - 2, y + 26, z - 2, x + 2, y + 26, z + 2, B.roof); box(x - 1, y + 27, z - 1, x + 1, y + 27, z + 1, B.roof); }

  // DELIVERY: a bridge, plank after plank.
  for (let z = -124; z >= -162; z--) { const [x, y] = P(z); for (let a = -2; a <= 2; a++) put(x + a, y, z, B.plank);
    if (z % 2 === 0) { put(x - 3, y + 1, z, B.log); put(x + 3, y + 1, z, B.log); } put(x - 3, y, z, B.log); put(x + 3, y, z, B.log);
    if (z % 8 === 0) { lamp(x - 3, y + 2, z); lamp(x + 3, y + 2, z); }
    if (z % 10 === 0) for (let k = 1; k < 32; k++) { put(x - 2, y - k, z, B.log); put(x + 2, y - k, z, B.log); } }

  // UX/UI: a house you want to enter.
  { const z = -186, x = Math.round(pathX(z)) + 13, y = Math.round(pathY(z + 6));
    for (let a = -8; a <= 8; a++) for (let b = -7; b <= 7; b++) { for (let k = ground(x + a, z + b); k <= y; k++) put(x + a, k, z + b, B.grass); H[at(x + a, z + b)] = Math.min(H[at(x + a, z + b)], y); }
    box(x - 6, y + 1, z - 4, x + 6, y + 6, z + 4, B.wall, true);
    for (const a of [-6, 6]) for (const b of [-4, 4]) box(x + a, y + 1, z + b, x + a, y + 6, z + b, B.log);
    for (const a of [-4, 3]) box(x + a, y + 3, z + 4, x + a + 1, y + 4, z + 4, B.glass);
    for (const b of [-2, 1]) box(x - 6, y + 3, z + b, x - 6, y + 4, z + b + 1, B.glass);
    box(x, y + 1, z + 4, x, y + 3, z + 4, B.dark);
    for (let k = 0; k < 6; k++) box(x - 7, y + 7 + k, z - 5 + k, x + 7, y + 7 + k, z + 5 - k, B.roof);
    box(x + 4, y + 9, z - 1, x + 5, y + 14, z, B.stone);
    lamp(x - 1, y + 4, z + 5); lamps.push([x - 3, y + 3, z + 7, 1.6], [x + 3, y + 3, z + 7, 1.6], [x - 9, y + 3, z, 1.6]); }

  // FULL-STACK: layers, literally.
  { const z = -222, x = Math.round(pathX(z)) + 13, y = Math.round(pathY(z)) + 1;
    [[B.dark, 5], [B.stone, 5], [B.gold, 5], [B.grass, 5]].forEach(([t, s], i) => { const o = [0, 1, -1, 0][i]; box(x - 3 + o, y + i * 7, z - 3, x + 3 + o, y + i * 7 + s - 1, z + 3, t); });
    lamps.push([x - 6, y + 5, z + 6, 2.4], [x, y + 19, z + 7, 2]); }

  // DATA: bars that go up.
  { const z = -254, x = Math.round(pathX(z)) + 7; [3, 5, 4, 8, 11, 15].forEach((h, i) => { const X = x + i * 3, y = Math.round(pathY(z)); box(X, y - 6, z - 1, X + 1, y, z, B.dark); box(X, y + 1, z - 1, X + 1, y + h, z, B.data); }); }

  // The portal.
  { const y = Math.round(pathY(END)), z = END; for (let a = -9; a <= 9; a++) for (let b = -4; b <= 7; b++) { const g = ground(a, z + b); for (let k = Math.min(g, y); k <= y; k++) put(a, k, z + b, B.stone); H[at(a, z + b)] = Math.min(g, y); }
    for (let a = -7; a <= 7; a++) for (let k = 1; k <= 21; k++) if (Math.abs(a) > 5 || k < 2 || k > 19) { put(a, y + k, z, B.dark); put(a, y + k, z - 1, B.dark); }
    lamp(-9, y + 1, z + 5); lamp(9, y + 1, z + 5); }

  /* mesh only the visible faces, with corner occlusion and baked lantern light */
  const solid = (x, y, z) => (x >= X0 && x <= X1 && z >= Z0 && z <= Z1 && y <= H[at(x, z)]) || vox.has(key(x, y, z));
  const F = [
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  ];
  const pos = [], dat = [], idx = []; let vi = 0;
  const glow = (x, y, z, n) => { let s = 0; for (const [a, b, c, p] of lamps) { const dx = a - x, dy = b - y, dz = c - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 260 * p) continue; const l = Math.sqrt(d2) + 1e-3; s += p * Math.max(0, 0.25 + 0.75 * (dx * n[0] + dy * n[1] + dz * n[2]) / l) * 5 / (6 + d2); } return Math.min(s, 0.85); };
  const emit = (x, y, z, t) => F.forEach(({ n, u, v }, fi) => {
    const nx = x + n[0], ny = y + n[1], nz = z + n[2];
    if (solid(nx, ny, nz) || (fi === 5 && t !== B.leaf && z < -60)) return;
    const ao = [];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const s1 = solid(nx + u[0] * a, ny + u[1] * a, nz + u[2] * a), s2 = solid(nx + v[0] * b, ny + v[1] * b, nz + v[2] * b);
      const co = solid(nx + u[0] * a + v[0] * b, ny + u[1] * a + v[1] * b, nz + u[2] * a + v[2] * b);
      const o = s1 && s2 ? 0 : 3 - s1 - s2 - co; ao.push(o);
      const q = [0, 1, 2].map((i) => [x, y, z][i] + n[i] * 0.5 + u[i] * a * 0.5 + v[i] * b * 0.5);
      pos.push(...q); dat.push(fi, t, 0.42 + o * 0.193, glow(...q, n));
    }
    if (ao[0] + ao[2] > ao[1] + ao[3]) idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3); else idx.push(vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
    vi += 4;
  });
  for (let z = Z0 + 1; z < Z1; z++) for (let x = X0 + 1; x < X1; x++) {
    const h = H[at(x, z)], t = T[at(x, z)], low = Math.min(H[at(x - 1, z)], H[at(x + 1, z)], H[at(x, z - 1)], H[at(x, z + 1)]);
    for (let y = h; y >= Math.min(h, low + 1); y--) if (!vox.has(key(x, y, z))) emit(x, y, z, y === h ? t : t === B.stone || h - y > 3 ? B.stone : B.dirt);
  }
  for (const [x, y, z, t] of vox.values()) emit(x, y, z, t);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aD', new BufferAttribute(new Float32Array(dat), 4));
  g.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  return g;
}

/* ---------- glyph atlas: pixelated code ---------- */
function glyphAtlas() {
  const S = 16, N = 8, chars = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン0123456789<>{}=+*:;/';
  const c = document.createElement('canvas'); c.width = c.height = S * N;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#000'; x.fillRect(0, 0, S * N, S * N); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 13px monospace';
  for (let i = 0; i < N * N; i++) { x.save(); x.translate((i % N) * S + S / 2, Math.floor(i / N) * S + S / 2 + 1); if (i < 46) x.scale(-1, 1); x.fillText(chars[i % chars.length], 0, 0); x.restore(); }
  const d = x.getImageData(0, 0, S * N, S * N); for (let i = 0; i < d.data.length; i += 4) { const v = d.data[i] > 105 ? 255 : 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; } x.putImageData(d, 0, 0);
  const t = new CanvasTexture(c); t.colorSpace = NoColorSpace; t.magFilter = NearestFilter; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8; return t;
}

const COMMON = /* glsl */`
  uniform sampler2D tGlyph; uniform float uTime;
  float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  const vec3 CODE = vec3(0.10, 1.0, 0.36);
  // one falling stream per column; returns light, w = head of the stream
  float glyph(vec2 uv, vec2 cell, float seed) {
    float r = h3(vec3(cell, seed)), k = floor(uTime * (0.7 + 2.6 * r * r) + r * 50.0);
    float id = floor(h3(vec3(cell + seed * 7.0, k)) * 64.0);
    vec2 f = fract(uv);
    return textureGrad(tGlyph, (vec2(mod(id, 8.0), floor(id / 8.0)) + f) / 8.0, dFdx(uv) / 8.0, dFdy(uv) / 8.0).r;
  }
  vec2 stream(vec2 cell, float seed, float len) {
    float r = h1(vec2(cell.x * 1.37 + 0.5, seed + 0.13));
    float a = fract(cell.y / len + uTime * (0.10 + 0.20 * r) + r * 17.0);
    return vec2(exp(-a * 3.6), step(a, 1.0 / len));
  }
  vec3 fogColor(vec3 rd) {
    float h = max(rd.y, 0.0);
    vec3 c = mix(vec3(0.004, 0.034, 0.024), vec3(0.002, 0.006, 0.012), smoothstep(0.0, 0.40, h));
    return c + vec3(0.004, 0.085, 0.036) * exp(-h * 9.0) * pow(max(-rd.z, 0.0), 3.0);
  }
`;
const FSQ = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export function createWorld(canvas, { pixelRatio = 1 } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = NoToneMapping; renderer.outputColorSpace = LinearSRGBColorSpace; renderer.autoClear = false;
  const camera = new PerspectiveCamera(50, 1, 0.1, 500);
  const uTime = { value: 0 }, uCam = { value: camera.position }, uFront = { value: -40 }, tGlyph = { value: glyphAtlas() };
  const U = { uTime, uCam, uFront, tGlyph };

  const world = new Scene();
  const blocks = new Mesh(buildWorld(), new ShaderMaterial({
    uniforms: U, side: DoubleSide,
    vertexShader: /* glsl */`
      attribute vec4 aD; varying vec3 vP; flat varying vec2 vF; varying vec2 vL;
      void main() { vP = position; vF = aD.xy; vL = aD.zw; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: COMMON + /* glsl */`
      varying vec3 vP; flat varying vec2 vF; varying vec2 vL; uniform vec3 uCam; uniform float uFront;
      vec3 tone(vec3 a, vec3 b, vec3 c, float r) { return r < 0.33 ? a : r < 0.72 ? b : c; }
      void main() {
        float f = floor(vF.x + 0.5), t = floor(vF.y + 0.5);
        vec3 n = f < 0.5 ? vec3(1,0,0) : f < 1.5 ? vec3(-1,0,0) : f < 2.5 ? vec3(0,1,0) : f < 3.5 ? vec3(0,-1,0) : f < 4.5 ? vec3(0,0,1) : vec3(0,0,-1);
        vec3 id = floor(vP - n * 0.5 + 0.5);
        vec3 q = vP + 0.5;
        vec2 uv = f < 1.5 ? vec2(q.z, q.y) : f < 3.5 ? q.xz : q.xy;
        vec2 fu = fract(uv);
        vec3 v = vP - uCam; float dist = length(v); vec3 rd = v / dist;

        /* matter: sixteen pixels to the block */
        vec2 px = floor(fu * 16.0); vec2 pw = floor(uv * 16.0);
        float r = h1(pw * 0.137 + t + f * 3.1), r2 = h1(floor(pw * 0.5) * 0.171 + t * 1.7);
        float mixr = mix(r, r2, 0.45); vec3 c, em = vec3(0.0);
        vec3 grass = tone(vec3(0.075,0.22,0.055), vec3(0.11,0.31,0.075), vec3(0.17,0.42,0.10), mixr);
        vec3 dirt = tone(vec3(0.13,0.072,0.040), vec3(0.19,0.108,0.060), vec3(0.27,0.165,0.10), mixr);
        if (t < 0.5) c = f == 2.0 ? grass : (px.y > 12.0 - floor(h1(vec2(pw.x, id.y)) * 3.0) && f != 3.0 ? grass : dirt);
        else if (t < 1.5) c = dirt;
        else if (t < 2.5) c = tone(vec3(0.125,0.135,0.15), vec3(0.18,0.19,0.205), vec3(0.25,0.26,0.275), mixr);
        else if (t < 3.5) c = tone(vec3(0.30,0.25,0.16), vec3(0.38,0.32,0.21), vec3(0.47,0.40,0.27), mixr);
        else if (t < 4.5) c = vec3(0.17,0.11,0.06) * (0.65 + 0.6 * h1(vec2(pw.x, floor(pw.y / 5.0))));
        else if (t < 5.5) c = tone(vec3(0.022,0.085,0.030), vec3(0.045,0.15,0.045), vec3(0.08,0.24,0.07), r);
        else if (t < 6.5) c = vec3(0.40,0.26,0.13) * (mod(px.y, 4.0) < 1.0 ? 0.5 : 0.8 + 0.35 * h1(vec2(floor(pw.x / 3.0), pw.y)));
        else if (t < 7.5) { c = vec3(0.8,0.5,0.2); float e = max(abs(px.x - 7.5), abs(px.y - 7.5)); em = e > 6.6 ? vec3(0.35,0.16,0.04) : mix(vec3(3.4,1.75,0.55), vec3(2.2,0.95,0.22), step(0.5, r)); }
        else if (t < 8.5) { c = tone(vec3(0.018,0.022,0.036), vec3(0.032,0.036,0.06), vec3(0.075,0.07,0.13), r); }
        else if (t < 9.5) c = vec3(0.62,0.60,0.53) * (mod(px.y, 8.0) < 1.0 || mod(px.x + floor(px.y / 8.0) * 8.0, 16.0) < 1.0 ? 0.72 : 0.9 + 0.12 * r);
        else if (t < 10.5) { c = vec3(0.3); float fr = max(abs(px.x - 7.5), abs(px.y - 7.5)); em = fr > 6.6 ? vec3(0.10,0.05,0.02) : vec3(2.1,1.15,0.40) * (0.85 + 0.25 * r2); }
        else if (t < 11.5) c = vec3(0.40,0.075,0.06) * (mod(px.y, 5.0) < 1.0 ? 0.5 : 0.8 + 0.4 * r2);
        else if (t < 12.5) c = tone(vec3(0.50,0.60,0.66), vec3(0.62,0.72,0.77), vec3(0.74,0.83,0.87), mixr);
        else if (t < 13.5) { c = vec3(0.05,0.3,0.16); em = CODE * (max(abs(px.x - 7.5), abs(px.y - 7.5)) > 6.6 ? 0.06 : 0.22 + 0.25 * r2); }
        else if (t > 14.5) { c = tone(vec3(0.72,0.78,0.76), vec3(0.86,0.92,0.89), vec3(0.98,1.0,0.98), mixr); em = c * (f == 4.0 ? 0.55 : 0.05) * (max(abs(px.x - 7.5), abs(px.y - 7.5)) > 6.6 ? 0.6 : 1.0); }
        else c = tone(vec3(0.62,0.36,0.06), vec3(0.80,0.50,0.10), vec3(0.98,0.72,0.24), mixr);

        float face = f == 2.0 ? 1.0 : f == 4.0 ? 0.66 : f < 2.0 ? 0.48 : 0.34;
        float ao = vL.x * vL.x;
        vec3 moon = vec3(0.40, 0.58, 0.78) * face * 0.92;
        vec3 real = c * (moon * ao + vec3(1.9, 0.95, 0.36) * vL.y * mix(ao, 1.0, 0.4)) + em;

        /* code: the same block, seen from inside */
        vec2 cu = uv * 2.0, cell = floor(cu); cu.y = -cu.y;
        float plane = f < 1.5 ? id.x : f < 3.5 ? id.y : id.z, seed = mod(plane * 3.7 + f * 11.0, 97.0);
        float g = glyph(cu, cell, seed); vec2 s = stream(cell, seed, 26.0);
        float lit = f == 2.0 ? 0.10 + 0.55 * pow(h3(vec3(cell, floor(uTime * 1.5 + h1(cell) * 9.0))), 6.0) : 0.07 + s.x * 1.7;
        vec3 code = vec3(0.001, 0.010, 0.006) + CODE * g * lit + vec3(0.75, 1.0, 0.85) * g * s.y * (f == 2.0 ? 0.0 : 1.5);
        vec2 ed = min(fu, 1.0 - fu); float w = fwidth(uv.x) + fwidth(uv.y);
        float edge = 1.0 - smoothstep(0.02, 0.02 + w, min(ed.x, ed.y));
        code += CODE * edge * 0.16 * smoothstep(0.6, 0.1, w);
        code += CODE * (em.r + em.g) * 0.16;
        if (t > 14.5) code += CODE * (f == 4.0 ? 0.20 + 1.5 * g : 0.05);

        /* the front where one becomes the other, block by block */
        float k = (uFront - id.z) + (h3(id) - 0.5) * 34.0 + (h3(floor(id / 4.0)) - 0.5) * 26.0;
        if (t > 14.5) k = k * 0.8 - 14.0;
        float isCode = step(0.0, k), flash = exp(-abs(k) * 1.1);
        vec3 col = mix(real, code, isCode);
        col += vec3(0.25, 1.0, 0.55) * flash * (0.10 + 0.55 * edge + 0.5 * g);

        col = mix(col, fogColor(rd), 1.0 - exp(-pow(dist * 0.0066, 1.8)));
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  blocks.frustumCulled = false; world.add(blocks);

  /* the portal: a curtain of code */
  const portal = new Mesh(new PlaneGeometry(11, 18), new ShaderMaterial({
    uniforms: U,
    vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: COMMON + /* glsl */`
      varying vec2 vP;
      void main() {
        vec2 u = floor(vP * 8.0) / 8.0; float a = atan(u.y + 0.06, u.x + 0.06), l = length((u + 0.06) * vec2(1.0, 0.62));
        float swirl = 0.5 + 0.5 * sin(a * 3.0 + l * 1.6 - uTime * 1.5);
        vec2 c = vP * 1.6, cell = floor(c); c.y = -c.y; vec2 s = stream(cell, 3.0, 16.0); float g = glyph(c, cell, 3.0);
        vec3 col = CODE * (0.16 + 0.55 * swirl * smoothstep(9.0, 0.0, l)) + vec3(0.8, 1.0, 0.9) * exp(-l * 0.75) * 1.3;
        gl_FragColor = vec4(col + vec3(0.5, 1.0, 0.7) * g * (0.25 + s.x * 2.2), 1.0);
      }`,
  }));
  portal.position.set(0, Math.round(pathY(END)) + 10.5, END + 0.2); world.add(portal);

  /* streams of code falling through the air */
  const R = 620, rain = new InstancedMesh(new PlaneGeometry(1, 1), new ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: /* glsl */`
      attribute vec4 aR; varying vec2 vQ; flat varying vec2 vS; varying float vA; uniform vec3 uCam; uniform float uFront;
      void main() {
        vec3 c = aR.xyz; vec3 d = normalize(vec3(uCam.x - c.x, 0.0, uCam.z - c.z) + 1e-4); vec3 r = vec3(d.z, 0.0, -d.x);
        float sz = 0.8, L = 40.0; vec3 p = c + r * position.x * sz + vec3(0.0, position.y * L, 0.0);
        vQ = vec2(position.x + 0.5, (position.y + 0.5) * L / sz); vS = vec2(aR.w, 0.0);
        float dist = length(p - uCam); vA = smoothstep(12.0, 32.0, dist) * exp(-dist * 0.0075) * (1.0 - smoothstep(-20.0, 34.0, c.z - uFront)) * smoothstep(0.5, 0.25, abs(position.y));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: COMMON + /* glsl */`
      varying vec2 vQ; flat varying vec2 vS; varying float vA;
      void main() {
        vec2 cell = vec2(floor(vS.x * 900.0), floor(vQ.y)); float g = glyph(vec2(vQ.x, -vQ.y), cell, 1.0); vec2 s = stream(cell, 1.0, 30.0);
        gl_FragColor = vec4((CODE * s.x * 2.2 + vec3(0.8, 1.0, 0.9) * s.y * 3.0) * g * vA, 1.0);
      }`,
  }), R);
  { const a = new Float32Array(R * 4), o = new Object3D();
    for (let i = 0; i < R; i++) { let x = (hash(i, 11) - 0.5) * 118; const z = 10 + hash(i, 12) * (END - 40); const px = pathX(z); if (Math.abs(x - px) < 5) x = px + (x > px ? 5 : -5) * (1 + hash(i, 14)); a.set([x, pathY(z) + 10 + hash(i, 13) * 34, z, hash(i, 15)], i * 4); rain.setMatrixAt(i, o.matrix); }
    rain.geometry.setAttribute('aR', new InstancedBufferAttribute(a, 4)); rain.frustumCulled = false; }

  /* the player */
  const player = new Group(), parts = {};
  { const mat = (hex) => new ShaderMaterial({ uniforms: { uC: { value: new Color(hex) } },
      vertexShader: `varying vec3 vN, vL; void main() { vN = normalize(mat3(modelMatrix) * normal); vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vN, vL; uniform vec3 uC; float h(vec3 p) { p = fract(floor(p * 16.0 + 0.01) * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        void main() { float l = 0.42 + 0.45 * max(vN.y, 0.0) + 0.35 * max(vN.z, 0.0) + 0.12 * abs(vN.x); gl_FragColor = vec4(uC * l * (0.88 + 0.22 * h(vL)) * vec3(1.05, 1.0, 0.9), 1.0); }` });
    const add = (to, w, h, d, x, y, z, hex) => { const m = new Mesh(new BoxGeometry(w, h, d), mat(hex)); m.position.set(x, y, z); to.add(m); return m; };
    const limb = (x, y, w, h, hex, tip, tipHex) => { const g = new Group(); g.position.set(x, y, 0); add(g, w, h, 0.25, 0, -h / 2, 0, hex); add(g, w + 0.01, tip, 0.26, 0, -h + tip / 2, 0, tipHex); player.add(g); return g; };
    const skin = 0xc99a74, polo = 0xcdb893, chino = 0xb9a27c, hair = 0x1d130d;
    parts.l = limb(-0.125, 0.75, 0.25, 0.75, chino, 0.14, 0xe9e4d8); parts.r = limb(0.125, 0.75, 0.25, 0.75, chino, 0.14, 0xe9e4d8);
    add(player, 0.5, 0.75, 0.25, 0, 1.125, 0, polo);
    parts.al = limb(-0.375, 1.5, 0.25, 0.75, polo, 0.42, skin); parts.ar = limb(0.375, 1.5, 0.25, 0.75, polo, 0.42, skin);
    const head = new Group(); head.position.y = 1.5; player.add(head); parts.head = head;
    add(head, 0.5, 0.5, 0.5, 0, 0.25, 0, skin); add(head, 0.54, 0.38, 0.40, 0, 0.23, -0.08, hair); add(head, 0.52, 0.12, 0.06, 0, 0.06, 0.235, hair);
    add(head, 0.54, 0.15, 0.54, 0, 0.46, 0, 0xd8c6a2); add(head, 0.46, 0.05, 0.24, 0, 0.41, 0.36, 0xc4b08a); add(head, 0.46, 0.11, 0.04, 0, 0.29, 0.26, 0x07080a);
    player.scale.setScalar(1.25); world.add(player); }

  /* passes */
  const qCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1), qScene = new Scene(), quad = new Mesh(new PlaneGeometry(2, 2)); quad.frustumCulled = false; qScene.add(quad);
  const pass = (fragmentShader, uniforms) => new ShaderMaterial({ vertexShader: FSQ, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const draw = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(qScene, qCam); };
  const rt = (o) => new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...o });
  const hdr = rt({ depthBuffer: true, samples: 4 }), blooms = [0, 1, 2, 3, 4].map(() => [rt(), rt()]);
  const uInv = { value: new Matrix4() };

  const skyMat = pass(COMMON + /* glsl */`
    varying vec2 vUv; uniform mat4 uInv; uniform vec3 uCam;
    void main() {
      vec4 p = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(p.xyz / p.w - uCam);
      vec3 c = fogColor(rd);
      // square stars
      vec2 sp = vec2(atan(rd.x, -rd.z), asin(rd.y)) * 48.0, si = floor(sp); float sr = h1(si + 0.7);
      vec2 so = abs(fract(sp) - 0.5); c += vec3(0.7, 1.0, 0.9) * step(0.93, sr) * step(max(so.x, so.y), 0.045) * (0.5 + 0.5 * sin(uTime * 1.3 + sr * 90.0)) * smoothstep(0.1, 0.4, rd.y);
      // square moon
      vec3 M = normalize(vec3(0.50, 0.43, -1.0)), mx = normalize(cross(M, vec3(0, 1, 0))), my = cross(mx, M);
      vec2 m = vec2(dot(rd, mx), dot(rd, my)) / dot(rd, M) / 0.062; float inM = step(max(abs(m.x), abs(m.y)), 1.0) * step(0.0, dot(rd, M));
      vec2 mp = floor((m + 1.0) * 4.0); c = mix(c, vec3(0.86, 1.12, 1.02) * (h1(mp + 2.3) > 0.72 ? 0.72 : 1.0), inM);
      c += vec3(0.16, 0.42, 0.36) * exp(-length(m) * 0.62) * 0.55 * (1.0 - inM);
      // flat blocky clouds
      if (rd.y > 0.02) { float d = (104.0 - uCam.y) / rd.y; vec2 cp = floor((uCam.xz + rd.xz * d + vec2(uTime * 1.2, 0.0)) / 11.0);
        float n = h1(floor(cp / 3.0) + 0.31) * 0.6 + h1(cp + 5.1) * 0.4; c += vec3(0.008, 0.034, 0.028) * step(0.63, n) * exp(-d * 0.0030); }
      // far rain, two depths
      for (int i = 0; i < 2; i++) { float k = i == 0 ? 74.0 : 40.0; vec2 u = vec2(atan(rd.x, -rd.z), rd.y / length(rd.xz)) * k, cell = floor(u); u.y = -u.y;
        vec2 s = stream(cell, 5.0 + float(i), 24.0); float on = step(0.45, h1(vec2(cell.x, 9.0 + float(i))));
        c += (CODE * s.x + vec3(0.5) * s.y) * glyph(u, cell, 5.0 + float(i)) * on * (i == 0 ? 0.20 : 0.30) * smoothstep(0.75, 0.1, abs(rd.y)) * smoothstep(-0.1, 0.7, -rd.z) * (1.0 - inM); }
      gl_FragColor = vec4(c, 1.0);
    }`, { ...U, uInv });
  const blurMat = pass(/* glsl */`
    varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir; uniform float uCut;
    vec3 s(vec2 u) { vec3 c = min(texture2D(tSrc, u).rgb, vec3(5.0)); return uCut > 0.0 ? c * smoothstep(0.35, 1.3, max(c.r, max(c.g, c.b))) : c; }
    void main() { gl_FragColor = vec4(s(vUv) * 0.227 + (s(vUv + uDir * 1.385) + s(vUv - uDir * 1.385)) * 0.3162 + (s(vUv + uDir * 3.231) + s(vUv - uDir * 3.231)) * 0.0703, 1.0); }`,
    { tSrc: { value: null }, uDir: { value: new Vector2() }, uCut: { value: 0 } });
  const gradeMat = pass(/* glsl */`
    varying vec2 vUv; uniform sampler2D tSrc, b0, b1, b2, b3, b4;
    vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() {
      vec3 c = texture2D(tSrc, vUv).rgb;
      c += (texture2D(b0, vUv).rgb * 0.34 + texture2D(b1, vUv).rgb * 0.30 + texture2D(b2, vUv).rgb * 0.26 + texture2D(b3, vUv).rgb * 0.24 + texture2D(b4, vUv).rgb * 0.24) * 0.75;
      vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.7;
      c = aces(c * 1.45); c = mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.007;
      gl_FragColor = vec4(c, 1.0);
    }`, { tSrc: { value: hdr.texture }, ...Object.fromEntries(blooms.map((b, i) => ['b' + i, { value: b[0].texture }])) });

  /* camera stops: distance along z, side offset, height over the path, where to look */
  const STOPS = [
    { pd: 34, z: 25, x: 0, y: 10, lx: 0, ly: 17.5, lz: -46 },
    { pd: 24, z: -72, x: -3, y: 6, lx: 9, ly: 13, lz: -104 },
    { pd: 15, z: -114, x: -7, y: 8, lx: 1, ly: 3, lz: -146 },
    { pd: 15, z: -160, x: -3, y: 6, lx: 10, ly: 6.5, lz: -186 },
    { pd: 23, z: -193, x: -4, y: 6, lx: 10, ly: 12.5, lz: -222 },
    { pd: 15, z: -228, x: -3, y: 5, lx: 12, ly: 8, lz: -254 },
    { pd: 15, z: -258, x: 0, y: 5, lx: 0, ly: 9.5, lz: END },
  ];
  const state = { progress: 0, px: 0, py: 0, shiftX: 0, shiftY: 0, walk: 0, bob: 1 };
  let W = 1, H = 1;
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const sample = (k, i, t) => { const s = (j) => STOPS[Math.min(STOPS.length - 1, Math.max(0, j))][k]; return cr(s(i - 1), s(i), s(i + 1), s(i + 2), t); };
  const look = new Vector3();

  function resize(w, h) {
    renderer.setPixelRatio(pixelRatio); renderer.setSize(w, h, false);
    W = Math.max(2, Math.round(w * pixelRatio)); H = Math.max(2, Math.round(h * pixelRatio)); hdr.setSize(W, H);
    blooms.forEach((b, i) => b.forEach((r) => r.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1)))));
    camera.aspect = w / h;
  }
  function render(t) {
    uTime.value = t;
    const u = Math.min(1, Math.max(0, state.progress)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(u)), f = u - i;
    const tall = camera.aspect < 1, hero = Math.max(0, 1 - u), lz = sample('lz', i, f), z = sample('z', i, f) + (tall ? 18 * hero : 0);
    camera.position.set(pathX(z) + sample('x', i, f) + state.px * 1.6, pathY(z) + sample('y', i, f) - state.py * 0.8 + Math.sin(t * 0.5) * 0.12 * state.bob, z);
    look.set(pathX(lz) * (1 - hero) + sample('lx', i, f), pathY(lz) + sample('ly', i, f), lz);
    camera.fov = tall ? 66 + 14 * hero : 50; camera.setViewOffset(W, H, -state.shiftX * W * (1 - hero), -state.shiftY * H, W, H);
    camera.lookAt(look); camera.updateMatrixWorld();
    uInv.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    uFront.value = z - (80 - 62 * Math.min(1, u / 6) + 4 * Math.max(0, 1 - Math.abs(u - 3) / 2)) + Math.sin(t * Math.PI / 4) * 9 - (tall ? 18 * hero : 0);

    const last = Math.max(0, u - 5), pz = z - sample('pd', i, f); const ph = Math.round(pathY(pz)) + 0.5;
    player.position.set(pathX(pz) + (last > 0 ? 0 : 0), ph, pz);
    const turn = sm(0.55, 1, last); player.rotation.y = Math.PI * (1 - turn) + (1 - turn) * Math.atan2(pathX(pz - 1) - pathX(pz), 1) + turn * -0.25;
    const w = Math.sin(pz * 1.9) * Math.min(1, state.walk) * 0.8; parts.l.rotation.x = w; parts.r.rotation.x = -w; parts.al.rotation.x = -w * 0.8; parts.ar.rotation.x = w * 0.8;
    parts.head.rotation.y = Math.sin(t * 0.7) * 0.25; parts.al.rotation.z = -0.04 - 0.02 * Math.sin(t); parts.ar.rotation.z = 0.04 + 0.02 * Math.sin(t);

    draw(skyMat, hdr); renderer.setRenderTarget(hdr); renderer.clearDepth(); renderer.render(world, camera); renderer.render(rainScene, camera);
    blooms.forEach(([a, b], n) => {
      blurMat.uniforms.uCut.value = n ? 0 : 1; blurMat.uniforms.tSrc.value = n ? blooms[n - 1][0].texture : hdr.texture; blurMat.uniforms.uDir.value.set(1 / a.width, 0); draw(blurMat, b);
      blurMat.uniforms.uCut.value = 0; blurMat.uniforms.tSrc.value = b.texture; blurMat.uniforms.uDir.value.set(0, 1 / a.height); draw(blurMat, a);
    });
    draw(gradeMat, null);
  }
  const rainScene = new Scene(); rainScene.add(rain);
  return { state, resize, render, renderer, stops: STOPS.length, setPixelRatio(v) { pixelRatio = v; } };
}

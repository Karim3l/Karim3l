// The profile cards: small voxel objects that dissolve into code. Every motion loops over t = 0..1.
import { WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, BufferGeometry, BufferAttribute, ShaderMaterial, CanvasTexture, NearestFilter, Color, Vector3 } from 'three';

const TAU = Math.PI * 2;
const hash = (x, y = 0, z = 0) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const CODE = 'アカサタナハマヤラワヲンキシニヒミリ0123456789<>{}=+*';

/* ---------- voxels ---------- */
class Vox {
  constructor() { this.m = new Map(); }
  set(x, y, z, c, o = {}) { this.m.set(`${x},${y},${z}`, { x, y, z, c, g: 0, code: -1, ...o }); return this; }
  del(x, y, z) { this.m.delete(`${x},${y},${z}`); return this; }
  box(x0, y0, z0, x1, y1, z1, c, o) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this.set(x, y, z, typeof c === 'function' ? c(x, y, z) : c, o); return this; }
  has(x, y, z) { return this.m.has(`${x},${y},${z}`); }
}
const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n) => {
  const u = n[0] ? [0, 0, -n[0]] : [n[1] ? 1 : n[2], 0, 0], v = n[1] ? [0, 0, -n[1]] : [0, 1, 0];
  return { n, u, v };
});
// code(b): how much this block is code (0..1). fly(b): null, or a direction in which copies drift away.
function build(vox, uniforms, { code = () => 0, fly = () => null, copies = 2 } = {}) {
  const P = [], N = [], U = [], C = [], A = [], K = [], F = [], I = []; let n = 0;
  const push = (b, drift, phase) => {
    const col = new Color(b.c), seed = hash(b.x, b.y, b.z);
    for (const f of FACES) {
      if (!drift && vox.has(b.x + f.n[0], b.y + f.n[1], b.z + f.n[2])) continue;
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 1, 2].map((i) => (f.n[i] + f.u[i] * s + f.v[i] * t) / 2);
        const at = (a, c) => vox.has(...[0, 1, 2].map((i) => [b.x, b.y, b.z][i] + f.n[i] + f.u[i] * a + f.v[i] * c)) ? 1 : 0;
        const e1 = at(s, 0), e2 = at(0, t), ao = drift ? 1 : e1 && e2 ? 0.35 : 1 - 0.22 * (e1 + e2 + at(s, t));
        P.push(...p); N.push(...f.n); U.push((s + 1) / 2, (t + 1) / 2); C.push(col.r, col.g, col.b);
        A.push(ao, seed, b.g, drift ? 1 : b.code >= 0 ? b.code : code(b)); K.push(b.x, b.y, b.z); F.push(...(drift || [0, 0, 0]), drift ? phase : -1);
      }
      I.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
    }
  };
  for (const b of vox.m.values()) {
    push(b);
    const d = fly(b); if (d) for (let i = 0; i < copies; i++) push(b, d.map((v, k) => v * (0.6 + 0.8 * hash(b.x + k, b.y, b.z + i * 9))), hash(b.z, b.x + i * 31, b.y));
  }
  const g = new BufferGeometry(), a = (k, v, s) => g.setAttribute(k, new BufferAttribute(new Float32Array(v), s));
  a('position', P, 3); a('normal', N, 3); a('uv', U, 2); a('aCol', C, 3); a('aInfo', A, 4); a('aCell', K, 3); a('aFly', F, 4); g.setIndex(I);
  const m = new Mesh(g, new ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG })); m.frustumCulled = false; return m;
}
const VERT = `attribute vec3 aCol,aCell;attribute vec4 aInfo,aFly;uniform float t;varying vec3 vN,vC,vP;varying vec2 vU;varying vec4 vI;varying float vF;
void main(){float s=1.,l=0.;vec3 o=vec3(0);if(aFly.w>=0.){l=fract(t+aFly.w);s=.72*smoothstep(0.,.12,l)*(1.-smoothstep(.45,1.,l));o=aFly.xyz*l;}
vF=l;vU=uv;vC=aCol;vI=aInfo;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position*s+aCell+o,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const FRAG = `uniform float t,tex,lit;uniform vec3 hot,ink,lamp;uniform sampler2D atlas;varying vec3 vN,vC,vP;varying vec2 vU;varying vec4 vI;varying float vF;
float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
void main(){vec3 n=normalize(vN);float side=floor(dot(abs(n),vec3(1.,2.,3.))*2.);
vec2 q=floor(vU*8.);float g=h(vec3(q,vI.y*91.+side));
vec3 base=vC*(1.+(g-.5)*tex);vec2 e=min(vU,1.-vU);base*=mix(.8,1.,step(.055,min(e.x,e.y)));
vec3 v=normalize(cameraPosition-vP);
float key=max(dot(n,normalize(vec3(-.45,.75,.65))),0.),rim=pow(1.-max(dot(n,v),0.),2.5);
vec3 c=base*(vec3(.17)+hot*.10+key*lit*vec3(1.05,1.,.93))+hot*max(dot(n,normalize(vec3(.9,.15,-.4))),0.)*.55*(.25+base);
c+=hot*rim*.08;c*=mix(.32,1.,vI.x);c=mix(c,vC*1.5,vI.z);
float on=vI.w+.16*sin(6.28318*(t+vI.y));float k=step(.5,on);
float id=floor(h(vec3(vI.y*57.,side,floor(fract(t+vI.y*3.)*6.)))*36.);
vec2 a=(vec2(mod(id,6.),floor(id/6.))+clamp((vU-.08)/.84,0.,1.))/6.;float gl=texture2D(atlas,a).r;
float pulse=.55+.45*sin(6.28318*(t*2.+vI.y));
vec3 cd=ink*(.55+.5*key)+hot*gl*(.75+1.1*pulse)+hot*.22*(1.-step(.05,min(e.x,e.y)))+vec3(1.)*gl*pulse*.35+hot*vI.z*(.35+.65*pow(.5+.5*sin(length(vP.xy)*.9-6.28318*t*2.+atan(vP.y,vP.x)*2.),2.));
c=mix(c,cd*mix(.55,1.,vI.x),k);gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}`;

function atlas() {
  const S = 16, c = document.createElement('canvas'); c.width = c.height = S * 6; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 96, 96); g.fillStyle = '#fff'; g.font = '700 14px "Hiragino Sans", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 36; i++) g.fillText(CODE[i % CODE.length], (i % 6 + 0.5) * S, (Math.floor(i / 6) + 0.5) * S + 1);
  const t = new CanvasTexture(c); t.magFilter = t.minFilter = NearestFilter; t.generateMipmaps = false; return t;
}

/* ---------- objects ---------- */
const pick = (x, y, z, list) => list[Math.floor(hash(x, y, z) * list.length)];
const O = {
  // a block portrait: cap, dark glasses, beard, beige polo; the back of the head turns into code
  bust(u) {
    const v = new Vox(), skin = ['#b98461', '#bd8965', '#b57f5c'], hair = ['#1d1512', '#251a15', '#19110e'], cap = ['#c9b08c', '#cfb793', '#c3a985'], polo = ['#cdb797', '#d3bea0', '#c6af8e'], black = '#08090a';
    // head 12 wide (x), 12 deep (z, face at +z)
    for (let y = 0; y < 15; y++) for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) {
      const jaw = y < 4 ? (4 - y) * 0.45 : 0, r = (Math.abs(x) / (6.4 - jaw)) ** 3.2 + (Math.abs(z) / (6.6 - jaw * 0.5)) ** 3.2; if (r > 1) continue;
      let c = pick(x, y, z, skin); const back = z < -0.5 + (y < 5 ? -1 : 0);
      if (back && y > 1) c = pick(x, y, z, hair);
      if (Math.abs(x) >= 5 && z < 2 && y > 4) c = pick(x, y, z, hair);
      if (z > -2 && (y < 4 || y === 4 && Math.abs(x) > 4)) c = pick(x, y, z, hair); // beard, moustache
      if (y === 2 && z > 3 && Math.abs(x) <= 1) c = '#8f5247';
      if (y >= 10) c = pick(x, y, z, cap);
      v.set(x, y, z, c);
    }
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) if (x * x + z * z < 27) v.set(x, 15, z, pick(x, 15, z, cap));
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (x * x + z * z < 11) v.set(x, 16, z, pick(x, 16, z, cap));
    for (let x = -5; x <= 5; x++) for (let z = 6; z <= 10; z++) if (Math.abs(x) + (z - 6) * 0.8 < 7.4) v.set(x, 10, z, pick(x, 10, z, ['#bfa57f', '#c5ab86']));
    v.box(-5, 6, 7, -1, 8, 7, black).box(1, 6, 7, 5, 8, 7, black).box(-1, 8, 7, 1, 8, 7, black);           // glasses
    for (const s of [-1, 1]) { v.box(Math.min(s * 6, s * 7), 8, -1, Math.max(s * 6, s * 7), 8, 6, black); v.set(s * 7, 6, 0, skin[0]).set(s * 7, 7, 0, skin[1]).set(s * 7, 5, 0, skin[2]); }
    v.set(-4, 8, 7, '#5f7a70').set(-3, 7, 7, '#33443e').set(2, 8, 7, '#5f7a70').set(3, 7, 7, '#33443e');
    v.box(0, 5, 7, 0, 6, 7, skin[0]).set(0, 5, 8, skin[1]);                                                // nose
    v.box(-3, -4, -4, 3, -1, 3, (x, y, z) => pick(x, y, z, skin));
    for (let y = -24; y <= -4; y++) for (let x = -15; x <= 15; x++) for (let z = -6; z <= 5; z++) {
      const top = -4 - Math.max(0, Math.abs(x) - 4) * 0.36, r = (Math.abs(x) / 15.4) ** 5 + (Math.abs(z + 0.5) / 6.2) ** 3; if (y > top || r > 1) continue;
      if (y >= -5 && Math.abs(x) < 3 && z > 0) continue;
      const rib = x % 2 ? 0 : 1; v.set(x, y, z, z >= 4 && Math.abs(x) < 1 && y > -12 ? '#a8906e' : pick(x, rib, 0, polo));
    }
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) v.box(Math.min(s * (1 + i * 0.6 | 0), s * 4), -4 - i, 5 , Math.max(s * (1 + i * 0.6 | 0), s * 4), -4 - i, 6, '#dac7aa');
    const f = (b) => 0.5 + (b.x * 0.42 - b.z * 0.75 + (b.y - 4) * 0.10 - 2.4) * 0.10 + (hash(b.x, b.y, b.z) - 0.5) * 0.75;
    const m = build(v, u, { code: f, fly: (b) => f(b) > 0.78 && hash(b.z, b.y, b.x) > 0.55 ? [16 + 8 * hash(b.x, b.y), 3 + 7 * hash(b.y, b.z), -5] : null });
    const g = new Group(); g.add(m); g.tick = (t) => { g.rotation.y = -0.52 + 0.10 * Math.sin(TAU * t); g.rotation.x = 0.03; }; return g;
  },
  // a floating island, a path, a flag on the summit
  island(u) {
    const v = new Vox(), way = [];
    const H = (x, z) => Math.max(0, Math.round(7.5 - Math.hypot(x - 3, z + 3) * 0.95));
    for (let x = -9; x <= 9; x++) for (let z = -8; z <= 8; z++) {
      const r = Math.hypot(x / 9.3, z / 8.3) + (hash(x, z) - 0.5) * 0.10; if (r > 1) continue;
      const h = H(x, z), d = Math.round((1 - r) * 8 + hash(z, x) * 2);
      for (let y = -d; y <= h; y++) v.set(x, y, z, y === h ? (h > 5 ? '#e9f1f4' : pick(x, y, z, ['#5fa03a', '#69ab41', '#589735'])) : y > h - 2 ? pick(x, y, z, ['#80573a', '#775034']) : pick(x, y, z, ['#6d6f74', '#62646a', '#777a80']));
    }
    for (let i = 0; i <= 90; i++) { const a = i / 90, x = Math.round(-8 + 11 * a + 3.4 * Math.sin(a * 7)), z = Math.round(7 - 10 * a + 1.5 * Math.cos(a * 6)); if (v.has(x, H(x, z), z)) { v.set(x, H(x, z), z, '#f0c069', { g: 0.35, code: 0 }); way.push([x, z]); } }
    for (const [x, z] of [[-6, -3], [6, 4], [-2, -6]]) { const h = H(x, z); v.box(x, h + 1, z, x, h + 2, z, '#6b4a2c'); v.box(x - 1, h + 3, z - 1, x + 1, h + 4, z + 1, (a, b, c) => pick(a, b, c, ['#3f7d2c', '#478a32'])); v.set(x, h + 5, z, '#4c9136'); }
    const g = new Group(), top = H(3, -3); v.box(3, top + 1, -3, 3, top + 8, -3, '#e8e2d2');
    const f = (b) => 0.05 + (b.x * 0.5 - b.y * 0.75 - b.z * 0.2) * 0.085 + (hash(b.x, b.y, b.z) - 0.5) * 0.6;
    g.add(build(v, u, { code: f, fly: (b) => b.y < -1 && f(b) > 0.5 && hash(b.x, b.z, b.y) > 0.55 ? [2, -9, 0] : null }));
    const flag = new Vox(); flag.box(0, 0, 0, 5, 3, 0, '#ff8a2b', { g: 0.45 }); flag.del(5, 1, 0).del(5, 2, 0); const fm = build(flag, u); fm.position.set(4, top + 5, -3); g.add(fm);
    g.tick = (t) => { g.rotation.set(0.42, -0.55 + 0.14 * Math.sin(TAU * t), 0); g.position.y = 0.5 * Math.sin(TAU * t + 1); fm.rotation.y = 0.35 * Math.sin(TAU * t * 2); }; return g;
  },
  // a chest: opens, delivers
  chest(u) {
    const g = new Group(), W = ['#9a6a35', '#a47339', '#8e6030'], D = '#3a2716', b = new Vox(), l = new Vox();
    const edge = (x, y, z, y0, y1) => (Math.abs(x) === 8) + (z === 0 || z === 12) + (y === y0 || y === y1) >= 2;
    for (let x = -8; x <= 8; x++) for (let z = 0; z <= 12; z++) {
      for (let y = 0; y <= 8; y++) if (Math.abs(x) === 8 || z === 0 || z === 12 || y === 0) b.set(x, y, z, edge(x, y, z, 0, 8) ? D : y % 4 === 0 ? '#7d5429' : pick(x >> 2, y, z >> 2, W));
      for (let y = 0; y <= 4; y++) if (Math.abs(x) === 8 || z === 0 || z === 12 || y === 4) l.set(x, y, z, edge(x, y, z, 0, 4) ? D : pick(x >> 2, y, z >> 2, W));
      if (Math.abs(x) < 8 && z > 0 && z < 12) b.set(x, 6, z, '#ffd76a', { g: 1, code: hash(x, z) > 0.5 ? 1 : 0 });
    }
    l.box(-1, -2, 13, 1, 1, 13, '#d8dde0');
    const f = (q) => 0.02 + (q.x * 0.7 - q.z * 0.35) * 0.075 + (hash(q.x, q.y, q.z) - 0.5) * 0.5;
    g.add(build(b, u, { code: f, copies: 2, fly: (q) => q.y === 6 && Math.abs(q.x) < 8 && q.z > 0 && q.z < 12 && hash(q.x, q.z) > 0.72 ? [(q.x) * 0.5, 17, 5] : null }));
    const lid = new Group(); lid.add(build(l, u, { code: f })); lid.position.set(0, 9, 0); g.add(lid);
    const inner = new Group(); inner.add(...g.children.slice()); inner.position.set(0, -7, -6); g.add(inner);
    g.tick = (t) => { g.rotation.set(0.40, -0.50 + 0.10 * Math.sin(TAU * t), 0); lid.rotation.x = -0.85 - 0.22 * Math.sin(TAU * t); }; return g;
  },
  // a window of blocks and a pointer
  screen(u) {
    const g = new Group(), v = new Vox(), c = new Vox();
    v.box(-13, -8, 0, 13, 9, 1, '#e9e4ea'); v.box(-12, -7, 1, 12, 6, 1, '#2a1a2b'); v.box(-13, 7, 1, 13, 9, 1, '#f3a7c3');
    [['#ff5d73', -11], ['#ffd25e', -9], ['#6fe08c', -7]].forEach(([k, x]) => v.set(x, 8, 2, k, { g: 0.3 }));
    v.box(-11, -1, 2, -2, 5, 2, (x, y) => y < 1 + 2.2 * Math.sin((x + 11) * 0.62) + 1 ? '#5fa03a' : '#8fd0ff'); v.box(-4, 4, 2, -3, 5, 2, '#fff3b0', { g: 0.8 });
    v.box(0, 4, 2, 11, 5, 2, '#fff'); v.box(0, 2, 2, 9, 2, 2, '#b59ab4'); v.box(0, 0, 2, 10, 0, 2, '#b59ab4');
    v.box(-11, -5, 2, -5, -3, 2, '#725a73'); v.box(-3, -5, 2, 3, -3, 2, '#725a73'); v.box(5, -5, 2, 11, -3, 3, '#ff4f8b', { g: 0.35, code: 0 });
    const f = (b) => 0.02 + (b.x * 0.55 + b.y * 0.55) * 0.055 + (hash(b.x, b.y, b.z) - 0.5) * 0.55;
    g.add(build(v, u, { code: f, fly: (b) => f(b) > 0.55 && hash(b.y, b.x) > 0.72 ? [10, 8, -3] : null }));
    ['#', '##', '###', '####', '#####', '######', '#######', '########', '#####', '##.##', '#..##', '....##', '....##'].forEach((r, y) => [...r].forEach((k, x) => { if (k === '#') { const rim = !r[x + 1] || r[x + 1] === '.' || x === 0; c.set(x, -y, 0, rim ? '#16101a' : '#ffffff', { g: rim ? 0 : 0.35 }); c.set(x, -y, -1, '#16101a'); } }));
    const cm = build(c, u); g.add(cm); cm.scale.setScalar(0.78);
    g.tick = (t) => { g.rotation.set(0.10, -0.42 + 0.12 * Math.sin(TAU * t), 0); const s = 0.5 - 0.5 * Math.cos(TAU * t), k = s * s * (3 - 2 * s); cm.position.set(-1 + 9 * k, 3 - 4.6 * k, 6.5 - 2 * (k > 0.97 ? 1 : 0)); }; return g;
  },
  // the layers of a product, from surface to bedrock
  stack(u) {
    const g = new Group(), L = [
      (x, y, z) => y === 1 ? pick(x, y, z, ['#5fa03a', '#69ab41', '#589735']) : pick(x, y, z, ['#80573a', '#775034']),
      (x, y, z) => pick(x >> 1, y, z >> 1, ['#b98a4e', '#c4945a', '#ad7f45']),
      (x, y, z) => hash(x, y, z) > 0.86 ? '#45e0e8' : pick(x, y, z, ['#6d6f74', '#62646a', '#777a80']),
      (x, y, z) => pick(x, y, z, ['#24262b', '#33363c', '#1b1c20'])];
    const parts = L.map((c, i) => { const v = new Vox(); v.box(-7, 0, -7, 7, 1, 7, c);
      if (i === 0) { v.box(-4, 2, -3, -4, 4, -3, '#6b4a2c'); v.box(-6, 5, -5, -2, 6, -1, (x, y, z) => pick(x, y, z, ['#3f7d2c', '#478a32'])); v.box(-5, 7, -4, -3, 7, -2, '#4c9136'); v.box(3, 2, 2, 3, 3, 2, '#ffd76a', { g: 0.9, code: 0 }); }
      const f = (b) => -0.05 + i * 0.14 + (b.x * 0.5 - b.z * 0.3) * 0.05 + (hash(b.x, b.y + i * 5, b.z) - 0.5) * 0.55;
      const m = build(v, u, { code: f, fly: (b) => i < 3 && b.y === 0 && Math.abs(b.x) < 7 && hash(b.x, b.z, i) > 0.93 ? [0, -5, 0] : null, copies: 1 }); g.add(m); return m; });
    g.tick = (t) => { g.rotation.set(0.46, -0.72 + 0.12 * Math.sin(TAU * t), 0); parts.forEach((m, i) => { m.position.y = (1.5 - i) * (4.6 + 0.8 * Math.sin(TAU * t)) - 1.6; }); }; return g;
  },
  // bars that keep growing
  bars(u) {
    const g = new Group(), base = new Vox(); base.box(-11, -1, -3, 11, 0, 3, (x, y, z) => pick(x, y, z, ['#2b3a33', '#24322c', '#31423a']));
    g.add(build(base, u, { code: (b) => 0.35 + (hash(b.x, b.y, b.z) - 0.5) * 0.6 }));
    const bars = [4, 6, 5, 9, 14].map((h, i) => { const v = new Vox(), x = -10 + i * 4.5 | 0; v.box(x, 0, -1, x + 2, h, 1, (a, b, c) => pick(a, b, c, ['#22b573', '#2bc981', '#1da366']), { g: 0.12 });
      const m = build(v, u, { code: (b) => 0.72 - b.y / h * 0.75 + (hash(b.x, b.y, b.z) - 0.5) * 0.45 }); g.add(m); return { m, i, h }; });
    g.tick = (t) => { g.rotation.set(0.24, -0.55 + 0.12 * Math.sin(TAU * t), 0); g.position.y = -7; bars.forEach(({ m, i, h }) => { m.position.y = 0.6 - h * 0.22 * (0.5 - 0.5 * Math.cos(TAU * (t - i * 0.09))); }); }; return g;
  },
  // one core, every module plugged into it
  modules(u) {
    const g = new Group(), base = new Vox(), core = new Vox(), P = [[-9, -9], [0, -9], [9, -9], [-9, 0], [9, 0], [-9, 9], [0, 9], [9, 9]];
    const K = ['#c94f46', '#e9e4d8', '#5fa03a', '#d9a441', '#45c4e8', '#8a5fd0', '#e58a3c', '#4a6fd6'];
    base.box(-12, -2, -12, 12, -1, 12, (x, y, z) => pick(x, y, z, ['#2a3140', '#242a38', '#303849']));
    for (let i = -8; i <= 8; i++) for (const k of [-9, 0, 9]) { base.set(i, -1, k, '#7fb4ff', { g: 0.85, code: 0 }); base.set(k, -1, i, '#7fb4ff', { g: 0.85, code: 0 }); }
    const f = (b) => 0.08 + (b.x * 0.5 - b.z * 0.4) * 0.03 + (hash(b.x, b.y, b.z) - 0.5) * 0.6;
    g.add(build(base, u, { code: (b) => b.y < -1 ? 0.4 + (hash(b.x, b.y, b.z) - 0.5) * 0.6 : 0.1 }));
    core.box(-2, 0, -2, 2, 6, 2, '#5b9bff', { g: 0.55, code: 1 }); const cm = build(core, u, { fly: (b) => b.y === 6 && hash(b.x, b.z) > 0.4 ? [b.x * 0.6, 11, b.z * 0.6] : null }); g.add(cm);
    const mods = P.map(([x, z], i) => { const v = new Vox(), h = 2 + Math.floor(hash(i, 3) * 3); v.box(x - 2, 0, z - 2, x + 2, h, z + 2, (a, b, c) => b === h ? '#b9bcc0' : (b % 2 && (a + c) % 2) ? '#ffe49a' : K[i]); const m = build(v, u, { code: f }); g.add(m); return m; });
    g.tick = (t) => { g.rotation.set(0.55, -0.72 + 0.12 * Math.sin(TAU * t), 0); mods.forEach((m, i) => { m.position.y = 0.9 * Math.max(0, Math.sin(TAU * (t - i / 8))); }); }; return g;
  },
  // two phones, two systems
  phones(u) {
    const g = new Group(), A = ['#ff5d73', '#ffd25e', '#5ab8ff', '#6fe08c', '#b98aff', '#ff9a3d', '#45e0e8', '#ff6fa3'];
    const phone = (shell, seed, cut) => { const v = new Vox(); v.box(-6, -12, 0, 6, 12, 1, shell);
      for (const x of [-6, 6]) for (const y of [-12, 12]) for (const z of [0, 1]) v.del(x, y, z);
      v.box(-5, -11, 2, 5, 11, 2, (x, y) => y > 3 ? '#1d3a2a' : '#152820'); cut(v);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) v.box(-4 + c * 3, 1 - r * 3, 3, -3 + c * 3, 2 - r * 3, 3, A[(r * 3 + c + seed) % 8], { g: 0.3, code: hash(r, c, seed) > 0.8 ? 1 : 0 });
      v.box(-4, 5, 3, 3, 8, 3, (x, y) => y < 5 + ((x + 5 + seed) % 4) ? '#c8f547' : '#24482f', { g: 0.2, code: 0 });
      const f = (b) => 0.02 + (b.x * 0.5 + b.y * 0.4) * 0.045 + (hash(b.x + seed, b.y, b.z) - 0.5) * 0.55;
      return build(v, u, { code: f, fly: (b) => b.z < 2 && b.y > 2 && f(b) > 0.42 && hash(b.y, b.x, seed) > 0.6 ? [6, 9, -4] : null }); };
    const a = phone('#e6e8ea', 0, (v) => v.box(-1, 10, 3, 1, 10, 3, '#050607')), b = phone('#3a4148', 3, (v) => v.set(0, 10, 3, '#050607'));
    g.add(a, b); g.tick = (t) => { const s = Math.sin(TAU * t); g.rotation.set(0.12, -0.36 + 0.10 * s, 0); a.position.set(-8, 0.7 * s, 2); b.position.set(8, -0.7 * s, -2); a.rotation.y = 0.10; b.rotation.y = -0.08; }; return g;
  },
  // the way in
  portal(u) {
    const g = new Group(), v = new Vox(), p = new Vox(), ob = ['#2a1b45', '#1d1231', '#352457'];
    v.box(-7, -10, -1, 7, 10, 1, (x, y, z) => pick(x, y, z, ob)); for (let x = -5; x <= 5; x++) for (let y = -8; y <= 8; y++) for (let z = -1; z <= 1; z++) v.del(x, y, z);
    v.box(-10, -12, -5, 10, -11, 6, (x, y, z) => y === -11 ? pick(x, y, z, ['#5fa03a', '#69ab41', '#589735']) : '#775034');
    p.box(-5, -8, 0, 5, 8, 0, '#a86bff', { g: 1, code: 1 });
    const f = (b) => 0.12 + (b.x * 0.5 + b.y * 0.35) * 0.055 + (hash(b.x, b.y, b.z) - 0.5) * 0.55;
    g.add(build(v, u, { code: f }), build(p, u, { fly: (b) => hash(b.x, b.y) > 0.72 ? [b.x * 0.5, 2, 13] : null }));
    g.tick = (t) => { g.rotation.set(0.12, -0.5 + 0.14 * Math.sin(TAU * t), 0); }; return g;
  },
};

/* ---------- one card ---------- */
export function card(host, { object, hot, ink, bg, w, h, at, size, dist, rain = 1, clear = 0.42, bloom = 0.34, seed = object.charCodeAt(0) + object.length * 7 }) {
  const out = document.createElement('canvas'); out.width = w; out.height = h; host.prepend(out); const c = out.getContext('2d');
  const gl = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); gl.setPixelRatio(2); gl.setSize(w, h); gl.outputColorSpace = 'srgb-linear';
  const u = { t: { value: 0 }, tex: { value: object === 'bust' ? 0.16 : 0.34 }, lit: { value: object === 'bust' ? 0.76 : 0.9 }, hot: { value: new Color(hot) }, ink: { value: new Color(ink) }, atlas: { value: atlas() } };
  const scene = new Scene(), root = O[object](u), cam = new PerspectiveCamera(24, w / h, 1, 500); scene.add(root);
  cam.position.set(0, 0, dist); cam.setViewOffset(w, h, w / 2 - at[0] * w, h / 2 - at[1] * h, w, h);
  const cell = size, cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
  return (t) => {
    u.t.value = t; root.tick(t); gl.render(scene, cam);
    c.globalCompositeOperation = 'source-over'; c.filter = 'none'; c.globalAlpha = 1;
    c.fillStyle = bg[0]; c.fillRect(0, 0, w, h);
    const r = c.createRadialGradient(at[0] * w, at[1] * h, 0, at[0] * w, at[1] * h, h * 1.15); r.addColorStop(0, bg[1]); r.addColorStop(1, 'transparent'); c.fillStyle = r; c.fillRect(0, 0, w, h);
    c.font = `700 ${cell * 0.82}px "Hiragino Sans", monospace`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * cell, fade = Math.min(1, Math.max(0, (x / w - clear) / 0.25)) * rain; if (fade <= 0) continue;
      const span = rows + 12, turns = 1 + Math.floor(hash(i, 5 + seed) * 2), head = ((hash(i, 1 + seed) + t * turns) % 1) * span, len = 6 + hash(i, 2 + seed) * 10;
      for (let j = 0; j < rows; j++) { const d = (head - j + span) % span; if (d > len) continue;
        const k = 1 - d / len; c.globalAlpha = fade * k * k * (0.16 + 0.4 * hash(i, 8 + seed)); c.fillStyle = d < 1 ? '#fff' : hot;
        c.fillText(CODE[Math.floor(hash(i + seed, j, d < 1 ? Math.floor(head) : 0) * CODE.length)], x, (j + 0.5) * cell); }
    }
    c.globalAlpha = 1; c.drawImage(gl.domElement, 0, 0, w, h);
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = bloom; c.filter = `blur(${h * 0.028}px) brightness(.95) contrast(1.5)`; c.drawImage(gl.domElement, 0, 0, w, h);
    c.filter = 'none'; c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  };
}

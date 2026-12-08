import * as THREE from '../vendor/three.module.min.js';

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const pick = arr => arr[(Math.random() * arr.length) | 0];
export const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
export const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Seeded random so the island is the same every time.
let seed = 1337;
export function srand(s) { seed = s >>> 0; }
export function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
export const rr = (a, b) => a + rnd() * (b - a);
export const rpick = arr => arr[(rnd() * arr.length) | 0];

function hash(x, z) {
  let h = (x * 374761393 + z * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm(x, z, oct = 4) {
  let s = 0, amp = 1, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += vnoise(x * f, z * f) * amp; n += amp; amp *= 0.5; f *= 2.03; }
  return s / n;
}

// Merge many small shapes into one mesh with vertex colors (one draw call).
const _c = new THREE.Color();
export class Builder {
  constructor(withUV = false) { this.pos = []; this.nor = []; this.col = []; this.uv = withUV ? [] : null; }
  add(geo, matrix, color) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    _c.set(color);
    for (let i = 0; i < p.length; i++) { this.pos.push(p[i]); this.nor.push(n[i]); }
    for (let i = 0; i < p.length / 3; i++) this.col.push(_c.r, _c.g, _c.b);
    if (this.uv) { const u = g.attributes.uv ? g.attributes.uv.array : new Float32Array(p.length / 3 * 2); for (let i = 0; i < u.length; i++) this.uv.push(u[i]); }
    g.dispose();
    return this;
  }
  box(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
    return this.add(BOX, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(w, h, d)), color);
  }
  cyl(rt, rb, h, x, y, z, color, rx = 0, ry = 0, rz = 0, seg = 10) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    this.add(g, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(1, 1, 1)), color); g.dispose();
    return this;
  }
  sphere(r, x, y, z, color, sx = 1, sy = 1, sz = 1, seg = 10) {
    const g = new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.6 | 0));
    this.add(g, M.compose(V.set(x, y, z), Q.identity(), S.set(sx, sy, sz)), color); g.dispose();
    return this;
  }
  quad(a, b, c, d, color, uvs) { // four corners, counter clockwise when seen from front
    _c.set(color);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    for (const p of [a, b, c, a, c, d]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(_c.r, _c.g, _c.b); }
    if (this.uv) { const u = uvs || [0, 0, 1, 0, 1, 1, 0, 1]; const idx = [0, 1, 2, 0, 2, 3]; for (const i of idx) this.uv.push(u[i * 2], u[i * 2 + 1]); }
    return this;
  }
  get empty() { return this.pos.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
export const BOX = new THREE.BoxGeometry(1, 1, 1);
const M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3();
export function mat(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
}

export function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function emojiSprite(text, size = 3, bg = null) {
  const tex = canvasTex(128, 128, (g, w, h) => {
    if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); }
    g.font = '72px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 70);
  }, false);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false }));
  s.scale.set(size, size, size);
  return s;
}

// Segment-box overlap test in 2D (for line of sight).
export function segHitsBox(ax, az, bx, bz, b) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  const p = [-dx, dx, -dz, dz], q = [ax - b.x0, b.x1 - ax, az - b.z0, b.z1 - az];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; }
    else { const t = q[i] / p[i]; if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; } }
  }
  return true;
}

import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { clamp, lerp, smooth, fbm, vnoise, Builder, BOX, mat, canvasTex, srand, rnd, rr, rpick, angDiff, emojiSprite, segHitsBox } from './util.js';

// ---------- Island shape ----------
export const X0 = -660, Z0 = -660, CELL = 5, NX = 332, NZ = 264;
export const X1 = X0 + NX * CELL, Z1 = Z0 + NZ * CELL;
export const TOWN_Y = 3;
export const TX = [-250, -170, -90, -10, 70, 150];
export const TZ = [-40, 40, 120, 200, 280];
export const ROAD_HW = 6;
export const TOWN = { x0: TX[0] - ROAD_HW - 2, x1: TX[5] + ROAD_HW + 2, z0: TZ[0] - ROAD_HW - 2, z1: TZ[4] + ROAD_HW + 2 };
export const AIRPORT = { x0: -470, x1: -360, z0: -190, z1: 70 };
export const PEAK = { x: 130, z: -210, h: 125 };
export const SMALL = { x: 840, z: 120, r: 160 };
export const BRIDGE = { x0: 520, x1: 705, z: 120, hw: 7, top: 10 };

export function coastR(a) {
  return 540 + 30 * Math.sin(3 * a + 1) + 18 * Math.sin(7 * a + 2) + 12 * vnoise(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5);
}
export function ringR(a) { return 415 - 85 * Math.exp(-Math.pow(angDiff(a, Math.PI) / 0.55, 2)); }

function flatW(x, z, r, m) {
  const dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1);
  return 1 - smooth(0, m, Math.hypot(dx, dz));
}
function rawH(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x), c = coastR(a), t = c - r;
  let h;
  if (t < 0) h = Math.max(-16, t * 0.13);
  else {
    h = 3 * smooth(0, 70, t) + (fbm(x * 0.006, z * 0.006) * 0.5 + 0.5) * 16 * smooth(60, 220, t);
    h += fbm(x * 0.03, z * 0.03, 2) * 1.2 * smooth(30, 120, t);
  }
  // mountain
  const dm2 = (x - PEAK.x) ** 2 + (z - PEAK.z) ** 2;
  const mt = PEAK.h * Math.exp(-dm2 / (110 * 110));
  h += mt * (0.9 + 0.2 * fbm(x * 0.02, z * 0.02, 3)) * (t > -40 ? 1 : 0);
  // forest hill and lighthouse headland
  h += 22 * Math.exp(-((x + 300) ** 2 + (z + 280) ** 2) / (150 * 150));
  h += 14 * Math.exp(-((x + 55) ** 2 + (z + 500) ** 2) / (45 * 45));
  // flats
  const wt = flatW(x, z, { x0: TOWN.x0 - 8, x1: TOWN.x1 + 8, z0: TOWN.z0 - 8, z1: TOWN.z1 + 8 }, 50);
  h = lerp(h, TOWN_Y, wt);
  const wa = flatW(x, z, AIRPORT, 35);
  h = lerp(h, TOWN_Y, wa);
  // small island
  const r2 = Math.hypot(x - SMALL.x, z - SMALL.z), a2 = Math.atan2(z - SMALL.z, x - SMALL.x);
  const c2 = SMALL.r + 18 * Math.sin(3 * a2 + 0.5) + 10 * Math.sin(5 * a2 + 1);
  const t2 = c2 - r2;
  const h2 = t2 < 0 ? Math.max(-16, t2 * 0.13) : 3 * smooth(0, 45, t2) + 9 * smooth(50, 150, t2) * (0.6 + 0.4 * fbm(x * 0.02, z * 0.02));
  h = Math.max(h, h2);
  // the summit flat
  const ws = 1 - smooth(18, 40, Math.sqrt(dm2));
  h = lerp(h, 118, ws);
  return Math.max(h, -16);
}

const heights = new Float32Array((NX + 1) * (NZ + 1));
const roadD = new Float32Array((NX + 1) * (NZ + 1)).fill(1e9);
const roadT = new Float32Array((NX + 1) * (NZ + 1));
const roadHW = new Float32Array((NX + 1) * (NZ + 1));
const idx = (i, j) => j * (NX + 1) + i;

export function terrainH(x, z) {
  let fx = (x - X0) / CELL, fz = (z - Z0) / CELL;
  if (fx < 0 || fz < 0 || fx >= NX || fz >= NZ) return -16;
  const i = fx | 0, j = fz | 0; fx -= i; fz -= j;
  const ha = heights[idx(i, j)], hb = heights[idx(i + 1, j)], hc = heights[idx(i, j + 1)], hd = heights[idx(i + 1, j + 1)];
  if (fx + fz <= 1) return ha + (hb - ha) * fx + (hc - ha) * fz;
  return hd + (hc - hd) * (1 - fx) + (hb - hd) * (1 - fz);
}
export function isRoad(x, z, extra = 2) {
  const i = Math.round((x - X0) / CELL), j = Math.round((z - Z0) / CELL);
  if (i < 0 || j < 0 || i > NX || j > NZ) return false;
  const k = idx(i, j);
  return roadD[k] < roadHW[k] + extra;
}
export function inTown(x, z, m = 0) { return x > TOWN.x0 - m && x < TOWN.x1 + m && z > TOWN.z0 - m && z < TOWN.z1 + m; }

// ---------- Waves ----------
export function waveH(x, z, t = G.time) {
  return Math.sin(x * 0.045 + t * 1.1) * 0.22 + Math.sin(z * 0.06 + t * 1.4) * 0.18 + Math.sin((x + z) * 0.11 + t * 2.1) * 0.07;
}

// ---------- Colliders and platforms ----------
const HC = 20, hash = new Map();
const hkey = (i, j) => (i + 200) * 1000 + (j + 200);
export const colliders = [];
export function addCollider(c) {
  if (c.type === 'circle') { c.x0 = c.x - c.r; c.x1 = c.x + c.r; c.z0 = c.z - c.r; c.z1 = c.z + c.r; }
  colliders.push(c);
  for (let i = Math.floor(c.x0 / HC); i <= Math.floor(c.x1 / HC); i++)
    for (let j = Math.floor(c.z0 / HC); j <= Math.floor(c.z1 / HC); j++) {
      const k = hkey(i, j); let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(c);
    }
  return c;
}
const qset = new Set(), qout = [];
export function queryColliders(x, z, r) {
  qset.clear(); qout.length = 0;
  for (let i = Math.floor((x - r) / HC); i <= Math.floor((x + r) / HC); i++)
    for (let j = Math.floor((z - r) / HC); j <= Math.floor((z + r) / HC); j++) {
      const a = hash.get(hkey(i, j)); if (!a) continue;
      for (const c of a) if (!qset.has(c)) { qset.add(c); qout.push(c); }
    }
  return qout;
}
export const platforms = [];
function platH(p, x, z) {
  if (p.kind === 'rect') {
    if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) return -1e9;
    return typeof p.h === 'function' ? p.h(x, z) : p.h;
  }
  // ramp
  const dx = x - p.x, dz = z - p.z, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  const u = dx * s + dz * c, v = dx * c - dz * s;
  if (u < 0 || u > p.len || Math.abs(v) > p.w / 2) return -1e9;
  return p.base + (u / p.len) * p.h;
}
// Height of whatever you stand on at x,z. y is where you are now, so you do not snap up onto a bridge above you.
export function ground(x, z, y = 1e9) {
  let h = terrainH(x, z);
  for (const p of platforms) { const ph = platH(p, x, z); if (ph > h && ph <= y + 1.4) h = ph; }
  const cs = queryColliders(x, z, 0);
  for (const c of cs) {
    if (!c.roof) continue;
    if (c.type === 'box' && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1 && c.top > h && c.top <= y + 1.4) h = c.top;
    if (c.type === 'circle' && (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r && c.top > h && c.top <= y + 1.4) h = c.top;
  }
  return h;
}
export function onRamp(x, z) {
  for (const p of platforms) if (p.kind === 'ramp' && platH(p, x, z) > -1e8) return p;
  return null;
}
// Push a circle (x,z,r) at height y out of solid things. Returns hit info or null.
export function collide(pos, r, y, out) {
  let hit = null;
  const cs = queryColliders(pos.x, pos.z, r + 1);
  for (const c of cs) {
    if (y >= c.top - 0.3 || (c.bottom !== undefined && y + 1.5 < c.bottom)) continue;
    if (c.type === 'box') {
      const cx = clamp(pos.x, c.x0, c.x1), cz = clamp(pos.z, c.z0, c.z1);
      let dx = pos.x - cx, dz = pos.z - cz; const d = Math.hypot(dx, dz);
      if (d < r) {
        if (d < 1e-4) { // center inside the box: push out the short way
          const l = pos.x - c.x0, rr2 = c.x1 - pos.x, t = pos.z - c.z0, b = c.z1 - pos.z, m = Math.min(l, rr2, t, b);
          if (m === l) { dx = -1; dz = 0; pos.x = c.x0 - r; } else if (m === rr2) { dx = 1; dz = 0; pos.x = c.x1 + r; }
          else if (m === t) { dx = 0; dz = -1; pos.z = c.z0 - r; } else { dx = 0; dz = 1; pos.z = c.z1 + r; }
        } else { dx /= d; dz /= d; pos.x = cx + dx * r; pos.z = cz + dz * r; }
        hit = out || {}; hit.nx = dx; hit.nz = dz; hit.c = c;
      }
    } else {
      let dx = pos.x - c.x, dz = pos.z - c.z; const d = Math.hypot(dx, dz), rr2 = r + c.r;
      if (d < rr2 && d > 1e-4) { dx /= d; dz /= d; pos.x = c.x + dx * rr2; pos.z = c.z + dz * rr2; hit = out || {}; hit.nx = dx; hit.nz = dz; hit.c = c; }
    }
  }
  return hit;
}
export function lineOfSight(ax, az, bx, bz, y = 4) {
  const minx = Math.min(ax, bx), maxx = Math.max(ax, bx), minz = Math.min(az, bz), maxz = Math.max(az, bz);
  const cs = queryColliders((minx + maxx) / 2, (minz + maxz) / 2, Math.max(maxx - minx, maxz - minz) / 2 + 2);
  for (const c of cs) {
    if (c.type !== 'box' || c.top < y + 2 || !c.building) continue;
    if (segHitsBox(ax, az, bx, bz, c)) return false;
  }
  return true;
}

// ---------- Roads ----------
export const roads = []; // {pts:[{x,z,y}], hw, name}
function resample(pts, step, closed) {
  const out = [];
  const n = pts.length, segs = closed ? n : n - 1;
  for (let s = 0; s < segs; s++) {
    const a = pts[s], b = pts[(s + 1) % n];
    const L = Math.hypot(b.x - a.x, b.z - a.z), k = Math.max(1, Math.ceil(L / step));
    for (let i = 0; i < k; i++) out.push({ x: lerp(a.x, b.x, i / k), z: lerp(a.z, b.z, i / k), y: a.y !== undefined ? lerp(a.y, b.y, i / k) : undefined });
  }
  if (!closed) out.push({ ...pts[n - 1] });
  return out;
}
function smoothHeights(pts, win, closed, minY = 1.6) {
  const raw = pts.map(p => p.y !== undefined ? p.y : rawH(p.x, p.z));
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    if (pts[i].y !== undefined) { continue; }
    let s = 0, c = 0;
    for (let k = -win; k <= win; k++) {
      let j = i + k; if (closed) j = (j + n) % n; else if (j < 0 || j >= n) continue;
      s += raw[j]; c++;
    }
    pts[i].y = Math.max(minY, s / c);
  }
  return pts;
}
function addRoad(name, pts, closed, opts = {}) {
  let p = resample(pts, 4, closed);
  p = smoothHeights(p, opts.win || 8, closed);
  const r = { name, pts: p, closed, hw: opts.hw || ROAD_HW, rail: !!opts.rail };
  roads.push(r);
  return r;
}
function stampRoads() {
  for (const r of roads) {
    const R = r.hw + 16;
    for (const p of r.pts) {
      const i0 = Math.floor((p.x - R - X0) / CELL), i1 = Math.ceil((p.x + R - X0) / CELL);
      const j0 = Math.floor((p.z - R - Z0) / CELL), j1 = Math.ceil((p.z + R - Z0) / CELL);
      for (let j = Math.max(0, j0); j <= Math.min(NZ, j1); j++)
        for (let i = Math.max(0, i0); i <= Math.min(NX, i1); i++) {
          const x = X0 + i * CELL, z = Z0 + j * CELL, d = Math.hypot(x - p.x, z - p.z), k = idx(i, j);
          if (d < roadD[k]) { roadD[k] = d; roadT[k] = p.y; roadHW[k] = r.hw; }
        }
    }
  }
  for (let k = 0; k < heights.length; k++) {
    if (roadD[k] > 1e8) continue;
    const w = 1 - smooth(roadHW[k] + 2.5, roadHW[k] + 16, roadD[k]);
    heights[k] = lerp(heights[k], roadT[k], w);
  }
}

// ---------- Paths for cars and people ----------
export const paths = { traffic: [], peds: [], patrol: [] };
function makePath(pts, closed = true, opts = {}) {
  const p = resample(pts, 3, closed).map(q => ({ x: q.x, z: q.z }));
  const cum = [0];
  for (let i = 1; i <= p.length; i++) { const a = p[i - 1], b = p[i % p.length]; cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z)); }
  return { pts: p, cum, total: cum[p.length], town: !!opts.town, stops: [] };
}
export function pathAt(path, s, out) {
  s = ((s % path.total) + path.total) % path.total;
  const cum = path.cum; let lo = 0, hi = path.pts.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= s) lo = m; else hi = m - 1; }
  const a = path.pts[lo], b = path.pts[(lo + 1) % path.pts.length];
  const t = (s - cum[lo]) / Math.max(1e-6, cum[lo + 1] - cum[lo]);
  out.x = lerp(a.x, b.x, t); out.z = lerp(a.z, b.z, t);
  out.yaw = Math.atan2(b.x - a.x, b.z - a.z);
  return out;
}
export function nearestOnPath(path, x, z) {
  let best = 1e9, bs = 0;
  for (let i = 0; i < path.pts.length; i++) { const p = path.pts[i]; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bs = path.cum[i]; } }
  return { s: bs, d: Math.sqrt(best) };
}
function offsetLoop(pts, off) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    let fx = b.x - a.x, fz = b.z - a.z; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
    out.push({ x: pts[i].x - fz * off, z: pts[i].z + fx * off });
  }
  return out;
}
function roundedRect(x0, z0, x1, z1, rad = 9) {
  const pts = [];
  const corners = [[x1 - rad, z0 + rad, -Math.PI / 2], [x1 - rad, z1 - rad, 0], [x0 + rad, z1 - rad, Math.PI / 2], [x0 + rad, z0 + rad, Math.PI]];
  for (const [cx, cz, a0] of corners) for (let k = 0; k <= 4; k++) { const a = a0 + (k / 4) * Math.PI / 2; pts.push({ x: cx + Math.cos(a) * rad, z: cz + Math.sin(a) * rad }); }
  return pts; // clockwise on screen (x right, z down)
}

// ---------- Traffic lights ----------
export const intersections = [];
export function lightState(ix, axis) { // axis 'ns' or 'ew' -> 'g' 'y' 'r'
  const t = ((G.time + ix.off) % 14 + 14) % 14;
  if (axis === 'ns') return t < 6 ? 'g' : t < 7 ? 'y' : 'r';
  return t < 7.5 ? 'r' : t < 13 ? 'g' : 'y';
}
export function intersectionAt(x, z, r = 6.5) {
  if (!inTown(x, z, 4)) return null;
  for (const ix of intersections) if (Math.abs(ix.x - x) < r && Math.abs(ix.z - z) < r) return ix;
  return null;
}

// ---------- Points of interest ----------
export const POI = {};
export const icons = []; // for maps: {x,z,icon,color,label}
export const props = []; // knock-over things
export const chunked = []; // objects shown only when near
export const spinners = []; // things that rotate every frame
export let mapCanvas = null;
export const safeSpots = [];
export const ramps = [];
export const starSpots = [];
export const coinSpots = [];
export const parked = []; // {kind, x, z, yaw}

// ---------- Textures and materials ----------
let mats = {};
function makeMaterials() {
  const noise = canvasTex(256, 256, (g, w, h) => {
    const d = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, b = vnoise(x / 22, y / 22) * 14 + vnoise(x / 6 + 9, y / 6) * 8;
      const v = Math.max(150, Math.min(255, 218 + b + Math.random() * 34 - 17));
      d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    for (let k = 0; k < 900; k++) { const x = Math.random() * w, y = Math.random() * h, v = Math.random() < 0.5 ? 170 : 255; g.fillStyle = `rgba(${v},${v},${v},0.55)`; g.fillRect(x, y, 1, 2 + Math.random() * 3); }
    for (let k = 0; k < 120; k++) { g.fillStyle = 'rgba(120,120,120,0.35)'; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 0.8 + Math.random() * 1.4, 0, 7); g.fill(); }
  });
  const asphalt = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a4d52'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { const v = 60 + Math.random() * 40 | 0; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
  const road = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#45484d'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { const v = 55 + Math.random() * 40 | 0; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = '#eeeeee'; g.fillRect(5, 0, 4, h); g.fillRect(w - 9, 0, 4, h);
    g.fillStyle = '#f2c230'; g.fillRect(w / 2 - 3, 0, 6, h * 0.55);
  });
  const winTex = (brick) => canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    if (brick) {
      for (let y = 0; y < h; y += 8) for (let x = -((y / 8) % 2) * 8; x < w; x += 16) { const v = 225 + Math.random() * 30 | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 12})`; g.fillRect(x + 1, y + 1, 14, 6); }
      g.fillStyle = 'rgba(150,140,130,0.6)'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 1);
    } else {
      for (let k = 0; k < 400; k++) { const v = 215 + Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v},${v},0.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      g.fillStyle = 'rgba(160,160,160,0.7)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); g.fillRect(64, 0, 1, 22);
    }
    g.fillStyle = '#c9c9c9'; g.fillRect(0, 112, w, 16); g.fillStyle = '#e6e6e6'; g.fillRect(0, 112, w, 3);
    g.fillStyle = '#d0d0d0'; g.fillRect(16, 24, 96, 68);
    g.fillStyle = '#4f7193'; g.fillRect(20, 28, 88, 60);
    g.fillStyle = '#7fa3c8'; g.fillRect(20, 28, 40, 26); g.fillStyle = '#9dbbdb'; g.fillRect(24, 31, 12, 8);
    g.fillStyle = '#c8c8c8'; g.fillRect(62, 28, 4, 60); g.fillRect(20, 56, 88, 3);
    g.fillStyle = '#bdbdbd'; g.fillRect(14, 88, 100, 6);
  });
  const win = winTex(false), winB = winTex(true);
  const winLit = [];
  for (let v = 0; v < 2; v++) winLit.push(canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      if (Math.random() < 0.45) { g.fillStyle = ['#ffd27a', '#fff0b8', '#ffc060', '#bfe3ff'][Math.random() * 4 | 0]; g.fillRect(x * 64 + 10, y * 64 + 14, 44, 32); }
    }
  }));
  win.repeat.set(1, 1);
  const wall = (lit, map = win) => new THREE.MeshLambertMaterial({ map, vertexColors: true, emissive: 0xffe2b8, emissiveMap: lit, emissiveIntensity: 0 });
  // windows texture repeats per 4m x 3.6m; the lit map repeats every 4 windows
  mats = {
    noise, asphalt, road,
    terrain: new THREE.MeshLambertMaterial({ vertexColors: true, map: noise }),
    vc: new THREE.MeshLambertMaterial({ vertexColors: true }),
    car: G.lite ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x555555 }), // v7 shiny paint; envMap added by look7
    vcGlow: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffd590, emissiveIntensity: 0 }),
    road: new THREE.MeshPhongMaterial({ specular: 0x000000, shininess: 55, map: road, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    asphalt: new THREE.MeshPhongMaterial({ specular: 0x000000, shininess: 55, map: asphalt, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    paint: new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    wallA: wall(winLit[0]), wallB: wall(winLit[1], winB),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff2c0 }),
    glass: new THREE.MeshLambertMaterial({ color: 0x9cc6e6, emissive: 0x335577, emissiveIntensity: 0.2 }),
  };
  return mats;
}
export function getMats() { return mats; }
export function skyObjs() { return { sky, clouds, sun, hemi }; }
// v6.1 wind: instanced plants bend more the higher a vertex is above the plant's base
export const windU = { value: 0 };
const swayCache = new Map();
export function swayMat(base, amp) {
  const key = base.uuid + amp; if (swayCache.has(key)) return swayCache.get(key);
  const m = base.clone();
  m.onBeforeCompile = sh => {
    sh.uniforms.uWind = windU;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
      float sw = max(position.y, 0.0); vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
      float ph = uWind * 1.7 + ip.x * 0.071 + ip.y * 0.053;
      float gust = 0.7 + 0.3 * sin(uWind * 0.4 + ip.x * 0.01);
      transformed.x += sin(ph) * ${amp.toFixed(4)} * sw * sw * gust; transformed.z += sin(ph * 0.83 + 1.3) * ${(amp * 0.7).toFixed(4)} * sw * sw * gust;
      #endif`);
  };
  m.customProgramCacheKey = () => 'sway' + amp;
  swayCache.set(key, m); return m;
}
// A vertex-color material whose texture is laid out in world space (no UVs needed).
export function worldTexMat(tex, scale, extra = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex, ...extra });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWS = { value: scale };
    sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = 'uniform float uWS; varying vec3 vWP; varying vec3 vWN;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 an = abs(vWN); vec2 wuv = an.y > 0.6 ? vWP.xz : (an.x > an.z ? vWP.zy : vWP.xy);
      vec4 sampledDiffuseColor = texture2D(map, wuv * uWS); diffuseColor *= sampledDiffuseColor;`);
  };
  m.customProgramCacheKey = () => 'wtex' + scale;
  return m;
}
let _sideTex = null;
export function sidewalkTex() {
  if (_sideTex) return _sideTex;
  _sideTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 700; k++) { const v = 205 + Math.random() * 50 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = 'rgba(120,120,120,0.55)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(0, 63, w, 2); g.fillRect(63, 0, 2, h);
    g.strokeStyle = 'rgba(110,110,110,0.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(90, 70); g.lineTo(100, 84); g.lineTo(97, 100); g.stroke();
  });
  return _sideTex;
}
let _woodTex = null;
export function woodTex() {
  if (_woodTex) return _woodTex;
  _woodTex = canvasTex(128, 128, (g, w, h) => {
    for (let x = 0; x < w; x += 16) { const v = 200 + Math.random() * 40 | 0; g.fillStyle = `rgb(${v},${v - 20},${v - 45})`; g.fillRect(x, 0, 16, h); g.fillStyle = 'rgba(60,40,20,0.6)'; g.fillRect(x, 0, 1.5, h); }
    for (let k = 0; k < 60; k++) { g.strokeStyle = 'rgba(90,60,30,0.25)'; g.beginPath(); const x = Math.random() * w; g.moveTo(x, Math.random() * h); g.lineTo(x + Math.random() * 2, Math.random() * h); g.stroke(); }
    for (let k = 0; k < 8; k++) { g.fillStyle = 'rgba(50,30,15,0.7)'; g.fillRect((Math.random() * 8 | 0) * 16 + 7, Math.random() * h, 2, 2); }
  });
  return _woodTex;
}

// ---------- Build everything ----------
let water, sky, stars, sun, hemi, lampsMesh, lightBulbs = {}, beam, clouds, shadowTarget;
export function buildWorld(scene) {
  srand(20261208);
  makeMaterials();
  // heights
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) heights[idx(i, j)] = rawH(X0 + i * CELL, Z0 + j * CELL);
  defineRoads();
  stampRoads();
  buildTerrain(scene);
  buildWater(scene);
  buildSky(scene);
  buildRoadMeshes(scene);
  buildTown(scene);
  buildLandmarks(scene);
  buildNature(scene);
  buildProps(scene);
  definePaths();
  buildMap();
  return { sun, hemi };
}

function defineRoads() {
  // Ring road around the big island
  const ring = [];
  for (let d = 0; d < 360; d += 3) { const a = d * Math.PI / 180; const r = ringR(a); ring.push({ x: Math.cos(a) * r, z: Math.sin(a) * r }); }
  POI.ring = addRoad('Coast Road', ring, true, { win: 10 });
  // Town to ring connectors
  addRoad('North Road', [{ x: -10, z: TOWN.z0 }, { x: -10, z: -ringR(-Math.PI / 2) }], false);
  addRoad('South Road', [{ x: -10, z: TOWN.z1 }, { x: -10, z: ringR(Math.PI / 2) }], false);
  addRoad('West Road', [{ x: TOWN.x0, z: 120 }, { x: -ringR(Math.PI), z: 120 }], false);
  addRoad('Bridge Road', [{ x: TOWN.x1, z: 120 }, { x: BRIDGE.x0 + 4, z: 120 }], false);
  // Lighthouse lane
  addRoad('Lighthouse Lane', [{ x: 0, z: -ringR(-Math.PI / 2) }, { x: -30, z: -455 }, { x: -48, z: -478 }], false, { hw: 4.5 });
  // Docks lane
  const da = 2.25, dr = ringR(da), dc = coastR(da);
  POI.dockA = da;
  addRoad('Harbor Lane', [{ x: Math.cos(da) * dr, z: Math.sin(da) * dr }, { x: Math.cos(da) * (dc - 12), z: Math.sin(da) * (dc - 12) }], false, { hw: 5 });
  // Airport access
  addRoad('Airport Way', [{ x: -ringR(Math.PI), z: -60 }, { x: AIRPORT.x1 - 2, z: -60 }], false, { hw: 5 });
  // Mountain road: winding spiral to the top
  const sx = 120, sz = TOWN.z0 - 2;
  const mpts = [{ x: TX[4] + 4, z: TOWN.z0 }, { x: sx, z: sz - 10 }];
  const r0 = Math.hypot(sx - PEAK.x, sz - 10 - PEAK.z), th0 = Math.atan2(sz - 10 - PEAK.z, sx - PEAK.x);
  const turns = 1.6, N = 220;
  for (let i = 1; i <= N; i++) {
    const f = i / N, th = th0 + f * turns * Math.PI * 2, r = lerp(r0, 24, Math.pow(f, 0.85));
    mpts.push({ x: PEAK.x + Math.cos(th) * r, z: PEAK.z + Math.sin(th) * r });
  }
  const mr = addRoad('Mountain Road', mpts, false, { hw: 5, rail: true, win: 3 });
  // force a steady climb so it never cuts strange steps
  const startY = TOWN_Y, endY = 118; let L = 0; const cumL = [0];
  for (let i = 1; i < mr.pts.length; i++) { L += Math.hypot(mr.pts[i].x - mr.pts[i - 1].x, mr.pts[i].z - mr.pts[i - 1].z); cumL.push(L); }
  mr.pts.forEach((p, i) => { const f = cumL[i] / L; p.y = lerp(startY, endY, smooth(0, 1, f) * 0.25 + f * 0.75); });
  POI.summit = { x: PEAK.x, z: PEAK.z, y: 118 };
  // Small island road
  const sp = [];
  for (let d = 0; d < 360; d += 6) { const a = d * Math.PI / 180; sp.push({ x: SMALL.x + Math.cos(a) * 85, z: SMALL.z + Math.sin(a) * 85 }); }
  addRoad('Sunset Loop', sp, true, { hw: 5 });
  addRoad('Island Link', [{ x: BRIDGE.x1 - 4, z: 120 }, { x: SMALL.x - 85, z: 120 }], false, { hw: 6 });
}

function buildTerrain(scene) {
  const CH = 40;
  const col = new THREE.Color();
  for (let cj = 0; cj < NZ; cj += CH) for (let ci = 0; ci < NX; ci += CH) {
    const ni = Math.min(CH, NX - ci), nj = Math.min(CH, NZ - cj);
    const pos = [], cols = [], uvs = [], index = [];
    let any = false;
    for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
      const gi = ci + i, gj = cj + j, x = X0 + gi * CELL, z = Z0 + gj * CELL, h = heights[idx(gi, gj)];
      if (h > -15) any = true;
      pos.push(x, h, z); uvs.push(x / 9, z / 9);
      const hx = heights[idx(Math.min(NX, gi + 1), gj)] - heights[idx(Math.max(0, gi - 1), gj)];
      const hz = heights[idx(gi, Math.min(NZ, gj + 1))] - heights[idx(gi, Math.max(0, gj - 1))];
      const slope = Math.hypot(hx, hz) / (2 * CELL);
      const n = fbm(x * 0.05, z * 0.05, 2);
      const forest = Math.exp(-((x + 300) ** 2 + (z + 280) ** 2) / (190 * 190));
      if (h < -0.4) col.setRGB(0.78 + h * 0.012, 0.72 + h * 0.008, 0.52 + h * 0.002);
      else if (h < 2.4 && !inTown(x, z, 10)) col.setRGB(0.93 + n * 0.03, 0.85 + n * 0.03, 0.62 + n * 0.03);
      else {
        col.setRGB(0.36 + n * 0.06, 0.64 + n * 0.07, 0.27 + n * 0.04);
        if (forest > 0.3) col.lerp(new THREE.Color(0.24, 0.47, 0.22), smooth(0.3, 0.7, forest));
        if (slope > 0.45) col.lerp(new THREE.Color(0.52, 0.5, 0.46), smooth(0.45, 0.9, slope));
        if (h > 90) col.lerp(new THREE.Color(0.75, 0.74, 0.7), smooth(90, 115, h));
        if (h > 98) col.lerp(new THREE.Color(0.95, 0.97, 1.0), smooth(98, 110, h + n * 6) * (slope > 0.9 ? 0.6 : 1));
      }
      const rk = idx(gi, gj);
      if (roadD[rk] < roadHW[rk] + 4) col.lerp(new THREE.Color(0.48, 0.44, 0.38), 0.75);
      if (inTown(x, z, -2)) col.setRGB(0.55, 0.55, 0.52);
      cols.push(col.r, col.g, col.b);
    }
    if (!any) continue;
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      const a = j * (ni + 1) + i, b = a + 1, c = a + ni + 1, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats.terrain); m.receiveShadow = true; m.matrixAutoUpdate = false;
    scene.add(m);
  }
  // sea floor far away
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x5f8a86 }));
  floor.position.y = -16.2; scene.add(floor);
}

function buildWater(scene) {
  const geo = new THREE.PlaneGeometry(2600, 2600, G.lite ? 70 : 130, G.lite ? 70 : 130).rotateX(-Math.PI / 2);
  const m = new THREE.MeshPhongMaterial({ color: 0x1f8fb0, specular: 0x4a6a78, shininess: 60, transparent: true, opacity: 0.82, depthWrite: true });
  m.userData.time = { value: 0 }; m.userData.sky = { value: new THREE.Color(0.7, 0.85, 1) }; m.userData.day = { value: 1 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = m.userData.time;
    sh.vertexShader = 'uniform float uTime;\nfloat wv(vec2 p){return sin(p.x*0.045+uTime*1.1)*0.22+sin(p.y*0.06+uTime*1.4)*0.18+sin((p.x+p.y)*0.11+uTime*2.1)*0.07+sin((p.x*0.7-p.y)*0.21+uTime*2.9)*0.035;}\nvarying vec2 vWp;\n' + sh.vertexShader;
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', `
      vec2 wp0 = (modelMatrix * vec4(position,1.0)).xz;
      float e = 1.0;
      vec3 objectNormal = normalize(vec3(-(wv(wp0+vec2(e,0.0))-wv(wp0-vec2(e,0.0)))/(2.0*e), 1.0, -(wv(wp0+vec2(0.0,e))-wv(wp0-vec2(0.0,e)))/(2.0*e)));
      #ifdef USE_TANGENT
      vec3 objectTangent = vec3( tangent.xyz );
      #endif`);
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position); transformed.y += wv(wp0); vWp = wp0;`);
    sh.uniforms.uSky = m.userData.sky; sh.uniforms.uDay = m.userData.day;
    sh.fragmentShader = 'uniform float uTime; uniform vec3 uSky; uniform float uDay; varying vec2 vWp;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
      outgoingLight = mix(outgoingLight, uSky, clamp(fr * 0.75, 0.0, 0.7));
      float sp = pow(max(sin(vWp.x * 1.3 + uTime * 2.7) * sin(vWp.y * 1.7 - uTime * 2.1) * sin((vWp.x - vWp.y) * 0.9 + uTime), 0.0), 18.0);
      outgoingLight += vec3(1.0, 0.97, 0.85) * sp * 0.9 * uDay;
      #include <opaque_fragment>`);
  };
  water = new THREE.Mesh(geo, m); water.renderOrder = 1;
  scene.add(water);
}

function buildSky(scene) {
  const geo = new THREE.SphereGeometry(1800, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x3a8fe0) }, hor: { value: new THREE.Color(0xbfe6ff) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(0xfff3c4) }, uTime: { value: 0 }, dusk: { value: 0 }, nightK: { value: 0 }, uRain: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float uTime; uniform float dusk; uniform float nightK; uniform float uRain; varying vec3 vP;
      float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hs(i), hs(i+vec2(1.0,0.0)), f.x), mix(hs(i+vec2(0.0,1.0)), hs(i+vec2(1.0,1.0)), f.x), f.y); }
      float fb(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a*ns(p); p *= 2.03; a *= 0.5; } return v; }
      void main(){ float h = max(vP.y,0.0); vec3 c = mix(hor, top, pow(h,0.55)); if (vP.y<0.0) c = hor*0.9;
      vec3 sd = normalize(sunDir); float s = max(dot(vP, sd),0.0);
      // sunrise / sunset glow: a warm band on the horizon, strongest toward the sun
      float az = max(dot(normalize(vec3(vP.x, 0.0, vP.z) + 1e-4), normalize(vec3(sd.x, 0.0, sd.z) + 1e-4)), 0.0);
      c += vec3(1.0, 0.42, 0.18) * dusk * exp(-h * 6.0) * (0.25 + 0.75 * pow(az, 3.0)) + vec3(0.85, 0.35, 0.65) * dusk * exp(-h * 2.5) * 0.12;
      c += sunCol*pow(s,900.0)*2.5 + sunCol*pow(s,12.0)*0.25;
      // drifting cloud layer
      if (vP.y > 0.015) {
        vec2 uv = vP.xz / (vP.y + 0.1) * 1.4 + vec2(uTime * 0.006, uTime * 0.003);
        float n = fb(uv); float cov = smoothstep(0.52 - 0.34 * uRain, 0.8 - 0.28 * uRain, n) * smoothstep(0.015, 0.16, vP.y);
        vec3 cc = mix(vec3(1.0), vec3(1.0, 0.68, 0.5), dusk) * mix(1.0, 0.2, nightK) + sunCol * pow(s, 5.0) * 0.5;
        cc *= 0.82 + 0.18 * smoothstep(0.55, 0.9, n); cc *= 1.0 - 0.5 * uRain;
        c = mix(c, cc, cov * (0.8 + 0.2 * uRain));
      }
      gl_FragColor = vec4(c,1.0); }`,
  });
  sky = new THREE.Mesh(geo, m); sky.renderOrder = -1; scene.add(sky);
  const sp = [];
  for (let i = 0; i < 900; i++) { const a = Math.random() * Math.PI * 2, y = Math.random() * 0.9 + 0.08, r = Math.sqrt(1 - y * y); sp.push(Math.cos(a) * r * 1700, y * 1700, Math.sin(a) * r * 1700); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);
  // clouds
  const b = new Builder();
  // v7: big puffy cumulus clouds, flat grey-ish bottoms and bright tops
  let cs = 9127; const rr = (a, b) => { cs = (cs * 16807) % 2147483647; return a + (b - a) * (cs / 2147483647); }; // own rng: keeps the town layout seed untouched
  for (let i = 0; i < (G.lite ? 22 : 34); i++) {
    const cx = rr(-1300, 1300), cz = rr(-1300, 1300), cy = rr(150, 230), sz = rr(0.8, 1.5);
    for (let k = 0; k < 12; k++) { const t = k / 12, rad = rr(16, 30) * sz * (1 - t * 0.35); b.sphere(rad, cx + rr(-55, 55) * sz, cy + t * 30 * sz, cz + rr(-30, 30) * sz, t < 0.3 ? '#dfe5ee' : t < 0.6 ? '#f2f5f9' : '#ffffff', 1.25, 0.8, 1, G.lite ? 7 : 10); }
    b.sphere(46 * sz, cx, cy - 4, cz, '#d8dfe9', 1.6, 0.25, 1, 10);
  }
  clouds = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92, emissive: 0xffffff, emissiveIntensity: 0.35 }));
  clouds.material.transparent = false; clouds.material.opacity = 1;
  scene.add(clouds);
  sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
  hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6b7a4a, 1.0);
  scene.add(sun, hemi);
  shadowTarget = new THREE.Object3D(); scene.add(shadowTarget); sun.target = shadowTarget;
  sun.castShadow = true;
  if (!G.lite) {
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3;
    const s = sun.shadow.camera; s.left = -80; s.right = 80; s.top = 80; s.bottom = -80; s.near = 1; s.far = 450;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  } else {
    // phones: one small, cheap shadow map close to the player
    sun.shadow.mapSize.set(1024, 1024);
    const s = sun.shadow.camera; s.left = -32; s.right = 32; s.top = 32; s.bottom = -32; s.near = 1; s.far = 400;
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.8;
  }
  scene.fog = new THREE.Fog(0xbfe6ff, G.lite ? 140 : 200, G.lite ? 640 : 1100);
}

function ribbon(pts, hw, closed, yOff, uScale = 1) {
  const pos = [], uv = [], index = [];
  const n = pts.length; let L = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const pa = closed || i > 0 ? a : pts[i], pb = closed || i < n - 1 ? b : pts[i];
    let fx = pb.x - pa.x, fz = pb.z - pa.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    const rx = -fz, rz = fx;
    if (i > 0) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    for (const s of [-1, 1]) {
      const x = pts[i].x + rx * hw * s, z = pts[i].z + rz * hw * s;
      const y = Math.max(terrainH(x, z), pts[i].y - 0.5) + yOff;
      pos.push(x, y, z); uv.push(s < 0 ? 0 : uScale, L / 12);
    }
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) { const a = i * 2, b = ((i + 1) % n) * 2; index.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

function buildRoadMeshes(scene) {
  const rails = new Builder();
  for (const r of roads) {
    // ground under the road follows the stamped terrain
    const pts = r.pts;
    const m = new THREE.Mesh(ribbon(pts, r.hw, r.closed, r.name === 'Coast Road' ? 0.14 : 0.12), mats.road);
    m.receiveShadow = true; scene.add(m);
    if (r.rail) {
      for (let i = 0; i < pts.length; i += 2) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let fx = b.x - a.x, fz = b.z - a.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
        const ox = -fz, oz = fx;
        // rail on the downhill side
        const hl = terrainH(pts[i].x + ox * (r.hw + 3), pts[i].z + oz * (r.hw + 3)), hr = terrainH(pts[i].x - ox * (r.hw + 3), pts[i].z - oz * (r.hw + 3));
        const s = hl < hr ? 1 : -1;
        const x = pts[i].x + ox * (r.hw + 0.8) * s, z = pts[i].z + oz * (r.hw + 0.8) * s, y = terrainH(x, z);
        rails.box(0.25, 1.0, 0.25, x, y + 0.5, z, '#d9d9d9');
        rails.box(0.12, 0.3, 8.2, x, y + 0.85, z, '#f0f0f0', 0, Math.atan2(fx, fz), 0);
      }
    }
  }
  const rm = new THREE.Mesh(rails.build(), mats.vc); scene.add(rm);
}

// ---------- Town ----------
function buildTown(scene) {
  // asphalt sheet for every street
  const asph = new THREE.Mesh(new THREE.PlaneGeometry(TOWN.x1 - TOWN.x0, TOWN.z1 - TOWN.z0).rotateX(-Math.PI / 2), mats.asphalt);
  asph.geometry.attributes.uv.array.forEach((v, i, arr) => { arr[i] = v * ((i % 2 === 0) ? (TOWN.x1 - TOWN.x0) / 14 : (TOWN.z1 - TOWN.z0) / 14); });
  asph.position.set((TOWN.x0 + TOWN.x1) / 2, TOWN_Y + 0.04, (TOWN.z0 + TOWN.z1) / 2); asph.receiveShadow = true; scene.add(asph);
  const paint = new Builder();
  const side = new Builder();
  const det = new Builder();
  const glow = new Builder();
  const wallsA = new Builder(true), wallsB = new Builder(true);
  const Y = TOWN_Y;
  // markings
  for (const x of TX) for (let k = 0; k < TZ.length - 1; k++) {
    for (let z = TZ[k] + 10; z < TZ[k + 1] - 10; z += 6) paint.box(0.25, 0.02, 3, x, Y + 0.06, z + 1.5, '#f2c230');
  }
  for (const z of TZ) for (let k = 0; k < TX.length - 1; k++) {
    for (let x = TX[k] + 10; x < TX[k + 1] - 10; x += 6) paint.box(3, 0.02, 0.25, x + 1.5, Y + 0.06, z, '#f2c230');
  }
  // crosswalks
  for (const x of TX) for (const z of TZ) {
    for (let s = -4.5; s <= 4.5; s += 1.5) {
      paint.box(0.8, 0.02, 2.4, x + s, Y + 0.06, z - 8, '#f4f4f4'); paint.box(0.8, 0.02, 2.4, x + s, Y + 0.06, z + 8, '#f4f4f4');
      paint.box(2.4, 0.02, 0.8, x - 8, Y + 0.06, z + s, '#f4f4f4'); paint.box(2.4, 0.02, 0.8, x + 8, Y + 0.06, z + s, '#f4f4f4');
    }
  }
  // intersections + lights
  const poleB = new Builder();
  let n = 0;
  for (let i = 0; i < TX.length; i++) for (let j = 0; j < TZ.length; j++) {
    const ix = { x: TX[i], z: TZ[j], i, j, off: (i * 3 + j * 5) % 14, n: n++ };
    intersections.push(ix);
    // pole for north-south traffic at the NE corner, for east-west at the SW corner
    for (const [px, pz, arm] of [[ix.x + 7, ix.z - 7, 'ns'], [ix.x - 7, ix.z + 7, 'ew']]) {
      poleB.cyl(0.15, 0.18, 5.5, px, Y + 2.75, pz, '#2f3338');
      if (arm === 'ns') poleB.box(0.18, 0.18, 4, px - 2, Y + 5.3, pz, '#2f3338', 0, Math.PI / 2, 0);
      else poleB.box(0.18, 0.18, 4, px + 2, Y + 5.3, pz, '#2f3338', 0, Math.PI / 2, 0);
      const hx = arm === 'ns' ? px - 3.8 : px + 3.8;
      poleB.box(0.5, 1.4, 0.5, hx, Y + 4.8, pz, '#1d2024');
    }
  }
  const bulbGeo = new THREE.SphereGeometry(0.3, 8, 6);
  for (const axis of ['ns', 'ew']) {
    const im = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), intersections.length);
    intersections.forEach((ix, k) => {
      const px = axis === 'ns' ? ix.x + 3.2 : ix.x - 3.2, pz = axis === 'ns' ? ix.z - 7 : ix.z + 7;
      im.setMatrixAt(k, mat(px, Y + 4.8, pz, 0, 1.1, 1.1, 1.1)); im.setColorAt(k, new THREE.Color(0x33ff66));
    });
    scene.add(im); lightBulbs[axis] = im;
  }
  scene.add(new THREE.Mesh(poleB.build(), mats.vc));

  // blocks
  const palette = ['#c8735a', '#b5604a', '#d99a7a', '#a8573f', '#e2c4a2', '#d6b48e', '#efe1cb', '#bf7d5f', '#cf8a68', '#dcccb0', '#b86a50', '#e8d6bc'];
  const roofPal = ['#6d6d6d', '#8a7f72', '#5b6470', '#7b5e57', '#4f5b66'];
  const lampPos = [];
  const treesTown = [];
  let tallest = null;
  for (let i = 0; i < TX.length - 1; i++) for (let j = 0; j < TZ.length - 1; j++) {
    const bx0 = TX[i] + ROAD_HW, bx1 = TX[i + 1] - ROAD_HW, bz0 = TZ[j] + ROAD_HW, bz1 = TZ[j + 1] - ROAD_HW;
    const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
    // sidewalk slab and curb
    side.box(bx1 - bx0, 0.3, bz1 - bz0, cx, Y + 0.15, cz, '#b9b6ae');
    side.box(bx1 - bx0 - 0.6, 0.02, 0.15, cx, Y + 0.31, bz0 + 3, '#a19e96');
    // street lamps & trees along sidewalk
    for (let t = 6; t < bx1 - bx0 - 4; t += 22) { lampPos.push([bx0 + t, bz0 + 1.2, 0], [bx0 + t + 11, bz1 - 1.2, Math.PI]); }
    for (let t = 6; t < bz1 - bz0 - 4; t += 22) { lampPos.push([bx0 + 1.2, bz0 + t + 11, Math.PI / 2], [bx1 - 1.2, bz0 + t, -Math.PI / 2]); }
    for (let t = 14; t < bx1 - bx0 - 6; t += 22) { treesTown.push([bx0 + t, bz0 + 1.5], [bx0 + t - 6, bz1 - 1.5]); }
    const key = `${i},${j}`;
    if (key === '1,2') { buildPlaza(cx, cz, bx0, bx1, bz0, bz1, side, det, treesTown); continue; }
    if (key === '0,0') { buildParking(cx, cz, bx0, bx1, bz0, bz1, side, det); continue; }
    if (key in SKY) { buildSkyscraper(SKY[key], bx0, bx1, bz0, bz1, det, glow, wallsA, wallsB, treesTown); continue; }
    if (key === '2,1') { buildDealer(cx, cz, bx0, bx1, bz0, bz1, side, det, glow, wallsA); continue; }
    // lots
    const inner = { x0: bx0 + 3.5, x1: bx1 - 3.5, z0: bz0 + 3.5, z1: bz1 - 3.5 };
    const nx = rpick([1, 2, 2, 3]), nz = rpick([1, 2, 2]);
    const lw = (inner.x1 - inner.x0) / nx, ld = (inner.z1 - inner.z0) / nz;
    const dd = Math.hypot(cx + 50, cz - 40);
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const special = (key === '3,1' && a === 0 && b === 0) ? 'bank' : (key === '4,3' && a === 0 && b === 0) ? 'police' : (key === '1,3' && a === 0 && b === 0) ? 'pizza' : null;
      const x0 = inner.x0 + a * lw + 1.2, x1 = inner.x0 + (a + 1) * lw - 1.2, z0 = inner.z0 + b * ld + 1.2, z1 = inner.z0 + (b + 1) * ld - 1.2;
      let h = rr(9, 20) + (dd < 170 ? rr(0, 1) * 85 * Math.exp(-(dd * dd) / (110 * 110)) : 0);
      h = Math.round(h / 3.6) * 3.6 + 0.4;
      if (special === 'bank') { buildBank(x0, x1, z0, z1, det, glow); continue; }
      if (special === 'police') { buildStation(x0, x1, z0, z1, det, glow, wallsA); continue; }
      if (special === 'pizza') { h = 7.6; }
      const wb = rnd() < 0.5 ? wallsA : wallsB;
      const colr = rpick(palette);
      addBuilding(wb, det, x0, x1, z0, z1, h, colr, rpick(roofPal));
      lots.push({ x0, x1, z0, z1, h, y0: Y, color: colr, bx0, bx1, bz0, bz1, pizza: special === 'pizza' });
      if (special === 'pizza') { POI.pizza = { x: (x0 + x1) / 2, z: z1 + 7 }; signBoard(det, (x0 + x1) / 2, Y + 8.6, z1 + 0.2, 10, '#e63946'); }
      if (!tallest || h > tallest.h) tallest = { x0, x1, z0, z1, h };
    }
  }
  // helipad on the tallest tower
  if (tallest) {
    const cx = (tallest.x0 + tallest.x1) / 2, cz = (tallest.z0 + tallest.z1) / 2, y = Y + tallest.h;
    det.cyl(6, 6, 0.3, cx, y + 0.15, cz, '#3b3f45', 0, 0, 0, 20);
    paint.box(0.8, 0.05, 5, cx - 1.5, y + 0.33, cz, '#ffffff'); paint.box(0.8, 0.05, 5, cx + 1.5, y + 0.33, cz, '#ffffff'); paint.box(2.2, 0.05, 0.8, cx, y + 0.33, cz, '#ffffff');
    POI.roofPad = { x: cx, z: cz, y: y + 0.3 };
    starSpots.push({ x: cx + 4, y: y + 1.6, z: cz + 4, id: 'roof' });
  }
  // street lamps (instanced)
  const poleG = new THREE.CylinderGeometry(0.1, 0.14, 6, 6).translate(0, 3, 0);
  const headG = new THREE.BoxGeometry(0.5, 0.25, 1.2).translate(0, 6, 0.5);
  const poles = new THREE.InstancedMesh(poleG, new THREE.MeshLambertMaterial({ color: 0x3a3f46 }), lampPos.length);
  lampsMesh = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial({ color: 0xdddddd, emissive: 0xffc070, emissiveIntensity: 0 }), lampPos.length);
  lampPos.forEach(([x, z, r], k) => { const m = mat(x, Y + 0.3, z, r); poles.setMatrixAt(k, m); lampsMesh.setMatrixAt(k, m); });
  scene.add(poles, lampsMesh);
  POI.lampPos = lampPos;
  townTrees = treesTown;

  const paintM = new THREE.Mesh(paint.build(), mats.paint); scene.add(paintM);
  const sideM = new THREE.Mesh(side.build(), worldTexMat(sidewalkTex(), 1 / 3)); sideM.receiveShadow = true; scene.add(sideM);
  const detM = new THREE.Mesh(det.build(), mats.vc); detM.castShadow = !G.lite; detM.receiveShadow = true; scene.add(detM);
  if (!glow.empty) { scene.add(new THREE.Mesh(glow.build(), mats.vcGlow)); }
  for (const [wb, m] of [[wallsA, mats.wallA], [wallsB, mats.wallB]]) {
    const mesh = new THREE.Mesh(wb.build(), m); mesh.castShadow = !G.lite; mesh.receiveShadow = true; scene.add(mesh);
  }
}
export let townTrees = [];
export const lots = [];
export const houseSpots = [];

function signBoard(b, x, y, z, w, color) {
  b.box(w, 1.6, 0.3, x, y, z, color);
  b.box(w - 0.6, 0.25, 0.32, x, y - 0.4, z, '#ffffff');
}

function addBuilding(wb, det, x0, x1, z0, z1, h, color, roof, y0 = TOWN_Y) {
  const V3 = THREE.Vector3, top = y0 + h;
  const w = x1 - x0, d = z1 - z0, us = 4, vs = 3.6;
  // four walls with window uvs
  const faces = [
    [new V3(x0, y0, z1), new V3(x1, y0, z1), new V3(x1, top, z1), new V3(x0, top, z1), w],
    [new V3(x1, y0, z0), new V3(x0, y0, z0), new V3(x0, top, z0), new V3(x1, top, z0), w],
    [new V3(x1, y0, z1), new V3(x1, y0, z0), new V3(x1, top, z0), new V3(x1, top, z1), d],
    [new V3(x0, y0, z0), new V3(x0, y0, z1), new V3(x0, top, z1), new V3(x0, top, z0), d],
  ];
  for (const [a, b, c, e, len] of faces) {
    const u = Math.max(1, Math.round(len / us)), v = h / vs;
    wb.quad(a, b, c, e, color, [0, 0, u, 0, u, v, 0, v]);
  }
  det.box(w, 0.4, d, (x0 + x1) / 2, top + 0.2, (z0 + z1) / 2, roof);
  det.box(w + 0.4, 0.6, 0.4, (x0 + x1) / 2, top + 0.3, z0, '#9e9e9e'); det.box(w + 0.4, 0.6, 0.4, (x0 + x1) / 2, top + 0.3, z1, '#9e9e9e');
  det.box(0.4, 0.6, d, x0, top + 0.3, (z0 + z1) / 2, '#9e9e9e'); det.box(0.4, 0.6, d, x1, top + 0.3, (z0 + z1) / 2, '#9e9e9e');
  // roof stuff
  const k = 1 + (rnd() * 3 | 0);
  for (let i = 0; i < k; i++) det.box(rr(1.5, 3), rr(1, 1.8), rr(1.5, 3), rr(x0 + 2, x1 - 2), top + 0.9, rr(z0 + 2, z1 - 2), '#b0b4b8');
  if (h > 30 && rnd() < 0.6) { const ax = rr(x0 + 3, x1 - 3), az = rr(z0 + 3, z1 - 3); det.cyl(0.08, 0.12, 8, ax, top + 4.4, az, '#cccccc'); det.sphere(0.3, ax, top + 8.5, az, '#ff3b30'); }
  if (h < 25 && rnd() < 0.35) { const tx = rr(x0 + 3, x1 - 3), tz = rr(z0 + 3, z1 - 3); det.cyl(1.4, 1.4, 2.4, tx, top + 2.6, tz, '#8d6e63'); det.cyl(1.5, 0.1, 0.8, tx, top + 4.2, tz, '#6d4c41'); for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) det.box(0.15, 1.4, 0.15, tx + ox, top + 0.9, tz + oz, '#5d4037'); }
  // shop awnings on the ground floor
  const ac = rpick(['#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#8e44ad', '#2ecc71']);
  if (rnd() < 0.7) det.box(w * 0.8, 0.2, 1.6, (x0 + x1) / 2, y0 + 3.2, z1 + 0.8, ac, -0.25, 0, 0);
  if (rnd() < 0.5) det.box(w * 0.8, 0.2, 1.6, (x0 + x1) / 2, y0 + 3.2, z0 - 0.8, ac, 0.25, 0, 0);
  det.box(2, 2.6, 0.12, (x0 + x1) / 2, y0 + 1.3, z1 + 0.05, '#5a3d2b');
  addCollider({ type: 'box', x0, x1, z0, z1, top, roof: true, building: true });
}

function buildBank(x0, x1, z0, z1, det, glow) {
  const Y = TOWN_Y, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = 12;
  det.box(x1 - x0, 1, z1 - z0, cx, Y + 0.5, cz, '#e0dccf');
  det.box(x1 - x0 - 2, h, z1 - z0 - 4, cx, Y + 1 + h / 2, cz - 1, '#f3efe2');
  det.box(x1 - x0, 1.2, z1 - z0, cx, Y + h + 1.6, cz, '#d8d2c0');
  // columns at the front
  for (let x = x0 + 2; x <= x1 - 2; x += 3.2) det.cyl(0.6, 0.7, h, x, Y + 1 + h / 2, z1 - 1.2, '#ffffff');
  // pediment
  det.box(x1 - x0 + 0.6, 2.4, 1.5, cx, Y + h + 3, z1 - 1, '#efe9d8');
  glow.box(10, 1.6, 0.3, cx, Y + h + 3, z1 - 0.15, '#2e7d32');
  det.box(9.4, 0.5, 0.35, cx, Y + h + 3, z1 - 0.1, '#ffd54f');
  det.box(4, 5, 0.2, cx, Y + 3.5, z1 - 3 + 0.1, '#5d4037');
  addCollider({ type: 'box', x0: x0 + 1, x1: x1 - 1, z0: z0 + 1, z1: z1 - 3, top: Y + h + 2.2, roof: true, building: true });
  POI.bank = { x: cx, z: z1 + 4, name: 'Island Bank' };
}
function buildStation(x0, x1, z0, z1, det, glow, wb) {
  const Y = TOWN_Y, cx = (x0 + x1) / 2;
  addBuilding(wb, det, x0, x1, z0, z1, 11, '#dfe7f2', '#33475b');
  det.box(x1 - x0, 1.6, 0.4, cx, Y + 9.5, z1 + 0.25, '#1d3557');
  glow.box(8, 0.7, 0.45, cx, Y + 9.5, z1 + 0.3, '#ffffff');
  POI.station = { x: cx, z: z1 + 8 };
  POI.stationLot = { x0, x1, z0, z1 };
}
function buildPlaza(cx, cz, bx0, bx1, bz0, bz1, side, det, trees) {
  const Y = TOWN_Y;
  side.box(bx1 - bx0 - 7, 0.32, bz1 - bz0 - 7, cx, Y + 0.16, cz, '#6fae4a');
  lawns.push({ x0: bx0 + 3.5, x1: bx1 - 3.5, z0: bz0 + 3.5, z1: bz1 - 3.5, y: Y + 0.32, plaza: { cx, cz } });
  side.box(bx1 - bx0 - 7, 0.34, 5, cx, Y + 0.17, cz, '#d7cbb3'); side.box(5, 0.34, bz1 - bz0 - 7, cx, Y + 0.17, cz, '#d7cbb3');
  side.cyl(9, 9, 0.36, cx, Y + 0.18, cz, '#d7cbb3', 0, 0, 0, 24);
  det.cyl(6, 6.4, 0.9, cx, Y + 0.6, cz, '#b0bec5', 0, 0, 0, 24);
  det.cyl(5.4, 5.4, 0.2, cx, Y + 1.0, cz, '#4fc3f7', 0, 0, 0, 24);
  det.cyl(0.7, 1, 3, cx, Y + 2, cz, '#cfd8dc'); det.cyl(2, 1, 0.5, cx, Y + 3.5, cz, '#b0bec5');
  det.sphere(0.9, cx, Y + 4.2, cz, '#4fc3f7', 1, 1.5, 1);
  addCollider({ type: 'circle', x: cx, z: cz, r: 6.3, top: Y + 1.05, roof: true });
  for (const [x, z] of [[-18, -18], [18, -18], [-18, 18], [18, 18], [-24, 0], [24, 0], [0, -24], [0, 24]]) trees.push([cx + x, cz + z]);
  for (const [x, z, r] of [[-10, -4, 0], [10, 4, Math.PI], [-4, 10, Math.PI / 2], [4, -10, -Math.PI / 2]]) {
    // benches are knock-over props
    props.push({ type: 'bench', x: cx + x, z: cz + z, ry: r });
  }
  POI.plaza = { x: cx, z: cz + 14 };
  POI.taxi = { x: bx1 + 1, z: cz - 20 };
  safeSpots.push({ x: cx, z: cz + 14, name: 'the plaza' });
  // statue
  det.box(2.4, 1.2, 2.4, cx + 22, Y + 0.9, cz - 22, '#9e9e9e'); det.sphere(1, cx + 22, Y + 2.6, cz - 22, '#c5a880', 0.8, 1.4, 0.8);
}
export const skyscrapers = [];
export const skyBoxes = []; // v7: tower boxes for glass, balconies
export const lawns = [];    // v7: lawn rectangles for the thick grass
export const glassB = new Builder(true);
const SKY = { '2,0': 0, '3,0': 1, '2,2': 2, '3,2': 3 };
function buildSkyscraper(n, bx0, bx1, bz0, bz1, det, glow, wa, wb, trees) {
  const Y = TOWN_Y, cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
  const defs = [
    { name: 'Sky Needle', color: '#a9d8f7', roof: '#37474f', tiers: [[34, 34, 62], [26, 26, 40], [18, 18, 34]], spire: 24, pad: true, crown: '#4fc3f7' },
    { name: 'Sunset Tower', color: '#ffcc80', roof: '#5d4037', tiers: [[32, 30, 116]], crown: '#ff7043', star: true },
    { name: 'Twin Peaks', color: '#b9e4c9', roof: '#455a64', twin: true, crown: '#69f0ae' },
    { name: 'Rush Tower', color: '#e1bee7', roof: '#4a148c', tiers: [[36, 36, 84], [30, 30, 50], [22, 22, 30]], spire: 18, star: true, crown: '#ffd54f' },
  ];
  const d = defs[n], walls = glassB;
  // v7: a green lawn around each tower with a stone path to the door
  det.box(bx1 - bx0 - 7, 0.08, bz1 - bz0 - 7, cx, Y + 0.34, cz, '#6fae4a');
  det.box(bx1 - bx0 - 6.4, 0.22, 0.35, cx, Y + 0.4, bz1 - 3.7, '#bdb6a8'); det.box(bx1 - bx0 - 6.4, 0.22, 0.35, cx, Y + 0.4, bz0 + 3.7, '#bdb6a8');
  det.box(0.35, 0.22, bz1 - bz0 - 6.4, bx0 + 3.7, Y + 0.4, cz, '#bdb6a8'); det.box(0.35, 0.22, bz1 - bz0 - 6.4, bx1 - 3.7, Y + 0.4, cz, '#bdb6a8');
  lawns.push({ x0: bx0 + 4, x1: bx1 - 4, z0: bz0 + 4, z1: bz1 - 4, y: Y + 0.38, tower: true });
  for (const [ox, oz] of [[-26, -26], [26, -26], [-26, 26], [26, 26]]) trees.push([cx + ox, cz + oz]);
  let y0 = Y + 0.3, last, zf, x0t, x1t, z0t, z1t;
  if (d.twin) {
    addBuilding(walls, det, cx - 17, cx - 2, cz - 15, cz + 15, 108, d.color, d.roof, y0); skyBoxes.push({ x0: cx - 17, x1: cx - 2, z0: cz - 15, z1: cz + 15, y0, y1: y0 + 108, n });
    addBuilding(walls, det, cx + 2, cx + 17, cz - 15, cz + 15, 90, '#c8e6c9', d.roof, y0); skyBoxes.push({ x0: cx + 2, x1: cx + 17, z0: cz - 15, z1: cz + 15, y0, y1: y0 + 90, n });
    det.box(4.2, 3, 8, cx, y0 + 70, cz, '#90a4ae'); glow.box(4.3, 0.4, 8.1, cx, y0 + 69, cz, '#69f0ae');
    x0t = cx - 17; x1t = cx - 2; z0t = cz - 15; z1t = cz + 15; y0 += 108; zf = cz + 15;
  } else {
    for (const [w, dd, h] of d.tiers) { x0t = cx - w / 2; x1t = cx + w / 2; z0t = cz - dd / 2; z1t = cz + dd / 2; addBuilding(walls, det, x0t, x1t, z0t, z1t, h, d.color, d.roof, y0); skyBoxes.push({ x0: x0t, x1: x1t, z0: z0t, z1: z1t, y0, y1: y0 + h, n }); y0 += h; }
    zf = cz + d.tiers[0][1] / 2;
  }
  const top = y0, dx = d.twin ? cx - 9.5 : cx;
  // glowing crown band and a red beacon
  glow.box(x1t - x0t + 0.3, 0.8, 0.3, (x0t + x1t) / 2, top - 1.2, z1t + 0.05, d.crown); glow.box(x1t - x0t + 0.3, 0.8, 0.3, (x0t + x1t) / 2, top - 1.2, z0t - 0.05, d.crown);
  glow.box(0.3, 0.8, z1t - z0t, x0t - 0.05, top - 1.2, (z0t + z1t) / 2, d.crown); glow.box(0.3, 0.8, z1t - z0t, x1t + 0.05, top - 1.2, (z0t + z1t) / 2, d.crown);
  // lobby door with an elevator sign
  det.box(5, 4.6, 0.4, dx, Y + 2.6, zf + 0.15, '#263238');
  glow.box(3.4, 3.8, 0.2, dx, Y + 2.3, zf + 0.4, '#80deea');
  det.box(7, 0.4, 3, dx, Y + 5.3, zf + 1.4, d.crown);
  // elevator hut on the roof
  const hx = x1t - 3.2, hz = z0t + 3.2;
  det.box(3.6, 3.2, 3.6, hx, top + 1.6, hz, '#cfd8dc'); glow.box(1.8, 2.4, 0.12, hx, top + 1.3, hz + 1.85, '#80deea');
  addCollider({ type: 'box', x0: hx - 1.8, x1: hx + 1.8, z0: hz - 1.8, z1: hz + 1.8, top: top + 3.2, roof: true });
  if (d.spire) { det.cyl(0.25, 0.7, d.spire, hx, top + 3.2 + d.spire / 2, hz, '#b0bec5'); glow.sphere(0.6, hx, top + 3.4 + d.spire, hz, '#ff1744'); }
  else glow.sphere(0.6, hx, top + 3.8, hz, '#ff1744');
  // roof railing look and a telescope
  const tx = (x0t + x1t) / 2, tz = z1t - 2;
  det.cyl(0.12, 0.15, 1.2, tx, top + 0.6, tz, '#455a64'); det.cyl(0.18, 0.25, 1.1, tx, top + 1.4, tz + 0.2, '#ffca28', 1.1, 0, 0);
  const pcx = (x0t + x1t) / 2 - 2, pcz = (z0t + z1t) / 2 + 1.5;
  if (d.pad) {
    det.cyl(5.2, 5.2, 0.2, pcx, top + 0.45, pcz, '#3b3f45', 0, 0, 0, 20);
    det.box(0.7, 0.06, 4.2, pcx - 1.2, top + 0.58, pcz, '#ffffff'); det.box(0.7, 0.06, 4.2, pcx + 1.2, top + 0.58, pcz, '#ffffff'); det.box(1.7, 0.06, 0.7, pcx, top + 0.58, pcz, '#ffffff');
    glow.cyl(5.3, 5.3, 0.1, pcx, top + 0.4, pcz, '#ffeb3b', 0, 0, 0, 20);
  }
  if (d.star || d.pad) starSpots.push({ x: pcx + (d.pad ? 3.8 : 0), y: top + 1.6, z: pcz + (d.pad ? 3.8 : 0), id: 'sky' + n });
  skyscrapers.push({ name: d.name, door: { x: dx, z: zf + 2.6, y: Y + 0.3 }, roof: { x: hx, z: hz + 4, y: top }, hut: { x: hx, z: hz + 1.9 }, top, crown: d.crown });
  icons.push({ x: dx, z: zf + 4, icon: '🏙️', label: d.name });
  safeSpots.push({ x: dx, z: zf + 8, name: d.name });
}
export const dealerSpots = [];
function buildDealer(cx, cz, bx0, bx1, bz0, bz1, side, det, glow, wb) {
  const Y = TOWN_Y;
  side.box(bx1 - bx0 - 6, 0.34, bz1 - bz0 - 6, cx, Y + 0.17, cz, '#4b4e55');
  // showroom at the back
  const sx0 = bx0 + 6, sx1 = bx1 - 6, sz0 = bz0 + 6, sz1 = bz0 + 28;
  addBuilding(wb, det, sx0, sx1, sz0, sz1, 8, '#f4f7fa', '#455a64');
  det.box(sx1 - sx0 - 6, 5, 0.3, cx, Y + 3.4, sz1 + 0.2, '#4fc3f7');
  det.box(sx1 - sx0 + 1, 0.5, 3, cx, Y + 6.2, sz1 + 1.4, '#e53935', -0.12, 0, 0);
  glow.box(sx1 - sx0 - 4, 0.4, 0.3, cx, Y + 0.9, sz1 + 0.4, '#ffeb3b');
  det.box(12, 3.5, 0.2, cx, Y + 2.1, sz1 + 0.35, '#263238');
  // painted parking lines and the glowing entry strip
  for (let x = bx0 + 6; x < bx1 - 5; x += 5) det.box(0.15, 0.04, 5, x, Y + 0.36, bz1 - 9, '#eeeeee');
  det.box(bx1 - bx0 - 6, 0.04, 0.5, cx, Y + 0.36, bz1 - 16, '#ffd54f');
  // display podiums
  for (const dx of [-27, -14, 14, 27]) {
    const px = cx + dx, pz = cz + 16;
    det.cyl(3.6, 3.9, 0.5, px, Y + 0.6, pz, '#eceff1', 0, 0, 0, 20);
    glow.cyl(3.7, 3.7, 0.08, px, Y + 0.88, pz, '#00e5ff', 0, 0, 0, 20);
    dealerSpots.push({ x: px, z: pz, y: Y + 0.9 });
    addCollider({ type: 'circle', x: px, z: pz, r: 3.6, top: Y + 4, roof: false });
  }
  POI.dealer = { x: cx, z: bz1 - 9, cx, signZ: sz1 + 1.6, signY: Y + 9.6, w: sx1 - sx0 };
  icons.push({ x: cx, z: bz1 - 9, icon: '🚘', label: 'Car Dealer' });
  safeSpots.push({ x: cx + 20, z: bz1 - 9, name: 'the car dealer' });
}
function buildParking(cx, cz, bx0, bx1, bz0, bz1, side, det) {
  const Y = TOWN_Y;
  side.box(bx1 - bx0 - 6, 0.32, bz1 - bz0 - 6, cx, Y + 0.16, cz, '#5a5d63');
  for (let x = bx0 + 8; x < bx1 - 6; x += 4) { side.box(0.15, 0.34, 6, x, Y + 0.17, cz - 12, '#eeeeee'); side.box(0.15, 0.34, 6, x, Y + 0.17, cz + 12, '#eeeeee'); }
  det.box(14, 0.4, 3, cx, Y + 8.5, bz0 + 4, '#1565c0');
  det.box(1, 8, 1, cx - 6, Y + 4.3, bz0 + 4, '#9e9e9e'); det.box(1, 8, 1, cx + 6, Y + 4.3, bz0 + 4, '#9e9e9e');
  POI.garage = { x: cx, z: cz };
}

// ---------- Landmarks ----------
function buildLandmarks(scene) {
  const det = new Builder(), glow = new Builder(), wb = new Builder(true), dockB = new Builder();
  // Bridge
  const hA = terrainH(BRIDGE.x0, BRIDGE.z), hB = terrainH(BRIDGE.x1, BRIDGE.z), T = BRIDGE.top;
  const bh = (x) => x < BRIDGE.x0 + 30 ? lerp(hA, T, smooth(BRIDGE.x0, BRIDGE.x0 + 30, x)) : x > BRIDGE.x1 - 30 ? lerp(T, hB, smooth(BRIDGE.x1 - 30, BRIDGE.x1, x)) : T;
  platforms.push({ kind: 'rect', x0: BRIDGE.x0, x1: BRIDGE.x1, z0: BRIDGE.z - BRIDGE.hw, z1: BRIDGE.z + BRIDGE.hw, h: (x) => bh(x) + 0.2 });
  {
    const pts = []; for (let x = BRIDGE.x0; x <= BRIDGE.x1; x += 4) pts.push({ x, z: BRIDGE.z, y: bh(x) + 0.2 });
    const deckTop = ribbonFlat(pts, BRIDGE.hw - 1);
    scene.add(new THREE.Mesh(deckTop, mats.road));
    for (let x = BRIDGE.x0; x < BRIDGE.x1; x += 4) {
      const y = bh(x + 2), sl = Math.atan2(bh(x + 4) - bh(x), 4);
      det.box(4.1, 1.2, BRIDGE.hw * 2, x + 2, y - 0.45, BRIDGE.z, '#8d8f93', 0, 0, sl);
      det.box(4.1, 0.5, 0.5, x + 2, y + 1.0, BRIDGE.z - BRIDGE.hw + 0.3, '#e53935', 0, 0, sl); det.box(4.1, 0.5, 0.5, x + 2, y + 1.0, BRIDGE.z + BRIDGE.hw - 0.3, '#e53935', 0, 0, sl);
      det.box(0.2, 1.0, 0.2, x + 2, y + 0.5, BRIDGE.z - BRIDGE.hw + 0.3, '#b71c1c'); det.box(0.2, 1.0, 0.2, x + 2, y + 0.5, BRIDGE.z + BRIDGE.hw - 0.3, '#b71c1c');
    }
    for (let x = BRIDGE.x0 + 30; x < BRIDGE.x1 - 20; x += 25) for (const s of [-1, 1]) det.box(1.6, T + 16, 1.6, x, (T - 16) / 2, BRIDGE.z + s * (BRIDGE.hw - 1), '#9e9e9e');
    // two big towers with cables
    for (const tx of [BRIDGE.x0 + 60, BRIDGE.x1 - 60]) {
      for (const s of [-1, 1]) { det.box(2.2, 40, 2.2, tx, T + 20 - 6, BRIDGE.z + s * (BRIDGE.hw + 1.2), '#e53935'); addCollider({ type: 'box', x0: tx - 1.1, x1: tx + 1.1, z0: BRIDGE.z + s * (BRIDGE.hw + 1.2) - 1.1, z1: BRIDGE.z + s * (BRIDGE.hw + 1.2) + 1.1, top: T + 34 }); }
      det.box(2.2, 2, BRIDGE.hw * 2 + 4.6, tx, T + 32, BRIDGE.z, '#c62828'); det.box(2.2, 2, BRIDGE.hw * 2 + 4.6, tx, T + 22, BRIDGE.z, '#c62828');
    }
    const cab = (ax, ay, bx, by, z) => { const L = Math.hypot(bx - ax, by - ay); det.box(L, 0.22, 0.22, (ax + bx) / 2, (ay + by) / 2, z, '#ffccbc', 0, 0, Math.atan2(by - ay, bx - ax)); };
    const t1 = BRIDGE.x0 + 60, t2 = BRIDGE.x1 - 60;
    for (const s of [-1, 1]) {
      const z = BRIDGE.z + s * (BRIDGE.hw + 1.2);
      for (let k = 0; k < 6; k++) { cab(t1, T + 33, t1 + 10 + k * 9, T + 1.5, z); cab(t1, T + 33, t1 - 10 - k * 7, T + 1.5, z); cab(t2, T + 33, t2 - 10 - k * 9, T + 1.5, z); cab(t2, T + 33, t2 + 10 + k * 7, T + 1.5, z); }
    }
    starSpots.push({ x: (BRIDGE.x0 + BRIDGE.x1) / 2, y: 2.2, z: BRIDGE.z + 22, id: 'underbridge' });
    // tiny rock to stand on under the bridge
    det.cyl(4, 5, 3, (BRIDGE.x0 + BRIDGE.x1) / 2, 0.2, BRIDGE.z + 22, '#8a8478', 0, 0, 0, 7);
    addCollider({ type: 'circle', x: (BRIDGE.x0 + BRIDGE.x1) / 2, z: BRIDGE.z + 22, r: 4, top: 1.7, roof: true });
  }
  // Lighthouse
  {
    const lx = -55, lz = -497, ly = terrainH(lx, lz);
    POI.lighthouse = { x: lx, z: lz, y: ly };
    for (let k = 0; k < 6; k++) det.cyl(3.2 - k * 0.25, 3.45 - k * 0.25, 4, lx, ly + 2 + k * 4, lz, k % 2 ? '#e53935' : '#ffffff', 0, 0, 0, 16);
    det.cyl(2.6, 2.6, 0.6, lx, ly + 24.3, lz, '#37474f', 0, 0, 0, 16);
    glow.cyl(1.8, 1.8, 2.6, lx, ly + 26, lz, '#fff59d', 0, 0, 0, 12);
    det.cyl(0.2, 2.4, 1.8, lx, ly + 28.2, lz, '#c62828', 0, 0, 0, 12);
    det.box(6, 3.4, 5, lx + 6, ly + 1.7, lz + 2, '#fafafa'); det.box(6.4, 0.6, 5.4, lx + 6, ly + 3.6, lz + 2, '#c62828');
    addCollider({ type: 'circle', x: lx, z: lz, r: 3.4, top: ly + 24, roof: true });
    addCollider({ type: 'box', x0: lx + 3, x1: lx + 9, z0: lz - 0.5, z1: lz + 4.5, top: ly + 3.4, roof: true, building: true });
    const bm = new THREE.Mesh(new THREE.ConeGeometry(9, 120, 16, 1, true).translate(0, -60, 0).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff6b0, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    bm.position.set(lx, ly + 26, lz); scene.add(bm); beam = bm;
    starSpots.push({ x: lx, y: ly + 25.6, z: lz + 3.2, id: 'lighthouse' });
    icons.push({ x: lx, z: lz, icon: '🗼', label: 'Lighthouse' });
    safeSpots.push({ x: lx + 8, z: lz + 10, name: 'the lighthouse' });
  }
  // Summit lookout
  {
    const { x, z } = POI.summit, y = terrainH(x, z);
    det.cyl(12, 12, 0.5, x, y + 0.25, z, '#a1887f', 0, 0, 0, 20);
    for (let a = 0; a < 20; a++) { const t = a / 20 * Math.PI * 2; if (a % 5 === 0) continue; det.box(0.2, 1.1, 3.8, x + Math.cos(t) * 12, y + 0.9, z + Math.sin(t) * 12, '#6d4c41', 0, -t, 0); }
    // radio tower
    const tx = x + 7, tz = z - 5;
    for (let k = 0; k < 8; k++) { det.box(2.4 - k * 0.22, 0.25, 2.4 - k * 0.22, tx, y + 2 + k * 4, tz, '#e53935'); }
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) det.box(0.25, 32, 0.25, tx + ox * 0.9, y + 16, tz + oz * 0.9, '#eeeeee', ox * 0.03, 0, oz * 0.03);
    det.sphere(0.5, tx, y + 33, tz, '#ff1744');
    addCollider({ type: 'box', x0: tx - 1.3, x1: tx + 1.3, z0: tz - 1.3, z1: tz + 1.3, top: y + 33 });
    det.box(0.3, 1.2, 0.3, x - 4, y + 1.1, z + 3, '#455a64'); det.cyl(0.25, 0.35, 1.4, x - 4, y + 1.9, z + 3, '#263238', 1.2, 0, 0);
    starSpots.push({ x: x - 3, y: y + 1.5, z: z - 4, id: 'summit' });
    icons.push({ x, z, icon: '⛰️', label: 'Summit' });
    safeSpots.push({ x: x - 6, z: z + 6, name: 'the summit' });
  }
  // Airport
  {
    const A = AIRPORT, Y = TOWN_Y, rx = (A.x0 + A.x1) / 2 - 15;
    const pm = new Builder();
    pm.box(24, 0.1, A.z1 - A.z0 - 20, rx, Y + 0.07, (A.z0 + A.z1) / 2, '#3d4046');
    for (let z = A.z0 + 20; z < A.z1 - 20; z += 14) pm.box(0.8, 0.12, 7, rx, Y + 0.1, z, '#ffffff');
    for (let k = -4; k <= 4; k++) { pm.box(1, 0.12, 8, rx + k * 2.2, Y + 0.1, A.z0 + 16, '#ffffff'); pm.box(1, 0.12, 8, rx + k * 2.2, Y + 0.1, A.z1 - 16, '#ffffff'); }
    pm.box(14, 0.1, 40, rx + 30, Y + 0.07, -60, '#4a4d52');
    // helipads
    const pads = [[rx + 32, -85], [rx + 32, -35]];
    for (const [px, pz] of pads) { pm.cyl(7, 7, 0.14, px, Y + 0.1, pz, '#2f3237', 0, 0, 0, 24); pm.box(0.9, 0.16, 5, px - 1.6, Y + 0.12, pz, '#ffeb3b'); pm.box(0.9, 0.16, 5, px + 1.6, Y + 0.12, pz, '#ffeb3b'); pm.box(2.4, 0.16, 0.9, px, Y + 0.12, pz, '#ffeb3b'); }
    POI.helipad = { x: pads[0][0], z: pads[0][1] };
    POI.helipad2 = { x: pads[1][0], z: pads[1][1] };
    scene.add(new THREE.Mesh(pm.build(), mats.paint));
    // hangar
    const hx = A.x1 - 14, hz = -140;
    det.box(22, 9, 30, hx, Y + 4.5, hz, '#cfd8dc');
    det.cyl(11, 11, 30, hx, Y + 9, hz, '#90a4ae', Math.PI / 2, 0, 0, 16);
    det.box(16, 7, 0.3, hx - 0, Y + 3.5, hz + 15.1, '#546e7a');
    addCollider({ type: 'box', x0: hx - 11, x1: hx + 11, z0: hz - 15, z1: hz + 15, top: Y + 18, roof: true, building: true });
    // control tower
    const tx = A.x1 - 10, tz = 20;
    det.cyl(2.2, 2.6, 20, tx, Y + 10, tz, '#eceff1', 0, 0, 0, 12);
    glow.cyl(4, 3.4, 3.4, tx, Y + 21.7, tz, '#80deea', 0, 0, 0, 12);
    det.cyl(4.4, 4.4, 0.6, tx, Y + 23.7, tz, '#455a64', 0, 0, 0, 12);
    addCollider({ type: 'circle', x: tx, z: tz, r: 3, top: Y + 24, roof: true });
    starSpots.push({ x: tx, y: Y + 25, z: tz, id: 'tower' });
    // small parked plane
    const px = rx + 26, pz = 40;
    det.box(2.4, 2.4, 14, px, Y + 2, pz, '#fafafa'); det.box(16, 0.3, 3, px, Y + 2.4, pz + 1, '#1e88e5'); det.box(6, 0.25, 1.6, px, Y + 2.8, pz - 6, '#1e88e5'); det.box(0.25, 3, 2, px, Y + 4, pz - 6.2, '#e53935');
    det.cyl(0.3, 0.3, 2, px - 2, Y + 1, pz + 1, '#333'); det.cyl(0.3, 0.3, 2, px + 2, Y + 1, pz + 1, '#333');
    addCollider({ type: 'box', x0: px - 1.5, x1: px + 1.5, z0: pz - 7, z1: pz + 7, top: Y + 3.4, roof: true });
    // windsock
    det.cyl(0.1, 0.1, 6, A.x0 + 8, Y + 3, A.z0 + 10, '#bdbdbd'); det.cyl(0.4, 0.7, 3, A.x0 + 9.4, Y + 5.6, A.z0 + 10, '#ff6d00', 0, 0, Math.PI / 2);
    icons.push({ x: rx, z: -60, icon: '✈️', label: 'Airport' });
    safeSpots.push({ x: rx + 32, z: -10, name: 'the airport' });
    POI.airport = { x: rx, z: -60 };
  }
  // Docks / harbor
  {
    const a = POI.dockA, c = coastR(a), ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
    const bx = ux * (c - 14), bz = uz * (c - 14), ang = Math.atan2(ux, uz);
    const top = 1.7;
    const deck = (cx, cz, len, wid, yaw) => {
      dockB.box(wid, 0.4, len, cx, top - 0.2, cz, '#c4a07e', 0, yaw, 0);
      const s = Math.sin(yaw), co = Math.cos(yaw);
      for (let t = -len / 2; t <= len / 2; t += 4) for (const q of [-1, 1]) det.cyl(0.25, 0.25, 6, cx + s * t + co * q * (wid / 2 - 0.3), top - 3.2, cz + co * t - s * q * (wid / 2 - 0.3), '#6d4c41');
      const hw = Math.abs(s) * len / 2 + Math.abs(co) * wid / 2, hd = Math.abs(co) * len / 2 + Math.abs(s) * wid / 2;
      platforms.push({ kind: 'rect', x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd, h: top });
    };
    // main pier from land out to sea
    deck(bx + ux * 38, bz + uz * 38, 76, 6, ang);
    // T at the end
    deck(bx + ux * 74, bz + uz * 74, 34, 5, ang + Math.PI / 2);
    POI.docks = { x: bx + ux * 8, z: bz + uz * 8 };
    POI.boatSpawn = { x: bx + ux * 50 + vx * 10, z: bz + uz * 50 + vz * 10, yaw: ang };
    POI.boatRace = { x: bx + ux * 40 + vx * 5, z: bz + uz * 40 + vz * 5 };
    POI.dockOut = { ux, uz, vx, vz, bx, bz };
    // boathouses and crates
    for (const s of [-1, 1]) {
      const hx = bx - ux * 6 + vx * s * 20, hz = bz - uz * 6 + vz * s * 20;
      det.box(10, 6, 12, hx, terrainH(hx, hz) + 3, hz, s > 0 ? '#5d8aa8' : '#c0504d', 0, ang, 0);
      det.box(11, 0.6, 13, hx, terrainH(hx, hz) + 6.3, hz, '#3e3e3e', 0, ang, 0);
      addCollider({ type: 'box', x0: hx - 7, x1: hx + 7, z0: hz - 7, z1: hz + 7, top: terrainH(hx, hz) + 6.5, roof: true, building: true });
    }
    for (let k = 0; k < 6; k++) props.push({ type: 'crate', x: bx + ux * (6 + k * 1.3) + vx * (4 + (k % 2) * 1.3), z: bz + uz * (6 + k * 1.3) + vz * (4 + (k % 2) * 1.3), ry: ang });
    // crane
    const cx = bx + vx * 9, cz = bz + vz * 9, cy = terrainH(cx, cz);
    det.box(1.2, 18, 1.2, cx, cy + 9, cz, '#fbc02d'); det.box(1, 1, 22, cx + ux * 6, cy + 18, cz + uz * 6, '#fbc02d', 0, ang, 0);
    det.box(0.1, 8, 0.1, cx + ux * 14, cy + 14, cz + uz * 14, '#333'); det.box(2, 1.2, 2, cx + ux * 14, cy + 9.4, cz + uz * 14, '#1565c0');
    addCollider({ type: 'box', x0: cx - 0.8, x1: cx + 0.8, z0: cz - 0.8, z1: cz + 0.8, top: cy + 18 });
    // buoys
    for (let k = 0; k < 8; k++) { const t = 90 + k * 14; det.cyl(0.6, 0.8, 1.6, bx + ux * t + vx * (k % 2 ? 14 : -14), 0.4, bz + uz * t + vz * (k % 2 ? 14 : -14), k % 2 ? '#e53935' : '#43a047'); }
    starSpots.push({ x: bx + ux * 74 + vx * 15, y: top + 1.4, z: bz + uz * 74 + vz * 15, id: 'pier' });
    icons.push({ x: bx, z: bz, icon: '⚓', label: 'Harbor' });
    safeSpots.push({ x: bx - ux * 4, z: bz - uz * 4, name: 'the harbor' });
  }
  // Beach: umbrellas, lifeguard tower, ferris wheel, beach shack
  {
    const bz = 470;
    for (let k = 0; k < 26; k++) {
      const x = rr(-260, 200), z = rr(445, 505), h = terrainH(x, z);
      if (h < 0.6 || h > 3.2) continue;
      const c = rpick(['#e53935', '#fdd835', '#1e88e5', '#43a047', '#fb8c00', '#ec407a']);
      det.cyl(0.06, 0.06, 2.6, x, h + 1.3, z, '#eeeeee');
      det.cyl(0.1, 1.8, 0.7, x, h + 2.6, z, c, 0, 0, 0, 8);
      det.box(1, 0.05, 2, x + 1.4, h + 0.03, z + 0.4, rpick(['#ff8a80', '#80d8ff', '#ffff8d', '#b9f6ca']));
    }
    const lgx = -40, lgz = 500, lgy = terrainH(lgx, lgz);
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) det.box(0.2, 3, 0.2, lgx + ox, lgy + 1.5, lgz + oz, '#ffffff');
    det.box(2.8, 2, 2.8, lgx, lgy + 4, lgz, '#ef5350'); det.box(3.4, 0.3, 3.4, lgx, lgy + 5.1, lgz, '#ffffff');
    addCollider({ type: 'box', x0: lgx - 1.4, x1: lgx + 1.4, z0: lgz - 1.4, z1: lgz + 1.4, top: lgy + 5.2, roof: true });
    starSpots.push({ x: lgx, y: lgy + 6.4, z: lgz, id: 'lifeguard' });
    // volleyball net
    det.box(0.12, 2.4, 0.12, 60, terrainH(60, 470) + 1.2, 462, '#eee'); det.box(0.12, 2.4, 0.12, 60, terrainH(60, 478) + 1.2, 478, '#eee'); det.box(0.04, 0.8, 16, 60, terrainH(60, 470) + 2, 470, '#fafafa');
    // beach shack (shop)
    const sx = -120, sz = 448, sy = terrainH(sx, sz);
    det.box(10, 4, 7, sx, sy + 2, sz, '#ffcc80'); det.box(11.5, 0.5, 8.5, sx, sy + 4.3, sz, '#8d6e63', 0.1, 0, 0);
    det.box(8, 0.3, 2, sx, sy + 3.2, sz + 4.2, '#26c6da', -0.3, 0, 0);
    glow.box(6, 1.2, 0.2, sx, sy + 5.2, sz + 3.6, '#ff7043');
    addCollider({ type: 'box', x0: sx - 5, x1: sx + 5, z0: sz - 3.5, z1: sz + 3.5, top: sy + 4.5, roof: true, building: true });
    POI.shack = { x: sx, z: sz + 7, name: 'Beach Shack' };
    icons.push({ x: 0, z: bz + 10, icon: '🏖️', label: 'Beach' });
    safeSpots.push({ x: 0, z: 452, name: 'the beach' });
    // the Fun Fair and the big wheel are built in attractions.js
    const fx = 150, fz = 436, fy = Math.max(terrainH(fx, fz), 1.2);
    POI.ferris = { x: fx, z: fz, y: fy };
    icons.push({ x: fx, z: fz, icon: '🎡', label: 'Fun Fair' });
  }
  // Gas station on the coast road (east)
  {
    const a = 0.75, r = ringR(a) - 22, gx = Math.cos(a) * r, gz = Math.sin(a) * r, gy = terrainH(gx, gz);
    det.box(26, 0.2, 18, gx, gy + 0.1, gz, '#9e9e9e');
    det.box(18, 0.6, 10, gx, gy + 5.5, gz - 1, '#e53935'); det.box(18.2, 0.3, 10.2, gx, gy + 5.9, gz - 1, '#ffffff');
    for (const ox of [-6, 0, 6]) { det.box(0.6, 5.2, 0.6, gx + ox, gy + 2.8, gz - 1, '#eeeeee'); det.box(1, 1.6, 0.8, gx + ox, gy + 0.9, gz + 1, '#1565c0'); }
    det.box(14, 4.4, 6, gx, gy + 2.2, gz - 9, '#fff8e1'); det.box(14.6, 0.6, 6.6, gx, gy + 4.6, gz - 9, '#2e7d32');
    glow.box(8, 1.2, 0.2, gx, gy + 5.6, gz - 5.8, '#43a047');
    addCollider({ type: 'box', x0: gx - 7, x1: gx + 7, z0: gz - 12, z1: gz - 6, top: gy + 4.9, roof: true, building: true });
    addCollider({ type: 'box', x0: gx - 9, x1: gx + 9, z0: gz - 6, z1: gz + 4, top: gy + 6, roof: true, bottom: gy + 5.2 });
    // v6: the robbery spot is on the ground just outside (east of) the canopy, the shop door is enterable
    POI.gas = { x: gx + 12.5, z: gz - 2, name: 'Gas & Go' };
    POI.gasShop = { x: gx, z: gz - 6, y: gy + 0.2 };
    icons.push({ x: gx, z: gz, icon: '⛽', label: 'Gas & Go' });
  }
  // Small island: villa, palms, treasure
  {
    const vx = SMALL.x + 20, vz = SMALL.z - 20, vy = terrainH(vx, vz);
    addBuilding(wb, det, vx - 9, vx + 9, vz - 7, vz + 7, 7.6, '#ffffff', '#ff7043', vy);
    det.box(10, 0.1, 6, vx, vy + 0.05, vz + 12, '#4dd0e1');
    det.box(10.6, 0.3, 6.6, vx, vy + 0.03, vz + 12, '#e0e0e0');
    starSpots.push({ x: vx, y: vy + 9.5, z: vz, id: 'villa' });
    starSpots.push({ x: SMALL.x + 120, y: terrainH(SMALL.x + 120, SMALL.z + 40) + 1.4, z: SMALL.z + 40, id: 'farbeach' });
    icons.push({ x: SMALL.x, z: SMALL.z, icon: '🌴', label: 'Palm Isle' });
    safeSpots.push({ x: SMALL.x - 70, z: SMALL.z + 10, name: 'Palm Isle' });
  }
  // Wind turbines on the east hills
  {
    for (const [x, z] of [[300, -60], [330, -10], [350, 40], [270, 30]]) {
      const y = terrainH(x, z);
      det.cyl(0.6, 1.1, 34, x, y + 17, z, '#f5f5f5', 0, 0, 0, 10);
      det.box(1.6, 1.6, 3, x, y + 34, z, '#eeeeee');
      addCollider({ type: 'circle', x, z, r: 1.1, top: y + 34 });
      const bl = new Builder();
      for (let k = 0; k < 3; k++) bl.box(0.6, 15, 0.2, Math.cos(k * 2.094) * 7.5, Math.sin(k * 2.094) * 7.5, 0, '#ffffff', 0, 0, k * 2.094 - Math.PI / 2);
      const m = new THREE.Mesh(bl.build(), mats.vc); m.position.set(x, y + 34, z + 1.7); scene.add(m);
      const sp = 0.8 + rnd() * 0.5;
      spinners.push({ update: (t) => { m.rotation.z = t * sp; } });
    }
  }
  // Stunt ramps
  const addRamp = (id, x, z, yaw, len = 16, w = 7, h = 4.5) => {
    const base = terrainH(x, z);
    const p = { kind: 'ramp', x, z, yaw, len, w, h, base, id };
    platforms.push(p); ramps.push(p);
    const s = Math.sin(yaw), c = Math.cos(yaw), L = Math.hypot(len, h), pitch = Math.atan2(h, len);
    const cx = x + s * len / 2, cz = z + c * len / 2;
    const V = (u, v, y) => new THREE.Vector3(x + s * u + c * v, base + y, z + c * u - s * v);
    const rb = new Builder();
    const hw = w / 2, rc = '#ffb300', side = '#e65100';
    rb.quad(V(0, hw, 0.02), V(0, -hw, 0.02), V(len, -hw, h), V(len, hw, h), rc); // top
    rb.quad(V(len, -hw, h), V(len, -hw, -0.5), V(len, hw, -0.5), V(len, hw, h), side); // back wall
    rb.quad(V(0, -hw, 0), V(len, -hw, -0.5), V(len, -hw, h), V(0, -hw, 0.02), side);
    rb.quad(V(0, hw, 0.02), V(len, hw, h), V(len, hw, -0.5), V(0, hw, 0), side);
    for (let k = 0; k < 4; k++) { const u0 = len * (0.2 + k * 0.2), u1 = u0 + len * 0.07; rb.quad(V(u0, hw, u0 / len * h + 0.04), V(u0, -hw, u0 / len * h + 0.04), V(u1, -hw, u1 / len * h + 0.04), V(u1, hw, u1 / len * h + 0.04), '#212121'); }
    const m = new THREE.Mesh(rb.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.castShadow = !G.lite; m.receiveShadow = true; scene.add(m);
    for (const sv of [-1, 1]) { const fl = emojiSprite('🔥', 1.6); const p0 = V(len, sv * (hw + 0.4), h + 0.8); fl.position.copy(p0); scene.add(fl); }
    icons.push({ x: cx, z: cz, icon: '🔥', label: 'Stunt jump', ramp: true });
  };
  addRamp('beach', 20, 430, Math.PI / 2, 18, 8, 5);
  addRamp('harbor', POI.docks.x - POI.dockOut.ux * 40, POI.docks.z - POI.dockOut.uz * 40, Math.atan2(POI.dockOut.ux, POI.dockOut.uz), 16, 7, 4.5);
  addRamp('airport', AIRPORT.x0 + 40, AIRPORT.z1 - 40, Math.PI, 20, 8, 6);
  addRamp('isle', SMALL.x - 40, SMALL.z - 60, Math.PI / 2 + 0.3, 16, 7, 5);
  {
    // bridge-side cliff jump on the coast road
    const a = -0.5, r = ringR(a); addRamp('cliff', Math.cos(a) * r + 8, Math.sin(a) * r - 6, a + Math.PI, 14, 7, 3.6);
  }
  addRamp('park', 250, 220, -2.3, 16, 7, 4.5);

  scene.add(new THREE.Mesh(det.build(), mats.vc));
  { const dm = new THREE.Mesh(dockB.build(), worldTexMat(woodTex(), 1 / 4)); dm.receiveShadow = true; scene.add(dm); }
  if (!glow.empty) scene.add(new THREE.Mesh(glow.build(), mats.vcGlow));
  if (!wb.empty) scene.add(new THREE.Mesh(wb.build(), mats.wallA));
}
function ribbonFlat(pts, hw) {
  const pos = [], uv = [], index = [];
  let L = 0;
  pts.forEach((p, i) => { if (i) L += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); pos.push(p.x, p.y, p.z - hw, p.x, p.y, p.z + hw); uv.push(1, L / 12, 0, L / 12); });
  for (let i = 0; i < pts.length - 1; i++) { const a = i * 2, b = a + 2; index.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

// ---------- Trees, rocks, houses ----------
function treeGeos() {
  const pine = new Builder();
  pine.cyl(0.25, 0.35, 2.4, 0, 1.2, 0, '#6d4c41', 0, 0, 0, 6);
  pine.cyl(0, 2.4, 4, 0, 4, 0, '#2e7d32', 0, 0, 0, 7); pine.cyl(0, 1.8, 3.4, 0, 6, 0, '#388e3c', 0, 0, 0, 7); pine.cyl(0, 1.1, 2.4, 0, 7.8, 0, '#43a047', 0, 0, 0, 7);
  const round = new Builder();
  round.cyl(0.22, 0.3, 2.6, 0, 1.3, 0, '#795548', 0, 0, 0, 6);
  { // v7.1: full, lumpy canopy = dark core + rings of lighter and darker leaf clumps
    const dk = ['#2f7a2c', '#3a8a33', '#2a6e2a'], md = ['#4a9a3c', '#55a843', '#459536'], lt = ['#74c05a', '#68b84f', '#82c964'];
    const sg = G.lite ? 5 : 8, n1 = G.lite ? 4 : 8;
    round.sphere(2.1, 0, 4.0, 0, dk[0], 1, 0.9, 1, sg + 1);
    for (let k = 0; k < n1; k++) { const a = k * (G.lite ? 1.26 : 0.785) + 0.3, r = 1.7, y = 3.4 + (k % 3) * 0.55; round.sphere(1.25 + (k % 2) * 0.15, Math.cos(a) * r, y, Math.sin(a) * r, k % 3 === 0 ? dk[1] : md[k % 3], 1, 0.9, 1, sg); }
    for (let k = 0; k < (G.lite ? 2 : 6); k++) { const a = k * (G.lite ? 3.1 : 1.05) + 0.9, r = 1.0 + (k % 2) * 0.45, y = 5.0 + (k % 3) * 0.4; round.sphere(1.15, Math.cos(a) * r, y, Math.sin(a) * r, lt[k % 3], 1, 0.88, 1, sg); }
    if (!G.lite) round.sphere(1.0, 0.1, 6.0, -0.1, lt[0], 1, 0.9, 1, sg);
    if (!G.lite) for (let k = 0; k < 7; k++) { const a = k * 0.9 + 0.2; round.sphere(0.55, Math.cos(a) * 2.35, 3.6 + (k % 3) * 0.9, Math.sin(a) * 2.35, k % 2 ? lt[1] : dk[2], 1, 0.9, 1, 5); } // leaf clumps on the canopy surface
  }
  const palm = new Builder();
  for (let k = 0; k < 5; k++) palm.cyl(0.2 - k * 0.015, 0.24 - k * 0.015, 1.5, k * 0.18, 0.75 + k * 1.45, 0, '#a1887f', 0, 0, -0.12, 6);
  const top = new THREE.Vector3(0.9, 7.35, 0);
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2 + (k % 2) * 0.2, dx = Math.sin(a), dz = Math.cos(a);
    const c = k % 2 ? '#43a047' : '#2e7d32';
    // inner part rises a little, outer part droops
    const p1 = -0.35, p2 = 0.55, l1 = 1.9, l2 = 1.9;
    const m1 = top.clone().add(new THREE.Vector3(dx * Math.cos(p1) * l1 / 2, -Math.sin(p1) * l1 / 2, dz * Math.cos(p1) * l1 / 2));
    const e1 = top.clone().add(new THREE.Vector3(dx * Math.cos(p1) * l1, -Math.sin(p1) * l1, dz * Math.cos(p1) * l1));
    const m2 = e1.clone().add(new THREE.Vector3(dx * Math.cos(p2) * l2 / 2, -Math.sin(p2) * l2 / 2, dz * Math.cos(p2) * l2 / 2));
    palm.add(BOX, mat(m1.x, m1.y, m1.z, a, 0.75, 0.06, l1, p1, 0), c);
    palm.add(BOX, mat(m2.x, m2.y, m2.z, a, 0.6, 0.06, l2, p2, 0), c);
  }
  palm.sphere(0.32, 0.95, 7.15, 0.2, '#6d4c41'); palm.sphere(0.3, 1.15, 7.1, -0.2, '#6d4c41'); palm.sphere(0.28, 0.8, 7.05, -0.1, '#795548');
  const rock = new Builder(); rock.add(new THREE.DodecahedronGeometry(1, 0), null, '#8d8a82');
  const bush = new Builder(); bush.sphere(1, 0, 0.5, 0, '#558b2f', 1.2, 0.8, 1.2, 6);
  const house = new Builder();
  house.box(8, 4.5, 7, 0, 2.25, 0, '#ffffff');
  house.add(new THREE.ConeGeometry(6.3, 3, 4).rotateY(Math.PI / 4), mat(0, 6, 0, 0, 1, 1, 0.85), '#ffffff');
  house.box(1.4, 2.4, 0.1, 0, 1.2, 3.55, '#6d4c41');
  for (const x of [-2.4, 2.4]) house.box(1.4, 1.2, 0.1, x, 2.6, 3.55, '#90caf9');
  house.box(0.8, 2, 0.8, 2, 6.5, -1, '#8d6e63');
  return { pine: pine.build(), round: round.build(), palm: palm.build(), rock: rock.build(), bush: bush.build(), house: house.build() };
}
function buildNature(scene) {
  const geos = treeGeos();
  const lists = { pine: [], round: [], palm: [], rock: [], bush: [], house: [] };
  const okSpot = (x, z, minH = 2.4) => {
    const h = terrainH(x, z);
    if (h < minH) return null;
    if (isRoad(x, z, 4) || inTown(x, z, 6)) return null;
    const A = AIRPORT; if (x > A.x0 - 8 && x < A.x1 + 8 && z > A.z0 - 8 && z < A.z1 + 8) return null;
    if (Math.abs(z - BRIDGE.z) < 16 && x > BRIDGE.x0 - 30 && x < BRIDGE.x1 + 20) return null;
    for (const c of queryColliders(x, z, 3)) if (c.type === 'box' && x > c.x0 - 3 && x < c.x1 + 3 && z > c.z0 - 3 && z < c.z1 + 3) return null;
    for (const p of platforms) if (platH(p, x, z) > -1e8) return null;
    if (Math.hypot(x - PEAK.x, z - PEAK.z) < 30) return null;
    return h;
  };
  const dens = G.lite ? 0.55 : 1;
  // forest
  for (let k = 0; k < 1500 * dens; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 200;
    const x = -300 + Math.cos(a) * r, z = -280 + Math.sin(a) * r;
    const h = okSpot(x, z, 3); if (h === null) continue;
    lists[rnd() < 0.8 ? 'pine' : 'round'].push([x, h, z, rr(0.8, 1.5)]);
  }
  // scattered over the hills and mountain
  for (let k = 0; k < 1700 * dens; k++) {
    const x = rr(-560, 580), z = rr(-560, 560);
    const h = okSpot(x, z, 3.2); if (h === null || h > 95) continue;
    const n = fbm(x * 0.01 + 7, z * 0.01, 2); if (n < -0.05) continue;
    lists[h > 30 ? 'pine' : rpick(['round', 'round', 'pine', 'bush'])].push([x, h, z, rr(0.8, 1.4)]);
  }
  // palms along beaches
  for (let k = 0; k < 900 * dens; k++) {
    const a = rnd() * Math.PI * 2; const c = coastR(a) - rr(18, 60);
    const x = Math.cos(a) * c, z = Math.sin(a) * c; const h = okSpot(x, z, 0.9); if (h === null || h > 6) continue;
    lists.palm.push([x, h, z, rr(0.9, 1.3)]);
  }
  for (let k = 0; k < 160 * dens; k++) {
    const a = rnd() * Math.PI * 2, r = rr(20, 150); const x = SMALL.x + Math.cos(a) * r, z = SMALL.z + Math.sin(a) * r;
    const h = okSpot(x, z, 1); if (h === null) continue; lists[h < 5 ? 'palm' : rpick(['palm', 'round', 'bush'])].push([x, h, z, rr(0.9, 1.3)]);
  }
  // rocks
  for (let k = 0; k < 500 * dens; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 160; const x = PEAK.x + Math.cos(a) * r, z = PEAK.z + Math.sin(a) * r;
    const h = okSpot(x, z, 3); if (h === null) continue; lists.rock.push([x, h, z, rr(0.6, 2.6)]);
  }
  for (let k = 0; k < 300 * dens; k++) { const a = rnd() * Math.PI * 2; const c = coastR(a) + rr(-6, 8); const x = Math.cos(a) * c, z = Math.sin(a) * c; const h = terrainH(x, z); if (h < -3 || isRoad(x, z, 6)) continue; lists.rock.push([x, h, z, rr(0.8, 2.4)]); }
  // houses along the coast road
  const ring = roads[0];
  for (let i = 0; i < ring.pts.length; i += 7) {
    const p = ring.pts[i], q = ring.pts[(i + 1) % ring.pts.length];
    let fx = q.x - p.x, fz = q.z - p.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    const side = rnd() < 0.5 ? 1 : -1; const x = p.x - fz * 16 * side, z = p.z + fx * 16 * side;
    if (rnd() < 0.45) continue;
    const h = okSpot(x, z, 2.6); if (h === null) continue;
    if (Math.abs(terrainH(x + 4, z) - terrainH(x - 4, z)) > 2.5) continue;
    const yaw = Math.atan2(fz * side, -fx * side) * 0 + Math.atan2(-(-fz * side), -(fx * side));
    lists.house.push([x, h - 0.2, z, 1, Math.atan2(p.x - x, p.z - z)]); houseSpots.push([x, h - 0.2, z, Math.atan2(p.x - x, p.z - z)]);
    addCollider({ type: 'box', x0: x - 4.5, x1: x + 4.5, z0: z - 4.5, z1: z + 4.5, top: h + 5, roof: false, building: true });
  }
  for (const [x, z] of townTrees) lists.round.push([x, TOWN_Y + 0.3, z, rr(0.75, 1)]);
  // build instanced chunks
  const CH = 200;
  const col = new THREE.Color();
  for (const kind of Object.keys(lists)) {
    const buckets = new Map();
    for (const it of lists[kind]) { const k = Math.floor(it[0] / CH) * 100 + Math.floor(it[2] / CH); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(it); }
    for (const [, items] of buckets) {
      const im = new THREE.InstancedMesh(geos[kind], kind === 'house' ? mats.vcGlow : kind === 'rock' ? mats.vc : swayMat(mats.vc, kind === 'bush' ? 0.03 : kind === 'palm' ? 0.006 : 0.005), items.length);
      let cx = 0, cz = 0;
      items.forEach((it, n) => {
        const [x, h, z, s, yaw] = it;
        im.setMatrixAt(n, kind === 'rock' ? mat(x, h + s * 0.2, z, rr(0, 6), s, s * 0.7, s * 1.1, rr(0, 1), rr(0, 1)) : mat(x, h - 0.1, z, yaw !== undefined ? yaw : rr(0, 6.28), s, s, s));
        if (kind === 'house') col.set(rpick(['#ffcdd2', '#bbdefb', '#fff9c4', '#c8e6c9', '#ffe0b2', '#e1bee7'])); else col.setHSL(0, 0, rr(0.82, 1.1));
        im.setColorAt(n, col);
        cx += x; cz += z;
        if (kind !== 'bush' && kind !== 'house' && !(kind === 'rock' && s < 1.4)) addCollider({ type: 'circle', x, z, r: kind === 'rock' ? s * 0.9 : 0.55 * s, top: h + (kind === 'rock' ? s : 9) });
      });
      im.castShadow = !G.lite && kind !== 'bush'; im.receiveShadow = false;
      im.computeBoundingSphere();
      scene.add(im);
      chunked.push({ obj: im, x: cx / items.length, z: cz / items.length, r: CH * 0.75 });
    }
  }
}

// ---------- Knock-over props ----------
let propMeshes = {};
function buildProps(scene) {
  // hydrants, bins, cones, mailboxes in town
  for (let i = 0; i < TX.length - 1; i++) for (let j = 0; j < TZ.length - 1; j++) {
    const bx0 = TX[i] + ROAD_HW, bx1 = TX[i + 1] - ROAD_HW, bz0 = TZ[j] + ROAD_HW, bz1 = TZ[j + 1] - ROAD_HW;
    props.push({ type: 'hydrant', x: bx0 + 1.2, z: bz0 + rr(10, 50), ry: 0 });
    props.push({ type: 'bin', x: bx1 - 1.2, z: bz0 + rr(10, 50), ry: 0 });
    props.push({ type: 'bin', x: bx0 + rr(10, 50), z: bz1 - 1.2, ry: 0 });
    props.push({ type: 'mailbox', x: bx0 + rr(10, 50), z: bz0 + 1.2, ry: 0 });
    if (rnd() < 0.4) props.push({ type: 'cone', x: bx0 + rr(10, 50), z: bz1 + 2, ry: 0 });
  }
  for (let k = 0; k < 12; k++) props.push({ type: 'cone', x: AIRPORT.x0 + 30 + k * 4, z: AIRPORT.z1 - 30, ry: 0 });
  const gb = {
    hydrant: (() => { const b = new Builder(); b.cyl(0.25, 0.3, 0.8, 0, 0.4, 0, '#e53935'); b.sphere(0.27, 0, 0.85, 0, '#e53935'); b.cyl(0.1, 0.1, 0.7, 0, 0.5, 0, '#c62828', 0, 0, Math.PI / 2); return b.build(); })(),
    bin: (() => { const b = new Builder(); b.cyl(0.4, 0.35, 1.1, 0, 0.55, 0, '#2e7d32'); b.cyl(0.45, 0.45, 0.1, 0, 1.12, 0, '#1b5e20'); return b.build(); })(),
    mailbox: (() => { const b = new Builder(); b.box(0.6, 1.0, 0.5, 0, 0.6, 0, '#1565c0'); b.cyl(0.3, 0.3, 0.5, 0, 1.1, 0, '#1565c0', Math.PI / 2, 0, 0); return b.build(); })(),
    cone: (() => { const b = new Builder(); b.cyl(0.05, 0.3, 0.8, 0, 0.42, 0, '#ff6d00'); b.cyl(0.18, 0.2, 0.12, 0, 0.45, 0, '#ffffff'); b.box(0.7, 0.05, 0.7, 0, 0.025, 0, '#ff6d00'); return b.build(); })(),
    bench: (() => { const b = new Builder(); b.box(2, 0.12, 0.6, 0, 0.5, 0, '#8d6e63'); b.box(2, 0.6, 0.1, 0, 0.85, -0.28, '#8d6e63'); b.box(0.1, 0.5, 0.5, -0.9, 0.25, 0, '#424242'); b.box(0.1, 0.5, 0.5, 0.9, 0.25, 0, '#424242'); return b.build(); })(),
    crate: (() => { const b = new Builder(); b.box(1.2, 1.2, 1.2, 0, 0.6, 0, '#a1887f'); b.box(1.25, 0.15, 1.25, 0, 1.1, 0, '#795548'); b.box(1.25, 0.15, 1.25, 0, 0.1, 0, '#795548'); return b.build(); })(),
  };
  const byType = {};
  for (const p of props) { (byType[p.type] = byType[p.type] || []).push(p); }
  for (const t of Object.keys(byType)) {
    const list = byType[t];
    const im = new THREE.InstancedMesh(gb[t], mats.vc, list.length);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    list.forEach((p, n) => {
      p.mesh = im; p.n = n; p.y = ground(p.x, p.z, 50) + (t === 'crate' ? 0 : 0.0);
      p.state = 'ok'; p.vx = 0; p.vy = 0; p.vz = 0; p.rx = 0; p.rz = 0; p.t = 0; p.r = t === 'bench' ? 1.1 : t === 'crate' ? 0.8 : 0.45;
      p.home = { x: p.x, y: p.y, z: p.z, ry: p.ry };
      im.setMatrixAt(n, mat(p.x, p.y, p.z, p.ry));
    });
    im.computeBoundingSphere(); im.castShadow = !G.lite;
    scene.add(im); propMeshes[t] = im;
  }
  // a hash for props so cars can find them fast
  for (const p of props) addPropHash(p);
}
const pHash = new Map();
function addPropHash(p) { const k = hkey(Math.floor(p.home.x / HC), Math.floor(p.home.z / HC)); if (!pHash.has(k)) pHash.set(k, []); pHash.get(k).push(p); }
export function nearProps(x, z) {
  const out = []; const i0 = Math.floor(x / HC), j0 = Math.floor(z / HC);
  for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const a = pHash.get(hkey(i, j)); if (a) for (const p of a) out.push(p); }
  return out;
}
export function knockProp(p, vx, vz, power) {
  if (p.state !== 'ok') return false;
  p.state = 'fly'; p.t = 0;
  const sp = Math.max(4, power * 0.6);
  const l = Math.hypot(vx, vz) || 1;
  p.vx = vx / l * sp + rr(-1, 1); p.vz = vz / l * sp + rr(-1, 1); p.vy = rr(4, 7) + power * 0.1;
  p.spx = rr(-8, 8); p.spz = rr(-8, 8);
  return true;
}
function updateProps(dt) {
  const used = new Set();
  for (const p of props) {
    if (p.state === 'ok') continue;
    p.t += dt;
    if (p.state === 'fly') {
      p.vy -= 22 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.spx * dt; p.rz += p.spz * dt;
      const g = ground(p.x, p.z, p.y + 1);
      if (p.y < g) { p.y = g; p.vy = Math.abs(p.vy) * 0.3; p.vx *= 0.6; p.vz *= 0.6; p.spx *= 0.6; p.spz *= 0.6; }
      if (p.t > 4) { p.state = 'gone'; p.mesh.setMatrixAt(p.n, mat(0, -100, 0, 0, 0.001, 0.001, 0.001)); used.add(p.mesh); continue; }
      p.mesh.setMatrixAt(p.n, mat(p.x, p.y, p.z, p.ry, 1, 1, 1, p.rx, p.rz)); used.add(p.mesh);
    } else if (p.state === 'gone' && p.t > 40) {
      Object.assign(p, { x: p.home.x, y: p.home.y, z: p.home.z, rx: 0, rz: 0, state: 'ok' });
      p.mesh.setMatrixAt(p.n, mat(p.x, p.y, p.z, p.ry)); used.add(p.mesh);
    }
  }
  for (const m of used) m.instanceMatrix.needsUpdate = true;
}

// ---------- Paths ----------
function definePaths() {
  const ring = roads[0].pts.map(p => ({ x: p.x, z: p.z }));
  const ringCCW = offsetLoop(ring, 3);
  const ringCW = offsetLoop(ring.slice().reverse(), 3);
  paths.traffic.push(makePath(ringCCW), makePath(ringCW));
  const loops = [[TX[0], TZ[0], TX[5], TZ[4]], [TX[1], TZ[1], TX[4], TZ[3]], [TX[0], TZ[1], TX[2], TZ[4]], [TX[3], TZ[0], TX[5], TZ[2]], [TX[2], TZ[0], TX[4], TZ[3]]];
  for (const [x0, z0, x1, z1] of loops) {
    const r = roundedRect(x0, z0, x1, z1, 8);
    for (const pts of [offsetLoop(r, 3), offsetLoop(r.slice().reverse(), 3)]) {
      const p = makePath(pts, true, { town: true });
      // where this lane enters each intersection
      for (const ix of intersections) {
        const ns = nearestOnPath(p, ix.x, ix.z);
        if (ns.d < 5) {
          const a = pathAt(p, ns.s - 12, {}), b = pathAt(p, ns.s - 8, {});
          const axis = Math.abs(b.x - a.x) > Math.abs(b.z - a.z) ? 'ew' : 'ns';
          // skip if this is a corner turn (lane turns here)
          const c = pathAt(p, ns.s + 10, {});
          const turning = Math.abs(angDiff(a.yaw, c.yaw)) > 0.5;
          if (!turning) p.stops.push({ s: ns.s - 9, ix, axis });
        }
      }
      p.stops.sort((a, b) => a.s - b.s);
      paths.traffic.push(p);
    }
  }
  paths.patrol = paths.traffic;
  // sidewalks
  for (let i = 0; i < TX.length - 1; i++) for (let j = 0; j < TZ.length - 1; j++) {
    const x0 = TX[i] + ROAD_HW + 1.6, x1 = TX[i + 1] - ROAD_HW - 1.6, z0 = TZ[j] + ROAD_HW + 1.6, z1 = TZ[j + 1] - ROAD_HW - 1.6;
    const r = roundedRect(x0, z0, x1, z1, 2);
    paths.peds.push(makePath(rnd() < 0.5 ? r : r.slice().reverse()));
  }
  const pl = POI.plaza; paths.peds.push(makePath(roundedRect(pl.x - 20, pl.z - 34, pl.x + 20, pl.z + 6, 10)));
  paths.peds.push(makePath(roundedRect(-240, 440, 120, 490, 20)));
  paths.peds.push(makePath(roundedRect(-200, 452, 60, 470, 6).reverse()));
  paths.peds.push(makePath(roundedRect(SMALL.x - 70, SMALL.z - 40, SMALL.x + 60, SMALL.z + 40, 20)));
  paths.peds.push(makePath(roundedRect(AIRPORT.x1 - 30, -110, AIRPORT.x1 - 4, 0, 6)));
  const d = POI.dockOut;
  paths.peds.push(makePath([{ x: d.bx - d.ux * 2, z: d.bz - d.uz * 2 }, { x: d.bx + d.ux * 70, z: d.bz + d.uz * 70 }, { x: d.bx + d.ux * 70 + d.vx * 2, z: d.bz + d.uz * 70 + d.vz * 2 }, { x: d.bx - d.ux * 2 + d.vx * 2, z: d.bz - d.uz * 2 + d.vz * 2 }]));
  // where vehicles are parked at the start
  const T = TOWN_Y;
  parked.push({ kind: 'sunny', x: POI.plaza.x + 8, z: POI.plaza.z + 22, yaw: Math.PI / 2 });
  parked.push({ kind: 'taxi', x: POI.taxi.x + 4, z: POI.taxi.z, yaw: 0 });
  parked.push({ kind: 'rocket', x: POI.garage.x - 10, z: POI.garage.z - 12, yaw: 0 });
  parked.push({ kind: 'pickup', x: POI.garage.x + 2, z: POI.garage.z + 12, yaw: Math.PI });
  parked.push({ kind: 'buggy', x: 0, z: 438, yaw: Math.PI / 2 });
  parked.push({ kind: 'bike', x: POI.plaza.x - 6, z: POI.plaza.z + 22, yaw: Math.PI / 2 });
  parked.push({ kind: 'bike', x: POI.summit.x + 5, z: POI.summit.z + 6, yaw: 0 });
  parked.push({ kind: 'heli', x: POI.helipad.x, z: POI.helipad.z, yaw: Math.PI });
  parked.push({ kind: 'heli', x: POI.roofPad.x, z: POI.roofPad.z, yaw: 0, y: POI.roofPad.y });
  parked.push({ kind: 'boat', x: POI.boatSpawn.x, z: POI.boatSpawn.z, yaw: POI.boatSpawn.yaw });
  parked.push({ kind: 'boat', x: BRIDGE.x0 + 70, z: BRIDGE.z - 30, yaw: Math.PI / 2 });
  parked.push({ kind: 'sunny', x: SMALL.x - 70, z: SMALL.z + 20, yaw: 0 });
  parked.push({ kind: 'buggy', x: AIRPORT.x1 - 20, z: 0, yaw: Math.PI });
  // hidden stars (more)
  const more = [
    ['forest', -320, -300], ['peakside', PEAK.x + 70, PEAK.z + 40], ['farnorth', 200, -460], ['west', -470, 120], ['parkrooftop', 0, 0],
    ['plaza', POI.plaza.x, POI.plaza.z - 14], ['garage', POI.garage.x, POI.garage.z], ['isle2', SMALL.x + 20, SMALL.z + 100], ['windfarm', 330, 30], ['harborwater', POI.dockOut.bx + POI.dockOut.ux * 120, POI.dockOut.bz + POI.dockOut.uz * 120],
  ];
  for (const [id, x, z] of more) {
    if (id === 'parkrooftop') { const b = colliders.find(c => c.building && c.top > 20 && inTown(c.x0, c.z0)); if (b) starSpots.push({ x: (b.x0 + b.x1) / 2, y: b.top + 1.4, z: (b.z0 + b.z1) / 2, id }); continue; }
    starSpots.push({ x, z, y: Math.max(ground(x, z), 0.2) + 1.4, id });
  }
  // coin trails on roads
  const ringPts = roads[0].pts;
  for (let i = 0; i < ringPts.length; i += 40) for (let k = 0; k < 6; k++) { const p = ringPts[(i + k * 2) % ringPts.length]; coinSpots.push({ x: p.x, z: p.z, y: p.y + 1.2 }); }
  for (const x of [TX[1], TX[3], TX[5]]) for (let z = TZ[0] + 14; z < TZ[4]; z += 40) coinSpots.push({ x, z, y: TOWN_Y + 1.2 });
  const mr = roads.find(r => r.name === 'Mountain Road').pts;
  for (let i = 10; i < mr.length; i += 18) coinSpots.push({ x: mr[i].x, z: mr[i].z, y: mr[i].y + 1.2 });
}

// ---------- Overview map image ----------
function buildMap() {
  const W = 830, H = 660, sx = W / (X1 - X0), sz = H / (Z1 - Z0);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); const img = g.createImageData(W, H);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const x = X0 + px / sx, z = Z0 + py / sz, h = terrainH(x, z), k = (py * W + px) * 4;
    let r, gg, b;
    if (h < 0) { const d = clamp(-h / 14, 0, 1); r = 70 - d * 40; gg = 170 - d * 70; b = 205 - d * 40; }
    else if (h < 2.4 && !inTown(x, z, 10)) { r = 236; gg = 216; b = 160; }
    else { const t = clamp(h / 120, 0, 1); r = 96 + t * 90; gg = 168 - t * 30; b = 82 + t * 90; }
    if (isRoad(x, z, 0)) { r = 70; gg = 72; b = 78; }
    if (inTown(x, z, -1)) { r = 78; gg = 80; b = 86; }
    img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // buildings and blocks
  g.fillStyle = '#c9c5bb';
  for (let i = 0; i < TX.length - 1; i++) for (let j = 0; j < TZ.length - 1; j++) g.fillRect((TX[i] + ROAD_HW - X0) * sx, (TZ[j] + ROAD_HW - Z0) * sz, (80 - ROAD_HW * 2) * sx, (80 - ROAD_HW * 2) * sz);
  for (const cl of colliders) if (cl.building) { g.fillStyle = '#8f8a80'; g.fillRect((cl.x0 - X0) * sx, (cl.z0 - Z0) * sz, Math.max(1, (cl.x1 - cl.x0) * sx), Math.max(1, (cl.z1 - cl.z0) * sz)); }
  g.fillStyle = '#7fbf5f'; const pl = POI.plaza; g.fillRect((pl.x - 30 - X0) * sx, (pl.z - 44 - Z0) * sz, 60 * sx, 60 * sz);
  g.fillStyle = '#e53935'; g.fillRect((BRIDGE.x0 - X0) * sx, (BRIDGE.z - 3 - Z0) * sz, (BRIDGE.x1 - BRIDGE.x0) * sx, 6 * sz);
  g.fillStyle = '#3d4046'; g.fillRect((AIRPORT.x0 + 28 - X0) * sx, (AIRPORT.z0 + 10 - Z0) * sz, 24 * sx, (AIRPORT.z1 - AIRPORT.z0 - 20) * sz);
  mapCanvas = { canvas: c, sx, sz };
}
export function worldToMap(x, z) { return [(x - X0) * mapCanvas.sx, (z - Z0) * mapCanvas.sz]; }

// ---------- Per-frame world updates ----------
let lastPhase = -1;
const tmpC = new THREE.Color(), RAIN_TOP = new THREE.Color(); let fogN0 = 140, fogF0 = 640;
export function updateWorld(dt, camPos, focus) {
  water.material.userData.time.value = G.time;
  water.position.set(Math.round(camPos.x / 20) * 20, 0, Math.round(camPos.z / 20) * 20);
  sky.position.copy(camPos); stars.position.copy(camPos);
  clouds.position.x = (G.time * 2) % 400 - 200 + camPos.x * 0.6; clouds.position.z = camPos.z * 0.6;
  // day/night
  const t = G.dayT, ang = (t - 0.25) * Math.PI * 2;
  const rn = G.rain || 0;
  const sd = new THREE.Vector3(Math.cos(ang) * 0.6, Math.sin(ang) * (1 - 0.4 * rn), 0.45).normalize(); // v7.3: lower sun in the rain
  const day = smooth(-0.12, 0.25, sd.y), dusk0 = Math.exp(-Math.pow(sd.y / 0.18, 2));
  // v7.1 golden hour: sun 10-35 degrees up -> warm gold light, cool blue sky light, warm hazy horizon
  const gold = sd.y > 0 ? Math.exp(-Math.pow((sd.y - 0.4) / 0.24, 2)) * (1 - rn) : 0, dusk = Math.max(dusk0, gold * 0.55);
  G.night = 1 - day;
  G.sunDir = sd; G.gold = gold;
  const lightDir = sd.y > 0 ? sd : new THREE.Vector3(-sd.x, -sd.y, sd.z);
  sun.position.copy(focus).addScaledVector(lightDir, 200); shadowTarget.position.copy(focus);
  sun.intensity = sd.y > 0 ? 0.3 + 2.0 * day - gold * 0.1 : 0.25;
  sun.color.setRGB(1, lerp(0.88, 0.64, dusk0), lerp(0.72, 0.4, dusk0)).lerp(tmpC.set(0xffa550), gold);
  if (sd.y <= 0) sun.color.setRGB(0.55, 0.65, 1);
  hemi.intensity = (0.35 + 0.85 * day) * (1 + gold * 0.32) * (1 - 0.2 * rn);
  sun.intensity *= 1 - 0.62 * rn;
  hemi.color.set(0xcfe6ff).lerp(tmpC.set(0xa6c4f0), gold); hemi.groundColor.set(0x6b7a4a).lerp(tmpC.set(0x7a6a48), gold);
  const top = tmpC.setRGB(lerp(0.03, 0.24, day), lerp(0.05, 0.52, day), lerp(0.16, 0.86, day));
  sky.material.uniforms.top.value.copy(top); if (rn) sky.material.uniforms.top.value.lerp(RAIN_TOP.copy(top).multiplyScalar(0.5).add(tmpC.setRGB(0.12, 0.14, 0.17)), rn);
  const hor = new THREE.Color().setRGB(lerp(0.08, 0.8, day), lerp(0.1, 0.87, day), lerp(0.22, 0.93, day)).lerp(new THREE.Color(1, 0.72, 0.5), dusk * 0.6).lerp(tmpC.set(1, 0.7, 0.42), gold * 0.55);
  if (rn) hor.lerp(tmpC.setRGB(0.5, 0.54, 0.58).multiplyScalar(0.55 + 0.45 * day), rn * 0.85);
  sky.material.uniforms.hor.value.copy(hor); sky.material.uniforms.uRain.value = rn;
  sky.material.uniforms.sunDir.value.copy(sd); sky.material.uniforms.uTime.value = G.time; sky.material.uniforms.dusk.value = dusk * (1 - 0.8 * rn); sky.material.uniforms.nightK.value = G.night;
  windU.value = G.time;
  sky.material.uniforms.sunCol.value.setRGB(1, lerp(0.95, 0.7, dusk), lerp(0.8, 0.5, dusk)).multiplyScalar(sd.y > -0.05 ? 1 - 0.85 * rn : 0);
  G.scene.fog.color.copy(hor);
  { const fg = G.scene.fog; if (rn === 0) { fogN0 = fg.near; fogF0 = fg.far; } else { fg.near = fogN0 * (1 - 0.45 * rn); fg.far = fogF0 * (1 - 0.4 * rn); } }
  stars.material.opacity = smooth(0.45, 0.9, G.night) * (0.85 + 0.15 * Math.sin(G.time * 2.4));
  clouds.material.emissiveIntensity = (0.1 + 0.3 * day) * (1 - 0.7 * rn);
  clouds.material.color.setRGB(lerp(0.25, 1, day), lerp(0.27, 1, day), lerp(0.4, 1, day)).lerp(new THREE.Color(1, 0.75, 0.6), dusk * 0.5).lerp(tmpC.set(1, 0.84, 0.62), gold * 0.5);
  clouds.material.emissive.setRGB(1, lerp(1, 0.78, gold), lerp(1, 0.5, gold));
  if (rn) clouds.material.color.multiplyScalar(1 - 0.5 * rn);
  const lit = smooth(0.35, 0.7, G.night);
  mats.wallA.emissiveIntensity = lit * 0.95; mats.wallB.emissiveIntensity = lit * 0.95;
  mats.vcGlow.emissiveIntensity = lit * 0.5;
  lampsMesh.material.emissiveIntensity = lit * 1.6;
  water.material.color.setRGB(lerp(0.03, 0.1, day), lerp(0.12, 0.5, day), lerp(0.2, 0.66, day));
  water.material.userData.sky.value.copy(hor).lerp(top, 0.3); water.material.userData.day.value = day;
  if (beam) { beam.material.opacity = Math.max(lit * 0.28, gold * 0.15); beam.rotation.y = G.time * 0.85; }
  // traffic lights (only when they change)
  const phase = Math.floor(G.time * 4);
  if (phase !== lastPhase) {
    lastPhase = phase;
    const cols = { g: 0x33ff66, y: 0xffcc00, r: 0xff3333 };
    for (const axis of ['ns', 'ew']) {
      const im = lightBulbs[axis];
      intersections.forEach((ix, k) => im.setColorAt(k, tmpC.setHex(cols[lightState(ix, axis)])));
      im.instanceColor.needsUpdate = true;
    }
  }
  for (const s of spinners) s.update(G.time);
  updateProps(dt);
  // hide far chunks
  const far = G.farDist || (G.lite ? 520 : 900);
  for (const c of chunked) c.obj.visible = Math.hypot(c.x - camPos.x, c.z - camPos.z) < far + c.r;
}

// v4: lots of extra little details all over the island.
// Everything is merged into a few big meshes or instanced, so it stays fast.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { Builder, canvasTex, mat, smooth, lerp } from './util.js';
import {
  TOWN_Y, TX, TZ, ROAD_HW, TOWN, AIRPORT, BRIDGE, SMALL, PEAK, POI, lots, townTrees, props, parked, starSpots, coinSpots,
  skyscrapers, chunked, terrainH, isRoad, inTown, coastR, queryColliders, addCollider, getMats, waveH,
  swayMat,
} from './world.js';

// own seeded random so the details are the same every time
let seed = 4242;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const rr = (a, b) => a + rnd() * (b - a);
const rpick = a => a[(rnd() * a.length) | 0];

const nightMats = []; // [material, kind]
let gulls = null, gullData = [], boats = null, boatData = [], foamTex = null, moon = null;
const used = []; // spots already taken by new things: [x, z, r]
export const benchSpots = [];

function free(x, z, r, opts = {}) {
  for (const c of queryColliders(x, z, r + 2)) {
    if (c.type === 'box') { if (x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) return false; }
    else if (Math.hypot(x - c.x, z - c.z) < c.r + r) return false;
  }
  for (const [ux, uz, ur] of used) if (Math.hypot(x - ux, z - uz) < ur + r) return false;
  for (const s of starSpots) if (Math.hypot(x - s.x, z - s.z) < r + 3) return false;
  for (const s of coinSpots) if (s && s.x !== undefined && Math.hypot(x - s.x, z - s.z) < r + 2) return false;
  for (const p of parked) if (Math.hypot(x - p.x, z - p.z) < r + 7) return false;
  for (const v of G.vehicles || []) if (v.pos && Math.hypot(x - v.pos.x, z - v.pos.z) < r + 6) return false;
  if (!opts.props) for (const p of props) if (Math.hypot(x - p.x, z - p.z) < r + 1) return false;
  for (const k of ['range', 'dealer', 'garage', 'taxi', 'plaza', 'bank', 'station', 'pizza', 'ferris', 'shack', 'gas', 'mtnStart', 'raceStart']) {
    const q = POI[k]; if (q && q.x !== undefined && Math.hypot(x - q.x, z - q.z) < r + (k === 'range' ? 22 : k === 'ferris' ? 40 : 9)) return false;
  }
  return true;
}
const take = (x, z, r) => used.push([x, z, r]);
const _dc = new THREE.Color();
const dark = c => '#' + _dc.set(c).multiplyScalar(0.78).getHexString();

// ---------- shop sign atlas ----------
const SHOPS = [
  ['SUNNY CAFE', '#6d4c41'], ['BOOKS', '#1565c0'], ['TOY TOWN', '#e53935'], ['BAKERY', '#f9a825'], ['ICE CREAM', '#ec407a'], ['SURF SHOP', '#00897b'],
  ['GAME ZONE', '#5e35b1'], ['FLOWERS', '#43a047'], ['PET SHOP', '#fb8c00'], ['DINER', '#c62828'], ['MUSIC', '#283593'], ['HARDWARE', '#546e7a'],
  ['SHOES', '#8e24aa'], ['TACOS', '#ef6c00'], ['DONUTS', '#d81b60'], ['SUSHI', '#00838f'], ['BIKES', '#2e7d32'], ['CANDY', '#f06292'],
  ['COMICS', '#fdd835'], ['FRUIT', '#7cb342'], ['NOODLES', '#bf360c'], ['GYM', '#37474f'], ['ART', '#7b1fa2'], ['GIFTS', '#0277bd'],
  ['BUS', '#1e88e5'], ['AIRPORT', '#263238'], ['FISH & CHIPS', '#0d47a1'], ['HARBOR', '#004d40'], ['TIKI BAR', '#795548'], ['HOTEL', '#4a148c'], ['MARKET', '#33691e'], ['SNACKS', '#e65100'],
];
const AC = 4, AR = 8;
function makeAtlas() {
  return canvasTex(1024, 512, (g, w, h) => {
    const cw = w / AC, ch = h / AR;
    SHOPS.forEach(([name, col], i) => {
      const x = (i % AC) * cw, y = Math.floor(i / AC) * ch;
      g.fillStyle = col; g.fillRect(x, y, cw, ch);
      g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.strokeRect(x + 5, y + 5, cw - 10, ch - 10);
      g.fillStyle = col === '#fdd835' ? '#3e2723' : '#ffffff';
      let fs = 40; g.font = `900 ${fs}px sans-serif`;
      while (g.measureText(name).width > cw - 26 && fs > 16) { fs -= 2; g.font = `900 ${fs}px sans-serif`; }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x + cw / 2, y + ch / 2 + 2);
    });
  }, false);
}
function signQuad(b, idx, cx, y, z, w, hgt, dir) { // dir = +1 faces +z, -1 faces -z, 'x+' / 'x-' faces +x / -x
  const u0 = (idx % AC) / AC, u1 = u0 + 1 / AC, r = Math.floor(idx / AC), v1 = 1 - r / AR, v0 = 1 - (r + 1) / AR;
  const V = THREE.Vector3, uv = [u0, v0, u1, v0, u1, v1, u0, v1];
  if (dir === 1) b.quad(new V(cx - w / 2, y, z), new V(cx + w / 2, y, z), new V(cx + w / 2, y + hgt, z), new V(cx - w / 2, y + hgt, z), '#ffffff', uv);
  else if (dir === -1) b.quad(new V(cx + w / 2, y, z), new V(cx - w / 2, y, z), new V(cx - w / 2, y + hgt, z), new V(cx + w / 2, y + hgt, z), '#ffffff', uv);
  else if (dir === 'x+') b.quad(new V(cx, y, z + w / 2), new V(cx, y, z - w / 2), new V(cx, y + hgt, z - w / 2), new V(cx, y + hgt, z + w / 2), '#ffffff', uv);
  else b.quad(new V(cx, y, z - w / 2), new V(cx, y, z + w / 2), new V(cx, y + hgt, z + w / 2), new V(cx, y + hgt, z - w / 2), '#ffffff', uv);
}

// simple parked car, merged into a builder (one draw call for all of them)
function carInto(b, x, y, z, yaw, color) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const P = (lx, lz) => [x + s * lz + c * lx, z + c * lz - s * lx];
  const box = (w, h, d, lx, ly, lz, col) => { const [px, pz] = P(lx, lz); b.box(w, h, d, px, y + ly, pz, col, 0, yaw, 0); };
  box(1.9, 0.62, 4.3, 0, 0.62, 0, color);
  box(1.7, 0.55, 2.2, 0, 1.2, -0.25, '#2b3a46');
  box(1.72, 0.08, 2.0, 0, 1.5, -0.25, color);
  box(1.95, 0.22, 0.2, 0, 0.42, 2.17, '#cfd8dc'); box(1.95, 0.22, 0.2, 0, 0.42, -2.17, '#cfd8dc');
  box(0.38, 0.16, 0.06, -0.62, 0.78, 2.16, '#fff8e1'); box(0.38, 0.16, 0.06, 0.62, 0.78, 2.16, '#fff8e1');
  box(0.38, 0.14, 0.06, -0.62, 0.78, -2.16, '#e53935'); box(0.38, 0.14, 0.06, 0.62, 0.78, -2.16, '#e53935');
  for (const [lx, lz] of [[-0.88, 1.35], [0.88, 1.35], [-0.88, -1.35], [0.88, -1.35]]) { const [px, pz] = P(lx, lz); b.cyl(0.36, 0.36, 0.26, px, y + 0.36, pz, '#212121', 0, yaw, Math.PI / 2, 10); }
}

export function initDetail(scene) {
  const m = getMats(), lite = G.lite;
  const Y = TOWN_Y + 0.3;
  const det = new Builder(), glow = new Builder(), shop = new Builder(), signs = new Builder(true), paint = new Builder(), lights = new Builder();
  const atlas = makeAtlas();
  const signMat = new THREE.MeshLambertMaterial({ map: atlas, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 0.05, side: THREE.FrontSide });
  const shopMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffcf8a, emissiveIntensity: 0 });
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  nightMats.push([signMat, 'sign'], [shopMat, 'shop'], [lightMat, 'light']);

  // ---------- Town buildings ----------
  let si = 0;
  for (const L of lots) {
    const { x0, x1, z0, z1, h, y0 } = L, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, top = y0 + h;
    const floors = Math.round(h / 3.6);
    const frontZ = z1 > L.bz1 - 7, backZ = z0 < L.bz0 + 7, sideX1 = x1 > L.bx1 - 7, sideX0 = x0 < L.bx0 + 7;
    // stone base band
    det.box(w + 0.24, 0.75, 0.12, cx, y0 + 0.37, z1 + 0.06, '#8d8780'); det.box(w + 0.24, 0.75, 0.12, cx, y0 + 0.37, z0 - 0.06, '#8d8780');
    det.box(0.12, 0.75, d, x1 + 0.06, y0 + 0.37, cz, '#8d8780'); det.box(0.12, 0.75, d, x0 - 0.06, y0 + 0.37, cz, '#8d8780');
    // floor ledges
    if (!lite) for (let k = 1; k < Math.min(floors, 14); k++) {
      const y = y0 + k * 3.6 + 0.02;
      det.box(w + 0.3, 0.16, 0.22, cx, y, z1 + 0.11, '#f3efe6'); det.box(w + 0.3, 0.16, 0.22, cx, y, z0 - 0.11, '#f3efe6');
      det.box(0.22, 0.16, d, x1 + 0.11, y, cz, '#f3efe6'); det.box(0.22, 0.16, d, x0 - 0.11, y, cz, '#f3efe6');
    }
    // top cornice
    det.box(w + 0.7, 0.5, 0.45, cx, top - 0.25, z1 + 0.2, '#e0dbd0'); det.box(w + 0.7, 0.5, 0.45, cx, top - 0.25, z0 - 0.2, '#e0dbd0');
    det.box(0.45, 0.5, d + 0.7, x1 + 0.2, top - 0.25, cz, '#e0dbd0'); det.box(0.45, 0.5, d + 0.7, x0 - 0.2, top - 0.25, cz, '#e0dbd0');
    // shop fronts on the street sides
    for (const [on, zf, dir] of [[frontZ, z1, 1], [backZ, z0, -1]]) {
      if (!on || L.pizza) continue;
      const zo = zf + dir * 0.08;
      const panes = Math.max(2, Math.round((w - 3) / 3));
      const gx0 = x0 + 0.9, gx1 = x1 - 0.9;
      for (let k = 0; k < panes; k++) {
        const a = gx0 + (gx1 - gx0) * k / panes, b = gx0 + (gx1 - gx0) * (k + 1) / panes, mid = (a + b) / 2;
        if (dir === 1 && Math.abs(mid - cx) < 1.6) continue; // the door
        shop.box(b - a - 0.25, 2.2, 0.1, mid, y0 + 1.85, zo, rpick(['#3b5466', '#41606f', '#36495a']));
        det.box(0.16, 2.4, 0.16, a, y0 + 1.85, zo, '#2f2f2f');
      }
      det.box(gx1 - gx0 + 0.2, 0.18, 0.2, cx, y0 + 3.0, zo, '#2f2f2f'); det.box(gx1 - gx0 + 0.2, 0.25, 0.3, cx, y0 + 0.75, zo + dir * 0.05, '#bdbdbd');
      if (dir === -1) det.box(1.8, 2.5, 0.12, cx, y0 + 1.25, zf - 0.06, '#5a3d2b');
      // shop sign with a name, above the awning
      const sw = Math.min(w * 0.62, 10);
      det.box(sw + 0.3, 1.45, 0.16, cx, y0 + 4.45, zf + dir * 0.09, '#263238');
      signQuad(signs, si++ % 24, cx, y0 + 3.85, zf + dir * 0.19, sw, sw / 4.2 > 1.25 ? 1.25 : sw / 4.2, dir);
    }
    // balconies on taller homes
    if (!lite && frontZ && floors >= 4 && h < 50 && rnd() < 0.5) {
      const u = Math.max(1, Math.round(w / 4)), tw = w / u, rail = rpick(['#37474f', '#ffffff', '#6d4c41']);
      for (let k = 2; k < Math.min(floors, 9); k++) for (let i = 1; i < u; i += 2) {
        const bx = x0 + (i + 0.5) * tw, y = y0 + k * 3.6 + 0.08;
        det.box(tw * 0.85, 0.15, 1.1, bx, y, z1 + 0.55, '#cfcac0');
        det.box(tw * 0.85, 0.8, 0.07, bx, y + 0.47, z1 + 1.07, rail);
        det.box(0.07, 0.8, 1.1, bx - tw * 0.42, y + 0.47, z1 + 0.55, rail); det.box(0.07, 0.8, 1.1, bx + tw * 0.42, y + 0.47, z1 + 0.55, rail);
        if (rnd() < 0.35) det.sphere(0.32, bx - tw * 0.25, y + 0.35, z1 + 0.6, rpick(['#43a047', '#e91e63', '#ffb300']), 1, 1, 1, 6);
      }
    }
    // fire escape on a street side
    if (!lite && (sideX1 || sideX0) && floors >= 3 && h < 45 && rnd() < 0.45) {
      const s = sideX1 ? 1 : -1, xf = sideX1 ? x1 : x0, zc = cz + rr(-d * 0.2, d * 0.2), col = '#263238';
      for (let k = 1; k < Math.min(floors, 10); k++) {
        const y = y0 + k * 3.6;
        det.box(1.2, 0.1, 4, xf + s * 0.6, y, zc, col);
        det.box(0.06, 0.9, 4, xf + s * 1.2, y + 0.45, zc, col);
        det.box(0.06, 0.9, 0.06, xf + s * 1.2, y + 0.45, zc - 2, col); det.box(0.06, 0.9, 0.06, xf + s * 1.2, y + 0.45, zc + 2, col);
        if (k < Math.min(floors, 10) - 1) det.box(0.8, 0.1, Math.hypot(3.6, 3.4), xf + s * 0.6, y + 1.8, zc, col, -Math.atan2(3.6, 3.4) * (k % 2 ? 1 : -1), 0, 0);
      }
    }
    // roof extras
    if (h < 30 && rnd() < 0.3) {
      const n = 2 + (rnd() * 3 | 0), px = rr(x0 + 3, x1 - 3), pz = rr(z0 + 3, z1 - 5);
      for (let k = 0; k < n; k++) { det.box(1.6, 0.08, 2.6, px - (n - 1) * 0.9 + k * 1.8, top + 1.0, pz, '#1a237e', -0.45, 0, 0); det.box(0.1, 0.6, 0.1, px - (n - 1) * 0.9 + k * 1.8, top + 0.6, pz + 0.9, '#9e9e9e'); }
    }
    if (rnd() < 0.5) { const vx = rr(x0 + 1.5, x1 - 1.5), vz = rr(z0 + 1.5, z1 - 1.5); det.cyl(0.25, 0.25, 1.4, vx, top + 0.9, vz, '#9e9e9e', 0, 0, 0, 8); det.cyl(0.4, 0.4, 0.15, vx, top + 1.65, vz, '#757575', 0, 0, 0, 8); }
    if (rnd() < 0.25) { const dx = rr(x0 + 2, x1 - 2), dz = rr(z0 + 2, z1 - 2); det.cyl(0.06, 0.06, 1.2, dx, top + 1, dz, '#bdbdbd', 0, 0, 0, 6); det.sphere(0.6, dx, top + 1.7, dz, '#eeeeee', 1, 1, 0.3, 8); }
  }
  // skyscraper plazas: flags and planters
  for (const s of skyscrapers) {
    const { x, z, y } = s.door;
    for (const ox of [-6, 6]) { det.box(1.4, 0.8, 1.4, x + ox, y + 0.4, z + 1.5, '#9e9e9e'); det.sphere(0.8, x + ox, y + 1.1, z + 1.5, '#388e3c', 1, 0.8, 1, 7); }
    for (const [ox, fc] of [[-10, '#e53935'], [-12, '#1e88e5'], [10, '#fdd835'], [12, '#43a047']]) {
      det.cyl(0.08, 0.1, 8, x + ox, y + 4, z + 3, '#e0e0e0', 0, 0, 0, 6); det.box(0.05, 1.2, 1.9, x + ox, y + 7.2, z + 3 + 1, fc);
    }
  }

  // ---------- Streets ----------
  const SY = TOWN_Y + 0.06;
  for (const x of TX) for (let k = 0; k < TZ.length - 1; k++) { // north-south streets
    const a = TZ[k] + 10.5, b = TZ[k + 1] - 10.5, mid = (a + b) / 2;
    for (const o of [-4.2, 4.2]) paint.box(0.18, 0.02, b - a, x + o, SY + 0.01, mid, '#f4f4f4');
    paint.box(ROAD_HW * 2 - 0.6, 0.02, 0.45, x, SY + 0.01, a, '#f4f4f4'); paint.box(ROAD_HW * 2 - 0.6, 0.02, 0.45, x, SY + 0.01, b, '#f4f4f4');
  }
  for (const z of TZ) for (let k = 0; k < TX.length - 1; k++) { // east-west streets
    const a = TX[k] + 10.5, b = TX[k + 1] - 10.5, mid = (a + b) / 2;
    for (const o of [-4.2, 4.2]) paint.box(b - a, 0.02, 0.18, mid, SY + 0.01, z + o, '#f4f4f4');
    paint.box(0.45, 0.02, ROAD_HW * 2 - 0.6, a, SY + 0.01, z, '#f4f4f4'); paint.box(0.45, 0.02, ROAD_HW * 2 - 0.6, b, SY + 0.01, z, '#f4f4f4');
  }
  // manholes and drain grates
  for (let k = 0; k < 60; k++) {
    const vert = rnd() < 0.5, x = vert ? rpick(TX) + rr(-2.5, 2.5) : rr(TOWN.x0 + 20, TOWN.x1 - 20), z = vert ? rr(TOWN.z0 + 20, TOWN.z1 - 20) : rpick(TZ) + rr(-2.5, 2.5);
    paint.cyl(0.6, 0.6, 0.03, x, SY + 0.015, z, '#2e3136', 0, 0, 0, 12);
  }
  // curbs and corner ramps around every block
  for (let i = 0; i < TX.length - 1; i++) for (let j = 0; j < TZ.length - 1; j++) {
    const bx0 = TX[i] + ROAD_HW, bx1 = TX[i + 1] - ROAD_HW, bz0 = TZ[j] + ROAD_HW, bz1 = TZ[j + 1] - ROAD_HW, cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
    const cw = '#d9d6ce';
    det.box(bx1 - bx0, 0.34, 0.28, cx, TOWN_Y + 0.17, bz0 + 0.14, cw); det.box(bx1 - bx0, 0.34, 0.28, cx, TOWN_Y + 0.17, bz1 - 0.14, cw);
    det.box(0.28, 0.34, bz1 - bz0, bx0 + 0.14, TOWN_Y + 0.17, cz, cw); det.box(0.28, 0.34, bz1 - bz0, bx1 - 0.14, TOWN_Y + 0.17, cz, cw);
    // sidewalk tile lines
    if (!lite) {
      for (let x = bx0 + 3; x < bx1 - 1; x += 3) { paint.box(0.06, 0.01, 3.2, x, Y + 0.012, bz0 + 1.7, '#a8a59d'); paint.box(0.06, 0.01, 3.2, x, Y + 0.012, bz1 - 1.7, '#a8a59d'); }
      for (let z = bz0 + 3; z < bz1 - 1; z += 3) { paint.box(3.2, 0.01, 0.06, bx0 + 1.7, Y + 0.012, z, '#a8a59d'); paint.box(3.2, 0.01, 0.06, bx1 - 1.7, Y + 0.012, z, '#a8a59d'); }
    }
  }
  // spots used by lamps, trees and props on the sidewalks
  for (const [x, z] of POI.lampPos || []) take(x, z, 1.2);
  for (const [x, z] of townTrees) take(x, z, 1.6);
  // street furniture along the sidewalk edge
  const edgeSpots = [];
  for (let i = 0; i < TX.length - 1; i++) for (let j = 0; j < TZ.length - 1; j++) {
    const bx0 = TX[i] + ROAD_HW, bx1 = TX[i + 1] - ROAD_HW, bz0 = TZ[j] + ROAD_HW, bz1 = TZ[j + 1] - ROAD_HW;
    for (let t = 9; t < bx1 - bx0 - 6; t += 11) { edgeSpots.push([bx0 + t, bz0 + 0.95, 0], [bx0 + t, bz1 - 0.95, Math.PI]); }
    for (let t = 9; t < bz1 - bz0 - 6; t += 11) { edgeSpots.push([bx0 + 0.95, bz0 + t, Math.PI / 2], [bx1 - 0.95, bz0 + t, -Math.PI / 2]); }
  }
  let nBus = 0;
  for (const [x, z, yaw] of edgeSpots) {
    const r = rnd();
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const P = (lx, lz) => [x + c * lx + s * lz, z - s * lx + c * lz]; // lz points away from the street
    if (r < 0.05 && nBus < 8) { // bus stop
      const [bx, bz] = P(0, 2.5);
      if (!free(bx, bz, 2.4, { props: true })) continue;
      take(bx, bz, 3); nBus++;
      const box = (w, h, d, lx, ly, lz, col, b = det) => { const [px, pz] = P(lx, lz); b.box(w, h, d, px, Y + ly, pz, col, 0, yaw, 0); };
      box(4.2, 0.12, 1.8, 0, 2.6, 0.2 + 2.3, '#1e88e5');
      box(4, 2.3, 0.06, 0, 1.3, 2.3 + 0.95, '#b3e5fc', shop);
      box(0.08, 2.5, 1.8, -2, 1.3, 2.5, '#90a4ae'); box(0.08, 2.5, 1.8, 2, 1.3, 2.5, '#90a4ae');
      box(3, 0.12, 0.6, 0, 0.55, 2.3 + 0.55, '#8d6e63');
      box(0.1, 3, 0.1, 2.6, 1.5, 1.2, '#607d8b');
      const [sx, sz] = P(2.6, 1.2); det.box(0.9, 0.9, 0.08, sx, Y + 3.1, sz, '#1e88e5', 0, yaw, 0);
      const [gx, gz] = P(2.6, 1.14);
      signQuad(signs, 24, gx, Y + 2.78, gz, 0.8, 0.6, yaw === 0 ? -1 : yaw === Math.PI ? 1 : yaw > 0 ? 'x-' : 'x+');
      const [cx2, cz2] = P(0, 2.5);
      addCollider({ type: 'box', x0: cx2 - (Math.abs(c) > 0.5 ? 2.1 : 0.9), x1: cx2 + (Math.abs(c) > 0.5 ? 2.1 : 0.9), z0: cz2 - (Math.abs(c) > 0.5 ? 0.9 : 2.1), z1: cz2 + (Math.abs(c) > 0.5 ? 0.9 : 2.1), top: Y + 2.7, roof: true });
      continue;
    }
    if (!free(x, z, 0.8)) continue;
    take(x, z, 0.9);
    const box = (w, h, d, lx, ly, lz, col) => { const [px, pz] = P(lx, lz); det.box(w, h, d, px, Y + ly, pz, col, 0, yaw, 0); };
    if (r < 0.32) { // planter with flowers
      box(1.6, 0.6, 0.7, 0, 0.3, 0, '#8d6e63'); box(1.5, 0.08, 0.6, 0, 0.6, 0, '#4e342e');
      for (let k = 0; k < 5; k++) { const [px, pz] = P(-0.6 + k * 0.3, rr(-0.15, 0.15)); det.sphere(0.16, px, Y + 0.75 + rr(0, 0.1), pz, rpick(['#e91e63', '#ffeb3b', '#ab47bc', '#ff7043', '#ffffff']), 1, 1, 1, 6); }
      box(1.4, 0.1, 0.5, 0, 0.68, 0, '#558b2f');
    } else if (r < 0.48) { // bench facing the street
      benchSpots.push([x, z, yaw]);
      box(1.9, 0.1, 0.5, 0, 0.48, 0.1, '#a1887f'); box(1.9, 0.5, 0.08, 0, 0.8, 0.35, '#a1887f');
      box(0.08, 0.48, 0.5, -0.85, 0.24, 0.1, '#37474f'); box(0.08, 0.48, 0.5, 0.85, 0.24, 0.1, '#37474f');
    } else if (r < 0.58) { // newspaper boxes
      box(0.5, 1.0, 0.45, -0.35, 0.5, 0, '#e53935'); box(0.5, 1.0, 0.45, 0.25, 0.5, 0, '#1565c0'); box(0.42, 0.3, 0.05, -0.35, 0.8, -0.23, '#fafafa');
    } else if (r < 0.66) { // bike rack with a bike
      for (const lx of [-0.6, 0, 0.6]) box(0.06, 0.8, 0.6, lx, 0.4, 0, '#9e9e9e');
      const [px, pz] = P(0.3, 0); det.cyl(0.34, 0.34, 0.05, px, Y + 0.36, pz, '#212121', Math.PI / 2, yaw + Math.PI / 2, 0, 10);
      const [qx, qz] = P(0.3, 0.9); det.cyl(0.34, 0.34, 0.05, qx, Y + 0.36, qz, '#212121', Math.PI / 2, yaw + Math.PI / 2, 0, 10);
      box(0.05, 0.05, 0.9, 0.3, 0.6, 0.45, rpick(['#e53935', '#00897b', '#fdd835']));
    } else if (r < 0.72) { // parking meter
      box(0.08, 1.1, 0.08, 0, 0.55, 0, '#455a64'); box(0.25, 0.35, 0.2, 0, 1.25, 0, '#78909c');
    }
  }
  // street name signs at intersections
  const streetNames = ['Palm St', 'Ocean Ave', 'Main St', 'Sunset Blvd', 'Harbor Rd', 'Cherry Ln'];
  for (const x of TX) for (const z of TZ) {
    const px = x - ROAD_HW - 0.6, pz = z - ROAD_HW - 0.6;
    det.cyl(0.05, 0.05, 3, px, Y + 1.5, pz, '#455a64', 0, 0, 0, 6);
    det.box(1.6, 0.3, 0.05, px + 0.7, Y + 3, pz, '#2e7d32'); det.box(0.05, 0.3, 1.6, px, Y + 2.7, pz + 0.7, '#2e7d32');
  }
  void streetNames;
  // parked cars along the curbs
  const cars = new Builder();
  const carCols = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#fafafa', '#212121', '#8e24aa', '#ff7043', '#90a4ae', '#00acc1', '#6d4c41', '#c0ca33'];
  const fill = lite ? 0.12 : 0.32;
  const tryCar = (x, z, yaw) => {
    if (rnd() > fill) return;
    if (!free(x, z, 2.4)) return;
    take(x, z, 2.6);
    carInto(cars, x, TOWN_Y + 0.05, z, yaw, rpick(carCols));
    const along = Math.abs(Math.sin(yaw)) > 0.5; // along x
    addCollider({ type: 'box', x0: x - (along ? 2.2 : 1), x1: x + (along ? 2.2 : 1), z0: z - (along ? 1 : 2.2), z1: z + (along ? 1 : 2.2), top: TOWN_Y + 1.6, roof: false });
  };
  for (const x of TX) for (let k = 0; k < TZ.length - 1; k++) for (let z = TZ[k] + 16; z < TZ[k + 1] - 14; z += 6.2) { tryCar(x - 5.1, z, 0); tryCar(x + 5.1, z, Math.PI); }
  for (const z of TZ) for (let k = 0; k < TX.length - 1; k++) for (let x = TX[k] + 16; x < TX[k + 1] - 14; x += 6.2) { tryCar(x, z - 5.1, Math.PI / 2); tryCar(x, z + 5.1, -Math.PI / 2); }

  // ---------- Harbor ----------
  if (POI.dockOut) {
    const { ux, uz, vx, vz, bx, bz } = POI.dockOut, ang = Math.atan2(ux, uz);
    // bollards and lamps along the main pier
    for (let t = 4; t < 76; t += 6) for (const q of [-1, 1]) {
      const x = bx + ux * t + vx * q * 2.7, z = bz + uz * t + vz * q * 2.7;
      det.cyl(0.18, 0.22, 0.5, x, 1.95, z, '#37474f', 0, 0, 0, 8);
    }
    for (let t = 8; t < 76; t += 16) for (const q of [-1, 1]) {
      const x = bx + ux * t + vx * q * 2.6, z = bz + uz * t + vz * q * 2.6;
      det.cyl(0.08, 0.1, 4, x, 3.7, z, '#263238', 0, 0, 0, 6); glow.sphere(0.32, x, 5.8, z, '#fff3c4', 1, 1, 1, 8);
    }
    // life rings and rope coils
    for (let t = 20; t < 76; t += 24) { const x = bx + ux * t + vx * 2.9, z = bz + uz * t + vz * 2.9; det.cyl(0.4, 0.4, 0.12, x, 2.3, z, '#ff5722', Math.PI / 2, ang + Math.PI / 2, 0, 12); }
    // shipping containers on land (axis aligned so they block nicely)
    const cCols = ['#c62828', '#1565c0', '#2e7d32', '#f9a825', '#6a1b9a', '#ef6c00', '#00838f'];
    let nC = 0;
    for (let a = -36; a <= 36 && nC < (lite ? 6 : 14); a += 6.5) for (let b = 14; b <= 30 && nC < (lite ? 6 : 14); b += 3.2) {
      const x = bx - ux * b + vx * a, z = bz - uz * b + vz * a, h = terrainH(x, z);
      if (h < 0.8 || h > 7 || isRoad(x, z, 4)) continue;
      const alongX = Math.abs(ux) > Math.abs(uz); // long side across the shore
      const hw = alongX ? 1.25 : 3.1, hd = alongX ? 3.1 : 1.25;
      if (!free(x, z, 3.3)) continue;
      if (Math.abs(terrainH(x + hw, z + hd) - terrainH(x - hw, z - hd)) > 1.2) continue;
      take(x, z, 3.4);
      const stack = 1 + (rnd() < 0.5 ? 1 : 0);
      for (let k = 0; k < stack; k++) {
        const col = rpick(cCols);
        det.box(hw * 2, 2.5, hd * 2, x, h + 1.25 + k * 2.55, z, col);
        for (let r = -2; r <= 2; r++) det.box(alongX ? hw * 2 + 0.06 : 0.12, 2.3, alongX ? 0.12 : hd * 2 + 0.06, x + (alongX ? 0 : r * hw * 0.38), h + 1.25 + k * 2.55, z + (alongX ? r * hd * 0.38 : 0), dark(col));
      }
      addCollider({ type: 'box', x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, top: h + stack * 2.55, roof: true });
      nC++;
    }
    // barrels and a fish shop
    for (let k = 0; k < 8; k++) {
      const x = bx - ux * rr(3, 8) + vx * rr(-12, -6), z = bz - uz * rr(3, 8) + vz * rr(-12, -6), h = terrainH(x, z);
      if (h < 0.5 || !free(x, z, 0.6, { props: true })) continue; take(x, z, 0.6);
      det.cyl(0.45, 0.45, 1.1, x, h + 0.55, z, rpick(['#1565c0', '#c62828', '#558b2f']), 0, 0, 0, 10);
    }
    {
      const x = bx - ux * 10 - vx * 34, z = bz - uz * 10 - vz * 34, h = terrainH(x, z);
      if (h > 0.6 && free(x, z, 4)) {
        take(x, z, 4.5);
        det.box(7, 3.4, 5, x, h + 1.7, z, '#fff8e1'); det.box(7.6, 0.4, 5.6, x, h + 3.6, z, '#1565c0');
        det.box(6.4, 0.2, 1.4, x, h + 2.7, z + 3, '#ffffff', -0.3, 0, 0); det.box(6.4, 0.2, 1.4, x, h + 2.7, z - 3, '#1565c0', 0.3, 0, 0);
        det.box(1.4, 2.2, 0.1, x, h + 1.1, z + 2.55, '#6d4c41');
        signQuad(signs, 26, x, h + 4.0, z + 2.55, 5.6, 1.2, 1);
        signQuad(signs, 26, x, h + 4.0, z - 2.55, 5.6, 1.2, -1);
        det.box(5.8, 1.4, 0.12, x, h + 4.6, z + 2.5, '#0d47a1'); det.box(5.8, 1.4, 0.12, x, h + 4.6, z - 2.5, '#0d47a1');
        addCollider({ type: 'box', x0: x - 3.5, x1: x + 3.5, z0: z - 2.5, z1: z + 2.5, top: h + 3.8, roof: true, building: true });
      }
    }
    // little boats tied to the pier that bob on the waves
    const bb = new Builder();
    bb.box(1.8, 0.7, 4.6, 0, 0.1, 0, '#ffffff'); bb.box(1.9, 0.18, 4.7, 0, 0.5, 0, '#1565c0'); bb.box(1.2, 0.8, 1.4, 0, 0.8, -0.6, '#eceff1');
    bb.box(1.0, 0.4, 0.06, 0, 0.95, 0.12, '#4fc3f7'); bb.cyl(0.04, 0.04, 3, 0, 1.9, -0.6, '#bdbdbd', 0, 0, 0, 5);
    const bCols = ['#ffffff', '#ffeb3b', '#ef5350', '#80deea', '#a5d6a7', '#ffcc80'];
    boats = new THREE.InstancedMesh(bb.build(), m.vc, 8);
    for (let k = 0; k < 8; k++) {
      const t = 14 + (k >> 1) * 15, q = k % 2 ? 1 : -1;
      const x = bx + ux * t + vx * q * 5.4, z = bz + uz * t + vz * q * 5.4;
      boatData.push({ x, z, yaw: ang + (k % 3) * 0.08, ph: k * 1.3 });
      boats.setColorAt(k, new THREE.Color(bCols[k % bCols.length]));
    }
    boats.castShadow = !lite; scene.add(boats);
  }

  // ---------- Airport ----------
  {
    const A = AIRPORT, rx = (A.x0 + A.x1) / 2 - 15, AY = TOWN_Y;
    // runway edge lights and taxiway line
    for (let z = A.z0 + 14; z < A.z1 - 14; z += 10) { lights.box(0.35, 0.25, 0.35, rx - 12.4, AY + 0.2, z, '#ffffff'); lights.box(0.35, 0.25, 0.35, rx + 12.4, AY + 0.2, z, '#ffffff'); }
    for (let k = -4; k <= 4; k++) { lights.box(0.4, 0.25, 0.4, rx + k * 2.6, AY + 0.2, A.z0 + 11, '#66ff66'); lights.box(0.4, 0.25, 0.4, rx + k * 2.6, AY + 0.2, A.z1 - 11, '#ff4444'); }
    for (let z = A.z0 + 24; z < A.z1 - 24; z += 3) paint.box(0.3, 0.02, 1.8, rx + 19, AY + 0.1, z, '#ffd600');
    for (let x = rx + 12; x < rx + 19; x += 3) paint.box(1.8, 0.02, 0.3, x, AY + 0.1, -60, '#ffd600');
    // big runway numbers
    for (const [z, rot] of [[A.z0 + 28, 0], [A.z1 - 28, Math.PI]]) { paint.box(1, 0.02, 6, rx - 2.2, AY + 0.1, z, '#ffffff', 0, rot, 0); paint.box(1, 0.02, 6, rx + 2.2, AY + 0.1, z, '#ffffff', 0, rot, 0); paint.box(5.4, 0.02, 1, rx, AY + 0.1, z + (rot ? 2.5 : -2.5), '#ffffff'); }
    // terminal building with a glass front
    const tx0 = A.x1 - 26, tx1 = A.x1 - 4, tz0 = -116, tz1 = -74, tcx = (tx0 + tx1) / 2, tcz = (tz0 + tz1) / 2;
    if (free(tcx, tcz, 4)) {
      take(tcx, tcz, 22);
      det.box(tx1 - tx0, 9, tz1 - tz0, tcx, AY + 4.5, tcz, '#eceff1');
      det.box(tx1 - tx0 + 2, 0.6, tz1 - tz0 + 2, tcx, AY + 9.3, tcz, '#90a4ae');
      shop.box(0.12, 6, tz1 - tz0 - 4, tx0 - 0.06, AY + 4, tcz, '#4f7a94');
      for (let z = tz0 + 2; z <= tz1 - 2; z += 3.8) det.box(0.3, 6.4, 0.3, tx0 - 0.15, AY + 4, z, '#546e7a');
      det.box(4, 0.3, 10, tx0 - 2, AY + 7.4, tcz, '#90a4ae');
      det.box(0.16, 2.4, 14, tx0 - 0.4, AY + 10.8, tcz, '#263238');
      signQuad(signs, 25, tx0 - 0.5, AY + 9.9, tcz, 12, 1.8, 'x-');
      addCollider({ type: 'box', x0: tx0, x1: tx1, z0: tz0, z1: tz1, top: AY + 9.6, roof: true, building: true });
    }
    // a bigger parked jet and little service cars
    const jet = (px, pz, col) => {
      if (!free(px, pz, 8)) return; take(px, pz, 14);
      det.cyl(1.6, 1.6, 22, px, AY + 3.2, pz, '#fafafa', Math.PI / 2, 0, 0, 12);
      det.sphere(1.6, px, AY + 3.2, pz + 11, '#fafafa', 1, 1, 1.6, 12);
      det.cyl(0.4, 1.6, 4, px, AY + 3.6, pz - 13, '#fafafa', Math.PI / 2, 0, 0, 12);
      det.box(26, 0.35, 4.5, px, AY + 2.6, pz + 1, col); det.box(9, 0.3, 2.4, px, AY + 3.8, pz - 13, col); det.box(0.35, 5, 3.4, px, AY + 6.2, pz - 13.5, col);
      for (const s of [-1, 1]) { det.cyl(0.9, 0.9, 3.2, px + s * 6, AY + 1.7, pz + 2, '#b0bec5', Math.PI / 2, 0, 0, 10); det.cyl(0.6, 0.6, 0.1, px + s * 6, AY + 1.7, pz + 3.62, '#37474f', Math.PI / 2, 0, 0, 10); }
      for (let k = -4; k <= 4; k++) det.box(0.06, 0.5, 0.6, px + 1.62, AY + 3.7, pz + k * 2, '#1a237e'), det.box(0.06, 0.5, 0.6, px - 1.62, AY + 3.7, pz + k * 2, '#1a237e');
      det.box(2.4, 0.5, 0.06, px, AY + 4.3, pz + 12.4, '#1a237e');
      for (const [ox, oz] of [[0, 9], [-2.5, 0], [2.5, 0]]) det.cyl(0.35, 0.35, 0.5, px + ox, AY + 0.4, pz + oz, '#212121', 0, 0, Math.PI / 2, 8);
      addCollider({ type: 'box', x0: px - 2, x1: px + 2, z0: pz - 14, z1: pz + 12.5, top: AY + 5, roof: true });
      addCollider({ type: 'box', x0: px - 13, x1: px + 13, z0: pz - 1.2, z1: pz + 3.2, top: AY + 2.8, roof: true });
    };
    jet(rx + 34, -172, '#e53935');
    jet(A.x0 + 14, -10, '#1e88e5');
    for (let k = 0; k < 4; k++) {
      const x = rx + 22 + k * 3.4, z = -118;
      if (!free(x, z, 1.2)) continue; take(x, z, 1.5);
      det.box(1.6, 0.6, 2.6, x, AY + 0.6, z, k % 2 ? '#ffb300' : '#78909c'); det.box(1.4, 0.8, 1, x, AY + 1.3, z - 0.6, '#455a64');
      for (const [ox, oz] of [[-0.8, 0.8], [0.8, 0.8], [-0.8, -0.8], [0.8, -0.8]]) det.cyl(0.25, 0.25, 0.2, x + ox, AY + 0.25, z + oz, '#212121', 0, 0, Math.PI / 2, 8);
    }
    // orange and white checker on the windsock pole base, plus edge fence
    for (let z = A.z0; z < A.z1; z += 3) det.box(0.06, 1.6, 3, A.x0 - 2, AY + 0.8, z + 1.5, '#b0bec5');
  }

  // ---------- Bridge ----------
  {
    const T = BRIDGE.top;
    const bh = x => terrainH(x, BRIDGE.z);
    for (let x = BRIDGE.x0 + 34; x < BRIDGE.x1 - 30; x += 18) for (const s of [-1, 1]) {
      const z = BRIDGE.z + s * (BRIDGE.hw - 0.3);
      det.cyl(0.1, 0.12, 4.6, x, T + 3.4, z, '#e0e0e0', 0, 0, 0, 6); det.box(0.3, 0.2, 1.2, x, T + 5.7, z - s * 0.5, '#e0e0e0'); glow.box(0.32, 0.12, 0.8, x, T + 5.56, z - s * 0.6, '#fff3c4');
    }
    for (const tx of [BRIDGE.x0 + 60, BRIDGE.x1 - 60]) for (const s of [-1, 1]) lights.sphere(0.5, tx, T + 34.4, BRIDGE.z + s * (BRIDGE.hw + 1.2), '#ff1744', 1, 1, 1, 8);
    // string of lights along the main cables
    for (const tx of [BRIDGE.x0 + 60, BRIDGE.x1 - 60]) for (const s of [-1, 1]) for (const dir of [-1, 1]) for (let k = 1; k < 9; k++) {
      const f = k / 9, len = dir > 0 ? 55 : 45, ax = tx, ay = T + 33, bx2 = tx + dir * len, by = T + 1.5;
      lights.sphere(0.18, lerp(ax, bx2, f), lerp(ay, by, f), BRIDGE.z + s * (BRIDGE.hw + 1.2), '#fff59d', 1, 1, 1, 6);
    }
    void bh;
  }

  // ---------- Lighthouse ----------
  if (POI.lighthouse) {
    const { x, z, y } = POI.lighthouse;
    for (let k = 0; k < 14; k++) {
      const a = k / 14 * Math.PI * 2 + rr(-0.1, 0.1), r = rr(9, 15), bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r, h = terrainH(bx, bz);
      if (Math.abs(a - 1.3) < 0.5) continue; // leave the path open
      const s = rr(0.8, 1.9); det.sphere(s, bx, h + s * 0.3, bz, rpick(['#8d8a82', '#9e9a90', '#7d7a72']), 1.2, 0.7, 1, 6);
    }
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * Math.PI * 2; if (Math.abs(a - 1.3) < 0.3) continue;
      const px = x + Math.cos(a) * 7, pz = z + Math.sin(a) * 7, h = terrainH(px, pz);
      det.box(0.12, 1, 0.12, px, h + 0.5, pz, '#ffffff'); det.box(0.06, 0.08, 1.85, px, h + 0.85, pz, '#ffffff', 0, -a, 0);
    }
    for (let t = 7; t < 30; t += 1.6) { const px = x + Math.cos(1.3) * t, pz = z + Math.sin(1.3) * t; det.box(1.6, 0.06, 1.4, px, terrainH(px, pz) + 0.04, pz, '#c8b89a', 0, -1.3, 0); }
    det.box(1.8, 0.1, 0.5, x + 2, y + 0.5, z + 5, '#8d6e63'); det.box(1.8, 0.5, 0.08, x + 2, y + 0.8, z + 5.25, '#8d6e63');
  }

  // ---------- Palm Isle ----------
  {
    let nh = 0;
    for (let k = 0; k < 200 && nh < 4; k++) {
      const a = rnd() * Math.PI * 2, r = rr(60, 150), x = SMALL.x + Math.cos(a) * r, z = SMALL.z + Math.sin(a) * r, h = terrainH(x, z);
      if (h < 1.2 || h > 4 || !free(x, z, 4)) continue;
      take(x, z, 6); nh++;
      det.box(4, 2.6, 4, x, h + 1.3, z, rpick(['#ffe0b2', '#ffccbc', '#b2ebf2']));
      det.cyl(0.2, 3.6, 2.2, x, h + 3.7, z, '#c8a165', 0, 0, 0, 6);
      det.box(1.1, 1.9, 0.08, x, h + 0.95, z + 2.02, '#6d4c41');
      for (const [ox, oz] of [[-2.2, 2.2], [2.2, 2.2]]) { det.cyl(0.07, 0.07, 1.8, x + ox, h + 0.9, z + oz, '#5d4037', 0, 0, 0, 5); glow.sphere(0.22, x + ox, h + 1.95, z + oz, '#ff9800', 1, 1.4, 1, 6); }
      addCollider({ type: 'box', x0: x - 2, x1: x + 2, z0: z - 2, z1: z + 2, top: h + 2.7, roof: true, building: true });
    }
    for (let k = 0; k < 140; k++) {
      const a = rnd() * Math.PI * 2, r = rr(40, 170), x = SMALL.x + Math.cos(a) * r, z = SMALL.z + Math.sin(a) * r, h = terrainH(x, z);
      if (h < 0.6 || h > 2.6 || !free(x, z, 2)) continue;
      take(x, z, 2.5);
      const c = rpick(['#e53935', '#fdd835', '#1e88e5', '#43a047', '#ab47bc']);
      det.cyl(0.05, 0.05, 2.4, x, h + 1.2, z, '#eeeeee', 0, 0, 0, 5); det.cyl(0.08, 1.6, 0.6, x, h + 2.4, z, c, 0, 0, 0, 8);
      det.box(0.9, 0.04, 1.9, x + 1.2, h + 0.03, z + 0.3, rpick(['#ff8a80', '#80d8ff', '#ffff8d']));
      if (rnd() < 0.15) break;
    }
  }

  // ---------- Beach toys on the main beach ----------
  for (let k = 0; k < (lite ? 14 : 40); k++) {
    const x = rr(-260, 120), z = rr(440, 505), h = terrainH(x, z);
    if (h < 0.5 || h > 3 || !free(x, z, 1.2)) continue; take(x, z, 1.3);
    const r = rnd();
    if (r < 0.35) { det.box(0.55, 0.08, 2.3, x, h + 1.0, z, rpick(['#ff5252', '#40c4ff', '#ffd740', '#69f0ae']), 0.15, rr(0, 3), 0.1); }
    else if (r < 0.6) { det.cyl(0.9, 1.1, 0.6, x, h + 0.3, z, '#e6cf98', 0, 0, 0, 8); det.cyl(0.5, 0.6, 0.6, x, h + 0.9, z, '#e6cf98', 0, 0, 0, 8); det.cyl(0.2, 0.25, 0.5, x, h + 1.45, z, '#e6cf98', 0, 0, 0, 6); det.box(0.02, 0.2, 0.3, x, h + 1.85, z + 0.15, '#e53935'); }
    else if (r < 0.8) { det.sphere(0.35, x, h + 0.35, z, rpick(['#ff5252', '#ffd740', '#40c4ff']), 1, 1, 1, 8); }
    else { det.box(1.0, 0.04, 2.0, x, h + 0.03, z, rpick(['#ff80ab', '#b388ff', '#84ffff']), 0, rr(0, 3), 0); det.sphere(0.12, x + 0.3, h + 0.1, z + 0.6, '#ff7043', 1, 0.5, 1, 6); }
  }

  // ---------- More nature: grass tufts, flowers, new trees, bushes ----------
  {
    const tuftG = new THREE.ConeGeometry(0.22, 0.65, 4).translate(0, 0.3, 0);
    tuftG.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(tuftG.attributes.position.count * 3).fill(1), 3));
    const fb = new Builder(); for (let k = 0; k < 5; k++) { const a = k * 1.25, r = 0.25; fb.cyl(0.02, 0.02, 0.4, Math.cos(a) * r, 0.2, Math.sin(a) * r, '#33691e', 0, 0, 0, 3); fb.sphere(0.11, Math.cos(a) * r, 0.43, Math.sin(a) * r, '#ffffff', 1, 0.6, 1, 6); }
    const flowerG = fb.build();
    const birch = new Builder(); birch.cyl(0.14, 0.2, 5, 0, 2.5, 0, '#eeeeee', 0, 0, 0, 6); for (let k = 0; k < 4; k++) birch.box(0.3, 0.08, 0.05, 0, 0.8 + k * 1.1, 0.19, '#424242'); birch.sphere(1.4, 0, 5.2, 0, '#9ccc65', 1, 1.3, 1, 7); birch.sphere(1, 0.5, 4.3, 0.4, '#aed581', 1, 1, 1, 6);
    const cypress = new Builder(); cypress.cyl(0.15, 0.2, 1.2, 0, 0.6, 0, '#5d4037', 0, 0, 0, 5); cypress.sphere(1, 0, 3.6, 0, '#1b5e20', 0.8, 3, 0.8, 7);
    const maple = new Builder(); maple.cyl(0.2, 0.28, 2.6, 0, 1.3, 0, '#6d4c41', 0, 0, 0, 6); maple.sphere(1.8, 0, 3.9, 0, '#ffffff', 1.1, 0.9, 1.1, 7); maple.sphere(1.2, 1, 4.6, 0.3, '#ffffff', 1, 1, 1, 6);
    const fbush = new Builder(); fbush.sphere(1, 0, 0.55, 0, '#4caf50', 1.2, 0.8, 1.2, 6); for (let k = 0; k < 7; k++) { const a = k * 0.9; fbush.sphere(0.16, Math.cos(a) * 0.95, 0.75 + (k % 3) * 0.12, Math.sin(a) * 0.95, '#ffffff', 1, 1, 1, 5); }
    const lists = { tuft: [], flower: [], birch: [], cypress: [], maple: [], fbush: [] };
    const okN = (x, z, minH = 2.6, maxH = 85) => {
      const h = terrainH(x, z);
      if (h < minH || h > maxH || isRoad(x, z, 3) || inTown(x, z, 4)) return null;
      const A = AIRPORT; if (x > A.x0 - 6 && x < A.x1 + 6 && z > A.z0 - 6 && z < A.z1 + 6) return null;
      if (Math.abs(z - BRIDGE.z) < 14 && x > BRIDGE.x0 - 25 && x < BRIDGE.x1 + 15) return null;
      if (Math.hypot(x - PEAK.x, z - PEAK.z) < 30) return null;
      if (POI.ferris && Math.hypot(x - POI.ferris.x, z - POI.ferris.z - 6) < 52) return null;
      if (POI.range && Math.hypot(x - POI.range.x, z - POI.range.z) < 24) return null;
      return h;
    };
    const nClusters = lite ? 500 : 2600;
    for (let k = 0; k < nClusters; k++) {
      const x = rr(-560, 600), z = rr(-560, 560), h0 = okN(x, z); if (h0 === null) continue;
      const nt = lite ? 3 : 7;
      for (let q = 0; q < nt; q++) { const tx = x + rr(-2.5, 2.5), tz = z + rr(-2.5, 2.5), th = okN(tx, tz, 2.4); if (th !== null) lists.tuft.push([tx, th, tz, rr(0.7, 1.4)]); }
      if (rnd() < 0.4) { const fx = x + rr(-2, 2), fz = z + rr(-2, 2), fh = okN(fx, fz); if (fh !== null) lists.flower.push([fx, fh, fz, rr(0.8, 1.3)]); }
    }
    // near the town and along roads, a little denser
    for (let k = 0; k < (lite ? 300 : 1400); k++) {
      const x = rr(TOWN.x0 - 120, TOWN.x1 + 120), z = rr(TOWN.z0 - 120, TOWN.z1 + 120), h = okN(x, z); if (h === null) continue;
      lists[rnd() < 0.75 ? 'tuft' : 'flower'].push([x, h, z, rr(0.8, 1.3)]);
    }
    for (let k = 0; k < (lite ? 160 : 520); k++) {
      const x = rr(-560, 600), z = rr(-560, 560), h = okN(x, z, 3, 70); if (h === null) continue;
      if (!free(x, z, 1.2, { props: true })) continue;
      const kind = h > 35 ? rpick(['cypress', 'birch']) : rpick(['birch', 'maple', 'maple', 'fbush', 'fbush', 'cypress']);
      lists[kind].push([x, h, z, rr(0.85, 1.3)]);
      if (kind !== 'fbush') addCollider({ type: 'circle', x, z, r: 0.45, top: h + 8 });
    }
    const geos = { tuft: tuftG, flower: flowerG, birch: birch.build(), cypress: cypress.build(), maple: maple.build(), fbush: fbush.build() };
    const col = new THREE.Color();
    const tint = {
      tuft: () => col.setHSL(rr(0.2, 0.3), rr(0.4, 0.6), rr(0.32, 0.45)),
      flower: () => col.set(rpick(['#ff4081', '#ffeb3b', '#e040fb', '#ff6e40', '#ffffff', '#40c4ff'])),
      birch: () => col.setHSL(0, 0, rr(0.9, 1.05)), cypress: () => col.setHSL(0, 0, rr(0.85, 1.1)),
      maple: () => col.set(rpick(['#e65100', '#f9a825', '#c62828', '#ef6c00', '#7cb342'])),
      fbush: () => col.set(rpick(['#ffffff', '#f8bbd0', '#fff59d', '#e1bee7'])),
    };
    const CH = 160;
    for (const kind of Object.keys(lists)) {
      const buckets = new Map();
      for (const it of lists[kind]) { const kk = Math.floor(it[0] / CH) * 1000 + Math.floor(it[2] / CH); if (!buckets.has(kk)) buckets.set(kk, []); buckets.get(kk).push(it); }
      for (const [, items] of buckets) {
        const im = new THREE.InstancedMesh(geos[kind], swayMat(m.vc, kind === 'tuft' ? 0.35 : kind === 'flower' ? 0.25 : kind === 'fbush' ? 0.03 : 0.005), items.length);
        let cx = 0, cz = 0;
        items.forEach(([x, h, z, s], n) => { im.setMatrixAt(n, mat(x, h - 0.05, z, rr(0, 6.28), s, s * (kind === 'tuft' ? rr(0.8, 1.4) : 1), s)); im.setColorAt(n, tint[kind]()); cx += x; cz += z; });
        im.castShadow = !lite && (kind === 'birch' || kind === 'cypress' || kind === 'maple');
        im.computeBoundingSphere(); scene.add(im);
        const small = kind === 'tuft' || kind === 'flower';
        chunked.push({ obj: im, x: cx / items.length, z: cz / items.length, r: small ? (lite ? 170 : 300) - (lite ? 520 : 900) : CH * 0.75 });
      }
    }
  }

  // ---------- Shore foam ----------
  {
    foamTex = canvasTex(256, 32, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 6, 0, 7); g.fill(); }
    });
    const foamMat = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: 0.75, depthWrite: false, color: 0xffffff });
    nightMats.push([foamMat, 'foam']);
    const ringAt = (cx, cz, rMin, rMax, step) => {
      const pts = [];
      for (let a = 0; a < Math.PI * 2 - 1e-6; a += step) {
        const ux = Math.cos(a), uz = Math.sin(a);
        let found = null;
        for (let r = rMin; r < rMax; r += 1) { if (terrainH(cx + ux * r, cz + uz * r) < 0.42) { found = r; break; } }
        pts.push(found === null ? null : { x: cx + ux * found, z: cz + uz * found, ux, uz });
      }
      return pts;
    };
    const makeFoam = (pts) => {
      const pos = [], uv = [], idx = [];
      let L = 0, base = 0;
      const flush = (run) => {
        if (run.length < 3) return;
        for (let i = 0; i < run.length; i++) {
          const p = run[i]; if (i) L += Math.hypot(p.x - run[i - 1].x, p.z - run[i - 1].z);
          pos.push(p.x - p.ux * 1.0, 0.55, p.z - p.uz * 1.0, p.x + p.ux * 5, 0.42, p.z + p.uz * 5);
          uv.push(L / 14, 0, L / 14, 1);
        }
        for (let i = 0; i < run.length - 1; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        base += run.length * 2;
      };
      let run = [];
      for (const p of pts) { if (!p || (run.length && Math.hypot(p.x - run[run.length - 1].x, p.z - run[run.length - 1].z) > 12)) { flush(run); run = []; } if (p) run.push(p); }
      flush(run);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, foamMat); mesh.renderOrder = 2; scene.add(mesh);
    };
    // main island: march out along rays from the middle
    const main = [];
    for (let a = 0; a < Math.PI * 2 - 1e-6; a += lite ? 0.012 : 0.006) {
      const ux = Math.cos(a), uz = Math.sin(a), c = coastR(a);
      let found = null;
      for (let r = c - 90; r < c + 60; r += 1) { if (terrainH(ux * r, uz * r) < 0.42) { found = r; break; } }
      if (found !== null && Math.abs(uz * found - BRIDGE.z) < 12 && ux * found > BRIDGE.x0 - 10) found = null;
      main.push(found === null ? null : { x: ux * found, z: uz * found, ux, uz });
    }
    makeFoam(main);
    makeFoam(ringAt(SMALL.x, SMALL.z, 20, SMALL.r + 60, lite ? 0.03 : 0.015));
  }

  // ---------- Seagulls ----------
  {
    const gb = new Builder();
    gb.box(0.25, 0.22, 0.8, 0, 0, 0, '#fafafa'); gb.box(0.12, 0.1, 0.25, 0, 0.02, 0.5, '#ffb300');
    gb.box(1.2, 0.05, 0.4, -0.65, 0.12, 0, '#eceff1', 0, 0, 0.3); gb.box(1.2, 0.05, 0.4, 0.65, 0.12, 0, '#eceff1', 0, 0, -0.3);
    gb.box(0.4, 0.06, 0.38, -1.35, 0.3, -0.02, '#455a64', 0, 0, 0.3); gb.box(0.4, 0.06, 0.38, 1.35, 0.3, -0.02, '#455a64', 0, 0, -0.3);
    const n = lite ? 8 : 26;
    gulls = new THREE.InstancedMesh(gb.build(), m.vc, n);
    const centers = [[0, 480], [-120, 470], [POI.dockOut ? POI.dockOut.bx : 300, POI.dockOut ? POI.dockOut.bz : 300], [SMALL.x, SMALL.z], [POI.lighthouse ? POI.lighthouse.x : -55, POI.lighthouse ? POI.lighthouse.z : -497], [150, 440]];
    for (let k = 0; k < n; k++) { const c = centers[k % centers.length]; gullData.push({ cx: c[0] + rr(-30, 30), cz: c[1] + rr(-30, 30), r: rr(18, 45), h: rr(22, 40), sp: rr(0.25, 0.5) * (rnd() < 0.5 ? 1 : -1), ph: rr(0, 6.28) }); }
    gulls.frustumCulled = false; scene.add(gulls);
  }

  // ---------- Moon ----------
  moon = new THREE.Mesh(new THREE.SphereGeometry(38, 20, 14), new THREE.MeshBasicMaterial({ color: 0xf6f1dc, fog: false, transparent: true, opacity: 0, depthWrite: false }));
  moon.renderOrder = -1; scene.add(moon);

  // ---------- add the merged meshes ----------
  const add = (b, material, shadow) => { if (b.empty) return; const me = new THREE.Mesh(b.build(), material); me.castShadow = shadow && !lite; me.receiveShadow = !lite; scene.add(me); return me; };
  add(det, m.vc, true); add(glow, m.vcGlow, false); add(shop, shopMat, false); add(signs, signMat, false); add(lights, lightMat, false);
  add(cars, m.vc, true);
  if (!paint.empty) scene.add(new THREE.Mesh(paint.build(), m.paint));
  window.__detail = { lots: lots.length, used: used.length, gulls: gullData.length, boats: boatData.length };
}

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
export function updateDetail(dt, camPos) {
  const t = G.time, lit = smooth(0.35, 0.7, G.night);
  for (const [mt, kind] of nightMats) {
    if (kind === 'sign') mt.emissiveIntensity = 0.08 + lit * 0.75;
    else if (kind === 'shop') mt.emissiveIntensity = lit * 0.6;
    else if (kind === 'light') mt.color.setScalar(0.55 + lit * 0.9);
    else if (kind === 'foam') mt.opacity = lerp(0.75, 0.35, lit);
  }
  if (foamTex) { foamTex.offset.x = t * 0.02; foamTex.offset.y = Math.sin(t * 0.9) * 0.08; }
  if (gulls) {
    gullData.forEach((g, k) => {
      const a = g.ph + t * g.sp, x = g.cx + Math.cos(a) * g.r, z = g.cz + Math.sin(a) * g.r, y = g.h + Math.sin(t * 0.7 + k) * 2;
      const yaw = Math.atan2(-Math.sin(a) * g.sp, Math.cos(a) * g.sp);
      const fl = Math.sin(t * 7 + k * 1.7);
      E.set(0, yaw, g.sp > 0 ? -0.25 : 0.25, 'YXZ');
      Q.setFromEuler(E); S.set(0.6, 0.6 * (0.6 + fl * 0.9), 0.6);
      M4.compose(V.set(x, y, z), Q, S); gulls.setMatrixAt(k, M4);
    });
    gulls.instanceMatrix.needsUpdate = true;
  }
  if (boats) {
    boatData.forEach((b, k) => {
      const y = waveH(b.x, b.z, t) - 0.05;
      E.set(Math.sin(t * 1.3 + b.ph) * 0.05, b.yaw, Math.sin(t * 1.1 + b.ph) * 0.07, 'YXZ'); Q.setFromEuler(E);
      M4.compose(V.set(b.x, y, b.z), Q, S.set(1, 1, 1)); boats.setMatrixAt(k, M4);
    });
    boats.instanceMatrix.needsUpdate = true;
  }
  if (moon && camPos) {
    const ang = (G.dayT - 0.25) * Math.PI * 2;
    V.set(-Math.cos(ang) * 0.6, -Math.sin(ang), -0.3).normalize();
    moon.position.copy(camPos).addScaledVector(V, 1500);
    moon.material.opacity = smooth(0.0, 0.15, V.y) * smooth(0.3, 0.7, G.night);
    moon.visible = moon.material.opacity > 0.01;
  }
}

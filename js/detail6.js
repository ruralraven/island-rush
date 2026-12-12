// v6.1 detail pass: rooftop clutter, billboards, shop windows you can see into, glowing blade signs,
// planters, bike racks, news boxes and hedges. Everything is merged or instanced; phone lite mode gets less.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { lots, getMats, TOWN_Y, chunked, isRoad, queryColliders } from './world.js';
import { Builder, canvasTex, srand, rnd, rr, rpick, mat } from './util.js';

let winMat = null, boardMat = null;
const BOARDS = [['ISLAND COLA', '#e53935', '#fff'], ['SURF SHOP', '#0288d1', '#ffeb3b'], ['RUSH FM 99', '#6a1b9a', '#fff'], ['PIZZA!', '#ff7043', '#fff'], ['VISIT PALM ISLE', '#00897b', '#fff59d'], ['SUNNY BANK', '#2e7d32', '#fff'], ['FUN FAIR', '#ec407a', '#fff'], ['ICE CREAM', '#ffffff', '#e91e63']];

function windowAtlas() {
  // 4 shop interiors side by side: cafe, shelves, toys, office
  return canvasTex(1024, 256, (g, w, h) => {
    const kinds = ['cafe', 'shop', 'toys', 'office'];
    kinds.forEach((k, i) => {
      const x0 = i * 256;
      const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, k === 'office' ? '#cfe3f5' : '#ffe9c4'); bg.addColorStop(1, k === 'office' ? '#8fa9c2' : '#d9a066');
      g.fillStyle = bg; g.fillRect(x0, 0, 256, h);
      // ceiling lamps
      for (let l = 0; l < 3; l++) { g.fillStyle = '#fff8e1'; g.beginPath(); g.ellipse(x0 + 45 + l * 80, 22, 18, 8, 0, 0, 7); g.fill(); }
      if (k === 'cafe') { for (let t = 0; t < 3; t++) { g.fillStyle = '#5d4037'; g.fillRect(x0 + 25 + t * 80, 170, 50, 8); g.fillRect(x0 + 47 + t * 80, 178, 6, 50); g.fillStyle = '#ffffff'; g.fillRect(x0 + 35 + t * 80, 158, 10, 12); } g.fillStyle = '#795548'; g.fillRect(x0, 120, 256, 10); for (let c = 0; c < 6; c++) { g.fillStyle = ['#e57373', '#fff176', '#81c784'][c % 3]; g.fillRect(x0 + 10 + c * 40, 95, 22, 25); } }
      if (k === 'shop') for (let s = 0; s < 3; s++) { g.fillStyle = '#8d6e63'; g.fillRect(x0 + 10, 70 + s * 55, 236, 8); for (let c = 0; c < 11; c++) { g.fillStyle = ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#fb8c00'][(c + s) % 5]; g.fillRect(x0 + 14 + c * 21, 40 + s * 55, 16, 30); } }
      if (k === 'toys') { for (let b = 0; b < 7; b++) { g.fillStyle = ['#ff4081', '#00e5ff', '#76ff03', '#ffea00', '#ff9100'][b % 5]; g.beginPath(); g.arc(x0 + 25 + b * 34, 80 + (b % 2) * 20, 15, 0, 7); g.fill(); } g.fillStyle = '#ab47bc'; g.fillRect(x0 + 20, 150, 90, 70); g.fillStyle = '#ffca28'; g.fillRect(x0 + 140, 140, 70, 80); }
      if (k === 'office') { for (let d = 0; d < 3; d++) { g.fillStyle = '#a1887f'; g.fillRect(x0 + 15 + d * 80, 175, 65, 8); g.fillStyle = '#263238'; g.fillRect(x0 + 32 + d * 80, 140, 32, 24); g.fillStyle = '#64b5f6'; g.fillRect(x0 + 35 + d * 80, 143, 26, 18); } g.fillStyle = '#43a047'; g.beginPath(); g.arc(x0 + 235, 160, 16, 0, 7); g.fill(); }
      // a person silhouette
      g.fillStyle = 'rgba(40,30,40,0.75)'; const px = x0 + 60 + (i * 53) % 140; g.beginPath(); g.arc(px, 120, 12, 0, 7); g.fill(); g.fillRect(px - 13, 133, 26, 60);
      // frame
      g.fillStyle = '#3e2723'; g.fillRect(x0, 0, 256, 6); g.fillRect(x0, h - 6, 256, 6); g.fillRect(x0, 0, 6, h); g.fillRect(x0 + 250, 0, 6, h); g.fillRect(x0 + 125, 0, 6, h);
    });
  }, false);
}
function boardAtlas() {
  return canvasTex(512, 512, (g) => {
    BOARDS.forEach(([t, bg, fg], i) => {
      const x = (i % 2) * 256, y = Math.floor(i / 2) * 128;
      g.fillStyle = bg; g.fillRect(x, y, 256, 128); g.fillStyle = fg; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(t, x + 128, y + 64, 236); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(x + 8, y + 8, 240, 112);
    });
  }, false);
}

export function initDetail6(scene) {
  srand(6061);
  const m = getMats(), lite = G.lite;
  const V3 = THREE.Vector3;
  const roof = new Builder(), glow = new Builder(), win = new Builder(true), bill = new Builder(true);
  const props = { planter: [], rack: [], news: [], hedge: [] };
  for (const l of lots) {
    const top = l.y0 + l.h, w = l.x1 - l.x0, d = l.z1 - l.z0, cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
    const keep = !lite || rnd() < 0.5;
    // rooftop clutter (always consume the same random numbers so the town stays the same)
    const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd(), ox = rr(-w / 4, w / 4), oz = rr(-d / 4, d / 4);
    if (keep) {
      // parapet
      roof.box(w, 0.6, 0.25, cx, top + 0.3, l.z1 - 0.12, '#9e9e9e'); roof.box(w, 0.6, 0.25, cx, top + 0.3, l.z0 + 0.12, '#9e9e9e');
      roof.box(0.25, 0.6, d, l.x0 + 0.12, top + 0.3, cz, '#9e9e9e'); roof.box(0.25, 0.6, d, l.x1 - 0.12, top + 0.3, cz, '#9e9e9e');
      if (r1 < 0.28) { // water tower
        const tx = cx + ox, tz = cz + oz;
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) roof.box(0.2, 2.4, 0.2, tx + a * 1.1, top + 1.2, tz + b * 1.1, '#5d4037');
        roof.cyl(1.5, 1.5, 2.6, tx, top + 3.7, tz, '#8d6e63', 0, 0, 0, 12); roof.add(new THREE.ConeGeometry(1.7, 1.1, 12), mat(tx, top + 5.55, tz), '#4e342e');
      } else if (r1 < 0.55) { // solar panels
        const n = Math.max(2, Math.floor(w / 3) - 1);
        for (let i = 0; i < n; i++) roof.box(2.2, 0.1, 1.5, l.x0 + 2 + i * 2.6, top + 0.8, cz + oz, '#1a237e', -0.35, 0, 0), roof.box(0.1, 0.7, 0.1, l.x0 + 2 + i * 2.6, top + 0.35, cz + oz + 0.4, '#757575');
      } else if (r1 < 0.68) { // rooftop garden
        for (let i = 0; i < 3; i++) { const gx = cx + rr(-w / 3, w / 3), gz = cz + rr(-d / 3, d / 3); roof.box(2.4, 0.5, 1.2, gx, top + 0.25, gz, '#795548'); roof.sphere(0.6, gx - 0.5, top + 0.9, gz, '#43a047'); roof.sphere(0.5, gx + 0.6, top + 0.8, gz, '#66bb6a'); }
      }
      // AC units
      const nac = 1 + Math.floor(r2 * 3);
      for (let i = 0; i < nac; i++) { const ax = l.x0 + 1.5 + ((i * 2.3 + r3 * 5) % Math.max(1, w - 3)), az = l.z0 + 1.6 + r4 * Math.max(0.5, d - 3.2); roof.box(1.3, 0.9, 1.0, ax, top + 0.45, az, '#cfd8dc'); roof.cyl(0.38, 0.38, 0.06, ax, top + 0.93, az, '#455a64'); }
      if (r3 < 0.3) { roof.box(0.12, 6, 0.12, l.x1 - 1.2, top + 3, l.z0 + 1.2, '#9e9e9e'); glow.sphere(0.16, l.x1 - 1.2, top + 6.1, l.z0 + 1.2, '#ff1744'); for (let k = 1; k < 4; k++) roof.box(1.2 - k * 0.25, 0.06, 0.06, l.x1 - 1.2, top + k * 1.4, l.z0 + 1.2, '#9e9e9e'); }
      // billboard on lower roofs
      if (r4 < 0.2 && l.h < 30) {
        const bi = Math.floor(r2 * BOARDS.length), u0 = (bi % 2) * 0.5, v0 = 1 - (Math.floor(bi / 2) + 1) * 0.25;
        const bw = Math.min(9, w - 2), bz = l.z1 - 1.5, by = top + 2.4;
        for (const sx of [-0.4, 0.4]) roof.box(0.25, 2.6, 0.25, cx + sx * bw, top + 1.3, bz - 0.3, '#424242');
        roof.box(bw + 0.4, bw * 0.5 + 0.4, 0.2, cx, by + bw * 0.25, bz - 0.12, '#263238');
        bill.quad(new V3(cx - bw / 2, by, bz), new V3(cx + bw / 2, by, bz), new V3(cx + bw / 2, by + bw * 0.5, bz), new V3(cx - bw / 2, by + bw * 0.5, bz), '#ffffff', [u0, v0, u0 + 0.5, v0, u0 + 0.5, v0 + 0.25, u0, v0 + 0.25]);
      }
    }
    // shop windows with interiors on the street side
    const front = Math.abs(l.bz1 - l.z1) < 6 ? 1 : Math.abs(l.z0 - l.bz0) < 6 ? -1 : 0;
    const variant = Math.floor(rnd() * 4), blade = rnd();
    if (front && w > 6) {
      const fz = front > 0 ? l.z1 + 0.06 : l.z0 - 0.06, ww = Math.min(w - 2.4, 10), y0 = l.y0 + 0.5, y1 = l.y0 + 2.9, u0 = variant * 0.25, u1 = u0 + 0.25;
      const a = new V3(cx - ww / 2 * front, y0, fz), b = new V3(cx + ww / 2 * front, y0, fz), c = new V3(cx + ww / 2 * front, y1, fz), e = new V3(cx - ww / 2 * front, y1, fz);
      win.quad(a, b, c, e, '#ffffff', [u0, 0, u1, 0, u1, 1, u0, 1]);
      if (blade < 0.35 && keep) { const bx = l.x0 + 0.8, bc = rpick(['#ff4081', '#00e5ff', '#ffea00', '#76ff03', '#ff9100']); roof.box(0.15, 0.15, 1.2, bx, l.y0 + 5, fz + front * 0.6, '#424242'); glow.box(0.25, 2.6, 1.0, bx, l.y0 + 4.2, fz + front * 1.1, bc); }
      // sidewalk props in front of the lot
      const sz = front > 0 ? l.bz1 - 1.3 : l.bz0 + 1.3;
      if (!isRoad(cx, sz, 0.5)) {
        if (rnd() < 0.6) props.planter.push([cx - ww / 2 - 0.8, sz]); else rnd();
        if (rnd() < 0.6) props.planter.push([cx + ww / 2 + 0.8, sz]); else rnd();
        const k = rnd(); if (k < 0.25) props.rack.push([cx + 2.5, sz]); else if (k < 0.5) props.news.push([cx - 2.5, sz]);
      }
    } else { rnd(); rnd(); rnd(); }
    // hedges on lot sides
    if (keep && rnd() < 0.4) props.hedge.push([l.x0 - 0.7, cz, d * 0.7]); else rnd();
  }
  const add = (geo, material, cast = false) => { const me = new THREE.Mesh(geo, material); me.castShadow = cast && !lite; me.receiveShadow = !lite; scene.add(me); return me; };
  if (!roof.empty) add(roof.build(), m.vc, true);
  if (!glow.empty) add(glow.build(), m.vcGlow);
  const wt = windowAtlas(); wt.colorSpace = THREE.SRGBColorSpace;
  winMat = new THREE.MeshLambertMaterial({ map: wt, emissive: 0xffffff, emissiveMap: wt, emissiveIntensity: 0.25, side: THREE.DoubleSide });
  if (!win.empty) add(win.build(), winMat);
  const bt = boardAtlas(); bt.colorSpace = THREE.SRGBColorSpace;
  boardMat = new THREE.MeshLambertMaterial({ map: bt, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.1, side: THREE.DoubleSide });
  if (!bill.empty) add(bill.build(), boardMat);
  // instanced street props
  const pg = {
    planter: (() => { const b = new Builder(); b.box(1.1, 0.6, 1.1, 0, 0.3, 0, '#8d6e63'); b.sphere(0.45, -0.2, 0.85, 0, '#43a047'); b.sphere(0.4, 0.25, 0.8, 0.1, '#66bb6a'); for (let i = 0; i < 5; i++) b.sphere(0.1, Math.cos(i) * 0.35, 1.05, Math.sin(i) * 0.35, ['#ff4081', '#ffeb3b', '#e040fb'][i % 3]); return b.build(); })(),
    rack: (() => { const b = new Builder(); for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(0.4, 0.04, 5, 12, Math.PI), mat(-0.9 + i * 0.6, 0, 0), '#90a4ae'); b.box(2.2, 0.06, 0.06, 0, 0.05, 0, '#90a4ae'); return b.build(); })(),
    news: (() => { const b = new Builder(); b.box(0.6, 1.0, 0.5, 0, 0.5, 0, '#1565c0'); b.box(0.5, 0.3, 0.05, 0, 0.75, 0.26, '#e3f2fd'); b.box(0.6, 1.0, 0.5, 0.7, 0.5, 0, '#c62828'); return b.build(); })(),
    hedge: (() => { const b = new Builder(); b.box(0.9, 1.0, 1, 0, 0.5, 0, '#2e7d32'); b.box(1.0, 0.2, 1, 0, 1.0, 0, '#388e3c'); return b.build(); })(),
  };
  let count = 0;
  for (const k of Object.keys(props)) {
    const list = props[k]; if (!list.length) continue;
    const im = new THREE.InstancedMesh(pg[k], k === 'planter' || k === 'hedge' ? swayless(m.vc) : m.vc, list.length);
    list.forEach((p, i) => im.setMatrixAt(i, k === 'hedge' ? mat(p[0], TOWN_Y + 0.3, p[1], 0, 1, 1, p[2]) : mat(p[0], TOWN_Y + 0.3, p[1], 0)));
    im.castShadow = !lite; im.computeBoundingSphere(); scene.add(im); count += list.length;
  }
  window.__d6 = { roofTris: roof.pos.length / 9, windows: win.pos.length / 18, boards: bill.pos.length / 18, props: count };
}
function swayless(x) { return x; }
export function updateDetail6() {
  if (!winMat) return;
  const lit = Math.min(1, Math.max(0, (G.night - 0.3) / 0.4));
  winMat.emissiveIntensity = 0.25 + lit * 0.85; boardMat.emissiveIntensity = 0.1 + lit * 0.8;
}

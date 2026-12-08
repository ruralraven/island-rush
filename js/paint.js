// Paint Splat Blaster: a toy blaster that shoots paint blobs. Paint never hurts anyone.
import * as THREE from '../vendor/three.module.min.js';
import { G, saveGame } from './state.js';
import { ground, terrainH, queryColliders, nearProps, POI, icons, TOWN, AIRPORT, PEAK, SMALL, isRoad, addCollider, getMats, waveH } from './world.js';
import { Builder, canvasTex, emojiSprite, clamp, lerp, rand, pick } from './util.js';
import { sfx } from './audio.js';
import { commitOffense } from './npcs.js';
import { takePressed, input } from './input.js';

const $ = id => document.getElementById(id);
const COLORS = ['#ff1744', '#ff9100', '#ffea00', '#00e676', '#00b0ff', '#d500f9', '#ff4081', '#1de9b6'];
const GRAV = 14, SPEED = 55;
export const blaster = { on: false, cd: 0, aim: false };
G.blaster = blaster;
export const targets = [];
let scene, blasterMesh, camDir = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1), V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M4 = new THREE.Matrix4(), SC = new THREE.Vector3(), ONE = new THREE.Color(1, 1, 1);
const tmpC = new THREE.Color();
const ui = () => G.ui;
function addMoney(n) { G.money += n; ui().moneyPop(n); saveGame(); }

// ---------- splat textures and decals ----------
function splatTex(seed) {
  let s = seed;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(64, 64, 24 + r() * 6, 0, 7); g.fill();
    const lobes = 9 + ((r() * 5) | 0);
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * 6.283 + r() * 0.4, d = 16 + r() * 24, rad = 6 + r() * 10;
      g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rad, 0, 7); g.fill();
      g.lineWidth = 3 + r() * 4; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * (d + 8), 64 + Math.sin(a) * (d + 8)); g.strokeStyle = '#fff'; g.stroke();
    }
    for (let i = 0; i < 7; i++) { const a = r() * 6.283, d = 44 + r() * 14; g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + r() * 3, 0, 7); g.fill(); }
  }, false);
}
const texA = splatTex(11), texB = splatTex(7777);
const planeGeo = new THREE.PlaneGeometry(1, 1);
let decalMeshes = [], decalCap = 0, decalIdx = [0, 0];
const modelDecals = []; let modelCap = 0;
const matCache = new Map();
function matFor(color, shape) {
  const k = color + shape; let m = matCache.get(k);
  if (!m) { m = new THREE.MeshLambertMaterial({ color, map: shape ? texB : texA, transparent: true, alphaTest: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); matCache.set(k, m); }
  return m;
}
function initDecals() {
  decalCap = G.lite ? 60 : 140; modelCap = G.lite ? 16 : 36;
  const per = decalCap / 2;
  for (let s = 0; s < 2; s++) {
    const m = new THREE.InstancedMesh(planeGeo, new THREE.MeshLambertMaterial({ map: s ? texB : texA, transparent: true, alphaTest: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), per);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < per; i++) { m.setMatrixAt(i, z); m.setColorAt(i, ONE); }
    m.frustumCulled = false; m.count = per; scene.add(m); decalMeshes.push(m);
  }
}
function orient(q, n, spin) { Q1.setFromUnitVectors(Z, n); Q2.setFromAxisAngle(n, spin); q.copy(Q2).multiply(Q1); }
export function modelDecalCount() { return modelDecals.length; }
export function decalCount() { return decalIdx[0] + decalIdx[1]; }
let worldDecalsMade = 0;
function worldDecal(p, n, color, size) {
  const s = Math.random() < 0.5 ? 0 : 1, m = decalMeshes[s];
  const per = m.count, i = decalIdx[s] % per; decalIdx[s]++; worldDecalsMade++;
  const q = new THREE.Quaternion(); orient(q, n, Math.random() * 6.283);
  V.copy(p).addScaledVector(n, 0.05 + Math.random() * 0.02);
  SC.set(size, size * rand(0.8, 1.15), 1);
  M4.compose(V, q, SC); m.setMatrixAt(i, M4); m.setColorAt(i, tmpC.set(color));
  m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
}
function modelDecal(model, localPos, localN, color, size, life) {
  const mesh = new THREE.Mesh(planeGeo, matFor(color, Math.random() < 0.5 ? 0 : 1));
  const q = new THREE.Quaternion(); orient(q, localN, Math.random() * 6.283);
  mesh.quaternion.copy(q); mesh.position.copy(localPos).addScaledVector(localN, 0.03); mesh.scale.set(size, size * rand(0.8, 1.15), 1);
  model.add(mesh);
  modelDecals.push({ mesh, parent: model, expire: life ? G.time + life : 0 });
  while (modelDecals.length > modelCap) { const o = modelDecals.shift(); o.parent.remove(o.mesh); }
}

// ---------- blobs and particles ----------
const blobs = [], parts = [];
const blobGeo = new THREE.SphereGeometry(0.22, 10, 8), partGeo = new THREE.SphereGeometry(0.1, 6, 5);
function initPools() {
  for (let i = 0; i < 20; i++) { const m = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ color: 0xffffff })); m.visible = false; scene.add(m); blobs.push({ m, on: false, v: new THREE.Vector3(), prev: new THREE.Vector3(), color: '#fff', age: 0 }); }
  const np = G.lite ? 14 : 36;
  for (let i = 0; i < np; i++) { const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: 0xffffff })); m.visible = false; scene.add(m); parts.push({ m, on: false, v: new THREE.Vector3(), t: 0 }); }
}
function burst(p, color, n, sp, up = 3) {
  for (const o of parts) {
    if (o.on) continue; if (n-- <= 0) break;
    o.on = true; o.t = rand(0.35, 0.7); o.m.visible = true; o.m.material.color.set(color); o.m.position.copy(p);
    o.v.set(rand(-1, 1) * sp, rand(0.3, 1) * sp + up, rand(-1, 1) * sp); o.m.scale.setScalar(rand(0.7, 1.4));
  }
}

// ---------- the held blaster ----------
function makeBlasterModel() {
  const m = getMats(), b = new Builder();
  b.box(0.2, 0.22, 0.6, 0, 0, 0.0, '#ff4081');
  b.box(0.22, 0.06, 0.62, 0, 0.14, 0, '#ffffff');
  b.cyl(0.07, 0.09, 0.42, 0, 0.02, 0.45, '#ffd600', Math.PI / 2, 0, 0, 10);
  b.cyl(0.11, 0.11, 0.06, 0, 0.02, 0.68, '#00e5ff', Math.PI / 2, 0, 0, 10);
  b.sphere(0.16, 0, 0.27, 0.05, '#00e5ff', 1, 1, 1.3, 10);
  b.sphere(0.1, 0, 0.27, 0.05, '#ffea00', 1.1, 1.15, 1.5, 8);
  b.box(0.12, 0.34, 0.14, 0, -0.26, -0.12, '#7c4dff', 0.25, 0, 0);
  b.box(0.06, 0.12, 0.05, 0, -0.1, 0.1, '#ff9100');
  const g = new THREE.Group(); g.add(new THREE.Mesh(b.build(), m.vc));
  g.position.set(0.37, 1.12, 0.5); g.visible = false;
  return g;
}

export function setEquipped(on) {
  const p = G.player;
  if (on && (p.mode !== 'foot' || p.inVehicle)) { ui().toast(p.inVehicle ? 'Hop out to use your Paint Splat Blaster.' : 'You can use the blaster when you are standing on the ground.'); return; }
  blaster.on = on; sfx.click();
  if (on && !G.save.paintTip) { G.save.paintTip = true; ui().big('🎨 Paint Splat Blaster!', G.isTouch ? 'Tap Splat to shoot. Pop balloons for coins!' : 'Click or hold V to splat. B puts it away.'); }
  else if (on) ui().toast(G.isTouch ? '🎨 Blaster ready. Tap Splat!' : '🎨 Blaster ready. Click or hold V.');
}
export const toggleEquip = () => setEquipped(!blaster.on);

function muzzle(out) {
  const p = G.player, y = p.yaw, s = Math.sin(y), c = Math.cos(y);
  return out.set(p.pos.x + 0.37 * c + 1.2 * s, p.pos.y + 1.3, p.pos.z - 0.37 * s + 1.2 * c);
}
function shoot() {
  const b = blobs.find(o => !o.on); if (!b) return;
  G.camera.getWorldDirection(camDir);
  const P = V2.copy(G.camera.position).addScaledVector(camDir, 45);
  const M = muzzle(b.m.position);
  const d = P.clone().sub(M), T = Math.max(0.2, d.length() / SPEED);
  b.v.copy(d).divideScalar(T); b.v.y += 0.5 * GRAV * T;
  b.on = true; b.age = 0; b.m.visible = true; b.prev.copy(M);
  b.color = pick(COLORS); b.m.material.color.set(b.color);
  blaster.cd = 0.2; blaster.recoil = 0.12;
  sfx.shoot();
}

// ---------- hit tests ----------
function groundNormal(x, z, y, out) {
  const e = 1.2;
  const hx = ground(x - e, z, y + 1.5) - ground(x + e, z, y + 1.5), hz = ground(x, z - e, y + 1.5) - ground(x, z + e, y + 1.5);
  return out.set(hx, 2 * e, hz).normalize();
}
function splatAt(p, n, color, size) { worldDecal(p, n, color, size); burst(p, color, G.lite ? 3 : 5, 3.5, 1.5); sfx.splat(); }

function hitModelFace(model, half, h, q, color, owner) {
  const l = model.worldToLocal(V.copy(q));
  const dx = half.w - Math.abs(l.x), dz = half.l - Math.abs(l.z), dy = h - l.y;
  const n = new THREE.Vector3();
  if (dy <= dx && dy <= dz) { n.set(0, 1, 0); l.y = h; }
  else if (dx <= dz) { n.set(Math.sign(l.x) || 1, 0, 0); l.x = half.w * n.x; }
  else { n.set(0, 0, Math.sign(l.z) || 1); l.z = half.l * n.z; }
  l.y = clamp(l.y, 0.25, h);
  modelDecal(model, l, n, color, rand(1.2, 2.0));
  burst(q, color, 4, 3, 1.5); sfx.splat();
  if (owner && owner.isPolice) commitOffense('paintcop', q.x, q.z, 'splat a police car', { cooldown: 6 });
}
function hitPed(p, q, color) {
  const l = p.model.worldToLocal(V.copy(q));
  const n = new THREE.Vector3(0, 0, l.z >= 0 ? 1 : -1);
  l.set(clamp(l.x, -0.25, 0.25), clamp(l.y, 0.95, 1.85), 0.19 * n.z);
  modelDecal(p.model, l, n, color, 0.55, 7);
  burst(q, color, 5, 2.5, 1.5); sfx.splat(); sfx.hey();
  if (!p.heyS) { p.heyS = new THREE.Sprite(heyMat); p.heyS.scale.set(1.6, 0.8, 1); p.heyS.position.set(0, 2.7, 0); p.model.add(p.heyS); }
  p.heyS.visible = true; p.heyT = 1.4;
  heyList.add(p);
}
const heyList = new Set();
const heyMat = new THREE.SpriteMaterial({ map: null, depthWrite: false, fog: false });
function initHey() {
  heyMat.map = canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#fff'; g.strokeStyle = '#222'; g.lineWidth = 5; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill(); g.stroke();
    g.fillStyle = '#d50000'; g.font = '900 38px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Hey!', w / 2, h / 2 + 2);
  }, false);
}

function segSphere(a, b, c, r) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l2 = dx * dx + dy * dy + dz * dz || 1e-6;
  const t = clamp(((c.x - a.x) * dx + (c.y - a.y) * dy + (c.z - a.z) * dz) / l2, 0, 1);
  const px = a.x + dx * t - c.x, py = a.y + dy * t - c.y, pz = a.z + dz * t - c.z;
  return px * px + py * py + pz * pz < r * r;
}
const hp = new THREE.Vector3(), hn = new THREE.Vector3();
function stepBlob(b, dt) {
  b.age += dt; b.prev.copy(b.m.position);
  b.v.y -= GRAV * dt;
  const cur = V2.copy(b.prev).addScaledVector(b.v, dt);
  if (b.age > 3.5) { kill(b); return; }
  // targets
  for (const t of targets) { if (!t.alive) continue; if (segSphere(b.prev, cur, t.c, t.r)) { popTarget(t, b.color); kill(b); return; } }
  if (range.on) for (const t of range.balls) { if (t.alive && segSphere(b.prev, cur, t.c, t.r)) { popRange(t); kill(b); return; } }
  for (let k = 1; k <= 4; k++) {
    const q = hp.lerpVectors(b.prev, cur, k / 4);
    // people
    for (const p of G.peds) {
      if (Math.abs(p.pos.x - q.x) > 1 || Math.abs(p.pos.z - q.z) > 1) continue;
      if (Math.hypot(p.pos.x - q.x, p.pos.z - q.z) < 0.55 && q.y > p.pos.y && q.y < p.pos.y + 2.2) { hitPed(p, q, b.color); kill(b); return; }
    }
    // vehicles
    for (const list of [G.vehicles, G.police, G.traffic]) for (const v of list) {
      if (v.driver === 'player' || !v.model || !v.model.visible) continue;
      if (Math.abs(v.pos.x - q.x) > 7 || Math.abs(v.pos.z - q.z) > 7) continue;
      const half = v.half, h = (v.spec && v.spec.h) || (v.type === 'heli' ? 3.2 : 2.0);
      const l = v.model.worldToLocal(V.copy(q));
      if (Math.abs(l.x) < half.w + 0.1 && Math.abs(l.z) < half.l + 0.1 && l.y > 0.1 && l.y < h) { hitModelFace(v.model, half, h, q, b.color, v); kill(b); return; }
    }
    // buildings, trees, walls
    for (const c of queryColliders(q.x, q.z, 0.4)) {
      if (q.y >= c.top) continue;
      if (c.type === 'circle') {
        const dx = q.x - c.x, dz = q.z - c.z, d = Math.hypot(dx, dz);
        if (d < c.r + 0.05 && q.y > ground(c.x, c.z, q.y + 1) - 0.5) { hn.set(dx / (d || 1), 0, dz / (d || 1)); hp.set(c.x + hn.x * c.r, q.y, c.z + hn.z * c.r); splatAt(hp, hn, b.color, rand(1.6, 2.8)); kill(b); return; }
      } else if (q.x > c.x0 && q.x < c.x1 && q.z > c.z0 && q.z < c.z1) {
        const pv = b.prev;
        if (pv.y >= c.top - 0.05) { hn.set(0, 1, 0); hp.set(q.x, c.top, q.z); }
        else if (pv.x <= c.x0) { hn.set(-1, 0, 0); hp.set(c.x0, q.y, q.z); }
        else if (pv.x >= c.x1) { hn.set(1, 0, 0); hp.set(c.x1, q.y, q.z); }
        else if (pv.z <= c.z0) { hn.set(0, 0, -1); hp.set(q.x, q.y, c.z0); }
        else if (pv.z >= c.z1) { hn.set(0, 0, 1); hp.set(q.x, q.y, c.z1); }
        else { hn.set(0, 1, 0); hp.set(q.x, c.top, q.z); }
        if (q.y > ground(q.x, q.z, q.y + 1) - 0.3) { splatAt(hp, hn.clone(), b.color, rand(2.2, 4)); kill(b); return; }
      }
    }
    // props
    for (const p of nearProps(q.x, q.z)) {
      if (p.state !== 'ok') continue;
      if (Math.hypot(p.x - q.x, p.z - q.z) < 0.7 && q.y < ground(p.x, p.z, q.y + 1) + 1.4) { hn.set(q.x - p.x, 0, q.z - p.z).normalize(); hp.set(q.x, q.y, q.z); splatAt(hp, hn.clone(), b.color, 0.9); kill(b); return; }
    }
    // water and ground
    if (terrainH(q.x, q.z) < -1.2 && q.y <= waveH(q.x, q.z) + 0.1) { burst(q, '#ffffff', 4, 2.5, 3); sfx.splash(); kill(b); return; }
    const gy = ground(q.x, q.z, q.y + 1.6);
    if (q.y <= gy + 0.03) { hp.set(q.x, gy, q.z); groundNormal(q.x, q.z, gy, hn); splatAt(hp, hn.clone(), b.color, rand(2.2, 4)); kill(b); return; }
  }
  b.m.position.copy(cur);
}
function kill(b) { b.on = false; b.m.visible = false; }

// ---------- pop targets ----------
let balloonMesh, stringMesh, postMesh, discMeshes = [];
function lcg(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function initTargets() {
  const r = lcg(2024);
  const regions = [
    ['town', 9, () => [TOWN.x0 + r() * (TOWN.x1 - TOWN.x0), TOWN.z0 + r() * (TOWN.z1 - TOWN.z0)]],
    ['beach', 4, () => [(POI.shack ? POI.shack.x : 0) + (r() - 0.5) * 220, (POI.shack ? POI.shack.z : 500) + (r() - 0.5) * 80]],
    ['forest', 4, () => [-300 + (r() - 0.5) * 300, -250 + (r() - 0.5) * 300]],
    ['mountain', 4, () => [PEAK.x + (r() - 0.5) * 280, PEAK.z + (r() - 0.5) * 280]],
    ['airport', 3, () => [AIRPORT.x0 + r() * (AIRPORT.x1 - AIRPORT.x0), AIRPORT.z0 + r() * (AIRPORT.z1 - AIRPORT.z0)]],
    ['docks', 2, () => [(POI.docks ? POI.docks.x : 0) + (r() - 0.5) * 140, (POI.docks ? POI.docks.z : 0) + (r() - 0.5) * 140]],
    ['isle', 2, () => [SMALL.x + (r() - 0.5) * 200, SMALL.z + (r() - 0.5) * 200]],
    ['lighthouse', 2, () => [(POI.lighthouse ? POI.lighthouse.x : 0) + (r() - 0.5) * 120, (POI.lighthouse ? POI.lighthouse.z : 0) + (r() - 0.5) * 120]],
  ];
  let idx = 0;
  for (const [name, n, gen] of regions) {
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < n; tries++) {
      const [x, z] = gen();
      const h = terrainH(x, z);
      if (h < 1.5) continue;
      if (queryColliders(x, z, 3.2).length) continue;
      if (targets.some(t => Math.hypot(t.x - x, t.z - z) < 28)) continue;
      const road = isRoad(x, z, 3.5);
      const type = !road && placed % 3 === 1 ? 'board' : 'balloon';
      const gy = ground(x, z, 200);
      targets.push({ id: idx++, region: name, type, x, z, gy, yaw: r() * 6.28, color: COLORS[(r() * COLORS.length) | 0], alive: true, back: 0, ph: r() * 6, c: new THREE.Vector3(x, type === 'board' ? gy + 2.7 : gy + 4.8, z), r: type === 'board' ? 1.3 : 1.25 });
      placed++;
    }
  }
  const nb = targets.filter(t => t.type === 'balloon'), nbd = targets.filter(t => t.type === 'board');
  const bg = new THREE.SphereGeometry(0.95, 14, 10).scale(1, 1.22, 1);
  balloonMesh = new THREE.InstancedMesh(bg, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x222222 }), nb.length);
  stringMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), nb.length);
  postMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 1, 0.22), new THREE.MeshLambertMaterial({ color: 0x8d6e63 }), nbd.length);
  const dcol = [0xff1744, 0xffffff, 0xff1744, 0xffeb3b]; const drad = [1.3, 0.95, 0.6, 0.25];
  discMeshes = dcol.map((c, i) => new THREE.InstancedMesh(new THREE.CylinderGeometry(drad[i], drad[i], 0.12, 22).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: c }), nbd.length));
  nb.forEach((t, i) => { t.bi = i; balloonMesh.setColorAt(i, tmpC.set(t.color)); });
  nbd.forEach((t, i) => { t.bi = i; });
  for (const m of [balloonMesh, stringMesh, postMesh, ...discMeshes]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
  for (const t of nbd) writeBoard(t);
  for (const t of nb) writeBalloon(t, 0);
  balloonMesh.instanceColor.needsUpdate = true;
  window.__targets = targets;
}
const qI = new THREE.Quaternion();
function writeBalloon(t, time) {
  const bob = Math.sin(time * 1.6 + t.ph) * 0.3;
  if (!t.alive) { M4.makeScale(0, 0, 0); balloonMesh.setMatrixAt(t.bi, M4); stringMesh.setMatrixAt(t.bi, M4); return; }
  t.c.y = t.gy + 4.8 + bob;
  M4.compose(t.c, qI, SC.set(1, 1, 1)); balloonMesh.setMatrixAt(t.bi, M4);
  const len = t.c.y - 1.1 - t.gy;
  M4.compose(V.set(t.x, t.gy + len / 2, t.z), qI, SC.set(1, len, 1)); stringMesh.setMatrixAt(t.bi, M4);
}
function writeBoard(t) {
  if (!t.alive) { M4.makeScale(0, 0, 0); postMesh.setMatrixAt(t.bi, M4); discMeshes.forEach(d => d.setMatrixAt(t.bi, M4)); return; }
  Q1.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw);
  M4.compose(V.set(t.x, t.gy + 1.35, t.z), qI, SC.set(1, 2.7, 1)); postMesh.setMatrixAt(t.bi, M4);
  discMeshes.forEach((d, i) => {
    const off = V2.set(0, 0, 0.1 + i * 0.05).applyQuaternion(Q1);
    M4.compose(V.set(t.x + off.x, t.gy + 2.7, t.z + off.z), Q1, SC.set(1, 1, 1)); d.setMatrixAt(t.bi, M4);
  });
}
function popTarget(t, color) {
  t.alive = false; t.back = G.time + 120;
  const pay = t.type === 'board' ? 20 : 10;
  burst(t.c, color, G.lite ? 6 : 12, 5, 3); burst(t.c, '#ffffff', 3, 4, 3);
  sfx.pop(); addMoney(pay);
  G.save.popped = (G.save.popped || 0) + 1;
  const left = targets.filter(x => x.alive).length;
  if (left === 0) { ui().big('🎈 You popped every target!', 'They will come back soon.'); sfx.win(); }
  else if (G.save.popped % 10 === 0) ui().toast(`🎈 ${G.save.popped} targets popped! ${left} left on the island.`);
  if (t.type === 'board') writeBoard(t); else writeBalloon(t, G.time);
  for (const m of [balloonMesh, stringMesh, postMesh, ...discMeshes]) m.instanceMatrix.needsUpdate = true;
}

// ---------- Splat Range mini-game ----------
export const range = { on: false, t: 0, score: 0, balls: [], inside: true, x: 0, z: 0 };
const RANGE_TIME = 45;
function findRangeSpot() {
  const c = POI.shack || { x: 0, z: 500 };
  const flat = (x, z) => { const h = terrainH(x, z); if (h < 1.3 || h > 4.5) return false; for (const [dx, dz] of [[8, 0], [-8, 0], [0, 8], [0, -8], [6, 6], [-6, -6]]) if (Math.abs(terrainH(x + dx, z + dz) - h) > 0.7) return false; return true; };
  for (let rad = 30; rad < 260; rad += 8) for (let a = 0; a < 6.283; a += 0.2) {
    const x = c.x + Math.cos(a) * rad, z = c.z + Math.sin(a) * rad;
    if (!flat(x, z) || isRoad(x, z, 12) || queryColliders(x, z, 14).length) continue;
    if (Math.hypot(x - POI.plaza.x, z - POI.plaza.z) < 20) continue;
    return { x, z };
  }
  return { x: c.x + 30, z: c.z + 30 };
}
function initRange() {
  const s = findRangeSpot(); range.x = s.x; range.z = s.z;
  const gy = ground(s.x, s.z, 80);
  POI.range = { x: s.x, z: s.z };
  const g = new THREE.Group(); g.position.set(s.x, gy, s.z);
  const col = 0xff4081;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 2.4, 28, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false })); ring.position.y = 1.2;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, depthWrite: false })); disc.position.y = 0.14;
  g.add(ring, disc);
  const sp = emojiSprite('🎯', 3.2, '#00000088'); sp.position.y = 4.8; g.add(sp);
  scene.add(g); range.marker = g; range.sp = sp;
  // booth behind the marker
  const b = new Builder(), bx = 0, bz = -7;
  b.box(7, 1.2, 1.6, bx, 0.6, bz, '#8d6e63'); b.box(7.4, 0.15, 2, bx, 1.28, bz, '#d7ccc8');
  for (const sx of [-3.4, 3.4]) b.box(0.25, 4, 0.25, bx + sx, 2, bz - 0.5, '#5d4037');
  for (let i = 0; i < 8; i++) b.box(0.95, 0.15, 3.4, bx - 3.5 + i * 1, 4.1 + 0.001 * i, bz - 0.2, i % 2 ? '#ffffff' : '#ff4081', 0.12, 0, 0);
  for (let i = 0; i < 5; i++) b.sphere(0.35, bx - 2.4 + i * 1.2, 1.8, bz + 0.2, COLORS[i], 1, 1.2, 1, 8);
  const bm = new THREE.Mesh(b.build(), getMats().vc); g.add(bm);
  const tex = canvasTex(384, 96, (c, w, h) => { c.fillStyle = '#ff4081'; c.fillRect(0, 0, w, h); c.lineWidth = 8; c.strokeStyle = '#fff'; c.strokeRect(4, 4, w - 8, h - 8); c.fillStyle = '#fff'; c.font = '900 50px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('SPLAT RANGE', w / 2, h / 2 + 3); }, false);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(0, 5.6, bz + 1.7); g.add(sign);
  addCollider({ type: 'box', x0: s.x - 3.7, x1: s.x + 3.7, z0: s.z + bz - 1, z1: s.z + bz + 1, top: gy + 4.2, roof: false });
  icons.push({ x: s.x, z: s.z, icon: '🎯', label: 'Splat Range' });
  // flying range balloons
  const bgm = new THREE.SphereGeometry(0.95, 12, 9).scale(1, 1.2, 1);
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(bgm, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x222222 })); m.visible = false; scene.add(m);
    range.balls.push({ m, alive: false, c: m.position, r: 1.25, t: 0, gold: false, ph: 0 });
  }
}
function spawnRangeBall(t) {
  for (let tries = 0; tries < 12; tries++) {
    const a = Math.random() * 6.283, d = rand(9, 26);
    const x = range.x + Math.cos(a) * d, z = range.z + Math.sin(a) * d;
    if (queryColliders(x, z, 2).length) continue;
    const y = Math.max(ground(x, z, 200), 0) + rand(2.5, 8.5);
    t.gold = Math.random() < 0.18; t.alive = true; t.t = rand(6, 9); t.ph = Math.random() * 6; t.base = y;
    t.m.material.color.set(t.gold ? '#ffd54f' : pick(COLORS)); t.m.material.emissive.set(t.gold ? 0x6a4a00 : 0x222222);
    t.m.position.set(x, y, z); t.m.scale.setScalar(t.gold ? 1.25 : 1); t.m.visible = true; t.r = t.gold ? 1.5 : 1.25; return;
  }
}
function popRange(t) {
  t.alive = false; t.m.visible = false;
  burst(t.c, '#' + t.m.material.color.getHexString(), 10, 5, 3); sfx.pop();
  range.score += t.gold ? 3 : 1;
  if (t.gold) ui().toast('⭐ Gold balloon! +3');
}
function startRange() {
  range.on = true; range.t = RANGE_TIME; range.score = 0;
  if (!blaster.on) setEquipped(true);
  for (const b of range.balls) { b.alive = false; b.m.visible = false; }
  for (let i = 0; i < 6; i++) spawnRangeBall(range.balls[i]);
  ui().big('🎯 Splat Range!', `Pop balloons! Gold ones are worth 3. ${RANGE_TIME} seconds!`);
  sfx.check();
}
function endRange(why) {
  if (!range.on) return;
  range.on = false;
  for (const b of range.balls) { b.alive = false; b.m.visible = false; }
  ui().banner(null);
  const best = G.save.best.splat || 0, nb = range.score > best;
  if (nb) G.save.best.splat = range.score;
  const pay = range.score * 8 + (nb && range.score > 0 ? 50 : 0);
  if (why === 'time') {
    if (pay > 0) addMoney(pay);
    ui().big(`🎯 Score: ${range.score}${nb && range.score > 0 ? ' · New best!' : ''}`, `${pay > 0 ? '+$' + pay + ' · ' : ''}Best: ${G.save.best.splat || 0}`);
    sfx.win();
  } else { ui().toast(`Splat Range stopped. Score ${range.score}.`); }
  G.save.done.splat = (G.save.done.splat || 0) + 1;
  saveGame(true);
}
export function endRangeNow(why = 'stop') { endRange(why); }

// ---------- per frame ----------
export function initPaint(sc) {
  scene = sc;
  initDecals(); initPools(); initHey(); initTargets(); initRange();
  blasterMesh = makeBlasterModel(); G.player.model.add(blasterMesh);
}
export function updatePaint(dt) {
  const p = G.player, foot = p.mode === 'foot' && !p.inVehicle;
  if (takePressed('blaster')) toggleEquip();
  const wantFire = takePressed('fire');
  if (takePressed('splatbtn') && !blaster.on && foot) setEquipped(true);
  if (blaster.on && !foot) { blaster.on = false; }
  blaster.aim = blaster.on && foot;
  p.aim = blaster.aim;
  blasterMesh.visible = blaster.aim;
  $('xhair').classList.toggle('hidden', !blaster.aim);
  if (blaster.recoil > 0) { blaster.recoil = Math.max(0, blaster.recoil - dt); blasterMesh.position.z = 0.5 - blaster.recoil * 1.2; }
  blaster.cd -= dt;
  if (blaster.aim && blaster.cd <= 0 && (wantFire || input.fire)) shoot();
  for (const b of blobs) if (b.on) stepBlob(b, dt);
  for (const o of parts) if (o.on) {
    o.t -= dt; o.v.y -= 16 * dt; o.m.position.addScaledVector(o.v, dt);
    if (o.t <= 0) { o.on = false; o.m.visible = false; }
  }
  // peds saying Hey and wiping off paint
  for (const q of heyList) { q.heyT -= dt; if (q.heyT <= 0) { q.heyS.visible = false; heyList.delete(q); } }
  for (let i = modelDecals.length - 1; i >= 0; i--) { const o = modelDecals[i]; if (o.expire && G.time > o.expire) { o.parent.remove(o.mesh); modelDecals.splice(i, 1); } }
  // targets: bob and come back
  let dirty = false;
  const pp = p.pos;
  for (const t of targets) {
    if (!t.alive) { if (G.time > t.back && Math.hypot(t.x - pp.x, t.z - pp.z) > 30) { t.alive = true; if (t.type === 'board') writeBoard(t); else writeBalloon(t, G.time); dirty = true; } continue; }
    if (t.type === 'balloon' && Math.abs(t.x - pp.x) < 160 && Math.abs(t.z - pp.z) < 160) { writeBalloon(t, G.time); dirty = true; }
  }
  if (dirty) for (const m of [balloonMesh, stringMesh, postMesh, ...discMeshes]) m.instanceMatrix.needsUpdate = true;
  // splat range
  const d = Math.hypot(range.x - pp.x, range.z - pp.z);
  range.sp.position.y = 4.8 + Math.sin(G.time * 2.4) * 0.25;
  range.marker.visible = d < 500 && !range.on;
  if (range.on) {
    range.t -= dt;
    for (const t of range.balls) {
      if (t.alive) { t.t -= dt; t.m.position.y = t.base + Math.sin(G.time * 2 + t.ph) * 0.4; if (t.t <= 0) { t.alive = false; t.m.visible = false; } }
      else if (Math.random() < dt * 1.6) spawnRangeBall(t);
    }
    ui().banner('🎯 Splat Range', `Score ${range.score}  ·  Best ${G.save.best.splat || 0}`, range.t);
    if (range.t <= 0) endRange('time');
    else if (!foot || d > 60 || G.mission) endRange('left');
  } else {
    if (d > 7) range.inside = false;
    else if (d < 4.5 && !range.inside && foot && !G.mission) { range.inside = true; startRange(); }
  }
}
export function aliveTargets() { return targets.filter(t => t.alive); }

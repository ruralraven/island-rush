// Skyscraper elevators, the Ferris wheel ride, the Fun Fair and extra detail.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { POI, skyscrapers, starSpots, ground, terrainH, addCollider, getMats, icons, queryColliders } from './world.js';
import { Builder, emojiSprite, canvasTex, clamp } from './util.js';
import { enterRoom, lobbyFor, lobbyElevatorSpot } from './interiors.js';
import { makeCar, VEH } from './models.js';
import { sfx } from './audio.js';

const $ = id => document.getElementById(id);
const ui = () => G.ui;
let wheel = null, cabinMesh = null, bulbMat = null, carousel = null;
const W = { x: 0, y: 0, z: 0, hubY: 0, R: 22, N: 16, speed: 0.15, ang: 0 };
export const ride = { on: false, k: 0, start: 0 };
const elev = { on: false, t: 0, to: null, msg: '' };
const markers = [];
let near = null;

function marker(x, y, z, color, emoji, scene) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.8, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false }));
  disc.position.y = 0.12;
  const sp = emojiSprite(emoji, 1.8, '#00000088'); sp.position.y = 3;
  g.add(disc, sp); scene.add(g); markers.push({ g, sp });
  return g;
}

export function initAttractions(scene) {
  for (const s of skyscrapers) {
    marker(s.door.x, s.door.y, s.door.z, 0x80deea, '🚪', scene);
    marker(s.roof.x, s.roof.y, s.roof.z - 1.4, 0x80deea, '⬇️', scene);
  }
  buildFair(scene);
  window.__attr = { ride, W, skyscrapers };
}

// ---------- Fun Fair ----------
function buildFair(scene) {
  const m = getMats(), F = POI.ferris;
  W.x = F.x; W.z = F.z; W.y = F.y; W.hubY = F.y + W.R + 4.5; W.N = G.lite ? 12 : 16;
  const det = new Builder(), glowB = new Builder();
  // A-frame legs and the boarding deck
  for (const s of [-1, 1]) for (const zz of [-2.2, 2.2]) det.box(1.1, W.R + 6, 1.1, W.x + s * 5.5, W.y + (W.R + 4.5) / 2, W.z + zz, '#eceff1', 0, 0, s * 0.24);
  det.box(2.2, 2.2, 6, W.x, W.hubY, W.z, '#90a4ae');
  det.box(12, 1.2, 9, W.x, W.y + 0.6, W.z + 2, '#8d6e63');
  det.box(4, 0.5, 3, W.x, W.y + 0.25, W.z + 8, '#a1887f');
  addCollider({ type: 'box', x0: W.x - 6, x1: W.x + 6, z0: W.z - 2.5, z1: W.z + 6.5, top: W.y + 1.2, roof: true });
  // wheel: rims, spokes, bulbs
  const wb = new Builder(), bb = new Builder();
  for (const zz of [-1.6, 1.6]) {
    wb.add(new THREE.TorusGeometry(W.R, 0.35, 6, 56), new THREE.Matrix4().makeTranslation(0, 0, zz), '#ec407a');
    wb.add(new THREE.TorusGeometry(W.R * 0.55, 0.22, 6, 40), new THREE.Matrix4().makeTranslation(0, 0, zz), '#ffd54f');
    for (let k = 0; k < W.N; k++) { const t = k / W.N * Math.PI * 2; wb.box(0.22, W.R, 0.22, Math.cos(t) * W.R / 2, Math.sin(t) * W.R / 2, zz, '#ffffff', 0, 0, t - Math.PI / 2); }
  }
  const nb = G.lite ? 48 : 96, bc = ['#ff1744', '#ffea00', '#00e5ff', '#76ff03', '#ff4081', '#ffffff'];
  for (let k = 0; k < nb; k++) { const t = k / nb * Math.PI * 2; for (const zz of [-1.95, 1.95]) bb.box(0.35, 0.35, 0.35, Math.cos(t) * W.R, Math.sin(t) * W.R, zz, bc[k % bc.length]); }
  for (let k = 0; k < W.N; k++) { const t = k / W.N * Math.PI * 2; bb.box(0.3, 0.3, 0.3, Math.cos(t) * W.R * 0.55, Math.sin(t) * W.R * 0.55, 1.9, bc[(k + 2) % bc.length]); }
  bulbMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  wheel = new THREE.Group(); wheel.position.set(W.x, W.hubY, W.z);
  wheel.add(new THREE.Mesh(wb.build(), m.vc), new THREE.Mesh(bb.build(), bulbMat));
  scene.add(wheel);
  // cabins: one instanced mesh, each its own color
  const cb = new Builder();
  cb.box(2.6, 0.25, 2.2, 0, -1.2, 0, '#ffffff'); cb.box(2.6, 1.0, 2.2, 0, -0.6, 0, '#ffffff');
  for (const [ox, oz] of [[-1.2, -1], [1.2, -1], [-1.2, 1], [1.2, 1]]) cb.box(0.12, 1.4, 0.12, ox, 0.6, oz, '#dddddd');
  cb.box(2.9, 0.3, 2.5, 0, 1.35, 0, '#ffffff'); cb.box(0.14, 1.6, 0.14, 0, 2.3, 0, '#bbbbbb');
  cabinMesh = new THREE.InstancedMesh(cb.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), W.N);
  const cc = ['#ffca28', '#29b6f6', '#66bb6a', '#ef5350', '#ab47bc', '#ff7043', '#26c6da', '#d4e157'];
  for (let k = 0; k < W.N; k++) cabinMesh.setColorAt(k, new THREE.Color(cc[k % cc.length]));
  cabinMesh.frustumCulled = false; cabinMesh.castShadow = !G.lite; scene.add(cabinMesh);
  // star at the very top of the ride
  starSpots.push({ x: W.x, y: W.hubY + W.R - 3.4, z: W.z, id: 'ferris' });
  marker(W.x, W.y + 0.5, W.z + 8, 0xff4081, '🎡', scene);
  // fair stalls, fence, bunting, lamps, benches
  const stripe = ['#ff4081', '#29b6f6', '#ffca28', '#66bb6a', '#ab47bc', '#ff7043'];
  const stalls = [[-30, 14], [-20, 14], [-10, 14], [12, 14], [22, 14], [32, 14], [-34, -6], [36, -6]];
  stalls.forEach(([ox, oz], i) => {
    const x = W.x + ox, z = W.z + oz, y = terrainH(x, z);
    det.box(5, 1.1, 2.2, x, y + 0.55, z, '#fafafa'); det.box(5.2, 0.12, 2.4, x, y + 1.15, z, '#8d6e63');
    for (const sx of [-2.4, 2.4]) det.box(0.15, 3, 0.15, x + sx, y + 1.5, z - 0.9, '#eeeeee');
    for (let k = 0; k < 6; k++) det.box(0.88, 0.14, 3, x - 2.2 + k * 0.88, y + 3.05, z - 0.2, k % 2 ? '#ffffff' : stripe[i % stripe.length], 0.22, 0, 0);
    glowB.box(3.4, 0.6, 0.12, x, y + 2.4, z + 1.16, stripe[(i + 1) % stripe.length]);
    for (let k = 0; k < 4; k++) det.sphere(0.25, x - 1.5 + k, y + 1.4, z + 0.3, stripe[(i + k) % stripe.length], 1, 1.2, 1, 6);
    addCollider({ type: 'box', x0: x - 2.5, x1: x + 2.5, z0: z - 1.1, z1: z + 1.1, top: y + 1.2, roof: false });
  });
  // lamp posts and bunting around the fair
  const lampSpots = [];
  for (let k = 0; k < 10; k++) { const ox = -40 + k * 9, oz = 22; lampSpots.push([W.x + ox, W.z + oz]); }
  for (const [x, z] of lampSpots) { const y = terrainH(x, z); det.cyl(0.08, 0.12, 4.5, x, y + 2.25, z, '#37474f'); glowB.sphere(0.4, x, y + 4.7, z, '#fff59d'); }
  for (let k = 0; k < lampSpots.length - 1; k++) {
    const [x1, z1] = lampSpots[k], [x2] = lampSpots[k + 1], y = terrainH(x1, z1) + 4.1;
    for (let f = 0; f < 6; f++) det.box(0.5, 0.6, 0.04, x1 + (x2 - x1) * (f + 0.5) / 6, y - Math.sin((f + 0.5) / 6 * Math.PI) * 0.5, z1, stripe[f % stripe.length]);
  }
  // white picket fence along the back
  for (let x = W.x - 44; x < W.x + 45; x += 1.2) { const z = W.z - 14, y = terrainH(x, z); det.box(0.14, 1.1, 0.08, x, y + 0.55, z, '#ffffff'); }
  det.box(89, 0.12, 0.06, W.x, terrainH(W.x, W.z - 14) + 0.8, W.z - 14, '#ffffff');
  // boardwalk deck tiles
  for (let x = W.x - 44; x <= W.x + 44; x += 6) for (let z = W.z + 18; z <= W.z + 26; z += 6) { const y = terrainH(x, z); det.box(6, 0.2, 6, x, y + 0.1, z, (Math.round(x / 6 + z / 6) % 2) ? '#bcaaa4' : '#a1887f'); }
  // benches
  for (const ox of [-26, -6, 16, 28]) { const x = W.x + ox, z = W.z + 24, y = terrainH(x, z); det.box(2.4, 0.15, 0.7, x, y + 0.65, z, '#795548'); det.box(2.4, 0.6, 0.12, x, y + 1, z - 0.32, '#795548'); for (const sx of [-1, 1]) det.box(0.12, 0.6, 0.6, x + sx, y + 0.3, z, '#424242'); }
  // a little carousel
  const cxr = W.x - 22, czr = W.z - 4, cyr = terrainH(cxr, czr);
  det.cyl(5.5, 5.5, 0.5, cxr, cyr + 0.25, czr, '#ffe0b2', 0, 0, 0, 24);
  det.cyl(0.5, 0.5, 5, cxr, cyr + 2.6, czr, '#ffd54f');
  det.cyl(0.2, 6, 2, cxr, cyr + 6, czr, '#ec407a', 0, 0, 0, 12);
  addCollider({ type: 'circle', x: cxr, z: czr, r: 5.5, top: cyr + 0.5, roof: true });
  const hb = new Builder();
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, x = Math.cos(a) * 4, z = Math.sin(a) * 4; hb.cyl(0.06, 0.06, 4.4, x, 2.7, z, '#eeeeee'); hb.box(0.5, 0.9, 1.5, x, 1.5, z, stripe[k % stripe.length], 0, -a, 0); hb.box(0.4, 0.6, 0.4, x, 2.1, z + 0.0, stripe[k % stripe.length], 0, -a, 0); }
  carousel = new THREE.Mesh(hb.build(), m.vc); carousel.position.set(cxr, cyr, czr); scene.add(carousel);
  // parked cars at the fair lot (not in lite mode)
  if (!G.lite) {
    const kinds = ['sedan', 'van', 'taxi', 'sedan', 'pickup', 'sedan'], cols = ['#e53935', '#1e88e5', '#ffd600', '#43a047', '#8e24aa', '#ff7043'];
    kinds.forEach((k, i) => {
      const x = W.x + 52 + (i % 3) * 3.4, z = W.z - 6 + Math.floor(i / 3) * 8, y = terrainH(x, z);
      if (y < 0.5 || queryColliders(x, z, 2.5).length) return;
      const c = makeCar(k, cols[i], { merged: true, stripe: '#ffffff' }); c.position.set(x, y, z); scene.add(c);
      addCollider({ type: 'box', x0: x - 1.1, x1: x + 1.1, z0: z - 2.4, z1: z + 2.4, top: y + 1.8, roof: true });
    });
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), new THREE.MeshBasicMaterial({ map: canvasTex(400, 88, (c, w, h) => { c.fillStyle = '#ff4081'; c.fillRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8); c.fillStyle = '#fff'; c.font = '900 52px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('FUN FAIR', w / 2, h / 2 + 3); }, false) }));
  const sy = terrainH(W.x - 8, W.z + 22); sign.position.set(W.x - 4, sy + 6.5, W.z + 22); scene.add(sign);
  det.box(0.4, 6.5, 0.4, W.x - 9.2, sy + 3.25, W.z + 22, '#ff4081'); det.box(0.4, 6.5, 0.4, W.x + 1.2, sy + 3.25, W.z + 22, '#ff4081');
  scene.add(new THREE.Mesh(det.build(), m.vc));
  if (!glowB.empty) scene.add(new THREE.Mesh(glowB.build(), m.vcGlow));
}

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1);
function cabinPos(k, out) {
  const a = W.ang + k / W.N * Math.PI * 2;
  return out.set(W.x + Math.cos(a) * W.R, W.hubY + Math.sin(a) * W.R - 2.4, W.z);
}
function cabinAngle(k) { return W.ang + k / W.N * Math.PI * 2; }

// ---------- per frame ----------
export function updateAttractions(dt) {
  W.ang += dt * W.speed;
  wheel.rotation.z = W.ang;
  for (let k = 0; k < W.N; k++) { cabinPos(k, V); M4.compose(V, Q, S1); cabinMesh.setMatrixAt(k, M4); }
  cabinMesh.instanceMatrix.needsUpdate = true;
  carousel.rotation.y += dt * 0.6;
  const lit = 0.75 + 0.6 * G.night; bulbMat.color.setScalar(lit);
  for (const mk of markers) mk.sp.position.y = 3 + Math.sin(G.time * 2.4) * 0.2;
  const p = G.player;
  if (ride.on) {
    ride.t += dt; cabinPos(ride.k, V);
    p.pos.set(V.x, V.y - 1.1, V.z); p.vel.set(0, 0, 0); p.vy = 0;
    const m = p.model; m.position.copy(p.pos); m.rotation.set(0, 0, 0);
    const done = W.ang - ride.start;
    if (done >= Math.PI * 2) leaveRide(true);
  }
  if (elev.on) {
    elev.t += dt;
    const f = $('fade');
    if (elev.t > 0.45 && elev.to && elev.to.room) { const id = elev.to.room; elev.to = null; enterRoom(id, lobbyElevatorSpot(id)); }
    if (elev.t > 0.45 && elev.to) { p.teleport(elev.to.x, elev.to.z, elev.to.y); p.yaw = elev.yaw; elev.to = null; if (G.camYawTo) G.camYawTo(elev.yaw); }
    if (elev.t > 1.0) { elev.on = false; f.classList.remove('on'); ui().big(elev.msg, elev.sub); }
  }
  // what is near on foot
  near = null;
  if (p.mode === 'foot' && !elev.on) {
    for (const s of skyscrapers) {
      // v6: the street door now leads into the lobby (see interiors.js); the elevator is inside
      if (Math.hypot(p.pos.x - s.roof.x, p.pos.z - (s.roof.z - 1.4)) < 3.4 && Math.abs(p.pos.y - s.top) < 3) { near = { type: 'down', s }; break; }
    }
    if (!near && Math.hypot(p.pos.x - W.x, p.pos.z - (W.z + 8)) < 4.2) near = { type: 'ferris' };
  }
  G.attrLabel = ride.on ? 'Get off' : near ? (near.type === 'ferris' ? 'Ride' : 'Elevator') : null;
}
export function attractionPrompt() {
  if (ride.on) return G.isTouch ? '🎡 Enjoy the view! Tap Get off at the bottom.' : '🎡 Enjoy the view! Press E at the bottom to get off.';
  if (!near) return null;
  const k = G.isTouch ? 'Tap' : 'Press E';
  if (near.type === 'up') return `${k}: 🛗 elevator to the roof of ${near.s.name}`;
  if (near.type === 'down') return `${k}: 🛗 elevator back down`;
  return `${k}: 🎡 ride the Ferris wheel`;
}
export function attractionUse() {
  const p = G.player;
  if (ride.on) {
    const a = ((cabinAngle(ride.k) + Math.PI / 2) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    if (ride.t < 2) ui().toast('The ride just started. Enjoy the view!');
    else if (a < 0.4 || a > Math.PI * 2 - 0.4) leaveRide(false);
    else ui().toast('Wait until your cabin gets to the bottom, then hop off.');
    return true;
  }
  if (!near) return false;
  if (near.type === 'ferris') { startRide(); return true; }
  const s = near.s;
  const up = near.type === 'up';
  elev.on = true; elev.t = 0; $('fade').classList.add('on'); sfx.check();
  const lob = !up && lobbyFor(skyscrapers.indexOf(s));
  elev.to = up ? { x: s.roof.x, z: s.roof.z + 1, y: s.top } : lob ? { room: lob } : { x: s.door.x, z: s.door.z + 2.5, y: s.door.y };
  elev.yaw = up ? Math.PI : 0;
  elev.msg = up ? `🏙️ Top of ${s.name}!` : lob ? `🛗 ${s.name} Lobby` : '🛗 Back on the street';
  elev.sub = up ? (G.isTouch ? 'Look around! Jump off to parachute, or tap Elevator to go down.' : 'Look around! Jump off to parachute down, or press E at the elevator.') : '';
  return true;
}
function startRide() {
  // the cabin closest to the bottom
  let best = 0, bd = 1e9;
  for (let k = 0; k < W.N; k++) { const a = ((cabinAngle(k) + Math.PI / 2) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2); const d = Math.min(a, Math.PI * 2 - a); if (d < bd) { bd = d; best = k; } }
  ride.on = true; ride.k = best; ride.start = W.ang; ride.t = 0;
  const p = G.player; p.mode = 'ride'; p.model.visible = true; p.chute.visible = false;
  sfx.door(); ui().big('🎡 All aboard!', 'One full loop. Look around!');
  G.rideCam = true;
}
function leaveRide(full) {
  ride.on = false; G.rideCam = false;
  const p = G.player; p.mode = 'foot';
  p.teleport(W.x, W.z + 8.5, ground(W.x, W.z + 8.5, W.y + 2));
  p.yaw = 0; sfx.door();
  if (full) { sfx.win(); ui().big('🎡 What a view!', 'Ride again any time.'); }
}
export function isRiding() { return ride.on || elev.on; }

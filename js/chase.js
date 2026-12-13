// v6: police speed boats on the water and a police helicopter with a spotlight.
// Cartoon and friendly: nobody shoots. Boats bump and box you in, the helicopter only watches.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { Vehicle } from './vehicles.js';
import { makeHeli, flashRed, flashBlue } from './models.js';
import { terrainH, ground } from './world.js';
import { clamp, lerp, angDiff, rand } from './util.js';
import { sfx } from './audio.js';

G.policeBoats = []; G.policeHeli = null;
let scene = null, events = null, heliTipT = 0, boatTipT = 0;
const ui = () => G.ui;

export function initChase(sc, ev) { scene = sc; events = ev; }

function lightBar(w = 1.2) {
  const bar = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.35), new THREE.MeshLambertMaterial({ color: 0x222222 }));
  const r = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 0.22, 0.33), flashRed); r.position.set(-w * 0.26, 0.14, 0);
  const b = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 0.22, 0.33), flashBlue); b.position.set(w * 0.26, 0.14, 0);
  bar.add(base, r, b); return bar;
}
export function playerOnWater() {
  const p = G.player, v = p.inVehicle ? p.vehicle : null;
  if (v) return v.type === 'boat';
  return p.mode === 'swim' || (terrainH(p.pos.x, p.pos.z) < -1.5 && p.pos.y < 1);
}
function waterSpot(px, pz, r0, r1) {
  for (let k = 0; k < 40; k++) {
    const a = Math.random() * Math.PI * 2, r = rand(r0, r1), x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
    if (terrainH(x, z) < -3 && terrainH((x + px) / 2, (z + pz) / 2) < -1.5) return { x, z };
  }
  return null;
}
export function spawnPoliceBoat(x, z) {
  const v = new Vehicle('policeboat', x, z, Math.random() * 6.28, { events });
  v.driver = 'police'; v.mode = 'chase'; v.stuck = 0; v.isBoatCop = true;
  const bar = lightBar(1.3); bar.position.set(0, 1.35, -0.4); v.model.add(bar); v.model.userData.bar = bar;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.22, 3.6), new THREE.MeshLambertMaterial({ color: 0x1e3a8a })); stripe.position.set(0, 0.35, -0.4); v.model.add(stripe);
  const tag = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.12, 1.2), new THREE.MeshBasicMaterial({ color: 0xffffff })); tag.position.set(0, 0.35, 0.3); v.model.add(tag);
  G.policeBoats.push(v);
  return v;
}
function removeBoat(v) { v.dispose ? v.dispose() : scene.remove(v.model); v.dead = true; }

function makePoliceHeli() {
  const m = makeHeli('#1a237e');
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.35, 2.4), new THREE.MeshLambertMaterial({ color: 0xffffff })); stripe.position.set(0, 1.5, 0.1); m.add(stripe);
  const bar = lightBar(1.0); bar.position.set(0, 0.05, 0.6); m.add(bar); m.userData.bar = bar;
  // spotlight cone (points down, stretched every frame) and the light circle on the ground
  const coneG = new THREE.CylinderGeometry(0.4, 1, 1, 20, 1, true); coneG.translate(0, -0.5, 0);
  const cone = new THREE.Mesh(coneG, new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  disc.renderOrder = 3; cone.renderOrder = 4;
  return { model: m, cone, disc };
}
function spawnHeli() {
  const p = G.player.pos, a = Math.random() * 6.28;
  const h = makePoliceHeli();
  const pos = new THREE.Vector3(p.x + Math.cos(a) * 260, Math.max(60, p.y + 50), p.z + Math.sin(a) * 260);
  const heli = { ...h, pos, vel: new THREE.Vector3(), yaw: 0, mode: 'chase', heli: true, spot: new THREE.Vector3(p.x + 30, p.y, p.z + 30), sees: false, leaving: 0, lostT: 0 };
  scene.add(h.model, h.cone, h.disc);
  G.policeHeli = heli;
  ui().toast('🚁 A police helicopter is coming! Hide under something to get out of its spotlight.');
  sfx.wanted();
}
function removeHeli() { const h = G.policeHeli; if (!h) return; scene.remove(h.model, h.cone, h.disc); G.policeHeli = null; }

export function playerCovered() {
  const p = G.player;
  if (G.indoor) return true;
  const top = ground(p.pos.x, p.pos.z, 1e9);
  if (top > p.pos.y + 2.2) return true; // a bridge, roof, canopy or tunnel above you
  return false;
}

export function updateChase(dt) {
  if (!scene) return;
  const pl = G.player, pp = pl.pos, pv = pl.inVehicle ? pl.vehicle : null;
  const onWater = playerOnWater();
  // ---------- boats ----------
  const wantB = G.wanted > 0 && onWater && !G.indoor ? Math.min(3, 1 + Math.floor(G.wanted / 2)) : 0;
  const live = G.policeBoats.filter(b => b.mode === 'chase');
  if (live.length < wantB && Math.random() < dt * 1.5) {
    const s = waterSpot(pp.x, pp.z, 70, 130);
    if (s) { spawnPoliceBoat(s.x, s.z); if (G.time - boatTipT > 20) { boatTipT = G.time; ui().toast('🚤 Police boats are after you! Out-run them or get back on land.'); } }
  }
  let close = false, seen = false;
  for (const b of G.policeBoats) {
    const dx = pp.x - b.pos.x, dz = pp.z - b.pos.z, d = Math.hypot(dx, dz);
    if (b.mode === 'chase' && (G.wanted === 0 || (!onWater && d > 40) || G.indoor)) { b.mode = 'leave'; b.leaveT = 0; }
    if (b.mode === 'chase') {
      // aim a little to the side of you to box you in, then ram in close
      const side = (G.policeBoats.indexOf(b) % 2 ? 1 : -1) * (d > 25 ? 10 : 0);
      const pvx = pv ? pv.vel.x : pl.vel.x, pvz = pv ? pv.vel.z : pl.vel.z;
      const tx = pp.x + pvx * 0.6 + (-dz / (d || 1)) * side, tz = pp.z + pvz * 0.6 + (dx / (d || 1)) * side;
      const want = Math.atan2(tx - b.pos.x, tz - b.pos.z);
      const steer = clamp(-angDiff(want, b.yaw) * 2.2, -1, 1);
      const slow = (pv ? pv.speed : pl.speed) < 4;
      const throttle = d > 12 ? 1 : slow ? (d > 6 ? 0.4 : -0.3) : 0.9;
      b.update(dt, { throttle, steer, handbrake: false, boost: false });
      if (d < 60) seen = true;
      if (d < 8 && slow) close = true;
      // stuck on a beach: pop back out into open water somewhere behind you
      b.stuck = b.speed < 1.5 ? b.stuck + dt : 0;
      if (b.stuck > 3 || d > 400) { const s = waterSpot(pp.x, pp.z, 80, 140); if (s) { b.pos.set(s.x, 0, s.z); b.vel.set(0, 0, 0); b.stuck = 0; b.sync(0); } }
      // bump the player boat (or swimmer)
      const R = pv ? 4.6 : 3;
      if (d < R) {
        const nx = dx / (d || 1), nz = dz / (d || 1);
        if (pv) { pv.pos.x = b.pos.x + nx * R; pv.pos.z = b.pos.z + nz * R; pv.vel.multiplyScalar(0.8); const vn = (pv.vel.x - b.vel.x) * nx + (pv.vel.z - b.vel.z) * nz; if (vn < 0) { pv.vel.x -= nx * vn * 1.3; pv.vel.z -= nz * vn * 1.3; } }
        else { pp.x = b.pos.x + nx * R; pp.z = b.pos.z + nz * R; }
        b.vel.multiplyScalar(0.7);
        if (G.time - (b.bumpT || 0) > 1) { b.bumpT = G.time; sfx.boing(); }
      }
    } else {
      b.leaveT += dt;
      const away = Math.atan2(b.pos.x - pp.x, b.pos.z - pp.z);
      b.update(dt, { throttle: 0.8, steer: clamp(-angDiff(away, b.yaw) * 2, -1, 1), handbrake: false });
      if (b.leaveT > 9 || d > 300) removeBoat(b);
    }
    const bar = b.model.userData.bar;
    if (bar) { const ph = Math.floor(G.time * 6) % 2; bar.children[1].visible = ph === 0 || b.mode !== 'chase'; bar.children[2].visible = ph === 1 || b.mode !== 'chase'; }
  }
  for (let i = G.policeBoats.length - 1; i >= 0; i--) if (G.policeBoats[i].dead) G.policeBoats.splice(i, 1);
  // ---------- helicopter ----------
  if (G.wanted >= 3 && !G.policeHeli) spawnHeli();
  const h = G.policeHeli;
  h && (h.sees = false);
  if (h) {
    if (G.wanted < 3 && h.mode === 'chase') { h.mode = 'leave'; h.leaving = 0; }
    const t = h.model.userData;
    if (t.rotor) t.rotor.rotation.y += dt * 28; if (t.tail) t.tail.rotation.x += dt * 40;
    let tx, tz, ty;
    if (h.mode === 'chase') {
      // follow the spotlight from a little behind and above
      tx = h.spot.x - 14; tz = h.spot.z - 14; ty = Math.max(terrainH(h.pos.x, h.pos.z), 0, pp.y) + 38;
    } else { h.leaving += dt; tx = h.pos.x + (h.pos.x - pp.x); tz = h.pos.z + (h.pos.z - pp.z); ty = h.pos.y + 20; if (h.leaving > 12) removeHeli(); }
    if (G.policeHeli) {
      const dx = tx - h.pos.x, dz = tz - h.pos.z, dd = Math.hypot(dx, dz), sp = Math.min(38, dd * 1.2);
      h.vel.x = lerp(h.vel.x, dx / (dd || 1) * sp, 1 - Math.exp(-1.5 * dt)); h.vel.z = lerp(h.vel.z, dz / (dd || 1) * sp, 1 - Math.exp(-1.5 * dt));
      h.pos.x += h.vel.x * dt; h.pos.z += h.vel.z * dt; h.pos.y = lerp(h.pos.y, ty, 1 - Math.exp(-1.2 * dt));
      if (Math.hypot(h.vel.x, h.vel.z) > 2) h.yaw += angDiff(Math.atan2(h.vel.x, h.vel.z), h.yaw) * (1 - Math.exp(-2 * dt));
      h.model.position.copy(h.pos); h.model.rotation.set(clamp(Math.hypot(h.vel.x, h.vel.z) / 38, 0, 1) * 0.25, h.yaw, 0, 'YXZ');
      // spotlight sweeps toward you, but a fast car can out-run it
      const covered = playerCovered();
      if (h.mode === 'chase') {
        const gx = covered ? h.spot.x + Math.sin(G.time * 0.7) * 6 : pp.x, gz = covered ? h.spot.z + Math.cos(G.time * 0.6) * 6 : pp.z;
        const sx = gx - h.spot.x, sz = gz - h.spot.z, sd = Math.hypot(sx, sz), ms = 30 * dt;
        if (sd > ms) { h.spot.x += sx / sd * ms; h.spot.z += sz / sd * ms; } else { h.spot.x = gx; h.spot.z = gz; }
      }
      h.spot.y = ground(h.spot.x, h.spot.z, h.pos.y - 2);
      if (terrainH(h.spot.x, h.spot.z) < 0) h.spot.y = Math.max(h.spot.y, 0.3);
      const vx = h.spot.x - h.pos.x, vy = h.spot.y - (h.pos.y + 0.2), vz = h.spot.z - h.pos.z, len = Math.hypot(vx, vy, vz);
      h.cone.position.set(h.pos.x, h.pos.y + 0.2, h.pos.z);
      h.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(vx / len, vy / len, vz / len));
      h.cone.scale.set(6, len, 6); h.cone.visible = h.mode === 'chase' && !G.indoor;
      h.disc.position.set(h.spot.x, h.spot.y + 0.15, h.spot.z); h.disc.scale.setScalar(6.5); h.disc.visible = h.cone.visible;
      const ds = Math.hypot(pp.x - h.spot.x, pp.z - h.spot.z);
      h.sees = h.mode === 'chase' && !covered && ds < 8;
      if (h.sees) {
        seen = true; h.lostT = 0;
        // guide the ground cops: every chasing car heads your way
        for (const c of G.police) if (c.mode !== 'chase' && Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z) < 250) c.mode = 'chase';
        if (G.time - heliTipT > 25) { heliTipT = G.time; ui().toast('🔦 The helicopter spotlight is on you! Break line of sight: hide under the bridge, a roof or go inside.'); }
      } else h.lostT += dt;
      const bar = t.bar; if (bar) { const ph = Math.floor(G.time * 5) % 2; bar.children[1].visible = ph === 0; bar.children[2].visible = ph === 1; }
    }
  }
  if (seen && G.wanted > 0) G.seenTimer = 0;
  if (close && G.wanted > 0) G.bustMeter = clamp(G.bustMeter + dt / 0.9, 0, 1);
  G.heliSees = !!(G.policeHeli && G.policeHeli.sees);
  // v7.3: boats and the helicopter play the two-tone siren too while they chase (louder when closer)
  let sa = 0;
  for (const b of G.policeBoats) if (b.mode === 'chase') sa = Math.max(sa, clamp(1 - Math.hypot(b.pos.x - pp.x, b.pos.z - pp.z) / 160, 0, 1));
  if (G.policeHeli && G.policeHeli.mode === 'chase') sa = Math.max(sa, clamp(1 - Math.hypot(G.policeHeli.pos.x - pp.x, G.policeHeli.pos.z - pp.z) / 200, 0, 1));
  G.sirenAmt2 = G.wanted > 0 ? sa : 0;
}
export function clearChase() {
  for (const b of G.policeBoats) removeBoat(b);
  G.policeBoats.length = 0; removeHeli();
}

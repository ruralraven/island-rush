import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { makeCar, makePerson, animatePerson, makeDizzy, flashRed, flashBlue, setBrake } from './models.js';
import { Vehicle } from './vehicles.js';
import { paths, pathAt, nearestOnPath, ground, terrainH, lightState, lineOfSight, queryColliders, collide } from './world.js';
import { clamp, lerp, angDiff, rand, pick } from './util.js';
import { sfx } from './audio.js';

const tmp = {};
const CAR_COLORS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#fb8c00', '#8e24aa', '#ffffff', '#212121', '#90a4ae', '#00acc1', '#f06292', '#795548'];
let toast = () => {};
export function setToast(fn) { toast = fn; }

// ---------- Traffic ----------
export function spawnTraffic(n) {
  for (let i = 0; i < n; i++) {
    const kind = pick(['taxi', 'taxi', 'taxi', 'sedan', 'sedan', 'sedan', 'van', 'pickup', 'sunny']);
    const sleekCols = ['#263238', '#37474f', '#cfd8dc', '#eceff1', '#1e3a5f', '#455a64', '#90a4ae', '#1565c0', '#b71c1c'];
    const color = kind === 'taxi' ? '#ffd600' : (kind === 'sedan' ? pick(sleekCols) : pick(CAR_COLORS));
    const model = makeCar(kind === 'sunny' ? 'sedan' : kind, color, { merged: true, stripe: pick(CAR_COLORS) });
    model.traverse(o => { if (o.isMesh) o.castShadow = !G.lite; });
    G.scene.add(model);
    const path = paths.traffic[i % paths.traffic.length];
    const t = { model, path, s: Math.random() * path.total, speed: 0, max: path.town ? rand(10, 13) : rand(15, 20), pos: new THREE.Vector3(), yaw: 0, bumpT: 0, off: 0, offV: 0, honkT: 0, half: model.userData.half };
    placeTraffic(t);
    G.traffic.push(t);
  }
}
function placeTraffic(t) { pathAt(t.path, t.s, tmp); t.pos.set(tmp.x, ground(tmp.x, tmp.z, 50), tmp.z); t.yaw = tmp.yaw; }
function nearPathPoint(x, z, minD, maxD, townOnly = false) {
  for (let tries = 0; tries < 12; tries++) {
    const p = pick(paths.traffic); if (townOnly && !p.town) continue;
    const n = nearestOnPath(p, x, z);
    if (n.d > maxD) continue;
    const s = n.s + (Math.random() < 0.5 ? -1 : 1) * rand(minD, maxD);
    pathAt(p, s, tmp);
    const d = Math.hypot(tmp.x - x, tmp.z - z);
    if (d > minD * 0.7 && d < maxD * 1.2) return { path: p, s };
  }
  return null;
}
function updateTraffic(dt) {
  const pl = G.player, pv = pl.inVehicle ? pl.vehicle : null, ppos = pl.pos;
  for (const t of G.traffic) {
    const dP = Math.hypot(t.pos.x - ppos.x, t.pos.z - ppos.z);
    if (dP > (G.lite ? 300 : 380)) { const np = nearPathPoint(ppos.x, ppos.z, 90, 240); if (np) { t.path = np.path; t.s = np.s; t.speed = 0; t.bumpT = 0; placeTraffic(t); } }
    const visible = dP < (G.lite ? 420 : 650); t.model.visible = visible;
    let target = t.max;
    const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw);
    // red lights
    if (t.path.town && t.path.stops.length) {
      for (const st of t.path.stops) {
        let ds = st.s - t.s; if (ds < -t.path.total / 2) ds += t.path.total; if (ds > t.path.total / 2) ds -= t.path.total;
        if (ds > 0 && ds < 22) { const ls = lightState(st.ix, st.axis); if (ls !== 'g' && !(ls === 'y' && ds < 4)) target = Math.min(target, Math.max(0, (ds - 1.5) * 0.9)); break; }
      }
    }
    // cars and people ahead
    const ahead = (x, z, r) => { const dx = x - t.pos.x, dz = z - t.pos.z; const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx); return f > 0 && f < r && l < 2.6 ? f : -1; };
    for (const o of G.traffic) { if (o === t) continue; const f = ahead(o.pos.x, o.pos.z, 16); if (f > 0) target = Math.min(target, Math.max(0, (f - 6) * 1.2)); }
    for (const c of G.police) { const f = ahead(c.pos.x, c.pos.z, 16); if (f > 0) target = Math.min(target, Math.max(0, (f - 6) * 1.2)); }
    const fp = ahead(ppos.x, ppos.z, 15);
    if (fp > 0) { target = Math.min(target, Math.max(0, (fp - (pv ? 6 : 3)) * 1.2)); if (fp < 9 && t.honkT <= 0 && dP < 30) { t.honkT = 4; if (pv) sfx.horn(); } }
    t.honkT -= dt;
    if (t.bumpT > 0) { t.bumpT -= dt; target = 0; }
    t.speed = lerp(t.speed, target, 1 - Math.exp(-(target < t.speed ? 4 : 1.2) * dt));
    t.s += t.speed * dt;
    pathAt(t.path, t.s, tmp);
    t.off = lerp(t.off, 0, 1 - Math.exp(-0.5 * dt));
    const rx = -Math.cos(tmp.yaw), rz = Math.sin(tmp.yaw);
    t.pos.x = tmp.x + rx * t.off; t.pos.z = tmp.z + rz * t.off;
    if (visible) {
      t.pos.y = ground(t.pos.x, t.pos.z, t.pos.y + 1.5);
      t.yaw += angDiff(tmp.yaw, t.yaw) * (1 - Math.exp(-8 * dt));
      t.model.position.copy(t.pos); t.model.rotation.y = t.yaw;
      const ud = t.model.userData;
      if (ud.wr) for (const w of ud.wheels) w.w.rotation.x += t.speed * dt / ud.wr;
      setBrake(t.model, target < t.speed - 0.6 && t.speed > 1);
    }
    // bump with player vehicle
    if (pv && pv.type !== 'heli' && pv.type !== 'boat') {
      const dx = pv.pos.x - t.pos.x, dz = pv.pos.z - t.pos.z, d = Math.hypot(dx, dz);
      if (d < 3.4 && Math.abs(pv.pos.y - t.pos.y) < 2) {
        const nx = dx / (d || 1), nz = dz / (d || 1);
        const vn = pv.vel.x * nx + pv.vel.z * nz;
        pv.pos.x = t.pos.x + nx * 3.4; pv.pos.z = t.pos.z + nz * 3.4;
        if (vn < 0) { pv.vel.x -= nx * vn * 1.4; pv.vel.z -= nz * vn * 1.4; }
        const imp = -vn;
        if (imp > 3) {
          t.bumpT = 3; t.off += clamp(-(nx * rx + nz * rz) * imp * 0.12, -2.5, 2.5);
          sfx.crash(Math.min(1, imp / 20)); G.shake = Math.min(1, imp / 25);
          if (imp > 8) commitOffense('ram', pv.pos.x, pv.pos.z, 'smashed into a car');
        }
      }
    }
  }
}

// ---------- People ----------
export function spawnPeds(n) {
  for (let i = 0; i < n; i++) {
    const model = makePerson();
    G.scene.add(model);
    const path = paths.peds[i % paths.peds.length];
    const idle = Math.random() < 0.15;
    const p = { model, path, s: Math.random() * path.total, dir: Math.random() < 0.5 ? 1 : -1, speed: idle ? 0 : rand(1.1, 1.8), off: 0, offT: 0, state: 'walk', t: 0, phase: Math.random() * 10, pos: new THREE.Vector3(), yaw: 0, idle, idleKind: model.userData.phone ? 'phone' : ['wave', 'look', 'look', 'cheer'][Math.random() * 4 | 0], kv: { x: 0, z: 0 }, dodgeCd: 0 };
    G.peds.push(p);
    placePed(p);
  }
}
function placePed(p) { pathAt(p.path, p.s, tmp); p.pos.set(tmp.x, ground(tmp.x, tmp.z, 50), tmp.z); p.yaw = tmp.yaw; }
function updatePeds(dt) {
  const pl = G.player, ppos = pl.pos;
  const dangers = [];
  if (pl.inVehicle && pl.vehicle.type !== 'heli' && pl.vehicle.type !== 'boat') dangers.push({ v: pl.vehicle, player: true });
  for (const c of G.police) if (c.mode === 'chase' || c.mode === 'return') dangers.push({ v: c, player: false });
  for (const p of G.peds) {
    const dP = Math.hypot(p.pos.x - ppos.x, p.pos.z - ppos.z);
    if (dP > 230 && p.state === 'walk') {
      // move to a path near the player
      for (let k = 0; k < 6; k++) {
        const path = pick(paths.peds); const n = nearestOnPath(path, ppos.x, ppos.z);
        if (n.d < 170) { p.path = path; p.s = n.s + rand(-60, 60); placePed(p); break; }
      }
    }
    const vis = dP < (G.lite ? 110 : 170);
    p.model.visible = vis;
    if (!vis && p.state === 'walk') { p.s += p.speed * p.dir * dt; continue; }
    p.t += dt; p.dodgeCd -= dt;
    if (p.state === 'walk' || p.state === 'dodge') {
      let spd = p.speed;
      // look out for cars
      for (const d of dangers) {
        const v = d.v, sp = v.speed; if (sp < 4) continue;
        const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z, dist = Math.hypot(dx, dz);
        if (Math.abs(p.pos.y - v.pos.y) > 2.5) continue;
        if (dist < v.half.w + 0.7) { knockPed(p, v, d.player); break; }
        if (dist < 14 + sp * 0.4 && p.dodgeCd <= 0) {
          const vx = v.vel.x / sp, vz = v.vel.z / sp;
          const along = dx * vx + dz * vz, side = dx * vz - dz * vx;
          if (along > 0 && Math.abs(side) < 3.5) {
            // dive sideways, away from the car
            const ryaw = Math.atan2(-vz, vx) ; // unused helper angle
            p.state = 'dodge'; p.t = 0; p.dodgeCd = 1.2;
            const s = side >= 0 ? 1 : -1;
            p.kv.x = vz * s * 7; p.kv.z = -vx * s * 7;
            if (Math.random() < 0.3) sfx.click();
          }
        }
      }
      if (p.state === 'dodge') {
        p.pos.x += p.kv.x * dt; p.pos.z += p.kv.z * dt;
        p.kv.x *= Math.exp(-3 * dt); p.kv.z *= Math.exp(-3 * dt);
        const q = { x: p.pos.x, z: p.pos.z }; collide(q, 0.4, p.pos.y + 0.2); p.pos.x = q.x; p.pos.z = q.z;
        p.pos.y = ground(p.pos.x, p.pos.z, p.pos.y + 1);
        p.model.position.copy(p.pos); p.model.rotation.set(0, Math.atan2(p.kv.x, p.kv.z), 0);
        animatePerson(p.model, p.t * 14, 1);
        if (p.t > 1.1) { p.state = 'walk'; const n = nearestOnPath(p.path, p.pos.x, p.pos.z); p.s = n.s; p.back = 1; }
        continue;
      }
      // walk the path, and walk back to it after a dodge
      p.s += spd * p.dir * dt;
      pathAt(p.path, p.s, tmp);
      const ty = p.dir > 0 ? tmp.yaw : tmp.yaw + Math.PI;
      if (p.back > 0) { p.back -= dt * 0.8; p.pos.x = lerp(tmp.x, p.pos.x, clamp(p.back, 0, 1)); p.pos.z = lerp(tmp.z, p.pos.z, clamp(p.back, 0, 1)); }
      else { p.pos.x = tmp.x; p.pos.z = tmp.z; }
      // gentle push from the player on foot
      if (!pl.inVehicle && dP < 0.9) { p.back = 1; p.pos.x += (p.pos.x - ppos.x) * 0.5; p.pos.z += (p.pos.z - ppos.z) * 0.5; }
      p.pos.y = ground(p.pos.x, p.pos.z, p.pos.y + 1);
      p.yaw += angDiff(p.idle ? ty + 1.2 : ty, p.yaw) * (1 - Math.exp(-6 * dt));
      p.model.position.copy(p.pos); p.model.rotation.set(0, p.yaw, 0);
      p.phase += dt * spd * 4.5;
      // v8: if player honks car horn nearby, peds turn and do a friendly cartoon hop & wave!
      if (G.honking && dP < 18 && !p.waveT) { p.waveT = 1.6; }
      if (p.waveT > 0) {
        p.waveT -= dt;
        const hop = Math.abs(Math.sin(p.waveT * 8)) * 0.45;
        p.model.position.y += hop;
        const faceP = Math.atan2(ppos.x - p.pos.x, ppos.z - p.pos.z);
        p.yaw += angDiff(faceP, p.yaw) * (1 - Math.exp(-10 * dt));
        p.model.rotation.set(0, p.yaw, 0);
        animatePerson(p.model, G.time * 6 + p.phase, 0.1, 'wave');
      } else if (p.idle) {
        const k = p.idleKind, on = Math.sin(G.time * 0.5 + p.phase) > (k === 'phone' ? -0.6 : 0.55);
        animatePerson(p.model, G.time * 3 + p.phase, 0.05, on && k !== 'look' ? k : 'walk');
      }
      else animatePerson(p.model, p.phase, 0.7);
    } else if (p.state === 'down') {
      // cartoon tumble, then lie there seeing stars
      if (p.t < 0.6) { p.pos.x += p.kv.x * dt; p.pos.z += p.kv.z * dt; p.kv.x *= 0.92; p.kv.z *= 0.92; const q = { x: p.pos.x, z: p.pos.z }; collide(q, 0.4, p.pos.y + 0.2); p.pos.x = q.x; p.pos.z = q.z; }
      p.pos.y = ground(p.pos.x, p.pos.z, p.pos.y + 1);
      p.model.position.copy(p.pos);
      p.model.position.y += p.t < 0.5 ? Math.sin(p.t / 0.5 * Math.PI) * 1.2 : 0.15;
      p.model.rotation.set(-Math.min(1, p.t / 0.4) * Math.PI / 2, p.yaw, 0, 'YXZ');
      animatePerson(p.model, 0, 0, 'air');
      if (p.dizzy) { p.dizzy.position.set(p.pos.x, p.pos.y + 0.6, p.pos.z) ; p.dizzy.position.x += Math.sin(p.yaw) * -1.9 * 0 ; const hx = p.pos.x - Math.sin(p.yaw) * 1.9, hz = p.pos.z - Math.cos(p.yaw) * 1.9; p.dizzy.position.set(hx, p.pos.y + 0.8, hz); p.dizzy.rotation.y = G.time * 5; }
      if (p.t > 3.2) { p.state = 'up'; p.t = 0; }
    } else if (p.state === 'up') {
      p.model.rotation.set(-(1 - Math.min(1, p.t / 0.5)) * Math.PI / 2, p.yaw, 0, 'YXZ');
      p.model.position.set(p.pos.x, p.pos.y + (p.t < 0.5 ? 0 : Math.sin((p.t - 0.5) / 0.3 * Math.PI) * 0.3), p.pos.z);
      if (p.dizzy && p.t > 0.4) { G.scene.remove(p.dizzy); p.dizzy = null; }
      if (p.t > 0.8) { p.state = 'walk'; const n = nearestOnPath(p.path, p.pos.x, p.pos.z); p.s = n.s; p.back = 1; }
    }
  }
}
function knockPed(p, v, byPlayer) {
  p.state = 'down'; p.t = 0;
  const sp = Math.max(3, v.speed);
  const l = sp || 1;
  p.kv.x = v.vel.x / l * Math.min(10, sp * 0.4); p.kv.z = v.vel.z / l * Math.min(10, sp * 0.4);
  p.yaw = Math.atan2(-v.vel.x, -v.vel.z);
  if (!p.dizzy) { p.dizzy = makeDizzy(); G.scene.add(p.dizzy); }
  sfx.boing();
  v.vel.multiplyScalar(0.9);
  if (byPlayer) {
    G.save.bumps = (G.save.bumps || 0) + 1;
    commitOffense('bump', p.pos.x, p.pos.z, 'bumped a person');
  }
}

// ---------- Police ----------
export function spawnPolice(n, events) {
  for (let i = 0; i < n; i++) {
    const path = paths.patrol[(i * 3 + 1) % paths.patrol.length];
    const s = Math.random() * path.total;
    pathAt(path, s, tmp);
    const v = new Vehicle('police', tmp.x, tmp.z, tmp.yaw, { events });
    v.driver = 'police'; v.mode = 'patrol'; v.path = path; v.s = s; v.pspeed = 0; v.stuckT = 0; v.revT = 0; v.extra = false;
    v.model.traverse(o => { if (o.isMesh) o.castShadow = !G.lite; });
    G.police.push(v);
  }
}
function addExtraCop(events) {
  const np = nearPathPoint(G.player.pos.x, G.player.pos.z, 110, 200);
  if (!np) return;
  pathAt(np.path, np.s, tmp);
  const v = new Vehicle('police', tmp.x, tmp.z, tmp.yaw, { events });
  v.driver = 'police'; v.mode = 'chase'; v.path = np.path; v.s = np.s; v.pspeed = 0; v.stuckT = 0; v.revT = 0; v.extra = true;
  G.police.push(v);
}
function patrolCop(c, dt) {
  const ppos = G.player.pos;
  const dP = Math.hypot(c.pos.x - ppos.x, c.pos.z - ppos.z);
  if (dP > 420) { const np = nearPathPoint(ppos.x, ppos.z, 120, 260); if (np) { c.path = np.path; c.s = np.s; } }
  let target = c.path.town ? 12 : 18;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  if (c.path.town) for (const st of c.path.stops) {
    let ds = st.s - c.s; if (ds < -c.path.total / 2) ds += c.path.total; if (ds > c.path.total / 2) ds -= c.path.total;
    if (ds > 0 && ds < 22) { if (lightState(st.ix, st.axis) !== 'g') target = Math.min(target, Math.max(0, (ds - 1.5) * 0.9)); break; }
  }
  const ahead = (x, z) => { const dx = x - c.pos.x, dz = z - c.pos.z; const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx); return f > 0 && f < 16 && l < 2.6 ? f : -1; };
  for (const o of G.traffic) { const f = ahead(o.pos.x, o.pos.z); if (f > 0) target = Math.min(target, Math.max(0, (f - 6) * 1.2)); }
  for (const o of G.police) { if (o === c) continue; const f = ahead(o.pos.x, o.pos.z); if (f > 0) target = Math.min(target, Math.max(0, (f - 6) * 1.2)); }
  const fp = ahead(ppos.x, ppos.z); if (fp > 0) target = Math.min(target, Math.max(0, (fp - 5) * 1.2));
  c.pspeed = lerp(c.pspeed, target, 1 - Math.exp(-(target < c.pspeed ? 4 : 1.2) * dt));
  c.s += c.pspeed * dt;
  pathAt(c.path, c.s, tmp);
  const ox = c.pos.x, oz = c.pos.z;
  c.pos.x = tmp.x; c.pos.z = tmp.z; c.pos.y = ground(tmp.x, tmp.z, c.pos.y + 1.5);
  c.yaw += angDiff(tmp.yaw, c.yaw) * (1 - Math.exp(-8 * dt));
  c.vel.set((c.pos.x - ox) / Math.max(dt, 1e-3), 0, (c.pos.z - oz) / Math.max(dt, 1e-3));
  c.onGround = true; c.pitch = 0; c.roll = 0;
  c.sync(dt);
}
function probeBlocked(x, z, y) {
  if (terrainH(x, z) < -0.6) return true;
  for (const k of queryColliders(x, z, 2)) {
    if (k.top < y + 1) continue;
    if (k.type === 'box' ? (x > k.x0 - 1.5 && x < k.x1 + 1.5 && z > k.z0 - 1.5 && z < k.z1 + 1.5) : Math.hypot(x - k.x, z - k.z) < k.r + 1.5) return true;
  }
  return false;
}
function driveTo(c, tx, tz, dt, opts = {}) {
  const dx = tx - c.pos.x, dz = tz - c.pos.z, dist = Math.hypot(dx, dz);
  let desired = Math.atan2(dx, dz);
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  // look ahead for walls and water
  const look = clamp(c.speed * 0.6, 6, 16);
  if (probeBlocked(c.pos.x + fx * look, c.pos.z + fz * look, c.pos.y)) {
    let best = null;
    for (const a of [0.6, -0.6, 1.1, -1.1, 1.6, -1.6]) {
      const yy = c.yaw + a;
      if (!probeBlocked(c.pos.x + Math.sin(yy) * look, c.pos.z + Math.cos(yy) * look, c.pos.y)) { best = yy; break; }
    }
    if (best !== null) desired = best;
  }
  const ad = angDiff(desired, c.yaw);
  let steer = clamp(-ad * 2.2, -1, 1);
  let throttle = opts.throttle !== undefined ? opts.throttle : 1;
  let handbrake = Math.abs(ad) > 1.0 && c.speed > 12;
  if (Math.abs(ad) > 1.4 && c.speed < 6) throttle = 0.6;
  // stuck? back up
  if (c.revT > 0) { c.revT -= dt; throttle = -1; steer = -c.revSteer; handbrake = false; }
  else if (c.speed < 1.2 && throttle > 0.3) { c.stuckT += dt; if (c.stuckT > 1.4) { c.revT = 1.2; c.revSteer = steer || 1; c.stuckT = 0; } }
  else c.stuckT = 0;
  c.update(dt, { throttle, steer, handbrake, boost: false, maxScale: opts.maxScale || 1 });
  return dist;
}

export function updateNPCs(dt, events) {
  updateTraffic(dt);
  updatePeds(dt);
  const pl = G.player, ppos = pl.pos;
  // how many cops chase you
  const want = [0, 2, 3, 4, 5, 7][G.wanted];
  if (G.wanted >= 4 && G.police.length < want && Math.random() < dt * 0.5) addExtraCop(events);
  const chasing = G.police.filter(c => c.mode === 'chase');
  if (G.wanted > 0 && chasing.length < want) {
    const free = G.police.filter(c => c.mode !== 'chase').sort((a, b) => a.pos.distanceTo(ppos) - b.pos.distanceTo(ppos));
    for (let i = 0; i < want - chasing.length && i < free.length; i++) { free[i].mode = 'chase'; free[i].vel.set(Math.sin(free[i].yaw) * free[i].pspeed, 0, Math.cos(free[i].yaw) * free[i].pspeed); }
  }
  let seen = false, close = false, sirenAmt = 0;
  const pv = pl.inVehicle ? pl.vehicle : null;
  for (const c of G.police) {
    const d = Math.hypot(c.pos.x - ppos.x, c.pos.z - ppos.z);
    if (c.mode === 'patrol') patrolCop(c, dt);
    else if (c.mode === 'chase') {
      if (G.wanted === 0) { c.mode = 'return'; c.retT = 0; }
      const lead = pv ? 0.5 : 0.2;
      const tx = ppos.x + (pv ? pv.vel.x : pl.vel.x) * lead, tz = ppos.z + (pv ? pv.vel.z : pl.vel.z) * lead;
      const slow = pl.speed < 3;
      const throttle = d > 14 ? 1 : slow ? (d > 4.5 ? 0.45 : -0.5) : 0.9;
      driveTo(c, tx, tz, dt, { throttle, maxScale: d > 150 ? 1.25 : 1 });
      const vis = d < 30 || (d < 75 && lineOfSight(c.pos.x, c.pos.z, ppos.x, ppos.z, Math.min(c.pos.y, ppos.y)));
      if (vis) seen = true;
      if (d < 8 && pl.speed < (pv ? 4 : 7) && Math.abs(c.pos.y - ppos.y) < 4) close = true;
      sirenAmt = Math.max(sirenAmt, clamp(1 - d / 160, 0, 1));
      // bump the player car
      if (pv && pv.type !== 'heli' && pv.type !== 'boat') {
        const dx = pv.pos.x - c.pos.x, dz = pv.pos.z - c.pos.z, dd = Math.hypot(dx, dz);
        if (dd < 3.4 && Math.abs(pv.pos.y - c.pos.y) < 2) { const nx = dx / (dd || 1), nz = dz / (dd || 1); pv.pos.x = c.pos.x + nx * 3.4; pv.pos.z = c.pos.z + nz * 3.4; const vn = (pv.vel.x - c.vel.x) * nx + (pv.vel.z - c.vel.z) * nz; if (vn < 0) { pv.vel.x -= nx * vn * 0.6; pv.vel.z -= nz * vn * 0.6; c.vel.x += nx * vn * 0.6; c.vel.z += nz * vn * 0.6; } }
      }
    } else if (c.mode === 'return') {
      c.retT += dt;
      const n = nearestOnPath(c.path, c.pos.x, c.pos.z);
      pathAt(c.path, n.s + 10, tmp);
      driveTo(c, tmp.x, tmp.z, dt, { throttle: 0.6 });
      if (n.d < 6 || c.retT > 25) {
        if (c.extra) { c.dispose(); c.dead = true; continue; }
        if (n.d >= 6) { const np = nearPathPoint(ppos.x, ppos.z, 150, 260); if (np) { c.path = np.path; c.s = np.s; } }
        else c.s = n.s;
        c.mode = 'patrol'; c.pspeed = c.speed;
      }
    }
    // patrol cops also bump you a little
    if (c.mode === 'patrol' && pv && pv.type !== 'heli' && pv.type !== 'boat') {
      const dx = pv.pos.x - c.pos.x, dz = pv.pos.z - c.pos.z, dd = Math.hypot(dx, dz);
      if (dd < 3.4 && Math.abs(pv.pos.y - c.pos.y) < 2) {
        const nx = dx / (dd || 1), nz = dz / (dd || 1); pv.pos.x = c.pos.x + nx * 3.4; pv.pos.z = c.pos.z + nz * 3.4;
        const vn = pv.vel.x * nx + pv.vel.z * nz; if (vn < 0) { pv.vel.x -= nx * vn * 1.4; pv.vel.z -= nz * vn * 1.4; }
        if (-vn > 8) { sfx.crash(0.8); commitOffense('ramcop', pv.pos.x, pv.pos.z, 'bumped a police car'); }
        c.pspeed = 0;
      }
    }
    // flashing lights
    const bar = c.model.userData.bar;
    if (bar) { const on = c.mode === 'chase'; const ph = Math.floor(G.time * 6) % 2; bar.children[1].visible = !on || ph === 0; bar.children[2].visible = !on || ph === 1; bar.children[1].material = flashRed; }
  }
  for (let i = G.police.length - 1; i >= 0; i--) if (G.police[i].dead) G.police.splice(i, 1);
  // losing the cops
  if (G.wanted > 0) {
    if (seen) G.seenTimer = 0; else G.seenTimer += dt;
    if (G.seenTimer > 10) { G.wanted--; G.seenTimer = 0; toast(G.wanted ? `You lost a star! ${'★'.repeat(G.wanted)} left` : '😎 You got away! No more stars.'); sfx.check(); }
    G.bustMeter = clamp(G.bustMeter + (close ? dt / 2.2 : -dt / 1.5), 0, 1);
  } else { G.seenTimer = 0; G.bustMeter = Math.max(0, G.bustMeter - dt); }
  G.sirenAmt = sirenAmt;
}

// ---------- Crimes and wanted stars ----------
const cool = {};
let lastNoCop = 0;
export function whoSaw(x, z, y = 3) {
  for (const c of G.police) {
    const d = Math.hypot(c.pos.x - x, c.pos.z - z);
    if (d > 90) continue;
    const facing = Math.abs(angDiff(Math.atan2(x - c.pos.x, z - c.pos.z), c.yaw)) < 1.3;
    if ((d < 45 || facing) && lineOfSight(c.pos.x, c.pos.z, x, z, Math.min(y, c.pos.y))) return c;
  }
  return null;
}
export function commitOffense(type, x, z, what, opts = {}) {
  const now = G.time;
  if (cool[type] && now - cool[type] < (opts.cooldown || 2.5)) return false;
  cool[type] = now;
  const cop = opts.alarm ? null : whoSaw(x, z, G.player.pos.y);
  if (opts.alarm || cop) {
    const before = G.wanted;
    G.wanted = Math.min(5, Math.max(G.wanted + (opts.stars || 1), opts.minStars || 0));
    G.seenTimer = 0;
    if (cop) { cop.mode = 'chase'; }
    if (G.wanted > before) { sfx.wanted(); G.wantedFlash = 1.5; }
    toast(opts.alarm ? `🚨 The alarm called the police! ${'★'.repeat(G.wanted)}` : `🚨 A police car saw you ${what}! ${'★'.repeat(G.wanted)}`);
    return true;
  }
  if (now - lastNoCop > 3) { lastNoCop = now; toast(`😅 You ${what}, but no cops saw it.`); }
  return false;
}
export function clearWanted() {
  G.wanted = 0; G.seenTimer = 0; G.bustMeter = 0;
  for (const c of G.police) if (c.mode === 'chase') { c.mode = 'return'; c.retT = 0; }
}
export function resetCopsAway() {
  // after being busted, every cop goes back on patrol somewhere away from you
  for (const c of G.police) {
    if (c.extra) { c.dispose(); c.dead = true; continue; }
    c.mode = 'patrol'; c.pspeed = 0;
    const np = nearPathPoint(G.player.pos.x, G.player.pos.z, 120, 260); if (np) { c.path = np.path; c.s = np.s; }
    pathAt(c.path, c.s, tmp); c.pos.set(tmp.x, ground(tmp.x, tmp.z, 50), tmp.z); c.yaw = tmp.yaw; c.vel.set(0, 0, 0); c.sync();
  }
  for (let i = G.police.length - 1; i >= 0; i--) if (G.police[i].dead) G.police.splice(i, 1);
}

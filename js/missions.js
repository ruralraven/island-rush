import * as THREE from '../vendor/three.module.min.js';
import { G, saveGame } from './state.js';
import { POI, starSpots, coinSpots, roads, ramps, TX, TZ, TOWN_Y, ground, terrainH, queryColliders, coastR, paths, pathAt, icons, SMALL, AIRPORT, PEAK, BRIDGE } from './world.js';
import { emojiSprite, clamp, rand, pick } from './util.js';
import { bigStarGeo, makePerson } from './models.js';
import { sfx } from './audio.js';
import { commitOffense } from './npcs.js';

export const markers = []; // mission start points
export const movedSpots = [];
// v6: every crime/job spot sits on the walkable ground (never a roof, canopy or upper floor)
export function groundLevel(x, z) { return ground(x, z, Math.max(terrainH(x, z), 0) + 2.2); }
function blockedAt(x, z) {
  if (ground(x, z, 1e9) > groundLevel(x, z) + 1.2) return true; // something overhead or we are inside a building
  for (const c of queryColliders(x, z, 1.5)) if (c.type === 'box' && c.top > groundLevel(x, z) + 1 && x > c.x0 - 1.5 && x < c.x1 + 1.5 && z > c.z0 - 1.5 && z < c.z1 + 1.5) return true;
  return false;
}
export function groundSpot(x, z) {
  if (!blockedAt(x, z)) return { x, z, moved: false };
  for (let r = 3; r < 40; r += 1.5) for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
    if (terrainH(nx, nz) > 0.3 && !blockedAt(nx, nz)) return { x: nx, z: nz, moved: true };
  }
  return { x, z, moved: false };
}
let starObjs = [], coinMesh = null, coinData = [], cpGroup = null, beamMat, ringMat, ringMatNext;
const ui = () => G.ui;

function addMoney(n) { G.money += n; ui().moneyPop(n); saveGame(); }

export function initMissions(scene) {
  // hidden stars
  const mat = new THREE.MeshLambertMaterial({ color: 0xffd54f, emissive: 0xffb300, emissiveIntensity: 0.6 });
  for (const s of starSpots) {
    const m = new THREE.Mesh(bigStarGeo, mat); m.position.set(s.x, s.y, s.z); m.scale.setScalar(1.1);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff59d, transparent: true, opacity: 0.25, depthWrite: false }));
    m.add(glow);
    scene.add(m);
    const got = G.save.stars.includes(s.id);
    m.visible = !got;
    starObjs.push({ s, m, got });
  }
  // coins
  const cg = new THREE.CylinderGeometry(0.6, 0.6, 0.14, 14).rotateX(Math.PI / 2);
  coinMesh = new THREE.InstancedMesh(cg, new THREE.MeshLambertMaterial({ color: 0xffca28, emissive: 0xff8f00, emissiveIntensity: 0.4 }), coinSpots.length);
  coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coinSpots.forEach((c, i) => { coinData.push({ ...c, on: true, t: 0 }); });
  coinMesh.frustumCulled = false;
  scene.add(coinMesh);
  // mission markers
  const mtn = roads.find(r => r.name === 'Mountain Road').pts;
  POI.mtnStart = { x: mtn[3].x, z: mtn[3].z };
  POI.raceStart = { x: TX[0], z: TZ[1] + 20 };
  const defs = [
    { id: 'pizza', title: 'Pizza Delivery', icon: '🍕', at: POI.pizza, need: 'road', color: 0xff7043 },
    { id: 'taxi', title: 'Taxi Driver', job: true, icon: '🚕', at: POI.taxi, need: 'car', color: 0xffd600 },
    { id: 'race', title: 'Town Race', icon: '🏁', at: POI.raceStart, need: 'road', color: 0x66bb6a },
    { id: 'mountain', title: 'Mountain Climb', icon: '🏔️', at: POI.mtnStart, need: 'road', color: 0x8d6e63 },
    { id: 'rings', title: 'Sky Rings', icon: '🚁', at: POI.helipad2, need: 'heli', color: 0x29b6f6 },
    { id: 'boat', title: 'Harbor Boat Race', icon: '🚤', at: POI.boatRace, need: 'boat', color: 0x26c6da, water: true },
    { id: 'rob-bank', title: 'Island Bank', icon: '💰', at: POI.bank, need: 'any', color: 0x2e7d32, rob: 600, stars: 2 },
    { id: 'rob-shack', title: 'Beach Shack', icon: '💰', at: POI.shack, need: 'any', color: 0x2e7d32, rob: 200, stars: 1 },
    { id: 'rob-gas', title: 'Gas & Go', icon: '💰', at: POI.gas, need: 'any', color: 0x2e7d32, rob: 250, stars: 1 },
  ];
  for (const d of defs) {
    const air = d.need === 'heli';
    if (!d.water && !air) { const fixed = groundSpot(d.at.x, d.at.z); if (fixed.moved) { movedSpots.push({ id: d.id, from: { x: d.at.x, z: d.at.z }, to: fixed }); d.at = { ...d.at, x: fixed.x, z: fixed.z }; } }
    const y = d.water ? 0 : air ? ground(d.at.x, d.at.z, 60) : groundLevel(d.at.x, d.at.z);
    const g = new THREE.Group(); g.position.set(d.at.x, y, d.at.z);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 2.2, 28, 1, true), new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    ring.position.y = 1.1;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(4, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.3, depthWrite: false }));
    disc.position.y = 0.12;
    const sp = emojiSprite(d.icon, 3.2, '#00000088'); sp.position.y = 4.5;
    g.add(ring, disc, sp); scene.add(g);
    const mk = { ...d, g, sp, y, r: 4.5, cool: 0, inside: false, hold: 0 };
    markers.push(mk);
    icons.push({ x: d.at.x, z: d.at.z, icon: d.icon, label: d.title, marker: mk });
  }
  // checkpoint visuals
  cpGroup = new THREE.Group(); scene.add(cpGroup);
  beamMat = new THREE.MeshBasicMaterial({ color: 0xffeb3b, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, fog: false });
  ringMat = new THREE.MeshBasicMaterial({ color: 0xffeb3b, transparent: true, opacity: 0.85, fog: false });
  ringMatNext = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, fog: false });
}

function vehicleOk(need) {
  const p = G.player, v = p.inVehicle ? p.vehicle : null;
  if (need === 'any') return true;
  if (need === 'road') return v && (v.type === 'car' || v.type === 'bike');
  if (need === 'car') return v && v.type === 'car';
  return v && v.type === need;
}
const needText = { road: 'Hop in a car or the dirt bike to start this job.', car: 'Hop in a car to start taxi fares.', heli: 'Hop in the helicopter to start Sky Rings.', boat: 'Hop in a boat to start the boat race.' };

// ---------- checkpoints ----------
function showCheckpoints() {
  while (cpGroup.children.length) cpGroup.remove(cpGroup.children[0]);
  const m = G.mission; if (!m) return;
  const show = m.air ? m.cps.slice(m.i, m.i + 3) : m.cps.slice(m.i, m.i + 2);
  show.forEach((c, k) => {
    if (m.air) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(c.r, 0.5, 8, 32), k === 0 ? ringMat : ringMatNext);
      t.position.set(c.x, c.y, c.z); t.rotation.y = c.yaw || 0; cpGroup.add(t);
    } else {
      const y = c.water ? 0 : ground(c.x, c.z, 200);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, k === 0 ? 40 : 12, 24, 1, true), k === 0 ? beamMat : ringMatNext);
      b.position.set(c.x, y + (k === 0 ? 20 : 6), c.z); cpGroup.add(b);
      if (k === 0) { const sp = emojiSprite(c.icon || '⬇️', 3); sp.position.set(c.x, y + 7, c.z); cpGroup.add(sp); }
    }
  });
}
function startMission(mk) {
  const p = G.player.pos;
  let m = null;
  if (mk.id === 'pizza') {
    const spots = deliverySpots();
    m = { id: 'pizza', title: '🍕 Pizza Delivery', drops: 3, done: 0, cps: [], i: 0, pay: 120 };
    const a = pick(spots); m.cps = [{ ...a, r: 5, icon: '🏠' }];
    m.time = 28 + Math.hypot(a.x - p.x, a.z - p.z) / 10;
    m.goal = 'Bring the pizza to the 🏠 marker!';
  } else if (mk.id === 'taxi') {
    m = { id: 'taxi', title: '🚕 Taxi Fares', fares: 0, cps: [], i: 0, stage: 'pickup' };
    const a = pickupSpot(p.x, p.z);
    m.cps = [{ ...a, r: 5, icon: '🙋' }]; m.time = 40; m.goal = 'Pick up the person waving at the marker.';
    m.passenger = makePerson(); m.passenger.position.set(a.x + 3, ground(a.x + 3, a.z, 60), a.z); G.scene.add(m.passenger);
  } else if (mk.id === 'race') {
    const route = [[TX[0], TZ[3]], [TX[2], TZ[4]], [TX[4], TZ[4]], [TX[5], TZ[3]], [TX[5], TZ[1]], [TX[4], TZ[0]], [TX[2], TZ[0]], [TX[1], TZ[1]], [TX[3], TZ[2]], [TX[0], TZ[1] + 25]];
    m = { id: 'race', title: '🏁 Town Race', cps: route.map(([x, z]) => ({ x, z, r: 7 })), i: 0, time: 75, goal: 'Drive through every yellow beam!', reward: 300, timed: true };
  } else if (mk.id === 'mountain') {
    const pts = roads.find(r => r.name === 'Mountain Road').pts;
    const cps = []; for (let i = 40; i < pts.length; i += 40) cps.push({ x: pts[i].x, z: pts[i].z, r: 8 });
    cps.push({ x: POI.summit.x, z: POI.summit.z, r: 10, icon: '🏁' });
    m = { id: 'mountain', title: '🏔️ Mountain Climb', cps, i: 0, time: 100, goal: 'Race to the top of the mountain!', reward: 400, timed: true };
  } else if (mk.id === 'rings') {
    const pts = [[AIRPORT.x1 + 20, 30, -60], [-250, 45, -20], [-120, 60, 40], [-50, 85, 120], [60, 70, 230], [150, 50, 330], [260, 60, 200], [300, 90, 0], [PEAK.x + 40, 150, PEAK.z + 30], [PEAK.x - 60, 120, PEAK.z - 40], [-60, 60, -420], [-250, 45, -300], [-380, 30, -130]];
    const cps = pts.map(([x, y, z], i) => { const n = pts[Math.min(i + 1, pts.length - 1)], pr = pts[Math.max(0, i - 1)]; return { x, y: Math.max(y, ground(x, z) + 25), z, r: 9, yaw: Math.atan2(n[0] - pr[0], n[2] - pr[2]) }; });
    m = { id: 'rings', title: '🚁 Sky Rings', cps, i: 0, time: 170, goal: 'Fly through every ring!', reward: 450, air: true, timed: true };
  } else if (mk.id === 'boat') {
    const cps = []; const a0 = POI.dockA;
    for (let k = 1; k <= 10; k++) { const a = a0 + Math.sin(k * 0.6) * 0.06 + k * 0.07; const r = coastR(a) + 45 + Math.sin(k) * 10; const x = Math.cos(a) * r, z = Math.sin(a) * r; cps.push({ x, z, r: 9, water: true }); }
    for (const c of cps) { let tries = 0; while (terrainH(c.x, c.z) > -2.5 && tries++ < 20) { const l = Math.hypot(c.x, c.z); c.x += c.x / l * 8; c.z += c.z / l * 8; } }
    cps.push({ ...cps[cps.length - 1] });
    cps.pop();
    m = { id: 'boat', title: '🚤 Harbor Boat Race', cps, i: 0, time: 110, goal: 'Zoom through every beam on the water!', reward: 350, timed: true };
  }
  if (!m) return;
  m.started = G.time; m.total = m.time;
  G.mission = m;
  sfx.check();
  ui().big(m.title, 'GO!');
  showCheckpoints();
}
function deliverySpots() {
  const out = [];
  for (let i = 0; i < TX.length - 1; i++) for (let j = 0; j < TZ.length - 1; j++) {
    const cx = (TX[i] + TX[i + 1]) / 2, cz = (TZ[j] + TZ[j + 1]) / 2;
    out.push({ x: cx, z: TZ[j] + 8.5 }, { x: TX[i] + 8.5, z: cz });
  }
  out.push({ x: 0, z: 440 }, { x: -120, z: 440 }, { x: POI.lighthouse.x + 10, z: POI.lighthouse.z + 14 }, { x: POI.docks.x, z: POI.docks.z }, { x: SMALL.x - 60, z: SMALL.z - 30 });
  return out;
}
function pickupSpot(x, z) {
  const s = deliverySpots().filter(p => Math.hypot(p.x - x, p.z - z) > 60 && Math.hypot(p.x - x, p.z - z) < 300);
  return pick(s.length ? s : deliverySpots());
}
export function endMission(win, msg) {
  const m = G.mission; if (!m) return;
  if (m.passenger) G.scene.remove(m.passenger);
  G.mission = null; showCheckpoints();
  for (const mk of markers) mk.inside = true; // must drive out of a marker before it starts again
  if (win) { sfx.win(); } else { sfx.fail(); ui().big(msg || 'Out of time!', 'Try again any time.'); }
  ui().banner(null);
}
function reachedCp(c, v) {
  const p = G.player.pos;
  if (G.mission.air) return Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) < c.r + 1.5;
  return Math.hypot(p.x - c.x, p.z - c.z) < c.r + (v ? 1 : 0);
}

// ---------- every frame ----------
let robbing = null, bags = [];
export function updateMissions(dt) {
  const pl = G.player, p = pl.pos, v = pl.inVehicle ? pl.vehicle : null;
  // stars
  for (const o of starObjs) {
    if (o.got) continue;
    o.m.rotation.y = G.time * 2; o.m.position.y = o.s.y + Math.sin(G.time * 2 + o.s.x) * 0.25;
    if (Math.abs(o.s.x - p.x) < 4 && Math.abs(o.s.z - p.z) < 4 && Math.abs(o.s.y - (p.y + 1)) < 3.5) {
      o.got = true; o.m.visible = false; G.save.stars.push(o.s.id);
      sfx.star(); addMoney(100);
      ui().big(`🌟 Hidden star ${G.save.stars.length}/${starObjs.length}`, '+$100');
      saveGame(true);
    }
  }
  // coins
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), E = new THREE.Euler();
  coinData.forEach((c, i) => {
    if (!c.on) { c.t -= dt; if (c.t <= 0) c.on = true; }
    const d = Math.abs(c.x - p.x) + Math.abs(c.z - p.z);
    const show = c.on && d < 260;
    if (show && d < 6 && Math.abs(c.y - (p.y + 1.2)) < 3 && Math.hypot(c.x - p.x, c.z - p.z) < (v ? 3.6 : 2.2)) { c.on = false; c.t = 90; sfx.coin(); G.money += 10; ui().moneyPop(10); saveGame(); }
    P.set(c.x, c.on ? c.y + Math.sin(G.time * 3 + i) * 0.2 : -200, c.z); Q.setFromEuler(E.set(0, G.time * 3 + i, 0));
    M.compose(P, Q, show ? S : new THREE.Vector3(0.001, 0.001, 0.001)); coinMesh.setMatrixAt(i, M);
  });
  coinMesh.instanceMatrix.needsUpdate = true;
  // markers
  for (const mk of markers) {
    const d = Math.hypot(mk.at.x - p.x, mk.at.z - p.z);
    mk.g.visible = d < 350 && (!G.mission) && !(mk.rob && mk.cool > 0);
    mk.sp.position.y = 4.5 + Math.sin(G.time * 2) * 0.3;
    if (mk.cool > 0) mk.cool -= dt;
    const inside = d < mk.r + (v ? 1.5 : 0) && Math.abs(p.y - mk.y) < 5;
    if (!inside) { mk.inside = false; if (robbing === mk) { robbing = null; ui().hold(null); } continue; }
    if (G.mission || mk.inside) continue;
    if (mk.rob) {
      if (mk.cool > 0) { if (!mk.warned) { ui().toast(`${mk.title} is closed. Come back later!`); mk.warned = true; } continue; }
      mk.warned = false;
      if (pl.speed > 7) continue;
      robbing = mk; mk.hold += dt;
      ui().hold(`Grabbing cartoon money bags… stay here!`, mk.hold / 3);
      if (mk.hold >= 3) {
        mk.hold = 0; mk.cool = 120; robbing = null; ui().hold(null); mk.inside = true;
        sfx.money(); addMoney(mk.rob); G.save.robbed = (G.save.robbed || 0) + 1;
        spawnBags(mk.at.x, mk.y, mk.at.z);
        ui().big(`💰 +$${mk.rob}`, 'You grabbed the money bags!');
        commitOffense('rob', p.x, p.z, mk.id === 'rob-bank' ? 'rob the bank' : 'rob a shop', { stars: mk.stars, cooldown: 0.1 });
      }
      continue;
    }
    if (!vehicleOk(mk.need)) { if (!mk.warned) { ui().toast(needText[mk.need]); mk.warned = true; } continue; }
    mk.warned = false; mk.inside = true;
    startMission(mk);
  }
  for (const mk of markers) if (mk !== robbing) mk.hold = Math.max(0, mk.hold - dt);
  updateBags(dt);
  // the active mission
  const m = G.mission;
  if (m) {
    m.time -= dt;
    const c = m.cps[m.i];
    if (m.id === 'taxi' && m.passenger) { m.passenger.rotation.y = G.time; const u = m.passenger.userData; u.armR.rotation.x = -2.8 + Math.sin(G.time * 8) * 0.3; }
    if (c && reachedCp(c, v) && (m.id !== 'taxi' || pl.speed < 6) && (m.id !== 'pizza' || true)) {
      sfx.check();
      if (m.id === 'pizza') {
        m.done++; const pay = m.pay + Math.round(Math.max(0, m.time) * 3); addMoney(pay);
        if (m.done >= m.drops) { ui().big('🍕 All pizzas delivered!', `+$${pay}`); G.save.done.pizza = (G.save.done.pizza || 0) + 1; endMission(true); return; }
        ui().big('🍕 Delivered!', `+$${pay}`);
        const a = pick(deliverySpots().filter(s => Math.hypot(s.x - p.x, s.z - p.z) > 60));
        m.cps = [{ ...a, r: 5, icon: '🏠' }]; m.i = 0; m.time = 25 + Math.hypot(a.x - p.x, a.z - p.z) / 10; m.total = m.time;
        showCheckpoints();
      } else if (m.id === 'taxi') {
        if (m.stage === 'pickup') {
          m.stage = 'drop'; if (m.passenger) { G.scene.remove(m.passenger); }
          const a = pick(deliverySpots().filter(s => Math.hypot(s.x - p.x, s.z - p.z) > 120)) || pick(deliverySpots());
          m.dist = Math.hypot(a.x - p.x, a.z - p.z);
          m.cps = [{ ...a, r: 5, icon: '📍' }]; m.i = 0; m.time = 20 + m.dist / 9; m.total = m.time; m.goal = 'Drive your passenger to the 📍 marker.';
          ui().toast('Your passenger hopped in! "Please hurry!"');
          showCheckpoints();
        } else {
          m.fares++; const pay = 80 + Math.round(m.dist * 0.6); addMoney(pay);
          if (m.fares >= 3) { addMoney(100); ui().big('🚕 Shift done! Three fares.', `+$${pay} and a $100 shift bonus`); G.save.done.taxi = (G.save.done.taxi || 0) + 1; endMission(true); return; }
          ui().big('🚕 Fare paid!', `+$${pay}`);
          const b = pickupSpot(p.x, p.z);
          m.stage = 'pickup'; m.cps = [{ ...b, r: 5, icon: '🙋' }]; m.i = 0; m.time = 40; m.total = 40; m.goal = 'Pick up the next person.';
          m.passenger = makePerson(); m.passenger.position.set(b.x + 3, ground(b.x + 3, b.z, 60), b.z); G.scene.add(m.passenger);
          showCheckpoints();
        }
      } else {
        m.i++;
        if (m.i >= m.cps.length) {
          const tt = G.time - m.started; const best = G.save.best[m.id];
          const nb = !best || tt < best; if (nb) G.save.best[m.id] = Math.round(tt * 10) / 10;
          addMoney(m.reward); G.save.done[m.id] = (G.save.done[m.id] || 0) + 1;
          ui().big(`🏆 ${m.title.replace(/^\S+\s/, '')} done!`, `${tt.toFixed(1)} seconds${nb ? ' — new best!' : ''}  +$${m.reward}`);
          endMission(true); saveGame(true); return;
        }
        showCheckpoints();
      }
    }
    if (m.air && cpGroup.children[0]) cpGroup.children[0].rotation.z = G.time;
    if (m.time <= 0) { endMission(false, 'Out of time!'); return; }
    const goal = m.timed ? `${m.goal} (${m.i}/${m.cps.length})` : m.id === 'pizza' ? `${m.goal} (${m.done + 1}/${m.drops})` : m.goal;
    ui().banner(m.title, goal, m.time);
  }
}
export function activeCheckpoint() { const m = G.mission; return m && m.cps[m.i]; }

function spawnBags(x, y, z) {
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshLambertMaterial({ color: 0x8d6e63 }));
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.3, 0.35, 8), new THREE.MeshLambertMaterial({ color: 0x6d4c41 })); t.position.y = 0.55;
    const s = emojiSprite('$', 0.8); s.position.set(0, 0, 0.55);
    g.add(b, t, s); g.position.set(x, y + 1, z); G.scene.add(g);
    bags.push({ g, vx: rand(-4, 4), vy: rand(7, 10), vz: rand(-4, 4), t: 0 });
  }
}
function updateBags(dt) {
  const p = G.player.pos;
  for (let i = bags.length - 1; i >= 0; i--) {
    const b = bags[i]; b.t += dt;
    if (b.t < 0.8) { b.vy -= 18 * dt; b.g.position.x += b.vx * dt; b.g.position.y += b.vy * dt; b.g.position.z += b.vz * dt; }
    else { b.g.position.lerp(new THREE.Vector3(p.x, p.y + 1.2, p.z), 1 - Math.exp(-8 * dt)); b.g.scale.multiplyScalar(Math.exp(-2.5 * dt)); }
    b.g.rotation.y += dt * 5;
    if (b.t > 1.8) { G.scene.remove(b.g); bags.splice(i, 1); if (i % 2 === 0) sfx.coin(); }
  }
}

// stunt jumps (called by the vehicle when it lands)
export function onLand(v, impact, airT, takeoff) {
  if (v.driver !== 'player' || !takeoff) return;
  const dist = Math.hypot(v.pos.x - takeoff.x, v.pos.z - takeoff.z);
  if (takeoff.ramp && airT > 0.6 && dist > 12) {
    const id = takeoff.ramp.id, first = !G.save.stunts.includes(id);
    if (first) G.save.stunts.push(id);
    const pay = first ? 250 : 50; addMoney(pay); sfx.win();
    ui().big(`🔥 STUNT JUMP! ${Math.round(dist)} m`, `${first ? 'New jump! ' : ''}+$${pay}  (${G.save.stunts.length}/${ramps.length} jumps found)`);
    saveGame(true);
  } else if (airT > 1.4) { addMoney(20); ui().toast(`Big air! ${airT.toFixed(1)} s  +$20`); }
  if (impact > 18) sfx.crash(0.6);
}
export function starCount() { return { got: starObjs.filter(o => o.got).length, total: starObjs.length }; }

// v6: legal jobs. Walk to a job marker, press E (or tap) to start a shift, do simple tasks, get paid.
// Delivery driver, fishing, construction worker, shop clerk (inside Corner Shop), office worker (inside a skyscraper).
// Taxi driver is the existing Taxi Driver job (missions.js), now with a shift bonus.
import * as THREE from '../vendor/three.module.min.js';
import { G, saveGame } from './state.js';
import { POI, TX, TZ, houseSpots, terrainH, ground, isRoad, queryColliders, icons } from './world.js';
import { emojiSprite, clamp, rand, pick } from './util.js';
import { makePerson, animatePerson } from './models.js';
import { sfx } from './audio.js';
import { groundLevel, groundSpot } from './missions.js';
import { rooms, doors, addToInterior } from './interiors.js';

export const jobMarkers = [];
export const SHIFT = 5;
const ui = () => G.ui;
let scene = null, beam = null, near = null, panel = null, hudEl = null, carry = null, bricks = null, bobber = null, customer = null, bubble = null;
const DEF = {
  delivery: { title: 'Delivery Driver', icon: '📦', color: 0x8d6e63, bonus: 100, task: 'deliveries' },
  fishing: { title: 'Fishing', icon: '🎣', color: 0x26c6da, bonus: 80, task: 'fish' },
  construction: { title: 'Construction Worker', icon: '🏗️', color: 0xffb300, bonus: 100, task: 'loads' },
  clerk: { title: 'Shop Clerk', icon: '🧾', color: 0xff7043, bonus: 90, task: 'customers' },
  office: { title: 'Office Worker', icon: '💼', color: 0x5c6bc0, bonus: 90, task: 'files' },
};
const ITEMS = { clerk: [['🍎', 'Apple'], ['🥤', 'Soda'], ['🍞', 'Bread'], ['🍦', 'Ice cream']], office: [['📕', 'Red file'], ['📘', 'Blue file'], ['📗', 'Green file'], ['📒', 'Yellow file']] };
const FISH = [['🐟', 'Sardine', 20], ['🐠', 'Snapper', 35], ['🐡', 'Pufferfish', 45], ['🦞', 'Lobster', 60], ['🦑', 'Squid', 40], ['👢', 'Old boot', 3]];

function addMoney(n) { G.money += n; ui().moneyPop(n); saveGame(); }
function markerMesh(color, icon, r = 3) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 2, 28, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  ring.position.y = 1;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false }));
  disc.position.y = 0.08;
  const sp = emojiSprite(icon, 2.6, '#00000088'); sp.position.y = 4;
  g.add(ring, disc, sp); g.userData.sp = sp; return g;
}
function addJob(id, x, z, opts = {}) {
  const d = DEF[id];
  let y;
  if (opts.indoor) y = opts.y;
  else { const f = groundSpot(x, z); x = f.x; z = f.z; y = groundLevel(x, z); }
  const g = markerMesh(d.color, d.icon, opts.r || 3); g.position.set(x, y, z);
  if (opts.indoor) addToInterior(g); else scene.add(g);
  const mk = { id, ...d, x, z, y, g, r: opts.r || 3, indoor: !!opts.indoor, room: opts.room };
  jobMarkers.push(mk);
  const mx = opts.mapAt ? opts.mapAt.x : x, mz = opts.mapAt ? opts.mapAt.z : z;
  icons.push({ x: mx, z: mz, icon: d.icon, label: `${d.title} job` });
  return mk;
}
function findFlat(x, z) {
  for (let r = 0; r < 160; r += 6) for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, h = terrainH(px, pz);
    if (h < 2) continue;
    let ok = true;
    for (const [ox, oz] of [[-13, -13], [13, -13], [-13, 13], [13, 13], [0, 0], [13, 0], [-13, 0], [0, 13], [0, -13]]) { const hh = terrainH(px + ox, pz + oz); if (Math.abs(hh - h) > 1.6 || isRoad(px + ox, pz + oz, 1)) { ok = false; break; } }
    if (ok && queryColliders(px, pz, 16).some(c => c.top > h + 0.5 && c.x1 > px - 16 && c.x0 < px + 16 && c.z1 > pz - 16 && c.z0 < pz + 16)) ok = false;
    if (ok) return { x: px, z: pz, y: h };
  }
  return { x, z, y: terrainH(x, z) };
}

export function initJobs(sc) {
  scene = sc;
  // delivery depot on a town sidewalk
  addJob('delivery', TX[1] + 8.5, (TZ[2] + TZ[3]) / 2 + 6);
  // fishing on the harbor pier
  const d = POI.dockOut;
  if (d) addJob('fishing', d.bx + d.ux * 62, d.bz + d.uz * 62, { r: 2.4 });
  // construction site east of town
  const site = findFlat(TX[5] + 60, (TZ[1] + TZ[2]) / 2);
  POI.site = site;
  buildSite(site);
  const pile = addJob('construction', site.x - 9, site.z + 9, { r: 2.6 });
  POI.sitePile = { x: pile.x, z: pile.z }; POI.siteDrop = { x: site.x + 2, z: site.z - 2 };
  // indoor jobs
  for (const k in rooms) for (const sp of rooms[k].spots) if (sp.type === 'job') {
    const r = rooms[k]; addJob(sp.job, sp.x, sp.z, { indoor: true, y: r.y, room: r.id, r: 1.6, mapAt: r.door || (rooms['lobby' + r.sky] && rooms['lobby' + r.sky].door) });
  }
  // beam for targets
  beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 40, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffeb3b, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.visible = false; scene.add(beam);
  // ui
  hudEl = document.createElement('div'); hudEl.id = 'jobhud';
  hudEl.style.cssText = 'position:absolute;left:50%;top:calc(env(safe-area-inset-top) + 64px);transform:translateX(-50%);background:rgba(20,30,50,.82);color:#fff;padding:6px 14px;border-radius:14px;font:600 15px system-ui,sans-serif;text-align:center;pointer-events:none;display:none;z-index:6;max-width:80vw';
  panel = document.createElement('div'); panel.id = 'jobpanel';
  panel.style.cssText = 'position:absolute;left:50%;top:calc(env(safe-area-inset-top) + 100px);transform:translateX(-50%);display:none;gap:8px;z-index:7;flex-wrap:wrap;justify-content:center;max-width:90vw';
  document.getElementById('hud').appendChild(hudEl); document.getElementById('hud').appendChild(panel);
  window.addEventListener('keydown', e => { if (!G.job || !G.job.order) return; const n = +e.key; if (n >= 1 && n <= 4) answer(n - 1); });
}
function buildSite(s) {
  const g = new THREE.Group(); g.position.set(s.x, s.y, s.z);
  const M = c => new THREE.MeshLambertMaterial({ color: c });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 8), M(0x9e9e9e)); slab.position.set(2, 0.2, -2); g.add(slab);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.4, 0.2), M(i % 2 ? 0xff9800 : 0xffffff)); post.position.set(Math.cos(a) * 15, 0.7, Math.sin(a) * 15); g.add(post); }
  const tape = new THREE.Mesh(new THREE.TorusGeometry(15, 0.06, 4, 48).rotateX(Math.PI / 2), M(0xffeb3b)); tape.position.y = 1.2; g.add(tape);
  // pile of crates at the pickup
  for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 1), M(0xa1887f)); c.position.set(-9 + (i % 3) * 1.1 - 1.1, 0.4 + Math.floor(i / 3) * 0.8, 11.5); g.add(c); }
  // little crane and a cabin
  const crane = new THREE.Mesh(new THREE.BoxGeometry(0.8, 14, 0.8), M(0xfbc02d)); crane.position.set(-8, 7, -8); g.add(crane);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(14, 0.6, 0.6), M(0xfbc02d)); arm.position.set(-3, 14, -8); g.add(arm);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(4, 2.6, 2.4), M(0x1e88e5)); cab.position.set(9, 1.3, 9); g.add(cab);
  const sign = emojiSprite('🏗️', 3, '#00000066'); sign.position.set(9, 4.5, 9); g.add(sign);
  // the wall you build: one brick per load
  bricks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.9, 0.9), M(0xc62828), 12); bricks.count = 0; bricks.position.set(2, 0.4, -2); g.add(bricks);
  g.traverse(o => { if (o.isMesh) o.castShadow = !G.lite; });
  scene.add(g);
}
const tmpM = new THREE.Matrix4();
function setBricks(n) { bricks.count = Math.min(12, n); for (let i = 0; i < bricks.count; i++) { tmpM.makeTranslation(-3 + (i % 4) * 2, 0.45 + Math.floor(i / 4) * 0.95, 0); bricks.setMatrixAt(i, tmpM); } bricks.instanceMatrix.needsUpdate = true; }

// ---------- shifts ----------
function startShift(mk) {
  G.job = { id: mk.id, mk, done: 0, earned: 0, t: 0 };
  sfx.check();
  const k = G.isTouch ? 'Tap' : 'Press E';
  if (mk.id === 'delivery') { nextDrop(); ui().big('📦 Delivery shift started!', `Drive the package to the 🏠 house before time runs out. ${SHIFT} drops = bonus!`); }
  if (mk.id === 'fishing') { G.job.state = 'ready'; ui().big('🎣 Fishing shift!', `${k} to cast. When a fish bites, ${k.toLowerCase()} when the hook is in the green.`); }
  if (mk.id === 'construction') { G.job.carry = false; setBricks(0); ui().big('🏗️ Construction shift!', 'Grab a crate from the pile, carry it to the gray slab. Stack the wall!'); }
  if (mk.id === 'clerk' || mk.id === 'office') { newOrder(); ui().big(mk.id === 'clerk' ? '🧾 Shop clerk shift!' : '💼 Office shift!', mk.id === 'clerk' ? 'Give each customer what they ask for. Tap the item or press 1-4.' : 'Put each paper in the matching folder. Tap the folder or press 1-4.'); }
  hudEl.style.display = 'block';
}
export function endShift(reason) {
  const j = G.job; if (!j) return;
  if (j.done >= SHIFT) { addMoney(j.mk.bonus); j.earned += j.mk.bonus; sfx.win(); ui().big(`✅ Shift done: ${j.mk.title}`, `Earned $${j.earned} (with a $${j.mk.bonus} shift bonus)`); }
  else ui().toast(`${reason || 'Shift over.'} You earned $${j.earned}.`);
  G.save.jobs = G.save.jobs || {}; G.save.jobs[j.id] = (G.save.jobs[j.id] || 0) + j.done; saveGame();
  if (carry) { carry.parent && carry.parent.remove(carry); carry = null; }
  if (bobber) { scene.remove(bobber); bobber = null; }
  if (customer) { customer.parent && customer.parent.remove(customer); customer = null; }
  beam.visible = false; G.jobTarget = null; G.job = null; panel.style.display = 'none'; panel.innerHTML = ''; hudEl.style.display = 'none';
}
function taskDone(pay, msg) {
  const j = G.job; j.done++; j.earned += pay; addMoney(pay); sfx.money();
  ui().toast(`${msg} +$${pay} (${j.done}/${SHIFT})`);
  if (j.done >= SHIFT) { endShift(); return true; }
  return false;
}
function nextDrop() {
  const j = G.job, p = G.player.pos;
  const opts = houseSpots.map(h => ({ x: h[0] + Math.sin(h[3]) * 6, z: h[2] + Math.cos(h[3]) * 6 })).filter(s => { const d = Math.hypot(s.x - p.x, s.z - p.z); return d > 70 && d < 330 && terrainH(s.x, s.z) > 0.5; });
  const t = opts.length ? pick(opts) : { x: POI.plaza.x, z: POI.plaza.z };
  j.target = t; j.time = 25 + Math.hypot(t.x - p.x, t.z - p.z) / 8;
  G.jobTarget = t; beam.position.set(t.x, ground(t.x, t.z, 200) + 20, t.z); beam.visible = true;
}
function newOrder() {
  const j = G.job, items = ITEMS[j.id];
  j.order = { want: (Math.random() * 4) | 0, t: 10 };
  panel.innerHTML = '';
  items.forEach(([e, n], i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.style.cssText = 'position:static;width:auto;height:auto;padding:8px 12px;min-width:64px;min-height:64px;font-size:24px;pointer-events:auto'; b.innerHTML = `${e}<br><small style="font-size:13px">${i + 1} ${n}</small>`; b.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); answer(i); }); b.addEventListener('touchstart', ev => { ev.preventDefault(); ev.stopPropagation(); answer(i); }, { passive: false }); panel.appendChild(b); });
  panel.style.display = 'flex';
  // customer or paper in front of the counter
  const mk = j.mk, r = rooms[mk.room];
  if (customer) { customer.parent && customer.parent.remove(customer); customer = null; }
  const want = items[j.order.want][0];
  if (j.id === 'clerk') { customer = makePerson(); customer.position.set(mk.x, mk.y, mk.z + 2.6); customer.rotation.y = Math.PI; bubble = emojiSprite(want, 1.2, '#ffffffdd'); bubble.position.y = 2.6; customer.add(bubble); }
  else { customer = new THREE.Group(); customer.position.set(mk.x, mk.y + 1.2, mk.z); bubble = emojiSprite('📄' + want, 1.4, '#ffffffdd'); customer.add(bubble); }
  r.group.add(customer);
}
function answer(i) {
  const j = G.job; if (!j || !j.order) return;
  const items = ITEMS[j.id], want = j.order.want;
  j.order = null;
  if (i === want) { if (customer && j.id === 'clerk') animatePerson(customer, 0, 0, 'cheer'); if (taskDone(25, j.id === 'clerk' ? `😊 Thanks! ${items[want][0]}` : `📁 Filed ${items[want][1]}!`)) return; }
  else { sfx.fail(); ui().toast(j.id === 'clerk' ? `😕 Oops, they wanted ${items[want][0]} ${items[want][1]}.` : `Oops, that was the ${items[want][1]}.`); }
  setTimeout(() => { if (G.job === j) newOrder(); }, 700);
}

export function updateJobs(dt) {
  const p = G.player, pp = p.pos, j = G.job;
  for (const m of jobMarkers) m.g.userData.sp.position.y = 4 + Math.sin(G.time * 2) * 0.25;
  near = null;
  if (!p.inVehicle && p.mode === 'foot') for (const m of jobMarkers) if (Math.hypot(pp.x - m.x, pp.z - m.z) < m.r + 0.5 && Math.abs(pp.y - m.y) < 3) { near = m; break; }
  if (j) {
    j.t += dt;
    const k = G.isTouch ? 'Tap' : 'Press E';
    let line = `${j.mk.icon} ${j.mk.title}: ${j.done}/${SHIFT} ${j.mk.task} · $${j.earned}`;
    if (j.id === 'delivery') {
      j.time -= dt; line += ` · ⏱ ${Math.max(0, Math.ceil(j.time))}s`;
      const t = j.target, d = Math.hypot(pp.x - t.x, pp.z - t.z);
      if (d < 7) { const bonus = Math.round(Math.max(0, j.time) * 0.8); if (!taskDone(35 + bonus, '📦 Delivered!')) nextDrop(); }
      else if (j.time <= 0) { sfx.fail(); ui().toast('⏱ Too slow! The package went back. Here is a new one.'); nextDrop(); }
    } else if (j.id === 'fishing') {
      const dm = Math.hypot(pp.x - j.mk.x, pp.z - j.mk.z);
      if (dm > 9) { endShift('You left the pier.'); return; }
      if (j.state === 'wait') { j.wt -= dt; if (j.wt <= 0) { j.state = 'bite'; j.bt = 4; j.zone = rand(0.1, 0.65); sfx.check(); showReel(); } line += ' · waiting for a bite…'; }
      else if (j.state === 'bite') { j.bt -= dt; j.needle = (Math.sin(G.time * 3.2) + 1) / 2; drawReel(); line += ` · ${k} when the hook is in the green!`; if (j.bt <= 0) { j.state = 'ready'; panel.style.display = 'none'; ui().toast('🐟 It got away. Cast again!'); } }
      else line += ` · ${k} to cast`;
      if (bobber) bobber.position.y = 0.3 + Math.sin(G.time * (j.state === 'bite' ? 14 : 2)) * (j.state === 'bite' ? 0.2 : 0.06);
    } else if (j.id === 'construction') {
      const dp = Math.hypot(pp.x - POI.sitePile.x, pp.z - POI.sitePile.z), dd = Math.hypot(pp.x - POI.siteDrop.x, pp.z - POI.siteDrop.z);
      if (Math.hypot(pp.x - POI.site.x, pp.z - POI.site.z) > 40) { endShift('You left the building site.'); return; }
      if (!j.carry && dp < 3 && !p.inVehicle) { j.carry = true; carry = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), new THREE.MeshLambertMaterial({ color: 0xa1887f })); carry.position.set(0, 2.25, 0.1); p.model.add(carry); sfx.click(); }
      if (j.carry && dd < 4.5) { j.carry = false; if (carry) { p.model.remove(carry); carry = null; } setBricks(j.done + 1); if (taskDone(30, '🧱 Placed!')) return; }
      G.jobTarget = j.carry ? POI.siteDrop : POI.sitePile;
      line += j.carry ? ' · carry it to the gray slab' : ' · grab a crate from the pile';
      beam.visible = true; const t = G.jobTarget; beam.scale.set(0.6, 0.3, 0.6); beam.position.set(t.x, ground(t.x, t.z, 200) + 6, t.z);
    } else if (j.order !== undefined) {
      if (Math.hypot(pp.x - j.mk.x, pp.z - j.mk.z) > 6 || !G.indoor) { endShift('You left your shift.'); return; }
      if (j.order) { j.order.t -= dt; line += ` · ⏱ ${Math.ceil(j.order.t)}s`; if (j.order.t <= 0) { j.order = null; ui().toast('😴 They got tired of waiting.'); setTimeout(() => { if (G.job === j) newOrder(); }, 600); } }
    }
    if (G.job) hudEl.textContent = line;
    if (j.id !== 'construction') beam.scale.set(1, 1, 1);
  }
  if (near && !G.attrLabel) G.attrLabel = !j ? 'Start job' : j.id === 'fishing' && j.mk === near ? (j.state === 'bite' ? 'Reel' : j.state === 'ready' ? 'Cast' : 'Wait') : 'Clock out';
  if (j && j.id === 'fishing' && j.state === 'bite') G.attrLabel = 'Reel';
}
function showReel() {
  panel.innerHTML = '<div style="width:260px;height:26px;background:#263238;border:3px solid #fff;border-radius:14px;position:relative;overflow:hidden"><div id="reelzone" style="position:absolute;top:0;bottom:0;background:#66bb6a"></div><div id="reelneedle" style="position:absolute;top:-2px;bottom:-2px;width:6px;background:#ffeb3b;border-radius:3px"></div></div>';
  panel.style.display = 'flex'; drawReel();
}
function drawReel() { const z = document.getElementById('reelzone'), n = document.getElementById('reelneedle'); if (!z || !G.job) return; z.style.left = G.job.zone * 100 + '%'; z.style.width = '25%'; n.style.left = `calc(${(G.job.needle || 0) * 100}% - 3px)`; }
export function jobPrompt() {
  const j = G.job, k = G.isTouch ? 'Tap' : 'Press E';
  if (j && j.id === 'fishing' && near === j.mk) return j.state === 'bite' ? `${k} now to reel it in!` : j.state === 'ready' ? `${k} to cast your line` : '🎣 Wait for a bite…';
  if (!near) return null;
  if (j && j.mk === near) return `${k} to clock out (${j.done}/${SHIFT} done)`;
  if (j) return null;
  return `${k} to start a shift: ${near.icon} ${near.title} (paid per task + $${near.bonus} bonus)`;
}
export function jobUse() {
  const j = G.job;
  if (j && j.id === 'fishing' && (near === j.mk || j.state === 'bite')) {
    if (j.state === 'ready') { j.state = 'wait'; j.wt = rand(1.5, 3.5); sfx.jump(); if (!bobber) { bobber = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), new THREE.MeshLambertMaterial({ color: 0xff1744 })); scene.add(bobber); } const yaw = G.player.yaw; bobber.position.set(G.player.pos.x + Math.sin(yaw) * 9, 0.3, G.player.pos.z + Math.cos(yaw) * 9); }
    else if (j.state === 'bite') {
      panel.style.display = 'none';
      const n = j.needle || 0;
      if (n >= j.zone && n <= j.zone + 0.25) { const f = pick(FISH); j.state = 'ready'; taskDone(f[2], `${f[0]} You caught a ${f[1]}! Sold it`); }
      else { j.state = 'ready'; sfx.fail(); ui().toast('Missed! The fish swam off. Cast again.'); }
    }
    return true;
  }
  if (!near) return false;
  if (j && j.mk === near) { endShift('Clocked out.'); return true; }
  if (j) { ui().toast('Finish or clock out of your current shift first.'); return true; }
  if (G.mission) { ui().toast('Finish your current mission first.'); return true; }
  startShift(near); return true;
}
export function jobHere() { return near; }

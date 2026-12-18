import * as THREE from '../vendor/three.module.min.js';
import { G, loadSave, saveGame } from './state.js';
import { buildWorld, updateWorld, ground, terrainH, parked, POI, safeSpots, intersectionAt, lightState, inTown, collide, waveH, getMats, queryColliders } from './world.js';
import { Vehicle } from './vehicles.js';
import { Player } from './player.js';
import { VEH, GARAGE, SHOP } from './models.js';
import { initPaint, updatePaint, setEquipped, blaster, decalCount, modelDecalCount, range as _range, targets as _targets } from './paint.js';
import { initDetail, updateDetail } from './detail.js';
import { initEffects, updateEffects } from './effects.js';
import { initDetail6, updateDetail6 } from './detail6.js';
import { initWeather, updateWeather } from './weather.js';
import { initDetail72, updateDetail72 } from './detail72.js';
import { initLook7, updateLook7, grassCount, grassAt } from './look7.js';
import { initAttractions, updateAttractions, attractionPrompt, attractionUse, isRiding } from './attractions.js';
import { initArcade } from './arcade.js';
import { initDealer, updateDealer, openDealer, owned, isOpen as dealerOpen, renderDealer } from './dealer.js';
import { spawnTraffic, spawnPeds, spawnPolice, updateNPCs, commitOffense, clearWanted, resetCopsAway, setToast, whoSaw } from './npcs.js';
import { initMissions, updateMissions, onLand, endMission, starCount } from './missions.js';
import { initInput, readInput, input, takePressed, clearKeys } from './input.js';
import { initAudio, updateAudio, sfx, setMuted, cycleRadio, getRadio, setRadio } from './audio.js';
import { initClouds81, updateClouds81 } from './clouds81.js';
import { initV8, updateV8, v8Prompt, v8Use, triggerNextEvent, chestCount } from './v8.js';
import { ui, updateHud, drawBigMap, mapClickToWorld } from './hud.js';
import { clamp, lerp, angDiff } from './util.js';
import { initInteriors, updateInteriors, interiorPrompt, interiorUse, exitRoom, enterRoom, rooms as _rooms, doors as _doors } from './interiors.js';
import { initJobs, updateJobs, jobPrompt, jobUse, endShift, jobMarkers as _jobMarkers } from './jobs.js';
import { initChase, updateChase, clearChase, spawnPoliceBoat, playerCovered } from './chase.js';
import { roads as _roadsAll, TX as _TX, TZ as _TZ, icons } from './world.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
loadSave();
G.isTouch = params.has('touch') || (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
G.lite = params.has('lite') || (G.save.quality === 'lite') || (G.save.quality === 'auto' && G.isTouch);
if (params.has('pretty')) G.lite = false;

const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !G.lite, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, G.lite ? 1.25 : 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
// v7: filmic tone mapping for the warm, realistic golden-hour look
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
document.body.classList.toggle('touch', !!G.isTouch);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2100);
G.scene = scene; G.camera = camera; G.renderer = renderer;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const portrait = h > w && G.isTouch;
  $('rotate').classList.toggle('hidden', !portrait || rotateDismissed || !G.started);
}
let rotateDismissed = false;
// v7.3: the sideways hint never sits on top of a menu, and goes away by itself after a few seconds of play
let rotateT = 0;
setInterval(() => { document.body.classList.toggle('paused', !!G.paused); if (!G.started) return; if (G.paused) { $('rotate').classList.add('hidden'); return; } rotateT += 0.25; if (rotateT > 7) rotateDismissed = true; $('rotate').classList.toggle('hidden', !(window.innerHeight > window.innerWidth && G.isTouch) || rotateDismissed); }, 250);
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

const cam = { yaw: Math.PI, pitch: 0.28, dist: 7, zoom: 1, pos: new THREE.Vector3() };
let garageVeh = null, lastIx = null, frame = 0;
G.pin = null;

const events = {

  crash(v, imp) {
    if (v.driver !== 'player') return;
    sfx.crash(Math.min(1, imp / 20)); G.shake = Math.min(1.2, imp / 18);
    if (imp > 10) commitOffense('crash', v.pos.x, v.pos.z, 'crash hard', { cooldown: 3 });
  },
  prop(v) {
    if (v.driver !== 'player') return;
    sfx.smash(); G.shake = Math.max(G.shake, 0.25);
    commitOffense('smash', v.pos.x, v.pos.z, 'smash stuff', { cooldown: 3 });
  },
  splash(v) {
    sfx.splash();
    if (v.driver === 'player') { G.player.exit(); G.player.mode = 'swim'; ui.toast('Splash! The car sank. Swim to shore. It goes back to its parking spot.'); }
    setTimeout(() => respawnVehicle(v), 4000);
  },
  land: onLand,
};
G.events = events;
function respawnVehicle(v) {
  if (v.driver === 'player') return;
  if (v === garageVeh) { v.dispose(); G.vehicles.splice(G.vehicles.indexOf(v), 1); garageVeh = null; return; }
  v.placeAt(v.home.x, v.home.z, v.home.yaw, v.home.y);
}

// ---------- Boot ----------
const steps = [
  ['Building the island…', () => buildWorld(scene)],
  ['Parking the cars…', () => {
    // v6 motorcycles to find: a dirt bike at the mountain trail, a scooter in town
    { const mtn = _roadsAll.find(r => r.name === 'Mountain Road'); if (mtn) { const a = mtn.pts[2], b = mtn.pts[3]; const yaw = Math.atan2(b.x - a.x, b.z - a.z); parked.push({ kind: 'dirtbike', x: a.x + Math.cos(yaw) * 9, z: a.z - Math.sin(yaw) * 9, yaw }); POI.dirtbike = { x: a.x + Math.cos(yaw) * 9, z: a.z - Math.sin(yaw) * 9 }; } }
    parked.push({ kind: 'scooter', x: POI.plaza.x + 9, z: POI.plaza.z - 4, yaw: Math.PI / 2 }); POI.scooter = { x: POI.plaza.x + 9, z: POI.plaza.z - 4 };
    icons.push({ x: POI.scooter.x, z: POI.scooter.z, icon: '🛵', label: 'Free scooter' }); if (POI.dirtbike) icons.push({ x: POI.dirtbike.x, z: POI.dirtbike.z, icon: '🏍️', label: 'Free dirt bike' }); for (const p of parked) G.vehicles.push(new Vehicle(p.kind, p.x, p.z, p.yaw, { y: p.y, events })); }],
  ['Waking up the town…', () => { spawnTraffic(G.lite ? 12 : 26); spawnPeds(G.lite ? 28 : 64); spawnPolice(5, events); }],
  ['Hiding the stars…', () => { G.player = new Player(POI.plaza.x, POI.plaza.z); G.player.yaw = Math.PI; initAttractions(scene); initMissions(scene); initPaint(scene); initDealer(scene, { spawn: spawnFromGarage, onChange: buildGarage, clearKeys }); }],
  ['Opening the doors…', () => { initInteriors(scene); G.clearKeys = clearKeys; initArcade(); initJobs(scene); initChase(scene, events); }],
  ['Adding little details…', () => { initDetail(scene); initEffects(scene); initDetail6(scene); initLook7(scene); initDetail72(scene); initWeather(scene); initV8(scene); initClouds81(scene); }],
  ['Ready!', () => { initInput(canvas); bindUI(); resize(); }],
];
let si = 0;
function boot() {
  if (si >= steps.length) { $('loading').classList.add('hidden'); $('title').classList.remove('hidden'); setupTitleCam(); requestAnimationFrame(loop); return; }
  const [msg, fn] = steps[si];
  $('load-msg').textContent = msg; $('load-fill').style.width = `${(si / steps.length) * 100}%`;
  setTimeout(() => {
    try { fn(); } catch (e) { console.error(e); $('load-msg').textContent = 'Oops, something went wrong: ' + e.message; return; }
    si++; boot();
  }, 30);
}
boot();
function setupTitleCam() { G.titleCam = true; }

// ---------- UI ----------
function show(id, on = true) { $(id).classList.toggle('hidden', !on); }
function pauseGame(on) {
  G.paused = on; clearKeys();
  show('pause', on);
  if (on) {
    $('b-quitjob').classList.toggle('hidden', !G.mission);
    $('b-mute-p').textContent = `Sound: ${G.muted ? 'Off' : 'On'}`;
    const rEl = $('b-music-p'); if (rEl) rEl.textContent = `Radio: ${getRadio().name}`;
    $('b-quality').textContent = `Graphics: ${G.lite ? 'Fast' : 'Pretty'}`;
    const sc = starCount(), cc = chestCount();
    $('stats').textContent = `🌟 Stars ${sc.got}/${sc.total} · 🪙 Chests ${cc.got}/${cc.total} · 🔥 Jumps ${G.save.stunts.length}/6 · 💰 Robbed ${G.save.robbed || 0} · 🍕 ${G.save.done.pizza || 0} · 🚕 ${G.save.done.taxi || 0}` + (G.save.best.race ? ` · 🏁 best ${G.save.best.race}s` : '') + ` · 🎈 ${G.save.popped || 0} popped · 🎯 best ${G.save.best.splat || 0}`;
  }
}
function bindUI() {
  const click = (id, fn) => $(id).addEventListener('click', e => { e.preventDefault(); initAudio(); sfx.click(); fn(); });
  click('b-play', startGame);
  click('b-how', () => { show('title', false); showHow(true); });
  click('b-how-close', () => { showHow(false); if (!G.started) show('title'); else if (G.paused) show('pause'); });
  click('b-garage-t', () => { show('title', false); openGarage(); });
  click('b-resume', () => pauseGame(false));
  click('b-garage-p', () => { show('pause', false); openGarage(); });
  click('b-map-p', () => { show('pause', false); openMap(); });
  click('b-how-p', () => { show('pause', false); showHow(true); });
  click('b-quitjob', () => { endMission(false, 'Job stopped'); pauseGame(false); });
  click('b-unstick', () => { unstick(); pauseGame(false); });
  click('b-mute-p', () => { toggleMute(); $('b-mute-p').textContent = `Sound: ${G.muted ? 'Off' : 'On'}`; });
  if ($('b-music-p')) click('b-music-p', () => { toggleRadio(); $('b-music-p').textContent = `Radio: ${getRadio().name}`; });
  if ($('b-event-p')) click('b-event-p', () => { triggerNextEvent(); pauseGame(false); });
  click('b-quality', () => { G.save.quality = G.lite ? 'pretty' : 'lite'; saveGame(true); $('b-quality').textContent = 'Reloading…'; setTimeout(() => location.reload(), 300); });
  click('b-garage-close', closeGarage);
  click('b-map-close', closeMap);
  click('b-pin-clear', () => { G.pin = null; drawBigMap(); });
  click('b-busted', () => { show('busted', false); G.paused = false; });
  click('b-rotate-ok', () => { rotateDismissed = true; resize(); });
  $('bigmap').addEventListener('pointerdown', e => { G.pin = mapClickToWorld(e); drawBigMap(); sfx.click(); });
  const hudBtn = (id, fn) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); initAudio(); fn(); });
  hudBtn('b-map', () => openMap());
  hudBtn('b-pause', () => pauseGame(true));
  hudBtn('b-mute', toggleMute);
  hudBtn('b-day', toggleDay);
  if ($('b-music')) hudBtn('b-music', toggleRadio);
  $('how-keys').classList.toggle('hidden', G.isTouch && !params.has('keys'));
  $('how-touch').classList.toggle('hidden', !G.isTouch);
  $('a2hs').classList.toggle('hidden', !G.isTouch);
  $('b-mute').textContent = G.muted ? '🔇' : '🔊';
  buildGarage();
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.started && !G.paused) pauseGame(true); saveGame(true); });
}
function buildGarage() {
  const list = $('garage-list'); list.innerHTML = '';
  const kinds = [...GARAGE, ...SHOP.filter(k => owned().includes(k))];
  for (const k of kinds) {
    const s = VEH[k]; const d = document.createElement('div'); d.className = 'gcard';
    const mine = SHOP.includes(k);
    d.innerHTML = `<div class="em">${s.emoji}</div><div class="nm">${s.name}</div><div class="ds">${s.desc}</div>`;
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = mine ? 'Drive it (yours)' : 'Get it (free)'; b.type = 'button';
    b.addEventListener('click', e => { e.preventDefault(); initAudio(); sfx.click(); spawnFromGarage(k); });
    d.appendChild(b); list.appendChild(d);
  }
  const hint = $('garage-hint'); if (hint) hint.textContent = owned().length >= SHOP.length ? 'You own every car from the Car Dealer! 🎉' : 'Want more cars? Visit the Car Dealer 🚘 in town and buy new ones with your money.';
}
let howFromPause = false;
function showHow(on) { show('how', on); }
function startGame() {
  initAudio();
  show('title', false); show('hud'); show('touch', G.isTouch);
  G.started = true; G.paused = false; G.titleCam = false;
  cam.yaw = G.player.yaw; cam.pitch = 0.25;
  resize();
  if (!G.save.seenIntro) { G.save.seenIntro = true; saveGame(true); ui.big('Welcome to Sunny Isle!', G.isTouch ? 'Walk to a car and tap Hop in.' : 'Walk to a car and press E to hop in.'); }
  ui.toast('Police only chase you if they SEE you do something bad.');
}
function toggleMute() { setMuted(!G.muted); $('b-mute').textContent = G.muted ? '🔇' : '🔊'; saveGame(true); }
const MOODS = [
  { name: 'Golden Hour', icon: '🌅', dayT: 0.7, rain: 0 },
  { name: 'Sunny Day', icon: '☀️', dayT: 0.5, rain: 0 },
  { name: 'Starry Night', icon: '🌙', dayT: 0.92, rain: 0 },
  { name: 'Rainy Storm', icon: '🌧️', dayT: 0.62, rain: 1 },
];
let moodIdx = 0;
function toggleDay() {
  moodIdx = (moodIdx + 1) % MOODS.length;
  const m = MOODS[moodIdx];
  G.dayT = m.dayT;
  if (window.__weather) window.__weather.force(m.rain);
  G.rain = m.rain;
  $('b-day').textContent = m.icon;
  ui.toast(`${m.icon} Mood: ${m.name}`);
}
function toggleRadio() {
  const r = cycleRadio();
  G.save.radio = r.idx;
  const b = $('b-music');
  if (b) { b.textContent = r.idx === 0 ? '🎵' : '🎶'; b.classList.toggle('on', r.idx > 0); }
  ui.toast(`📻 Island Radio: ${r.name}`);
  saveGame(true);
}
function openGarage() { G.paused = true; clearKeys(); show('garage'); }
function closeGarage() { show('garage', false); if (!G.started) show('title'); else G.paused = false; }
function openMap() { G.paused = true; clearKeys(); drawBigMap(); show('map'); }
function closeMap() { show('map', false); G.paused = false; }
function nearestSafe() {
  const p = G.player.pos; let best = safeSpots[0], bd = 1e9;
  for (const s of safeSpots) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; best = s; } }
  return best;
}
function unstick() {
  const p = G.player;
  if (G.indoor) { exitRoom(); return; }
  if (p.inVehicle) { p.vehicle.flipUpright(); const q = { x: p.vehicle.pos.x, z: p.vehicle.pos.z }; collide(q, 2.5, p.vehicle.pos.y); p.vehicle.pos.x = q.x; p.vehicle.pos.z = q.z; return; }
  const s = nearestSafe(); p.teleport(s.x, s.z); ui.toast(`You are at ${s.name}.`);
}
function spawnFromGarage(kind) {
  if (!G.started) { startGame(); }
  show('garage', false); G.paused = false;
  const p = G.player;
  if (p.inVehicle) p.exit();
  if (garageVeh && garageVeh.driver !== 'player') { garageVeh.dispose(); G.vehicles.splice(G.vehicles.indexOf(garageVeh), 1); garageVeh = null; }
  const type = VEH[kind].type;
  let x = p.pos.x, z = p.pos.z, yaw = cam.yaw;
  if (type === 'boat') {
    let found = null;
    for (let r = 6; r < 120 && !found; r += 6) for (let a = 0; a < Math.PI * 2; a += 0.3) { const tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r; if (terrainH(tx, tz) < -2.5 && terrainH(tx + 4, tz) < -2 && terrainH(tx - 4, tz) < -2 && terrainH(tx, tz + 4) < -2 && terrainH(tx, tz - 4) < -2) { found = { x: tx, z: tz }; break; } }
    if (!found) { found = { x: POI.boatSpawn.x, z: POI.boatSpawn.z }; ui.toast('Your boat is waiting at the harbor. Zoom!'); }
    x = found.x; z = found.z; yaw = POI.boatSpawn.yaw;
  } else {
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    x += fx * (type === 'heli' ? 8 : 5); z += fz * (type === 'heli' ? 8 : 5);
    const q = { x, z }; collide(q, type === 'heli' ? 4 : 2.5, p.pos.y + 0.5); x = q.x; z = q.z;
    if (terrainH(x, z) < -1 && ground(x, z, p.pos.y + 1) < -1) {
      // in the water: find the closest dry land
      let found = null;
      for (let r = 6; r < 200 && !found; r += 6) for (let a = 0; a < Math.PI * 2; a += 0.25) { const tx = p.pos.x + Math.cos(a) * r, tz = p.pos.z + Math.sin(a) * r; if (terrainH(tx, tz) > 1.5) { found = { x: tx, z: tz }; break; } }
      if (!found) found = nearestSafe();
      x = found.x; z = found.z;
    }
  }
  const v = new Vehicle(kind, x, z, yaw, { events, y: type === 'heli' ? p.pos.y : undefined });
  if (type !== 'boat' && type !== 'heli') v.placeAt(x, z, yaw, p.pos.y);
  G.vehicles.push(v); garageVeh = v;
  p.teleport(x, z, type === 'boat' ? 0 : v.pos.y);
  p.enter(v);
  cam.yaw = yaw;
  ui.toast(`${VEH[kind].emoji} Here is your ${VEH[kind].name}!`);
}
function busted() {
  G.paused = true; sfx.busted();
  const p = G.player;
  if (p.inVehicle) p.exit();
  if (G.indoor) exitRoom();
  clearChase();
  if (G.mission) endMission(false, 'Busted!');
  const s = nearestSafe();
  p.teleport(s.x, s.z);
  clearWanted(); resetCopsAway();
  cam.yaw = p.yaw;
  $('busted-msg').textContent = `The police caught you! They just wanted to talk. You are safe at ${s.name}. You didn't lose anything.`;
  show('busted');
}

// ---------- Vehicles near you ----------
function nearestFreeVehicle() {
  const p = G.player.pos; let best = null, bd = 1e9;
  for (const v of G.vehicles) {
    if (v.driver) continue;
    const r = v.type === 'heli' ? 6.5 : v.type === 'boat' ? 6 : 4.5;
    const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
    if (d < r && Math.abs(v.pos.y - p.y) < 4 && d < bd) { bd = d; best = v; }
  }
  return best;
}

// ---------- Main loop ----------
let last = performance.now(), acc = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000; last = now;
  perfCheck(dt);
  if (G.lite) { acc += dt; if (acc < 1 / 32) return; dt = acc; acc = 0; }
  const maxSub = params.has('rt') ? 12 : 2;
  dt = Math.min(dt, 0.05 * maxSub);
  const n = Math.max(1, Math.ceil(dt / 0.0501)); dt /= n;
  frame++;
  G.dt = dt;
  if (G.titleCam) { G.time += dt * n; titleCamera(dt * n); renderer.render(scene, camera); return; }
  if (!G.started) return;
  if (!G.paused) { for (let i = 0; i < n && !G.paused; i++) step(dt); }
  else updateAudio({});
  if (dealerOpen()) renderDealer(renderer, dt * n); else renderer.render(scene, camera);
}
// If the computer is slow, switch to faster graphics by itself.
const perf = { t: 0, n: 0, level: 0 };
function perfCheck(rdt) {
  if (!G.started || G.paused || params.has('pretty') || G.save.quality === 'pretty' || rdt > 0.5) { perf.t = 0; perf.n = 0; return; }
  perf.t += rdt; perf.n++;
  if (perf.t < 4) return;
  const fps = perf.n / perf.t; perf.t = 0; perf.n = 0;
  if (fps >= 28 || perf.level >= 2) return;
  perf.level++;
  if (perf.level === 1) {
    renderer.setPixelRatio(1); renderer.shadowMap.enabled = false;
    scene.traverse(o => { if (o.isDirectionalLight) o.castShadow = false; });
    if (!G.lite) ui.toast('Switched to faster graphics so the game runs smoother.');
  } else {
    renderer.setPixelRatio(0.8); G.lessGrass = true; scene.fog.near = 140; scene.fog.far = 520; G.farDist = 480;
  }
}
function titleCamera(dt) {
  const t = G.time * 0.05;
  camera.position.set(Math.cos(t) * 420 - 40, 150, Math.sin(t) * 420 + 60);
  camera.lookAt(-30, 20, 100);
  updateWorld(dt, camera.position, new THREE.Vector3(-30, 0, 100)); updateDetail(dt, camera.position); updateClouds81(dt, camera.position);
}
function step(dt) {
  G.time += dt;
  G.dayT = (G.dayT + dt / 480 * (G.dayT > 0.6 && G.dayT < 0.74 ? 0.25 : 1)) % 1; // v7.1: linger in the golden hour
  const inp = readInput();
  const p = G.player;
  // one-shot actions
  if (takePressed('pause')) { pauseGame(true); return; }
  if (takePressed('map')) { openMap(); return; }
  if (takePressed('garage')) { openGarage(); return; }
  if (takePressed('mute')) toggleMute();
  if (takePressed('daynight')) toggleDay();
  if (takePressed('radio')) toggleRadio();
  if (takePressed('nextevent')) triggerNextEvent();
  if (takePressed('reset')) unstick();
  const near = p.inVehicle || isRiding() || p.mode === 'ride' ? null : nearestFreeVehicle();
  if (takePressed('enter')) {
    if (!p.inVehicle && interiorUse()) { /* door or elevator inside */ }
    else if (jobUse()) { /* job shift */ }
    else if (!p.inVehicle && v8Use()) { /* lighthouse lookout */ }
    else if (!p.inVehicle && attractionUse()) { /* elevator or ride */ }
    else if (p.inVehicle) p.exit();
    else if (near) { p.enter(near); if (near.type === 'heli' && !G.save.heliTip) { G.save.heliTip = true; ui.big('🚁 Sky Hopper', G.isTouch ? 'Hold Up to fly. Stick tilts and turns.' : 'Hold Space to go up. C goes down. W S tilt, A D turn.'); } }
  }
  if (input.horn && p.inVehicle && !G.hornHeld && p.vehicle && p.vehicle.type !== 'car' && p.vehicle.type !== 'bike') sfx.horn(); // boats and others keep the short beep
  G.hornHeld = input.horn;
  G.honking = !!(input.horn && p.inVehicle);
  // player and their vehicle
  if (p.inVehicle) {
    const v = p.vehicle;
    v.update(dt, { throttle: inp.y, steer: inp.x, handbrake: inp.jump, boost: inp.boost, up: inp.up, down: inp.down });
  }
  updatePaint(dt);
  p.update(dt, inp, cam.yaw);
  updateDealer(dt);
  updateAttractions(dt);
  updateInteriors(dt);
  updateJobs(dt);
  // parked vehicles that are still rolling, and helicopters spinning down
  for (const v of G.vehicles) {
    if (v.driver) continue;
    if (Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z) > 300) continue;
    if (v.speed > 0.05 || !v.onGround || v.spin > 0 || v.sunk > 0 || (v.type === 'heli' && v.pos.y > ground(v.pos.x, v.pos.z, v.pos.y + 0.5) + 0.05)) v.update(dt, { throttle: 0, steer: 0, handbrake: v.type !== 'boat', boost: false });
  }
  // red lights
  if (p.inVehicle && (p.vehicle.type === 'car' || p.vehicle.type === 'bike')) {
    const v = p.vehicle, ix = intersectionAt(v.pos.x, v.pos.z);
    if (ix && ix !== lastIx) {
      const axis = Math.abs(v.vel.x) > Math.abs(v.vel.z) ? 'ew' : 'ns';
      if (lightState(ix, axis) === 'r' && v.speed > 6) commitOffense('red', v.pos.x, v.pos.z, 'run a red light', { cooldown: 1 });
    }
    lastIx = ix;
  } else lastIx = null;
  if (!G.indoor) { updateNPCs(dt, events); updateChase(dt); } else if (G.policeHeli) { G.policeHeli.sees = false; G.heliSees = false; }
  updateMissions(dt);
  if (G.bustMeter >= 1) { busted(); return; }
  updateCamera(dt);
  updateWorld(dt, camera.position, p.pos); updateDetail(dt, camera.position); updateEffects(dt, camera); updateDetail6(); updateLook7(p.pos); updateDetail72(dt, p.pos, camera); updateWeather(dt, camera.position); updateV8(dt, camera.position); updateClouds81(dt, camera.position);
  // prompts
  const ap = interiorPrompt() || jobPrompt() || v8Prompt() || attractionPrompt();
  if (ap) ui.prompt(ap);
  else if (near) ui.prompt(G.isTouch ? `Tap Hop in: ${VEH[near.kind].emoji} ${VEH[near.kind].name}` : `Press E to hop in: ${VEH[near.kind].emoji} ${VEH[near.kind].name}`);
  else ui.prompt(null);
  updateTouchButtons(near);
  updateHud(dt, cam.yaw);
  const v = p.inVehicle ? p.vehicle : null;
  updateAudio({ kind: v ? v.type : 'foot', speed: v ? v.speed : 0, throttle: v ? Math.abs(inp.y) : 0, rotorSpin: v && v.type === 'heli' ? v.spin : 0, sirenAmt: Math.max(G.sirenAmt || 0, G.sirenAmt2 || 0), horn: !!(input.horn && p.inVehicle),  height: v && v.type === 'heli' ? v.pos.y : 0 });
  if (frame % 120 === 0) saveGame();
}
let lastTouchMode = '';
function updateTouchButtons(near) {
  const p = G.player, v = p.inVehicle ? p.vehicle : null;
  const showHonk = !!v && v.type !== 'heli'; if (showHonk === !$('b-honk').classList.contains('hidden')) { /* same */ } else $('b-honk').classList.toggle('hidden', !showHonk);
  if (!G.isTouch) return;
  const mode = v ? v.type : p.mode;
  const key = mode + (near ? 'n' : '') + (v ? 'v' : '') + (blaster.on ? 'b' : '') + (G.attrLabel || '');
  if (key === lastTouchMode) return; lastTouchMode = key;
  const heli = mode === 'heli';
  $('t-up').classList.toggle('hidden', !heli); $('t-down').classList.toggle('hidden', !heli);
  $('t-jump').classList.toggle('hidden', heli); $('t-boost').classList.toggle('hidden', heli);
  $('t-jump').textContent = v ? (v.type === 'boat' ? 'Slow' : 'Brake') : mode === 'swim' ? 'Swim' : 'Jump';
  $('t-boost').textContent = v ? '⚡ Turbo' : 'Run';
  $('t-enter').textContent = v ? 'Get out' : G.attrLabel || 'Hop in';
  $('t-enter').style.opacity = v || near || G.attrLabel ? '1' : '0.45';
  $('t-horn').classList.toggle('hidden', !v);
  $('t-equip').classList.toggle('hidden', !!v); $('t-splat').classList.toggle('hidden', !!v);
  $('t-equip').style.opacity = blaster.on ? '1' : '0.7'; $('t-equip').classList.toggle('on', blaster.on);
}

const tv = new THREE.Vector3(), cp = new THREE.Vector3();
function updateCamera(dt) {
  const p = G.player, v = p.inVehicle ? p.vehicle : null;
  // look input
  cam.yaw -= input.camDX; cam.pitch = clamp(cam.pitch + input.camDY, -0.35, 1.25);
  input.camDX = 0; input.camDY = 0;
  if (input.zoom) { cam.zoom = clamp(cam.zoom * (input.zoom > 0 ? 1.12 : 0.89), 0.55, 2.2); input.zoom = 0; }
  const idle = performance.now() / 1000 - input.lastCamMove > 1.3;
  let dist = 6.5, h = 1.7, defPitch = 0.22;
  if (v) {
    dist = v.type === 'heli' ? 17 : v.type === 'boat' ? 11 : v.type === 'bike' ? 8 : 9.5; h = v.type === 'heli' ? 2.5 : 1.6;
    defPitch = v.type === 'heli' ? 0.32 : 0.2;
    if (idle && v.speed > 2) {
      const dir = v.fwdSpeed < -2 ? v.yaw + Math.PI : v.yaw;
      cam.yaw += angDiff(dir, cam.yaw) * (1 - Math.exp(-2.2 * dt));
      cam.pitch = lerp(cam.pitch, defPitch, 1 - Math.exp(-1.5 * dt));
    }
    dist += clamp(v.speed / 40, 0, 1) * 2;
  } else if (p.mode === 'swim') { h = 0.6; }
  const aiming = blaster.aim && !v;
  if (G.rideCam) { dist = 9; h = 1.2; }
  if (aiming) { dist = 4.2; h = 1.7; }
  if (G.indoor && !v) { dist = Math.min(dist, 4.6); h = 1.6; }
  dist *= cam.zoom;
  tv.copy(p.pos); tv.y += h;
  if (aiming) { tv.x -= Math.cos(cam.yaw) * 1.15; tv.z += Math.sin(cam.yaw) * 1.15; }
  const cy = Math.cos(cam.pitch);
  cp.set(tv.x - Math.sin(cam.yaw) * dist * cy, tv.y + Math.sin(cam.pitch) * dist, tv.z - Math.cos(cam.yaw) * dist * cy);
  // do not go through buildings or into the ground
  const steps = 12; let ok = 1;
  for (let i = 1; i <= steps; i++) {
    const f = i / steps, x = lerp(tv.x, cp.x, f), y = lerp(tv.y, cp.y, f), z = lerp(tv.z, cp.z, f);
    let blocked = false;
    for (const c of queryColliders(x, z, 0.5)) { if (!c.building || y > c.top) continue; if (x > c.x0 - 0.4 && x < c.x1 + 0.4 && z > c.z0 - 0.4 && z < c.z1 + 0.4) { blocked = true; break; } }
    if (blocked) { ok = Math.max(0.15, (i - 1) / steps); break; }
  }
  cp.lerpVectors(tv, cp, ok);
  const gy = Math.max(ground(cp.x, cp.z, cp.y), waveH(cp.x, cp.z) + 0.3);
  if (cp.y < gy + 0.6) cp.y = gy + 0.6;
  if (G.indoorBounds) { const b = G.indoorBounds; cp.x = clamp(cp.x, b.x0, b.x1); cp.z = clamp(cp.z, b.z0, b.z1); cp.y = Math.min(cp.y, b.y1); }
  camera.position.lerp(cp, 1 - Math.exp(-(v ? 14 : 18) * dt));
  if (camera.position.distanceTo(cp) > 30) camera.position.copy(cp);
  if (G.shake > 0) { camera.position.x += (Math.random() - 0.5) * G.shake * 0.6; camera.position.y += (Math.random() - 0.5) * G.shake * 0.6; G.shake = Math.max(0, G.shake - dt * 2.5); }
  camera.lookAt(tv);
  const fov = 62 + (v && v.boosting ? 10 : 0) + (v ? clamp(v.speed / 50, 0, 1) * 6 : 0);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = lerp(camera.fov, fov, 1 - Math.exp(-4 * dt)); camera.updateProjectionMatrix(); }
}

// test hooks for automatic checks
import { astats as _astats, audioUnlocked as _au } from './audio.js';
window.__audio = { astats: _astats, unlocked: _au };
window.IR = { openDealer, setEquipped, blaster, G, cam, events, unstick, busted, spawnFromGarage, startGame, nearestFreeVehicle, commitOffense, whoSaw, toggleDay, toggleRadio, triggerNextEvent };
import { markers as _markers, endMission as _endMission } from './missions.js';
import { ramps as _ramps, starSpots as _starSpots } from './world.js';
window.__poi = POI;
import { groundLevel as _gl, movedSpots as _moved } from './missions.js';
window.__gl = _gl; window.__th = terrainH; window.__gr = (x, z) => ground(x, z, 1e9); window.__moved = _moved;
window.__v6 = { rooms: _rooms, doors: _doors, jobMarkers: _jobMarkers, enterRoom, exitRoom, endShift, spawnPoliceBoat, playerCovered, clearChase };
G.camYawTo = y => { cam.yaw = y; };
window.__paint = { decalCount, modelDecalCount, range: _range, targets: _targets };
window.__mods = { markers: _markers, endMission: _endMission, ramps: _ramps, starSpots: _starSpots };
import { skyBoxes as _skyBoxes, lawns as _lawns } from "./world.js";
window.__v7 = { grassCount, grassAt, skyBoxes: _skyBoxes, lawns: _lawns };

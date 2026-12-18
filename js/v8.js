// Island Rush v8.0: Coastal Lighthouse & Rocky Cove, Stunt Park + Mega Ramps + Floating Air Rings,
// 10 Hidden Treasure Chests, Dynamic Live Island Events with sky beacon, rich instanced/merged
// streetscape & rooftop details, harbor buoys & beach life, turbo exhaust flames & drift smoke,
// working vehicle headlights & tail lights, and interactive lighthouse lookout deck.
import * as THREE from '../vendor/three.module.min.js';
import { G, saveGame } from './state.js';
import {
  POI, icons, safeSpots, platforms, ramps, colliders, addCollider,
  terrainH, ground, waveH, TX, TZ, TOWN_Y, ROAD_HW, lots, skyBoxes, SMALL,
  getMats, parked, roads, isRoad,
} from './world.js';
import { Builder, canvasTex, clamp, lerp, smooth } from './util.js';
import { emit, burst } from './effects.js';
import { sfx } from './audio.js';
import { Vehicle } from './vehicles.js';

let rng = 8080;
const rn = () => (rng = (rng * 16807) % 2147483647) / 2147483647;
const rg = (a, b) => a + (b - a) * rn();
const pk = a => a[(rn() * a.length) | 0];

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();

// State for v8 systems
const chests = [];          // 10 hidden treasure chests
const airRings = [];        // floating golden stunt rings
const boostPads = [];       // speed boost pads at stunt park
const buoys = [];           // bobbing harbor buoys
let buoyMesh = null;
let neonSigns = [];         // glowing neon rooftop/shop signs
let antennaDots = null;     // blinking red antenna dots
let lighthouseHalo = null;
let coveFirePos = null;
let coveFireT = 0;

// Vehicle turbo flame & lights
let turboGroup = null;
let turboFlames = [];
let carLights = null;
let flameT = 0;

// Stunt ring combo state
let ringCombo = 0;
let ringComboT = 0;

// Dynamic Live Island Events
let liveEvent = null;       // { kind, title, x, z, y, mesh, beacon, rings, idx, timer, maxTime, reward, done }
let eventCooldown = 35;     // first event arrives 35s after play starts (or instant via Next Event)
let eventOrder = 0;
let eventGroup = null;

// Stunt Park coordinates (clear southwest coastal zone between town, airport & beach)
const SP = { x: -315, z: 235 };

function glowTex(c0 = 'rgba(255,240,150,1)', c1 = 'rgba(255,200,60,0.45)') {
  return canvasTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, c0);
    gr.addColorStop(0.45, c1);
    gr.addColorStop(1, 'rgba(255,200,60,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }, false);
}

function makeSignTex(text, bg, fg, sub = '') {
  return canvasTex(256, 96, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 6;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = fg;
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, sub ? 36 : h / 2 + 2);
    if (sub) {
      g.font = 'bold 18px sans-serif';
      g.fillStyle = '#ffffff';
      g.fillText(sub, w / 2, 70);
    }
  }, false);
}

// =========================================================================
// 1. COASTAL LIGHTHOUSE & ROCKY COVE
// =========================================================================
function buildLighthouseCove(scene) {
  const lh = POI.lighthouse;
  if (!lh) return;
  const lx = lh.x, lz = lh.z, ly = lh.y;
  const b = new Builder();
  const m = getMats();

  // Lookout deck balcony railing around the top of the existing lighthouse (y = ly + 24.6)
  const deckY = ly + 24.6;
  b.cyl(3.55, 3.3, 0.45, lx, deckY - 0.15, lz, '#cfd8dc', 0, 0, 0, 16);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rx = lx + Math.cos(a) * 3.35, rz = lz + Math.sin(a) * 3.35;
    b.box(0.14, 1.05, 0.14, rx, deckY + 0.52, rz, '#eceff1');
    const a2 = ((i + 1) / 16) * Math.PI * 2;
    const mx = lx + Math.cos((a + a2) / 2) * 3.35, mz = lz + Math.sin((a + a2) / 2) * 3.35;
    b.box(0.1, 0.1, 1.35, mx, deckY + 1.0, mz, '#e53935', 0, -(a + a2) / 2, 0);
  }
  // Solid lookout platform so player can walk around the balcony safely
  platforms.push({ kind: 'rect', x0: lx - 3.6, x1: lx + 3.6, z0: lz - 3.6, z1: lz + 3.6, h: deckY + 0.08 });

  // Doorway frame at base of lighthouse for climbing up
  b.box(1.7, 2.5, 0.5, lx, ly + 1.25, lz + 3.35, '#5d4037');
  b.box(1.3, 2.1, 0.55, lx, ly + 1.15, lz + 3.4, '#3e2723');
  b.box(2.2, 0.45, 0.9, lx, ly + 2.65, lz + 3.55, '#e53935');
  POI.lighthouseDoor = { x: lx, z: lz + 4.3, y: ly };
  POI.lighthouseDeck = { x: lx, z: lz + 2.55, y: deckY + 0.12 };

  // Additive lantern halo sprite (zero PointLights, looks great at golden hour & night)
  const spMat = new THREE.SpriteMaterial({
    map: glowTex('rgba(255,250,190,1)', 'rgba(255,220,90,0.5)'),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.75,
  });
  lighthouseHalo = new THREE.Sprite(spMat);
  lighthouseHalo.position.set(lx, ly + 26.0, lz);
  lighthouseHalo.scale.set(16, 16, 1);
  scene.add(lighthouseHalo);

  // Rocky Cove & Tidepools north-west of the lighthouse bluff
  const coveX = lx - 24, coveZ = lz - 24;
  POI.rockyCove = { x: coveX, z: coveZ, y: Math.max(0.4, terrainH(coveX, coveZ)) };

  // Layered coastal boulders framing the rocky cove
  const rockCols = ['#6d767e', '#7c848c', '#5b636a', '#8c8a82'];
  const boulders = [
    [lx - 14, lz - 18, 3.6, 2.5], [lx - 22, lz - 30, 4.5, 3.2], [lx - 32, lz - 22, 4.0, 2.9],
    [lx - 36, lz - 12, 3.2, 2.2], [lx - 10, lz - 30, 3.4, 2.3], [lx + 10, lz - 22, 3.8, 2.7],
    [lx + 16, lz - 12, 3.1, 2.1], [lx - 28, lz - 36, 5.2, 3.8], [lx - 18, lz - 12, 2.4, 1.6],
  ];
  for (const [bx, bz, br, bh] of boulders) {
    const by = terrainH(bx, bz);
    b.sphere(br, bx, by + bh * 0.35, bz, pk(rockCols), 1.15, bh / br * 0.75, 0.95, 7);
    addCollider({ type: 'circle', x: bx, z: bz, r: br * 0.8, top: by + bh });
  }

  // Glossy turquoise tidepools nestled among the rocks
  const tpB = new Builder();
  const pools = [[lx - 20, lz - 22, 3.6], [lx - 27, lz - 26, 2.8], [lx - 15, lz - 26, 2.4]];
  for (const [px, pz, pr] of pools) {
    const py = Math.max(0.25, terrainH(px, pz) + 0.12);
    tpB.cyl(pr, pr * 1.05, 0.14, px, py, pz, '#26c6da', 0, 0, 0, 12);
    b.cyl(pr * 1.12, pr * 1.18, 0.2, px, py - 0.05, pz, '#78909c', 0, 0, 0, 12);
  }
  const tpMesh = new THREE.Mesh(tpB.build(), new THREE.MeshPhongMaterial({
    vertexColors: true, shininess: 140, specular: 0xc8f7ff, transparent: true, opacity: 0.86,
  }));
  scene.add(tpMesh);

  // Wooden cove boardwalk & lookout bench + cozy campfire
  for (let i = 0; i < 8; i++) {
    const wx = lerp(lx - 4, coveX + 6, i / 7), wz = lerp(lz - 4, coveZ + 8, i / 7);
    const wy = terrainH(wx, wz);
    b.box(2.4, 0.22, 1.3, wx, wy + 0.18, wz, '#8d6e63', 0, 0.7, 0);
  }
  const fx = lx - 12, fz = lz - 10, fy = terrainH(fx, fz);
  coveFirePos = new THREE.Vector3(fx, fy + 0.4, fz);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    b.sphere(0.32, fx + Math.cos(a) * 0.8, fy + 0.18, fz + Math.sin(a) * 0.8, '#616161', 1, 0.7, 1, 6);
  }
  b.cyl(0.14, 0.16, 1.2, fx, fy + 0.2, fz, '#4e342e', 0.3, 0.4, 1.2, 6);
  b.cyl(0.14, 0.16, 1.2, fx, fy + 0.2, fz, '#3e2723', -0.3, -0.5, 1.3, 6);
  // Warm glowing ember center
  const ember = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff9100 })
  );
  ember.position.set(fx, fy + 0.28, fz);
  scene.add(ember);

  const coveMesh = new THREE.Mesh(b.build(), m.vc);
  coveMesh.receiveShadow = true;
  if (!G.lite) coveMesh.castShadow = true;
  scene.add(coveMesh);
}

// =========================================================================
// 2. STUNT PARK, MEGA RAMPS & FLOATING GOLDEN AIR RINGS
// =========================================================================
function buildStuntPark(scene) {
  const sx = SP.x, sz = SP.z;
  const sy = terrainH(sx, sz);
  POI.stuntPark = { x: sx, z: sz, y: sy };
  icons.push({ x: sx, z: sz, icon: '🎢', label: 'Stunt Park' });
  safeSpots.push({ x: sx + 22, z: sz + 26, name: 'the Stunt Park' });

  const b = new Builder();
  const glowB = new Builder();
  const m = getMats();

  // Stunt Park flat concrete apron (58m x 72m)
  const apronY = Math.max(sy, terrainH(sx - 24, sz - 28), terrainH(sx + 24, sz + 28)) + 0.25;
  platforms.push({ kind: 'rect', x0: sx - 30, x1: sx + 30, z0: sz - 36, z1: sz + 36, h: apronY });
  b.box(60, 2.2, 72, sx, apronY - 1.1, sz, '#455a64');
  // Bright racing stripes around apron perimeter
  for (let i = -28; i <= 28; i += 4) {
    const col = ((i / 4) & 1) ? '#ff5252' : '#ffffff';
    b.box(3.8, 0.14, 1.0, sx + i, apronY + 0.07, sz - 35.4, col);
    b.box(3.8, 0.14, 1.0, sx + i, apronY + 0.07, sz + 35.4, col);
  }
  for (let j = -34; j <= 34; j += 4) {
    const col = ((j / 4) & 1) ? '#ffca28' : '#263238';
    b.box(1.0, 0.14, 3.8, sx - 29.4, apronY + 0.07, sz + j, col);
    b.box(1.0, 0.14, 3.8, sx + 29.4, apronY + 0.07, sz + j, col);
  }

  // Entrance Archway ("STUNT PARK") on the east side facing Rush Town
  const ax = sx + 28, az = sz;
  b.cyl(0.55, 0.65, 9.5, ax, apronY + 4.75, az - 7.5, '#ff6f00', 0, 0, 0, 10);
  b.cyl(0.55, 0.65, 9.5, ax, apronY + 4.75, az + 7.5, '#ff6f00', 0, 0, 0, 10);
  b.box(1.4, 2.4, 16.2, ax, apronY + 9.2, az, '#1a237e');
  const signTex = makeSignTex('STUNT PARK', '#1a237e', '#ffca28', 'MEGA RAMPS & AIR RINGS');
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide });
  const signPlane = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 2.1), signMat);
  signPlane.position.set(ax + 0.75, apronY + 9.2, az);
  signPlane.rotation.y = Math.PI / 2;
  scene.add(signPlane);
  const signPlane2 = signPlane.clone();
  signPlane2.position.set(ax - 0.75, apronY + 9.2, az);
  signPlane2.rotation.y = -Math.PI / 2;
  scene.add(signPlane2);

  // Helper to add a stunt park ramp with colorful chevrons & optional boost pad
  const addParkRamp = (id, rx, rz, yaw, len, w, h, topCol, sideCol, hasBoost = true) => {
    const p = { kind: 'ramp', x: rx, z: rz, yaw, len, w, h, base: apronY, id };
    platforms.push(p);
    ramps.push(p);
    const s = Math.sin(yaw), c = Math.cos(yaw), hw = w / 2;
    const Vp = (u, v, y) => new THREE.Vector3(rx + s * u + c * v, apronY + y, rz + c * u - s * v);
    b.quad(Vp(0, hw, 0.04), Vp(0, -hw, 0.04), Vp(len, -hw, h), Vp(len, hw, h), topCol);
    b.quad(Vp(len, -hw, h), Vp(len, -hw, -0.3), Vp(len, hw, -0.3), Vp(len, hw, h), sideCol);
    b.quad(Vp(0, -hw, 0), Vp(len, -hw, -0.3), Vp(len, -hw, h), Vp(0, -hw, 0.04), sideCol);
    b.quad(Vp(0, hw, 0.04), Vp(len, hw, h), Vp(len, hw, -0.3), Vp(0, hw, 0), sideCol);
    for (let k = 0; k < 4; k++) {
      const u0 = len * (0.16 + k * 0.2), u1 = u0 + len * 0.09;
      glowB.quad(Vp(u0, hw * 0.75, (u0 / len) * h + 0.08), Vp(u0, -hw * 0.75, (u0 / len) * h + 0.08),
                 Vp(u1, -hw * 0.75, (u1 / len) * h + 0.08), Vp(u1, hw * 0.75, (u1 / len) * h + 0.08), '#00e5ff');
    }
    if (hasBoost) {
      const bx = rx + s * (len * 0.38), bz = rz + c * (len * 0.38);
      boostPads.push({ x: bx, z: bz, y: apronY + h * 0.38, yaw, r: w * 0.65, cd: 0 });
    }
  };

  // 1. Giant Central Mega Ramp pointing South (toward Sunny Beach)
  addParkRamp('v8_mega', sx - 8, sz - 24, 0, 26, 10, 9.2, '#ff6d00', '#bf360c', true);
  // 2. Twin Launch Ramp pointing North (toward Airport)
  addParkRamp('v8_north', sx + 10, sz + 22, Math.PI, 20, 8.5, 6.8, '#00b0ff', '#01579b', true);
  // 3. Side Kick Ramp pointing West (over the stunt quarter-pipe)
  addParkRamp('v8_west', sx + 14, sz - 8, -Math.PI / 2, 16, 7.5, 5.4, '#ab47bc', '#4a148c', true);

  // Elevated Stunt Platform (landing / trophy deck on the south-west corner)
  const platY = apronY + 5.0;
  platforms.push({ kind: 'rect', x0: sx - 28, x1: sx - 16, z0: sz + 18, z1: sz + 30, h: platY });
  b.box(12, 5.0, 12, sx - 22, apronY + 2.5, sz + 24, '#37474f');
  b.box(12.4, 0.35, 12.4, sx - 22, platY - 0.1, sz + 24, '#ffca28');
  // Small access ramp onto the stunt trophy deck
  addParkRamp('v8_deck', sx - 22, sz + 4, 0, 14, 5.5, 5.0, '#26a69a', '#004d40', false);

  // Fun decorative pennant flags around stunt park corners
  for (const [fx, fz, col] of [
    [sx - 28, sz - 34, '#ff1744'], [sx + 28, sz - 34, '#00e676'],
    [sx - 28, sz + 34, '#ffea00'], [sx + 28, sz + 34, '#2979ff'],
  ]) {
    b.cyl(0.16, 0.2, 8, fx, apronY + 4, fz, '#eceff1', 0, 0, 0, 8);
    b.box(2.4, 1.3, 0.12, fx + 1.2, apronY + 7.2, fz, col);
  }

  const spMesh = new THREE.Mesh(b.build(), m.vc);
  spMesh.receiveShadow = true;
  if (!G.lite) spMesh.castShadow = true;
  scene.add(spMesh);
  if (!glowB.empty) scene.add(new THREE.Mesh(glowB.build(), m.vcGlow));

  // Spawn a free stunt rocket car & dirtbike right at the Stunt Park entrance!
  G.vehicles.push(new Vehicle('rocket', sx + 20, sz + 14, -Math.PI * 0.75, { events: G.events }));
  G.vehicles.push(new Vehicle('dirtbike', sx + 20, sz + 8, -Math.PI * 0.75, { events: G.events }));

  // 8 Floating Golden Air Rings (along Stunt Park jumps + Harbor/Beach sky!)
  const ringGeo = new THREE.TorusGeometry(3.4, 0.36, 10, 24);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd54f });
  const ringCoords = [
    [sx - 8, apronY + 11.2, sz + 10, 0, 100],      // right off the Mega Ramp!
    [sx - 8, apronY + 9.0, sz + 26, 0, 150],       // second ring in Mega Ramp arc!
    [sx + 10, apronY + 8.8, sz - 6, 0, 100],       // off the North Launch Ramp!
    [sx - 8, apronY + 7.4, sz - 8, Math.PI / 2, 100], // off the West Kick Ramp!
    [sx - 22, platY + 2.6, sz + 24, 0, 75],        // over the Stunt Platform!
    [20, terrainH(20, 430) + 7.8, 430 + 14, Math.PI / 2, 100], // Sunny Beach ramp ring!
    [POI.airport ? POI.airport.x : -415, 14, -95, 0, 125],     // Airport sky ring (heli/ramp!)
    [POI.lighthouse ? POI.lighthouse.x : -55, (POI.lighthouse ? POI.lighthouse.y : 16) + 34, POI.lighthouse ? POI.lighthouse.z : -497, 0, 150], // Lighthouse sky ring!
  ];
  for (let i = 0; i < ringCoords.length; i++) {
    const [rx, ry, rz, ryaw, reward] = ringCoords[i];
    const mesh = new THREE.Mesh(ringGeo, ringMat.clone());
    mesh.position.set(rx, ry, rz);
    mesh.rotation.y = ryaw;
    scene.add(mesh);
    airRings.push({ id: i, x: rx, y: ry, z: rz, baseY: ry, yaw: ryaw, reward, mesh, cd: 0 });
  }
}

// =========================================================================
// 3. 10 HIDDEN TREASURE CHESTS AROUND THE ISLAND
// =========================================================================
function makeChestMesh() {
  const g = new THREE.Group();
  const baseB = new Builder();
  baseB.box(1.5, 0.72, 1.0, 0, 0.36, 0, '#6d4c41');
  baseB.box(1.58, 0.14, 1.08, 0, 0.1, 0, '#ffca28');
  baseB.box(1.58, 0.14, 1.08, 0, 0.66, 0, '#ffca28');
  baseB.box(0.24, 0.32, 0.12, 0, 0.62, 0.54, '#ffd740');
  // Gold coin pile inside (revealed when opened)
  baseB.box(1.26, 0.25, 0.76, 0, 0.68, 0, '#ffea00');
  const m = getMats();
  g.add(new THREE.Mesh(baseB.build(), m.vc));

  // Hinged lid group
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.72, -0.5);
  const lidB = new Builder();
  lidB.box(1.52, 0.34, 1.02, 0, 0.17, 0.5, '#795548');
  lidB.box(1.58, 0.12, 1.06, 0, 0.32, 0.5, '#ffca28');
  lidB.box(0.18, 0.36, 1.06, -0.5, 0.18, 0.5, '#ffca28');
  lidB.box(0.18, 0.36, 1.06, 0.5, 0.18, 0.5, '#ffca28');
  lidPivot.add(new THREE.Mesh(lidB.build(), m.vc));
  g.add(lidPivot);

  // Subtle golden glow sprite above unopened chests
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex('rgba(255,245,140,0.95)', 'rgba(255,193,7,0.4)'),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85,
  }));
  sp.position.set(0, 1.45, 0);
  sp.scale.set(2.8, 2.8, 1);
  g.add(sp);

  g.userData = { lid: lidPivot, glow: sp };
  return g;
}

function buildTreasureChests(scene) {
  if (!G.save.chests) G.save.chests = [];
  const lh = POI.lighthouse || { x: -55, z: -497, y: 16 };
  const cove = POI.rockyCove || { x: -79, z: -521, y: 1.5 };
  const sp = POI.stuntPark || SP;
  const pl = POI.plaza || { x: -50, z: 20 };
  const ferris = POI.ferris || { x: 150, z: 415, y: 3 };
  const summit = POI.summit || { x: 130, z: -210, y: 118 };
  const roof = POI.roofPad || { x: -10, z: 175, y: 40 };
  const dock = POI.dockOut ? { x: POI.dockOut.bx + POI.dockOut.ux * 52, z: POI.dockOut.bz + POI.dockOut.uz * 52 } : { x: 250, z: 320 };

  const spots = [
    { id: 'lighthouse_top', name: 'Lighthouse Lookout', x: lh.x - 1.8, z: lh.z + 1.8, y: lh.y + 24.7 },
    { id: 'rocky_cove', name: 'Rocky Cove Tidepools', x: cove.x + 2, z: cove.z + 2 },
    { id: 'stunt_park', name: 'Stunt Park Trophy Deck', x: sp.x - 22, z: sp.z + 27 },
    { id: 'fun_fair', name: 'Fun Fair Boardwalk', x: ferris.x + 14, z: ferris.z + 8 },
    { id: 'plaza_garden', name: 'Rush Town Plaza', x: pl.x - 16, z: pl.z - 26 },
    { id: 'skyscraper_roof', name: 'Downtown Roof Helipad', x: roof.x - 4.5, z: roof.z - 4.5, y: roof.y },
    { id: 'mount_rush', name: 'Mount Rush Overlook', x: summit.x + 6, z: summit.z + 6 },
    { id: 'harbor_pier', name: 'Harbor Pier End', x: dock.x, z: dock.z },
    { id: 'sunny_beach', name: 'Sunny Beach Sandbar', x: -62, z: 512 },
    { id: 'palm_isle', name: 'Palm Isle Lagoon', x: SMALL.x + 55, z: SMALL.z + 58 },
  ];

  for (const s of spots) {
    const y = s.y !== undefined ? s.y : Math.max(0.2, ground(s.x, s.z, 200));
    const mesh = makeChestMesh();
    mesh.position.set(s.x, y, s.z);
    const opened = G.save.chests.includes(s.id);
    if (opened) {
      mesh.userData.lid.rotation.x = -1.85;
      mesh.userData.glow.visible = false;
    }
    scene.add(mesh);
    chests.push({ id: s.id, name: s.name, x: s.x, y, z: s.z, mesh, opened });
  }
}

export function chestCount() {
  let got = 0;
  for (const c of chests) if (c.opened) got++;
  return { got, total: chests.length || 10 };
}

// =========================================================================
// 4. RICH STREETSCAPE, ROOFTOP DETAILS, HARBOR BUOYS & BEACH LIFE
// =========================================================================
function buildStreetAndRoofDetails(scene) {
  const b = new Builder();
  const glowB = new Builder();
  const lite = G.lite;
  const m = getMats();
  const RY = TOWN_Y + 0.06;
  const SY = TOWN_Y + 0.28;

  // A. Crosswalks already provided by world.js (no duplicate geometry)

  // B. Street Signs & Red Stop Signs at town corners
  for (let i = 0; i < TX.length; i++) {
    for (let j = 0; j < TZ.length; j++) {
      if (lite && (i + j) % 2 === 1) continue;
      const sx = TX[i] + ROAD_HW + 1.35, sz = TZ[j] + ROAD_HW + 1.35;
      // Pole
      b.cyl(0.08, 0.09, 3.1, sx, SY + 1.55, sz, '#90a4ae', 0, 0, 0, 6);
      // Red stop sign octagon
      b.cyl(0.45, 0.45, 0.08, sx, SY + 2.55, sz + 0.08, '#e53935', Math.PI / 2, 0, 0, 8);
      // Green street name blades at top
      b.box(1.25, 0.24, 0.08, sx, SY + 3.02, sz, '#2e7d32');
      b.box(0.08, 0.24, 1.25, sx, SY + 3.24, sz, '#1b5e20');
    }
  }

  // C. Bus Stop Shelters with Benches along main town avenues
  const busStops = [
    [TX[1] + ROAD_HW + 2.3, (TZ[1] + TZ[2]) / 2, 0],
    [TX[3] - ROAD_HW - 2.3, (TZ[2] + TZ[3]) / 2, Math.PI],
    [TX[4] + ROAD_HW + 2.3, (TZ[0] + TZ[1]) / 2, 0],
    [(TX[2] + TX[3]) / 2, TZ[3] + ROAD_HW + 2.3, Math.PI / 2],
  ];
  for (const [bx, bz, yaw] of busStops) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const pt = (u, v) => [bx + c * u - s * v, bz + s * u + c * v];
    const [p1x, p1z] = pt(-1.6, -0.6), [p2x, p2z] = pt(1.6, -0.6);
    b.box(0.14, 2.5, 0.14, p1x, SY + 1.25, p1z, '#37474f', 0, yaw, 0);
    b.box(0.14, 2.5, 0.14, p2x, SY + 1.25, p2z, '#37474f', 0, yaw, 0);
    b.box(3.8, 0.16, 1.7, bx, SY + 2.55, bz, '#0288d1', 0, yaw, 0);
    // Bench inside shelter
    b.box(2.6, 0.12, 0.55, bx, SY + 0.55, bz, '#8d6e63', 0, yaw, 0);
    // Glowing blue bus stop route sign
    glowB.box(0.65, 1.0, 0.16, p2x, SY + 1.85, p2z, '#29b6f6', 0, yaw, 0);
  }

  // D. Café Patio Tables with Colorful Umbrellas & Flowerbeds outside downtown shops/plaza
  const umbCols = ['#e53935', '#fb8c00', '#00acc1', '#8e24aa', '#43a047', '#fdd835'];
  let cafeCount = 0;
  for (const L of lots) {
    if (cafeCount >= (lite ? 6 : 12)) break;
    if (L.h > 18) continue;
    const cx = (L.x0 + L.x1) / 2, cz = L.z1 + 2.6;
    if (isRoad(cx, cz, 1)) continue;
    cafeCount++;
    for (const dx of [-2.4, 2.4]) {
      const tx = cx + dx, tz = cz;
      // Round table + stem + umbrella canopy
      b.cyl(0.68, 0.68, 0.09, tx, SY + 0.82, tz, '#fafafa', 0, 0, 0, 8);
      b.cyl(0.08, 0.08, 2.35, tx, SY + 1.2, tz, '#546e7a', 0, 0, 0, 6);
      b.cyl(0.15, 1.45, 0.55, tx, SY + 2.45, tz, pk(umbCols), 0, 0, 0, 8);
      // Two little chairs
      b.box(0.45, 0.45, 0.45, tx - 0.8, SY + 0.25, tz, '#5d4037');
      b.box(0.45, 0.45, 0.45, tx + 0.8, SY + 0.25, tz, '#5d4037');
    }
    // Planter box with bright flowers
    b.box(2.2, 0.45, 0.7, cx, SY + 0.22, cz - 0.5, '#795548');
    b.box(2.0, 0.25, 0.55, cx, SY + 0.52, cz - 0.5, '#43a047');
    b.sphere(0.18, cx - 0.6, SY + 0.7, cz - 0.5, '#ff4081', 1, 0.8, 1, 5);
    b.sphere(0.18, cx, SY + 0.72, cz - 0.5, '#ffeb3b', 1, 0.8, 1, 5);
    b.sphere(0.18, cx + 0.6, SY + 0.7, cz - 0.5, '#ff7043', 1, 0.8, 1, 5);
  }

  // E. Rooftop Details: Water Towers, AC Banks, Antennas + Glowing Neon Downtown Signs
  const neonPalette = ['#00e5ff', '#ff4081', '#ffea00', '#69f0ae', '#ff6e40', '#b388ff'];
  const antPts = [];
  for (let i = 0; i < lots.length; i++) {
    const L = lots[i];
    const top = L.y0 + L.h, cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
    const w = L.x1 - L.x0, d = L.z1 - L.z0;
    if (w < 8 || d < 8) continue;
    // Wooden rooftop water tower on select brick mid-rises
    if (i % (lite ? 5 : 3) === 0 && L.h < 28) {
      const wx = cx - w * 0.22, wz = cz - d * 0.22;
      b.cyl(1.3, 1.35, 2.4, wx, top + 2.4, wz, '#8d6e63', 0, 0, 0, 10);
      b.cyl(0.1, 1.5, 0.9, wx, top + 4.05, wz, '#5d4037', 0, 0, 0, 10);
      for (const [ox, oz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
        b.box(0.18, 1.3, 0.18, wx + ox, top + 0.65, wz + oz, '#455a64');
      }
    }
    // Rooftop AC units
    if (!lite || i % 2 === 0) {
      b.box(2.2, 1.1, 1.6, cx + w * 0.2, top + 0.55, cz + d * 0.15, '#cfd8dc');
      b.box(1.9, 0.15, 1.3, cx + w * 0.2, top + 1.15, cz + d * 0.15, '#607d8b');
    }
    // Glowing Neon Shop / Rooftop Bar Signs on downtown buildings
    if (i % (lite ? 4 : 2) === 0) {
      const nc = neonPalette[i % neonPalette.length];
      glowB.box(Math.min(w * 0.65, 8.5), 0.55, 0.28, cx, top + 0.5, L.z1 + 0.18, nc);
      glowB.box(Math.min(w * 0.45, 5.5), 0.35, 0.24, cx, L.y0 + 3.8, L.z1 + 0.22, nc);
    }
  }
  // Tall communication antennas on skyscrapers with blinking red aviation beacons
  for (const sb of skyBoxes) {
    const cx = (sb.x0 + sb.x1) / 2, cz = (sb.z0 + sb.z1) / 2, top = sb.y1;
    b.cyl(0.08, 0.22, 11, cx + 2, top + 5.5, cz - 2, '#eceff1', 0, 0, 0, 6);
    antPts.push([cx + 2, top + 11.2, cz - 2]);
  }
  if (antPts.length) {
    const ag = new THREE.SphereGeometry(0.45, 6, 6);
    const am = new THREE.MeshBasicMaterial({ color: 0xff1744 });
    antennaDots = new THREE.InstancedMesh(ag, am, antPts.length);
    antPts.forEach((p, i) => {
      M4.makeTranslation(p[0], p[1], p[2]);
      antennaDots.setMatrixAt(i, M4);
    });
    antennaDots.instanceMatrix.needsUpdate = true;
    scene.add(antennaDots);
  }

  // F. Sunny Beach Towels & Umbrellas (colorful seaside life)
  for (let i = 0; i < (lite ? 10 : 18); i++) {
    const bx = -115 + i * 11 + rg(-2, 2);
    const bz = 485 + rg(-12, 18);
    const by = terrainH(bx, bz);
    if (by < 0.8 || by > 5.5) continue;
    const col = pk(umbCols);
    // Beach towel
    b.box(1.3, 0.06, 2.3, bx, by + 0.05, bz, col, 0, rg(-0.3, 0.3), 0);
    // Beach umbrella beside towel
    b.cyl(0.06, 0.06, 2.2, bx + 1.1, by + 1.1, bz - 0.5, '#eceff1', 0, 0, 0.12, 6);
    b.cyl(0.15, 1.5, 0.5, bx + 0.98, by + 2.2, bz - 0.5, pk(umbCols), 0, 0, 0.12, 8);
  }

  const detMesh = new THREE.Mesh(b.build(), m.vc);
  detMesh.receiveShadow = true;
  scene.add(detMesh);
  if (!glowB.empty) scene.add(new THREE.Mesh(glowB.build(), m.vcGlow));

  // G. Bobbing Harbor Buoys (single InstancedMesh animated gently on ocean waves)
  const dock = POI.dockOut;
  if (dock) {
    const buoyB = new Builder();
    buoyB.cyl(0.65, 0.85, 0.7, 0, 0.1, 0, '#ff3d00', 0, 0, 0, 10);
    buoyB.cyl(0.12, 0.18, 1.4, 0, 1.0, 0, '#ffffff', 0, 0, 0, 8);
    buoyB.sphere(0.24, 0, 1.75, 0, '#ffea00', 1, 1, 1, 6);
    const bGeo = buoyB.build();
    const bMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (let k = 0; k < 8; k++) {
      const dist = 36 + k * 24;
      const side = (k % 2 === 0 ? 1 : -1) * (18 + (k % 3) * 8);
      const bx = dock.bx + dock.ux * dist + dock.vx * side;
      const bz = dock.bz + dock.uz * dist + dock.vz * side;
      if (terrainH(bx, bz) < -0.5) buoys.push({ x: bx, z: bz, phase: k * 1.1 });
    }
    if (buoys.length) {
      buoyMesh = new THREE.InstancedMesh(bGeo, bMat, buoys.length);
      scene.add(buoyMesh);
    }
  }
}


// =========================================================================
// 4b. GRAND CITY AVENUE VISUALS (Jackson's Reference Style: Towering Cumulus Clouds,
//     Lush Rows of Leafy Green Street Trees, Hanging Traffic Lights & Streetlamp Banners)
// =========================================================================
let cumulusClouds = null;
function buildGrandAvenueVisuals(scene) {
  const lite = G.lite;
  const m = getMats();
  const SY = TOWN_Y + 0.28;

  // 1. Towering Puffy Sunlit White Cumulus Clouds rising behind the skyline (1 draw call!)
  const cb = new Builder();
  const cloudCenters = [
    [-160, 120, -480, 1.35], [40, 140, -520, 1.5], [240, 115, -460, 1.25],
    [460, 130, -180, 1.4], [520, 125, 180, 1.3], [320, 135, 520, 1.45],
    [-40, 145, 580, 1.6], [-340, 130, 480, 1.4], [-520, 120, 140, 1.3],
    [-480, 135, -240, 1.35],
  ];
  for (let i = 0; i < cloudCenters.length; i++) {
    if (lite && i % 2 === 1) continue;
    const [cx, cy, cz, sc] = cloudCenters[i];
    // Layered cumulus bank: warm cream base + bright white towering puffs
    cb.sphere(36 * sc, cx, cy, cz, '#f3f6fb', 1.7, 0.72, 1.15, 8);
    cb.sphere(30 * sc, cx - 34 * sc, cy + 8 * sc, cz + 10 * sc, '#ffffff', 1.35, 0.85, 1.05, 8);
    cb.sphere(32 * sc, cx + 32 * sc, cy + 12 * sc, cz - 8 * sc, '#ffffff', 1.35, 0.9, 1.05, 8);
    cb.sphere(28 * sc, cx + 6 * sc, cy + 28 * sc, cz, '#ffffff', 1.15, 1.05, 1.0, 8);
    cb.sphere(22 * sc, cx - 18 * sc, cy + 24 * sc, cz + 6 * sc, '#fffdf8', 1.1, 0.95, 0.95, 7);
    cb.sphere(24 * sc, cx + 22 * sc, cy - 8 * sc, cz + 12 * sc, '#e5edf7', 1.5, 0.55, 1.1, 7);
  }
  cumulusClouds = new THREE.Mesh(cb.build(), new THREE.MeshLambertMaterial({
    vertexColors: true, emissive: new THREE.Color(0xfffaf0), emissiveIntensity: 0.42, fog: false,
  }));
  scene.add(cumulusClouds);

  // 2. Lush Rows of Leafy Green Street Trees lining BOTH sides of the main downtown avenues
  //    (2 InstancedMeshes total: trunks + multi-puff sunlit green crowns)
  const treeSpots = [];
  const mainAves = [TX[2], TX[3], TX[4]]; // -90, -10 (Downtown grand avenue), 70
  for (const ax of mainAves) {
    const step = lite ? 24 : 16;
    for (let z = TZ[0] + 14; z <= TZ[4] - 14; z += step) {
      // Keep clear of cross-streets
      if (TZ.some(iz => Math.abs(z - iz) < ROAD_HW + 5.5)) continue;
      for (const side of [-1, 1]) {
        const tx = ax + side * (ROAD_HW + 2.35);
        treeSpots.push({ x: tx, z, sc: 0.88 + rn() * 0.3, rot: rn() * Math.PI * 2 });
      }
    }
  }
  if (treeSpots.length) {
    const trunkB = new Builder();
    trunkB.cyl(0.2, 0.3, 3.2, 0, 1.6, 0, '#6d4c41', 0, 0, 0, 7);
    trunkB.box(1.15, 0.16, 1.15, 0, 0.08, 0, '#78909c'); // street tree planter grate
    const crownB = new Builder();
    const cs = lite ? 5 : 8;
    crownB.sphere(1.85, 0, 4.1, 0, '#43a047', 1.12, 0.92, 1.12, cs);
    crownB.sphere(1.45, 0.95, 3.85, 0.55, '#5cb85c', 1.0, 0.9, 1.0, cs);
    crownB.sphere(1.4, -0.9, 3.9, -0.5, '#66bb6a', 1.0, 0.9, 1.0, cs);
    if (!lite) {
      crownB.sphere(1.3, 0.1, 5.15, 0.1, '#7cb342', 1.05, 0.85, 1.05, 7);
      crownB.sphere(1.25, -0.45, 3.6, 0.85, '#388e3c', 1.0, 0.85, 1.0, 7);
    }

    const trunkIM = new THREE.InstancedMesh(trunkB.build(), m.vc, treeSpots.length);
    const crownIM = new THREE.InstancedMesh(crownB.build(), m.vc, treeSpots.length);
    if (!lite) { trunkIM.castShadow = true; crownIM.castShadow = true; }
    crownIM.receiveShadow = true;

    treeSpots.forEach((ts, idx) => {
      V.set(ts.x, SY, ts.z);
      E.set(0, ts.rot, 0);
      Q.setFromEuler(E);
      S.setScalar(ts.sc);
      M4.compose(V, Q, S);
      trunkIM.setMatrixAt(idx, M4);
      crownIM.setMatrixAt(idx, M4);
    });
    trunkIM.instanceMatrix.needsUpdate = true;
    crownIM.instanceMatrix.needsUpdate = true;
    scene.add(trunkIM, crownIM);
  }

  // 3. Hanging Overhead Traffic Lights & Streetlamp Poles with Vertical City Banners
  const sb = new Builder();
  const sg = new Builder();
  // Overhead cantilevered traffic signals at main downtown intersections
  for (const ix of [TX[2], TX[3], TX[4]]) {
    for (const iz of [TZ[1], TZ[2], TZ[3]]) {
      const px = ix + ROAD_HW + 1.5, pz = iz + ROAD_HW + 1.5;
      // Tall steel mast & horizontal overhead arm spanning half the avenue
      sb.cyl(0.14, 0.18, 7.2, px, SY + 3.6, pz, '#455a64', 0, 0, 0, 8);
      sb.box(ROAD_HW + 2.2, 0.18, 0.18, px - (ROAD_HW + 2.2) / 2, SY + 6.9, pz, '#546e7a');
      // Hanging traffic light housing over the lane
      const lx = ix + 1.8;
      sb.box(0.55, 1.35, 0.42, lx, SY + 6.1, pz, '#263238');
      sg.sphere(0.14, lx, SY + 6.48, pz + 0.22, '#ff1744', 1, 1, 0.4, 6);
      sg.sphere(0.14, lx, SY + 6.1, pz + 0.22, '#ffea00', 1, 1, 0.4, 6);
      sg.sphere(0.14, lx, SY + 5.72, pz + 0.22, '#00e676', 1, 1, 0.4, 6);
      sg.sphere(0.14, lx, SY + 6.48, pz - 0.22, '#ff1744', 1, 1, 0.4, 6);
      sg.sphere(0.14, lx, SY + 5.72, pz - 0.22, '#00e676', 1, 1, 0.4, 6);
    }
  }
  // Streetlamp poles with crisp vertical city banners along the grand downtown avenue (TX[3] = -10 and TX[2] = -90)
  const bannerCols = ['#1976d2', '#00acc1', '#ff8f00', '#2e7d32'];
  let bIdx = 0;
  for (const ax of [TX[2], TX[3]]) {
    for (let z = TZ[0] + 22; z <= TZ[4] - 22; z += (lite ? 36 : 24)) {
      if (TZ.some(iz => Math.abs(z - iz) < ROAD_HW + 6)) continue;
      for (const side of [-1, 1]) {
        const px = ax + side * (ROAD_HW + 1.15);
        sb.cyl(0.09, 0.13, 6.8, px, SY + 3.4, z, '#37474f', 0, 0, 0, 7);
        // Lamp arm & warm globe
        sb.box(1.3, 0.1, 0.1, px - side * 0.65, SY + 6.75, z, '#455a64');
        sg.sphere(0.26, px - side * 1.25, SY + 6.62, z, '#fff8e1', 1, 0.7, 1, 6);
        // Vertical city banner mounted to the pole
        const bc = bannerCols[bIdx++ % bannerCols.length];
        sb.box(0.85, 0.06, 0.06, px - side * 0.48, SY + 5.35, z, '#90a4ae');
        sb.box(0.85, 0.06, 0.06, px - side * 0.48, SY + 3.65, z, '#90a4ae');
        sb.box(0.75, 1.65, 0.05, px - side * 0.48, SY + 4.5, z, bc);
        sb.box(0.55, 0.25, 0.07, px - side * 0.48, SY + 4.7, z, '#ffeb3b');
      }
    }
  }
  const stMesh = new THREE.Mesh(sb.build(), m.vc);
  if (!lite) stMesh.castShadow = true;
  scene.add(stMesh);
  if (!sg.empty) scene.add(new THREE.Mesh(sg.build(), m.vcGlow));

  // Spawn 2 classic Yellow Taxis along the grand downtown avenue so it always feels iconic!
  G.vehicles.push(new Vehicle('taxi', TX[3] - 3.5, 148, 0, { events: G.events }));
  G.vehicles.push(new Vehicle('taxi', TX[3] + 3.5, 178, Math.PI, { events: G.events }));
}

// =========================================================================
// 5. VEHICLE TURBO EXHAUST FLAMES & WORKING HEADLIGHTS / TAIL LIGHTS
// =========================================================================
function initVehicleFX(scene) {
  // Blue turbo exhaust flame cones (reused on whichever car/bike player drives)
  turboGroup = new THREE.Group();
  turboGroup.visible = false;
  const fGeo = new THREE.ConeGeometry(0.24, 1.65, 8);
  fGeo.rotateX(-Math.PI / 2);
  fGeo.translate(0, 0, -0.85);
  const fMatOuter = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const fMatInner = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const sx of [-0.45, 0.45]) {
    const outer = new THREE.Mesh(fGeo, fMatOuter);
    const inner = new THREE.Mesh(fGeo, fMatInner);
    inner.scale.set(0.5, 0.5, 0.65);
    outer.add(inner);
    outer.position.set(sx, 0.42, 0);
    turboGroup.add(outer);
    turboFlames.push(outer);
  }
  scene.add(turboGroup);

  // Working player vehicle headlights (warm emissive lenses + soft ground glow) & red tail lights
  carLights = new THREE.Group();
  carLights.visible = false;
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff9c4 });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xff1744 });
  const hlGeo = new THREE.BoxGeometry(0.38, 0.2, 0.12);
  const tlGeo = new THREE.BoxGeometry(0.42, 0.18, 0.12);
  const hlL = new THREE.Mesh(hlGeo, hlMat), hlR = new THREE.Mesh(hlGeo, hlMat);
  const tlL = new THREE.Mesh(tlGeo, tlMat), tlR = new THREE.Mesh(tlGeo, tlMat);
  // Soft forward headlight beam cone on the ground at dusk/night
  const coneGeo = new THREE.ConeGeometry(3.2, 16, 12, 1, true);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, 8);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff3b0, transparent: true, opacity: 0.16, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const beamCone = new THREE.Mesh(coneGeo, coneMat);
  beamCone.position.set(0, 0.55, 1.8);
  carLights.add(hlL, hlR, tlL, tlR, beamCone);
  carLights.userData = { hlL, hlR, tlL, tlR, beamCone, tlMat };
  scene.add(carLights);
}

// =========================================================================
// 6. DYNAMIC LIVE ISLAND EVENTS (with tall golden sky beacon!)
// =========================================================================
function clearLiveEvent() {
  if (!liveEvent) return;
  if (liveEvent.group && eventGroup) eventGroup.remove(liveEvent.group);
  liveEvent = null;
}

function makeSkyBeacon(colorHex = 0xffd740) {
  const g = new THREE.Group();
  const beamGeo = new THREE.CylinderGeometry(1.1, 2.2, 170, 12, 1, true);
  beamGeo.translate(0, 85, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: colorHex, transparent: true, opacity: 0.24, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
  });
  g.add(new THREE.Mesh(beamGeo, beamMat));
  const ringGeo = new THREE.TorusGeometry(2.6, 0.22, 8, 20);
  ringGeo.rotateX(Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: colorHex }));
  ring.position.y = 0.6;
  g.add(ring);
  g.userData.ring = ring;
  return g;
}

export function triggerNextEvent() {
  clearLiveEvent();
  if (!eventGroup) return null;
  const kind = ['supply', 'rings', 'photo'][eventOrder % 3];
  eventOrder++;

  const grp = new THREE.Group();
  eventGroup.add(grp);

  if (kind === 'supply') {
    const spots = [
      { name: 'Rush Town Plaza', x: POI.plaza.x + 12, z: POI.plaza.z - 8 },
      { name: 'Sunny Beach', x: -40, z: 485 },
      { name: 'Stunt Park', x: SP.x + 8, z: SP.z + 6 },
      { name: 'Airport Runway', x: -415, z: -40 },
      { name: 'Fun Fair', x: 138, z: 405 },
    ];
    const spot = spots[eventOrder % spots.length];
    const gy = Math.max(0.5, ground(spot.x, spot.z, 200));
    const beacon = makeSkyBeacon(0xffd740);
    beacon.position.set(spot.x, gy, spot.z);
    grp.add(beacon);

    // Golden parachute supply crate
    const crate = new THREE.Group();
    const cb = new Builder();
    cb.box(1.9, 1.9, 1.9, 0, 0.95, 0, '#ffca28');
    cb.box(2.05, 0.3, 2.05, 0, 0.95, 0, '#ff6f00');
    cb.box(0.3, 2.05, 2.05, 0, 0.95, 0, '#ff6f00');
    crate.add(new THREE.Mesh(cb.build(), getMats().vc));
    // Parachute canopy above crate while descending
    const chute = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0xff5252, side: THREE.DoubleSide })
    );
    chute.position.y = 4.2;
    crate.add(chute);
    crate.position.set(spot.x, gy + 38, spot.z);
    grp.add(crate);

    liveEvent = {
      kind: 'supply', title: 'Golden Supply Drop!', loc: spot.name,
      x: spot.x, z: spot.z, y: gy, group: grp, beacon, crate, chute,
      dropY: gy + 38, timer: 75, reward: 250,
    };
    sfx.event();
    if (G.ui) G.ui.toast(`🪂 Live Event: Golden Supply Drop at ${spot.name}! Follow the golden sky beam!`);
  } else if (kind === 'rings') {
    // 6 glowing checkpoints along a clear Rush Town avenue
    const pts = [
      { x: TX[2], z: TZ[0] + 15 }, { x: TX[2], z: TZ[1] },
      { x: TX[2], z: TZ[2] }, { x: TX[3], z: TZ[2] },
      { x: TX[3], z: TZ[3] }, { x: TX[3], z: TZ[4] - 10 },
    ];
    const cpMeshes = [];
    const ringGeo = new THREE.TorusGeometry(3.2, 0.3, 8, 20);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const py = ground(p.x, p.z, 50) + 2.4;
      const msh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: i === 0 ? 0x00e5ff : 0xffd740 }));
      msh.position.set(p.x, py, p.z);
      msh.visible = (i === 0);
      grp.add(msh);
      cpMeshes.push(msh);
    }
    const beacon = makeSkyBeacon(0x00e5ff);
    beacon.position.set(pts[0].x, ground(pts[0].x, pts[0].z, 50), pts[0].z);
    grp.add(beacon);

    liveEvent = {
      kind: 'rings', title: 'Street Ring Rush!', loc: 'Rush Town',
      x: pts[0].x, z: pts[0].z, y: TOWN_Y, group: grp, beacon,
      pts, cpMeshes, idx: 0, timer: 60, reward: 300,
    };
    sfx.event();
    if (G.ui) G.ui.toast('🏁 Live Event: Street Ring Rush! Hit 6 glowing rings in Rush Town for $300!');
  } else {
    const spots = [
      { name: 'Coastal Lighthouse', x: POI.lighthouse.x + 6, z: POI.lighthouse.z + 8 },
      { name: 'Mount Rush Summit', x: POI.summit.x - 4, z: POI.summit.z + 4 },
      { name: 'Stunt Park', x: SP.x + 12, z: SP.z },
      { name: 'Fun Fair Ferris Wheel', x: POI.ferris.x, z: POI.ferris.z + 16 },
      { name: 'Palm Isle Beach', x: SMALL.x - 20, z: SMALL.z + 30 },
    ];
    const spot = spots[eventOrder % spots.length];
    const gy = Math.max(0.5, ground(spot.x, spot.z, 200));
    const beacon = makeSkyBeacon(0x69f0ae);
    beacon.position.set(spot.x, gy, spot.z);
    grp.add(beacon);

    liveEvent = {
      kind: 'photo', title: 'Island Sightseeing Spot!', loc: spot.name,
      x: spot.x, z: spot.z, y: gy, group: grp, beacon,
      timer: 80, reward: 175,
    };
    sfx.event();
    if (G.ui) G.ui.toast(`📸 Live Event: Visit ${spot.name} (green sky beam) for a $175 sightseeing bonus!`);
  }
  return liveEvent;
}

// =========================================================================
// 7. INTERACTIVE PROMPTS (LIGHTHOUSE LOOKOUT CLIMB)
// =========================================================================
export function v8Prompt() {
  const p = G.player;
  if (!p || p.inVehicle || G.indoor) return null;
  if (POI.lighthouseDoor) {
    const d = Math.hypot(p.pos.x - POI.lighthouseDoor.x, p.pos.z - POI.lighthouseDoor.z);
    if (d < 4.0 && Math.abs(p.pos.y - POI.lighthouseDoor.y) < 3.0) {
      return G.isTouch ? 'Tap Hop in to climb to Lighthouse Lookout 🗼' : 'Press E to climb to Lighthouse Lookout 🗼';
    }
  }
  if (POI.lighthouseDeck) {
    const d = Math.hypot(p.pos.x - POI.lighthouseDeck.x, p.pos.z - POI.lighthouseDeck.z);
    if (d < 3.6 && Math.abs(p.pos.y - POI.lighthouseDeck.y) < 2.5) {
      return G.isTouch ? 'Tap Hop in to return to Rocky Cove 🌊' : 'Press E to return to Rocky Cove 🌊';
    }
  }
  return null;
}

export function v8Use() {
  const p = G.player;
  if (!p || p.inVehicle || G.indoor) return false;
  if (POI.lighthouseDoor) {
    const d = Math.hypot(p.pos.x - POI.lighthouseDoor.x, p.pos.z - POI.lighthouseDoor.z);
    if (d < 4.0 && Math.abs(p.pos.y - POI.lighthouseDoor.y) < 3.0) {
      p.teleport(POI.lighthouseDeck.x, POI.lighthouseDeck.z, POI.lighthouseDeck.y);
      sfx.door();
      if (G.ui) G.ui.toast('🗼 Welcome to the Lighthouse Lookout Deck!');
      return true;
    }
  }
  if (POI.lighthouseDeck) {
    const d = Math.hypot(p.pos.x - POI.lighthouseDeck.x, p.pos.z - POI.lighthouseDeck.z);
    if (d < 3.6 && Math.abs(p.pos.y - POI.lighthouseDeck.y) < 2.5) {
      p.teleport(POI.lighthouseDoor.x, POI.lighthouseDoor.z + 1.2, POI.lighthouseDoor.y);
      sfx.door();
      return true;
    }
  }
  return false;
}

export function v8MapData() {
  return {
    chests,
    event: liveEvent ? { x: liveEvent.x, z: liveEvent.z, kind: liveEvent.kind, title: liveEvent.title } : null,
    stuntPark: POI.stuntPark,
    lighthouse: POI.lighthouse,
  };
}

// =========================================================================
// 8. INIT & PER-FRAME UPDATE
// =========================================================================
export function initV8(scene) {
  eventGroup = new THREE.Group();
  scene.add(eventGroup);
  buildLighthouseCove(scene);
  buildStuntPark(scene);
  buildTreasureChests(scene);
  buildStreetAndRoofDetails(scene);
  buildGrandAvenueVisuals(scene);
  initVehicleFX(scene);

  // Expose verification hooks
  window.__v8 = {
    chests,
    airRings,
    boostPads,
    buoys,
    get liveEvent() { return liveEvent; },
    triggerNextEvent,
    chestCount,
    stuntPark: POI.stuntPark,
    lighthouseDoor: POI.lighthouseDoor,
    lighthouseDeck: POI.lighthouseDeck,
    rockyCove: POI.rockyCove,
    v8Use,
  };
}

export function updateV8(dt, camPos) {
  const t = G.time;
  const p = G.player;
  if (!p) return;
  const px = p.pos.x, py = p.pos.y, pz = p.pos.z;

  // 0. Towering cumulus clouds tint smoothly with day/golden-hour/night
  if (cumulusClouds) {
    const day = 1 - G.night, rn = G.rain || 0, gold = G.gold || 0;
    cumulusClouds.material.color.setRGB(lerp(0.22, 1, day), lerp(0.25, 1, day), lerp(0.38, 1, day));
    cumulusClouds.material.emissive.setRGB(1, lerp(0.95, 0.85, gold), lerp(0.92, 0.72, gold));
    cumulusClouds.material.emissiveIntensity = (0.08 + 0.36 * day) * (1 - 0.65 * rn);
    cumulusClouds.position.set(camPos.x * 0.45, 0, camPos.z * 0.45);
  }
  // 1. Lighthouse halo & cove campfire embers
  if (lighthouseHalo) {
    const vis = Math.max(G.night * 0.9, (G.gold || 0) * 0.55, 0.25);
    lighthouseHalo.material.opacity = vis * (0.85 + 0.15 * Math.sin(t * 4));
  }
  if (coveFirePos && Math.hypot(px - coveFirePos.x, pz - coveFirePos.z) < 60) {
    coveFireT += dt;
    if (coveFireT > 0.18) {
      coveFireT = 0;
      emit(coveFirePos.x + rg(-0.2, 0.2), coveFirePos.y, coveFirePos.z + rg(-0.2, 0.2),
        rg(-0.4, 0.4), rg(1.4, 2.5), rg(-0.4, 0.4), 1, 0.55, 0.15, 0.85, 0.35, 0.9, 0.2, -0.1);
    }
  }

  // 2. Bobbing harbor buoys
  if (buoyMesh && buoys.length) {
    for (let i = 0; i < buoys.length; i++) {
      const b = buoys[i];
      const wy = waveH(b.x, b.z, t);
      V.set(b.x, wy - 0.05, b.z);
      E.set(Math.sin(t * 1.6 + b.phase) * 0.16, b.phase, Math.cos(t * 1.3 + b.phase) * 0.16);
      Q.setFromEuler(E);
      S.set(1, 1, 1);
      M4.compose(V, Q, S);
      buoyMesh.setMatrixAt(i, M4);
    }
    buoyMesh.instanceMatrix.needsUpdate = true;
  }

  // 3. Blinking skyscraper antenna dots
  if (antennaDots) {
    antennaDots.visible = Math.sin(t * 4.5) > -0.2;
  }

  // 4. Stunt Park boost pads
  if (p.inVehicle && p.vehicle.type !== 'heli' && p.vehicle.type !== 'boat') {
    const v = p.vehicle;
    for (const bp of boostPads) {
      if (bp.cd > 0) { bp.cd -= dt; continue; }
      if (Math.hypot(v.pos.x - bp.x, v.pos.z - bp.z) < bp.r && Math.abs(v.pos.y - bp.y) < 3.5) {
        bp.cd = 2.0;
        const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
        v.vel.x += fx * 14;
        v.vel.z += fz * 14;
        v.nitro = 1;
        sfx.boost();
        burst(v.pos.x, v.pos.y + 0.5, v.pos.z, 12, 0.1, 0.9, 1, 6, 3, 0.65);
        if (G.ui) G.ui.toast('⚡ BOOST PAD! Turbo refilled!');
      }
    }
  }

  // 5. Floating Golden Air Rings + combo streaks
  if (ringComboT > 0) {
    ringComboT -= dt;
    if (ringComboT <= 0) ringCombo = 0;
  }
  for (const r of airRings) {
    if (r.cd > 0) {
      r.cd -= dt;
      if (r.cd <= 0) r.mesh.visible = true;
      continue;
    }
    r.mesh.position.y = r.baseY + Math.sin(t * 2.2 + r.id) * 0.45;
    r.mesh.rotation.y = r.yaw + t * 0.9;
    const d = Math.hypot(px - r.x, py + 1 - r.mesh.position.y, pz - r.z);
    if (d < 4.5) {
      r.cd = 15;
      r.mesh.visible = false;
      ringCombo = Math.min(4, ringCombo + 1);
      ringComboT = 10;
      const bonus = Math.min(150, r.reward + (ringCombo - 1) * 25);
      G.money += bonus;
      saveGame();
      sfx.ring();
      burst(r.x, r.mesh.position.y, r.z, G.lite ? 14 : 26, 1, 0.85, 0.2, 8, 5, 0.75);
      if (G.ui) {
        G.ui.moneyPop(bonus);
        G.ui.big(ringCombo > 1 ? `STUNT RING x${ringCombo}!` : 'BIG AIR RING!', `+$${bonus}`);
      }
    }
  }

  // 6. 10 Hidden Treasure Chests
  for (const c of chests) {
    if (c.opened) continue;
    c.mesh.userData.glow.scale.setScalar(2.6 + Math.sin(t * 3.5 + c.x) * 0.35);
    const d = Math.hypot(px - c.x, pz - c.z);
    if (d < 4.4 && Math.abs(py - c.y) < 3.5) {
      c.opened = true;
      c.mesh.userData.lid.rotation.x = -1.85;
      c.mesh.userData.glow.visible = false;
      if (!G.save.chests.includes(c.id)) G.save.chests.push(c.id);
      G.money += 150;
      saveGame(true);
      sfx.chest();
      burst(c.x, c.y + 1.0, c.z, G.lite ? 16 : 30, 1, 0.85, 0.15, 7, 5.5, 0.7);
      const cnt = chestCount();
      if (G.ui) {
        G.ui.moneyPop(150);
        G.ui.big('TREASURE CHEST!', `${c.name} · +$150 (${cnt.got}/${cnt.total})`);
      }
    }
  }

  // 7. Dynamic Live Island Events
  if (!liveEvent) {
    if (!G.mission && !G.indoor) {
      eventCooldown -= dt;
      if (eventCooldown <= 0) {
        eventCooldown = 95;
        triggerNextEvent();
      }
    }
  } else {
    liveEvent.timer -= dt;
    if (liveEvent.beacon && liveEvent.beacon.userData.ring) {
      liveEvent.beacon.userData.ring.rotation.z = t * 2.2;
      const sc = 1 + Math.sin(t * 4) * 0.12;
      liveEvent.beacon.userData.ring.scale.set(sc, sc, 1);
    }
    if (liveEvent.kind === 'supply') {
      if (liveEvent.dropY > liveEvent.y) {
        liveEvent.dropY = Math.max(liveEvent.y, liveEvent.dropY - dt * 7.5);
        liveEvent.crate.position.y = liveEvent.dropY;
        liveEvent.crate.rotation.y = t * 0.7;
        if (liveEvent.dropY <= liveEvent.y + 0.1) liveEvent.chute.visible = false;
      }
      if (Math.hypot(px - liveEvent.x, pz - liveEvent.z) < 5.2 && Math.abs(py - liveEvent.y) < 5) {
        G.money += liveEvent.reward;
        saveGame(true);
        sfx.chest();
        burst(liveEvent.x, liveEvent.y + 1.2, liveEvent.z, 22, 1, 0.85, 0.2, 8, 6, 0.8);
        if (G.ui) {
          G.ui.moneyPop(liveEvent.reward);
          G.ui.big('SUPPLY DROP OPENED!', `+$${liveEvent.reward}`);
        }
        clearLiveEvent();
        eventCooldown = 85;
      }
    } else if (liveEvent.kind === 'rings') {
      const cp = liveEvent.pts[liveEvent.idx];
      const msh = liveEvent.cpMeshes[liveEvent.idx];
      if (msh) msh.rotation.y = t * 1.8;
      if (Math.hypot(px - cp.x, pz - cp.z) < 5.5) {
        sfx.check();
        burst(cp.x, TOWN_Y + 2, cp.z, 12, 0.1, 0.9, 1, 6, 4, 0.6);
        msh.visible = false;
        liveEvent.idx++;
        if (liveEvent.idx >= liveEvent.pts.length) {
          G.money += liveEvent.reward;
          saveGame(true);
          sfx.win();
          if (G.ui) {
            G.ui.moneyPop(liveEvent.reward);
            G.ui.big('STREET RING RUSH!', `All 6 rings cleared! +$${liveEvent.reward}`);
          }
          clearLiveEvent();
          eventCooldown = 90;
        } else {
          const nxt = liveEvent.pts[liveEvent.idx];
          liveEvent.x = nxt.x; liveEvent.z = nxt.z;
          liveEvent.cpMeshes[liveEvent.idx].visible = true;
          liveEvent.beacon.position.set(nxt.x, ground(nxt.x, nxt.z, 50), nxt.z);
          if (G.ui) G.ui.toast(`Ring ${liveEvent.idx}/${liveEvent.pts.length}! Keep going!`);
        }
      }
    } else if (liveEvent.kind === 'photo') {
      if (Math.hypot(px - liveEvent.x, pz - liveEvent.z) < 9.5) {
        G.money += liveEvent.reward;
        saveGame(true);
        sfx.star();
        burst(liveEvent.x, liveEvent.y + 1.5, liveEvent.z, 18, 0.4, 1, 0.6, 7, 5, 0.7);
        if (G.ui) {
          G.ui.moneyPop(liveEvent.reward);
          G.ui.big('SIGHTSEEING BONUS!', `${liveEvent.loc} · +$${liveEvent.reward}`);
        }
        clearLiveEvent();
        eventCooldown = 85;
      }
    }
    if (liveEvent && liveEvent.timer <= 0) {
      clearLiveEvent();
      eventCooldown = 75;
    }
  }

  // 8. Vehicle Turbo Exhaust Flames, Tire Drift Smoke, & Working Headlights/Tail Lights
  const pv = p.inVehicle ? p.vehicle : null;
  if (pv && (pv.type === 'car' || pv.type === 'bike')) {
    const hw = pv.half ? pv.half.w : 0.9;
    const hl = pv.half ? pv.half.l : 2.1;
    // Working headlights & tail lights
    carLights.visible = true;
    carLights.position.copy(pv.pos);
    carLights.rotation.set(pv.pitch || 0, pv.yaw, pv.roll || 0, 'YXZ');
    const ud = carLights.userData;
    const lx = pv.type === 'bike' ? 0 : hw * 0.68;
    ud.hlL.position.set(-lx, 0.66, hl + 0.04);
    ud.hlR.position.set(lx, 0.66, hl + 0.04);
    ud.hlR.visible = pv.type !== 'bike';
    ud.tlL.position.set(-lx, 0.68, -hl - 0.04);
    ud.tlR.position.set(lx, 0.68, -hl - 0.04);
    ud.tlR.visible = pv.type !== 'bike';
    const duskOrNight = smooth(0.15, 0.65, G.night + (G.rain || 0) * 0.35);
    ud.beamCone.visible = duskOrNight > 0.1;
    ud.beamCone.material.opacity = duskOrNight * 0.18;
    ud.tlMat.color.setHex(pv.braking ? 0xff5252 : (duskOrNight > 0.1 ? 0xd50000 : 0x880e4f));

    // Blue Turbo Exhaust Flames
    if (pv.boosting) {
      turboGroup.visible = true;
      turboGroup.position.copy(pv.pos);
      turboGroup.rotation.set(pv.pitch || 0, pv.yaw, pv.roll || 0, 'YXZ');
      const pulse = 0.8 + Math.sin(t * 48) * 0.28;
      turboFlames[0].position.set(pv.type === 'bike' ? 0 : -hw * 0.42, 0.42, -hl);
      turboFlames[0].scale.set(1, 1, pulse);
      turboFlames[1].visible = pv.type !== 'bike';
      turboFlames[1].position.set(hw * 0.42, 0.42, -hl);
      turboFlames[1].scale.set(1, 1, pulse * 0.95);
      flameT += dt;
      if (flameT > 0.05) {
        flameT = 0;
        const bx = pv.pos.x - Math.sin(pv.yaw) * (hl + 0.4);
        const bz = pv.pos.z - Math.cos(pv.yaw) * (hl + 0.4);
        emit(bx, pv.pos.y + 0.35, bz, rg(-1.2, 1.2), rg(0.4, 1.2), rg(-1.2, 1.2), 0.35, 0.85, 1, 0.75, 0.55, 0.38, 0, 0.6);
      }
    } else {
      turboGroup.visible = false;
    }

    // Tire smoke / dust puffs when drifting
    if (pv.drift && pv.onGround && pv.speed > 5) {
      flameT += dt;
      if (flameT > 0.06) {
        flameT = 0;
        const bx = pv.pos.x - Math.sin(pv.yaw) * (hl * 0.75);
        const bz = pv.pos.z - Math.cos(pv.yaw) * (hl * 0.75);
        emit(bx + rg(-0.6, 0.6), pv.pos.y + 0.2, bz + rg(-0.6, 0.6), rg(-1, 1), rg(0.6, 1.4), rg(-1, 1), 0.86, 0.86, 0.88, 0.55, 0.65, 0.55, 0.3, 1.1);
      }
    }
  } else {
    turboGroup.visible = false;
    carLights.visible = false;
  }
}

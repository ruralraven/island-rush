// v6: walk-in interiors. Rooms live far out past the sea (x > 3000) so they never touch the island.
// Each room is built the first time you walk in, and the outdoor world is hidden while you are inside.
import * as THREE from '../vendor/three.module.min.js';
import { G, saveGame } from './state.js';
import { POI, skyscrapers, lots, ground, terrainH, addCollider, icons, TOWN_Y } from './world.js';
import { Builder, emojiSprite } from './util.js';
import { makePerson, animatePerson } from './models.js';
import { sfx } from './audio.js';
import { openArcade, GAMES, arcadeBest, COST } from './arcade.js';

export const doors = [];   // outdoor doors
export const rooms = {};   // id -> room
let scene = null, root = null, amb = null, mat = null, glowMat = null, near = null, trans = null, hidden = [];
const ui = () => G.ui;
const $ = id => document.getElementById(id);
const RY = 50; // floor height of every room

function roomDef(id, kind, name, W, D, k, extra = {}) {
  const cx = 3000 + k * 70, cz = 0;
  const r = { id, kind, name, W, D, H: kind === 'lobby' ? 6 : 4.4, cx, cz, y: RY, built: false, spots: [], group: null, ...extra };
  r.spawn = { x: cx, z: cz + D / 2 - 2.3, yaw: Math.PI };
  r.spots.push({ type: 'exit', x: cx, z: cz + D / 2 - 0.9, label: '🚪 Go outside' });
  rooms[id] = r; return r;
}
function frontOf(l) {
  if (Math.abs(l.bz1 - l.z1) < 6) return { z: l.z1, dir: 1 };
  if (Math.abs(l.z0 - l.bz0) < 6) return { z: l.z0, dir: -1 };
  return null;
}
function addDoor(room, x, zFace, dir, opts = {}) {
  const tz = zFace + dir * 1.7, y = opts.y !== undefined ? opts.y : ground(x, tz, TOWN_Y + 3);
  const d = { room, x, z: tz, y, face: zFace, dir, out: { x, z: zFace + dir * 2.6, yaw: dir > 0 ? 0 : Math.PI }, name: room.name, noMesh: opts.noMesh };
  room.door = d; doors.push(d); return d;
}

export function initInteriors(sc) {
  scene = sc;
  root = new THREE.Group(); root.visible = false; scene.add(root);
  amb = new THREE.AmbientLight(0xfff1dc, 0); scene.add(amb);
  mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  let k = 0;
  // the 4 downtown skyscrapers: lobby + office floor
  skyscrapers.forEach((s, i) => {
    if (skyscrapers.slice(0, i).some(o => Math.hypot(o.door.x - s.door.x, o.door.z - s.door.z) < 8)) return; // twin towers share one lobby
    const lob = roomDef('lobby' + i, 'lobby', s.name + ' Lobby', 22, 16, k++, { sky: i });
    lob.spots.push({ type: 'elev', to: 'office' + i, x: lob.cx - 4, z: lob.cz - 8 + 1.6, label: '🛗 Elevator: office floor' });
    lob.spots.push({ type: 'roof', sky: i, x: lob.cx + 4, z: lob.cz - 8 + 1.6, label: '🛗 Elevator: the roof' });
    const off = roomDef('office' + i, 'office', s.name + ' Offices', 24, 18, k++, { sky: i });
    off.spots.push({ type: 'elev', to: 'lobby' + i, x: off.cx, z: off.cz - 9 + 1.6, label: '🛗 Elevator: back to the lobby' });
    if (i === 0) off.spots.push({ type: 'job', job: 'office', x: off.cx + 7, z: off.cz - 2 });
    off.spots[0].type = 'none'; // offices have no street door
    addDoor(lob, s.door.x, s.door.z - 2.6, 1, { y: s.door.y, noMesh: true });
    off.spawn = { x: off.cx, z: off.cz - 9 + 3, yaw: 0 };
  });
  // gas station shop
  if (POI.gasShop) { const g = roomDef('gas', 'gas', 'Gas & Go Shop', 14, 10, k++); addDoor(g, POI.gasShop.x, POI.gasShop.z, 1, { y: POI.gasShop.y }); }
  // police station (friendly front desk)
  if (POI.stationLot) {
    const l = POI.stationLot, p = roomDef('police', 'police', 'Police Station', 20, 14, k++);
    addDoor(p, (l.x0 + l.x1) / 2, l.z0, -1);
  }
  // three shops near the plaza
  const pl = POI.plaza || { x: 0, z: 100 };
  const cands = lots.filter(l => !l.pizza && l.x1 - l.x0 > 11 && frontOf(l)).sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - pl.x, (a.z0 + a.z1) / 2 - pl.z) - Math.hypot((b.x0 + b.x1) / 2 - pl.x, (b.z0 + b.z1) / 2 - pl.z));
  const names = ['Corner Shop', 'Sunny Snacks', 'Island Toys'];
  for (let i = 0, c = 0; i < 3 && c < cands.length; c++) {
    const l = cands[c], f = frontOf(l), dx = (l.x0 + l.x1) / 2, dz = f.z + f.dir * 1.7;
    if (doors.some(o => Math.hypot(o.x - dx, o.z - dz) < 12)) continue;
    const r = roomDef('shop' + i, 'shop', names[i], 16, 12, k++, { variant: i });
    addDoor(r, (l.x0 + l.x1) / 2, f.z, f.dir);
    if (i === 0) { r.spots.push({ type: 'job', job: 'clerk', x: r.cx - 2, z: r.cz - 4.6 }); r.clerk = true; }
    i++;
  }
  // v7.3: the neon arcade, on the next free shop front near the plaza
  for (let c = 0; c < cands.length; c++) {
    const l = cands[c], f = frontOf(l), dx = (l.x0 + l.x1) / 2, dz = f.z + f.dir * 1.7;
    if (doors.some(o => Math.hypot(o.x - dx, o.z - dz) < 14)) continue;
    const r = roomDef('arcade', 'arcade', 'Neon Arcade', 22, 14, k++);
    r.spots.push({ type: 'game', game: 'moles', x: r.cx - 8, z: r.cz - 7 + 2.6, label: `🕹️ Play ${GAMES.moles.name} ($${COST})` });
    r.spots.push({ type: 'game', game: 'coins', x: r.cx - 5, z: r.cz - 7 + 2.6, label: `🕹️ Play ${GAMES.coins.name} ($${COST})` });
    r.spots.push({ type: 'prize', x: r.cx + 6.5, z: r.cz - 7 + 4, label: '🏆 Prize counter: high scores' });
    addDoor(r, dx, f.z, f.dir); break;
  }
  // door visuals and map icons
  const db = new Builder(), dg = new Builder();
  for (const d of doors) {
    if (!d.noMesh) {
      const z = d.face + d.dir * 0.12, y = d.y;
      db.box(2.4, 3.1, 0.2, d.x, y + 1.55, z, '#5d4037'); dg.box(1.9, 2.7, 0.24, d.x, y + 1.4, z, '#9ad8ff');
      db.box(0.08, 2.6, 0.26, d.x, y + 1.4, z, '#5d4037'); db.box(3, 0.25, 1.2, d.x, y + 3.3, z + d.dir * 0.5, '#37474f');
    }
    if (!d.noMesh) { const sp = emojiSprite(d.room.kind === 'arcade' ? '🕹️' : '🚪', 1.8, '#00000066'); sp.position.set(d.x, d.y + 3.9, d.face + d.dir * 1.2); scene.add(sp); d.sprite = sp; }
    if (d.room.kind !== 'lobby') icons.push({ x: d.x, z: d.z, icon: d.room.kind === 'police' ? '👮' : d.room.kind === 'arcade' ? '🕹️' : '🏪', label: d.name + ' (walk in)' });
  }
  for (const d of doors) if (d.room.kind === 'arcade') {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 140; const c2 = cv.getContext('2d');
    c2.fillStyle = '#12062e'; c2.fillRect(0, 0, 512, 140);
    c2.strokeStyle = '#27e6ff'; c2.lineWidth = 7; c2.shadowColor = '#27e6ff'; c2.shadowBlur = 16; c2.strokeRect(10, 10, 492, 120);
    c2.font = '900 84px system-ui, Arial, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
    c2.shadowColor = '#ff2fd0'; c2.shadowBlur = 24; c2.fillStyle = '#ff7df0'; c2.fillText('ARCADE', 256, 74); c2.fillText('ARCADE', 256, 74);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sm = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.75), sm); sign.position.set(d.x, d.y + 5.1, d.face + d.dir * 0.3); if (d.dir < 0) sign.rotation.y = Math.PI;
    const back = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.1, 0.3), new THREE.MeshBasicMaterial({ color: 0x1a0b3a })); back.position.set(d.x, d.y + 5.1, d.face + d.dir * 0.12);
    scene.add(sign, back); d.signMat = sm;
    const pl = new THREE.PointLight(0xff4fd8, 0, 14); pl.position.set(d.x, d.y + 4.2, d.face + d.dir * 2.2); scene.add(pl); d.glow = pl;
  }
  const dm = new THREE.Mesh(db.build(), mat), dgm = new THREE.Mesh(dg.build(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x335566, emissiveIntensity: 0.5 }));
  scene.add(dm, dgm);
}

// ---------- building a room ----------
function buildRoom(r) {
  const b = new Builder(), gl = new Builder(), g = new THREE.Group();
  const { W, D, H, cx, cz, y } = r, x0 = cx - W / 2, x1 = cx + W / 2, z0 = cz - D / 2, z1 = cz + D / 2;
  const pal = { lobby: ['#e8e2d6', '#f3efe7', '#b0a690'], office: ['#9fb3c8', '#eef1f4', '#7d8a99'], gas: ['#cfd8dc', '#fffde7', '#43a047'], police: ['#90a4ae', '#e3eaf2', '#1d3557'], shop: ['#d7ccc8', '#fff8e1', '#ff7043'], arcade: ['#2b1850', '#4a3a86', '#ff4fd8'] }[r.kind];
  const shopCols = ['#ff7043', '#26a69a', '#ab47bc'];
  const accent = r.kind === 'shop' ? shopCols[r.variant || 0] : pal[2];
  // floor tiles
  for (let i = 0; i < W / 2; i++) for (let j = 0; j < D / 2; j++) b.box(2, 0.3, 2, x0 + 1 + i * 2, y - 0.15, z0 + 1 + j * 2, (i + j) % 2 ? pal[0] : r.kind === 'arcade' ? '#35205f' : r.kind === 'lobby' ? '#d8cfbd' : '#cfc8bb');
  b.box(W, 0.2, D, cx, y + H + 0.1, cz, '#fafafa');
  const wall = pal[1], th = 0.4;
  b.box(W + th * 2, H, th, cx, y + H / 2, z0 - th / 2, wall); b.box(th, H, D, x0 - th / 2, y + H / 2, cz, wall); b.box(th, H, D, x1 + th / 2, y + H / 2, cz, wall);
  b.box(W + th * 2, H, th, cx, y + H / 2, z1 + th / 2, wall);
  // skirting + accent stripe
  for (const [w, d, x, z] of [[W, 0.1, cx, z0 + 0.05], [W, 0.1, cx, z1 - 0.05], [0.1, D, x0 + 0.05, cz], [0.1, D, x1 - 0.05, cz]]) { b.box(w, 0.25, d, x, y + 0.12, z, '#6d4c41'); b.box(w, 0.35, d, x, y + 2.6, z, accent); }
  // ceiling lights
  for (let i = 0; i < Math.floor(W / 6); i++) for (let j = 0; j < Math.floor(D / 6); j++) gl.box(1.6, 0.06, 1.6, x0 + 3 + i * 6, y + H - 0.02, z0 + 3 + j * 6, '#fffbe6');
  // exit door on the front wall
  if (r.spots[0].type === 'exit') { b.box(2.4, 3, 0.1, cx, y + 1.5, z1 - 0.06, '#5d4037'); gl.box(1.9, 2.6, 0.1, cx, y + 1.35, z1 - 0.1, '#bfe9ff'); gl.box(0.9, 0.3, 0.08, cx, y + 3.3, z1 - 0.1, '#43a047'); }
  // windows (bright) on the side walls
  if (r.kind !== 'arcade') for (const sx of [x0 + 0.05, x1 - 0.05]) for (let j = 0; j < Math.floor(D / 5); j++) gl.box(0.08, 1.6, 2.4, sx, y + 2, z0 + 2.5 + j * 5, r.kind === 'office' ? '#a8d8ff' : '#cfeaff');
  const col = (ax0, ax1, az0, az1, top = 1.2) => addCollider({ type: 'box', x0: ax0, x1: ax1, z0: az0, z1: az1, top: y + top, bottom: y - 0.5 });
  const plant = (x, z) => { b.cyl(0.35, 0.28, 0.6, x, y + 0.3, z, '#8d6e63'); b.sphere(0.6, x, y + 1.2, z, '#43a047', 1, 1.3, 1); b.sphere(0.4, x + 0.2, y + 1.7, z, '#66bb6a'); col(x - 0.4, x + 0.4, z - 0.4, z + 0.4, 1.8); };
  const sofa = (x, z, ry) => { const c = '#5c6bc0'; b.box(2.6, 0.5, 1, x, y + 0.35, z, c, 0, ry, 0); const bx = x - Math.sin(ry) * 0.4, bz = z - Math.cos(ry) * 0.4; b.box(2.6, 0.9, 0.25, bx, y + 0.7, bz, c, 0, ry, 0); col(x - 1.4, x + 1.4, z - 1.4, z + 1.4, 1); };
  const shelf = (x, z, w, colrs) => { b.box(w, 2, 0.6, x, y + 1, z, '#8d6e63'); for (let s = 0; s < 3; s++) for (let i = 0; i < w / 0.5 - 1; i++) b.box(0.32, 0.38, 0.4, x - w / 2 + 0.5 + i * 0.5, y + 0.45 + s * 0.62, z, colrs[(i + s * 2) % colrs.length]); col(x - w / 2, x + w / 2, z - 0.4, z + 0.4, 2.1); };
  const desk = (x, z, ry = 0) => { b.box(2, 0.1, 1, x, y + 0.78, z, '#a1887f', 0, ry, 0); for (const [ox, oz] of [[-0.9, -0.4], [0.9, -0.4], [-0.9, 0.4], [0.9, 0.4]]) b.box(0.08, 0.78, 0.08, x + ox, y + 0.39, z + oz, '#5d4037'); b.box(0.7, 0.45, 0.05, x, y + 1.1, z - 0.25, '#263238'); gl.box(0.62, 0.36, 0.02, x, y + 1.1, z - 0.22, '#64b5f6'); b.box(0.6, 0.5, 0.6, x, y + 0.45, z + 0.9, '#37474f'); col(x - 1.05, x + 1.05, z - 0.55, z + 0.55, 1); };
  const counter = (x, z, w) => { b.box(w, 1.05, 0.9, x, y + 0.52, z, accent); b.box(w + 0.1, 0.08, 1, x, y + 1.08, z, '#eeeeee'); b.box(0.5, 0.35, 0.4, x - w / 2 + 0.6, y + 1.3, z, '#424242'); gl.box(0.4, 0.2, 0.02, x - w / 2 + 0.6, y + 1.35, z + 0.21, '#69f0ae'); col(x - w / 2, x + w / 2, z - 0.5, z + 0.5, 1.2); };
  const snacks = ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#ffffff'];
  if (r.kind === 'lobby') {
    // elevator doors at the back wall
    for (const sp of r.spots.filter(s => s.type === 'elev' || s.type === 'roof')) { b.box(2.6, 3.4, 0.2, sp.x, y + 1.7, z0 + 0.12, '#9e9e9e'); b.box(1.1, 3, 0.25, sp.x - 0.57, y + 1.5, z0 + 0.15, '#cfd8dc'); b.box(1.1, 3, 0.25, sp.x + 0.57, y + 1.5, z0 + 0.15, '#cfd8dc'); gl.box(0.5, 0.3, 0.1, sp.x, y + 3.7, z0 + 0.2, sp.type === 'roof' ? '#ffca28' : '#80deea'); }
    counter(cx, cz - 1, 6); b.box(4, 1.2, 0.2, cx, y + 4.2, z0 + 0.15, '#263238'); gl.box(3.6, 0.8, 0.1, cx, y + 4.2, z0 + 0.25, '#ffd54f');
    for (const s of [-1, 1]) { plant(cx + s * 9.5, z1 - 1.2); plant(cx + s * 9.5, z0 + 1.2); sofa(cx + s * 7, cz + 3.5, s * Math.PI / 2 * -1); b.cyl(0.5, 0.5, H, cx + s * 4, y + H / 2, cz + 4, '#d7ccc8'); col(cx + s * 4 - 0.5, cx + s * 4 + 0.5, cz + 3.5, cz + 4.5, H); }
    b.box(3, 0.05, 5, cx, y + 0.02, cz + 4.5, '#b71c1c');
  } else if (r.kind === 'office') {
    b.box(2.6, 3.4, 0.2, cx, y + 1.7, z0 + 0.12, '#9e9e9e'); b.box(1.1, 3, 0.25, cx - 0.57, y + 1.5, z0 + 0.15, '#cfd8dc'); b.box(1.1, 3, 0.25, cx + 0.57, y + 1.5, z0 + 0.15, '#cfd8dc');
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) desk(cx - 8 + i * 4, cz + 1 + j * 4);
    b.box(0.2, 1.5, 6, cx + 3, y + 0.75, cz + 3, '#90a4ae'); col(cx + 2.9, cx + 3.1, cz, cz + 6, 1.5);
    plant(x0 + 1, z1 - 1); plant(x1 - 1, z1 - 1); plant(x0 + 1, z0 + 1.5);
    b.box(0.6, 1.2, 0.6, x1 - 1, y + 0.6, z0 + 1.2, '#eceff1'); b.cyl(0.25, 0.25, 0.6, x1 - 1, y + 1.5, z0 + 1.2, '#81d4fa'); col(x1 - 1.4, x1 - 0.6, z0 + 0.8, z0 + 1.6, 1.8);
    b.box(3, 1.6, 0.08, cx - 7, y + 2, z0 + 0.1, '#ffffff'); b.box(1, 0.5, 0.09, cx - 7.5, y + 2.2, z0 + 0.12, '#ef5350');
    // filing area for the office job
    for (let i = 0; i < 4; i++) { const fx = cx + 5.5 + i * 1.1; b.box(0.9, 1.3, 0.7, fx, y + 0.65, cz - 4.5, ['#e53935', '#1e88e5', '#43a047', '#fdd835'][i]); } col(cx + 5, cx + 9.9, cz - 4.9, cz - 4.1, 1.3);
    b.box(2.4, 0.1, 1.2, cx + 7, y + 0.8, cz - 2, '#a1887f'); col(cx + 5.8, cx + 8.2, cz - 2.6, cz - 1.4, 1);
  } else if (r.kind === 'arcade') {
    // colorful carpet confetti, neon wall tubes, game cabinets, a prize counter
    const neon = ['#ff4fd8', '#27e6ff', '#ffee58', '#76ff03', '#ff9100'];
    for (let i = 0; i < 46; i++) { const px = x0 + 1 + ((i * 7.31) % (W - 2)), pz = z0 + 1.5 + ((i * 3.77) % (D - 3)); b.box(0.5 + (i % 3) * 0.2, 0.03, 0.4, px, y + 0.02, pz, neon[i % 5], 0, i * 0.7, 0); }
    for (let i = 0; i < 5; i++) { gl.box(W - 1, 0.12, 0.08, cx, y + 3.55 + (i % 2) * 0.0 - 0.0, z0 + 0.1, neon[(i + 1) % 5]); break; }
    gl.box(0.08, 0.14, D - 1, x0 + 0.1, y + 3.6, cz, '#27e6ff'); gl.box(0.08, 0.14, D - 1, x1 - 0.1, y + 3.6, cz, '#ff4fd8'); gl.box(W - 1, 0.14, 0.08, cx, y + 3.6, z1 - 0.1, '#ffee58');
    const cab = (x, z, c1, c2, playable) => {
      b.box(1.5, 2.1, 1, x, y + 1.05, z, c1); b.box(1.5, 0.12, 1.1, x, y + 2.15, z, '#212121'); gl.box(1.3, 0.5, 0.06, x, y + 2.0, z + 0.52, c2);
      gl.box(1.0, 0.75, 0.06, x, y + 1.5, z + 0.52, playable ? '#7be7ff' : '#37474f');
      b.box(1.4, 0.12, 0.6, x, y + 0.95, z + 0.62, '#263238'); b.cyl(0.05, 0.05, 0.3, x - 0.3, y + 1.15, z + 0.62, '#eeeeee'); b.sphere(0.12, x - 0.3, y + 1.35, z + 0.62, '#e53935');
      for (let i = 0; i < 3; i++) b.cyl(0.09, 0.09, 0.05, x + 0.1 + i * 0.22, y + 1.02, z + 0.62, neon[(i + 2) % 5]);
      col(x - 0.8, x + 0.8, z - 0.5, z + 0.9, 2.1);
    };
    cab(cx - 8, z0 + 1.2, '#d81b60', '#ff80ab', true); cab(cx - 5, z0 + 1.2, '#f9a825', '#fff176', true); cab(cx - 2, z0 + 1.2, '#1e88e5', '#82b1ff', false); cab(cx + 1, z0 + 1.2, '#43a047', '#b9f6ca', false);
    for (const [px, pc] of [[cx - 8, '🐹'], [cx - 5, '🪙']]) { const s = emojiSprite(pc, 1.1, '#00000066'); s.position.set(px, y + 3.0, z0 + 1.8); g.add(s); }
    counter(cx + 6.5, z0 + 2.4, 6); b.box(6, 0.12, 0.7, cx + 6.5, y + 2.6, z0 + 0.5, '#6d4c41');
    for (let i = 0; i < 12; i++) { const px = cx + 4 + (i % 6) * 1, py = y + 2.8 + Math.floor(i / 6) * 0.55; b.sphere(0.28, px, py, z0 + 0.5, neon[i % 5]); b.sphere(0.1, px, py + 0.3, z0 + 0.5, '#ffffff'); }
    gl.box(3.2, 0.5, 0.06, cx + 6.5, y + 3.9, z0 + 0.15, '#ffee58');
    // air hockey table and a claw machine in the middle, benches, plants
    b.box(3, 0.7, 1.6, cx - 5, y + 0.55, cz + 2, '#1565c0'); gl.box(2.7, 0.04, 1.3, cx - 5, y + 0.92, cz + 2, '#80d8ff'); b.cyl(0.15, 0.15, 0.06, cx - 5.5, y + 0.96, cz + 2, '#e53935'); col(cx - 6.6, cx - 3.4, cz + 1.1, cz + 2.9, 1);
    b.box(1.6, 2.6, 1.6, cx + 5, y + 1.3, cz + 2, '#8e24aa'); gl.box(1.3, 1.6, 0.05, cx + 5, y + 1.6, cz + 2.82, '#e1bee7'); b.sphere(0.35, cx + 4.8, y + 0.7, cz + 2.2, '#ffeb3b'); b.sphere(0.35, cx + 5.3, y + 0.8, cz + 1.8, '#ff7043'); col(cx + 4.1, cx + 5.9, cz + 1.1, cz + 2.9, 2.6);
    sofa(x0 + 2.5, cz - 1, -Math.PI / 2); sofa(x1 - 2.5, cz + 4.5, Math.PI / 2);
    plant(x0 + 1, z1 - 1); plant(x1 - 1, z1 - 1); plant(x1 - 1, cz + 0.5);
    r.staff = [{ x: cx + 6.5, z: z0 + 1.35, yaw: 0 }];
  } else if (r.kind === 'police') {
    counter(cx, cz - 2.5, 8); b.box(3, 1.4, 0.08, cx - 5, y + 2.2, z0 + 0.1, '#d7ccc8');
    for (let i = 0; i < 6; i++) b.box(0.4, 0.5, 0.05, cx - 6.2 + (i % 3) * 0.6, y + 2.5 - Math.floor(i / 3) * 0.6, z0 + 0.14, ['#fff59d', '#80deea', '#ef9a9a'][i % 3]);
    gl.box(4, 0.8, 0.1, cx + 3, y + 3.4, z0 + 0.15, '#1d3557'); b.box(4.2, 1, 0.08, cx + 3, y + 3.4, z0 + 0.1, '#ffffff');
    for (let i = 0; i < 5; i++) { b.box(0.6, 0.45, 0.6, cx - 6 + i * 1.1, y + 0.45, cz + 3.5, '#1565c0'); b.box(0.6, 0.6, 0.1, cx - 6 + i * 1.1, y + 0.9, cz + 3.8, '#1565c0'); } col(cx - 6.5, cx - 0.9, cz + 3.1, cz + 4, 1);
    plant(x1 - 1, z1 - 1); plant(x0 + 1, z1 - 1); b.box(0.1, 2.4, 0.1, x1 - 1.5, y + 1.2, z0 + 1.5, '#9e9e9e'); b.box(0.9, 0.6, 0.02, x1 - 1.05, y + 2.1, z0 + 1.5, '#1d3557');
    r.staff = [{ x: cx + 1, z: cz - 3.6, yaw: 0 }];
  } else {
    // shops and the gas station
    counter(cx - 3, cz - 3.4, 5);
    if (r.kind === 'gas') { shelf(cx + 2, cz - 0.5, 3, snacks); shelf(cx + 2, cz + 2, 3, snacks); b.box(1.8, 2.2, 0.8, x1 - 1, y + 1.1, z0 + 0.6, '#eceff1'); gl.box(1.5, 1.8, 0.05, x1 - 1, y + 1.2, z0 + 1.02, '#b3e5fc'); col(x1 - 2, x1, z0, z0 + 1, 2.2); b.box(0.8, 1.4, 0.6, x0 + 1, y + 0.7, cz + 2, '#795548'); }
    else {
      const v = r.variant || 0;
      const cols = v === 2 ? ['#ff4081', '#ffeb3b', '#00e5ff', '#76ff03', '#ff9100'] : snacks;
      shelf(cx + 3, cz - 1, 5, cols); shelf(cx + 3, cz + 1.8, 5, cols); shelf(x0 + 1.5, cz + 2.5, 2, cols);
      b.box(2.4, 2.2, 0.8, x1 - 1.4, y + 1.1, z0 + 0.6, '#eceff1'); gl.box(2.1, 1.8, 0.05, x1 - 1.4, y + 1.2, z0 + 1.02, v === 1 ? '#ffe0b2' : '#b3e5fc'); col(x1 - 2.7, x1, z0, z0 + 1, 2.2);
      if (v === 2) { b.sphere(0.5, x0 + 1.5, y + 2.6, cz + 2.5, '#ff7043'); b.box(0.6, 0.6, 0.6, x0 + 2.4, y + 2.4, cz + 2.5, '#42a5f5'); }
    }
    r.staff = r.clerk ? [] : [{ x: cx - 3, z: cz - 4.4, yaw: 0 }];
  }
  if (r.kind === 'lobby') r.staff = [{ x: cx, z: cz - 2.1, yaw: 0 }];
  if (r.kind === 'office') r.staff = [{ x: cx - 8, z: cz + 1.9, yaw: Math.PI, sit: true }, { x: cx - 4, z: cz + 5.9, yaw: Math.PI, sit: true }];
  // floor + walls collision
  addCollider({ type: 'box', x0, x1, z0, z1, top: y, roof: true, bottom: y - 1 });
  for (const [a0, a1, b0, b1] of [[x0 - 1, x1 + 1, z0 - 1, z0], [x0 - 1, x1 + 1, z1, z1 + 1], [x0 - 1, x0, z0, z1], [x1, x1 + 1, z0, z1]]) addCollider({ type: 'box', x0: a0, x1: a1, z0: b0, z1: b1, top: y + H + 2, bottom: y - 1, building: true });
  const m = new THREE.Mesh(b.build(), mat), l = new THREE.Mesh(gl.build(), glowMat);
  g.add(m, l);
  // spot markers
  for (const sp of r.spots) {
    if (sp.type === 'none' || sp.type === 'job') continue;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: sp.type === 'exit' ? 0x66bb6a : 0x4dd0e1, transparent: true, opacity: 0.55, depthWrite: false }));
    disc.position.set(sp.x, y + 0.03, sp.z); g.add(disc);
    const s = emojiSprite(sp.type === 'exit' ? '🚪' : sp.type === 'roof' ? '⬆️' : sp.type === 'game' ? GAMES[sp.game].icon : sp.type === 'prize' ? '🏆' : '🛗', 1.1, '#00000066'); s.position.set(sp.x, y + 2.4, sp.z); g.add(s);
  }
  for (const st of r.staff || []) {
    const pm = makePerson(); pm.position.set(st.x, y + (st.sit ? 0.45 : 0), st.z); pm.rotation.y = st.yaw; animatePerson(pm, 0, 0, st.sit ? 'sit' : 'idle'); g.add(pm); st.model = pm;
  }
  root.add(g); r.group = g; r.built = true;
}

// ---------- entering and leaving ----------
function setOutdoorVisible(on) {
  if (!on) {
    hidden = [];
    for (const o of scene.children) if (o.visible && o !== root && !o.isLight && o !== G.player.model) { o.visible = false; hidden.push(o); }
  } else { for (const o of hidden) o.visible = true; hidden = []; }
  root.visible = !on; amb.intensity = on ? 0 : 0.55 + (G.night || 0) * 0.6;
}
function fadeTo(fn) { if (trans) return; trans = { t: 0, fn, done: false }; $('fade').classList.add('on'); sfx.door(); }
function showRoom(r) { for (const k in rooms) if (rooms[k].group) rooms[k].group.visible = rooms[k] === r; }
export function enterRoom(id, at) {
  const r = rooms[id]; if (!r) return;
  if (!r.built) buildRoom(r);
  const p = G.player, s = at || r.spawn;
  if (!G.indoor) { G.indoor = { room: r, door: r.door || G.indoor?.door }; setOutdoorVisible(false); }
  G.indoor.room = r; if (r.door) G.indoor.door = r.door;
  showRoom(r);
  p.teleport(s.x, s.z, r.y); p.yaw = s.yaw; if (G.camYawTo) G.camYawTo(s.yaw);
  G.indoorBounds = { x0: r.cx - r.W / 2 + 0.35, x1: r.cx + r.W / 2 - 0.35, z0: r.cz - r.D / 2 + 0.35, z1: r.cz + r.D / 2 - 0.35, y1: r.y + r.H - 0.3 };
  G.save.visited = G.save.visited || []; if (!G.save.visited.includes(id)) { G.save.visited.push(id); saveGame(); }
}
export function exitRoom() {
  const d = G.indoor && G.indoor.door; const p = G.player;
  setOutdoorVisible(true); showRoom(null);
  G.indoor = null; G.indoorBounds = null;
  if (d) { p.teleport(d.out.x, d.out.z, ground(d.out.x, d.out.z, d.y + 2)); p.yaw = d.out.yaw; if (G.camYawTo) G.camYawTo(d.out.yaw); }
}
function goRoof(i) {
  const s = skyscrapers[i]; const p = G.player;
  setOutdoorVisible(true); showRoom(null); G.indoor = null; G.indoorBounds = null;
  p.teleport(s.roof.x, s.roof.z + 1, s.top); p.yaw = Math.PI; if (G.camYawTo) G.camYawTo(Math.PI);
}

export function updateInteriors(dt) {
  const p = G.player;
  if (trans) {
    trans.t += dt;
    if (trans.t > 0.42 && !trans.done) { trans.done = true; trans.fn(); }
    if (trans.t > 0.9) { $('fade').classList.remove('on'); const m = trans.msg; trans = null; if (m) ui().big(m[0], m[1] || ''); }
  }
  near = null;
  if (G.indoor) {
    amb.intensity = 0.55 + (G.night || 0) * 0.6;
    const r = G.indoor.room;
    for (const sp of r.spots) if ((sp.type === 'exit' || sp.type === 'elev' || sp.type === 'roof' || sp.type === 'game' || sp.type === 'prize') && Math.hypot(p.pos.x - sp.x, p.pos.z - sp.z) < 1.8) { near = sp; break; }
    // staff wave and look around
    for (const st of r.staff || []) if (st.model && !st.sit) { animatePerson(st.model, G.time * 2, 0, Math.hypot(p.pos.x - st.x, p.pos.z - st.z) < 4 ? 'wave' : 'idle'); st.model.rotation.y = Math.atan2(p.pos.x - st.x, p.pos.z - st.z); }
    // hiding inside makes the police lose you
    if (G.wanted > 0) {
      G.seenTimer = (G.seenTimer || 0) + dt; G.bustMeter = Math.max(0, (G.bustMeter || 0) - dt);
      if (G.seenTimer > 10) { G.wanted--; G.seenTimer = 0; ui().toast(G.wanted ? `You hid well! ${'★'.repeat(G.wanted)} left` : '😎 You got away! No more stars.'); sfx.check(); }
    }
    // safety: if you ever slip out of the room, put you back at the spawn
    if (p.pos.y < r.y - 3) enterRoom(r.id);
  } else if (p.mode === 'foot') {
    for (const d of doors) if (Math.hypot(p.pos.x - d.x, p.pos.z - d.z) < 2.4 && Math.abs(p.pos.y - d.y) < 2.5) { near = { type: 'door', d }; break; }
  }
  for (const d of doors) if (d.signMat) { const dd = Math.hypot(p.pos.x - d.x, p.pos.z - d.z); d.signMat.color.setScalar(0.88 + 0.12 * Math.sin(G.time * 5)); d.glow.intensity = !G.indoor && dd < 40 ? (0.6 + G.night * 2.4) * (0.85 + 0.15 * Math.sin(G.time * 5)) : 0; }
  for (const d of doors) if (d.sprite) d.sprite.position.y = d.y + 3.9 + Math.sin(G.time * 2) * 0.15;
  if (near && !G.attrLabel) G.attrLabel = near.type === 'door' ? 'Go in' : near.type === 'exit' ? 'Go out' : near.type === 'game' ? 'Play' : near.type === 'prize' ? 'Scores' : 'Elevator';
}
export function interiorPrompt() {
  if (!near) return null;
  const k = G.isTouch ? 'Tap' : 'Press E';
  if (near.type === 'door') return `${k}: 🚪 go into ${near.d.name}`;
  return `${k}: ${near.label}`;
}
export function interiorUse() {
  if (!near || trans) return false;
  const sp = near;
  if (sp.type === 'door') { fadeTo(() => enterRoom(sp.d.room.id)); trans.msg = [`🚪 ${sp.d.name}`, G.isTouch ? 'Walk around! Tap Go out at the door to leave.' : 'Walk around! Press E at the door to leave.']; }
  else if (sp.type === 'game') { openArcade(sp.game, { clearKeys: G.clearKeys }); }
  else if (sp.type === 'prize') { const b = arcadeBest(); ui().toast(`🏆 Best scores — Mole Pop: ${b.moles || 0} · Coin Catch: ${b.coins || 0}. Win cash prizes at the cabinets!`); sfx.check(); }
  else if (sp.type === 'exit') { fadeTo(() => exitRoom()); }
  else if (sp.type === 'elev') { fadeTo(() => enterRoom(sp.to)); trans.msg = [rooms[sp.to].kind === 'office' ? `🏢 ${rooms[sp.to].name}` : `🛗 ${rooms[sp.to].name}`, '']; }
  else if (sp.type === 'roof') { fadeTo(() => goRoof(sp.sky)); trans.msg = [`🏙️ Top of ${skyscrapers[sp.sky].name}!`, G.isTouch ? 'Jump off to parachute, or tap Elevator to go down.' : 'Jump off to parachute down, or press E at the elevator.']; }
  return true;
}
export function lobbyFor(i) {
  const s = skyscrapers[i]; if (!s) return null;
  if (rooms['lobby' + i]) return 'lobby' + i;
  for (let k = 0; k < skyscrapers.length; k++) if (rooms['lobby' + k] && Math.hypot(skyscrapers[k].door.x - s.door.x, skyscrapers[k].door.z - s.door.z) < 8) return 'lobby' + k;
  return null;
}
export function lobbyElevatorSpot(id) { const r = rooms[id], e = r.spots.find(s => s.type === 'roof'); return { x: e.x, z: e.z + 2, yaw: 0 }; }
export function addToInterior(o) { root.add(o); }
export function interiorBusy() { return !!trans; }

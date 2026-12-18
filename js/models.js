import * as THREE from '../vendor/three.module.min.js';
import { Builder } from './util.js';
import { getMats } from './world.js';

export const VEH = {
  sunny:  { name: 'Sunny Coupe', type: 'car', color: '#ffca28', max: 35, accel: 16, turn: 2.0, grip: 7, emoji: '🚗', desc: 'Easy to drive. A great first car.' },
  taxi:   { name: 'Island Taxi', type: 'car', color: '#ffd600', max: 33, accel: 15, turn: 1.9, grip: 7, emoji: '🚕', desc: 'Use it for taxi jobs.' },
  rocket: { name: 'Rocket GT', type: 'car', color: '#e53935', max: 50, accel: 24, turn: 2.1, grip: 6, emoji: '🏎️', desc: 'The fastest car on the island.' },
  pickup: { name: 'Big Pickup', type: 'car', color: '#1e88e5', max: 32, accel: 14, turn: 1.6, grip: 8, emoji: '🛻', desc: 'Big and tough. Smashes stuff.' },
  buggy:  { name: 'Beach Buggy', type: 'car', color: '#43a047', max: 35, accel: 19, turn: 2.3, grip: 6, emoji: '🏖️', desc: 'Bouncy. Great for jumps.' },
  bike:   { name: 'Dirt Bike', type: 'bike', color: '#ff6d00', max: 38, accel: 21, turn: 2.6, grip: 8, emoji: '🏍️', desc: 'Quick and zippy.' },
  boat:   { name: 'Speed Boat', type: 'boat', color: '#ffffff', max: 34, accel: 14, turn: 1.4, grip: 2, emoji: '🚤', desc: 'Goes on water only.' },
  heli:   { name: 'Sky Hopper', type: 'heli', color: '#29b6f6', max: 42, accel: 18, turn: 1.4, grip: 1, emoji: '🚁', desc: 'Fly anywhere on the island.' },
  police: { name: 'Police Car', type: 'car', color: '#ffffff', max: 40, accel: 19, turn: 2.0, grip: 7, emoji: '🚓', desc: '' },
  sedan:  { name: 'Car', type: 'car', color: '#90a4ae', max: 30, accel: 12, turn: 1.8, grip: 7 },
  van:    { name: 'Van', type: 'car', color: '#ffffff', max: 28, accel: 10, turn: 1.6, grip: 7 },
};
// Cars you buy at the dealer. stats are 1 to 10 for the little bars.
export const SHOP = ['kart', 'flash', 'monster', 'limo', 'cruiser', 'nova', 'hover', 'scooter', 'dirtbike', 'cruiserbike', 'sportbike'];
Object.assign(VEH, {
  kart:    { name: 'Go-Kart', type: 'car', color: '#ff5722', max: 29, accel: 24, turn: 3.0, grip: 10, emoji: '🏁', desc: 'Tiny and zippy. Turns on a dime.', price: 600, stats: [4, 10, 5], nitroLen: 1.2, h: 1.2 },
  flash:   { name: 'Flash Sport', type: 'car', color: '#00b0ff', max: 45, accel: 22, turn: 2.2, grip: 6.5, emoji: '🚘', desc: 'A speedy sports car.', price: 1200, stats: [7, 7, 6], h: 1.6 },
  monster: { name: 'Monster Truck', type: 'car', color: '#7cb342', max: 33, accel: 15, turn: 1.5, grip: 8, emoji: '🚙', desc: 'Huge wheels. Smash right over stuff!', price: 2000, stats: [4, 4, 7], nitroLen: 1.4, h: 3.6 },
  limo:    { name: 'Star Limo', type: 'car', color: '#f5f5f5', max: 36, accel: 11, turn: 1.3, grip: 6, emoji: '🚐', desc: 'Super long. Fancy and fun.', price: 2800, stats: [5, 2, 4], h: 1.9 },
  cruiser: { name: 'Blue Cruiser', type: 'car', color: '#eceff1', max: 42, accel: 20, turn: 2.0, grip: 7, emoji: '🚔', desc: 'Looks like a patrol car. It is only for fun. No siren.', price: 3800, stats: [7, 7, 6], h: 1.9 },
  nova:    { name: 'Nova X1', type: 'car', color: '#d500f9', max: 58, accel: 28, turn: 2.2, grip: 6.5, emoji: '⚡', desc: 'A supercar. Really, really fast.', price: 6000, stats: [10, 8, 8], nitroLen: 1.5, boostMul: 1.45, h: 1.5 },
  hover:   { name: 'Future Hover', type: 'car', color: '#7e57c2', max: 54, accel: 30, turn: 2.6, grip: 5, emoji: '🛸', desc: 'A car from the future. Glows and drifts.', price: 9000, stats: [9, 9, 10], nitroLen: 2.2, boostMul: 1.6, h: 1.6 },
});
// v6 motorcycles: style picks the model, offroad scales top speed off the road, lean is how far you tip in turns
Object.assign(VEH, {
  scooter:     { name: 'Zip Scooter', type: 'bike', style: 'scooter', color: '#4fc3f7', max: 24, accel: 13, turn: 2.4, grip: 9, emoji: '🛵', desc: 'Slow, cheap and cute. Easy to ride.', price: 300, stats: [3, 8, 3], offroad: 0.6, lean: 0.3, seat: [0.62, -0.2], h: 1.4 },
  dirtbike:    { name: 'Trail Dirt Bike', type: 'bike', style: 'dirt', color: '#76ff03', max: 37, accel: 23, turn: 2.6, grip: 8, emoji: '🏍️', desc: 'Great on sand and dirt. Press Jump to hop!', price: 1400, stats: [6, 7, 6], offroad: 1.0, hop: true, lean: 0.45, seat: [0.75, -0.15], h: 1.6 },
  cruiserbike: { name: 'Road King Cruiser', type: 'bike', style: 'cruiser', color: '#37474f', max: 41, accel: 15, turn: 1.7, grip: 10, emoji: '🏍️', desc: 'Heavy, low and steady. Hard to tip.', price: 2400, stats: [6, 4, 9], offroad: 0.65, lean: 0.25, seat: [0.5, -0.35], h: 1.4 },
  sportbike:   { name: 'Bolt Sport Bike', type: 'bike', style: 'sport', color: '#d50000', max: 55, accel: 31, turn: 3.1, grip: 5.5, emoji: '🏍️', desc: 'Super fast and twitchy. For pros!', price: 4500, stats: [9, 9, 4], offroad: 0.5, lean: 0.62, seat: [0.72, -0.25], h: 1.5 },
  policeboat:  { name: 'Police Boat', type: 'boat', color: '#ffffff', max: 31, accel: 15, turn: 1.6, grip: 2, emoji: '🚤', desc: '' },
});
VEH.bike.offroad = 0.85; VEH.bike.hop = true;
export const GARAGE = ['sunny', 'taxi', 'rocket', 'pickup', 'buggy', 'bike', 'boat', 'heli'];

const wheelGeo = (() => {
  const b = new Builder();
  b.cyl(0.4, 0.4, 0.3, 0, 0, 0, '#1c1c1c', 0, 0, Math.PI / 2, 14);
  b.cyl(0.34, 0.34, 0.31, 0, 0, 0, '#2a2a2a', 0, 0, Math.PI / 2, 14);
  b.cyl(0.25, 0.25, 0.32, 0, 0, 0, '#cfd8dc', 0, 0, Math.PI / 2, 12);
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; for (const sx of [-0.165, 0.165]) b.box(0.03, 0.05, 0.42, sx, Math.sin(a) * 0.1, Math.cos(a) * 0.1, '#78909c', a, 0, 0); }
  b.cyl(0.08, 0.08, 0.36, 0, 0, 0, '#eceff1', 0, 0, Math.PI / 2, 8);
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; b.box(0.31, 0.06, 0.06, 0, Math.sin(a) * 0.4, Math.cos(a) * 0.4, '#111111', a, 0, 0); }
  return b.build();
})();
export const brakeMat = new THREE.MeshBasicMaterial({ vertexColors: true });
// swap a car's light mesh to bright when braking (no extra draw calls)
export function setBrake(model, on) {
  const lm = model.userData.lights; if (!lm || model.userData.braking === on) return;
  model.userData.braking = on; lm.material = on ? brakeMat : getMats().vcGlow;
}
export const flashRed = new THREE.MeshBasicMaterial({ color: 0xff1744 });
export const flashBlue = new THREE.MeshBasicMaterial({ color: 0x2979ff });

export function makeCar(kind, color, opts = {}) {
  const m = getMats();
  const g = new THREE.Group();
  const b = new Builder(), lights = new Builder();
  let W = 2.0, L = 4.4, bodyH = 0.7, bodyY = 0.75, cabW = 1.7, cabL = 2.2, cabH = 0.62, cabZ = -0.2, wz = 1.4, wx = 0.95, wr = 1;
  const glass = '#1d3347'; // tinted windows
  if (kind === 'rocket') { L = 4.6; bodyH = 0.5; bodyY = 0.6; cabH = 0.45; cabL = 1.8; cabZ = -0.4; }
  if (kind === 'pickup') { W = 2.3; L = 5.2; bodyH = 0.9; bodyY = 0.95; cabL = 1.8; cabZ = 0.6; cabH = 0.75; wz = 1.7; wx = 1.08; wr = 1.25; }
  if (kind === 'van') { L = 5; bodyH = 1.8; bodyY = 1.3; cabL = 0; wz = 1.6; }
  if (kind === 'buggy') { L = 3.6; W = 2.1; bodyH = 0.5; bodyY = 0.85; cabL = 0; wr = 1.2; wx = 1.05; wz = 1.2; }
  if (kind === 'flash') { L = 4.5; bodyH = 0.45; bodyY = 0.6; cabH = 0.42; cabL = 1.7; cabZ = -0.35; }
  if (kind === 'nova') { L = 4.9; W = 2.1; bodyH = 0.4; bodyY = 0.55; cabH = 0.4; cabL = 1.6; cabZ = -0.2; wz = 1.5; wx = 1.0; }
  if (kind === 'kart') { L = 2.7; W = 1.6; bodyH = 0.3; bodyY = 0.45; cabL = 0; wr = 0.7; wx = 0.8; wz = 0.85; }
  if (kind === 'monster') { W = 2.6; L = 5.2; bodyH = 1.0; bodyY = 2.15; cabW = 2.1; cabL = 2.2; cabH = 0.9; cabZ = 0.5; wr = 2.3; wx = 1.35; wz = 1.75; }
  if (kind === 'limo') { L = 7.6; bodyH = 0.75; cabL = 5.2; cabH = 0.6; cabZ = -0.2; wz = 2.5; }
  if (kind === 'hover') { L = 4.6; W = 2.1; bodyH = 0.45; bodyY = 0.95; cabH = 0.5; cabL = 1.9; cabZ = -0.2; wz = 1.5; wx = 1.0; wr = 0.01; }
  b.box(W, bodyH, L, 0, bodyY, 0, color);
  // bumpers and trim
  b.box(W + 0.05, 0.25, 0.3, 0, bodyY - bodyH / 2 + 0.15, L / 2, '#424242');
  b.box(W + 0.05, 0.25, 0.3, 0, bodyY - bodyH / 2 + 0.15, -L / 2, '#424242');
  b.box(W + 0.04, 0.12, L * 0.9, 0, bodyY - bodyH / 2 + 0.05, 0, '#333333');
  if (cabL > 0) {
    b.box(cabW, cabH, cabL, 0, bodyY + bodyH / 2 + cabH / 2, cabZ, color);
    b.box(cabW + 0.04, cabH * 0.72, cabL * 0.82, 0, bodyY + bodyH / 2 + cabH / 2, cabZ, glass);
    b.box(cabW * 0.9, cabH * 0.72, 0.06, 0, bodyY + bodyH / 2 + cabH / 2, cabZ + cabL / 2 + 0.01, glass);
    b.box(cabW * 0.9, cabH * 0.72, 0.06, 0, bodyY + bodyH / 2 + cabH / 2, cabZ - cabL / 2 - 0.01, glass);
  }
  if (kind === 'van') { b.box(W + 0.02, 0.6, 1.2, 0, bodyY + 0.4, L / 2 - 0.7, glass); b.box(W + 0.02, 0.5, 2.6, 0, bodyY + 0.45, -0.6, glass); b.box(W + 0.03, 0.3, L - 0.2, 0, bodyY - 0.2, 0, opts.stripe || '#1e88e5'); }
  if (kind === 'pickup') { b.box(W, 0.5, 2.2, 0, bodyY + bodyH / 2 + 0.25, -1.4, color); b.box(W - 0.3, 0.52, 2.0, 0, bodyY + bodyH / 2 + 0.27, -1.4, '#263238'); }
  if (kind === 'buggy') {
    for (const s of [-1, 1]) { b.box(0.12, 1.2, 0.12, s * 0.8, bodyY + 0.85, -0.3, '#212121'); b.box(0.12, 1.0, 0.12, s * 0.8, bodyY + 0.75, 0.8, '#212121', -0.35, 0, 0); }
    b.box(1.72, 0.12, 1.3, 0, bodyY + 1.45, 0.2, '#212121'); b.box(1.4, 0.5, 0.8, 0, bodyY + 0.45, -0.3, '#5d4037');
  }
  if (kind === 'rocket') { b.box(W, 0.12, 0.6, 0, bodyY + 0.75, -L / 2 + 0.3, '#212121'); b.box(0.12, 0.45, 0.12, -0.7, bodyY + 0.5, -L / 2 + 0.3, '#212121'); b.box(0.12, 0.45, 0.12, 0.7, bodyY + 0.5, -L / 2 + 0.3, '#212121'); b.box(0.35, 0.02, L * 0.98, 0.35, bodyY + bodyH / 2 + 0.01, 0, '#ffffff'); b.box(0.35, 0.02, L * 0.98, -0.35, bodyY + bodyH / 2 + 0.01, 0, '#ffffff'); }
  if (kind === 'flash') { b.box(W - 0.3, 0.1, 0.5, 0, bodyY + 0.55, -L / 2 + 0.2, '#212121'); b.box(0.3, 0.02, L * 0.98, 0, bodyY + bodyH / 2 + 0.01, 0, '#ffffff'); }
  if (kind === 'nova') { b.box(W + 0.3, 0.1, 0.7, 0, bodyY + 0.7, -L / 2 + 0.2, '#111111'); for (const x of [-0.8, 0.8]) b.box(0.1, 0.5, 0.2, x, bodyY + 0.45, -L / 2 + 0.2, '#111111'); b.box(W - 0.2, 0.08, 0.6, 0, bodyY - 0.15, L / 2 + 0.1, '#111111'); b.box(0.5, 0.02, L * 0.98, 0, bodyY + bodyH / 2 + 0.01, 0, '#ffee58'); }
  if (kind === 'kart') { b.box(0.8, 0.5, 0.7, 0, bodyY + 0.4, -0.45, '#263238'); b.box(0.5, 0.05, 0.4, 0, bodyY + 0.9, 0.2, '#212121', 0.5, 0, 0); b.box(0.08, 0.5, 0.08, 0, bodyY + 0.55, 0.3, '#9e9e9e', 0.5, 0, 0); b.box(W + 0.2, 0.2, 0.2, 0, bodyY, L / 2 + 0.05, '#fafafa'); b.box(0.6, 0.6, 0.2, 0, bodyY + 0.4, -L / 2 - 0.05, '#fafafa'); }
  if (kind === 'monster') { for (const s of [-1, 1]) b.box(0.25, 0.25, 4.2, s * (W / 2 - 0.1), bodyY - 0.45, 0, '#37474f'); b.box(W - 0.4, 0.14, 0.2, 0, bodyY + 1.2, 0.3 - 0.3, '#ffeb3b'); b.box(W, 0.6, 0.1, 0, bodyY + 0.2, L / 2 + 0.1, '#212121'); }
  if (kind === 'limo') { b.box(W + 0.02, 0.06, L * 0.9, 0, bodyY + 0.1, 0, '#ffd54f'); b.box(0.5, 0.2, 0.1, 0, bodyY + bodyH / 2 + cabH + 0.1, cabZ + cabL / 2 - 0.2, '#212121'); }
  if (kind === 'hover') { b.box(W + 0.1, 0.12, L - 0.3, 0, bodyY - bodyH / 2, 0, '#eceff1'); b.box(0.4, 0.35, 1.4, 0, bodyY + bodyH / 2 + cabH + 0.1, -L / 2 + 0.9, '#b39ddb'); b.box(W + 0.5, 0.06, 0.5, 0, bodyY + 0.7, -L / 2 + 0.1, '#00e5ff'); }
  if (kind === 'taxi') { b.box(0.9, 0.3, 0.4, 0, bodyY + bodyH / 2 + cabH + 0.15, cabZ, '#212121'); lights.box(0.8, 0.22, 0.42, 0, bodyY + bodyH / 2 + cabH + 0.15, cabZ, '#fff59d'); b.box(W + 0.02, 0.18, L * 0.7, 0, bodyY, 0, '#212121'); }
  if (kind === 'police' || kind === 'cruiser') { b.box(W + 0.02, 0.32, L * 0.5, 0, bodyY + 0.02, 0, '#1a237e'); b.box(W * 0.7, 0.35, L * 0.42, 0, bodyY + bodyH / 2 + 0.01, L * 0.26, '#111111'); }
  // mirrors
  b.box(0.18, 0.12, 0.2, W / 2 + 0.08, bodyY + bodyH / 2 + 0.1, cabZ + cabL / 2 - 0.1, color);
  b.box(0.18, 0.12, 0.2, -W / 2 - 0.08, bodyY + bodyH / 2 + 0.1, cabZ + cabL / 2 - 0.1, color);
  // lights
  for (const s of [-1, 1]) {
    lights.box(0.45, 0.2, 0.06, s * (W / 2 - 0.35), bodyY + 0.1, L / 2 + 0.16, '#fffde7');
    lights.box(0.45, 0.18, 0.06, s * (W / 2 - 0.35), bodyY + 0.1, -L / 2 - 0.16, '#ff1744');
  }
  b.box(0.9, 0.18, 0.04, 0, bodyY - 0.15, L / 2 + 0.16, '#212121');
  // license plates, door seams and handles, headlight rims
  for (const sz of [1, -1]) { b.box(0.62, 0.22, 0.04, 0, bodyY - bodyH / 2 + 0.32, sz * (L / 2 + 0.17), '#fafafa'); b.box(0.48, 0.07, 0.045, 0, bodyY - bodyH / 2 + 0.32, sz * (L / 2 + 0.172), '#1a237e'); }
  if (cabL > 0 && kind !== 'kart') for (const sx of [1, -1]) {
    b.box(0.03, bodyH * 0.8, 0.04, sx * (W / 2 + 0.012), bodyY, cabZ + cabL / 2 - 0.05, '#1f1f1f');
    b.box(0.03, bodyH * 0.8, 0.04, sx * (W / 2 + 0.012), bodyY, cabZ - (cabL > 2.4 ? 0.1 : cabL / 2 - 0.1), '#1f1f1f');
    b.box(0.05, 0.06, 0.22, sx * (W / 2 + 0.025), bodyY + bodyH * 0.25, cabZ + cabL / 2 - 0.45, '#cfd8dc');
  }
  for (const s of [-1, 1]) b.box(0.55, 0.28, 0.05, s * (W / 2 - 0.35), bodyY + 0.1, L / 2 + 0.14, '#9e9e9e');
  if (kind === 'hover') for (const [x, z] of [[1, 1.5], [-1, 1.5], [1, -1.5], [-1, -1.5]]) { lights.cyl(0.55, 0.45, 0.14, x, 0.62, z, '#00e5ff', 0, 0, 0, 14); lights.cyl(0.9, 0.9, 0.04, x, 0.1, z, '#18ffff', 0, 0, 0, 14); }
  // v7.2: dark wheel arches above each wheel
  if (kind !== 'kart' && kind !== 'hover' && kind !== 'monster') for (const [ax, az] of [[wx, wz], [-wx, wz], [wx, -wz], [-wx, -wz]]) b.box(0.06, 0.42 * wr, 0.95 * wr, Math.sign(ax) * (W / 2 + 0.012), 0.5 * wr + 0.1, az, '#15171a');
  const wheels = [];
  const wPos = [[wx, wz], [-wx, wz], [wx, -wz], [-wx, -wz]];
  if (opts.merged) {
    for (const [x, z] of wPos) b.add(wheelGeo, new THREE.Matrix4().compose(new THREE.Vector3(x, 0.4 * wr, z), new THREE.Quaternion(), new THREE.Vector3(wr, wr, wr)), '#222222');
  }
  const body = new THREE.Mesh(b.build(), m.car || m.vc); body.castShadow = true;
  const lm = new THREE.Mesh(lights.build(), m.vcGlow);
  g.add(body, lm); g.userData.lights = lm;
  if (!opts.merged) for (const [x, z] of wPos) {
    const piv = new THREE.Group(); piv.position.set(x, 0.4 * wr, z);
    const w = new THREE.Mesh(wheelGeo, m.vc); w.scale.setScalar(wr); w.castShadow = true; piv.add(w); g.add(piv);
    wheels.push({ piv, w, front: z > 0 });
  }
  if (kind === 'police') {
    const bar = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.4), new THREE.MeshLambertMaterial({ color: 0x222222 }));
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.38), flashRed); r.position.set(-0.33, 0.15, 0);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.38), flashBlue); bl.position.set(0.33, 0.15, 0);
    bar.add(base, r, bl); bar.position.set(0, bodyY + bodyH / 2 + cabH + 0.06, cabZ); g.add(bar);
    g.userData.bar = bar;
  }
  g.userData.wheels = wheels; g.userData.wr = 0.4 * wr; g.userData.half = { w: W / 2, l: L / 2 };
  if (kind === 'hover') g.userData.wheels = [];
  return g;
}

export function makeBike(color, style = 'dirt') {
  const m = getMats();
  const g = new THREE.Group(), b = new Builder(), lights = new Builder();
  let wr = 0.42, wz = [0.95, -0.85], ww = 0.5;
  if (style === 'scooter') {
    wr = 0.3; wz = [0.78, -0.7]; ww = 0.6;
    b.box(0.5, 0.18, 1.1, 0, 0.42, -0.05, '#eeeeee'); // floorboard
    b.box(0.55, 0.45, 0.75, 0, 0.62, -0.45, color); b.box(0.46, 0.12, 0.6, 0, 0.9, -0.4, '#5d4037');
    b.box(0.5, 0.95, 0.22, 0, 0.85, 0.62, color, -0.2, 0, 0); b.box(0.7, 0.06, 0.06, 0, 1.35, 0.72, '#cfd8dc');
    b.box(0.3, 0.14, 0.3, 0, 0.45, 0.8, color); b.box(0.3, 0.2, 0.3, 0, 1.1, -0.85, '#bdbdbd'); // top box
    for (const sx of [-1, 1]) b.sphere(0.07, sx * 0.38, 1.4, 0.7, '#cfd8dc');
    lights.box(0.22, 0.16, 0.05, 0, 1.15, 0.76, '#fffde7'); lights.box(0.2, 0.08, 0.05, 0, 0.75, -0.84, '#ff1744');
  } else if (style === 'cruiser') {
    wr = 0.46; wz = [1.25, -0.95]; ww = 0.65;
    b.box(0.34, 0.22, 1.6, 0, 0.6, 0.05, '#212121'); b.box(0.42, 0.34, 0.75, 0, 0.92, 0.35, color); // tank
    b.box(0.5, 0.12, 0.6, 0, 0.78, -0.35, '#4e342e'); b.box(0.38, 0.3, 0.12, 0, 0.98, -0.66, '#4e342e');
    b.box(0.5, 0.36, 0.5, 0, 0.5, 0.1, '#9e9e9e'); for (const sx of [-1, 1]) { b.cyl(0.06, 0.06, 1.2, sx * 0.22, 0.38, -0.5, '#e0e0e0', Math.PI / 2, 0, 0); b.box(0.2, 0.32, 0.55, sx * 0.4, 0.66, -0.75, color); }
    b.box(0.08, 0.9, 0.08, 0, 0.8, 1.05, '#e0e0e0', -0.55, 0, 0); b.box(1.1, 0.06, 0.06, 0, 1.38, 0.85, '#e0e0e0'); b.box(0.22, 0.4, 0.05, 0, 1.45, 0.95, '#b3e5fc', -0.2, 0, 0);
    b.box(0.5, 0.08, 0.5, 0, 0.95, 1.2, color, 0.3, 0, 0); b.box(0.5, 0.08, 0.5, 0, 0.95, -1.05, color, -0.3, 0, 0);
    lights.sphere(0.13, 0, 1.15, 1.08, '#fffde7'); lights.box(0.18, 0.1, 0.05, 0, 0.98, -1.3, '#ff1744');
  } else if (style === 'sport') {
    wr = 0.4; wz = [0.95, -0.85]; ww = 0.6;
    b.box(0.42, 0.55, 1.25, 0, 0.85, 0.15, color); b.box(0.44, 0.3, 0.55, 0, 1.12, 0.35, color, -0.25, 0, 0); // fairing
    b.box(0.3, 0.12, 0.6, 0, 1.12, -0.35, '#212121'); b.box(0.32, 0.26, 0.55, 0, 1.12, -0.72, color, 0.35, 0, 0);
    b.box(0.3, 0.3, 0.12, 0, 1.32, 0.68, '#80deea', -0.6, 0, 0); b.box(0.34, 0.3, 0.4, 0, 0.55, 0.0, '#424242');
    b.box(0.08, 0.08, 0.9, 0.18, 0.55, -0.55, '#9e9e9e', 0.15, 0, 0); b.box(0.6, 0.05, 0.05, 0, 1.14, 0.62, '#212121');
    b.box(0.06, 0.4, 0.06, 0, 0.72, 0.85, '#9e9e9e', -0.3, 0, 0); b.box(0.45, 0.04, 0.9, 0, 0.88, 0.2, '#ffffff');
    lights.box(0.26, 0.1, 0.05, 0, 1.0, 0.8, '#fffde7'); lights.box(0.18, 0.06, 0.05, 0, 1.18, -0.98, '#ff1744');
  } else {
    b.box(0.3, 0.35, 1.2, 0, 0.85, 0, color);
    b.box(0.36, 0.2, 0.7, 0, 1.08, -0.2, '#212121');
    b.box(0.25, 0.4, 0.5, 0, 0.6, 0.05, '#616161');
    b.box(0.08, 0.7, 0.08, 0, 0.9, 0.75, '#9e9e9e', -0.35, 0, 0);
    b.box(0.8, 0.06, 0.06, 0, 1.25, 0.85, '#212121');
    b.box(0.35, 0.12, 0.6, 0, 0.95, 0.85, color, 0.3, 0, 0);
    b.box(0.08, 0.08, 0.9, 0, 0.6, -0.6, '#9e9e9e', 0.25, 0, 0);
    b.box(0.32, 0.08, 0.5, 0, 1.0, -0.75, color, -0.25, 0, 0); b.box(0.22, 0.2, 0.05, 0, 0.98, 0.98, '#ffffff');
    lights.box(0.2, 0.15, 0.05, 0, 1.05, 1.0, '#fffde7'); lights.box(0.16, 0.1, 0.05, 0, 1.0, -0.62, '#ff1744');
  }
  const lm = new THREE.Mesh(lights.build(), m.vcGlow);
  g.add(new THREE.Mesh(b.build(), m.vc), lm); g.userData.lights = lm;
  const wheels = [];
  for (const z of wz) {
    const piv = new THREE.Group(); piv.position.set(0, wr, z);
    const w = new THREE.Mesh(wheelGeo, m.vc); w.scale.set(ww * wr / 0.42, wr / 0.4, wr / 0.4); piv.add(w); g.add(piv); wheels.push({ piv, w, front: z > 0 });
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData.wheels = wheels; g.userData.wr = wr; g.userData.half = { w: 0.4, l: Math.max(1.2, wz[0] + wr) };
  return g;
}
export function makeBoat(color) {
  const m = getMats();
  const g = new THREE.Group(), b = new Builder();
  b.box(2.3, 0.9, 4.4, 0, 0.15, -0.4, color);
  b.add(new THREE.ConeGeometry(1.63, 2.0, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2), new THREE.Matrix4().compose(new THREE.Vector3(0, 0.15, 2.8), new THREE.Quaternion(), new THREE.Vector3(1, 0.39, 1)), color);
  b.box(2.32, 0.25, 4.4, 0, -0.18, -0.4, '#1565c0');
  b.box(2.0, 0.1, 3.8, 0, 0.62, -0.5, '#d7ccc8');
  b.box(1.8, 0.5, 0.08, 0, 1.0, 0.9, '#90caf9', -0.4, 0, 0);
  b.box(0.8, 0.5, 0.7, -0.4, 0.9, -0.4, '#37474f'); b.box(0.8, 0.5, 0.7, 0.45, 0.9, -0.4, '#37474f');
  b.box(0.5, 1.0, 0.5, 0, 0.5, -2.75, '#263238'); b.box(0.15, 0.7, 0.3, 0, -0.2, -2.9, '#263238');
  b.box(0.3, 0.3, 0.3, 0.4, 0.95, 0.5, '#212121');
  g.add(new THREE.Mesh(b.build(), m.vc));
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData.wheels = []; g.userData.half = { w: 1.2, l: 2.6 };
  return g;
}

export function makeHeli(color) {
  const m = getMats();
  const g = new THREE.Group(), b = new Builder();
  b.sphere(1.3, 0, 1.6, 0.2, color, 1.05, 1, 1.6, 14);
  b.sphere(1.0, 0, 1.75, 1.1, '#9ad1f2', 0.95, 0.85, 0.9, 12);
  b.cyl(0.25, 0.4, 4.4, 0, 1.8, -2.8, color, Math.PI / 2, 0, 0);
  b.box(0.15, 1.2, 0.9, 0, 2.3, -4.9, color);
  b.box(1.6, 0.1, 0.5, 0, 1.85, -4.6, color);
  for (const s of [-1, 1]) { b.box(0.12, 0.12, 3.4, s * 0.95, 0.12, 0.2, '#424242'); b.box(0.1, 0.65, 0.1, s * 0.85, 0.45, 0.9, '#424242', 0, 0, s * 0.2); b.box(0.1, 0.65, 0.1, s * 0.85, 0.45, -0.6, '#424242', 0, 0, s * 0.2); }
  b.cyl(0.18, 0.18, 0.5, 0, 2.95, 0.1, '#424242');
  b.box(0.06, 0.02, 2.3, 0.01, 1.62, 2.1, '#ffffff');
  g.add(new THREE.Mesh(b.build(), m.vc));
  const rb = new Builder(); rb.box(9, 0.06, 0.35, 0, 0, 0, '#263238'); rb.box(0.35, 0.06, 9, 0, 0, 0, '#263238'); rb.cyl(0.3, 0.3, 0.2, 0, 0, 0, '#455a64');
  const rotor = new THREE.Mesh(rb.build(), m.vc); rotor.position.set(0, 3.2, 0.1); g.add(rotor);
  const tb = new Builder(); tb.box(0.05, 1.5, 0.2, 0, 0, 0, '#263238'); tb.box(0.05, 0.2, 1.5, 0, 0, 0, '#263238');
  const tail = new THREE.Mesh(tb.build(), m.vc); tail.position.set(0.15, 2.3, -5.0); g.add(tail);
  const lights = new Builder(); lights.sphere(0.12, 0, 0.9, 2.3, '#fffde7'); lights.sphere(0.1, 0, 2.95, -5.35, '#ff1744');
  g.add(new THREE.Mesh(lights.build(), m.vcGlow));
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData.rotor = rotor; g.userData.tail = tail; g.userData.wheels = []; g.userData.half = { w: 1.4, l: 2.6 };
  return g;
}

export function makeVehicleModel(kind, color) {
  const t = VEH[kind].type;
  if (t === 'bike') return makeBike(color, VEH[kind].style);
  if (t === 'boat') return makeBoat(color);
  if (t === 'heli') return makeHeli(color);
  return makeCar(kind, color);
}

// People
const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#a5694f'];
const SHIRT = ['#e53935', '#ff7043', '#26a69a', '#ab47bc', '#9ccc65', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#f06292', '#ffffff', '#5d4037', '#3949ab', '#c0ca33'];
const PANTS = ['#455a64', '#8d6e63', '#7986cb', '#263238', '#3e2723', '#1565c0', '#37474f', '#4e342e', '#6d4c41', '#283593', '#f5f5f5'];
const HAIR = ['#ff6f91', '#7e57c2', '#26c6da', '#212121', '#4e342e', '#fbc02d', '#d84315', '#8d6e63', '#e0e0e0'];
const pick = a => a[(Math.random() * a.length) | 0];
const legGeo = new THREE.BoxGeometry(0.22, 0.9, 0.25).translate(0, -0.45, 0);
const armGeo = new THREE.BoxGeometry(0.16, 0.64, 0.18).translate(0, -0.3, 0);
const shoeGeo = new THREE.BoxGeometry(0.24, 0.12, 0.34).translate(0, -0.86, 0.04);
const limbCache = new Map();
function limbGeo(kind, a, b) { // one mesh per limb with vertex colors: sleeve + hand, or leg + shoe
  const key = kind + a + b; if (limbCache.has(key)) return limbCache.get(key);
  const g = new Builder();
  if (kind === 'arm') { g.box(0.16, 0.5, 0.18, 0, -0.22, 0, a); g.box(0.13, 0.16, 0.14, 0, -0.55, 0.01, b); }
  else { g.box(0.22, 0.82, 0.25, 0, -0.41, 0, a); g.box(0.24, 0.12, 0.34, 0, -0.86, 0.04, b); }
  const geo = g.build(); limbCache.set(key, geo); return geo;
}
const matCache = new Map();
const phoneGeo = (() => { const b = new Builder(); b.box(0.09, 0.16, 0.03, 0, 0, 0, '#212121'); b.box(0.07, 0.12, 0.01, 0, 0, 0.017, '#4fc3f7'); return b.build(); })();
function lam(c) { if (!matCache.has(c)) matCache.set(c, new THREE.MeshLambertMaterial({ color: c })); return matCache.get(c); }
export function makePerson(o = {}) {
  const m = getMats();
  const skin = o.skin || pick(SKIN), shirt = o.shirt || pick(SHIRT), pants = o.pants || pick(PANTS), hair = o.hair || pick(HAIR);
  const g = new THREE.Group();
  const b = new Builder();
  b.box(0.56, 0.66, 0.32, 0, 1.3, 0, shirt);
  b.box(0.58, 0.14, 0.34, 0, 0.98, 0, pants);
  b.box(0.16, 0.12, 0.16, 0, 1.68, 0, skin);
  b.box(0.38, 0.38, 0.36, 0, 1.9, 0, skin);
  b.box(0.4, 0.14, 0.38, 0, 2.12, -0.01, hair);
  b.box(0.4, 0.26, 0.08, 0, 1.98, -0.17, hair);
  b.box(0.1, 0.08, 0.02, -0.09, 1.93, 0.182, '#ffffff'); b.box(0.1, 0.08, 0.02, 0.09, 1.93, 0.182, '#ffffff');
  b.box(0.05, 0.06, 0.02, -0.08, 1.925, 0.19, '#1a1a1a'); b.box(0.05, 0.06, 0.02, 0.1, 1.925, 0.19, '#1a1a1a');
  b.box(0.1, 0.025, 0.02, -0.09, 1.995, 0.185, hair); b.box(0.1, 0.025, 0.02, 0.09, 1.995, 0.185, hair);
  b.box(0.06, 0.08, 0.05, 0, 1.87, 0.195, skin);
  b.box(0.14, 0.035, 0.02, 0, 1.8, 0.185, '#b5655a');
  b.box(0.04, 0.1, 0.08, -0.205, 1.9, 0, skin); b.box(0.04, 0.1, 0.08, 0.205, 1.9, 0, skin);
  b.box(0.3, 0.06, 0.02, 0, 1.6, 0.165, shirt === '#ffffff' ? '#e0e0e0' : '#ffffff');
  if (o.cap) { b.box(0.42, 0.12, 0.42, 0, 2.17, 0, o.cap); b.box(0.36, 0.05, 0.25, 0, 2.13, 0.3, o.cap); }
  if (o.backpack) b.box(0.42, 0.48, 0.18, 0, 1.3, -0.25, o.backpack);
  const npc = Object.keys(o).length === 0;
  const style = npc ? Math.random() : 1;
  if (npc) {
    // more variety: hats, long hair, glasses, skirts, bags
    if (style < 0.12) { b.box(0.7, 0.04, 0.7, 0, 2.17, 0, pick(['#fff3e0', '#d7ccc8', '#ffe082'])); b.box(0.42, 0.14, 0.42, 0, 2.24, 0, pick(['#e57373', '#4fc3f7', '#fff3e0'])); }
    else if (style < 0.24) b.box(0.42, 0.16, 0.42, 0, 2.2, 0, pick(['#d32f2f', '#1976d2', '#fbc02d', '#388e3c', '#7b1fa2']));
    else if (style < 0.34) { b.box(0.42, 0.12, 0.42, 0, 2.17, 0, pick(['#212121', '#c62828', '#1565c0'])); b.box(0.36, 0.05, 0.25, 0, 2.13, 0.3, pick(['#212121', '#c62828', '#1565c0'])); }
    if (Math.random() < 0.35) b.box(0.42, 0.5, 0.1, 0, 1.78, -0.2, hair);
    if (Math.random() < 0.2) { b.box(0.36, 0.07, 0.03, 0, 1.94, 0.19, '#111111'); }
    if (Math.random() < 0.25) b.box(0.62, 0.32, 0.38, 0, 0.82, 0, pick(['#e91e63', '#7e57c2', '#26a69a', '#ffb74d']));
    if (Math.random() < 0.2) b.box(0.12, 0.4, 0.3, 0.38, 1.0, 0, pick(['#6d4c41', '#ad1457', '#37474f']));
    if (Math.random() < 0.25) b.box(0.58, 0.08, 0.34, 0, 1.55, 0.005, pick(['#ffffff', '#ffeb3b', '#212121']));
    if (Math.random() < 0.26) b.box(0.38, 0.44, 0.17, 0, 1.32, -0.24, pick(['#ff7043', '#29b6f6', '#66bb6a', '#ab47bc', '#ffca28', '#ef5350']));
    // v7.2: more looks: striped tees, hoodies, jackets, beanies, ponytails, scarves
    const lk = Math.random();
    if (lk < 0.18) for (let y = 1.1; y < 1.6; y += 0.16) b.box(0.585, 0.06, 0.335, 0, y, 0, '#ffffff');
    else if (lk < 0.3) { b.box(0.62, 0.5, 0.36, 0, 1.38, 0, pick(['#37474f', '#7b1fa2', '#00796b', '#bf360c'])); b.box(0.4, 0.14, 0.14, 0, 1.64, -0.2, '#37474f'); }
    else if (lk < 0.4) b.box(0.4, 0.2, 0.4, 0, 2.2, 0, pick(['#e91e63', '#00bcd4', '#ff9800', '#8bc34a']));
    else if (lk < 0.5) { b.box(0.12, 0.32, 0.12, 0, 2.0, -0.3, hair); b.box(0.1, 0.1, 0.1, 0, 1.82, -0.3, hair); }
    else if (lk < 0.58) b.box(0.4, 0.1, 0.38, 0, 1.66, 0.01, pick(['#e53935', '#fdd835', '#43a047']));
  }
  const body = new THREE.Mesh(b.build(), m.vc); body.castShadow = true;
  g.add(body);
  const mk = (geo, mt, x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); const mm = new THREE.Mesh(geo, mt); mm.castShadow = true; p.add(mm); g.add(p); return p; };
  const shoe = o.shoe || (npc ? pick(['#212121', '#212121', '#ffffff', '#6d4c41', '#c62828']) : '#212121');
  const lg = limbGeo('leg', pants, shoe), ag = limbGeo('arm', shirt, skin);
  const legL = mk(lg, m.vc, -0.13, 0.95), legR = mk(lg, m.vc, 0.13, 0.95);
  const armL = mk(ag, m.vc, -0.37, 1.58), armR = mk(ag, m.vc, 0.37, 1.58);
  if (o.phone || (npc && Math.random() < 0.12)) { const ph = new THREE.Mesh(phoneGeo, m.vc); ph.position.set(0, -0.6, 0.08); armR.add(ph); g.userData_phone = ph; }
  g.userData = { legL, legR, armL, armR, body, phone: g.userData_phone || null }; delete g.userData_phone;
  if (npc) g.scale.setScalar(0.9 + Math.random() * 0.16);
  return g;
}
export function animatePerson(p, phase, amt, mode = 'walk') {
  const u = p.userData;
  if (mode === 'swim') {
    u.legL.rotation.x = Math.sin(phase * 2) * 0.4; u.legR.rotation.x = -Math.sin(phase * 2) * 0.4;
    u.armL.rotation.x = -Math.PI + Math.sin(phase) * 1.4; u.armR.rotation.x = -Math.PI - Math.sin(phase) * 1.4;
    return;
  }
  if (mode === 'wave') { u.legL.rotation.x = u.legR.rotation.x = 0; u.armL.rotation.x = 0; u.armL.rotation.z = 0; u.armR.rotation.x = -2.7; u.armR.rotation.z = 0.25 + Math.sin(phase * 4) * 0.35; return; }
  if (mode === 'phone') { u.legL.rotation.x = u.legR.rotation.x = 0; u.armL.rotation.x = Math.sin(phase) * 0.05; u.armL.rotation.z = 0; u.armR.rotation.x = -2.2; u.armR.rotation.z = 0.75; return; }
  if (mode === 'sit') { u.legL.rotation.x = u.legR.rotation.x = -1.4; u.armL.rotation.x = u.armR.rotation.x = -1.0; return; }
  if (mode === 'air') { u.legL.rotation.x = 0.5; u.legR.rotation.x = -0.3; u.armL.rotation.x = u.armR.rotation.x = -2.6; u.armL.rotation.z = -0.3; u.armR.rotation.z = 0.3; return; }
  if (mode === 'cheer') { u.armL.rotation.x = u.armR.rotation.x = -2.9 + Math.sin(phase * 3) * 0.3; u.legL.rotation.x = u.legR.rotation.x = 0; return; }
  u.armL.rotation.z = 0; u.armR.rotation.z = 0;
  const s = Math.sin(phase) * amt;
  u.legL.rotation.x = s; u.legR.rotation.x = -s;
  u.armL.rotation.x = -s * 0.8; u.armR.rotation.x = s * 0.8;
}

// Little spinning stars over a bumped person's head
const starShape = (() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.08 : 0.2, a = i / 10 * Math.PI * 2; i ? s.lineTo(Math.sin(a) * r, Math.cos(a) * r) : s.moveTo(0, r); } return new THREE.ShapeGeometry(s); })();
const starMat = new THREE.MeshBasicMaterial({ color: 0xffeb3b, side: THREE.DoubleSide });
export function makeDizzy() {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(starShape, starMat); const a = i / 4 * Math.PI * 2; s.position.set(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45); g.add(s); }
  return g;
}

// Collectible star
export const bigStarGeo = new THREE.ExtrudeGeometry((() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.35 : 0.85, a = i / 10 * Math.PI * 2; i ? s.lineTo(Math.sin(a) * r, Math.cos(a) * r) : s.moveTo(0, r); } return s; })(), { depth: 0.25, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1 }).translate(0, 0, -0.125);

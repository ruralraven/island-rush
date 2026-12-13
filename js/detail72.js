// v7.2 detail pass: window ledges, AC units, striped awnings and rooftop rails on the brick buildings,
// soft ground-shadow strips at building bases, road wear, cracks and curb drains, hedges, flower beds and bushes
// on the lawns, falling leaves, little birds that fly off when you walk up, and a sun glow on desktop.
// Everything is merged or instanced. Phone lite mode gets reduced versions.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { lots, skyBoxes, lawns, townTrees, getMats, TX, TZ, ROAD_HW, TOWN_Y } from './world.js';
import { Builder, canvasTex } from './util.js';

let rng = 7202; const rn = () => (rng = (rng * 16807) % 2147483647) / 2147483647;
const rg = (a, b) => a + (b - a) * rn();
const pk = a => a[(rn() * a.length) | 0];
let leaves = null, leafData = [], birds = null, birdData = [], glowEl = null;
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();

function buildings(scene) {
  const b = new Builder(), m = getMats(), lite = G.lite;
  const SIDE = TOWN_Y + 0.3;
  for (const L of lots) {
    const top = L.y0 + L.h, rows = Math.floor(L.h / 3.6);
    const faces = [[L.x0, L.x1, L.z1, 0, 1], [L.x0, L.x1, L.z0, 0, -1], [L.z0, L.z1, L.x1, 1, 1], [L.z0, L.z1, L.x0, 1, -1]]; // [a, b, fixed, axis, sign]
    for (const [a, c, fixed, ax, sg] of faces) {
      const len = c - a, cols = Math.max(1, Math.round(len / 4)), cw = len / cols, mid = (a + c) / 2;
      for (let r = 1; r < rows; r += lite ? 2 : 1) {
        const y = L.y0 + r * 3.6 + 0.93;
        // continuous window-sill ledge
        if (ax === 0) b.box(len, 0.1, 0.32, mid, y, fixed + sg * 0.14, '#d8d1c4'); else b.box(0.32, 0.1, len, fixed + sg * 0.14, y, mid, '#d8d1c4');
        // a few window air conditioners
        if (!lite || r < 3) for (let k = 0; k < cols; k++) {
          if (rn() > (lite ? 0.12 : 0.2)) continue;
          const u = a + (k + 0.5) * cw + rg(-0.6, 0.6);
          if (ax === 0) { b.box(0.95, 0.55, 0.5, u, y + 0.33, fixed + sg * 0.3, '#d0d3d6'); b.box(0.8, 0.12, 0.04, u, y + 0.3, fixed + sg * 0.56, '#7d848a'); }
          else { b.box(0.5, 0.55, 0.95, fixed + sg * 0.3, y + 0.33, u, '#d0d3d6'); b.box(0.04, 0.12, 0.8, fixed + sg * 0.56, y + 0.3, u, '#7d848a'); }
        }
      }
      // ground-floor shop-front trim: dark kick plate and a lintel band
      if (ax === 0) { b.box(len, 0.5, 0.2, mid, L.y0 + 0.55, fixed + sg * 0.1, '#5c4a3c'); b.box(len, 0.28, 0.3, mid, L.y0 + 3.6, fixed + sg * 0.15, '#c9bfae'); }
      else { b.box(0.2, 0.5, len, fixed + sg * 0.1, L.y0 + 0.55, mid, '#5c4a3c'); b.box(0.3, 0.28, len, fixed + sg * 0.15, L.y0 + 3.6, mid, '#c9bfae'); }
    }
    // striped awnings over the shop windows (front, +z side)
    const cx = (L.x0 + L.x1) / 2, w = L.x1 - L.x0, aw = Math.min(w * 0.28, 4.2);
    for (const side of [-1, 1]) {
      const ax0 = cx + side * (w * 0.31);
      if (ax0 - aw / 2 < L.x0 + 0.5 || ax0 + aw / 2 > L.x1 - 0.5) continue;
      const ns = Math.max(4, Math.round(aw / 0.55)), sw = aw / ns, col = pk(['#d63a3a', '#2a8f6f', '#2f6fb5', '#e69b2e']);
      for (let s = 0; s < ns; s++) b.box(sw, 0.12, 1.5, ax0 - aw / 2 + (s + 0.5) * sw, L.y0 + 2.9, L.z1 + 0.8, s % 2 ? '#f6f1e6' : col, -0.28, 0, 0);
      b.box(aw, 0.18, 0.05, ax0, L.y0 + 2.55, L.z1 + 1.5, col); // front valance
    }
    // rooftop safety railing on shorter roofs
    if (L.h < 30) {
      const y = top + 1.1, x0 = L.x0 + 0.3, x1 = L.x1 - 0.3, z0 = L.z0 + 0.3, z1 = L.z1 - 0.3, rc = '#8c949b';
      b.box(x1 - x0, 0.07, 0.07, (x0 + x1) / 2, y, z0, rc); b.box(x1 - x0, 0.07, 0.07, (x0 + x1) / 2, y, z1, rc);
      b.box(0.07, 0.07, z1 - z0, x0, y, (z0 + z1) / 2, rc); b.box(0.07, 0.07, z1 - z0, x1, y, (z0 + z1) / 2, rc);
      if (!lite) for (let x = x0; x <= x1 + 0.01; x += 2.6) { b.box(0.07, 0.8, 0.07, x, y - 0.4, z0, rc); b.box(0.07, 0.8, 0.07, x, y - 0.4, z1, rc); }
    }
  }
  const mesh = new THREE.Mesh(b.build(), m.vc); mesh.castShadow = false; mesh.receiveShadow = !G.lite; scene.add(mesh);
}

// soft dark strips on the ground along building walls (cheap ambient-occlusion look)
function groundShade(scene) {
  const tex = canvasTex(16, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(10,8,6,0.55)'); gr.addColorStop(0.35, 'rgba(10,8,6,0.22)'); gr.addColorStop(1, 'rgba(10,8,6,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, false);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const pos = [], uv = [];
  const strip = (x0, z0, x1, z1, nx, nz, d, y) => { // wall edge (x0,z0)-(x1,z1), pushed out by d along (nx,nz)
    const p = [[x0, z0, 0], [x1, z1, 0], [x1 + nx * d, z1 + nz * d, 1], [x0 + nx * d, z0 + nz * d, 1]];
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(p[i][0], y, p[i][1]); uv.push(0.5, p[i][2]); }
  };
  const box = (x0, x1, z0, z1, y, d = 2.6) => {
    strip(x0, z1, x1, z1, 0, 1, d, y); strip(x1, z0, x0, z0, 0, -1, d, y); strip(x1, z1, x1, z0, 1, 0, d, y); strip(x0, z0, x0, z1, -1, 0, d, y);
  };
  for (const L of lots) box(L.x0, L.x1, L.z0, L.z1, TOWN_Y + 0.335);
  const seen = new Set();
  for (const k of skyBoxes) { const key = Math.round(k.x0) + ',' + Math.round(k.z0); if (k.y0 > TOWN_Y + 1 || seen.has(key)) continue; seen.add(key); box(k.x0, k.x1, k.z0, k.z1, TOWN_Y + 0.4, 3.2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = 2; scene.add(mesh);
}

// road wear: patches, cracks, oil stains and curb drains
function streets(scene) {
  const b = new Builder(), SY = TOWN_Y + 0.075, lite = G.lite;
  const nP = lite ? 60 : 170;
  for (let k = 0; k < nP; k++) {
    const vert = rn() < 0.5;
    const x = vert ? pk(TX) + rg(-4.5, 4.5) : rg(TX[0] + 14, TX[5] - 14), z = vert ? rg(TZ[0] + 14, TZ[4] - 14) : pk(TZ) + rg(-4.5, 4.5);
    const t = rn();
    if (t < 0.4) b.box(rg(0.8, 2.4), 0.01, rg(0.8, 1.8), x, SY, z, pk(['#44474d', '#4a4d53', '#3f4247']), 0, rg(-0.3, 0.3), 0); // patched asphalt
    else if (t < 0.55) b.cyl(rg(0.4, 0.9), rg(0.4, 0.9), 0.01, x, SY, z, '#2a2c30', 0, 0, 0, 8); // oil stain
    else { // crack: a short zig-zag of thin dark bars
      let cx = x, cz = z, a = rg(0, 6.28);
      for (let s = 0; s < (lite ? 3 : 5); s++) { const l = rg(0.5, 1.3); b.box(0.05, 0.01, l, cx + Math.sin(a) * l / 2, SY, cz + Math.cos(a) * l / 2, '#26282b', 0, a, 0); cx += Math.sin(a) * l; cz += Math.cos(a) * l; a += rg(-0.8, 0.8); }
    }
  }
  // curb drains along the road edge of every block
  for (let i = 0; i < TX.length - 1; i++) for (let j = 0; j < TZ.length - 1; j++) {
    const bx0 = TX[i] + ROAD_HW, bx1 = TX[i + 1] - ROAD_HW, bz0 = TZ[j] + ROAD_HW, bz1 = TZ[j + 1] - ROAD_HW;
    for (const f of lite ? [0.3] : [0.28, 0.72]) {
      const x = bx0 + (bx1 - bx0) * f, z = bz0 + (bz1 - bz0) * f;
      for (const [px, pz, ry] of [[x, bz0 - 0.4, 0], [x, bz1 + 0.4, 0], [bx0 - 0.4, z, Math.PI / 2], [bx1 + 0.4, z, Math.PI / 2]]) {
        b.box(0.9, 0.012, 0.32, px, SY + 0.004, pz, '#1c1e21', 0, ry, 0);
        if (!lite) for (let s = -1; s <= 1; s++) b.box(0.05, 0.016, 0.26, px + Math.cos(ry) * s * 0.28, SY + 0.012, pz - Math.sin(ry) * s * 0.28, '#4b4f55', 0, ry, 0);
      }
    }
  }
  const mesh = new THREE.Mesh(b.build(), getMats().paint); scene.add(mesh);
}

// hedges, flower beds and small bushes on the lawns
function gardens(scene) {
  const b = new Builder(), lite = G.lite;
  const greens = ['#2f7a2c', '#3a8a33', '#2a6e2a', '#46963a'], flowers = ['#ff6fa5', '#ffd23f', '#ff5252', '#c77dff', '#ffffff', '#ff9a3c'];
  const hedge = (x, z, ry, len, y) => {
    if (ry) b.box(0.9, 0.8, len, x, y + 0.4, z, pk(greens)); else b.box(len, 0.8, 0.9, x, y + 0.4, z, pk(greens));
    if (!lite) b.sphere(0.5, x, y + 0.82, z, pk(greens), ry ? 0.9 : len / 1.1, 0.5, ry ? len / 1.1 : 0.9, 5);
  };
  for (const l of lawns) {
    const y = l.y, cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2, hw = (l.x1 - l.x0) / 2, hd = (l.z1 - l.z0) / 2, seg = 2.6;
    const gap = l.plaza ? 4.2 : 5.5;
    for (let u = -hw + 2; u < hw - 2; u += seg + 0.5) { if (Math.abs(u + seg / 2) < gap) continue; hedge(cx + u + seg / 2, l.z1 - 1.2, 0, seg, y); if (!l.plaza || !lite) hedge(cx + u + seg / 2, l.z0 + 1.2, 0, seg, y); }
    for (let u = -hd + 2; u < hd - 2; u += seg + 0.5) { if (Math.abs(u + seg / 2) < gap) continue; hedge(l.x0 + 1.2, cz + u + seg / 2, 1, seg, y); hedge(l.x1 - 1.2, cz + u + seg / 2, 1, seg, y); }
    // flower beds in the corners
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const bx = cx + sx * (hw - 6), bz = cz + sz * (hd - 6);
      b.cyl(2.2, 2.4, 0.3, bx, y + 0.15, bz, '#6d5a47', 0, 0, 0, lite ? 8 : 12); b.cyl(2.0, 2.0, 0.34, bx, y + 0.17, bz, '#4a3626', 0, 0, 0, lite ? 8 : 12);
      const nf = lite ? 9 : 26;
      for (let k = 0; k < nf; k++) { const a = rn() * 6.28, r = Math.sqrt(rn()) * 1.8; b.sphere(0.2, bx + Math.cos(a) * r, y + 0.5, bz + Math.sin(a) * r, pk(flowers), 1, 1, 1, 4); }
      for (let k = 0; k < (lite ? 3 : 8); k++) { const a = rn() * 6.28, r = Math.sqrt(rn()) * 1.6; b.sphere(0.35, bx + Math.cos(a) * r, y + 0.4, bz + Math.sin(a) * r, pk(greens), 1, 0.8, 1, 5); }
    }
    // a few small round bushes
    for (let k = 0; k < (lite ? 2 : 5); k++) { const bx = rg(l.x0 + 8, l.x1 - 8), bz = rg(l.z0 + 8, l.z1 - 8); if (Math.hypot(bx - cx, bz - cz) < 11) continue; b.sphere(0.8, bx, y + 0.5, bz, pk(greens), 1.2, 0.8, 1.1, lite ? 5 : 7); b.sphere(0.5, bx + 0.7, y + 0.35, bz + 0.3, pk(greens), 1, 0.8, 1, 5); }
  }
  scene.add(new THREE.Mesh(b.build(), getMats().vc));
}

function buildLeaves(scene) {
  const n = G.lite ? 14 : 55;
  const geo = new THREE.PlaneGeometry(0.2, 0.26);
  leaves = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: 0xffffff }), n);
  leaves.frustumCulled = false;
  const cols = ['#5ea23f', '#86b548', '#c9a43a', '#d9892e', '#6fb04c'];
  for (let i = 0; i < n; i++) { leaves.setColorAt(i, C.set(cols[i % cols.length])); leafData.push({ tree: null, x: 0, y: -99, z: 0, t: rn() * 6, v: rg(0.5, 1.0), r: rn() * 6 }); M4.makeScale(0, 0, 0); leaves.setMatrixAt(i, M4); }
  scene.add(leaves);
}
function buildBirds(scene) {
  const n = G.lite ? 4 : 10;
  const b = new Builder();
  b.sphere(0.13, 0, 0.16, 0, '#8a6a4a', 1, 0.85, 1.5, 5); b.sphere(0.08, 0, 0.24, 0.17, '#8a6a4a', 1, 1, 1, 5); b.box(0.04, 0.03, 0.08, 0, 0.23, 0.27, '#f5a623');
  b.box(0.5, 0.02, 0.14, 0, 0.2, 0, '#6e5238'); b.box(0.1, 0.02, 0.18, 0, 0.16, -0.22, '#6e5238');
  birds = new THREE.InstancedMesh(b.build(), getMats().vc, n); birds.frustumCulled = false;
  const tint = ['#ffffff', '#c9c2bb', '#d98a6a', '#b7b7c0'];
  for (let i = 0; i < n; i++) {
    const l = lawns[i % lawns.length];
    birdData.push({ hx: rg(l.x0 + 10, l.x1 - 10), hz: rg(l.z0 + 10, l.z1 - 10), y: l.y, state: 'perch', t: rn() * 9, vx: 0, vz: 0, fy: 0, px: 0, pz: 0, back: 0, yaw: rn() * 6.28 });
    birds.setColorAt(i, C.set(tint[i % tint.length]));
    const d = birdData[i]; d.px = d.hx; d.pz = d.hz;
  }
  scene.add(birds);
}

export function initDetail72(scene) {
  buildings(scene); groundShade(scene); streets(scene); gardens(scene); buildLeaves(scene); buildBirds(scene);
  if (!G.lite) {
    glowEl = document.createElement('div'); glowEl.id = 'sunglow';
    const app = document.getElementById('app') || document.body; app.insertBefore(glowEl, document.getElementById('hud') || null);
  }
}

const _p = new THREE.Vector3(), _f = new THREE.Vector3();
export function updateDetail72(dt, focus, camera) {
  if (!leaves || !focus) return;
  const t = G.time, fx = focus.x, fz = focus.z, indoor = fx > 2900;
  // ---- falling leaves from trees near the player ----
  if (!indoor && townTrees.length) {
    let k = 0;
    for (const d of leafData) {
      if (!d.tree || d.y <= d.gy) {
        // pick a close tree to shed from
        const tr = townTrees[(rn() * townTrees.length) | 0];
        if (tr && Math.hypot(tr[0] - fx, tr[1] - fz) < 45) { d.tree = tr; d.x = tr[0] + rg(-1.8, 1.8); d.z = tr[1] + rg(-1.8, 1.8); d.y = TOWN_Y + rg(4.5, 6.5); d.gy = TOWN_Y + 0.3; d.v = rg(0.5, 1); }
        else { d.tree = null; d.y = -99; d.gy = -98; }
      } else {
        d.y -= d.v * dt; d.t += dt; d.x += Math.sin(d.t * 1.6 + d.r) * 0.6 * dt + 0.25 * dt; d.z += Math.cos(d.t * 1.3 + d.r) * 0.5 * dt;
      }
      if (d.y > -90) { E.set(d.t * 2 + d.r, d.t * 1.3, d.t * 1.7); Q.setFromEuler(E); V.set(d.x, d.y, d.z); S.set(1, 1, 1); } else { V.set(0, -99, 0); S.set(0, 0, 0); Q.identity(); }
      leaves.setMatrixAt(k++, M4.compose(V, Q, S));
    }
    leaves.instanceMatrix.needsUpdate = true;
  }
  // ---- birds ----
  for (let i = 0; i < birdData.length; i++) {
    const d = birdData[i], dist = Math.hypot(d.px - fx, d.pz - fz);
    let y = d.y, sx = 1, flap = 0;
    if (d.state === 'perch') {
      d.t += dt; y = d.y + Math.max(0, Math.sin(d.t * 3 + i)) * 0.03; sx = 1;
      if (dist < 7.5 || (G.player && G.player.vehicle && dist < 18)) { d.state = 'fly'; d.fy = 0; const a = Math.atan2(d.px - fx, d.pz - fz) + rg(-0.7, 0.7); d.vx = Math.sin(a) * 7; d.vz = Math.cos(a) * 7; d.yaw = a; d.back = 0; }
    } else {
      d.fy += dt * 4.5; d.px += d.vx * dt; d.pz += d.vz * dt; y = d.y + d.fy; flap = 1; sx = 0.45 + 0.55 * Math.abs(Math.sin(t * 16 + i));
      if (d.fy > 45) { d.state = 'gone'; d.back = 0; }
    }
    if (d.state === 'gone') { d.back += dt; y = -99; if (d.back > 25 && dist > 28) { d.state = 'perch'; d.px = d.hx; d.pz = d.hz; } }
    E.set(flap ? -0.4 : 0, d.yaw, 0); Q.setFromEuler(E); V.set(d.px, y, d.pz); S.set(sx, 1, 1);
    birds.setMatrixAt(i, M4.compose(V, Q, S.set(sx, d.state === 'gone' ? 0 : 1, 1)));
  }
  birds.instanceMatrix.needsUpdate = true;
  // ---- sun glow overlay (desktop) ----
  if (glowEl && G.sunDir) {
    _p.copy(camera.position).addScaledVector(G.sunDir, 1000).project(camera);
    camera.getWorldDirection(_f);
    const facing = Math.max(0, _f.dot(G.sunDir)), a = (G.gold || 0) * Math.pow(facing, 2.2) * (indoor ? 0 : 1);
    if (a < 0.02 || _p.z > 1) { glowEl.style.opacity = 0; }
    else { glowEl.style.opacity = Math.min(0.75, a * 0.9).toFixed(3); glowEl.style.left = ((_p.x * 0.5 + 0.5) * 100).toFixed(1) + '%'; glowEl.style.top = ((-_p.y * 0.5 + 0.5) * 100).toFixed(1) + '%'; }
  }
}

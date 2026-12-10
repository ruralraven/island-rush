// v5: close-up effects. One particle system (one draw call) for dust, splashes, wake,
// chimney smoke, leaves, star sparkles and fireflies, plus street light pools,
// headlight beams, puddles, road cracks and people sitting on benches.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { Builder, canvasTex, mat, smooth } from './util.js';
import { TOWN_Y, TX, TZ, ROAD_HW, TOWN, POI, starSpots, houseSpots, terrainH, isRoad, inTown, waveH, getMats } from './world.js';
import { benchSpots } from './detail.js';
import { makePerson, animatePerson } from './models.js';

let N = 0, pos, col, size, vel, life, maxLife, grav, grow, baseA, pts, ptsMat, head = 0;
let pools = null, poolMat = null, beam = null, beamMat = null;
const T = { smoke: 0, leaf: 0, spark: 0, fly: 0, dust: 0, wake: 0 };
let prevMode = 'foot', prevSunk = 0;
const sitters = [];

function softTex() {
  return canvasTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, false);
}

export function emit(x, y, z, vx, vy, vz, r, g, b, a, sz, lf, gr = 0, gw = 0) {
  const i = head; head = (head + 1) % N;
  pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
  vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
  col[i * 4] = r; col[i * 4 + 1] = g; col[i * 4 + 2] = b; col[i * 4 + 3] = a; baseA[i] = a;
  size[i] = sz; life[i] = lf; maxLife[i] = lf; grav[i] = gr; grow[i] = gw;
}
export function burst(x, y, z, n, r, g, b, spd = 4, up = 3, sz = 0.6) {
  for (let k = 0; k < n; k++) emit(x, y, z, (Math.random() - 0.5) * spd, Math.random() * up + up * 0.4, (Math.random() - 0.5) * spd, r, g, b, 0.9, sz * (0.6 + Math.random() * 0.8), 0.6 + Math.random() * 0.6, -9, 0.4);
}

export function initEffects(scene) {
  const lite = G.lite, m = getMats();
  N = lite ? 260 : 720;
  pos = new Float32Array(N * 3); col = new Float32Array(N * 4); size = new Float32Array(N);
  vel = new Float32Array(N * 3); life = new Float32Array(N); maxLife = new Float32Array(N); grav = new Float32Array(N); grow = new Float32Array(N); baseA = new Float32Array(N);
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -999;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  ptsMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: softTex() }, uScale: { value: 400 } },
    vertexShader: 'attribute float size; attribute vec4 color; varying vec4 vC; uniform float uScale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; varying vec4 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a); if (gl_FragColor.a < 0.01) discard; }',
  });
  pts = new THREE.Points(geo, ptsMat); pts.frustumCulled = false; pts.renderOrder = 3; scene.add(pts);

  // street light pools (one instanced mesh)
  const lamps = POI.lampPos || [];
  const poolTex = canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,226,160,0.9)'); gr.addColorStop(0.5, 'rgba(255,214,140,0.35)'); gr.addColorStop(1, 'rgba(255,210,130,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, false);
  poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), poolMat, Math.max(1, lamps.length));
  lamps.forEach(([x, z, r], k) => pools.setMatrixAt(k, mat(x + Math.sin(r) * 1.2, TOWN_Y + 0.33, z + Math.cos(r) * 1.2, 0)));
  pools.renderOrder = 2; pools.visible = false; scene.add(pools);

  // headlight beam that rides on the player's car at night
  const beamTex = canvasTex(64, 128, (g, w, h) => { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(255,248,220,0.85)'); gr.addColorStop(1, 'rgba(255,248,220,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(w * 0.35, h); g.lineTo(w * 0.65, h); g.lineTo(w, 0); g.lineTo(0, 0); g.fill(); }, false);
  beamMat = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  beam = new THREE.Mesh(new THREE.PlaneGeometry(6, 14).rotateX(-Math.PI / 2), beamMat); beam.renderOrder = 2; beam.visible = false;

  // puddles and road cracks in town
  const pb = [];
  for (let k = 0; k < (lite ? 14 : 40); k++) {
    const vert = Math.random() < 0.5;
    const x = vert ? TX[Math.random() * TX.length | 0] + (Math.random() - 0.5) * 8 : TOWN.x0 + 20 + Math.random() * (TOWN.x1 - TOWN.x0 - 40);
    const z = vert ? TOWN.z0 + 20 + Math.random() * (TOWN.z1 - TOWN.z0 - 40) : TZ[Math.random() * TZ.length | 0] + (Math.random() - 0.5) * 8;
    pb.push([x, z, 0.8 + Math.random() * 1.6, Math.random() * 3]);
  }
  const puddles = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x3d5566, specular: 0xbfd8ff, shininess: 120, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), pb.length);
  pb.forEach(([x, z, s, r], k) => puddles.setMatrixAt(k, mat(x, TOWN_Y + 0.075, z, r, s * 1.5, 1, s)));
  puddles.renderOrder = 2; scene.add(puddles);
  const cr = new Builder();
  for (let k = 0; k < (lite ? 30 : 90); k++) {
    const vert = Math.random() < 0.5;
    let x = vert ? TX[Math.random() * TX.length | 0] + (Math.random() - 0.5) * 9 : TOWN.x0 + 20 + Math.random() * (TOWN.x1 - TOWN.x0 - 40);
    let z = vert ? TOWN.z0 + 20 + Math.random() * (TOWN.z1 - TOWN.z0 - 40) : TZ[Math.random() * TZ.length | 0] + (Math.random() - 0.5) * 9;
    let a = Math.random() * 6.28;
    for (let q = 0; q < 4; q++) { const L = 0.6 + Math.random() * 1.2; cr.box(0.06, 0.01, L, x + Math.sin(a) * L / 2, TOWN_Y + 0.072, z + Math.cos(a) * L / 2, '#2a2c30', 0, a, 0); x += Math.sin(a) * L; z += Math.cos(a) * L; a += (Math.random() - 0.5) * 1.4; }
  }
  if (!cr.empty) scene.add(new THREE.Mesh(cr.build(), m.paint));

  // people sitting on benches
  const nSit = Math.min(benchSpots.length, lite ? 3 : 12);
  for (let k = 0; k < nSit; k++) {
    const [x, z, yaw] = benchSpots[(k * 7) % benchSpots.length];
    if (sitters.some(s => Math.hypot(s.x - x, s.z - z) < 2)) continue;
    const pm = makePerson(); const s = Math.sin(yaw), c = Math.cos(yaw);
    pm.position.set(x + s * 0.12, TOWN_Y + 0.3 + 0.53 - 0.95 * pm.scale.y, z + c * 0.12); pm.rotation.y = yaw + Math.PI;
    animatePerson(pm, 0, 0, 'sit'); scene.add(pm);
    sitters.push({ m: pm, x, z, ph: Math.random() * 6 });
  }
  if (benchSpots.length) window.__benches = benchSpots[0];
  window.__fx = { N, sitters: sitters.length, pools: lamps.length, puddles: pb.length, alive: () => { let n = 0; for (let i = 0; i < N; i++) if (life[i] > 0) n++; return n; } };
}

export function updateEffects(dt, camera) {
  if (!pts) return;
  const p = G.player, t = G.time, lit = smooth(0.35, 0.7, G.night), lite = G.lite;
  const camPos = camera.position;
  ptsMat.uniforms.uScale.value = (G.renderer ? G.renderer.domElement.height : 700) / (2 * Math.tan((camera.fov || 60) * Math.PI / 360));
  // ---- emitters ----
  if (p) {
    const v = p.inVehicle ? p.vehicle : null;
    if (v && (v.type === 'car' || v.type === 'bike') && v.onGround && Math.abs(v.speed) > 5) {
      const x = v.pos.x, z = v.pos.z, h = terrainH(x, z);
      if (h > 0 && !isRoad(x, z, 0.5) && !inTown(x, z) && v.pos.y - h < 0.8) {
        T.dust += dt * Math.min(40, Math.abs(v.speed) * 1.4) * (lite ? 0.5 : 1);
        const sand = h < 2.4, bx = x - Math.sin(v.yaw) * 2, bz = z - Math.cos(v.yaw) * 2;
        while (T.dust > 1) { T.dust -= 1; const sx = (Math.random() - 0.5) * 2; emit(bx + Math.cos(v.yaw) * sx, h + 0.3, bz - Math.sin(v.yaw) * sx, (Math.random() - 0.5) * 2, 0.8 + Math.random(), (Math.random() - 0.5) * 2, sand ? 0.9 : 0.62, sand ? 0.82 : 0.52, sand ? 0.64 : 0.38, 0.55, 1.1, 1.3, 0.4, 1.8); }
      }
    }
    if (v && v.type === 'boat' && Math.abs(v.speed) > 3) {
      T.wake += dt * Math.min(36, Math.abs(v.speed) * 1.6) * (lite ? 0.5 : 1);
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
      while (T.wake > 1) {
        T.wake -= 1; const side = Math.random() < 0.5 ? 1 : -1, wy = waveH(v.pos.x, v.pos.z) + 0.2;
        emit(v.pos.x - fx * 2.6 + rx * side * 0.6, wy, v.pos.z - fz * 2.6 + rz * side * 0.6, rx * side * 0.8, 0.05, rz * side * 0.8, 0.95, 0.98, 1, 0.75, 1.0, 2.2, 0, 1.6);
        if (Math.random() < 0.6) emit(v.pos.x + fx * 1.6 + rx * side * 1.1, wy + 0.3, v.pos.z + fz * 1.6 + rz * side * 1.1, rx * side * 3 + fx * 2, 2.5 + Math.random() * 2, rz * side * 3 + fz * 2, 0.9, 0.97, 1, 0.8, 0.45, 0.7, -9, 0.3);
      }
    }
    if (p.mode === 'swim' && prevMode !== 'swim') burst(p.pos.x, Math.max(0.2, p.pos.y), p.pos.z, lite ? 14 : 30, 0.85, 0.95, 1, 5, 4, 0.7);
    if (p.mode === 'swim' && Math.random() < dt * 4 && p.speed > 1) emit(p.pos.x, 0.3, p.pos.z, 0, 0.1, 0, 0.95, 0.98, 1, 0.6, 0.9, 1.4, 0, 1.4);
    prevMode = p.mode;
    const sk = v ? v.sunk || 0 : 0;
    if (v && sk > 0 && prevSunk <= 0) burst(v.pos.x, 0.4, v.pos.z, lite ? 18 : 40, 0.85, 0.95, 1, 7, 5, 0.9);
    prevSunk = sk;
    // leaves blowing near the player
    T.leaf += dt * (lite ? 0.8 : 2.5);
    while (T.leaf > 1) {
      T.leaf -= 1; const a = Math.random() * 6.28, r = 6 + Math.random() * 22, x = p.pos.x + Math.cos(a) * r, z = p.pos.z + Math.sin(a) * r, h = terrainH(x, z);
      if (h < 1.5) continue;
      const c = [[0.45, 0.7, 0.25], [0.9, 0.55, 0.15], [0.85, 0.3, 0.15], [0.95, 0.8, 0.25]][Math.random() * 4 | 0];
      emit(x, Math.max(h, p.pos.y) + 3 + Math.random() * 4, z, 1.6 + Math.random(), -0.5, 0.6 * Math.sin(t + a), c[0], c[1], c[2], 0.95, 0.28, 6, -0.15, 0);
    }
    // fireflies at night out of town
    if (G.night > 0.6 && !inTown(p.pos.x, p.pos.z, 20) && terrainH(p.pos.x, p.pos.z) > 1.5) {
      T.fly += dt * (lite ? 3 : 9);
      while (T.fly > 1) { T.fly -= 1; const a = Math.random() * 6.28, r = 3 + Math.random() * 26, x = p.pos.x + Math.cos(a) * r, z = p.pos.z + Math.sin(a) * r, h = terrainH(x, z); if (h < 1.5) continue; emit(x, h + 0.5 + Math.random() * 2.2, z, (Math.random() - 0.5) * 0.6, (Math.random() - 0.3) * 0.4, (Math.random() - 0.5) * 0.6, 0.85, 1, 0.35, 1, 0.32, 1.6 + Math.random() * 1.6, 0, 0); }
    }
  }
  // chimney smoke from nearby houses
  T.smoke += dt;
  const smokeEvery = lite ? 0.5 : 0.18;
  if (T.smoke > smokeEvery) {
    T.smoke = 0;
    for (const [x, y, z, yaw] of houseSpots) {
      if (Math.abs(x - camPos.x) > 170 || Math.abs(z - camPos.z) > 170) continue;
      const cx = x + Math.cos(yaw) * 2 + Math.sin(yaw) * -1, cz = z - Math.sin(yaw) * 2 + Math.cos(yaw) * -1;
      const g = 0.75 + Math.random() * 0.15;
      emit(cx, y + 7.6, cz, 0.5 + (Math.random() - 0.5) * 0.3, 1.1 + Math.random() * 0.4, 0.2 + (Math.random() - 0.5) * 0.3, g, g, g, 0.5, 1.0, 4, 0.05, 1.6);
    }
  }
  // sparkles around stars you still need
  T.spark += dt * (lite ? 6 : 16);
  if (T.spark > 1) {
    const got = (G.save && G.save.stars) || [];
    const near = starSpots.filter(s => !got.includes(s.id) && Math.abs(s.x - camPos.x) < 70 && Math.abs(s.z - camPos.z) < 70);
    while (T.spark > 1) {
      T.spark -= 1; if (!near.length) continue;
      const s = near[Math.random() * near.length | 0], a = Math.random() * 6.28, r = 0.5 + Math.random() * 1.2;
      emit(s.x + Math.cos(a) * r, s.y - 0.6 + Math.random() * 1.6, s.z + Math.sin(a) * r, 0, 0.7, 0, 1, 0.92, 0.45, 1, 0.3, 0.9, 0, -0.2);
    }
  }
  // ---- move particles ----
  for (let i = 0; i < N; i++) {
    if (life[i] <= 0) continue;
    life[i] -= dt;
    if (life[i] <= 0) { pos[i * 3 + 1] = -999; col[i * 4 + 3] = 0; continue; }
    vel[i * 3 + 1] += grav[i] * dt;
    pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
    size[i] = Math.max(0.05, size[i] + grow[i] * dt);
    const f = life[i] / maxLife[i];
    col[i * 4 + 3] = baseA[i] * Math.min(1, f * 2.5) * Math.min(1, (1 - f) * 8 + 0.2);
  }
  const ga = pts.geometry.attributes;
  ga.position.needsUpdate = true; ga.color.needsUpdate = true; ga.size.needsUpdate = true;
  // ---- night lights ----
  poolMat.opacity = lit * 0.6; pools.visible = lit > 0.02;
  const v = p && p.inVehicle ? p.vehicle : null;
  if (v && v.type === 'car' && lit > 0.02) {
    if (beam.parent !== v.model) { v.model.add(beam); beam.position.set(0, 0.12, (v.model.userData.half ? v.model.userData.half.l : 2.2) + 7); }
    beam.visible = true; beamMat.opacity = lit * 0.55;
  } else if (beam.visible || beam.parent) { beam.visible = false; if (beam.parent) beam.parent.remove(beam); }
  // bench sitters: small idle movement
  for (const s of sitters) { const u = s.m.userData; u.armL.rotation.x = -1.0 + Math.sin(t * 0.7 + s.ph) * 0.12; }
}

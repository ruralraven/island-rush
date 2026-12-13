// v7 "realistic" look: glass curtain walls that reflect the sky, balconies with railings and plants,
// thick instanced grass near the player, stone curbs and shiny car paint.
// Everything is procedural (canvas textures), and phone lite mode gets a lot less.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { skyBoxes, lawns, glassB, getMats, skyObjs, swayMat, terrainH, isRoad, inTown, queryColliders, TOWN_Y } from './world.js';
import { Builder, canvasTex, smooth } from './util.js';

let cubeRT = null, cubeCam = null, glassMat = null, lastEnvT = -9, grass = null, grassC = { x: 1e9, z: 1e9 };
const ENV_LAYER = 7;

function glassTextures() {
  // one window cell (4m wide, 3.6m tall): two panes, light aluminium frames and a floor band
  const map = canvasTex(128, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#58768f'); gr.addColorStop(0.75, '#2f465c'); gr.addColorStop(1, '#283c50');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9dee3'; g.fillRect(0, h - 16, w, 16); // floor slab band
    g.fillStyle = '#b9c1c8'; g.fillRect(0, h - 18, w, 3);
    g.fillStyle = '#cfd5da'; g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h); g.fillRect(w / 2 - 2, 0, 4, h - 16); // mullions
    g.fillRect(0, 0, w, 3);
  });
  map.anisotropy = 8;
  const spec = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1a1a1a'; g.fillRect(0, h - 18, w, 18); g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h); g.fillRect(w / 2 - 2, 0, 4, h); g.fillRect(0, 0, w, 3);
  });
  spec.colorSpace = THREE.NoColorSpace;
  // night: a random 8x8 block of lit panes
  const lit = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      if (r() < 0.45) continue;
      g.fillStyle = r() < 0.5 ? '#ffe2a8' : '#fff4d6'; g.fillRect(i * 32 + 2, j * 32 + 1, 28, 26);
    }
  });
  lit.repeat.set(1 / 8, 1 / 8);
  return { map, spec, lit };
}

function buildEnv(scene) {
  cubeRT = new THREE.WebGLCubeRenderTarget(G.lite ? 64 : 128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  cubeCam = new THREE.CubeCamera(1, 5000, cubeRT);
  for (const c of cubeCam.children) c.layers.set(ENV_LAYER);
  const { sky, clouds } = skyObjs();
  if (sky) sky.layers.enable(ENV_LAYER);
  if (clouds) clouds.layers.enable(ENV_LAYER);
  scene.add(cubeCam);
}
function captureEnv() {
  const { sky } = skyObjs();
  if (!sky || !sky.visible || !G.renderer) return;
  cubeCam.position.copy(G.camera.position);
  const fog = G.scene.fog; G.scene.fog = null;
  cubeCam.update(G.renderer, G.scene);
  G.scene.fog = fog;
}

function buildGlass(scene) {
  const m = getMats(), t = glassTextures();
  const gopt = { vertexColors: true, map: t.map, specularMap: t.spec, envMap: cubeRT.texture, combine: THREE.MixOperation, reflectivity: G.lite ? 0.6 : 0.7, emissive: 0xffe0b0, emissiveMap: t.lit, emissiveIntensity: 0 };
  // phones: Lambert (no specular highlight) but the same sky reflection
  glassMat = G.lite ? new THREE.MeshLambertMaterial(gopt) : new THREE.MeshPhongMaterial({ ...gopt, shininess: 110, specular: 0x9aa8b6 });
  m.glassWall = glassMat;
  if (glassB.pos.length) {
    // soften the per-tower pastel tint so the glass reads as glass
    const c = glassB.col; for (let i = 0; i < c.length; i++) c[i] = 0.55 + c[i] * 0.45;
    const mesh = new THREE.Mesh(glassB.build(), glassMat); mesh.castShadow = !G.lite; mesh.receiveShadow = true; scene.add(mesh);
  }
  if (m.car) { m.car.envMap = cubeRT.texture; m.car.combine = THREE.MixOperation; m.car.reflectivity = 0.22; m.car.needsUpdate = true; }
}

function buildBalconies(scene) {
  const b = new Builder(), m = getMats();
  let s = 4242; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const step = G.lite ? 7.2 : 3.6;
  for (const bx of skyBoxes) {
    const w = bx.x1 - bx.x0, d = bx.z1 - bx.z0;
    if (bx.y1 - bx.y0 < 14) continue;
    // faces: front (+z), back (-z), and the east side on wide towers
    const faces = [
      { len: w, at: (u, o) => [bx.x0 + u, bx.z1 + o], ry: 0 },
      { len: w, at: (u, o) => [bx.x0 + u, bx.z0 - o], ry: 0 },
    ];
    if (d > 24 && !G.lite) faces.push({ len: d, at: (u, o) => [bx.x1 + o, bx.z0 + u], ry: Math.PI / 2 });
    for (const f of faces) {
      const n = Math.floor((f.len - 2) / 7.5); if (n < 1) continue;
      const pad = (f.len - n * 7.5) / 2;
      for (let y = Math.max(bx.y0, TOWN_Y + 7) + 3.4; y < bx.y1 - 2.5; y += step) {
        for (let k = 0; k < n; k++) {
          const u = pad + k * 7.5 + 3.75, L = 5.8;
          const [sx, sz] = f.at(u, 0.75), [rx, rz] = f.at(u, 1.45);
          const W = f.ry ? 1.5 : L, D = f.ry ? L : 1.5;
          b.box(W, 0.22, D, sx, y, sz, '#e6e3dc');                                    // slab
          b.box(f.ry ? 0.05 : L, 0.85, f.ry ? L : 0.05, rx, y + 0.55, rz, '#a9cfe0');   // glass railing
          b.box(f.ry ? 0.09 : L + 0.05, 0.07, f.ry ? L + 0.05 : 0.09, rx, y + 1.0, rz, '#f2f2f2'); // hand rail
          if (!G.lite && r() < 0.55) { // little potted plants
            const pu = u + (r() - 0.5) * 4, [px, pz] = f.at(pu, 1.0);
            b.box(0.45, 0.4, 0.45, px, y + 0.31, pz, '#a1887f');
            b.sphere(0.42, px, y + 0.85, pz, r() < 0.5 ? '#4f9a3c' : '#6cb84f', 1, 1.15, 1, 5);
          }
        }
      }
    }
  }
  if (!b.pos.length) return;
  const mesh = new THREE.Mesh(b.build(), m.vc); mesh.receiveShadow = !G.lite; scene.add(mesh);
}

function buildCurbs(scene) {
  const b = new Builder();
  for (const l of lawns) {
    if (!l.plaza) continue;
    const y = l.y + 0.06, cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2, w = l.x1 - l.x0, d = l.z1 - l.z0;
    b.box(w + 0.4, 0.3, 0.4, cx, y, l.z0, '#bdb6a8'); b.box(w + 0.4, 0.3, 0.4, cx, y, l.z1, '#bdb6a8');
    b.box(0.4, 0.3, d, l.x0, y, cz, '#bdb6a8'); b.box(0.4, 0.3, d, l.x1, y, cz, '#bdb6a8');
  }
  if (b.pos.length) { const mesh = new THREE.Mesh(b.build(), getMats().vc); mesh.receiveShadow = true; scene.add(mesh); }
}

// ---- thick grass ----
function blocked(x, z, top) {
  for (const c of queryColliders(x, z, 0.6)) {
    if (c.top !== undefined && c.top < top + 0.25) continue;
    if (c.type === 'box' && x > c.x0 - 0.5 && x < c.x1 + 0.5 && z > c.z0 - 0.5 && z < c.z1 + 0.5) return true;
    if (c.type === 'circle' && (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + 0.5) ** 2) return true;
  }
  return false;
}
export function grassAt(x, z) {
  for (const l of lawns) {
    if (x < l.x0 || x > l.x1 || z < l.z0 || z > l.z1) continue;
    if (l.plaza) { const dx = x - l.plaza.cx, dz = z - l.plaza.cz; if (Math.abs(dx) < 2.9 || Math.abs(dz) < 2.9 || dx * dx + dz * dz < 9.4 * 9.4) return null; }
    return blocked(x, z, l.y) ? null : l.y;
  }
  if (inTown(x, z, 9)) return null;
  const h = terrainH(x, z);
  if (h < 2.7 || h > 86) return null;
  if (isRoad(x, z, 4.5)) return null;
  if (blocked(x, z, h)) return null;
  return h;
}
function tuftGeo() {
  const pos = [], col = [], nor = [];
  const base = new THREE.Color('#3d7d2b'), tip = new THREE.Color('#a6da6c');
  for (let i = 0; i < 4; i++) {
    const a = i * 2.2 + 0.3, ca = Math.cos(a), sa = Math.sin(a), w = 0.055, ox = Math.cos(a * 1.7) * 0.12, oz = Math.sin(a * 1.3) * 0.12;
    const lean = 0.12 + (i % 2) * 0.1, hh = 0.75 + (i % 3) * 0.15;
    const p0 = [ox - ca * w, 0, oz - sa * w], p1 = [ox + ca * w, 0, oz + sa * w], p2 = [ox + sa * lean, hh, oz - ca * lean];
    pos.push(...p0, ...p1, ...p2);
    col.push(base.r, base.g, base.b, base.r, base.g, base.b, tip.r, tip.g, tip.b);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const GR = () => G.lite ? { R: 9, cell: 0.5, max: 1500 } : { R: 22, cell: 0.27, max: 22000 };
function buildGrass(scene) {
  const cfg = GR();
  // phones: unlit (much cheaper per pixel); colours are pre-shaded to sit with the lit lawn
  const base = G.lite ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: 0xc8d8a8 }) : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  grass = new THREE.InstancedMesh(tuftGeo(), swayMat(base, 0.16), cfg.max);
  grass.count = 0; grass.frustumCulled = false; grass.receiveShadow = !G.lite;
  grass.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  grass.setColorAt(0, new THREE.Color(1, 1, 1));
  scene.add(grass);
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();
function hash(i, j, k) { let h = (i * 374761393 + j * 668265263 + k * 1442695041) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function fillGrass(cx, cz) {
  const { R, cell, max } = GR();
  let n = 0;
  const i0 = Math.floor((cx - R) / cell), i1 = Math.floor((cx + R) / cell), j0 = Math.floor((cz - R) / cell), j1 = Math.floor((cz + R) / cell);
  for (let i = i0; i <= i1 && n < max; i++) for (let j = j0; j <= j1 && n < max; j++) {
    const x = (i + hash(i, j, 1)) * cell, z = (j + hash(i, j, 2)) * cell;
    const d = Math.hypot(x - cx, z - cz); if (d > R) continue;
    const y = grassAt(x, z); if (y === null) continue;
    const sc = (0.3 + hash(i, j, 3) * 0.2) * smooth(R, R * 0.72, d);
    if (sc < 0.08) continue;
    _p.set(x, y - 0.02, z); _q.setFromEuler(_e.set(0, hash(i, j, 4) * 6.28, 0)); _s.set(sc * 1.9, sc, sc * 1.9);
    grass.setMatrixAt(n, _m.compose(_p, _q, _s));
    const v = hash(i, j, 5); _c.setRGB(0.85 + v * 0.3, 0.9 + v * 0.2, 0.75 + v * 0.2); grass.setColorAt(n, _c);
    n++;
  }
  grass.count = n; grass.instanceMatrix.needsUpdate = true; if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  grassC.x = cx; grassC.z = cz;
}

export function initLook7(scene) {
  buildEnv(scene);
  buildGlass(scene);
  buildBalconies(scene);
  buildCurbs(scene);
  buildGrass(scene);
  captureEnv(); lastEnvT = G.dayT;
}
export function updateLook7(focus) {
  if (!glassMat) return;
  const m = getMats();
  glassMat.emissiveIntensity = m.wallA ? m.wallA.emissiveIntensity : 0;
  const dT = Math.abs(G.dayT - lastEnvT);
  if (Math.min(dT, 1 - dT) > (G.lite ? 0.012 : 0.005)) { captureEnv(); lastEnvT = G.dayT; }
  if (grass && G.lessGrass && grass.visible) grass.visible = false;
  if (grass && grass.visible && focus && focus.x < 2900) {
    const { R } = GR();
    if (Math.hypot(focus.x - grassC.x, focus.z - grassC.z) > R * 0.28) fillGrass(focus.x, focus.z);
  }
}
export function grassCount() { return grass ? grass.count : 0; }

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
  // 4x4 window cells (each 4m x 3.6m): dark blue-teal panes with lighter and darker panels, silver mullions and floor bands
  const map = canvasTex(512, 512, (g, w, h) => {
    let s = 31; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const cw = w / 4, ch = h / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const x = i * cw, y = j * ch, k = r(), L = 0.8 + k * 0.5; // panel tone: darker and lighter
      for (const [half, hx] of [[0, 0], [1, cw / 2]]) {
        const t = L * (0.92 + r() * 0.16);
        const gr = g.createLinearGradient(0, y, 0, y + ch);
        gr.addColorStop(0, `rgb(${44 * t | 0},${116 * t | 0},${168 * t | 0})`); gr.addColorStop(0.55, `rgb(${26 * t | 0},${82 * t | 0},${130 * t | 0})`); gr.addColorStop(1, `rgb(${18 * t | 0},${56 * t | 0},${96 * t | 0})`);
        g.fillStyle = gr; g.fillRect(x + hx, y, cw / 2, ch);
      }
      g.fillStyle = '#c9d3da'; g.fillRect(x, y + ch - 14, cw, 14); g.fillStyle = '#8d9aa4'; g.fillRect(x, y + ch - 16, cw, 3); // floor band
      g.fillStyle = '#dfe6ea'; g.fillRect(x, y, 6, ch); g.fillRect(x + cw - 6, y, 6, ch); g.fillRect(x + cw / 2 - 2.5, y, 5, ch - 14); g.fillRect(x, y, cw, 4); // mullion grid
    }
  });
  map.anisotropy = 8; map.repeat.set(1 / 4, 1 / 4);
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
  return { map, lit };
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
  // desktop: shiny metal-like glass that mirrors the sky (blue-teal tinted); phones: cheap Lambert with a sky mix
  glassMat = G.lite
    ? new THREE.MeshLambertMaterial({ vertexColors: true, map: t.map, envMap: cubeRT.texture, combine: THREE.MixOperation, reflectivity: 0.12, emissive: 0xffe0b0, emissiveMap: t.lit, emissiveIntensity: 0 })
    : new THREE.MeshStandardMaterial({ vertexColors: true, map: t.map, envMap: cubeRT.texture, envMapIntensity: 1.25, metalness: 0.88, roughness: 0.16, emissive: 0xffe0b0, emissiveMap: t.lit, emissiveIntensity: 0 });
  if (G.lite) {
    // fake sky reflection: world-height gradient (deeper blue low, brighter sky blue high) plus a soft sun-side glint
    glassMat.onBeforeCompile = sh => {
      sh.vertexShader = 'varying float vWY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = 'varying float vWY;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float gy = clamp(vWY / 120.0, 0.0, 1.0);
        diffuseColor.rgb *= mix(vec3(0.55, 0.9, 1.2), vec3(0.8, 1.15, 1.55), gy);
        diffuseColor.rgb += vec3(0.02, 0.06, 0.12) * (0.4 + gy) + vec3(0.08, 0.05, 0.02) * smoothstep(0.55, 1.0, gy) * 0.6;`);
    };
    glassMat.customProgramCacheKey = () => 'glassLite72';
  }
  m.glassWall = glassMat;
  if (glassB.pos.length) {
    // soften the per-tower pastel tint so the glass reads as glass
    const c = glassB.col; for (let i = 0; i < c.length; i++) c[i] = (G.lite ? 0.5 : 0.82) + c[i] * 0.18;
    const mesh = new THREE.Mesh(glassB.build(), glassMat); mesh.castShadow = !G.lite; mesh.receiveShadow = true; scene.add(mesh);
  }
  if (!G.lite) for (const k of ['road', 'asphalt']) if (m[k]) { m[k].envMap = cubeRT.texture; m[k].combine = THREE.MixOperation; m[k].reflectivity = 0; m[k].needsUpdate = true; } // wet roads mirror the sky (desktop)
  if (m.car) { m.car.envMap = cubeRT.texture; m.car.combine = THREE.MixOperation; m.car.reflectivity = 0.22; m.car.needsUpdate = true; }
}

function buildBalconies(scene) {
  const b = new Builder(), m = getMats();
  let s = 4242; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pk2 = a => a[(r() * a.length) | 0];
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
          b.box(W, 0.4, D, sx, y - 0.07, sz, '#3f464c');                              // thick dark slab
          b.box(W + 0.12, 0.08, D + 0.12, sx, y + 0.17, sz, '#c9ced2');               // light slab edge
          b.box(W * 0.96, 0.05, D * 0.96, sx, y + 0.22, sz, '#8a7f72');                // wooden deck
          for (let q = 0; q <= (G.lite ? 1 : 2); q++) { const qu = (q / (G.lite ? 1 : 2) - 0.5) * (L - 0.2), [qx, qz] = f.at(u + qu, 1.45); b.box(0.07, 1.0, 0.07, qx, y + 0.7, qz, '#2e3a42'); } // railing posts
          b.box(f.ry ? 0.06 : L, 0.95, f.ry ? L : 0.06, rx, y + 0.62, rz, '#79d3ea');   // glass railing
          b.box(f.ry ? 0.1 : L + 0.1, 0.09, f.ry ? L + 0.1 : 0.1, rx, y + 1.12, rz, '#2e3a42'); // dark hand rail
          const [hx, hz] = f.at(u, 1.1);
          b.box(f.ry ? 0.42 : L * 0.8, 0.34, f.ry ? L * 0.8 : 0.42, hx, y + 0.45, hz, '#5a4636'); // planter box
          b.box(f.ry ? 0.5 : L * 0.78, 0.28, f.ry ? L * 0.78 : 0.5, hx, y + 0.76, hz, r() < 0.5 ? '#3f9a3a' : '#58b445'); // green bushes
          const dr = r();
          if (dr < 0.18) { // two chairs and a little table
            const [tx, tz] = f.at(u - 1.4, 1.0), [cx2, cz2] = f.at(u + 0.3, 1.0);
            b.box(0.5, 0.05, 0.5, tx, y + 0.65, tz, '#f5f0e6'); b.box(0.06, 0.42, 0.06, tx, y + 0.42, tz, '#555');
            b.box(0.42, 0.06, 0.42, cx2, y + 0.45, cz2, pk2(['#e57373', '#4fc3f7', '#ffd54f'])); b.box(0.42, 0.45, 0.06, cx2, y + 0.72, cz2 + (f.ry ? 0 : -0.2), '#6d4c41');
          } else if (dr < 0.3 && !G.lite) { // little umbrella
            const [ux, uz] = f.at(u + 0.8, 1.0), uc = pk2(['#e53935', '#fdd835', '#43a047', '#1e88e5']);
            b.box(0.05, 1.9, 0.05, ux, y + 1.05, uz, '#eee'); b.cyl(0.0, 1.1, 0.35, ux, y + 2.05, uz, uc, 0, 0, 0, 6);
          }
          if (!G.lite) for (let q = 0; q < 2; q++) {
            const pu = u + (q ? 1.8 : -1.8) + (r() - 0.5), [px, pz] = f.at(pu, 0.9);
            b.box(0.45, 0.4, 0.45, px, y + 0.35, pz, '#a1887f');
            b.sphere(0.5, px, y + 0.95, pz, r() < 0.5 ? '#3f8f33' : '#66bb52', 1, 1.2, 1, 4);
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
  const base = new THREE.Color('#2f6f26'), tip = new THREE.Color('#8fcf5e');
  const nb = G.lite ? 3 : 6;
  for (let i = 0; i < nb; i++) {
    const a = i * 2.2 + 0.3, ca = Math.cos(a), sa = Math.sin(a), w = G.lite ? 0.04 : 0.024, ox = Math.cos(a * 1.7) * 0.16, oz = Math.sin(a * 1.3) * 0.16;
    const lean = 0.08 + (i % 3) * 0.07, hh = 0.55 + (i % 3) * 0.14;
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
const GR = () => G.lite ? { R: 8, cell: 0.5, max: 1100 } : { R: 22, cell: 0.23, max: 30000 };
function buildGrass(scene) {
  const cfg = GR();
  // phones: unlit (much cheaper per pixel); colours are pre-shaded to sit with the lit lawn
  const base = G.lite ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: 0xc8d8a8 }) : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x20401a, emissiveIntensity: 0.9 }); // emissive lift keeps shaded lawn bright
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
    const sc = (0.36 + hash(i, j, 3) * 0.24) * smooth(R, R * 0.72, d);
    if (sc < 0.08) continue;
    _p.set(x, y - 0.02, z); _q.setFromEuler(_e.set(0, hash(i, j, 4) * 6.28, 0)); _s.set(sc * 1.35, sc, sc * 1.35);
    grass.setMatrixAt(n, _m.compose(_p, _q, _s));
    const v = hash(i, j, 5); _c.setRGB(0.78 + v * 0.42, 0.88 + v * 0.22, 0.62 + hash(i, j, 6) * 0.3); // soft yellow-green to deep green variation grass.setColorAt(n, _c);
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

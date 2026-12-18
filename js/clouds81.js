// v8.1 realistic clouds: soft, billowing cumulus made from procedural high-resolution textures
// (multi-octave smooth noise + layered soft puffs, feathered wispy edges, sunlit tops and soft
// blue-gray undersides), drawn as camera-facing sprites and one big cylindrical horizon panorama.
// Replaces every blocky low-poly sphere cloud. Cheap: about 25-40 sprites + 1 cylinder.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { skyObjs } from './world.js';

let group = null, pano = null, panoTex = null, cirrusTex = null;
const drifters = []; // { sp, x, y, z, sp0 }
const banks = [];    // horizon bank sprites
let cr = 8101; const rn = () => (cr = (cr * 16807) % 2147483647) / 2147483647;
const rg = (a, b) => a + (b - a) * rn();

// ---------- smooth value noise (tileable on x when period given) ----------
function hash2(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, seed, periodX = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const wx = i => periodX ? ((i % periodX) + periodX) % periodX : i;
  const a = hash2(wx(xi), yi, seed), b = hash2(wx(xi + 1), yi, seed), c = hash2(wx(xi), yi + 1, seed), d = hash2(wx(xi + 1), yi + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
}
// fBM with optional domain warp; periodX is the tile period at the base frequency
function fbm(x, y, seed, oct = 5, periodX = 0) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(x * f, y * f, seed + i * 17, periodX ? periodX * f : 0);
    norm += amp; amp *= 0.52; f *= 2.07;
  }
  return s / norm;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- cumulus sprite texture ----------
// style: 'tower' (tall billowing), 'wide' (flat fair-weather), 'small' (little puff)
function cumulusTex(seed, style = 'tower') {
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H), d = img.data;
  const puffs = [];
  const baseY = 0.76;
  if (style === 'tower') {
    puffs.push([0.5, 0.64, 0.21, 0.19], [0.34, 0.67, 0.16, 0.15], [0.67, 0.66, 0.17, 0.16]);
    puffs.push([0.45, 0.44, 0.16, 0.2], [0.61, 0.42, 0.15, 0.19], [0.53, 0.26, 0.12, 0.15]);
    puffs.push([0.22, 0.71, 0.12, 0.1], [0.8, 0.71, 0.12, 0.1], [0.33, 0.52, 0.12, 0.13], [0.71, 0.52, 0.11, 0.13]);
  } else if (style === 'wide') {
    puffs.push([0.5, 0.66, 0.23, 0.15], [0.29, 0.69, 0.18, 0.12], [0.71, 0.68, 0.18, 0.13]);
    puffs.push([0.42, 0.54, 0.15, 0.14], [0.6, 0.52, 0.14, 0.15], [0.15, 0.73, 0.1, 0.07], [0.87, 0.73, 0.1, 0.07]);
  } else {
    puffs.push([0.5, 0.64, 0.2, 0.16], [0.36, 0.68, 0.14, 0.11], [0.64, 0.67, 0.14, 0.12], [0.52, 0.5, 0.13, 0.14]);
  }
  let js = seed * 7 + 3; const jr = () => (js = (js * 16807) % 2147483647) / 2147483647;
  for (const p of puffs) { p[0] += (jr() - 0.5) * 0.05; p[1] += (jr() - 0.5) * 0.04; p[2] *= 0.9 + jr() * 0.2; p[3] *= 0.9 + jr() * 0.2; }
  const dens = new Float32Array(W * H), puffId = new Float32Array(W * H), puffTop = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const wx = u + (fbm(u * 3.1, v * 3.1, seed + 91, 3) - 0.5) * 0.06;
      const wy = v + (fbm(u * 3.1 + 5.2, v * 3.1 + 1.7, seed + 57, 3) - 0.5) * 0.08;
      let f = 0, fid = 0, lx = 0, ly = 0;
      for (const [px, py, rx, ry] of puffs) {
        const dx = (wx - px) / rx, dy = (wy - py) / ry;
        const q = 1 - (dx * dx + dy * dy);
        if (q > f) { f = q; fid = py - ry; lx = dx; ly = dy; }
      }
      const n = fbm(u * 6, v * 6, seed, 5);
      const fine = fbm(u * 18, v * 18, seed + 33, 4);
      let dd = f + (n - 0.5) * 0.5 + (fine - 0.5) * 0.2;
      dd *= 1 - smooth(baseY - 0.005, baseY + 0.045, v + (n - 0.5) * 0.04);
      dd *= smooth(0.0, 0.05, u) * smooth(1.0, 0.95, u) * smooth(0.0, 0.05, v);
      const i = y * W + x;
      dens[i] = dd;
      // local shading inside the owning puff: light from upper right
      puffId[i] = 0.5 - 0.5 * (lx * 0.55 + ly * 0.85); // 1 = lit side (upper right), 0 = shadow side
      puffTop[i] = fid;
    }
  }
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, u = x / W, dd = dens[i];
      let a = smooth(0.0, 0.3, dd);
      a = Math.pow(a, 1.1);
      const thick = smooth(0.04, 0.75, dd);
      // self shadowing: density toward the sun (up-right)
      let occ = 0;
      for (let k = 1; k <= 4; k++) {
        const sx = Math.max(0, x - k * 7), sy = Math.max(0, y - k * 9);
        occ += Math.max(0, dens[sy * W + sx] - dd) / k;
      }
      const local = puffId[i];
      const n = fbm(u * 11, v * 11, seed + 71, 4);
      const vert = smooth(0.8, 0.25, v);
      let sh = 0.36 + 0.3 * vert + 0.34 * local * (0.45 + 0.55 * thick) - 0.55 * occ + (n - 0.5) * 0.16;
      // thin wispy edges catch light
      if (a < 0.6) sh += 0.12 * (1 - a);
      sh = Math.min(1, Math.max(0, sh));
      // shadowed underside #8fa6c6 -> sunlit #fffdf8
      const r = lerp(0.55, 1.0, sh), gg = lerp(0.64, 0.995, sh), b = lerp(0.77, 0.972, sh);
      const o = i * 4;
      d[o] = r * 255; d[o + 1] = gg * 255; d[o + 2] = b * 255; d[o + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  return t;
}

// ---------- horizon panorama: towering cumulus banks all around the island (tileable) ----------
function panoramaTex(lite) {
  const W = lite ? 1024 : 2048, H = lite ? 256 : 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H), d = img.data;
  // cumulus towers placed around the horizon: [cx (0..1), base y, width, height]
  const towers = [];
  let ts = 99; const tr = () => (ts = (ts * 16807) % 2147483647) / 2147483647;
  const NT = 16;
  for (let i = 0; i < NT; i++) {
    const cx = (i + 0.5) / NT + (tr() - 0.5) * 0.03;
    const big = tr();
    towers.push({ cx, w: 0.035 + big * 0.05, top: 0.18 + (1 - big) * 0.42 + tr() * 0.1, base: 0.9 });
  }
  const dens = new Float32Array(W * H), loc = new Float32Array(W * H);
  const dxw = (a, b) => { let q = a - b; if (q > 0.5) q -= 1; if (q < -0.5) q += 1; return q; };
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const warp = fbm(u * 8 + 3.3, v * 3 + 1.1, 401, 3, 8) - 0.5;
      const uu = u + warp * 0.025, vv = v + (fbm(u * 8, v * 3 + 7.7, 402, 3, 8) - 0.5) * 0.05;
      let f = 0, lx = 0, ly = 0;
      for (const t of towers) {
        const qx = dxw(uu, t.cx) / t.w;
        // rounded tower: width narrows toward the top, flat base
        const hgt = t.base - t.top;
        const qy = (t.base - vv) / hgt; // 0 at base, 1 at top
        if (qy < -0.15 || qy > 1.25) continue;
        const widthAt = 1 - 0.45 * Math.max(0, qy) * Math.max(0, qy);
        const nx = qx / widthAt;
        const ny = qy < 0.5 ? (0.5 - qy) / 0.55 : (qy - 0.5) / 0.5;
        const q = 1 - (nx * nx + ny * ny * (qy < 0.5 ? 0.6 : 1));
        if (q > f) { f = q; lx = nx; ly = -(qy - 0.5) * 1.4; }
      }
      const n = fbm(u * 24, v * 7, 211, 5, 24);
      const fine = fbm(u * 70, v * 20, 313, 3, 70);
      let dd = f + (n - 0.5) * 0.55 + (fine - 0.5) * 0.2;
      dd *= 1 - smooth(0.88, 0.95, v);
      const i = y * W + x;
      dens[i] = dd;
      loc[i] = 0.5 - 0.5 * (lx * 0.5 + ly * 0.8);
    }
  }
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, dd = dens[i];
      const a = Math.pow(smooth(0.0, 0.32, dd), 1.1);
      const thick = smooth(0.05, 0.75, dd);
      let occ = 0;
      for (let k = 1; k <= 4; k++) {
        const sy = Math.max(0, y - k * Math.round(H * 0.035)), sx = (x - k * Math.round(W * 0.004) + W) % W;
        occ += Math.max(0, dens[sy * W + sx] - dd) / k;
      }
      const vert = smooth(0.92, 0.2, v);
      let sh = 0.34 + 0.28 * vert + 0.36 * loc[i] * (0.45 + 0.55 * thick) - 0.55 * occ;
      if (a < 0.6) sh += 0.12 * (1 - a);
      sh = Math.min(1, Math.max(0, sh));
      const r = lerp(0.56, 1.0, sh), gg = lerp(0.65, 0.995, sh), b = lerp(0.78, 0.972, sh);
      const o = i * 4;
      d[o] = r * 255; d[o + 1] = gg * 255; d[o + 2] = b * 255; d[o + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  return t;
}

// ---------- high wispy cirrus sheet (tileable) ----------
function cirrusTexture() {
  const W = 512, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H), d = img.data;
  const P = 4;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    // stretched streaks: low frequency across, long along
    const n1 = fbm(u * P, v * P * 0.35, 515, 4, P);
    const n2 = fbm(u * P * 2 + 2.0, v * P * 0.7, 616, 3, P * 2);
    const s = n1 * 0.7 + n2 * 0.3;
    const a = smooth(0.5, 0.72, s) * 0.55;
    const o = (y * W + x) * 4;
    d[o] = 255; d[o + 1] = 253; d[o + 2] = 250; d[o + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

let cirrus = null;

export function initClouds81(scene) {
  const lite = G.lite;
  group = new THREE.Group();
  scene.add(group);

  // hide the old blocky sphere clouds (kept as an invisible object so old code paths stay safe)
  const { clouds } = skyObjs();
  if (clouds) clouds.visible = false;

  const texs = [
    cumulusTex(11, 'tower'), cumulusTex(23, 'tower'), cumulusTex(37, 'wide'), cumulusTex(41, 'wide'), cumulusTex(53, 'small'),
  ];
  const mkSprite = (tex, opacity = 1) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity }));
    sp.renderOrder = -0.5;
    group.add(sp);
    return sp;
  };

  // 1. Horizon panorama cylinder: towering cumulus banks rising behind the skyline all around
  panoTex = panoramaTex(lite);
  const panoGeo = new THREE.CylinderGeometry(1500, 1500, 620, lite ? 40 : 64, 1, true);
  pano = new THREE.Mesh(panoGeo, new THREE.MeshBasicMaterial({ map: panoTex, transparent: true, depthWrite: false, fog: false, side: THREE.BackSide }));
  pano.position.y = 250; // spans y -60..560
  pano.renderOrder = -0.8;
  pano.frustumCulled = false;
  group.add(pano);

  // 2. Towering horizon cumulus banks: big soft sprites ringing the island, rising high
  const nb = lite ? 12 : 18;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rg(-0.12, 0.12);
    const R = rg(1050, 1300);
    const w = rg(560, 900), h = w * rg(0.46, 0.58);
    const sp = mkSprite(texs[(rn() * 2) | 0]);
    sp.position.set(Math.cos(a) * R, rg(90, 190) + h * 0.1, Math.sin(a) * R);
    sp.scale.set(w, h, 1);
    banks.push(sp);
  }

  // 2b. Hero towering cumulus standing behind the downtown skyline (south, north, east, west views)
  for (const [hx, hz, hw] of [[-60, 980, 760], [150, 1040, 640], [-260, 940, 560], [-10, -1080, 720], [1080, 160, 700], [-1120, 60, 680]]) {
    const sp = mkSprite(texs[banks.length % 2]);
    sp.position.set(hx, 150 + hw * 0.2, hz);
    sp.scale.set(hw, hw * 0.56, 1);
    banks.push(sp);
  }

  // 3. Overhead drifting cumulus clusters at varied altitudes
  const nd = lite ? 20 : 32;
  for (let i = 0; i < nd; i++) {
    const style = rn();
    const tex = style < 0.35 ? texs[0 + ((rn() * 2) | 0)] : style < 0.7 ? texs[2 + ((rn() * 2) | 0)] : texs[4];
    const sp = mkSprite(tex);
    const w = style < 0.35 ? rg(260, 420) : style < 0.7 ? rg(240, 400) : rg(120, 220);
    sp.scale.set(w, w * rg(0.45, 0.55), 1);
    drifters.push({ sp, x: rg(-1500, 1500), y: rg(240, 520), z: rg(-1500, 1500), base: 1 });
  }

  // 4. High wispy cirrus sheet
  cirrusTex = cirrusTexture();
  cirrusTex.repeat.set(3, 3);
  cirrus = new THREE.Mesh(new THREE.PlaneGeometry(5200, 5200), new THREE.MeshBasicMaterial({ map: cirrusTex, transparent: true, depthWrite: false, fog: false, opacity: 0.7 }));
  cirrus.rotation.x = -Math.PI / 2;
  cirrus.position.y = 900;
  cirrus.renderOrder = -0.9;
  cirrus.frustumCulled = false;
  group.add(cirrus);

  // clouds reflect in the glass towers too
  group.traverse(o => o.layers.enable(7));

  window.__clouds81 = { group, drifters, banks, pano, cirrus, oldCloudsVisible: () => { const c = skyObjs().clouds; return !!(c && c.visible); } };
}

const tint = new THREE.Color();
export function updateClouds81(dt, camPos) {
  if (!group) return;
  const day = 1 - G.night, rn0 = G.rain || 0, gold = G.gold || 0, night = G.night;
  // mood tint
  // sunny: white; golden hour: warm peach; night: dim moonlit silver-navy; rain: slate gray
  tint.setRGB(lerp(0.34, 1.0, day), lerp(0.38, 1.0, day), lerp(0.52, 1.0, day));
  if (gold > 0) tint.lerp(new THREE.Color(1.0, 0.82, 0.66), gold * 0.55);
  if (rn0 > 0) tint.lerp(new THREE.Color(0.5, 0.53, 0.58).multiplyScalar(0.55 + 0.45 * day), rn0 * 0.85);
  const op = (1 - 0.55 * smooth(0.35, 0.95, night)) ;
  const apply = (m, k = 1) => { m.color.copy(tint); m.opacity = op * k; };
  apply(pano.material, 0.95);
  for (const b of banks) apply(b.material);
  pano.rotation.y = G.time * 0.002;
  // drifting overhead clouds: wrap around the camera in a big box, gentle wind
  const BOX = 3000;
  for (const c of drifters) {
    c.x += dt * 3.2;
    let x = c.x - camPos.x * 0.0; // world anchored
    x = ((x - camPos.x + BOX / 2) % BOX + BOX) % BOX - BOX / 2 + camPos.x;
    let z = ((c.z - camPos.z + BOX / 2) % BOX + BOX) % BOX - BOX / 2 + camPos.z;
    c.sp.position.set(x, c.y, z);
    // fade when very close to the camera horizontally so no cloud pops through the view
    const dh = Math.hypot(x - camPos.x, z - camPos.z);
    apply(c.sp.material, smooth(60, 220, dh));
  }
  if (cirrus) {
    cirrus.position.x = camPos.x; cirrus.position.z = camPos.z;
    cirrusTex.offset.x = G.time * 0.0015;
    apply(cirrus.material, 0.32 * (1 - 0.6 * rn0));
  }
  pano.position.x = camPos.x; pano.position.z = camPos.z;
}

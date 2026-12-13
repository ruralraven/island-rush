// v7.3 rain: cheap streaks near the camera (about 1/3 as many on phones), wet shiny roads, puddles,
// a darker sky (see updateWorld), and a weather timer: clear -> rain -> clear with smooth fades.
import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { getMats, TX, TZ, TOWN_Y } from './world.js';
import { Builder, smooth } from './util.js';

let rain = null, puddles = null, chip = null, phase = 'clear', phaseT = 0, phaseLen = 200, target = 0, forced = null, lastIcon = '';
let rs = 3131; const rn = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
const rg = (a, b) => a + (b - a) * rn();
const BOX = 40;
const uni = { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uAlpha: { value: 0 }, uBox: { value: BOX } };

export function initWeather(scene) {
  const n = G.lite ? 700 : 2200;
  const base = new Float32Array(n * 2 * 3), tail = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = rn() * BOX, y = rn() * BOX, z = rn() * BOX;
    for (let k = 0; k < 2; k++) { base.set([x, y, z], (i * 2 + k) * 3); tail[i * 2 + k] = k; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(base, 3)); g.setAttribute('tail', new THREE.BufferAttribute(tail, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute float tail; uniform vec3 uCam; uniform float uTime; uniform float uBox; varying float vT;
      void main(){ vec3 b = position; float sp = 20.0 + fract(b.x * 7.31 + b.z * 3.17) * 8.0;
        vec3 q = b - vec3(0.0, uTime * sp, 0.0); q = mod(q - uCam, uBox);
        vec3 w = uCam + q - vec3(uBox * 0.5); w += tail * vec3(0.12, 0.85, 0.05); vT = tail;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float uAlpha; varying float vT; void main(){ gl_FragColor = vec4(0.78, 0.85, 0.95, uAlpha * (1.0 - vT * 0.75)); }`,
  });
  rain = new THREE.LineSegments(g, m); rain.frustumCulled = false; rain.renderOrder = 6; rain.visible = false; scene.add(rain);
  // puddles: flat glossy ellipses on the town roads, only visible while it rains
  const b = new Builder(), SY = TOWN_Y + 0.09;
  for (let k = 0; k < (G.lite ? 28 : 70); k++) {
    const vert = rn() < 0.5, x = vert ? TX[(rn() * TX.length) | 0] + rg(-4.5, 4.5) : rg(TX[0] + 14, TX[5] - 14), z = vert ? rg(TZ[0] + 14, TZ[4] - 14) : TZ[(rn() * TZ.length) | 0] + rg(-4.5, 4.5);
    b.sphere(rg(0.9, 2.2), x, SY, z, '#3a4656', rg(0.8, 1.6), 0.015, rg(0.6, 1.2), 8);
  }
  puddles = new THREE.Mesh(b.build(), new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0xbbd4ff, shininess: 140, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  puddles.visible = false; scene.add(puddles);
  chip = document.getElementById('wx-chip');
  phaseLen = rg(110, 170);
  window.__weather = { force: v => { forced = v; }, auto: () => { forced = null; }, get rain() { return G.rain || 0; }, get phase() { return phase; }, rainVisible: () => rain.visible, dropCount: () => rain.geometry.attributes.position.count / 2 };
}

export function updateWeather(dt, camPos) {
  if (!rain) return;
  // the timer: clear for a while, then rain for a while, then clear again
  phaseT += dt;
  if (forced === null && phaseT > phaseLen) { phase = phase === 'clear' ? 'rain' : 'clear'; phaseT = 0; phaseLen = phase === 'clear' ? rg(180, 300) : rg(80, 140); }
  target = forced !== null ? forced : phase === 'rain' ? 1 : 0;
  const cur = G.rain || 0;
  G.rain = Math.abs(target - cur) < 0.002 ? target : cur + Math.sign(target - cur) * Math.min(Math.abs(target - cur), dt / 6); // smooth fade (about 6 s)
  const r = G.rain, indoor = camPos.x > 2900;
  rain.visible = r > 0.02 && !indoor;
  uni.uCam.value.copy(camPos); uni.uTime.value = G.time; uni.uAlpha.value = 0.7 * r;
  puddles.visible = r > 0.25 && !indoor; puddles.material.opacity = 0.7 * smooth(0.25, 0.85, r);
  const m = getMats();
  for (const k of ['road', 'asphalt']) { const mm = m[k]; if (!mm) continue; mm.color.setScalar(1 - 0.45 * r); mm.specular.setScalar(0.55 * r); mm.shininess = 55 + 60 * r; if (mm.envMap) mm.reflectivity = 0.13 * r; }
  if (chip) { const ic = r > 0.6 ? '🌧️' : r > 0.15 ? '🌦️' : '☀️'; if (ic !== lastIcon) { chip.textContent = ic; lastIcon = ic; } }
}

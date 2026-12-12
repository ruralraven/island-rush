// The Car Dealer: a glowing entry marker, display cars, and the shop screen.
import * as THREE from '../vendor/three.module.min.js';
import { G, saveGame } from './state.js';
import { POI, dealerSpots, ground } from './world.js';
import { VEH, SHOP, makeCar, makeVehicleModel } from './models.js';
import { emojiSprite, canvasTex } from './util.js';
import { sfx } from './audio.js';

const $ = id => document.getElementById(id);
let hooks = {}, marker = null, inside = true, display = [], sel = 'kart', open = false;
let pscene = null, pcam = null, pivot = null, podium = null;
const models = {};
export const owned = () => G.save.owned || (G.save.owned = []);
export function isOpen() { return open; }

export function initDealer(scene, h) {
  hooks = h;
  const d = POI.dealer;
  const y = ground(d.x, d.z, 60);
  // glowing entry marker
  const g = new THREE.Group(); g.position.set(d.x, y, d.z);
  const col = 0x00e5ff;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 2.4, 28, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }));
  ring.position.y = 1.2;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, depthWrite: false }));
  disc.position.y = 0.14;
  const sp = emojiSprite('🚘', 3.2, '#00000088'); sp.position.y = 4.6;
  g.add(ring, disc, sp); scene.add(g);
  marker = { g, sp, ring, y, x: d.x, z: d.z };
  // sign above the showroom
  const tex = canvasTex(512, 96, (c, w, hh) => {
    c.fillStyle = '#d50000'; c.fillRect(0, 0, w, hh); c.lineWidth = 8; c.strokeStyle = '#fff'; c.strokeRect(4, 4, w - 8, hh - 8);
    c.fillStyle = '#fff'; c.font = '900 56px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('CAR DEALER', w / 2, hh / 2 + 3);
  }, false);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(26, 4.9), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(d.cx, d.signY, d.signZ); scene.add(sign);
  // display cars on the podiums
  const kinds = ['flash', 'nova', 'monster', 'hover'];
  dealerSpots.forEach((s, i) => {
    const k = kinds[i % kinds.length];
    const m = makeCar(k, VEH[k].color, { merged: true });
    m.traverse(o => { if (o.isMesh) o.castShadow = !G.lite; });
    const sc = k === 'monster' ? 0.75 : 1;
    m.scale.setScalar(sc); m.position.set(s.x, s.y, s.z); m.rotation.y = i * 1.3; scene.add(m); display.push(m);
  });
  buildPreview();
  buildList();
  const click = (id, fn) => $(id).addEventListener('click', e => { e.preventDefault(); sfx.click(); fn(); });
  click('dl-close', close);
  window.addEventListener('keydown', e => { if (open && (e.key === 'Escape' || e.key.toLowerCase() === 'g')) { e.preventDefault(); close(); } });
  click('dl-buy', buy);
  click('dl-use', () => { close(); hooks.spawn(sel); });
}

function buildPreview() {
  pscene = new THREE.Scene();
  pcam = new THREE.PerspectiveCamera(32, 1.6, 0.5, 100);
  pscene.add(new THREE.HemisphereLight(0xffffff, 0x446688, 1.5));
  const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(6, 10, 8); pscene.add(dl);
  podium = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.4, 32), new THREE.MeshLambertMaterial({ color: 0xeceff1 }));
  podium.position.y = -0.2; pscene.add(podium);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(4.25, 4.25, 0.06, 32), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
  glow.position.y = 0.02; pscene.add(glow);
  pivot = new THREE.Group(); pscene.add(pivot);
}
function showModel(kind) {
  while (pivot.children.length) pivot.remove(pivot.children[0]);
  if (!models[kind]) models[kind] = VEH[kind].type === 'bike' ? makeVehicleModel(kind, VEH[kind].color) : makeCar(kind, VEH[kind].color);
  const m = models[kind]; pivot.add(m);
  const hw = m.userData.half; const size = Math.max(hw.l * 2, hw.w * 3, (VEH[kind].h || 1.8) * 1.6);
  const dist = size * 1.55 + 3;
  pcam.position.set(0, size * 0.34 + 1.2, dist); pcam.lookAt(0, size * 0.16 + 0.6, 0);
}

function buildList() {
  const list = $('dl-list');
  if (!list.children.length) {
    for (const k of SHOP) {
      const s = VEH[k];
      const b = document.createElement('button'); b.type = 'button'; b.className = 'dl-item'; b.dataset.k = k;
      b.innerHTML = `<span class="em">${s.emoji}</span><span class="nm">${s.name}</span><span class="pr"></span>`;
      b.addEventListener('click', e => { e.preventDefault(); sfx.click(); sel = k; refresh(); });
      list.appendChild(b);
    }
  }
  for (const b of list.children) {
    const k = b.dataset.k, isOwn = owned().includes(k);
    b.classList.toggle('sel', k === sel); b.classList.toggle('own', isOwn);
    b.querySelector('.pr').textContent = isOwn ? '✅ Yours' : '$' + VEH[k].price.toLocaleString('en-US');
  }
}
function bar(v) { return `<span class="sb"><i style="width:${v * 10}%"></i></span>`; }
function refresh() {
  const s = VEH[sel], isOwn = owned().includes(sel);
  $('dl-money').textContent = '$' + Math.round(G.money).toLocaleString('en-US');
  $('dl-name').textContent = `${s.emoji} ${s.name}`;
  $('dl-desc').textContent = s.desc;
  $('dl-price').textContent = isOwn ? 'You own this car!' : '$' + s.price.toLocaleString('en-US');
  $('dl-stats').innerHTML = `<div><b>Speed</b>${bar(s.stats[0])}</div><div><b>Handling</b>${bar(s.stats[1])}</div><div><b>Boost</b>${bar(s.stats[2])}</div>`;
  const buy = $('dl-buy'), use = $('dl-use');
  buy.classList.toggle('hidden', isOwn); use.classList.toggle('hidden', !isOwn);
  const need = s.price - Math.round(G.money);
  buy.disabled = need > 0; buy.classList.toggle('poor', need > 0);
  buy.textContent = need > 0 ? `Need $${need.toLocaleString('en-US')} more` : `Buy for $${s.price.toLocaleString('en-US')}`;
  buildList(); showModel(sel);
}
function buy() {
  const s = VEH[sel];
  if (owned().includes(sel)) return;
  if (Math.round(G.money) < s.price) { G.ui.toast(`You need $${s.price - Math.round(G.money)} more.`); return; }
  G.money -= s.price; owned().push(sel); saveGame(true);
  sfx.win(); sfx.money();
  G.ui.big(`🎉 You bought the ${s.name}!`, 'It is in your Garage. Tap Drive it!');
  hooks.onChange && hooks.onChange();
  refresh();
}
export function openDealer() {
  if (open) return;
  open = true; G.paused = true; hooks.clearKeys && hooks.clearKeys();
  $('dealer').classList.remove('hidden'); $('hud').classList.add('hidden'); $('touch').classList.add('hidden');
  if (!SHOP.includes(sel)) sel = SHOP[0];
  refresh();
}
export function close() {
  if (!open) return;
  open = false; G.paused = false; hooks.clearKeys && hooks.clearKeys();
  $('dealer').classList.add('hidden'); $('hud').classList.remove('hidden'); if (G.isTouch) $('touch').classList.remove('hidden');
}
export function updateDealer(dt) {
  if (!marker) return;
  const p = G.player, pos = p.pos;
  const dx = pos.x - marker.x, dz = pos.z - marker.z, d = Math.hypot(dx, dz);
  marker.sp.position.y = 4.6 + Math.sin(G.time * 2.4) * 0.25;
  marker.ring.rotation.y += dt * 0.8;
  if (d > 60) return;
  for (const m of display) m.rotation.y += dt * 0.4;
  const okMode = p.mode === 'foot' || (p.inVehicle && p.vehicle.type === 'car');
  if (d > 7) inside = false;
  else if (d < 4.6 && !inside && okMode && !G.mission && !(G.range && G.range.on)) { inside = true; openDealer(); }
}
export function renderDealer(renderer, dt) {
  const el = $('dl-view'); const r = el.getBoundingClientRect();
  const W = window.innerWidth, H = window.innerHeight;
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
  renderer.setClearColor(0x0b2a43, 1); renderer.clear();
  if (r.width < 4 || r.height < 4) return;
  const y = H - r.bottom;
  renderer.setScissorTest(true); renderer.setViewport(r.left, y, r.width, r.height); renderer.setScissor(r.left, y, r.width, r.height);
  renderer.setClearColor(0x2f86bd, 1); renderer.clear();
  pcam.aspect = r.width / r.height; pcam.updateProjectionMatrix();
  pivot.rotation.y += dt * 0.9;
  renderer.render(pscene, pcam);
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
}

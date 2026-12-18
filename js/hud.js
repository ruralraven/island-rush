import { G } from './state.js';
import { POI, mapCanvas, worldToMap, icons, X0, Z0, X1, Z1 } from './world.js';
import { activeCheckpoint, starCount } from './missions.js';
import { VEH } from './models.js';
import { aliveTargets } from './paint.js';
import { v8MapData, chestCount } from './v8.js';

const $ = id => document.getElementById(id);
let toastT = 0, bigT = 0, popT = 0;
const queue = [];
export const ui = {
  toast(msg) { if (queue.length < 3 && queue[queue.length - 1] !== msg && $('toast').textContent !== msg) queue.push(msg); },
  big(a, b = '') { $('big-a').textContent = a; $('big-b').textContent = b; const el = $('big'); el.classList.remove('hidden'); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; bigT = 2.6; },
  banner(title, goal, time) {
    const el = $('banner');
    if (!title) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden'); $('banner-title').textContent = title; $('banner-goal').textContent = goal;
    const t = $('banner-time'); t.textContent = time !== undefined ? `⏱ ${Math.max(0, Math.ceil(time))}` : ''; t.classList.toggle('low', time < 10);
  },
  hold(label, f) { const el = $('hold'); if (!label) { el.classList.add('hidden'); return; } el.classList.remove('hidden'); $('hold-label').textContent = label; $('hold-fill').style.width = `${Math.min(100, f * 100)}%`; },
  moneyPop(n) { const el = $('money-pop'); el.textContent = `+$${n}`; el.classList.remove('hidden'); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; popT = 1.2; },
  prompt(msg) { const el = $('prompt'); if (!msg) el.classList.add('hidden'); else { el.classList.remove('hidden'); if (el.textContent !== msg) el.textContent = msg; } },
};
G.ui = ui;

let lastMoney = -1, lastWanted = -1, lastStars = '', lastChests = '';
export function updateHud(dt, camYaw) {
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.add('hidden'); }
  if (toastT <= 0 && queue.length) { const m = queue.shift(); $('toast').textContent = m; $('toast').classList.remove('hidden'); toastT = 2.8; }
  if (bigT > 0) { bigT -= dt; if (bigT <= 0) $('big').classList.add('hidden'); }
  if (popT > 0) { popT -= dt; if (popT <= 0) $('money-pop').classList.add('hidden'); }
  const m = Math.round(G.money); if (m !== lastMoney) { lastMoney = m; $('money-n').textContent = m.toLocaleString('en-US'); }
  if (G.wanted !== lastWanted) { lastWanted = G.wanted; [...$('wanted').children].forEach((s, i) => s.classList.toggle('on', i < G.wanted)); }
  G.wantedFlash = Math.max(0, G.wantedFlash - dt);
  $('wanted').classList.toggle('flash', G.wantedFlash > 0 || G.bustMeter > 0.05);
  const sc = starCount(), ss = `${sc.got}/${sc.total}`; if (ss !== lastStars) { lastStars = ss; $('star-n').textContent = ss; }
  const cc = chestCount(), cs = `${cc.got}/${cc.total}`; if (cs !== lastChests) { lastChests = cs; const ce = $('chest-n'); if (ce) ce.textContent = cs; }
  const hide = G.wanted > 0 && G.seenTimer > 0.6;
  $('hide-meter').classList.toggle('hidden', !hide || G.bustMeter > 0.05);
  if (hide) $('hide-fill').style.width = `${Math.min(100, G.seenTimer / 10 * 100)}%`;
  $('bust-meter').classList.toggle('hidden', G.bustMeter <= 0.05);
  $('bust-fill').style.width = `${G.bustMeter * 100}%`;
  const p = G.player;
  if (p.inVehicle) {
    const v = p.vehicle;
    $('veh-chip').classList.remove('hidden');
    $('veh-name').textContent = `${VEH[v.kind].emoji} ${VEH[v.kind].name}${v.type === 'heli' ? `  ·  ⬆ ${Math.max(0, Math.round(v.pos.y))} m` : ''}`;
    $('speed-n').textContent = Math.round(v.speed * 2.237);
    $('nitro-fill').style.width = `${(v.type === 'heli' ? v.spin : v.nitro) * 100}%`;
  } else $('veh-chip').classList.add('hidden');
  drawMinimap(camYaw);
}

const mm = () => $('minimap');
let mmCtx = null;
function drawMinimap(camYaw) {
  const c = mm(); if (!mmCtx) mmCtx = c.getContext('2d');
  const g = mmCtx, W = c.width, R = W / 2;
  const p = G.player, pos = p.pos;
  const range = p.inVehicle && p.vehicle.type === 'heli' ? 420 : p.inVehicle ? 260 : 170;
  const k = R / range; // pixels per meter
  g.save(); g.clearRect(0, 0, W, W);
  g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#1b6f8f'; g.fillRect(0, 0, W, W);
  g.translate(R, R);
  const rot = -Math.PI / 2 - Math.atan2(Math.cos(camYaw), Math.sin(camYaw));
  g.rotate(rot);
  const [mx, my] = worldToMap(pos.x, pos.z);
  const s = k / mapCanvas.sx;
  g.drawImage(mapCanvas.canvas, -mx * s, -my * s, mapCanvas.canvas.width * s, mapCanvas.canvas.height * s);
  g.restore();
  const toMini = (x, z) => {
    const dx = (x - pos.x) * k, dz = (z - pos.z) * k;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    return [R + dx * cr - dz * sr, R + dx * sr + dz * cr];
  };
  g.save(); g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '18px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif';
  for (const ic of icons) {
    if (ic.marker && (G.mission || (ic.marker.rob && ic.marker.cool > 0))) continue;
    const [x, y] = toMini(ic.x, ic.z);
    if (Math.hypot(x - R, y - R) > R - 8) continue;
    g.fillText(ic.icon, x, y);
  }
  if (G.blaster && G.blaster.on) for (const t of aliveTargets()) { const [x, y] = toMini(t.x, t.z); if (Math.hypot(x - R, y - R) > R - 6) continue; g.fillStyle = t.type === 'board' ? '#ffffff' : '#ff4081'; g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.stroke(); }
  // traffic dots
  for (const t of G.traffic) { const [x, y] = toMini(t.pos.x, t.pos.z); if (Math.hypot(x - R, y - R) < R) { g.fillStyle = '#e0e0e0'; g.fillRect(x - 2, y - 2, 4, 4); } }
  // police
  const ph = Math.floor(G.time * 4) % 2;
  for (const c of G.police) {
    const [x, y] = toMini(c.pos.x, c.pos.z); if (Math.hypot(x - R, y - R) > R - 4) continue;
    g.fillStyle = c.mode === 'chase' ? (ph ? '#ff1744' : '#2979ff') : '#2979ff';
    g.beginPath(); g.arc(x, y, c.mode === 'chase' ? 6 : 4.5, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
  }
  // v6 police boats and helicopter
  for (const c of [...(G.policeBoats || []), ...(G.policeHeli ? [G.policeHeli] : [])]) {
    const [x, y] = toMini(c.pos.x, c.pos.z); if (Math.hypot(x - R, y - R) > R - 4) continue;
    g.fillStyle = ph ? '#ff1744' : '#2979ff'; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
    if (c.heli) { g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 7, y + 6); g.lineTo(x - 7, y + 6); g.closePath(); g.fill(); g.stroke(); if (c.cone && c.cone.visible) { const [sx, sy] = toMini(c.spot.x, c.spot.z); g.fillStyle = 'rgba(255,240,150,0.45)'; g.beginPath(); g.arc(sx, sy, 6, 0, Math.PI * 2); g.fill(); } }
    else { g.fillRect(x - 5, y - 5, 10, 10); g.strokeRect(x - 5, y - 5, 10, 10); }
  }
  // v8: nearby unopened treasure chests & live event beacon on minimap
  const v8m = v8MapData();
  for (const ch of v8m.chests) {
    if (ch.opened) continue;
    const [cx, cy] = toMini(ch.x, ch.z);
    if (Math.hypot(cx - R, cy - R) < R - 6) {
      g.fillStyle = '#ffd54f'; g.strokeStyle = '#5d4037'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(cx, cy, 4, 0, Math.PI * 2); g.fill(); g.stroke();
    }
  }
  if (v8m.event) {
    let [ex, ey] = toMini(v8m.event.x, v8m.event.z);
    const ed = Math.hypot(ex - R, ey - R);
    if (ed > R - 12) { ex = R + (ex - R) / ed * (R - 12); ey = R + (ey - R) / ed * (R - 12); }
    g.strokeStyle = '#ffd740'; g.lineWidth = 2.5;
    g.beginPath(); g.arc(ex, ey, 6 + Math.sin(G.time * 6) * 2, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ff6f00'; g.beginPath(); g.arc(ex, ey, 3.5, 0, Math.PI * 2); g.fill();
  }
  // checkpoint or pin
  const tgt = activeCheckpoint() || G.jobTarget || G.pin;
  if (tgt) {
    let [x, y] = toMini(tgt.x, tgt.z); const d = Math.hypot(x - R, y - R);
    if (d > R - 12) { x = R + (x - R) / d * (R - 12); y = R + (y - R) / d * (R - 12); }
    g.fillStyle = activeCheckpoint() || G.jobTarget ? '#ffeb3b' : '#ff4081'; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 2; g.stroke();
  }
  g.restore();
  // player arrow
  const heading = p.inVehicle ? p.vehicle.yaw : p.yaw;
  const a = rot + Math.atan2(Math.cos(heading), Math.sin(heading));
  g.save(); g.translate(R, R); g.rotate(a + Math.PI / 2);
  g.fillStyle = '#ffeb3b'; g.strokeStyle = '#000'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 7); g.lineTo(0, 3); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke();
  g.restore();
  // north marker
  const [nx, ny] = [R + Math.cos(rot - Math.PI / 2) * (R - 10), R + Math.sin(rot - Math.PI / 2) * (R - 10)];
  g.font = 'bold 14px sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeText('N', nx, ny); g.fillText('N', nx, ny);
}

export function drawBigMap() {
  const c = $('bigmap'), src = mapCanvas.canvas;
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '22px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif';
  for (const ic of icons) { const [x, y] = worldToMap(ic.x, ic.z); g.fillText(ic.icon, x, y); }
  for (const cp of G.police) { const [x, y] = worldToMap(cp.pos.x, cp.pos.z); g.fillStyle = '#2979ff'; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
  for (const c of [...(G.policeBoats || []), ...(G.policeHeli ? [G.policeHeli] : [])]) { const [x, y] = worldToMap(c.pos.x, c.pos.z); g.fillText(c.heli ? '🚁' : '🚤', x, y); }
  const tgt = activeCheckpoint() || G.jobTarget || G.pin;
  if (tgt) { const [x, y] = worldToMap(tgt.x, tgt.z); g.fillText(activeCheckpoint() ? '⭐' : '📍', x, y - 8); }
  const p = G.player; const [px, py] = worldToMap(p.pos.x, p.pos.z);
  const heading = p.inVehicle ? p.vehicle.yaw : p.yaw;
  g.save(); g.translate(px, py); g.rotate(Math.atan2(Math.cos(heading), Math.sin(heading)) + Math.PI / 2);
  g.fillStyle = '#ffeb3b'; g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -14); g.lineTo(10, 10); g.lineTo(0, 4); g.lineTo(-10, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
  g.font = 'bold 16px sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3;
  const label = (t, x, z) => { const [a, b] = worldToMap(x, z); g.strokeText(t, a, b); g.fillText(t, a, b); };
  // v8: draw unopened treasure chests & active live event on Big Map
  const v8b = v8MapData();
  for (const ch of v8b.chests) {
    if (ch.opened) continue;
    const [cx, cy] = worldToMap(ch.x, ch.z);
    g.fillStyle = '#ffd54f'; g.strokeStyle = '#5d4037'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  if (v8b.event) {
    const [ex, ey] = worldToMap(v8b.event.x, v8b.event.z);
    g.strokeStyle = '#ffd740'; g.lineWidth = 4;
    g.beginPath(); g.arc(ex, ey, 14, 0, Math.PI * 2); g.stroke();
    g.font = '18px sans-serif'; g.fillText('⚡', ex, ey);
  }
  g.font = 'bold 16px sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3;
  label('Rush Town', -50, 20); label('Downtown', -10, 175); label('Fun Fair', 150, 415); label('Pine Forest', -300, -250); label('Mount Rush', 130, -150); label('Sunny Beach', -60, 520); label('Palm Isle', 840, 40); label('Airport', -415, -200); if (POI.dealer) label('Car Dealer', POI.dealer.x, POI.dealer.z + 14); if (POI.stuntPark) label('Stunt Park', POI.stuntPark.x, POI.stuntPark.z + 24); if (POI.lighthouse) label('Lighthouse Cove', POI.lighthouse.x, POI.lighthouse.z + 22); label('Big Red Bridge', 610, 100);
  const sc = starCount(), cc = chestCount();
  $('map-stats').textContent = `🌟 Stars: ${sc.got}/${sc.total}  ·  🪙 Chests: ${cc.got}/${cc.total}  ·  🔥 Jumps: ${G.save.stunts.length}/6  ·  💵 ${Math.round(G.money).toLocaleString('en-US')}`;
}
export function mapClickToWorld(ev) {
  const c = $('bigmap'), r = c.getBoundingClientRect();
  const px = (ev.clientX - r.left) / r.width * c.width, py = (ev.clientY - r.top) / r.height * c.height;
  return { x: X0 + px / mapCanvas.sx, z: Z0 + py / mapCanvas.sz };
}

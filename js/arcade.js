// v7.3: the arcade mini-games. A small canvas overlay (touch + keyboard). Each play costs $5,
// the best score of each game is saved in localStorage, and a good score pays a small cash prize.
import { G, saveGame } from './state.js';
import { sfx, initAudio } from './audio.js';

const $ = id => document.getElementById(id);
export const COST = 5, TIME = 30;
export const GAMES = {
  moles: { name: 'Mole Pop', icon: '🐹', how: 'Tap the moles when they pop up! Keys: Q W E / A S D / Z X C (or 7 8 9 / 4 5 6 / 1 2 3).', prizes: [[8, 8], [14, 15], [20, 30]], unit: 'pops' },
  coins: { name: 'Coin Catch', icon: '🪙', how: 'Slide the basket to catch coins! Dodge the smelly socks. Drag, or use the arrow keys / A D.', prizes: [[12, 8], [22, 15], [32, 30]], unit: 'points' },
};
const BEST_KEY = 'islandRush.arcade.v1';
const W = 360;
let cv, cx, open = false, id = null, st = 'ready', raf = 0, last = 0, g = null, keys = {}, wired = false;
export const astate = { opened: 0, started: 0, finished: 0, lastScore: 0, lastPrize: 0 };

export function arcadeBest() { try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch (e) { return {}; } }
function setBest(k, v) { const b = arcadeBest(); if (v > (b[k] || 0)) { b[k] = v; try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch (e) {} return true; } return false; }
export function prizeFor(game, score) { let p = 0; for (const [s, c] of GAMES[game].prizes) if (score >= s) p = c; return p; }
export function isOpen() { return open; }

export function initArcade(hooks = {}) {
  if (wired) return; wired = true;
  cv = $('ar-cv'); cx = cv.getContext('2d');
  const click = (i, f) => $(i).addEventListener('click', e => { e.preventDefault(); initAudio(); sfx.click(); f(); });
  click('ar-start', () => start());
  click('ar-quit', () => close());
  const pt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * W / r.height }; };
  cv.addEventListener('pointerdown', e => { if (!open) return; e.preventDefault(); const p = pt(e); onPoint(p.x, p.y, true); });
  cv.addEventListener('pointermove', e => { if (!open || !(e.buttons || e.pointerType === 'touch')) return; const p = pt(e); onPoint(p.x, p.y, false); });
  window.addEventListener('keydown', e => {
    if (!open) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if ((k === 'enter' || k === ' ') && st !== 'play') { e.preventDefault(); start(); return; }
    keys[k] = true; if (st === 'play') onKey(k);
    if (['arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  }, true);
  window.addEventListener('keyup', e => { delete keys[e.key.toLowerCase()]; });
  window.__arcade = { astate, get moleIndex() { return g && g.mole && !g.mole.hit ? g.mole.i : -1; }, get state() { return st; }, get score() { return g ? g.score : 0; }, hit: () => { if (g && g.mole) onPoint(g.cells[g.mole.i].x, g.cells[g.mole.i].y, true); }, setScore: n => { if (g) g.score = n; }, endNow: () => { if (g) g.t = 0; }, GAMES, prizeFor };
}

export function openArcade(game, hooks) {
  if (open) return;
  initArcade();
  id = game; open = true; st = 'ready'; keys = {}; astate.opened++;
  G.paused = true; if (hooks && hooks.clearKeys) hooks.clearKeys();
  $('arcade').classList.remove('hidden'); $('hud').classList.add('hidden'); $('touch').classList.add('hidden');
  paintInfo(); draw(); cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(loop);
}
export function close() {
  if (!open) return;
  open = false; st = 'ready'; cancelAnimationFrame(raf); g = null; keys = {};
  G.paused = false;
  $('arcade').classList.add('hidden'); $('hud').classList.remove('hidden'); if (G.isTouch) $('touch').classList.remove('hidden');
}
function paintInfo(extra) {
  const G_ = GAMES[id], best = arcadeBest()[id] || 0;
  $('ar-title').textContent = `${G_.icon} ${G_.name}`;
  $('ar-money').textContent = `$${Math.round(G.money)}`;
  const pr = G_.prizes.map(([s, c]) => `${s}+ = $${c}`).join(' · ');
  $('ar-info').innerHTML = extra || `<div>${G_.how}</div><div class="ar-sub">Best: <b>${best}</b> · Prizes: ${pr}</div>`;
  $('ar-start').textContent = st === 'over' ? `Play again · $${COST}` : `Play · $${COST}`;
  $('ar-start').classList.toggle('hidden', st === 'play');
  $('ar-start').classList.toggle('poor', Math.round(G.money) < COST);
}
function start() {
  if (st === 'play') return;
  if (Math.round(G.money) < COST) { paintInfo(`<div class="ar-warn">You need $${COST} to play. Earn some cash with a job first!</div>`); sfx.fail(); return; }
  G.money -= COST; saveGame(true); sfx.coin(); astate.started++;
  st = 'play'; astate.lastScore = 0;
  g = { t: TIME, score: 0, time: 0 };
  if (id === 'moles') {
    g.cells = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) g.cells.push({ x: 60 + c * 120, y: 120 + r * 85 });
    g.mole = null; g.gap = 0.4; g.hitFx = [];
  } else { g.bx = W / 2; g.items = []; g.spawn = 0; g.fx = []; }
  paintInfo(`<div>Go go go! ${GAMES[id].name}</div>`); $('ar-start').classList.add('hidden');
}
function end() {
  st = 'over';
  const score = g.score, isBest = setBest(id, score), prize = prizeFor(id, score);
  astate.finished++; astate.lastScore = score; astate.lastPrize = prize;
  if (prize) { G.money += prize; saveGame(true); G.ui && G.ui.moneyPop && G.ui.moneyPop(prize); sfx.win(); } else sfx.fail();
  g.over = { score, isBest, prize };
  paintInfo(`<div class="ar-big">Score: ${score}${isBest ? ' 🏆 New best!' : ''}</div><div>${prize ? `🎉 You won a $${prize} prize!` : `Next prize at ${GAMES[id].prizes[0][0]} ${GAMES[id].unit}. Try again!`}</div>`);
}
function onPoint(x, y, down) {
  if (st !== 'play' || !g) return;
  if (id === 'moles' && down) {
    if (g.mole && !g.mole.hit) { const c = g.cells[g.mole.i]; if (Math.hypot(x - c.x, y - c.y + 8) < 52) hitMole(); else { g.miss = 0.25; } }
  } else if (id === 'coins') g.bx = Math.max(34, Math.min(W - 34, x));
}
function hitMole() { g.mole.hit = true; g.mole.hitT = 0.22; g.score++; g.hitFx.push({ i: g.mole.i, t: 0 }); sfx.check(); }
const MOLE_KEYS = { q: 0, w: 1, e: 2, a: 3, s: 4, d: 5, z: 6, x: 7, c: 8, 7: 0, 8: 1, 9: 2, 4: 3, 5: 4, 6: 5, 1: 6, 2: 7, 3: 8 };
function onKey(k) {
  if (id === 'moles' && k in MOLE_KEYS && g.mole && !g.mole.hit) { if (g.mole.i === MOLE_KEYS[k]) hitMole(); else g.miss = 0.25; }
}
function loop(now) {
  if (!open) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now; update(dt); draw();
  raf = requestAnimationFrame(loop);
}
function update(dt) {
  if (st !== 'play' || !g) return;
  g.time += dt; g.t -= dt; if (g.miss) g.miss = Math.max(0, g.miss - dt);
  if (id === 'moles') {
    for (const f of g.hitFx) f.t += dt; g.hitFx = g.hitFx.filter(f => f.t < 0.5);
    if (g.mole) {
      g.mole.age += dt; if (g.mole.hit) g.mole.hitT -= dt;
      const life = Math.max(0.55, 1.15 - g.time * 0.018);
      if ((g.mole.hit && g.mole.hitT <= 0) || (!g.mole.hit && g.mole.age > life)) { g.mole = null; g.gap = 0.15 + Math.random() * 0.3; }
    } else { g.gap -= dt; if (g.gap <= 0) { let i; do { i = (Math.random() * 9) | 0; } while (g.last === i); g.last = i; g.mole = { i, age: 0, hit: false }; } }
  } else {
    const sp = 260 * dt; if (keys.arrowleft || keys.a) g.bx -= sp; if (keys.arrowright || keys.d) g.bx += sp; g.bx = Math.max(34, Math.min(W - 34, g.bx));
    g.spawn -= dt;
    if (g.spawn <= 0) { g.spawn = Math.max(0.28, 0.62 - g.time * 0.01); const r = Math.random(); g.items.push({ x: 24 + Math.random() * (W - 48), y: -20, v: 110 + Math.random() * 60 + g.time * 3, kind: r < 0.18 ? 'sock' : r < 0.3 ? 'gold' : 'coin' }); }
    for (const it of g.items) {
      it.y += it.v * dt;
      if (!it.done && it.y > 308 && it.y < 340 && Math.abs(it.x - g.bx) < 44) {
        it.done = true; if (it.kind === 'sock') { g.score = Math.max(0, g.score - 2); sfx.boing(); g.fx.push({ x: it.x, y: 300, t: 0, txt: '-2' }); } else { const p = it.kind === 'gold' ? 3 : 1; g.score += p; sfx.coin(); g.fx.push({ x: it.x, y: 300, t: 0, txt: '+' + p }); }
      }
    }
    g.items = g.items.filter(it => !it.done && it.y < 390);
    for (const f of g.fx) f.t += dt; g.fx = g.fx.filter(f => f.t < 0.6);
  }
  if (g.t <= 0) end();
}
// ---------- drawing ----------
function rr(x, y, w, h, r) { cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); }
function emoji(t, x, y, s) { cx.font = `${s}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(t, x, y); }
function draw() {
  if (!cx) return;
  const grd = cx.createLinearGradient(0, 0, 0, W); grd.addColorStop(0, '#2a1060'); grd.addColorStop(1, '#0d1b4a');
  cx.fillStyle = grd; cx.fillRect(0, 0, W, W);
  if (id === 'moles') drawMoles(); else drawCoins();
  // HUD
  if (st === 'play' && g) {
    cx.fillStyle = '#fff'; cx.font = '800 22px system-ui, sans-serif'; cx.textAlign = 'left'; cx.textBaseline = 'top'; cx.fillText(`Score ${g.score}`, 12, 10);
    cx.textAlign = 'right'; cx.fillStyle = g.t < 6 ? '#ff8a80' : '#ffee58'; cx.fillText(`⏱ ${Math.max(0, Math.ceil(g.t))}`, W - 12, 10);
  } else if (st === 'ready') { cx.fillStyle = '#ffffffcc'; cx.font = '800 26px system-ui, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(`Press Play · $${COST}`, W / 2, 56); }
  else if (st === 'over' && g && g.over) { cx.fillStyle = '#000a'; cx.fillRect(0, 0, W, W); cx.fillStyle = '#ffee58'; cx.font = '800 40px system-ui, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(`${g.over.score}`, W / 2, W / 2 - 14); cx.fillStyle = '#fff'; cx.font = '700 20px system-ui, sans-serif'; cx.fillText(g.over.prize ? `Prize: $${g.over.prize}!` : 'Time is up!', W / 2, W / 2 + 28); }
}
function drawMoles() {
  const cells = g ? g.cells : [...Array(9)].map((_, k) => ({ x: 60 + (k % 3) * 120, y: 120 + ((k / 3) | 0) * 85 }));
  cells.forEach((c, k) => {
    cx.fillStyle = '#3e2723'; cx.beginPath(); cx.ellipse(c.x, c.y + 22, 44, 15, 0, 0, 7); cx.fill();
    const m = g && g.mole && g.mole.i === k ? g.mole : null;
    if (m) { const pop = Math.min(1, m.age / 0.12); const y = c.y + 22 - 40 * pop; emoji(m.hit ? '😵' : '🐹', c.x, y, 54); }
    cx.fillStyle = '#5d4037'; cx.beginPath(); cx.ellipse(c.x, c.y + 28, 46, 14, 0, 0, Math.PI); cx.fill();
    cx.fillStyle = '#ffffff55'; cx.font = '700 11px system-ui, sans-serif'; cx.textAlign = 'center'; cx.fillText('QWE/ASD/ZXC'[k + ((k / 3) | 0)], c.x, c.y + 44);
  });
  if (g) for (const f of g.hitFx) { cx.globalAlpha = 1 - f.t * 2; const c = cells[f.i]; emoji('⭐', c.x + 20, c.y - 22 - f.t * 40, 28); cx.globalAlpha = 1; }
  if (g && g.miss) { cx.fillStyle = `rgba(255,80,80,${g.miss})`; cx.fillRect(0, 0, W, W); }
}
function drawCoins() {
  if (!g) { emoji('🧺', W / 2, 320, 64); for (let i = 0; i < 6; i++) emoji('🪙', 40 + i * 56, 100 + (i % 3) * 50, 34); return; }
  for (const it of g.items) emoji(it.kind === 'sock' ? '🧦' : '🪙', it.x, it.y, it.kind === 'gold' ? 46 : 34);
  for (const it of g.items) if (it.kind === 'gold') { cx.fillStyle = '#ffee5877'; cx.beginPath(); cx.arc(it.x, it.y, 26, 0, 7); cx.fill(); }
  emoji('🧺', g.bx, 322, 66);
  for (const f of g.fx) { cx.globalAlpha = 1 - f.t / 0.6; cx.fillStyle = f.txt[0] === '-' ? '#ff8a80' : '#ffee58'; cx.font = '800 24px system-ui, sans-serif'; cx.fillText(f.txt, f.x, f.y - f.t * 60); cx.globalAlpha = 1; }
}

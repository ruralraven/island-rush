// Keyboard, mouse and touch controls all end up in one simple object.
export const input = {
  x: 0, y: 0, fire: false, boost: false, jump: false, up: false, down: false, horn: false,
  camDX: 0, camDY: 0, lastCamMove: -10, zoom: 0,
  pressed: new Set(), // one-shot actions: enter, map, pause, garage, reset, mute
};
const keys = new Set();
let mouseFire = false;
const $ = id => document.getElementById(id);
const touchState = { jx: 0, jy: 0, fire: false, boost: false, jump: false, up: false, down: false, horn: false };

export function initInput(canvas) {
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
    if (e.repeat) { keys.add(k); return; }
    keys.add(k);
    if (k === 'e' || k === 'f' || k === 'enter') input.pressed.add('enter');
    if (k === 'm') input.pressed.add('map');
    if (k === 'p' || k === 'escape') input.pressed.add('pause');
    if (k === 'g') input.pressed.add('garage');
    if (k === 'r') input.pressed.add('reset');
    if (k === 'n') input.pressed.add('mute');
    if (k === 'l') input.pressed.add('daynight');
    if (k === 'k') input.pressed.add('radio');
    if (k === 'j') input.pressed.add('nextevent');
    if (k === 'b') input.pressed.add('blaster');
    if (k === 'v') input.pressed.add('fire');
  });
  window.addEventListener('keyup', e => { keys.delete(e.key.toLowerCase()); });
  window.addEventListener('blur', () => keys.clear());
  // mouse drag to look around
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (e.pointerType === 'mouse' && e.button === 0) { mouseFire = true; input.pressed.add('fire'); }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const k = e.pointerType === 'touch' ? 0.009 : 0.006;
    input.camDX += (e.clientX - drag.x) * k; input.camDY += (e.clientY - drag.y) * k;
    drag.x = e.clientX; drag.y = e.clientY; input.lastCamMove = performance.now() / 1000;
  });
  const end = e => { if (e.pointerType === 'mouse') mouseFire = false; if (drag && drag.id === e.pointerId) drag = null; };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', e => { input.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  // stop pinch zoom and double tap zoom on iPhone
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault());
  let lastTouch = 0;
  document.addEventListener('touchend', e => { const n = Date.now(); if (n - lastTouch < 350 && !(e.target.closest && e.target.closest('button'))) e.preventDefault(); lastTouch = n; }, { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  initTouch();
}

function initTouch() {
  const base = $('joy-base'), knob = $('joy-knob');
  if (!base) return;
  let id = null;
  const move = e => {
    const r = base.getBoundingClientRect(), max = r.width * 0.42;
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const l = Math.hypot(dx, dy); if (l > max) { dx *= max / l; dy *= max / l; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    touchState.jx = Math.abs(dx / max) < 0.12 ? 0 : dx / max;
    touchState.jy = Math.abs(dy / max) < 0.12 ? 0 : -dy / max;
  };
  base.addEventListener('pointerdown', e => { id = e.pointerId; try { base.setPointerCapture(id); } catch (err) {} move(e); e.preventDefault(); });
  base.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const up = e => { if (e.pointerId !== id) return; id = null; touchState.jx = touchState.jy = 0; knob.style.transform = ''; };
  base.addEventListener('pointerup', up); base.addEventListener('pointercancel', up);
  const hold = (el, key) => {
    if (!el) return;
    const on = e => { touchState[key] = true; el.classList.add('down'); try { el.setPointerCapture(e.pointerId); } catch (err) {} e.preventDefault(); };
    const off = () => { touchState[key] = false; el.classList.remove('down'); };
    el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
  };
  hold($('t-splat'), 'fire'); hold($('t-jump'), 'jump'); hold($('t-boost'), 'boost'); hold($('t-up'), 'up'); hold($('t-down'), 'down'); hold($('t-horn'), 'horn'); hold($('b-honk'), 'horn');
  const tap = (el, act) => el && el.addEventListener('pointerdown', e => { input.pressed.add(act); e.preventDefault(); });
  tap($('t-enter'), 'enter'); tap($('t-equip'), 'blaster'); tap($('t-splat'), 'fire'); tap($('t-splat'), 'splatbtn');
}

export function readInput() {
  const k = s => keys.has(s);
  let x = (k('d') || k('arrowright') ? 1 : 0) - (k('a') || k('arrowleft') ? 1 : 0);
  let y = (k('w') || k('arrowup') ? 1 : 0) - (k('s') || k('arrowdown') ? 1 : 0);
  if (touchState.jx || touchState.jy) { x = touchState.jx; y = touchState.jy; }
  input.x = x; input.y = y;
  input.fire = k('v') || mouseFire || touchState.fire;
  input.boost = k('shift') || touchState.boost;
  input.jump = k(' ') || touchState.jump;
  input.up = k(' ') || touchState.up;
  input.down = k('c') || k('control') || k('q') || touchState.down;
  input.horn = k('h') || touchState.horn;
  return input;
}
export function takePressed(a) { if (input.pressed.has(a)) { input.pressed.delete(a); return true; } return false; }
export function clearKeys() { keys.clear(); input.pressed.clear(); }

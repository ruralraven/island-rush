// Shared game state. Every module reads and writes this one object.
export const G = {
  scene: null, camera: null, renderer: null,
  lite: false, isTouch: false,
  time: 0, dt: 0, dayT: 0.7, night: 0,
  paused: true, started: false,
  player: null, vehicles: [], traffic: [], peds: [], police: [],
  wanted: 0, wantedFlash: 0, hideTimer: 0, bustMeter: 0, seenTimer: 0,
  mission: null, money: 0,
  save: null,
  toastQueue: [],
  muted: false,
  shake: 0,
};

const KEY = 'islandRush.v1';
export function loadSave() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
  s = Object.assign({ money: 0, stars: [], stunts: [], chests: [], radio: 0, best: {}, done: {}, muted: false, quality: 'auto', robbed: 0, bumps: 0, seenIntro: false, owned: [], popped: 0 }, s || {});
  G.save = s; G.money = s.money; G.muted = s.muted;
  return s;
}
let saveT = 0;
export function saveGame(force = false) {
  if (!G.save) return;
  const now = performance.now();
  if (!force && now - saveT < 1500) return;
  saveT = now;
  G.save.money = Math.round(G.money);
  G.save.muted = G.muted;
  try { localStorage.setItem(KEY, JSON.stringify(G.save)); } catch (e) { /* storage full or blocked */ }
}
export function resetSave() {
  try { localStorage.removeItem(KEY); } catch (e) {}
  loadSave();
}

import { G } from './state.js';
// All sounds are made with WebAudio. No sound files needed.
export const astats = { nodes: 0, horns: 0, sirenGain: 0, hornGain: 0, state: 'none', radio: 0 };
export const RADIO_STATIONS = ['Off', 'Island Chill', 'City Cruise', 'Arcade Rush'];
let radioIdx = 0, radioStep = 0, radioAcc = 0;
export function getRadio() { return { idx: radioIdx, name: RADIO_STATIONS[radioIdx] }; }
export function setRadio(i) { radioIdx = ((i % RADIO_STATIONS.length) + RADIO_STATIONS.length) % RADIO_STATIONS.length; astats.radio = radioIdx; radioStep = 0; radioAcc = 0; return getRadio(); }
export function cycleRadio() { return setRadio(radioIdx + 1); }
let hornN = null;
let ctx = null, master = null, engine = null, rotor = null, siren = null, noiseBuf = null, wind = null;
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = G.muted ? 0 : 0.55; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // engine
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; const o2 = ctx.createOscillator(); o2.type = 'square';
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
  const g = ctx.createGain(); g.gain.value = 0;
  const g2 = ctx.createGain(); g2.gain.value = 0.3;
  o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(master); o1.start(); o2.start();
  engine = { o1, o2, f, g };
  // rotor: noise through a band pass, pulsed
  const ns = ctx.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 300;
  const rg = ctx.createGain(); rg.gain.value = 0;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 12; const lg = ctx.createGain(); lg.gain.value = 0;
  lfo.connect(lg); lg.connect(rg.gain); ns.connect(bp); bp.connect(rg); rg.connect(master); ns.start(); lfo.start();
  rotor = { rg, lfo, lg };
  // siren
  const so = ctx.createOscillator(); so.type = 'triangle'; so.frequency.value = 700;
  const sg = ctx.createGain(); sg.gain.value = 0; so.connect(sg); sg.connect(master); so.start();
  siren = { so, sg };
  // friendly horn: two soft triangle tones (a third apart) with a tiny wobble; bikes get a higher double beep
  const h1 = ctx.createOscillator(), h2 = ctx.createOscillator(); h1.type = 'triangle'; h2.type = 'sine';
  const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1800;
  const hg = ctx.createGain(); hg.gain.value = 0; h1.connect(hf); h2.connect(hf); hf.connect(hg); hg.connect(master); h1.start(); h2.start();
  hornN = { h1, h2, hg, on: false }; astats.nodes += 12; astats.state = ctx.state;
  // wind/waves ambience
  const ws = ctx.createBufferSource(); ws.buffer = noiseBuf; ws.loop = true;
  const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 400;
  const wg = ctx.createGain(); wg.gain.value = 0.03; ws.connect(wf); wf.connect(wg); wg.connect(master); ws.start();
  wind = { wg, wf };
}
export function audioUnlocked() { return !!ctx && ctx.state === 'running'; }
export function setMuted(m) { G.muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.55, ctx.currentTime, 0.05); }
export function updateAudio(state) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const run = !G.paused;
  const { kind, speed = 0, throttle = 0, rotorSpin = 0, sirenAmt = 0, height = 0, horn = false } = state;
  astats.state = ctx.state;
  // horn (cars and motorcycles): held key or button keeps it sounding, volume is capped
  const hornOn = run && horn && (kind === 'car' || kind === 'bike');
  if (hornOn && !hornN.on) astats.horns++;
  hornN.on = hornOn;
  const bike = kind === 'bike', pulse = bike ? (Math.floor(G.time * 6) % 2 ? 1 : 0.25) : 1;
  hornN.h1.frequency.setTargetAtTime(bike ? 740 : 392, t, 0.01); hornN.h2.frequency.setTargetAtTime(bike ? 932 : 494, t, 0.01);
  hornN.hg.gain.setTargetAtTime(hornOn ? 0.11 * pulse : 0, t, 0.015); astats.hornGain = hornOn ? 0.11 * pulse : 0;
  const eng = run && (kind === 'car' || kind === 'bike' || kind === 'boat');
  const base = kind === 'bike' ? 70 : kind === 'boat' ? 45 : 50;
  engine.o1.frequency.setTargetAtTime(base + speed * (kind === 'bike' ? 5 : 3.2) + throttle * 15, t, 0.08);
  engine.o2.frequency.setTargetAtTime((base + speed * 3.2) * 0.5, t, 0.08);
  engine.f.frequency.setTargetAtTime(300 + speed * 25 + throttle * 300, t, 0.1);
  engine.g.gain.setTargetAtTime(eng ? 0.05 + Math.min(0.08, speed * 0.002) + Math.abs(throttle) * 0.03 : 0, t, 0.1);
  rotor.rg.gain.setTargetAtTime(run && kind === 'heli' ? 0.06 * rotorSpin : 0, t, 0.1);
  rotor.lg.gain.setTargetAtTime(run && kind === 'heli' ? 0.06 * rotorSpin : 0, t, 0.1);
  rotor.lfo.frequency.setTargetAtTime(6 + rotorSpin * 10, t, 0.2);
  const ph = Math.floor(G.time * 2.2) % 2;
  siren.so.frequency.setTargetAtTime(ph ? 620 : 880, t, 0.03);
  siren.sg.gain.setTargetAtTime(run ? Math.min(1, sirenAmt) * 0.07 : 0, t, 0.1); astats.sirenGain = run ? Math.min(1, sirenAmt) * 0.07 : 0; // louder when closer
  wind.wg.gain.setTargetAtTime(run ? 0.02 + Math.min(0.06, height * 0.0006 + speed * 0.0008) : 0, t, 0.3);
  // v8 Island Radio synth music loop
  if (run && !G.muted && radioIdx > 0) {
    const dtStep = radioIdx === 1 ? 0.28 : radioIdx === 2 ? 0.22 : 0.16;
    radioAcc += G.dt || 0.016;
    if (radioAcc >= dtStep) {
      radioAcc -= dtStep;
      const st = radioStep++ % 16;
      if (radioIdx === 1) {
        // Island Chill: sunny marimba arpeggio + warm bass
        const mel = [523, 659, 784, 659, 587, 740, 880, 740, 494, 659, 784, 988, 659, 587, 523, 0];
        const bas = [131, 0, 0, 0, 147, 0, 0, 0, 165, 0, 0, 0, 196, 0, 0, 0];
        if (mel[st]) tone(mel[st], 0.22, 'sine', 0.045);
        if (bas[st]) tone(bas[st], 0.45, 'triangle', 0.055);
      } else if (radioIdx === 2) {
        // City Cruise: smooth retro synthwave groove
        const mel = [440, 0, 523, 659, 587, 0, 523, 440, 392, 0, 494, 587, 659, 0, 523, 494];
        const bas = [110, 110, 0, 110, 131, 131, 0, 131, 98, 98, 0, 98, 123, 123, 0, 123];
        if (mel[st]) tone(mel[st], 0.2, 'triangle', 0.04);
        if (bas[st]) tone(bas[st], 0.18, 'sawtooth', 0.025);
      } else if (radioIdx === 3) {
        // Arcade Rush: upbeat chiptune loop
        const mel = [523, 659, 784, 1047, 784, 659, 587, 784, 880, 1047, 880, 784, 659, 784, 1047, 1319];
        const bas = [131, 0, 196, 0, 147, 0, 220, 0, 175, 0, 262, 0, 196, 0, 294, 0];
        if (mel[st]) tone(mel[st], 0.12, 'square', 0.024);
        if (bas[st]) tone(bas[st], 0.14, 'triangle', 0.04);
      }
    }
  }
}
function tone(freq, dur, type = 'sine', vol = 0.2, slide = 0, delay = 0) {
  if (!ctx || G.muted) return;
  astats.nodes += 2;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol = 0.3, freq = 800, delay = 0) {
  if (!ctx || G.muted) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur);
}
export const sfx = {
  coin: () => { tone(988, 0.08, 'square', 0.08); tone(1319, 0.18, 'square', 0.08, 0, 0.07); },
  star: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.25, 'triangle', 0.14, 0, i * 0.08)); },
  crash: (p = 1) => { noise(0.35, 0.35 * p, 900); tone(90, 0.3, 'sawtooth', 0.12 * p, -50); },
  boing: () => { tone(300, 0.35, 'sine', 0.22, 500); tone(180, 0.25, 'triangle', 0.1, 200, 0.05); },
  door: () => { tone(220, 0.08, 'square', 0.08); noise(0.08, 0.15, 2000, 0.03); },
  horn: () => { tone(415, 0.3, 'square', 0.08); tone(523, 0.3, 'square', 0.06); },
  splash: () => { noise(0.6, 0.35, 1500); },
  jump: () => tone(380, 0.15, 'sine', 0.12, 300),
  win: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.15, 0, i * 0.11)); },
  fail: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'triangle', 0.14, 0, i * 0.16)); },
  check: () => { tone(880, 0.1, 'triangle', 0.15); tone(1320, 0.18, 'triangle', 0.15, 0, 0.08); },
  alarm: () => { for (let i = 0; i < 6; i++) tone(i % 2 ? 1100 : 800, 0.18, 'square', 0.08, 0, i * 0.18); },
  money: () => { for (let i = 0; i < 5; i++) { tone(1200 + i * 120, 0.08, 'square', 0.06, 0, i * 0.06); } noise(0.2, 0.1, 4000, 0.1); },
  busted: () => { [660, 520, 400, 300].forEach((f, i) => tone(f, 0.3, 'sawtooth', 0.08, 0, i * 0.2)); },
  wanted: () => { tone(500, 0.12, 'square', 0.1); tone(700, 0.2, 'square', 0.1, 0, 0.12); },
  smash: () => { noise(0.18, 0.25, 2500); tone(600, 0.1, 'square', 0.05, -300); },
  click: () => tone(660, 0.05, 'square', 0.06),
  shoot: () => { noise(0.1, 0.12, 3500); tone(700, 0.1, 'sine', 0.1, -400); },
  splat: () => { noise(0.16, 0.22, 1500); tone(260, 0.16, 'sine', 0.16, -150); tone(520, 0.08, 'triangle', 0.08, -200, 0.03); },
  pop: () => { noise(0.07, 0.3, 6000); tone(1000, 0.12, 'triangle', 0.14, 600); tone(1500, 0.1, 'square', 0.05, 0, 0.07); },
  hey: () => { tone(520, 0.1, 'triangle', 0.08, 120); tone(440, 0.12, 'triangle', 0.08, -60, 0.1); },
  chest: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.24, 'triangle', 0.14, 0, i * 0.075)); },
  ring: () => { tone(880, 0.12, 'sine', 0.14, 240); tone(1320, 0.22, 'triangle', 0.13, 180, 0.06); },
  boost: () => { noise(0.28, 0.18, 2200); tone(220, 0.28, 'sawtooth', 0.07, 420); },
  event: () => { [440, 554, 659, 880].forEach((f, i) => tone(f, 0.2, 'triangle', 0.12, 0, i * 0.09)); },
};

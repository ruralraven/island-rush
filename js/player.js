import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { makePerson, animatePerson } from './models.js';
import { ground, terrainH, collide, waveH } from './world.js';
import { clamp, lerp, angDiff } from './util.js';
import { sfx } from './audio.js';

export class Player {
  constructor(x, z) {
    this.model = makePerson({ shirt: '#ff6f00', pants: '#1565c0', skin: '#e0ac69', hair: '#3e2723', cap: '#d50000', backpack: '#2e7d32' });
    G.scene.add(this.model);
    const cb = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xff4081, side: THREE.DoubleSide }));
    cb.scale.set(1, 0.6, 1); cb.position.y = 5;
    const lines = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 0.3, 3.2, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true }));
    lines.position.y = 3.4;
    this.chute = new THREE.Group(); this.chute.add(cb, lines); this.chute.visible = false; this.model.add(this.chute);
    this.pos = new THREE.Vector3(x, ground(x, z), z);
    this.vel = new THREE.Vector3(); this.vy = 0; this.yaw = 0;
    this.mode = 'foot'; this.vehicle = null; this.onGround = true; this.phase = 0;
    this.lastSafe = { x, z };
  }
  get inVehicle() { return this.mode === 'drive'; }
  get speed() { return this.mode === 'drive' ? this.vehicle.speed : Math.hypot(this.vel.x, this.vel.z); }
  teleport(x, z, y) {
    this.pos.set(x, y !== undefined ? y : ground(x, z), z); this.vel.set(0, 0, 0); this.vy = 0;
    this.mode = terrainH(x, z) < -1.1 && this.pos.y < 0.3 ? 'swim' : 'foot';
    this.chute.visible = false; this.model.visible = true; this.model.rotation.set(0, this.yaw, 0);
  }
  enter(v) {
    this.mode = 'drive'; this.vehicle = v; v.driver = 'player'; v.idle = 0;
    this.model.visible = v.type === 'bike' || v.type === 'boat';
    this.chute.visible = false;
    sfx.door();
  }
  exit() {
    const v = this.vehicle; if (!v) return;
    v.driver = null;
    const side = { x: -Math.cos(v.yaw), z: Math.sin(v.yaw) }; // the right side
    let x = v.pos.x - side.x * (v.half.w + 1.2), z = v.pos.z - side.z * (v.half.w + 1.2);
    this.vehicle = null; this.model.visible = true; this.yaw = v.yaw;
    const air = v.type === 'heli' && v.pos.y - ground(v.pos.x, v.pos.z, v.pos.y) > 4;
    if (v.type === 'boat') { // hop onto the nearest dry spot if close, else swim
      this.pos.set(x, waveH(x, z) - 0.2, z); this.mode = 'swim'; this.vel.set(0, 0, 0);
    } else if (air) {
      this.pos.set(v.pos.x, v.pos.y - 1.5, v.pos.z); this.mode = 'chute'; this.vy = -2; this.vel.copy(v.vel).multiplyScalar(0.5); this.chute.visible = true;
    } else {
      const p = { x, z }; collide(p, 0.45, v.pos.y + 0.5);
      this.pos.set(p.x, ground(p.x, p.z, v.pos.y + 1.5), p.z); this.mode = 'foot'; this.vel.set(0, 0, 0); this.vy = 0;
      if (terrainH(p.x, p.z) < -1.1 && this.pos.y < 0.3) this.mode = 'swim';
    }
    sfx.door();
  }
  update(dt, inp, camYaw) {
    if (this.mode === 'drive') {
      const v = this.vehicle;
      this.pos.copy(v.pos);
      if (v.type === 'bike') { this.model.position.set(0, 0, 0); this.model.visible = true; const st = v.spec.seat || [0.55, -0.15]; this.attachTo(v, 0.0, st[0], st[1]); animatePerson(this.model, 0, 0, 'sit'); }
      else if (v.type === 'boat') { this.attachTo(v, 0, 0.25, -0.4); animatePerson(this.model, 0, 0, 'sit'); }
      return;
    }
    if (this.model.parent !== G.scene) { G.scene.add(this.model); }
    if (this.mode === 'ride') { animatePerson(this.model, 0, 0, 'sit'); this.jumpHeld = inp.jump; return; }
    // input relative to the camera
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
    let mx = fx * inp.y + rx * inp.x, mz = fz * inp.y + rz * inp.x;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const mag = Math.min(1, ml);
    let speed = 0;
    if (this.mode === 'foot') speed = inp.boost ? 9 : 4.8;
    else if (this.mode === 'swim') speed = inp.boost ? 5 : 3.2;
    else if (this.mode === 'chute') speed = 7;
    const tvx = mx * speed, tvz = mz * speed;
    const accel = this.onGround || this.mode !== 'foot' ? 12 : 3;
    this.vel.x = lerp(this.vel.x, tvx, 1 - Math.exp(-accel * dt));
    this.vel.z = lerp(this.vel.z, tvz, 1 - Math.exp(-accel * dt));
    if (this.aim && this.mode === 'foot') this.yaw += angDiff(camYaw, this.yaw) * (1 - Math.exp(-22 * dt));
    else if (mag > 0.1) this.yaw += angDiff(Math.atan2(mx, mz), this.yaw) * (1 - Math.exp(-12 * dt));
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const p = { x: this.pos.x, z: this.pos.z };
    if (collide(p, 0.42, this.pos.y + 0.2)) { this.pos.x = p.x; this.pos.z = p.z; }
    const th = terrainH(this.pos.x, this.pos.z);
    const gy = ground(this.pos.x, this.pos.z, this.pos.y + 0.6);
    if (this.mode === 'foot') {
      if (this.onGround) {
        if (gy >= this.pos.y - 0.8) { this.pos.y = gy; this.vy = 0; }
        else { this.onGround = false; this.vy = 0; }
        if (inp.jump && !this.jumpHeld) { this.vy = 7.5; this.onGround = false; sfx.jump(); }
      }
      if (!this.onGround) {
        this.vy -= 20 * dt; this.pos.y += this.vy * dt;
        if (this.pos.y <= gy) { this.pos.y = gy; this.onGround = true; this.vy = 0; }
      }
      if (!this.onGround && this.vy < -9 && this.pos.y - gy > 9) { this.mode = 'chute'; this.chute.visible = true; this.vy = -6; if (G.ui && !this.chuteTip) { this.chuteTip = true; G.ui.toast('🪂 Your parachute opened!'); } }
      if (th < -1.1 && this.pos.y < 0.1 && gy < -1) { this.mode = 'swim'; sfx.splash(); }
      if (this.onGround && th > 0.5) this.lastSafe = { x: this.pos.x, z: this.pos.z };
    } else if (this.mode === 'swim') {
      this.onGround = false;
      const w = waveH(this.pos.x, this.pos.z) - 0.75;
      this.pos.y = lerp(this.pos.y, w, 1 - Math.exp(-6 * dt));
      if (gy > w - 0.2) { this.mode = 'foot'; this.pos.y = gy; this.onGround = true; }
    } else if (this.mode === 'chute') {
      this.vy = lerp(this.vy, -4.5, 1 - Math.exp(-2 * dt)); this.pos.y += this.vy * dt;
      if (this.pos.y <= gy) { this.pos.y = gy; this.mode = 'foot'; this.onGround = true; this.chute.visible = false; this.vy = 0; }
      else if (th < -1.1 && this.pos.y < 0.2) { this.mode = 'swim'; this.chute.visible = false; sfx.splash(); }
    }
    this.jumpHeld = inp.jump;
    // animate
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.phase += dt * (3 + hs * 1.4);
    const m = this.model; m.position.copy(this.pos);
    if (this.mode === 'swim') { m.rotation.set(1.25, this.yaw, 0, 'YXZ'); m.position.y += 0.4; animatePerson(m, this.phase, 1, 'swim'); }
    else if (this.mode === 'chute') { m.rotation.set(0, this.yaw, 0); animatePerson(m, this.phase, 0, 'air'); }
    else { m.rotation.set(0, this.yaw, 0); if (!this.onGround) animatePerson(m, this.phase, 0, 'air'); else animatePerson(m, this.phase, clamp(hs / 6, 0, 1) * 0.9);
      if (this.aim) { const u = m.userData; u.armR.rotation.x = -1.5; u.armR.rotation.z = -0.05; u.armL.rotation.x = -1.25; u.armL.rotation.z = 0.35; } }
  }
  attachTo(v, x, y, z) {
    const m = this.model;
    if (m.parent !== v.model) v.model.add(m);
    m.position.set(x, y, z); m.rotation.set(0, 0, 0);
  }
  detach() { if (this.model.parent !== G.scene) G.scene.add(this.model); }
}

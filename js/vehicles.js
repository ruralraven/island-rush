import * as THREE from '../vendor/three.module.min.js';
import { G } from './state.js';
import { VEH, makeVehicleModel, setBrake } from './models.js';
import { ground, terrainH, collide, nearProps, knockProp, waveH, onRamp, isRoad, inTown } from './world.js';
import { clamp, lerp, angDiff } from './util.js';

const hit = {};
export class Vehicle {
  constructor(kind, x, z, yaw = 0, opts = {}) {
    this.kind = kind; this.spec = VEH[kind]; this.type = this.spec.type;
    this.color = opts.color || this.spec.color;
    this.model = makeVehicleModel(kind, this.color);
    G.scene.add(this.model);
    this.pos = new THREE.Vector3(x, 0, z);
    this.vel = new THREE.Vector3();
    this.yaw = yaw; this.pitch = 0; this.roll = 0; this.steerVis = 0;
    this.onGround = true; this.vy = 0; this.airT = 0;
    this.spin = 0; this.nitro = 1; this.sunk = 0;
    this.half = this.model.userData.half;
    this.driver = null; this.isPolice = kind === 'police';
    this.home = { x, z, yaw, y: opts.y };
    this.idle = 0; this.lastRamp = null; this.takeoff = null;
    this.events = opts.events || {};
    this.placeAt(x, z, yaw, opts.y);
  }
  placeAt(x, z, yaw, y) {
    this.pos.set(x, 0, z); this.yaw = yaw; this.vel.set(0, 0, 0); this.vy = 0; this.sunk = 0;
    if (this.type === 'boat') this.pos.y = waveH(x, z);
    else this.pos.y = ground(x, z, y !== undefined ? y + 0.5 : 1e9);
    this.onGround = true; this.pitch = this.roll = 0; this.spin = 0;
    this.sync();
  }
  get wetGrip() { return 1 - 0.42 * (G.rain || 0); } // 1 when dry, about 0.58 in full rain
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  get fwdSpeed() { return this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw); }
  update(dt, c) {
    this.braking = ((c.throttle < -0.1 && (this.fwdSpeed || 0) > 1) || (c.handbrake && Math.abs(this.fwdSpeed || 0) > 1));
    if (this.type === 'heli') this.updateHeli(dt, c);
    else if (this.type === 'boat') this.updateBoat(dt, c);
    else this.updateCar(dt, c);
    this.sync(dt);
  }
  updateCar(dt, c) {
    const s = this.spec;
    if (this.sunk > 0) { this.sunk += dt; this.pos.y -= dt * 0.8; this.vel.multiplyScalar(Math.exp(-2 * dt)); this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; return; }
    let vf = this.fwdSpeed;
    const boosting = c.boost && this.nitro > 0.02 && (c.throttle > 0 || vf > 3) && this.driver === 'player';
    const nl = s.nitroLen || 1;
    if (boosting) {
      this.nitro = Math.max(0, this.nitro - dt * 0.28 / nl);
      if (c.throttle <= 0) c = Object.assign({}, c, { throttle: 1 });
    } else if (this.driver === 'player') this.nitro = Math.min(1, this.nitro + dt * 0.1 * nl);
    this.boosting = boosting;
    let offF = 1;
    if (s.offroad !== undefined && this.onGround && this.driver === 'player' && !isRoad(this.pos.x, this.pos.z, 3) && !inTown(this.pos.x, this.pos.z) && this.pos.y - terrainH(this.pos.x, this.pos.z) < 0.4) offF = s.offroad;
    this.offF = offF;
    const max = s.max * (boosting ? (s.boostMul || 1.35) : 1) * (c.maxScale || 1) * offF, acc = s.accel * (boosting ? 1.7 : 1) * (0.5 + 0.5 * offF);
    this.hopCd = Math.max(0, (this.hopCd || 0) - dt);
    if (s.hop && c.handbrake && this.onGround && this.fwdSpeed > 3 && !this.hopCd) { this.vy = 7.5; this.pos.y += 0.1; this.onGround = false; this.airT = 0; this.hopCd = 0.9; this.hopped = true; }
    if (this.onGround) {
      const steerScale = clamp(vf / 6, -1, 1) * (1 - 0.35 * clamp(Math.abs(vf) / s.max, 0, 1)) * (c.handbrake ? 1.5 : 1);
      this.yaw -= c.steer * s.turn * steerScale * dt;
    } else this.yaw -= c.steer * 0.8 * dt;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    vf = this.vel.x * fx + this.vel.z * fz; let vr = this.vel.x * rx + this.vel.z * rz;
    if (this.onGround) {
      if (c.throttle > 0) { if (vf < -0.5) vf += 30 * c.throttle * dt; else if (vf < max) vf += acc * c.throttle * dt * (1 - 0.5 * vf / max); }
      else if (c.throttle < 0) { if (vf > 0.5) vf += c.throttle * 32 * (1 - 0.4 * (G.rain || 0)) * dt; else if (vf > -13) vf += c.throttle * acc * 0.6 * dt; }
      else { vf *= Math.exp(-0.35 * dt); vf -= Math.sign(vf) * Math.min(Math.abs(vf), 1.5 * dt); }
      if (vf > max) vf = lerp(vf, max, 1 - Math.exp(-2 * dt));
      if (c.handbrake) vf *= Math.exp(-1.1 * (1 - 0.4 * (G.rain || 0)) * dt);
      const grip = s.grip * (c.handbrake ? 0.22 : 1) * this.wetGrip; // v7.3: slippery in the rain
      vr *= Math.exp(-grip * dt);
      this.drift = Math.abs(vr) > 4;
    }
    this.vel.x = fx * vf + rx * vr; this.vel.z = fz * vf + rz * vr;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    // collisions with buildings, trees and walls (two circles: front and back)
    const off = this.half.l - this.half.w;
    for (const sgn of [1, -1]) {
      const cx = this.pos.x + fx * off * sgn, cz = this.pos.z + fz * off * sgn;
      const p = { x: cx, z: cz };
      const h = collide(p, this.half.w + 0.15, this.pos.y + 0.4, hit);
      if (h) {
        this.pos.x += p.x - cx; this.pos.z += p.z - cz;
        const vn = this.vel.x * h.nx + this.vel.z * h.nz;
        if (vn < 0) {
          this.vel.x -= h.nx * vn * 1.35; this.vel.z -= h.nz * vn * 1.35;
          this.vel.multiplyScalar(0.85);
          if (-vn > 7 && this.events.crash) this.events.crash(this, -vn);
        }
      }
    }
    // knock over props
    for (const p of nearProps(this.pos.x, this.pos.z)) {
      if (p.state !== 'ok') continue;
      if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < p.r + this.half.w + 0.3 && Math.abs(p.y - this.pos.y) < 2 && this.speed > 2) {
        if (knockProp(p, this.vel.x, this.vel.z, this.speed)) { this.vel.multiplyScalar(0.93); if (this.events.prop) this.events.prop(this, p); }
      }
    }
    // ground following and jumps
    const gy = ground(this.pos.x, this.pos.z, this.pos.y + 0.6);
    if (this.onGround) {
      if (gy > this.pos.y - (0.35 + Math.abs(vf) * dt * 0.9)) {
        this.vy = clamp((gy - this.pos.y) / Math.max(dt, 1e-3), -20, 22);
        this.pos.y = gy;
        const r = onRamp(this.pos.x, this.pos.z); if (r) { this.lastRamp = r; this.rampT = 0.4; }
      } else {
        this.onGround = false; this.airT = 0;
        this.takeoff = { x: this.pos.x, z: this.pos.z, ramp: this.rampT > 0 ? this.lastRamp : null };
      }
    } else {
      this.airT += dt;
      this.vy -= 24 * dt; this.pos.y += this.vy * dt;
      if (this.pos.y <= gy) {
        const impact = -this.vy; this.pos.y = gy; this.onGround = true; this.vy = 0;
        if (this.events.land) this.events.land(this, impact, this.airT, this.takeoff);
        if (impact > 16) this.vel.multiplyScalar(0.8);
      }
    }
    if (this.rampT > 0) this.rampT -= dt;
    // pitch and roll from the ground
    if (this.onGround) {
      const L = this.half.l, W = this.half.w, y = this.pos.y + 1;
      const hF = ground(this.pos.x + fx * L, this.pos.z + fz * L, y), hB = ground(this.pos.x - fx * L, this.pos.z - fz * L, y);
      const hR = ground(this.pos.x + rx * W, this.pos.z + rz * W, y), hL = ground(this.pos.x - rx * W, this.pos.z - rz * W, y);
      const tp = Math.atan2(hF - hB, 2 * L), tr = Math.atan2(hR - hL, 2 * W);
      this.pitch = lerp(this.pitch, clamp(tp, -0.6, 0.6), 1 - Math.exp(-12 * dt));
      this.roll = lerp(this.roll, clamp(tr, -0.5, 0.5), 1 - Math.exp(-12 * dt));
    } else {
      this.pitch = lerp(this.pitch, clamp(Math.atan2(this.vy, Math.max(4, this.speed)) * 0.6, -0.5, 0.5), 1 - Math.exp(-3 * dt));
    }
    if (this.type === 'bike') {
      const lean = -c.steer * clamp(this.speed / 15, 0, 1) * (this.spec.lean || 0.45);
      this.roll = lerp(this.roll, lean, 1 - Math.exp(-6 * dt));
    }
    this.steerVis = lerp(this.steerVis, c.steer, 1 - Math.exp(-10 * dt));
    // fell in the sea
    if (terrainH(this.pos.x, this.pos.z) < -1.1 && this.pos.y < 0.4 && gy < -1.1) {
      this.sunk = 0.01; if (this.events.splash) this.events.splash(this);
    }
  }
  updateBoat(dt, c) {
    const s = this.spec;
    const boosting = c.boost && this.nitro > 0.02 && c.throttle > 0 && this.driver === 'player';
    if (boosting) this.nitro = Math.max(0, this.nitro - dt * 0.3); else if (this.driver === 'player') this.nitro = Math.min(1, this.nitro + dt * 0.07);
    this.boosting = boosting;
    let vf = this.fwdSpeed;
    const max = s.max * (boosting ? 1.35 : 1), acc = s.accel * (boosting ? 1.6 : 1);
    this.yaw -= c.steer * s.turn * (0.35 + 0.65 * clamp(Math.abs(vf) / 10, 0, 1)) * Math.sign(vf + 0.01) * dt;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    vf = this.vel.x * fx + this.vel.z * fz; let vr = this.vel.x * rx + this.vel.z * rz;
    if (c.throttle > 0) vf += acc * c.throttle * dt * (vf < max ? 1 : 0);
    else if (c.throttle < 0) vf = Math.max(-6, vf + c.throttle * 14 * dt);
    vf *= Math.exp(-0.25 * dt); vr *= Math.exp(-s.grip * dt);
    if (vf > max) vf = lerp(vf, max, 1 - Math.exp(-2 * dt));
    this.vel.x = fx * vf + rx * vr; this.vel.z = fz * vf + rz * vr;
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    // shallow water or land stops the boat
    const bow = terrainH(nx + fx * 2.6 * Math.sign(vf + 0.01), nz + fz * 2.6 * Math.sign(vf + 0.01));
    const blocked = bow > -0.7 || collide({ x: nx, z: nz }, 1.4, 0.5, hit);
    if (blocked) {
      const sp = this.speed; this.vel.multiplyScalar(-0.3);
      if (sp > 8 && this.events.crash) this.events.crash(this, sp * 0.8);
    } else { this.pos.x = nx; this.pos.z = nz; }
    const w = waveH(this.pos.x, this.pos.z);
    this.pos.y = lerp(this.pos.y, w + 0.05 + Math.min(0.35, Math.abs(vf) * 0.012), 1 - Math.exp(-8 * dt));
    const wf = waveH(this.pos.x + fx * 2, this.pos.z + fz * 2) - waveH(this.pos.x - fx * 2, this.pos.z - fz * 2);
    this.pitch = lerp(this.pitch, wf * 0.25 + clamp(vf / max, 0, 1) * 0.12, 1 - Math.exp(-4 * dt));
    this.roll = lerp(this.roll, -c.steer * clamp(vf / 20, 0, 1) * 0.25, 1 - Math.exp(-4 * dt));
    this.onGround = true;
  }
  updateHeli(dt, c) {
    const s = this.spec;
    const driven = this.driver === 'player';
    this.spin = clamp(this.spin + (driven ? dt / 1.3 : -dt / 3), 0, 1);
    const boosting = c.boost && driven;
    const gy = ground(this.pos.x, this.pos.z, this.pos.y + 0.5);
    const landed = this.pos.y <= gy + 0.05;
    const lift = this.spin >= 0.95 && driven;
    let targetVy = lift ? ((c.up ? 1 : 0) - (c.down ? 1 : 0)) * 11 : -9;
    if (lift && landed && !c.up) targetVy = 0;
    this.vy = lerp(this.vy, targetVy, 1 - Math.exp(-(lift ? 2.5 : 1) * dt));
    const air = !landed || this.vy > 0.1;
    // tilt and turn
    const tp = air ? c.throttle * 0.32 : 0;
    this.pitch = lerp(this.pitch, tp, 1 - Math.exp(-3 * dt));
    if (air || lift) this.yaw -= c.steer * s.turn * dt;
    this.roll = lerp(this.roll, air ? c.steer * 0.22 : 0, 1 - Math.exp(-3 * dt));
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    if (air) {
      const a = (this.pitch / 0.32) * s.accel * 1.6 * (boosting ? 1.5 : 1);
      this.vel.x += fx * a * dt; this.vel.z += fz * a * dt;
      const drag = Math.exp(-0.7 * dt); this.vel.x *= drag; this.vel.z *= drag;
    } else { this.vel.x *= Math.exp(-5 * dt); this.vel.z *= Math.exp(-5 * dt); }
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.pos.y += this.vy * dt;
    if (this.pos.y > 330) { this.pos.y = 330; this.vy = Math.min(0, this.vy); }
    const g2 = ground(this.pos.x, this.pos.z, this.pos.y + 0.5);
    if (this.pos.y < g2) {
      if (this.vy < -9 && this.events.crash) this.events.crash(this, -this.vy);
      this.pos.y = g2; this.vy = Math.max(0, this.vy);
    }
    // keep out of tall things
    const p = { x: this.pos.x, z: this.pos.z };
    const h = collide(p, 2.4, this.pos.y + 0.5, hit);
    if (h) {
      this.pos.x = p.x; this.pos.z = p.z;
      const vn = this.vel.x * h.nx + this.vel.z * h.nz;
      if (vn < 0) { this.vel.x -= h.nx * vn * 1.5; this.vel.z -= h.nz * vn * 1.5; if (-vn > 8 && this.events.crash) this.events.crash(this, -vn); }
    }
    // landing on water: float
    if (terrainH(this.pos.x, this.pos.z) < 0 && this.pos.y < 0.3) { this.pos.y = Math.max(this.pos.y, waveH(this.pos.x, this.pos.z) * 0.5); this.vy = Math.max(this.vy, 0); }
    this.onGround = !air;
    const ud = this.model.userData;
    ud.rotor.rotation.y += this.spin * dt * 28;
    ud.tail.rotation.x += this.spin * dt * 40;
  }
  sync(dt = 0) {
    const m = this.model;
    m.position.copy(this.pos);
    if (this.type === 'heli') m.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    else m.rotation.set(-this.pitch, this.yaw, -this.roll, 'YXZ');
    if (this.sunk > 0) m.rotation.z += this.sunk * 0.3;
    if (m.userData.lights && dt > 0) {
      const sp = Math.abs(this.fwdSpeed), dec = ((this.lastSp ?? sp) - sp) / dt; this.lastSp = sp;
      if ((dec > 5 && sp > 0.8) || this.braking) this.brakeT = 0.35; else this.brakeT = Math.max(0, (this.brakeT || 0) - dt);
      setBrake(m, this.brakeT > 0);
    }
    const wr = m.userData.wr;
    if (wr) {
      const spinAmt = this.fwdSpeed * dt / wr;
      for (const w of m.userData.wheels) { w.w.rotation.x += spinAmt; if (w.front) w.piv.rotation.y = -this.steerVis * 0.45; }
    }
  }
  flipUpright() {
    this.pitch = 0; this.roll = 0; this.vel.set(0, 0, 0); this.vy = 0; this.sunk = 0;
    this.pos.y = this.type === 'boat' ? waveH(this.pos.x, this.pos.z) : ground(this.pos.x, this.pos.z, this.pos.y + 3) + 0.2;
    this.onGround = this.type !== 'heli' ? false : true;
  }
  dispose() { G.scene.remove(this.model); }
}

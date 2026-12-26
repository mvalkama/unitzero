import * as THREE from 'three';
import { G } from '../core/G';
import { makeBody } from '../core/engine';
import { clamp, damp, wrapPi } from '../core/rng';
import type { LoopHandle, Target } from '../core/types';
import { aimPoint, axes, charred, coneLocal, dialAngle, findExit, hurt, Reticle, toonVC, type P2, type Vehicle } from './common';
import { buildCar, HUB, HUB_TILT, RIM_R, WHEEL_R, WHEELS } from './carModel';

export const CAR = { vmax: 38, vrev: 11, wheelbase: 2.6, steerMax: 0.5, latMax: 11.5, mu: 14, sag: 0.12, g: 12 };
const GEAR_TOP = [0, 9.5, 17, 25, 32, 41];
const LOCK = 1.6; // visual steering wheel angle at full lock; with 1.5x assist: hand angle*1.5/2.4
const EXITS: P2[] = [[-1.75, 0.2], [1.75, 0.2], [0, 3.1], [0, -3.1], [-2.6, 1.8], [2.6, 1.8]];
const CIRC = [-1.3, 0, 1.3], CR = 0.95, STEP = 0.55;
const v = new THREE.Vector3(), w = new THREE.Vector3(), u = new THREE.Vector3(), pt = new THREE.Vector3(), mz = new THREE.Vector3(), dl = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), rq = new THREE.Quaternion(), e0 = new THREE.Euler(), mi = new THREE.Matrix4(), ax = { x: 0, y: 0 };
const Z = new THREE.Vector3(0, 0, 1);

export class Car implements Vehicle {
  root = new THREE.Group(); eye = new THREE.Object3D(); body: Target; chase = { back: 7.5, up: 2.9 };
  occupied = false; destroyed = false; onDestroyed: (() => void) | null = null;
  /** drowned engine: gets no further */ flooded = false; /** things that move and do not give way (giant feet): position + radius */ obstacles: () => { p: THREE.Vector3; r: number }[] = () => [];
  speed = 0; yaw = 0; pos = new THREE.Vector3(); vel = new THREE.Vector3();
  /** telemetry */
  vf = 0; vr = 0; yawRate = 0; pitch = 0; roll = 0; gear = 1; rpm = 0; grounded = true; airTime = 0; steer = 0; skid = 0; impact = 0;
  model: ReturnType<typeof buildCar>;
  private pr = 0; private rr = 0; private wh = [0, 0, 0, 0]; private wRate = [0, 0, 0, 0]; private comp = [0, 0, 0, 0]; private spin = 0; private thr = 0; private brk = 0; private hb = false; private shift = 0;
  private wheelAng = 0; private grab = [false, false]; private grabA = [0, 0]; private fireT = 0; private barrel = 1; private recoil = 0; private gunDir = new THREE.Vector3(0, 0, -1);
  private eng: LoopHandle | null = null; private tire: LoopHandle | null = null; private lp = { volume: 0, rate: 1, pos: this.pos }; private ltp = { volume: 0, rate: 1, pos: this.pos };
  private dustT = 0; private crashT = 0; private idleT = 0; private asleep = false; private wreckT = 0; private hitAt = new WeakMap<Target, number>(); private clock = 0;
  private home = new THREE.Vector3(); private homeYaw = 0; private ret = new Reticle('gun', 0xffc060); private aLong = 0; private aLat = 0;

  constructor() {
    this.root.name = 'car'; this.root.rotation.order = 'YXZ'; this.model = buildCar(this.root);
    this.eye.position.set(-0.4, 1.53, 0.4); this.root.add(this.eye);
    this.body = makeBody('vehicle', 1.55, 1.7, 160); this.body.takeDamage = n => this.damage(n); this.pose(0);
  }
  damage(n: number) {
    if (this.destroyed) return; this.body.hp -= n; if (this.occupied && n > 3) { G.input.haptic(2, Math.min(1, n / 25), 60); G.audio.play('metal_hit', { pos: this.pos, size: 6, volume: 0.7 }); }
    if (this.body.hp > 0) return;
    this.body.hp = 0; this.body.alive = false; this.destroyed = true; this.asleep = false; this.wreckT = 0;
    v.copy(this.pos); v.y += 1; const at = v.clone(); G.fx.explosion(at, 6); G.fx.debris(at, 1, 16, 0xe9e6dc); G.fx.smokeColumn(at, 3, 25); G.audio.play('explosion_big', { pos: at, size: 40 }); G.shake(0.5, at);
    this.vel.y += 5; this.rr += 1.6; for (const m of this.model.skin.meshes) if (m.material === toonVC()) m.material = charred(); this.model.skin.meshes[1].visible = this.model.skin.meshes[2].visible = this.model.screen.mesh.visible = false;
    this.stopLoops(); this.onDestroyed?.();
  }
  enter() {
    if (this.occupied || this.destroyed) return; this.occupied = true; this.asleep = false; this.syncBody(); G.combat.add(this.body);
    G.audio.play('car_door', { pos: this.pos, size: 4 }); G.audio.play('car_start', { pos: this.pos, size: 5, delay: 0.35 });
    this.eng = G.audio.loop('car_engine', { pos: this.pos, volume: 0, size: 8 }); this.tire = G.audio.loop('tire_skid', { pos: this.pos, volume: 0, size: 8 }); this.idleT = 0; this.ret.attach(true);
  }
  exit() { if (!this.occupied) return; this.occupied = false; this.grab[0] = this.grab[1] = false; G.combat.remove(this.body); this.stopLoops(); this.ret.attach(false); this.thr = this.brk = 0; G.audio.play('car_door', { pos: this.pos, size: 4 }); this.model.screen.clear(); }
  private stopLoops() { this.eng?.stop(0.4); this.tire?.stop(0.1); this.eng = this.tire = null; }
  canExit() { return this.flooded || this.speed < 4 && this.grounded; }
  exitPoint(out: THREE.Vector3) { return findExit(this.pos, this.yaw, EXITS, out); }
  place(p: THREE.Vector3, yaw: number) {
    this.home.copy(p); this.homeYaw = yaw; this.pos.copy(p); this.yaw = yaw; this.vel.set(0, 0, 0); this.yawRate = this.pitch = this.roll = this.pr = this.rr = this.wheelAng = this.steer = this.airTime = 0; this.asleep = false;
    const f = G.world.floorHeight(p.x, p.z, p.y + 1); this.pos.y = f; for (let i = 0; i < 4; i++) { this.wh[i] = this.sample(i, f + STEP); this.wRate[i] = 0; } this.pose(0); this.syncBody();
  }
  reset() {
    if (this.destroyed) { for (const m of this.model.skin.meshes) { m.visible = true; if (m.material === charred()) m.material = toonVC(); } this.model.screen.mesh.visible = true; }
    this.destroyed = this.flooded = false; this.body.alive = true; this.body.hp = this.body.maxHp; this.vf = this.vr = this.speed = 0; this.place(this.home, this.homeYaw);
  }
  private sample(i: number, maxY: number) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), [x, z] = WHEELS[i]; return G.world.floorHeight(this.pos.x + x * c + z * s, this.pos.z - x * s + z * c, maxY); }

  update(dt: number) {
    dt = Math.min(dt, 0.05); if (dt <= 0) return; this.clock += dt; this.crashT -= dt;
    const wet = G.world.wet(this.pos); if (wet > 0.35) { if (!this.flooded) { this.flooded = true; G.audio.play('splash', { pos: this.pos, size: 20 }); G.audio.play('steam', { pos: this.pos, size: 10 }); G.fx.dust(v.copy(this.pos).setY(this.pos.y + wet), 4, 18); G.input.haptic(2, 1, 250); this.eng?.stop(0.7); this.eng = null; } const k = 1 - damp(5, dt); this.vel.x *= k; this.vel.z *= k; if (this.vel.y > 0) this.vel.y *= k; }
    if (this.occupied && !this.destroyed) this.controls(dt); else { this.thr = 0; this.brk = 0; this.hb = true; this.wheelAng *= 1 - damp(2, dt); this.steer *= 1 - damp(2, dt); }
    if (this.destroyed && (this.wreckT += dt) < 12 && Math.random() < dt * 12) { v.copy(this.pos); v.y += 0.9; G.fx.trail(v, 0.9, 0xff7030, 0.8); }
    if (this.asleep) { this.idleT -= dt; if (this.idleT > 0) return; this.idleT = 0.4; let moved = false; for (let i = 0; i < 4; i++) if (Math.abs(this.sample(i, this.wh[i] + STEP) - this.wh[i]) > 0.03) moved = true; if (!moved) return; this.asleep = false; }
    this.drive(dt); this.suspension(dt); this.pose(dt); this.syncBody();
    if (!this.occupied && this.speed < 0.05 && this.grounded && Math.abs(this.pr) + Math.abs(this.rr) + Math.abs(this.vel.y) < 0.01) { this.asleep = true; this.idleT = 0.4; this.vel.set(0, 0, 0); this.speed = 0; }
    if (this.occupied) { this.effects(dt); this.gun(dt); this.ram(); this.panel(dt); }
  }

  private controls(dt: number) {
    const I = G.input; axes(ax);
    const kT = I.vr ? 0 : Math.max(0, ax.y), kB = I.vr ? 0 : Math.max(0, -ax.y);
    const tT = Math.max(I.value('triggerR'), kT), tB = Math.max(I.value('triggerL'), kB); this.thr += clamp(tT - this.thr, -8 * dt, 5 * dt); this.brk += clamp(tB - this.brk, -10 * dt, 8 * dt); this.hb = I.held('x') || I.key('Space');
    if (I.pressed('stickL')) { G.audio.play('car_horn', { pos: this.pos, size: 25 }); G.input.haptic(0, 0.3, 80); }
    // physical steering wheel. hands and root.matrixWorld are both from the end of last frame => consistent
    let delta = 0, n = 0;
    mi.compose(HUB, q0.setFromAxisAngle(v.set(1, 0, 0), HUB_TILT), w.set(1, 1, 1)).premultiply(this.root.matrixWorld).invert();
    for (let i = 0; i < 2; i++) {
      const b = i ? 'gripR' : 'gripL'; if (!I.vr && !(I as any).simGrab) { this.grab[i] = false; continue; }
      v.copy(I.hands[i].pos).applyMatrix4(mi); const rad = Math.hypot(v.x, v.y), a = Math.atan2(v.y, v.x);
      if (!this.grab[i] && I.pressed(b) && Math.hypot(rad - RIM_R, v.z) < 0.2) { this.grab[i] = true; this.grabA[i] = a; I.haptic(i as 0 | 1, 0.5, 30); }
      else if (this.grab[i] && !I.held(b)) this.grab[i] = false;
      if (this.grab[i]) { if (rad > 0.05) { delta += wrapPi(a - this.grabA[i]); this.grabA[i] = a; } n++; }
    }
    if (n) this.wheelAng = clamp(this.wheelAng + delta / n, -LOCK, LOCK);
    else { const tgt = -ax.x * LOCK, fast = Math.abs(tgt) < Math.abs(this.wheelAng) ? 7 : 4.6; this.wheelAng += clamp((tgt - this.wheelAng) * damp(11, dt), -fast * dt, fast * dt); }
    this.steer = clamp(-this.wheelAng * 1.5 / 2.4, -1, 1); if (this.flooded) this.thr = 0;
  }

  private drive(dt: number) {
    const s0 = Math.sin(this.yaw), c0 = Math.cos(this.yaw); let vf = -this.vel.x * s0 - this.vel.z * c0, vr = this.vel.x * c0 - this.vel.z * s0; const vf0 = vf;
    const V = CAR; this.shift -= dt;
    if (this.grounded) {
      let a = 0; const av = Math.abs(vf);
      if (this.thr > 0.02) a += vf < -0.4 ? 15 * this.thr : this.shift > 0 ? 0.6 : (8.6 - this.gear * 0.25) * this.thr * (1 - Math.pow(Math.max(0, vf) / V.vmax, 2.2));
      if (this.brk > 0.02) a += vf > 0.6 ? -15 * this.brk : -6.5 * this.brk * (1 - Math.pow(Math.min(1, Math.max(0, -vf) / V.vrev), 2));
      if (this.thr < 0.05 && this.brk < 0.05) a -= Math.sign(vf) * Math.min(av / dt, 1.1 + av * 0.05);
      if (this.hb) a -= Math.sign(vf) * Math.min(av / dt, this.occupied ? 5.5 : 7);
      a -= 9 * Math.sin(this.pitch) * (av > 0.3 || this.thr > 0.1 ? 0.7 : 0); vf += a * dt;
      // steering limited by available lateral grip
      const dMax = Math.min(V.steerMax, Math.atan(V.wheelbase * V.latMax * (this.hb ? 1.7 : 1) / Math.max(1, vf * vf)));
      const yt = -vf * Math.tan(this.steer * dMax) / V.wheelbase; this.yawRate += (yt - this.yawRate) * damp(this.hb ? 5 : 8, dt);
      const slide = Math.abs(vr) > 3.5 ? 0.65 : 1, mu = (this.hb ? 5 : V.mu * slide); const dv = clamp(-vr * damp(10, dt), -mu * dt, mu * dt); vr += dv;
      this.aLong += ((vf - vf0) / dt - this.aLong) * damp(9, dt); this.aLat += (-vf * this.yawRate - this.aLat) * damp(9, dt);
      this.skid = clamp((Math.abs(vr) - 1.3) / 5, 0, 1) + (this.hb && av > 3 ? 0.5 : 0) + (this.brk > 0.8 && vf > 8 ? 0.35 : 0);
    } else { this.yawRate *= 1 - damp(0.3, dt); this.skid = 0; this.aLong *= 1 - damp(6, dt); this.aLat *= 1 - damp(6, dt); }
    this.vel.x = -vf * s0 + vr * c0; this.vel.z = -vf * c0 - vr * s0; this.yaw = wrapPi(this.yaw + this.yawRate * dt);
    // move in sub steps, never more than 0.4 m => no tunnelling
    const sp = Math.hypot(this.vel.x, this.vel.z), n = Math.max(1, Math.ceil(sp * dt / 0.4)), h = dt / n, obs = this.occupied ? this.obstacles() : []; this.impact = 0;
    for (let k = 0; k < n; k++) {
      this.pos.x += this.vel.x * h; this.pos.z += this.vel.z * h; const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      for (let j = 0; j < 3; j++) {
        const lz = CIRC[j], ox = lz * s, oz = lz * c; const yb = this.pos.y - lz * Math.sin(this.pitch), yw = j === 1 ? yb : j === 0 ? Math.max(this.wh[0], this.wh[1]) : Math.max(this.wh[2], this.wh[3]);
        v.set(this.pos.x + ox, Math.max(yb, Math.min(yw, yb + 0.4)), this.pos.z + oz); const bx = v.x, bz = v.z; let hit = G.world.resolve(v, CR, 1.4, STEP); for (const o of obs) { if (o.p.y > this.pos.y + 1.9 || o.p.y < this.pos.y - 3) continue; const ex = v.x - o.p.x, ez = v.z - o.p.z, l = Math.hypot(ex, ez), R = o.r + CR; if (l < R) { v.x = o.p.x + ex / (l || 1) * R; v.z = o.p.z + ez / (l || 1) * R; hit = true; } } if (!hit) continue;
        const dx = v.x - bx, dz = v.z - bz, d = Math.hypot(dx, dz); if (d < 1e-5) continue; this.pos.x += dx; this.pos.z += dz; const nx = dx / d, nz = dz / d, vn = this.vel.x * nx + this.vel.z * nz;
        if (vn < 0) {
          const im = -vn; this.vel.x -= nx * vn * 1.28; this.vel.z -= nz * vn * 1.28; const tx = -nz, tz = nx, vt = this.vel.x * tx + this.vel.z * tz, fr = clamp(-vt * 0.12, -im * 0.3, im * 0.3); this.vel.x += tx * fr; this.vel.z += tz * fr;
          this.yawRate += clamp((oz * nx - ox * nz) * im * 0.09, -2.2, 2.2); this.pr += (nx * s + nz * c) * -im * 0.05; // nose dives on frontal hits
          if (im > this.impact) { this.impact = im; w.set(nx, 0.2, nz); pt.set(v.x - nx * CR, this.pos.y + 0.7, v.z - nz * CR); }
        }
      }
    }
    if (this.impact > 2.5 && this.crashT <= 0) {
      this.crashT = 0.25; const im = this.impact; G.fx.sparks(pt, w, Math.min(24, 4 + im), 0.4, 0xffc070); G.fx.dust(pt, 1 + im * 0.06, 3); G.audio.play('crash', { pos: pt, volume: clamp(im / 14, 0.25, 1), size: 12 });
      if (this.occupied) { G.shake(Math.min(0.3, im * 0.012), this.pos); G.input.haptic(2, clamp(im / 15, 0.2, 1), 120); if (im > 8) this.damage((im - 8) * 1.4); }
    }
    this.vf = -this.vel.x * Math.sin(this.yaw) - this.vel.z * Math.cos(this.yaw); this.vr = this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw); this.speed = Math.hypot(this.vel.x, this.vel.z);
    // automatic gearbox
    const g = this.gear, t = Math.abs(this.vf); if (this.vf < -0.5) this.gear = 1; else if (g < 5 && t > GEAR_TOP[g] * 0.94) { this.gear++; this.shift = 0.13; } else if (g > 1 && t < GEAR_TOP[g - 1] * 0.72) this.gear--;
    const free = this.grounded ? 0 : 0.35 * this.thr; this.rpm += (clamp(t / GEAR_TOP[this.gear] + free + (t < 2 ? this.thr * 0.35 : 0), 0.12, 1.08) - this.rpm) * damp(this.shift > 0 ? 14 : 9, dt);
    this.spin -= (this.hb && this.occupied && this.grounded ? this.vf * 0.15 : this.vf) / WHEEL_R * dt; if (this.thr > 0.5 && t < 4) this.spin -= 6 * dt; this.spin %= Math.PI * 2;
  }

  /** 4 spring/damper struts on filtered ground samples; gives pitch, roll, airtime */
  private suspension(dt: number) {
    const sp = Math.sin(this.pitch), sr = Math.sin(this.roll);
    for (let i = 0; i < 4; i++) {
      const [x, z] = WHEELS[i], yb = this.pos.y - z * sp + x * sr, h = this.sample(i, Math.max(this.wh[i], yb) + STEP), old = this.wh[i];
      if (h > old && yb < h + 0.6) this.wh[i] = Math.min(h, Math.max(old, yb - 0.45) + (2 + this.speed) * dt); else this.wh[i] = h; // tyre rolls over edges instead of snapping
      this.wRate[i] = clamp((this.wh[i] - old) / dt, -4, 3 + this.speed * 0.9);
    }
    const n = 2, h = dt / n, k = CAR.g / (4 * CAR.sag), cd = 2 * 0.62 * Math.sqrt(CAR.g / CAR.sag) / 4, Ip = 1.7, Ir = 0.62; let vyIn = this.vel.y, contact = 0;
    for (let q = 0; q < n; q++) {
      let ay = -CAR.g, ap = 0, ar = 0, ex = 0, exR = 0; contact = 0; const p = Math.sin(this.pitch), r = Math.sin(this.roll);
      for (let i = 0; i < 4; i++) {
        const [x, z] = WHEELS[i], yb = this.pos.y - z * p + x * r, c = this.wh[i] + CAR.sag - yb; this.comp[i] = c; if (c <= 0) continue; contact++;
        const vy = this.vel.y - z * this.pr + x * this.rr, f = Math.max(0, k * Math.min(c, 0.4) + cd * (this.wRate[i] - vy)); ay += f; ap += -z * f / Ip; ar += x * f / Ir; if (c - 0.34 > ex) { ex = c - 0.34; exR = this.wRate[i]; }
      }
      if (contact) { ap += this.aLong * 0.42 / Ip; ar += this.aLat * 0.36 / Ir; } else { ap += (Math.atan2(this.vel.y, Math.max(6, this.speed)) * 0.6 - this.pitch) * 5 - this.pr * 2.2; ar += -this.roll * 6 - this.rr * 2.5; }
      this.vel.y += ay * h; this.pr += ap * h; this.rr += ar * h; this.pr = clamp(this.pr, -4, 4); this.rr = clamp(this.rr, -4, 4);
      this.pos.y += this.vel.y * h; this.pitch = clamp(this.pitch + this.pr * h, -0.75, 0.75); this.roll = clamp(this.roll + this.rr * h, -0.6, 0.6);
      if (ex > 0) { this.pos.y += ex; if (this.vel.y < exR * 0.5) this.vel.y = Math.max(this.vel.y, exR * 0.5); } // bump stop
    }
    if (contact) { if (this.airTime > 0.25 && vyIn < -2.5) { G.audio.play('land', { pos: this.pos, size: 8, volume: clamp(-vyIn / 9, 0.3, 1), rate: 0.6 }); G.fx.dust(this.pos, 2.2, 6); if (this.occupied) { G.input.haptic(2, clamp(-vyIn / 9, 0.2, 1), 90); G.shake(clamp(-vyIn * 0.012, 0, 0.15), this.pos); if (vyIn < -14) this.damage((-vyIn - 14) * 5); } } this.airTime = 0; } else this.airTime += dt;
    this.grounded = contact >= 2; if (this.pos.y < -60) this.reset();
  }

  private pose(dt: number) {
    const m = this.model; this.root.position.copy(this.pos); this.root.rotation.set(this.pitch, this.yaw, this.roll); const p = Math.sin(this.pitch), r = Math.sin(this.roll), st = -this.steer * 0.5;
    for (let i = 0; i < 4; i++) { const [x, z] = WHEELS[i], b = m.wheels[i], yb = this.pos.y - z * p + x * r, off = clamp(this.wh[i] - yb, -0.2, 0.22); b.position.y += (WHEEL_R + off - b.position.y) * (dt ? damp(28, dt) : 1); q0.setFromAxisAngle(UP, i < 2 ? st : 0); q1.setFromAxisAngle(v.set(1, 0, 0), this.spin); b.quaternion.multiplyQuaternions(q0, q1); }
    q0.setFromAxisAngle(v.set(1, 0, 0), HUB_TILT); q1.setFromAxisAngle(Z, this.wheelAng); m.steer.quaternion.multiplyQuaternions(q0, q1);
    const lx = this.gear % 2 ? -0.22 : 0.22, ly = this.vf < -0.5 ? 0.22 : this.shift > 0 ? 0 : (this.gear - 3) * 0.05, k = dt ? damp(14, dt) : 1; m.lever.rotation.x += (lx - m.lever.rotation.x) * k; m.lever.rotation.z += (ly - m.lever.rotation.z) * k; m.brake.rotation.x += ((this.hb ? 0.55 : 0) - m.brake.rotation.x) * k;
    needle(m.nSpd, dialAngle(this.speed * 3.6 / 160), m.gaugeTilt); needle(m.nRpm, dialAngle(this.occupied ? this.rpm * 0.82 + Math.sin(this.clock * 31) * 0.004 : 0), m.gaugeTilt);
    this.recoil *= 1 - damp(18, dt); m.gun.position.set(0, 1.2, -1.2 + this.recoil * 0.05); q0.setFromUnitVectors(v.set(0, 0, -1), this.gunDir); m.gun.quaternion.copy(q0);
    this.root.updateWorldMatrix(true, true);
  }
  private syncBody() { this.body.pos.copy(this.pos); this.body.vel.copy(this.vel); }

  private effects(dt: number) {
    const sp = this.speed; this.lp.volume = 0.45 + this.thr * 0.35 + this.rpm * 0.15; this.lp.rate = 0.62 + this.rpm * 1.05; this.eng?.set(this.lp);
    this.ltp.volume = this.grounded ? clamp(this.skid, 0, 1) * clamp(sp / 8, 0, 1) * 0.8 : 0; this.ltp.rate = 0.85 + clamp(sp / 60, 0, 0.4); this.tire?.set(this.ltp);
    this.dustT -= dt; if (this.grounded && this.dustT <= 0 && (sp > 9 || this.skid > 0.3)) { this.dustT = this.skid > 0.3 ? 0.045 : 0.11; const i = Math.random() < 0.5 ? 2 : 3, s = Math.sin(this.yaw), c = Math.cos(this.yaw), [x, z] = WHEELS[i]; v.set(this.pos.x + x * c + (z + 0.3) * s, this.wh[i] + 0.15, this.pos.z - x * s + (z + 0.3) * c); G.fx.dust(v, 0.5 + sp * 0.02 + this.skid * 0.7, 1); if (this.skid > 0.5) G.input.haptic(2, 0.12, 25); }
    if (sp > 2) { // street furniture gives way, but not for free
      const cost = G.world.knock(this.pos, this.vel, 2.1); if (cost > 0) { this.vel.multiplyScalar(1 - cost); this.pr -= cost * sp * 0.05; this.yawRate += (Math.random() - 0.5) * cost * 2.4; G.shake(Math.min(0.25, cost * sp * 0.03), this.pos); G.input.haptic(2, clamp(cost * sp * 0.12, 0.25, 1), 110); v.set(0, 0.7, -2.1).applyMatrix4(this.root.matrixWorld); w.copy(this.vel).negate().setY(2).normalize(); G.fx.sparks(v, w, 8, 0.3, 0xffc070); if (cost > 0.12) G.audio.play('crash', { pos: v, volume: clamp(cost * sp * 0.08, 0.25, 0.9), size: 12, rate: 1.15 }); if (cost > 0.2 && sp > 10) this.damage(cost * sp * 0.6); }
    }
    if (this.body.hp < 60 && Math.random() < dt * 9) { v.set(0, 1.15, -1.4).applyMatrix4(this.root.matrixWorld); G.fx.trail(v, 0.5, this.body.hp < 30 ? 0xff7030 : 0x555555, 0.8); }
  }
  /** run over soft targets */
  private ram() {
    if (this.speed < 3.5) return; const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    for (let i = G.combat.targets.length - 1; i >= 0; i--) {
      const t = G.combat.targets[i]; if (!t || !t.alive || t.team === 'ally' || (t.kind !== 'infantry' && t.kind !== 'drone')) continue; const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z; if (dx * dx + dz * dz > 16 || t.pos.y > this.pos.y + 1.7 || t.pos.y + t.height < this.pos.y + 0.2) continue;
      const lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) > 1.0 + t.radius || Math.abs(lz) > 2.25 + t.radius) continue;
      if (this.clock - (this.hitAt.get(t) ?? -9) < 0.5) continue; this.hitAt.set(t, this.clock); v.copy(t.pos); v.y += t.height * 0.5; w.copy(this.vel).setY(this.speed * 0.4).normalize();
      hurt(t, this.speed * 8, v, w, this.body); G.fx.sparks(v, w, 6, 0.25); G.audio.play('crash', { pos: v, volume: 0.6, rate: 1.4, size: 8 }); G.input.haptic(2, 0.7, 60); this.vel.multiplyScalar(0.96);
    }
  }
  private gun(dt: number) {
    const I = G.input, hand = I.vr && !this.grab[1]; aimPoint(hand, 220, u); mz.set(0, 1.3, -1.2).applyMatrix4(this.root.matrixWorld); this.root.getWorldQuaternion(rq); coneLocal(mz, u, rq, 0.7, dl); if (dl.y < -0.2) { dl.y = -0.2; dl.normalize(); }
    this.gunDir.lerp(dl, damp(16, dt)).normalize(); this.fireT -= dt;
    v.copy(this.gunDir).applyQuaternion(rq); const dist = clamp(u.distanceTo(mz), 6, 220); w.copy(mz).addScaledVector(v, dist); this.ret.show(w, 0.016);
    if (I.held('gripR') && !this.grab[1] && this.fireT <= 0) {
      this.fireT = 0.085; this.barrel = -this.barrel; this.recoil = 1; mz.set(this.barrel * 0.075, 0.095, -0.9).applyMatrix4(this.model.gun.matrixWorld); u.copy(v); v.x += (Math.random() - 0.5) * 0.012; v.y += (Math.random() - 0.5) * 0.012; v.z += (Math.random() - 0.5) * 0.012; v.normalize();
      G.combat.fire({ origin: mz, dir: v, speed: 240, damage: 12, team: 'ally', kind: 'bullet', size: 0.06, source: this.body, life: 2 }); G.fx.muzzle(mz, v, 0.45); G.audio.play('rifle', { pos: mz, size: 8, volume: 0.8, rate: 0.82 }); I.haptic(1, 0.35, 25);
    }
  }
  private panel(dt: number) {
    this.model.screen.tick(dt, c => {
      const hp = this.body.hp / this.body.maxHp; c.textAlign = 'right'; c.fillStyle = '#ffd9a0'; c.font = 'bold 76px monospace'; c.fillText(String(Math.round(this.speed * 3.6)), 158, 70); c.font = '16px monospace'; c.textAlign = 'left'; c.fillStyle = '#8fb4c8'; c.fillText('km/h', 166, 70); c.fillText('GEAR', 206, 24);
      c.font = 'bold 40px monospace'; c.fillStyle = '#6fe6ff'; c.fillText(this.vf < -0.5 ? 'R' : this.speed < 0.3 && this.thr < 0.1 ? 'N' : String(this.gear), 212, 60);
      c.fillStyle = '#16303c'; c.fillRect(12, 92, 232, 20); c.fillStyle = hp > 0.5 ? '#59f0a8' : hp > 0.25 ? '#ffb648' : '#ff4a3a'; c.fillRect(12, 92, 232 * hp, 20); c.fillStyle = '#071018'; c.font = 'bold 15px monospace'; c.fillText('HULL', 18, 107); if (this.hb) { c.fillStyle = '#ff4a3a'; c.fillText('BRAKE', 14, 24); }
    });
  }
}
export const needle = (b: THREE.Object3D, a: number, tilt: number) => { e0.set(tilt, 0, 0); q0.setFromEuler(e0); q1.setFromAxisAngle(Z, a); b.quaternion.multiplyQuaternions(q0, q1); };

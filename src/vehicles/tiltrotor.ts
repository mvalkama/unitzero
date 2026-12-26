import * as THREE from 'three';
import { G } from '../core/G';
import { makeBody } from '../core/engine';
import { clamp, damp, lerp, wrapPi } from '../core/rng';
import type { LoopHandle, Target } from '../core/types';
import { aimPoint, axes, charred, coneLocal, dialAngle, findExit, ray, Reticle, step01, toonVC, type P2, type Vehicle } from './common';
import { needle } from './car';
import { buildTiltrotor, GRIP_Y, GUN, NAC, PODS, STICK } from './tiltModel';

export const TILT = { hoverF: 28, hoverS: 18, hoverB: 15, climb: 11, sink: 9, planeMin: 45, planeCruise: 70, planeMax: 95, ceiling: 260, bank: 1.12, gamma: 0.62, radius: 760 };
const EXITS: P2[] = [[-2.1, -2.6], [2.1, -2.6], [-2.2, 2.6], [2.2, 2.6], [0, -7]];
/** collision circles: local x, z, radius */
const CIRC: [number, number, number][] = [[0, -4.2, 1.1], [0, -1, 1.5], [0, 2.5, 1.4], [0, 5, 1.6], [-5, 0.35, 1.65], [5, 0.35, 1.65]];
const FOOT: P2[] = [[0, 0], [0, -2], [-1.2, 1.4], [1.2, 1.4]];
const v = new THREE.Vector3(), w = new THREE.Vector3(), u = new THREE.Vector3(), mz = new THREE.Vector3(), pt = new THREE.Vector3(), dl = new THREE.Vector3();
const vH = new THREE.Vector3(), vP = new THREE.Vector3(), q0 = new THREE.Quaternion(), rq = new THREE.Quaternion(), ax = { x: 0, y: 0 }, X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), F = new THREE.Vector3(0, 0, -1);

export class Tiltrotor implements Vehicle {
  root = new THREE.Group(); eye = new THREE.Object3D(); body: Target; chase = { back: 17, up: 5.5 };
  occupied = false; destroyed = false; onDestroyed: (() => void) | null = null; speed = 0; yaw = 0; pos = new THREE.Vector3(); vel = new THREE.Vector3();
  /** wanted regime; `tilt` 0 = hover .. 1 = plane is the actual blend */
  plane = false; tilt = 0; rotorRpm = 0; pitch = 0; roll = 0; yawRate = 0; agl = 0; onGround = true; lock: Target | null = null; impact = 0;
  model: ReturnType<typeof buildTiltrotor>;
  private pr = 0; private rr = 0; private grab = false; private gq = new THREE.Quaternion(); private cyc = { x: 0, y: 0 }; private clmb = 0; private yawIn = 0; private grav = false;
  private lr: LoopHandle | null = null; private lj: LoopHandle | null = null; private lw: LoopHandle | null = null; private lp = { volume: 0, rate: 1, pos: this.pos };
  private fireT = 0; private shot = 0; private salvo = 0; private salvoT = 0; private cool = 0; private lockT = 0; private gunDir = new THREE.Vector3(0, 0, -1); private dustT = 0; private crashT = 0; private clock = 0; private restT = 0; private gearK = 0; private wreckT = 0; private boomed = false; private touching = false;
  private home = new THREE.Vector3(); private homeYaw = 0; private ret = new Reticle('gun', 0xffc060); private mark = new Reticle('lock', 0xff4a3a);

  constructor() {
    this.root.name = 'tiltrotor'; this.root.rotation.order = 'YXZ'; this.model = buildTiltrotor(this.root); this.eye.position.set(0, 2.17, -3.32); this.root.add(this.eye);
    this.body = makeBody('vehicle', 2.6, 3.3, 260); this.body.takeDamage = n => this.damage(n); this.pose(0);
  }
  damage(n: number) {
    if (this.destroyed) return; this.body.hp -= n; if (this.occupied && n > 3) { G.input.haptic(2, Math.min(1, n / 25), 60); G.audio.play('metal_hit', { pos: this.pos, size: 8, volume: 0.8 }); if (this.body.hp < 80 && this.body.hp + n >= 80) G.audio.play('alarm_short'); }
    if (this.body.hp > 0) return; this.body.hp = 0; this.body.alive = false; this.destroyed = true; this.boomed = false; this.wreckT = 0; v.copy(this.pos); v.y += 2; const at = v.clone();
    G.fx.explosion(at, 9); G.fx.debris(at, 1.4, 18, 0xe9e6dc); G.audio.play('explosion_big', { pos: at, size: 60 }); G.shake(0.6, at);
    for (const m of this.model.skin.meshes) if (m.material === toonVC()) m.material = charred(); this.model.skin.meshes[1].visible = this.model.skin.meshes[2].visible = this.model.screen.mesh.visible = false; this.stopLoops(); this.rr = 1.5; this.onDestroyed?.();
  }
  enter() {
    if (this.occupied || this.destroyed) return; this.occupied = true; this.syncBody(); G.combat.add(this.body); G.audio.play('hatch_close', { pos: this.pos, size: 4 }); G.audio.play('switch', { delay: 0.5 });
    this.lr = G.audio.loop('rotor', { pos: this.pos, volume: 0, size: 14 }); this.lj = G.audio.loop('jet', { pos: this.pos, volume: 0, size: 14 }); this.lw = G.audio.loop('wind', { pos: this.pos, volume: 0, size: 14 }); this.ret.attach(true); this.mark.attach(true); this.cool = 0.5; this.salvo = 0;
  }
  exit() { if (!this.occupied) return; this.occupied = false; this.grab = false; this.plane = false; this.lock = null; this.salvo = 0; this.cyc.x = this.cyc.y = this.clmb = this.yawIn = 0; G.combat.remove(this.body); this.stopLoops(); this.ret.attach(false); this.mark.attach(false); G.audio.play('hatch_open', { pos: this.pos, size: 4 }); this.model.screen.clear(); }
  private stopLoops() { this.lr?.stop(1.5); this.lj?.stop(0.5); this.lw?.stop(0.4); this.lr = this.lj = this.lw = null; }
  canExit() { return this.speed < 4 && this.agl < 1.2; }
  exitPoint(out: THREE.Vector3) { return findExit(this.pos, this.yaw, EXITS, out); }
  place(p: THREE.Vector3, yaw: number) {
    this.home.copy(p); this.homeYaw = yaw; this.pos.copy(p); this.yaw = yaw; this.vel.set(0, 0, 0); this.pitch = this.roll = this.pr = this.rr = this.yawRate = this.tilt = this.speed = 0; this.plane = false;
    const f = this.floor(p.y + 1); if (p.y - f < 3) this.pos.y = f; this.agl = this.pos.y - f; this.onGround = this.agl < 0.05; this.gearK = this.agl > 8 ? 1 : 0; this.rotorRpm = this.onGround ? 0 : 1; this.pose(0); this.syncBody();
  }
  reset() {
    if (this.destroyed) { for (const m of this.model.skin.meshes) { m.visible = true; if (m.material === charred()) m.material = toonVC(); } this.model.screen.mesh.visible = true; }
    this.destroyed = false; this.body.alive = true; this.body.hp = this.body.maxHp; this.place(this.home, this.homeYaw);
  }
  private floor(maxY: number) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); let h = -1e9; for (const [x, z] of FOOT) h = Math.max(h, G.world.floorHeight(this.pos.x + x * c + z * s, this.pos.z - x * s + z * c, maxY)); return h; }

  update(dt: number) {
    dt = Math.min(dt, 0.05); if (dt <= 0) return; this.clock += dt; this.crashT -= dt;
    if (this.destroyed) { this.wreck(dt); return; }
    if (this.occupied) this.controls(dt); else { this.cyc.x = this.cyc.y = this.yawIn = 0; this.clmb = this.onGround ? 0 : -0.4; }
    this.rotorRpm = clamp(this.rotorRpm + (this.occupied || !this.onGround ? 0.42 : -0.16) * dt, 0, 1);
    if (!this.occupied && this.onGround && this.rotorRpm === 0) { this.restT -= dt; if (this.restT > 0) return; this.restT = 0.5; if (this.pos.y - this.floor(this.pos.y + 0.8) < 0.05) return; this.onGround = false; }
    this.fly(dt); this.pose(dt); this.syncBody();
    if (this.occupied) { this.effects(dt); this.weapons(dt); this.panel(dt); }
  }

  private controls(dt: number) {
    const I = G.input; axes(ax); let cx = ax.x, cy = ax.y;
    if (I.vr || (I as any).simGrab) {
      const h = I.hands[1]; this.root.getWorldQuaternion(rq).invert();
      if (!this.grab && I.pressed('gripR')) { v.set(STICK[0], STICK[1] + GRIP_Y, STICK[2]); w.copy(h.pos).applyMatrix4(q4.copy(this.root.matrixWorld).invert()); if (w.distanceTo(v) < 0.24) { this.grab = true; this.gq.copy(rq).multiply(h.quat).invert(); I.haptic(1, 0.5, 30); } }
      else if (this.grab && !I.held('gripR')) this.grab = false;
      if (this.grab) { q0.copy(rq).multiply(h.quat).multiply(this.gq); v.set(0, 1, 0).applyQuaternion(q0); const dz = (a: number) => Math.abs(a) < 0.05 ? 0 : clamp((a - Math.sign(a) * 0.05) / 0.4, -1, 1); cx = dz(Math.asin(clamp(v.x, -1, 1))); cy = dz(-Math.asin(clamp(v.z, -1, 1))); }
    }
    const k = damp(9, dt); this.cyc.x += (cx - this.cyc.x) * k; this.cyc.y += (cy - this.cyc.y) * k;
    const up = clamp(I.look.y + (I.key('Space') ? 1 : 0) - (I.key('KeyC') || I.key('ControlLeft') ? 1 : 0), -1, 1); this.clmb += (up - this.clmb) * k; this.yawIn += (I.look.x - this.yawIn) * k;
    if (I.pressed('b')) { if (!this.plane && this.agl < 3) G.audio.play('beep', { rate: 0.6 }); else { this.plane = !this.plane; G.audio.play('servo', { pos: this.pos, size: 8 }); G.audio.play('beep', { rate: this.plane ? 1.3 : 1 }); I.haptic(2, 0.4, 60); } }
  }

  private fly(dt: number) {
    const T = TILT; this.tilt = clamp(this.tilt + (this.plane ? 0.55 : -0.6) * dt, 0, 1); const W = step01(this.tilt), power = step01((this.rotorRpm - 0.55) / 0.4);
    const s0 = Math.sin(this.yaw), c0 = Math.cos(this.yaw), vf = -this.vel.x * s0 - this.vel.z * c0, vr = this.vel.x * c0 - this.vel.z * s0, sp = this.vel.length(); const { x: cx, y: cy } = this.cyc;
    // --- hover law: velocity controller with limited acceleration
    const air = this.onGround && this.clmb < 0.05 ? 0 : 1, tf = this.plane ? T.planeMin + 10 : (cy > 0 ? cy * T.hoverF : cy * T.hoverB) * air, ts = cx * T.hoverS * air, over = this.plane || sp > 34 ? 14 : 10;
    let af = clamp((tf - vf) * 1.5, -over, over), ar = clamp((ts - vr) * 1.5, -over, over); const am = Math.hypot(af, ar); if (am > over) { af *= over / am; ar *= over / am; }
    let vy = this.clmb > 0 ? this.clmb * T.climb : this.clmb * T.sink; vy = Math.max(vy, -(1.3 + this.agl * 0.9)); vy = Math.min(vy, (T.ceiling - this.pos.y) * 0.5); if (!this.occupied) vy = Math.max(vy, -3);
    vH.set(this.vel.x + (-af * s0 + ar * c0) * dt, 0, this.vel.z + (-af * c0 - ar * s0) * dt); vH.y = this.vel.y + clamp((vy - this.vel.y) * 2.6, -13, 13) * dt;
    // --- plane law: velocity follows the nose
    const thr = this.clmb >= 0 ? lerp(T.planeCruise, T.planeMax, this.clmb) : lerp(T.planeCruise, T.planeMin, -this.clmb); let gam = -cy * T.gamma; gam = Math.max(gam, -clamp((this.agl - 7) / 45, 0, 1) * T.gamma); gam = Math.min(gam, clamp((T.ceiling - this.pos.y) / 60, -0.25, 1) * T.gamma);
    const gNow = this.pitch - 0.035, sN = sp + clamp((thr - sp) * 1.2, -13, 15) * dt - 6 * Math.sin(gNow) * dt * W, cg = Math.cos(gNow); u.set(-s0 * cg, Math.sin(gNow), -c0 * cg); vP.copy(this.vel).lerp(v.copy(u).multiplyScalar(sN), damp(3.2, dt)); if (sN > 1) vP.multiplyScalar(sN / Math.max(1, vP.length()));
    this.vel.lerpVectors(vH, vP, W); if (power < 1 && !this.onGround) this.vel.y -= 9 * (1 - power) * dt; if (this.onGround && power < 1) this.vel.y = Math.min(this.vel.y, 0);
    // --- attitude targets, 2nd order critically damped
    const pH = clamp(-(af * 0.016 + vf * 0.0062), -0.4, 0.42), rH = clamp(-(ar * 0.018 + vr * 0.0085), -0.42, 0.42), rP = -cx * T.bank; let pT = lerp(pH, gam + 0.035 + Math.abs(this.roll) * 0.03, W), rT = lerp(rH, rP, W); if (this.onGround) { pT = 0; rT = 0; }
    const om = this.onGround ? 8 : 4.6; this.pr += (om * om * (pT - this.pitch) - 2 * om * this.pr) * dt; this.rr += (om * om * (rT - this.roll) - 2 * om * this.rr) * dt; this.pitch += this.pr * dt; this.roll += this.rr * dt;
    let yH = -this.yawIn * 1.35 * air, yP = 9.81 * 1.85 * Math.tan(clamp(this.roll, -1.15, 1.15)) / Math.max(38, sp) - this.yawIn * 0.35; const rad = Math.hypot(this.pos.x, this.pos.z); if (rad > T.radius) { const e = wrapPi(Math.atan2(this.pos.x, this.pos.z) - this.yaw); yP = clamp(e, -0.6, 0.6); if (rad > T.radius + 110 && this.pos.x * this.vel.x + this.pos.z * this.vel.z > 0) { const k = 1 - damp((rad - T.radius - 110) / 40, dt); this.vel.x *= k; this.vel.z *= k; } }
    this.yawRate += (lerp(yH, yP, W) - this.yawRate) * damp(4.5, dt); this.yaw = wrapPi(this.yaw + this.yawRate * dt);
    if (this.plane && this.agl < 1.5 && this.clmb < 0.1 && sp < 30) this.plane = false;
    // --- integrate with sub steps so nothing can be tunnelled through
    const n = Math.max(1, Math.ceil(this.vel.length() * dt / 0.9)), h = dt / n; this.impact = 0; let fl = 0; this.touching = false;
    for (let i = 0; i < n; i++) {
      const top = this.pos.y + 0.8; this.pos.addScaledVector(this.vel, h); this.collide(); fl = this.floor(Math.max(top, this.pos.y + 0.3));
      if (this.pos.y <= fl + 0.001) { const hit = -this.vel.y; this.pos.y = fl; if (hit > 0) this.vel.y = hit > 5 ? hit * 0.25 : 0; if (hit > 5 || Math.hypot(this.vel.x, this.vel.z) > 16) { if (hit > this.impact) this.impact = hit; pt.copy(this.pos); w.set(0, 1, 0); if (hit > 7) this.damage((hit - 7) * 4); if (W > 0.3) { this.plane = false; this.vel.y = 7; } } this.touching = true; }
    }
    this.agl = this.pos.y - fl; const was = this.onGround; this.onGround = this.agl < 0.04 && this.vel.y < 0.4; if (this.onGround) { const k = 1 - damp(this.clmb > 0.05 ? 0.5 : 3.5, dt); this.vel.x *= k; this.vel.z *= k; if (!was && this.occupied) { G.audio.play('land', { pos: this.pos, size: 8, rate: 0.6 }); G.input.haptic(2, 0.4, 80); } }
    this.speed = this.vel.length();
    if (this.impact > 2 && this.crashT <= 0) { this.crashT = 0.3; const im = this.impact; G.fx.sparks(pt, w, 14, 0.7, 0xffc070); G.fx.dust(pt, 2, 3); G.audio.play('crash', { pos: pt, size: 16, volume: clamp(im / 25, 0.3, 1) }); if (this.occupied) { G.shake(Math.min(0.35, im * 0.01), this.pos); G.input.haptic(2, clamp(im / 20, 0.3, 1), 160); } }
  }
  private bounce(nx: number, nz: number, ox: number, oz: number, rad: number) {
    const vn = this.vel.x * nx + this.vel.z * nz; if (vn >= 0) return; const im = -vn; this.vel.x -= nx * vn * 1.35; this.vel.z -= nz * vn * 1.35; if (im > 14) { this.vel.x *= 0.6; this.vel.z *= 0.6; }
    this.yawRate += clamp((oz * nx - ox * nz) * im * 0.012, -1.4, 1.4); const s = Math.sin(this.yaw), c = Math.cos(this.yaw); this.pr += clamp((nx * s + nz * c) * im * 0.05, -1.2, 1.2); this.rr += clamp(-(nx * c - nz * s) * im * 0.05, -1.2, 1.2);
    if (im > this.impact) { this.impact = im; w.set(nx, 0.2, nz); pt.set(this.pos.x + ox - nx * rad, this.pos.y + 2, this.pos.z + oz - nz * rad); } if (im > 5) this.damage(Math.min(80, (im - 5) * 1.5)); if (im > 9) this.plane = false;
  }
  private collide() {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), cr = Math.max(0.4, Math.cos(this.roll));
    for (const [x, z, r] of CIRC) {
      const ox = x * cr * c + z * s, oz = -x * cr * s + z * c; v.set(this.pos.x + ox, this.pos.y + Math.max(0, x * Math.sin(this.roll)), this.pos.z + oz); const bx = v.x, bz = v.z; if (!G.world.resolve(v, r, 3.3, 0.7)) continue;
      const dx = v.x - bx, dz = v.z - bz, d = Math.hypot(dx, dz); if (d < 1e-5) continue; this.pos.x += dx; this.pos.z += dz; this.bounce(dx / d, dz / d, ox, oz, r);
    }
    for (const t of G.combat.targets) { if (t.kind !== 'mech' || !t.alive) continue; const dx = this.pos.x - t.pos.x, dz = this.pos.z - t.pos.z, d = Math.hypot(dx, dz), R = t.radius + 3; if (d > R || d < 1e-4 || this.pos.y > t.pos.y + t.height || this.pos.y + 3 < t.pos.y) continue; this.pos.x += dx / d * (R - d); this.pos.z += dz / d * (R - d); this.bounce(dx / d, dz / d, -dx / d * 3, -dz / d * 3, 0); }
  }
  private wreck(dt: number) {
    this.wreckT += dt; const f = this.floor(this.pos.y + 0.8); if (this.pos.y > f + 0.05 || this.vel.y > 0) { this.vel.y -= 14 * dt; this.vel.x *= 1 - 0.3 * dt; this.vel.z *= 1 - 0.3 * dt; const n = Math.max(1, Math.ceil(this.vel.length() * dt / 0.9)); for (let i = 0; i < n; i++) { this.pos.addScaledVector(this.vel, dt / n); v.copy(this.pos); if (G.world.resolve(v, 2, 3, 0.7)) { this.pos.x = v.x; this.pos.z = v.z; this.vel.x *= -0.2; this.vel.z *= -0.2; } } const g2 = this.floor(this.pos.y + 1 - Math.min(0, this.vel.y * dt)); if (this.pos.y < g2) this.pos.y = g2; this.yaw = wrapPi(this.yaw + 2.2 * dt); this.roll = clamp(this.roll + this.rr * dt, -0.5, 0.5); this.pitch += (-0.35 - this.pitch) * damp(1, dt); }
    else if (!this.boomed) { this.boomed = true; this.vel.set(0, 0, 0); this.pos.y = f; const at = this.pos.clone(); at.y += 1; G.fx.explosion(at, 8); G.fx.smokeColumn(at, 4, 30); G.audio.play('explosion_big', { pos: at, size: 50 }); this.roll = 0.16; this.pitch = -0.08; }
    if (this.wreckT < 14 && Math.random() < dt * 14) { v.copy(this.pos); v.y += 2; G.fx.trail(v, 1.6, 0xff7030, 1); } this.rotorRpm = 0; this.speed = this.vel.length(); this.pose(dt); this.syncBody();
  }

  private pose(dt: number) {
    const m = this.model, g = this.gearK += (clamp((this.agl - 6) * 9, 0, 1) - this.gearK) * damp(1.6, dt); this.root.position.copy(this.pos); this.root.rotation.set(this.pitch, this.yaw, this.roll);
    const W = step01(this.tilt), lean = (1 - W) * clamp(this.pitch * 0.9, -0.35, 0.35); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; m.nac[i].rotation.x = -W * Math.PI / 2 + lean + s * this.yawIn * 0.14 * (1 - W); m.rotor[i].rotation.y += s * 27 * this.rotorRpm * dt; m.disc[i].rotation.y -= s * 3.1 * dt; m.disc[i].scale.setScalar(this.rotorRpm > 0.5 ? step01((this.rotorRpm - 0.5) * 2.5) || 0.001 : 0.001); }
    m.gear.position.y = g * 0.78; m.stick.rotation.set(-this.cyc.y * 0.28, 0, -this.cyc.x * 0.28); m.coll.rotation.x = 0.28 + this.clmb * 0.26;
    m.ball.quaternion.setFromAxisAngle(X, m.tilt * 0.4).multiply(q0.setFromAxisAngle(Z, -this.roll)).multiply(q0.setFromAxisAngle(X, clamp(this.pitch, -1.2, 1.2)));
    needle(m.nAsi, dialAngle(this.speed / 100), m.tilt); needle(m.nAlt, dialAngle(this.pos.y / 300), m.tilt); m.gun.quaternion.setFromUnitVectors(F, this.gunDir); this.root.updateWorldMatrix(true, true);
  }
  private syncBody() { this.body.pos.copy(this.pos); this.body.vel.copy(this.vel); }

  private effects(dt: number) {
    const W = this.tilt, r = this.rotorRpm; this.lp.volume = r * (0.85 - W * 0.45); this.lp.rate = 0.45 + r * 0.55 + Math.abs(this.clmb) * 0.05 + W * 0.15; this.lr?.set(this.lp); this.lp.volume = r * (0.12 + W * 0.6); this.lp.rate = 0.6 + W * 0.35 + this.speed * 0.003; this.lj?.set(this.lp); this.lp.volume = clamp(this.speed / 90, 0, 1) * 0.6; this.lp.rate = 0.8 + this.speed * 0.005; this.lw?.set(this.lp);
    this.dustT -= dt; if (this.agl < 14 && r > 0.6 && W < 0.6 && this.dustT <= 0) { this.dustT = 0.09; const i = Math.random() < 0.5 ? 0 : 1, a = Math.random() * 6.28, q = 1 + Math.random() * 4; v.set(NAC[i][0], 0, NAC[i][2]).applyMatrix4(this.root.matrixWorld); v.x += Math.cos(a) * q; v.z += Math.sin(a) * q; v.y = this.pos.y - this.agl + 0.3; G.fx.dust(v, 2.2 * (1 - this.agl / 16) + 0.5, 1); }
    if (W > 0.6) for (const n of this.model.nac) { v.set(0, -0.8, 0).applyMatrix4(n.matrixWorld); w.set(0, -1, 0).transformDirection(n.matrixWorld); G.fx.thruster(v, w, 0.35, 0xffa050); }
    if (this.body.hp < 100 && Math.random() < dt * 12) { v.set(0.6, 3.2, 2.2).applyMatrix4(this.root.matrixWorld); G.fx.trail(v, 0.8, this.body.hp < 50 ? 0xff7030 : 0x555555, 1); }
    if (this.speed > 60 && Math.random() < dt * 6) G.input.haptic(2, 0.06, 20);
  }
  private weapons(dt: number) {
    const I = G.input; aimPoint(I.vr && !this.grab, 450, u); this.root.getWorldQuaternion(rq); mz.set(GUN[0], GUN[1], GUN[2]).applyMatrix4(this.root.matrixWorld); coneLocal(mz, u, rq, 0.95, dl); this.gunDir.lerp(dl, damp(18, dt)).normalize();
    const dist = clamp(u.distanceTo(mz), 10, 450); v.copy(this.gunDir).applyQuaternion(rq); w.copy(mz).addScaledVector(v, dist); this.ret.show(w, 0.017); u.copy(v); // u = fire direction
    // lock: smallest angle to the aim ray, mechs preferred, current lock sticky
    let best: Target | null = null, bs = 0.24; for (const t of G.combat.targets) { if (!t.alive || t.team !== 'enemy') continue; v.copy(t.pos); v.y += t.height * 0.6; v.sub(ray.o); const d = v.length(); if (d > 420 || d < 5) continue; const a = Math.acos(clamp(v.dot(ray.d) / d, -1, 1)) - Math.atan(t.radius / d) * 0.7, sc = a * (t === this.lock ? 0.6 : 1) * (t.kind === 'mech' ? 0.7 : 1); if (sc < bs) { bs = sc; best = t; } }
    if (best !== this.lock) { this.lock = best; this.lockT = 0; if (best) G.audio.play('lock_tick', { volume: 0.5 }); } else if (best) { const o = this.lockT; this.lockT += dt; if (o < 0.6 && this.lockT >= 0.6) G.audio.play('lock_on', { volume: 0.6 }); }
    if (this.lock) { v.copy(this.lock.pos); v.y += this.lock.height * 0.55; const pulse = this.lockT < 0.6 ? 1.6 - this.lockT : 1; this.mark.show(v, 0.03 * pulse, this.lock.height * 0.36 * pulse); } else this.mark.mesh.visible = false;
    this.fireT -= dt; this.cool -= dt;
    if (I.held('triggerR') && this.rotorRpm > 0.3 && this.fireT <= 0) {
      this.fireT = Math.max(-0.02, this.fireT) + 1 / 14; mz.set(0, -0.06, -1.05).applyMatrix4(this.model.gun.matrixWorld); v.copy(u); v.x += (Math.random() - 0.5) * 0.009; v.y += (Math.random() - 0.5) * 0.009; v.z += (Math.random() - 0.5) * 0.009; v.normalize();
      G.combat.fire({ origin: mz, dir: v, speed: 260 + this.speed, damage: 14, team: 'ally', kind: 'bullet', size: 0.12, source: this.body, life: 2.5 }); G.fx.muzzle(mz, v, 0.8); if (this.shot++ % 2 === 0) G.audio.play('vulcan', { pos: mz, size: 14, volume: 0.8 }); I.haptic(1, 0.3, 25);
    }
    if (I.pressed('triggerL') && this.cool <= 0 && this.rotorRpm > 0.3) { this.salvo = 4; this.salvoT = 0; this.cool = 3.2; }
    this.salvoT -= dt; if (this.salvo > 0 && this.salvoT <= 0) {
      this.salvoT = 0.13; const i = this.salvo-- % 2, p = PODS[i]; mz.set(p[0], p[1], p[2] - 0.5).applyMatrix4(this.root.matrixWorld); v.copy(u); v.x += (Math.random() - 0.5) * 0.05; v.y += 0.02 + Math.random() * 0.03; v.z += (Math.random() - 0.5) * 0.05; v.normalize();
      G.combat.fire({ origin: mz, dir: v, speed: 110 + this.speed * 0.8, damage: 90, team: 'ally', kind: 'missile', size: 0.2, splash: 5, homing: this.lock, turnRate: 2.5, source: this.body, life: 5 }); G.fx.muzzle(mz, v, 1.4); G.audio.play('missile_launch', { pos: mz, size: 20 }); I.haptic(0, 0.6, 60);
    }
  }
  private panel(dt: number) {
    this.model.screen.tick(dt, c => {
      const hp = this.body.hp / this.body.maxHp, hot = this.cool > 0; c.textAlign = 'left'; c.font = 'bold 22px monospace'; c.fillStyle = this.plane ? '#ffb648' : '#59f0a8'; c.fillText(this.rotorRpm < 0.95 && !this.plane ? 'SPOOL ' + Math.round(this.rotorRpm * 100) : this.plane ? 'PLANE' : 'HOVER', 10, 26); c.fillStyle = '#8fb4c8'; c.font = '14px monospace'; c.fillText('KM/H', 10, 74); c.fillText('ALT M', 140, 74);
      c.fillStyle = '#e8f6ff'; c.font = 'bold 32px monospace'; c.fillText(String(Math.round(this.speed * 3.6)), 10, 58); c.fillText(String(Math.round(this.agl)), 140, 58); c.font = 'bold 16px monospace'; c.fillStyle = this.lock ? '#ff6a5a' : '#35596a'; c.fillText(this.lock ? (this.lockT > 0.6 ? 'LOCK ' : 'TRK ') + this.lock.kind.toUpperCase() : 'NO TARGET', 120, 25);
      c.fillStyle = '#16303c'; c.fillRect(10, 84, 236, 14); c.fillRect(10, 104, 236, 14); c.fillStyle = hp > 0.5 ? '#59f0a8' : hp > 0.25 ? '#ffb648' : '#ff4a3a'; c.fillRect(10, 84, 236 * hp, 14); c.fillStyle = hot ? '#7a5a30' : '#ffb648'; c.fillRect(10, 104, 236 * (hot ? 1 - this.cool / 3.2 : 1), 14); c.fillStyle = '#071018'; c.font = 'bold 12px monospace'; c.fillText('HULL', 14, 95); c.fillText('MSL', 14, 115);
    });
  }
}
const q4 = new THREE.Matrix4();

import * as THREE from 'three';
import { G } from '../core/G';
import { makeBody } from '../core/engine';
import { clamp, damp } from '../core/rng';
import type { Ladder, Mode } from '../core/types';
import { settings } from './settings';
import { yawOf } from './Seat';

const v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
/** Human locomotion: smooth stick movement, room-scale, jumping, hand-over-hand ladder climbing. */
export class FootMode implements Mode {
  name = 'foot' as const; pos = new THREE.Vector3(); vel = new THREE.Vector3(); yaw = 0; grounded = true; climbing: Ladder | null = null;
  /** climbing without gripping rungs: by stick, or fully automatic after pressing A at the ladder */
  private easy = false; private auto = false;
  body = makeBody('player', 0.35, 1.8, 100, (n) => this.hit(n)); sinceHit = 9; onDeath = () => {}; onHurt = (_n: number) => {};
  /** scripted carriage (winch line): moves `pos` itself, return false to let go. Head motion still works */
  ride: ((dt: number) => boolean) | null = null;
  private last = new THREE.Vector3(); private grab: 0 | 1 | -1 = -1; private grabPos = new THREE.Vector3(); private stepAcc = 0; private snapped = false; private mantle = 0; private from = new THREE.Vector3();
  /** set by the game: rifle up or firing / walking inside a building */ aiming = false; indoors = false; /** 0..1 how much of a run the pilot has built up */ run = 0; private calm = 0; private wet = 0;
  private seatLift = 0; private sprint = false; private wasV = 0;
  private hit(n: number) { if (settings.god || !this.body.alive || G.mode !== 'foot') return; this.body.hp -= Math.min(n, 45); this.sinceHit = 0; this.onHurt(n); G.audio.play('hurt'); G.input.haptic(2, 0.7, 90); if (this.body.hp <= 0) { this.body.alive = false; this.onDeath(); } }
  teleport(p: THREE.Vector3, yaw: number) { this.ride = null; this.pos.copy(p); this.vel.set(0, 0, 0); this.climbing = null; this.mantle = 0; const vr = G.input.vr; this.yaw = vr ? yaw - yawOf(G.camera.quaternion) : 0; if (!vr) { G.rig.deskYaw = yaw; G.rig.deskPitch = 0; } this.last.copy(G.camera.position); this.sync(); }
  enter() { this.body.hp = 100; this.body.alive = true; G.combat.player = this.body; G.combat.add(this.body); G.rig.scale = 1; G.rig.root.scale.setScalar(1); this.seatLift = G.input.vr && G.camera.position.y < 1.3 ? 1.62 - G.camera.position.y : 0; }
  exit() { G.combat.remove(this.body); this.climbing = null; }
  private sync() {
    const r = G.rig.root, c = G.camera; G.rig.scale = 1; r.scale.setScalar(1); r.quaternion.setFromAxisAngle(Y, this.yaw);
    if (!G.input.vr) { c.position.set(0, 1.65, 0); c.quaternion.setFromEuler(new THREE.Euler(G.rig.deskPitch, G.rig.deskYaw, 0, 'YXZ')); }
    v.set(c.position.x, 0, c.position.z).applyQuaternion(r.quaternion); r.position.set(this.pos.x - v.x, this.pos.y + this.seatLift, this.pos.z - v.z); r.updateMatrixWorld();
    this.body.pos.copy(this.pos); this.body.vel.copy(this.vel);
  }
  update(dt: number) {
    const I = G.input, c = G.camera, W = G.world, p = this.pos, b = this.body;
    this.sinceHit += dt; if (b.alive && this.sinceHit > 4) b.hp = Math.min(100, b.hp + 14 * dt);
    if (!I.vr) { G.rig.deskYaw -= I.mouse.x + I.look.x * 2 * dt; G.rig.deskPitch = clamp(G.rig.deskPitch - I.mouse.y + I.look.y * 1.5 * dt, -1.52, 1.52); }
    else if (settings.smoothTurn) this.yaw -= I.look.x * 2.3 * dt; else if (Math.abs(I.look.x) > 0.6) { if (!this.snapped) { this.yaw -= Math.sign(I.look.x) * Math.PI / 6; this.snapped = true; } } else this.snapped = false;
    q.setFromAxisAngle(Y, this.yaw);
    // physical head motion moves the body
    if (I.vr) { v.copy(c.position).sub(this.last); v.y = 0; if (v.length() < 0.5) p.add(v.applyQuaternion(q)); } this.last.copy(c.position);
    if (this.ride) { if (!this.ride(dt)) this.ride = null; this.vel.set(0, 0, 0); this.sync(); return; }
    if (this.mantle > 0 && this.climbing) { this.mantle = Math.max(0, this.mantle - dt / 0.7); const t = 1 - this.mantle, l = this.climbing; p.lerpVectors(this.from, l.topExit, t * t * (3 - 2 * t)); p.y += Math.sin(t * Math.PI) * 0.35; if (!this.mantle) { p.copy(l.topExit); this.climbing = null; this.vel.set(0, 0, 0); } this.sync(); return; }
    if (b.alive) this.climb(dt);
    if (!this.climbing) {
      if (I.vr) { if (I.pressed('stickL')) this.sprint = !this.sprint; if (I.move.lengthSq() < 0.1) this.sprint = false; } else this.sprint = I.held('stickL');
      // weapon down for a moment and heading forwards: break into a run
      this.calm = this.aiming ? 0 : this.calm + dt; const go = this.calm > 0.35 && !this.indoors && I.move.y > 0.45; this.run += ((go ? 1 : 0) - this.run) * damp(go ? 2.6 : 9, dt); this.wet = W.wet(p);
      const sp = b.alive ? (this.aiming ? 3 : this.sprint ? (this.indoors ? 6 : 8.2) : 3.8 + 2.7 * this.run) * (this.wet > 0.2 ? 0.55 : 1) : 0, yaw = yawOf(c.quaternion) + this.yaw; v.set(I.move.x, 0, -I.move.y).applyAxisAngle(Y, yaw).multiplyScalar(sp);
      const k = damp(this.grounded ? 12 : 2, dt); this.vel.x += (v.x - this.vel.x) * k; this.vel.z += (v.z - this.vel.z) * k;
      if (this.grounded && b.alive && (I.vr ? I.pressed('a') && !this.blockJump : I.keyPressed('Space'))) { this.vel.y = 4.6; this.grounded = false; G.audio.play('jump', { volume: 0.5 }); }
      this.vel.y -= 11 * dt; const steps = Math.ceil(Math.hypot(this.vel.x, this.vel.z) * dt / 0.25) || 1; for (let i = 0; i < steps; i++) { p.x += this.vel.x * dt / steps; p.z += this.vel.z * dt / steps; W.resolve(p, 0.35, 1.75, 0.45); }
      this.wasV = this.vel.y; p.y += this.vel.y * dt; const f = W.floorHeight(p.x, p.z, p.y + 0.55);
      if (p.y <= f || (this.grounded && p.y - f < 0.45 && this.vel.y <= 0)) { if (!this.grounded) { G.audio.play('land', { volume: clamp(-this.wasV * 0.1, 0.2, 1) }); I.haptic(2, 0.3, 40); } p.y = p.y < f ? Math.min(f, p.y + Math.max(dt * 6, f - p.y > 0.3 ? 0 : 1)) : f; this.vel.y = 0; this.grounded = true; } else if (p.y - f > 0.1) this.grounded = false;
      const h = Math.hypot(this.vel.x, this.vel.z); if (this.grounded && h > 0.8) { this.stepAcc += h * dt; if (this.stepAcc > (this.sprint ? 2.5 : 1.5 + this.run * 0.65)) { this.stepAcc = 0; if (this.wet > 0.05) { G.audio.play('wade'); G.fx.dust(v.copy(p).setY(p.y + this.wet), 0.5, 3); } else G.audio.play('footstep', { volume: this.sprint ? 0.6 : 0.35 + this.run * 0.2 }); } }
    }
    this.sync();
  }
  blockJump = false;
  /** 'CLIMB' prompt */
  startClimb(l: Ladder) { this.climbing = l; this.easy = this.auto = true; this.grab = -1; G.audio.play('metal_hit', { volume: 0.35, rate: 1.6 }); }
  private climb(dt: number) {
    const I = G.input, p = this.pos, W = G.world;
    // 1. physical: grab a rung with either grip and pull yourself up
    if (I.vr) for (const h of [0, 1] as const) if (I.pressed(h ? 'gripR' : 'gripL')) for (const l of W.ladders) { const H = I.hands[h].pos; if (l.enabled && Math.hypot(H.x - l.x, H.z - l.z) < 0.5 && H.y > l.yBottom - 0.2 && H.y < l.yTop + 0.6) { this.climbing = l; this.easy = this.auto = false; this.grab = h; this.grabPos.copy(H); G.audio.play('metal_hit', { volume: 0.35, rate: 1.6 }); I.haptic(h, 0.6, 40); } }
    // 2. easy: walk into the ladder with the stick / WASD
    if (!this.climbing && I.move.lengthSq() > 0.2) { v.set(I.move.x, 0, -I.move.y).applyAxisAngle(Y, yawOf(G.camera.quaternion) + this.yaw).normalize(); for (const l of W.ladders) if (l.enabled && v.dot(l.normal) < -0.35 && Math.hypot(p.x - l.x, p.z - l.z) < 1.5 && p.y > l.yBottom - 0.5 && p.y < l.yTop - 0.3) { this.climbing = l; this.easy = true; this.auto = false; } }
    const l = this.climbing; if (!l) return;
    if (this.easy) {
      const f = W.floorHeight(p.x, p.z, p.y + 0.6), m = (this.auto ? 1.7 : Math.abs(I.move.y) > 0.2 ? I.move.y * 1.7 : 0) * dt; if (I.move.y < -0.5) this.auto = false;
      p.x += (l.x + l.normal.x * 0.5 - p.x) * damp(8, dt); p.z += (l.z + l.normal.z * 0.5 - p.z) * damp(8, dt); p.y += m; this.stepAcc += Math.abs(m); if (this.stepAcc > 0.4) { this.stepAcc = 0; G.audio.play('metal_hit', { volume: 0.25, rate: 1.7 }); I.haptic(2, 0.3, 30); }
      if (I.keyPressed('Space') || (p.y <= f && m < 0)) { p.y = Math.max(p.y, f); this.climbing = null; return; }
    } else {
      if (!I.held(this.grab === 1 ? 'gripR' : 'gripL')) { const o = (this.grab === 1 ? 0 : 1) as 0 | 1; if (I.held(o ? 'gripR' : 'gripL') && I.hands[o].pos.distanceTo(v.set(l.x, I.hands[o].pos.y, l.z)) < 0.5) { this.grab = o; this.grabPos.copy(I.hands[o].pos); } else { this.climbing = null; this.vel.set(0, 0, 0); this.grounded = false; return; } }
      const H = I.hands[this.grab as 0 | 1].pos; p.add(v.copy(this.grabPos).sub(H)); p.y = Math.max(p.y, W.floorHeight(p.x, p.z, p.y + 0.6)); // hand stays glued to the rung
      this.sync(); this.grabPos.copy(H.copy(I.hands[this.grab as 0 | 1].localPos).applyMatrix4(G.rig.root.matrixWorld));
    }
    if (p.y > l.yTop - 1.0) { this.mantle = 1; this.from.copy(p); I.haptic(2, 0.4, 60); }
  }
}

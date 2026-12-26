import * as THREE from 'three';
import { G } from '../core/G';
import { makeBody } from '../core/engine';
import { clamp, damp, lerp } from '../core/rng';
import type { Mode, Target } from '../core/types';
import { MechModel } from '../mech/MechModel';
import { Cockpit } from '../cockpit/Cockpit';
import { HERO_MECH } from '../core/layout';
import { Seat, yawOf } from './Seat';
import { settings } from './settings';
import type { UI } from './UI';

export type View = 'cockpit' | 'titan' | 'chase';
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), S = 10;
const sT = new THREE.Vector3(), sU = new THREE.Vector3(), mA = new THREE.Matrix4(), ZERO = new THREE.Vector3(), q3 = new THREE.Quaternion(), qa = new THREE.Quaternion();
const v = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), sc = new THREE.Vector3(), e = new THREE.Euler(), m = new THREE.Matrix4();
/** the mech's own "eye", in mech-local metres. Player hand offsets are multiplied by S around it. */
const HEAD = new THREE.Vector3(0, 16.1, -0.5);
/** in the cockpit the arms hang from lower down so they frame the view instead of blocking it */
const ARMS = new THREE.Vector3(0, 16.1, -0.5);
interface Lock { target: Target; progress: number; locked: boolean; salvo: number }

/** You are the mech: its arms chase your real hands with inertia. */
export class MechMode implements Mode {
  /** zero-g flight: `pos` becomes the body CENTRE and `q` the full orientation (carried by `pivot`) */
  space = false; pivot = new THREE.Group(); q = new THREE.Quaternion(); private ang = new THREE.Vector3(); private flashCd = 0; /** shown on the altimeter in space, km */ altKm = 408; overdrive = false;
  /** scripted motion (launch, docking). Return false to give control back. Must write pos / q (or yaw) / vel. */
  script: ((dt: number) => boolean) | null = null;
  name = 'mech' as const; model = new MechModel('hero'); cockpit = new Cockpit(); seat = new THREE.Group();
  pos = HERO_MECH.clone(); yaw = Math.PI; vel = new THREE.Vector3(); yawRate = 0; grounded = true;
  view: View = 'cockpit'; control = false; weapon: 'rifle' | 'saber' = 'rifle'; boost = 1; heat = 0; missiles = 24; overheated = false; shieldUp = false; booted = false;
  body = makeBody('mech', 3.2, 18, 2600, (n, p, d) => this.hurt(n, p, d)); onDeath = () => {}; onReady = () => {}; wantExit = false; dead = false;
  aimPoint: THREE.Vector3 | null = null; ui!: UI;
  private hp = [new THREE.Vector3(-4.6, 9, -2), new THREE.Vector3(4.6, 9, -3)]; private hv = [new THREE.Vector3(), new THREE.Vector3()]; private hq = [new THREE.Quaternion(), new THREE.Quaternion()];
  private seatP = new THREE.Vector3(); private seatQ = new THREE.Quaternion(); private cool = 0; private locks: Lock[] = []; private paint = 0; private vulc = 0; private hold = 0; private xHold = 0; private boosting = false; private boostLoop: any; private servo: any; private hum: any;
  private tipPrev = new THREE.Vector3(); private basePrev = new THREE.Vector3(); private tipFrom = new THREE.Vector3(); private baseFrom = new THREE.Vector3(); private hitCd = new Map<Target, number>(); private wallCd = 0; private swing = -1; private swingKind = 0; private swooshCd = 0; private chaseP = new THREE.Vector3(); private queue: { t: number; target: Target; i: number }[] = []; private warn: string | null = null; private warnT = 0; private fallV = 0; private lastHurt = 9; fog = [0, 0]; private crash = 0; private servoV = 0;

  constructor() {
    this.pivot.add(this.model.root); G.scene.add(this.pivot, this.seat); this.seat.add(this.cockpit.group);
    const f = G.scene.fog as THREE.Fog; this.fog = [f.near, f.far]; this.model.onStep = (_s, p) => this.step(p); this.cockpit.onReady = () => { this.booted = true; this.model.power = 1; this.onReady(); };
    this.park(HERO_MECH, Math.PI, true);
  }
  /** cold = needs the boot sequence again */
  park(p: THREE.Vector3, yaw: number, cold: boolean) {
    this.space = false; this.script = null; this.grounded = true; this.overdrive = false; this.body.radius = 3.2; this.fog = [120, 900];
    this.pos.copy(p); this.yaw = yaw; this.vel.set(0, 0, 0); this.yawRate = 0; this.control = false; if (cold) { this.booted = false; this.cockpit.reset(); this.model.power = 0; this.body.hp = this.body.maxHp; this.body.alive = true; this.dead = false; this.missiles = 24; this.heat = 0; this.boost = 1; this.weapon = 'rifle'; }
    this.model.setWeapon('none'); this.model.setHandTarget(0, null); this.model.setHandTarget(1, null); this.model.setFirstPerson(false); this.model.setHatch(cold ? 1 : 0); this.cockpit.setVisible(false); this.pose(0.016);
  }
  private pose(dt: number) { const r = this.model.root;
    if (this.space) { r.position.set(0, -9, 0); r.rotation.set(0, 0, 0); this.pivot.position.copy(this.pos); this.pivot.quaternion.copy(this.q); this.yaw = yawOf(this.q); q2.copy(this.q).invert(); this.model.animate(dt, { vel: v.copy(this.vel).multiplyScalar(0.22).applyQuaternion(q2), yawRate: this.ang.y, grounded: false, boost: this.boosting || this.vel.lengthSq() > 900 }); this.pivot.updateMatrixWorld(true); this.body.pos.copy(this.pos); this.body.pos.y -= 9; this.body.vel.copy(this.vel); return; }
    this.pivot.position.set(0, 0, 0); this.pivot.quaternion.identity(); this.pivot.updateMatrixWorld();
    r.position.copy(this.pos); r.rotation.set(0, this.yaw, 0); this.model.animate(dt, { vel: this.vel, yawRate: this.yawRate, grounded: this.grounded, boost: this.boosting }); r.updateMatrixWorld(true); this.body.pos.copy(this.pos); this.body.vel.copy(this.vel); }
  idle(dt: number) { this.pose(dt); }
  enter() {
    Seat.calibrate(); G.rig.deskYaw = G.rig.deskPitch = 0; this.wantExit = false; this.view = 'cockpit'; this.dead = false; this.body.alive = true; this.model.setFirstPerson(true); this.model.setHatch(0); this.cockpit.setVisible(true); this.seatP.set(0, 0, 0);
    this.queue = []; G.combat.player = this.body; if (this.booted) { G.combat.add(this.body); this.cockpit.forceOn(); this.model.power = 1; }
    this.hum = G.audio.loop('reactor_hum', { volume: 0 }); this.servo = G.audio.loop('servo_loop', { volume: 0 }); this.boostLoop = G.audio.loop('thruster', { volume: 0 });
    this.model.cockpitAnchor.matrixWorld.decompose(this.seatP, q, sc); this.seatQ.setFromAxisAngle(Y, this.yaw); this.place(0);
  }
  /** how the unit looks while the pilot passes through the hatch: from inside (cockpit) or from outside, hatch leaves open by `o` */
  shell(inside: boolean, o = 1) { this.cockpit.setVisible(inside); this.model.setFirstPerson(inside); this.model.setHatch(inside ? 0 : o); }
  arm() { this.control = true; this.model.setWeapon(this.weapon); G.combat.add(this.body); }
  exit() { G.combat.remove(this.body); this.locks = []; this.ui.reticle = null; for (const l of [this.hum, this.servo, this.boostLoop]) l?.stop(0.4); this.model.setFirstPerson(false); this.cockpit.setVisible(false); this.model.setHandTarget(0, null); this.model.setHandTarget(1, null); this.model.setWeapon('none'); this.control = false; this.vel.set(0, 0, 0); this.setFog(1); }
  /** mech-local direction / point -> world */
  private dirW(o: THREE.Vector3) { return o.applyQuaternion(this.space ? this.q : q3.setFromAxisAngle(Y, this.yaw)); }
  setSpace(on: boolean, p?: THREE.Vector3, o?: THREE.Quaternion) { this.space = on; this.ang.set(0, 0, 0); this.vel.set(0, 0, 0); this.boosting = false; this.grounded = !on; this.body.radius = on ? 5 : 3.2; if (p) this.pos.copy(p); if (o) { this.q.copy(o); this.yaw = yawOf(o); } this.fog = on ? [1e6, 2e6] : [120, 900]; this.pose(0.016); this.place(0); this.chaseP.copy(this.pos); }
  setFog(k: number) { const f = G.scene.fog as THREE.Fog; f.near = this.fog[0] / k; f.far = this.fog[1] / k; }
  private step(p: THREE.Vector3) { if (G.mode === 'mech') { G.audio.play('mech_step', { pos: p, size: 25, volume: 0.9 }); G.input.haptic(2, 0.45, 70); G.shake(0.06); } else G.audio.play('mech_step', { pos: p, size: 40 }); G.fx.dust(p, 3); (G.world as any).mechCrush?.(p, 3); this.stomp(p); }
  private stomp(p: THREE.Vector3) { for (const t of G.combat.targets) if (t.team === 'enemy' && t.kind !== 'mech' && t.alive && Math.hypot(t.pos.x - p.x, t.pos.z - p.z) < 3.4 && Math.abs(t.pos.y - p.y) < 4) (G.combat as any).hurt(t, 500, t.pos.clone(), Y, this.body); }
  private say(s: string, t = 1.5) { this.warn = s; this.warnT = t; }
  private hurt(n: number, p: THREE.Vector3, d: THREE.Vector3) {
    if (this.dead || G.mode !== 'mech') return; let k = 1;
    if (this.shieldUp) { this.dirW(v.set(this.hp[0].x, 0, this.hp[0].z)).normalize(); if (this.space) v2.copy(d).normalize(); else v2.copy(d).setY(0).normalize(); if (v.dot(v2) < -0.35) { k = 0.12; G.audio.play('metal_hit', { volume: 1 }); G.input.haptic(0, 1, 160); G.fx.sparks(p, v, 24, 2, 0x9fd8ff); this.say('BLOCKED', 0.7); } }
    if (settings.god) k = 0; this.body.hp -= n * k; this.lastHurt = 0; if (k > 0.5) { this.ui.hurt = Math.min(0.7, n / 160); G.audio.play('metal_groan', { volume: 0.7 }); G.input.haptic(2, 0.9, 140); G.shake(0.25); if (!this.space || this.flashCd <= 0) { this.model.flash(); this.flashCd = 0.8; } }
    this.vel.addScaledVector(this.space ? v.copy(d) : v.copy(d).setY(0), n * (this.space ? 0.08 : 0.03) * k);
    if (this.body.hp <= 0) { this.dead = true; this.body.alive = false; this.control = false; this.model.power = 0; this.onDeath(); }
  }
  setView(w: View) { this.view = w; G.audio.voice('os_view'); this.cockpit.setVisible(w === 'cockpit'); this.model.setFirstPerson(w !== 'chase'); this.chaseP.copy(this.pos); this.ui.fade = 1; }

  update(dt: number) {
    this.setFog(!G.input.vr ? 1 : this.view === 'titan' ? S : this.view === 'chase' ? 4 : 1); // XR view matrices include rig scale, desktop ones do not
    const I = G.input, on = this.control && !this.dead; Seat.deskLook(2.8);
    if (I.held('stickR')) this.hold += dt; else { if (this.hold > 0 && this.hold < 0.6 && this.booted && this.control) this.setView(this.view === 'cockpit' ? 'titan' : this.view === 'titan' ? 'chase' : 'cockpit'); else if (this.hold >= 0.6) { Seat.calibrate(true); this.aimInit = false; } this.hold = 0; }
    this.xHold = I.held('x') && on && !this.space && !this.script ? this.xHold + dt : 0; if (this.xHold > 0.2) this.say('EJECT ' + '|'.repeat(Math.min(10, this.xHold * 8 | 0)), 0.2); if (this.xHold > 1.3) this.wantExit = true;
    if (this.script) { if (!this.script(dt)) this.script = null; } else if (this.space) this.fly(dt, on); else this.drive(dt, on); if (on) this.arms(dt); this.pose(dt); this.place(dt); if (on) { this.aim(dt); this.fight(dt); } this.hud(dt);
  }
  private drive(dt: number, on: boolean) {
    const I = G.input, W = G.world, p = this.pos; let turn = 0; const mx = on ? I.move.x : 0, my = on ? I.move.y : 0;
    if (on) { if (I.vr) turn = -I.look.x * 0.95 * (this.hot ? 0.6 : 1); else { turn = clamp(G.rig.deskYaw * 2.2, -1, 1) - I.look.x; G.rig.deskYaw -= this.yawRate * dt * (Math.abs(G.rig.deskYaw) > 0.01 ? 1 : 0); } }
    this.yawRate += (turn - this.yawRate) * damp(turn ? 3.2 : 5, dt); this.yaw += this.yawRate * dt;
    const moving = Math.hypot(mx, my) > 0.2, jet = on && (I.vr ? I.held('a') || I.look.y > 0.75 : I.key('Space')); const dash = on && I.held('stickL') && moving; const toggled = on && I.vr ? (this.boosting && moving && !I.pressed('stickL')) || (dash && I.pressed('stickL')) : dash;
    const was = this.boosting; this.boosting = toggled && this.boost > 0.02; if (this.boosting && !was) { if (this.boost > 0.25) { G.audio.play('thruster_burst'); I.haptic(2, 0.7, 160); v.set(mx, 0, -my).normalize().applyAxisAngle(Y, this.yaw); this.vel.addScaledVector(v, 16); } else this.boosting = false; }
    const max = this.boosting ? 40 : this.grounded ? 12.5 : 20; v.set(mx, 0, -my * (my < 0 ? 0.7 : 1)).applyAxisAngle(Y, this.yaw).multiplyScalar(max);
    const k = damp(this.boosting ? 2.2 : this.grounded ? (moving ? 1.4 : 2.4) : 0.7, dt); this.vel.x += (v.x - this.vel.x) * k; this.vel.z += (v.z - this.vel.z) * k;
    const fly = jet && this.boost > 0.02; if (fly && this.grounded) { this.vel.y = 9; this.grounded = false; G.audio.play('thruster_burst'); G.fx.dust(p, 8, 14); I.haptic(2, 0.8, 200); }
    this.vel.y += (fly ? 17 * clamp(1 - this.vel.y / 24, 0, 1) : -19) * dt; if (!fly && this.boosting) this.vel.y = Math.max(this.vel.y, -4);
    this.boost = clamp(this.boost + (fly ? -0.2 : this.boosting ? -0.24 : this.grounded ? 0.3 : 0.08) * dt, 0, 1);
    this.boostLoop?.set({ volume: fly || this.boosting ? 0.8 : 0, rate: fly ? 1 : 1.2 }); if (fly || this.boosting) { for (const t of this.model.thrusters) { t.getWorldPosition(v); v2.set(0, 0, -1).applyQuaternion(t.getWorldQuaternion(q)); G.fx.thruster(v, v2, 1.6, 0x7fd0ff); } I.haptic(2, 0.12, 30); if (this.view !== 'cockpit' ? false : Math.random() < 0.3) G.shake(0.02); }
    // walls: a giant does not politely stop
    this.crash -= dt; const sp = Math.hypot(this.vel.x, this.vel.z), n = Math.ceil(sp * dt / 1.5) || 1; p.y += this.vel.y * dt;
    for (let i = 0; i < n; i++) { p.x += this.vel.x * dt / n; p.z += this.vel.z * dt / n; v3.copy(p); if (W.resolve(p, 3, 17, 4.2)) { v2.copy(v3).sub(p).setY(0).normalize(); const into = v2.dot(v.set(this.vel.x, 0, this.vel.z)); if (into > 5 && this.crash <= 0) { const big = into > 20; this.crash = big ? 0.25 : 0.7; v3.copy(p).addScaledVector(v2, 4); v3.y += 9; W.damageAt(v3, 6, big ? 900 : 260, v2.clone()); G.fx.debris(v3, 1.4, 14); G.fx.dust(v3, 6, 10); G.audio.play('crash', { rate: 0.55 }); I.haptic(2, 1, 180); G.shake(big ? 0.3 : 0.15); this.vel.multiplyScalar(big ? 0.75 : 0.35); } else { this.vel.x -= v2.x * Math.max(0, into); this.vel.z -= v2.z * Math.max(0, into); } } }
    const L = 860, r = Math.hypot(p.x, p.z); if (r > L) { p.x *= L / r; p.z *= L / r; this.say('COMBAT ZONE LIMIT', 1); }
    const f = W.floorHeight(p.x, p.z, p.y + 4.2); if (p.y <= f || (this.grounded && p.y - f < 2 && this.vel.y <= 0)) { if (!this.grounded) { this.grounded = true; const h = clamp(-this.vel.y / 25, 0.2, 1); G.audio.play('mech_land', { volume: h }); I.haptic(2, h, 220); G.shake(0.3 * h); G.fx.dust(p, 10 * h, 16); if (h > 0.5) { G.fx.shockwave(p, 22 * h); G.combat.splash(p, 12 * h, 120 * h, 'ally', this.body); } (W as any).mechCrush?.(p, 6); } p.y += (f - p.y) * (p.y < f ? damp(14, dt) : 1); this.vel.y = 0; } else this.grounded = false;
  }
  /** six degrees of freedom with flight assist: point, push, drift */
  private fly(dt: number, on: boolean) {
    this.flashCd -= dt; if (this.lastHurt > 4 && this.body.alive) this.body.hp = Math.min(this.body.maxHp, this.body.hp + 60 * dt); // no resupply crates out here: armour self-repairs between exchanges
    const I = G.input, A = this.ang; let yaw = 0, pitch = 0, roll = 0, up = 0; const mx = on ? I.move.x : 0, lift = I.vr && I.held('gripL'), mz = on && !lift ? I.move.y : 0; // left side button held: the left stick goes up / down instead of forward / back
    if (on && I.vr) { if (I.held('gripL')) roll = -I.look.x * 1.7; else yaw = -I.look.x * 1.35 * (this.hot ? 0.6 : 1); pitch = I.look.y * 1.15 * (this.hot ? 0.6 : 1); up = clamp((lift ? I.move.y : 0) + (I.held('a') ? 1 : 0) - (I.held('x') ? 1 : 0), -1, 1); }
    else if (on) { const D = G.rig; yaw = clamp(D.deskYaw * 3.2, -1.9, 1.9); pitch = clamp(D.deskPitch * 3.2, -1.6, 1.6); roll = -I.look.x * 1.7; up = (I.key('Space') ? 1 : 0) - (I.key('KeyC') || I.key('ControlLeft') ? 1 : 0); D.deskYaw -= A.y * dt; D.deskPitch -= A.x * dt; }
    const k = damp(5.5, dt); A.x += (pitch - A.x) * k; A.y += (yaw - A.y) * k; A.z += (roll - A.z) * k; this.yawRate = A.y;
    this.q.multiply(qa.setFromEuler(e.set(A.x * dt, A.y * dt, A.z * dt, 'YXZ'))).normalize();
    // slowly roll the pilot back upright when they are not rolling: easier on the stomach and for docking
    v.set(0, 1, 0).applyQuaternion(q3.copy(this.q).invert()); if (Math.abs(roll) < 0.05 && Math.abs(v.z) < 0.85) this.q.multiply(qa.setFromAxisAngle(v2.set(0, 0, 1), Math.atan2(-v.x, v.y) * damp(settings.levelHorizon ? 4 : 0.45, dt)));
    const thrust = Math.hypot(mx, mz, up); const was = this.boosting; if (on && I.vr) { if (I.pressed('stickL')) this.overdrive = !this.overdrive; if (thrust < 0.15) this.overdrive = false; } else this.overdrive = on && I.held('stickL') && thrust > 0.1;
    this.boosting = this.overdrive && this.boost > 0.02; if (this.overdrive && !this.boosting) this.overdrive = false; v.set(mx, up, -mz); if (thrust > 1) v.divideScalar(thrust); v.applyQuaternion(this.q);
    if (this.boosting && !was) { G.audio.play('thruster_burst'); I.haptic(2, 0.8, 200); this.vel.addScaledVector(v, 70); G.shake(0.12); }
    const max = this.boosting ? 190 : 80; this.vel.lerp(v.multiplyScalar(max), damp(thrust > 0.1 ? (this.boosting ? 2.6 : 1.5) : 0.4, dt)); this.boost = clamp(this.boost + (this.boosting ? -0.17 : 0.22) * dt, 0, 1);
    this.boostLoop?.set({ volume: this.boosting ? 0.9 : thrust > 0.1 ? 0.35 : 0, rate: this.boosting ? 1.25 : 0.9 }); if (thrust > 0.1) { for (const t of this.model.thrusters) { t.getWorldPosition(v); v2.set(0, 0, -1).applyQuaternion(t.getWorldQuaternion(q)); G.fx.thruster(v, v2, this.boosting ? 2.6 : 1.4, 0x7fd0ff); } I.haptic(2, this.boosting ? 0.2 : 0.06, 30); }
    // hulls and debris, as a sphere
    const W = G.world, sp = this.vel.length(), n = Math.ceil(sp * dt / 3) || 1; this.crash -= dt; for (let i = 0; i < n; i++) { this.pos.addScaledVector(this.vel, dt / n); v3.copy(this.pos); v3.y -= 9; if (W.resolve(v3, 6, 18, 0)) { v3.y += 9; v2.copy(v3).sub(this.pos); this.pos.copy(v3); if (v2.lengthSq() > 1e-8) { v2.normalize(); const into = -this.vel.dot(v2); if (into > 0) { this.vel.addScaledVector(v2, into * 1.35); if (into > 25 && this.crash <= 0) { this.crash = 0.5; v3.copy(this.pos).addScaledVector(v2, -6); G.fx.sparks(v3, v2, 30, 3, 0xffd080); G.fx.debris(v3, 5, 10); G.audio.play('crash', { rate: 0.6 }); I.haptic(2, 1, 220); G.shake(0.3); if (!settings.god) this.body.hp = Math.max(this.body.maxHp * 0.12, this.body.hp - into * 1.2); } } } } }
    const L = 1500, d = this.pos.length(); if (d > L) { this.vel.addScaledVector(this.pos, -(d - L) * 0.02 * dt); this.say('RETURN TO COMBAT ZONE', 0.5); }
  }
  private arms(dt: number) {
    const I = G.input; let spd = 0; { const c = this.view === 'cockpit', k = damp(6, dt); if (c) this.model.root.worldToLocal(v3.copy(this.seatP)); ARMS.y += ((c ? v3.y + 0.3 : HEAD.y) - ARMS.y) * k; ARMS.z += ((c ? v3.z - 1.6 : HEAD.z) - ARMS.z) * k; } for (let i = 0; i < 2; i++) {
      const h = I.hands[i]; Seat.local(h.localPos, v); Seat.localQ(h.localQuat, q);
      if (!I.vr) { // emulate hands
        const lookQ = Seat.localQ(G.camera.quaternion, q2); if (i === 0) v.set(...(I.held('gripL') ? [-0.12, -0.2, -0.5] : [-0.5, -0.72, -0.12]) as [number, number, number]).applyQuaternion(q2.setFromEuler(e.set(0, G.rig.deskYaw, 0)));
        else { q.copy(lookQ); if (this.weapon === 'saber') this.deskSaber(dt, lookQ); else v.set(this.view === 'cockpit' ? 0.44 : 0.36, -0.3, -0.52).applyQuaternion(lookQ); }
      }
      const gun = i === 1 && this.weapon === 'rifle' && I.vr; // the barrel converges on the point the pilot's own hand points at
      if (i === 1 && this.weapon === 'saber' && I.vr) q.multiply(q2.setFromAxisAngle(X, 0.8));
      v.multiplyScalar(S).add(ARMS); if (this.view === 'cockpit') { v.x += i ? 1.5 : -1.5; if (i ? v.x < 0.6 : v.x > -0.6) v.z -= 1.2; } // keep limbs outside the cockpit shell. desired palm in mech space
      // critically damped spring: tonnes of arm
      const w = this.view === 'titan' ? 13 : 10, V = this.hv[i], P = this.hp[i]; const h2 = Math.min(dt, 0.03); v2.copy(v).sub(P).multiplyScalar(w * w).addScaledVector(V, -2 * w * 0.9); V.addScaledVector(v2, h2); const sp = V.length(); if (sp > 75) V.multiplyScalar(75 / sp); P.addScaledVector(V, h2); if (gun) { v2.copy(this.aimFar); this.model.root.worldToLocal(v2).sub(P); v3.set(0, 1, 0).applyQuaternion(q); if (v2.lengthSq() > 1 && Math.abs(v2.dot(v3)) < v2.length() * 0.97) q.setFromRotationMatrix(mA.lookAt(ZERO, v2, v3)); }
      this.hq[i].slerp(q, damp(gun ? 24 : w * 1.1, dt)); this.model.setHandTarget(i as 0 | 1, P, this.hq[i]); spd = Math.max(spd, Math.min(sp, 75));
      if (I.vr && sp > 14) I.haptic(i as 0 | 1, clamp(sp / 160, 0.05, 0.35), 24);
    }
    this.servoV = lerp(this.servoV, spd, damp(10, dt)); this.servo?.set({ volume: clamp(this.servoV / 45, 0, 0.7), rate: 0.7 + this.servoV / 60 }); this.shieldUp = this.hp[0].z < ARMS.z - 2.4 && this.hp[0].y > ARMS.y - 4.6;
  }
  /** writes swing into v,q */
  private deskSaber(dt: number, look: THREE.Quaternion) {
    if (this.swing < 0 && G.input.pressed('triggerR')) { this.swing = 0; this.swingKind = 1 - this.swingKind; }
    const side = this.swingKind ? 1 : -1;
    if (this.swing >= 0) { this.swing += dt / 0.62; const t = this.swing, k = t < 0.35 ? -t / 0.35 * 0.35 : Math.min(1, (t - 0.35) / 0.3) ** 1.5; v.set(side * lerp(0.42, -0.45, clamp(k + 0.3, 0, 1)), lerp(0.18, -0.3, clamp(k + 0.3, 0, 1)), -0.62).applyQuaternion(look); q.copy(look).multiply(q2.setFromEuler(e.set(lerp(1.5, -0.5, clamp(k, 0, 1)), side * lerp(-0.9, 1.1, clamp(k, 0, 1)), 0, 'YXZ'))); if (t > 1.05) this.swing = -1; }
    else { v.set(0.3, -0.32, -0.45).applyQuaternion(look); q.copy(look).multiply(q2.setFromAxisAngle(X, 0.9)); }
  }
  private place(dt: number) {
    const a = this.model.cockpitAnchor; a.matrixWorld.decompose(v, q, sc); if (this.space) q2.copy(this.q); else q2.setFromAxisAngle(Y, this.yaw); qa.copy(q2);
    // seat isolates high-frequency rattle but keeps the sway
    v3.copy(this.seatP); if (dt === 0 || v3.distanceTo(v) > 12 || this.space || !this.grounded || this.script) this.seatP.copy(v); else { this.seatP.x = v.x; this.seatP.z = v.z; this.seatP.y += (v.y - this.seatP.y) * damp(16, dt); }
    q2.slerp(q, settings.levelHorizon ? 0 : 0.5); if (dt === 0) this.seatQ.copy(q2); else this.seatQ.slerp(q2, damp(this.space ? 40 : 18, dt)); this.seat.position.copy(this.seatP); this.seat.quaternion.copy(this.seatQ); this.seat.updateMatrixWorld(true);
    if (this.view === 'cockpit') Seat.apply(this.seatP, this.seatQ, 1);
    else if (this.view === 'titan') { q.copy(qa); Seat.apply(this.model.root.localToWorld(v.copy(HEAD)), q, S); }
    else { q.copy(qa); this.chaseP.lerp(this.pos, damp(this.space || !this.grounded ? 22 : 8, dt)); v.set(7, this.space ? 12 : 21, 27).applyQuaternion(q).add(this.chaseP); Seat.apply(v, q, 4); }
  }
  private aimQ = new THREE.Quaternion(); private aimInit = false; private aimFar = new THREE.Vector3(0, 0, -1e4); private stick: Target | null = null;
  private aim(dt: number) {
    const mz = this.model.muzzle, I = G.input; mz.getWorldPosition(v); this.aimPoint = null; let from = v, dir = v2;
    if (I.vr) { // straight from the controller: what you point at is what you hit, whatever the big arm is still doing. Tremor is filtered, fast motion is not
      const h = I.hands[1]; if (!this.aimInit) { this.aimQ.copy(h.localQuat); this.aimInit = true; } this.aimQ.slerp(h.localQuat, damp(14 + 420 * this.aimQ.angleTo(h.localQuat), dt));
      G.rig.root.updateMatrixWorld(); from = v3.copy(h.localPos).applyMatrix4(G.rig.root.matrixWorld); dir.set(0, 0, -1).applyQuaternion(q.copy(G.rig.root.quaternion).multiply(this.aimQ)); } else { G.camera.getWorldPosition(v3); dir.set(0, 0, -1).applyQuaternion(G.camera.getWorldQuaternion(q)); from = v3; }
    // gentle magnetism to the closest hostile near the ray
    let best: Target | null = null, ba = (I.vr ? 0.085 : 0.045) * (this.space ? 1.5 : 1), R = this.space ? 950 : 420, ps = this.space ? 700 : 340; const c = new THREE.Vector3(); for (const t of G.combat.targets) if (t.alive && t.team === 'enemy') { c.copy(t.pos); c.y += t.height * 0.6; c.sub(from); const d = c.length(); if (d < R && d > 5) { const x = c.dot(dir) / d, a = Math.acos(clamp(x, -1, 1)) * (t === this.stick ? 0.7 : 1); if (a < ba) { ba = a; best = t; } } }
    this.stick = best; const out = this.aimP; if (best) { out.copy(best.pos).addScaledVector(best.vel, best.pos.distanceTo(v) / ps); out.y += best.height * 0.6; this.hot = true; }
    else { this.hot = false; const h = G.world.raycast(from, dir, R); const t = G.combat.rayTarget(from, dir, h ? h.t : R, 'ally', 0.5); out.copy(from).addScaledVector(dir, t ? t.t : h ? h.t : R); }
    this.aimPoint = out; this.aimFar.copy(out).sub(from); const far = this.aimFar.length(); this.aimFar.multiplyScalar(Math.max(1, 60 / Math.max(far, 1))).add(from);
  }
  private aimP = new THREE.Vector3(); private hot = false;
  private fight(dt: number) {
    const I = G.input, C = G.combat, A = G.audio; this.cool -= dt; this.vulc -= dt; this.heat = Math.max(0, this.heat - dt * 0.24); if (this.overheated && this.heat < 0.35) { this.overheated = false; A.play('steam'); } this.missiles = Math.min(24, this.missiles + dt * 1.1);
    if (I.pressed('b')) { this.weapon = this.weapon === 'rifle' ? 'saber' : 'rifle'; this.model.setWeapon(this.weapon); A.play(this.weapon === 'saber' ? 'saber_on' : 'servo'); I.haptic(1, 0.6, 120); }
    if (this.weapon === 'rifle' && I.held('triggerR') && this.cool <= 0) {
      if (this.overheated) { if (I.pressed('triggerR')) { A.play('rifle_empty'); this.say('OVERHEAT', 1); } }
      else { this.cool = 0.62; this.heat += 0.21; if (this.heat >= 1) { this.overheated = true; A.play('steam'); this.say('OVERHEAT', 1.5); } const mz = this.model.muzzle.getWorldPosition(new THREE.Vector3()), d = this.aimP.clone().sub(mz).normalize(); C.fire({ origin: mz, dir: d, speed: this.space ? 700 : 340, damage: 220, team: 'ally', kind: 'beam', size: 0.9, color: 0x7dffe0, source: this.body, life: 2.2 }); G.fx.muzzle(mz, d, 3.2, 0x7dffe0); A.play('beam_rifle', { volume: 1 }); I.haptic(1, 1, 130); this.hv[1].z += 26; this.hv[1].y += 9; G.shake(0.07); }
    }
    // head vulcans
    if (I.held('gripR') && this.vulc <= 0) { this.vulc = 0.07; const o = this.model.root.localToWorld(v.copy(HEAD)); const d = v2.set(0, 0, -1).applyQuaternion(G.rig.headQuat); { let ba = 0.07, hit: Target | null = null; for (const t of C.targets) if (t.alive && t.team === 'enemy') { v3.copy(t.pos).sub(o); v3.y += t.height * 0.6; const l = v3.length(), a = v3.angleTo(d) * (t === this.stick ? 0.7 : 1); if (l < 600 && a < ba) { ba = a; hit = t; } } if (hit) { const l = hit.pos.distanceTo(o); d.copy(hit.pos).addScaledVector(hit.vel, l / (this.space ? 550 : 300)).sub(o); d.y += hit.height * 0.6; d.normalize(); } }
      o.addScaledVector(d, 2.4); d.x += (Math.random() - 0.5) * 0.02; d.y += (Math.random() - 0.5) * 0.02; C.fire({ origin: o, dir: d, speed: this.space ? 550 : 300, damage: this.space ? 16 : 9, team: 'ally', kind: 'bullet', size: 0.22, source: this.body, life: 1.4 }); G.fx.muzzle(o, d, 0.8); A.play('vulcan', { volume: 0.6 }); }
    this.saber(dt); this.punch(); this.swarm(dt);
  }
  private saber(dt: number) {
    for (const [t, c] of this.hitCd) { if (c - dt <= 0) this.hitCd.delete(t); else this.hitCd.set(t, c - dt); } this.wallCd -= dt; this.swooshCd -= dt; const tip = this.model.saberTip.getWorldPosition(v), base = this.model.saberBase.getWorldPosition(v2); if (this.weapon !== 'saber') { this.tipPrev.copy(tip); this.basePrev.copy(base); return; } this.tipFrom.copy(this.tipPrev); this.baseFrom.copy(this.basePrev); this.basePrev.copy(base); const sub = Math.min(6, 1 + Math.floor(tip.distanceTo(this.tipFrom) / 1.2));
    const sp = v3.copy(tip).sub(this.tipPrev).addScaledVector(this.vel, -dt).length() / Math.max(dt, 1e-3); const mv = tip.clone().sub(this.tipPrev).normalize(); this.tipPrev.copy(tip); if (sp > 55 && this.swooshCd <= 0) { this.swooshCd = 0.4; G.audio.play('saber_swing', { rate: clamp(sp / 110, 0.7, 1.3) }); }
    for (const t of G.combat.targets) { if (!t.alive || t.team !== 'enemy' || this.hitCd.has(t)) continue; hit: for (let n = 1; n <= sub; n++) for (let k = 0.15; k <= 1; k += 0.14) { v3.lerpVectors(sT.lerpVectors(this.baseFrom, base, n / sub), sU.lerpVectors(this.tipFrom, tip, n / sub), k); if (Math.hypot(v3.x - t.pos.x, v3.z - t.pos.z) < t.radius + 0.8 && v3.y > t.pos.y - 1 && v3.y < t.pos.y + t.height + 1) { const dmg = sp > 25 ? clamp(sp * 3.6, 110, 420) : 30; this.hitCd.set(t, sp > 25 ? 0.45 : 0.25); const at = v3.clone(); (G.combat as any).hurt(t, dmg, at, mv, this.body); G.audio.play('saber_hit', { pos: at, size: 40 }); G.fx.sparks(at, mv, 30, 2.4, 0xffc0f0); G.fx.explosion(at, 2.5); G.input.haptic(1, 1, 200); G.shake(0.12); break hit; } } }
    if (sp > 30 && this.wallCd <= 0) { v3.copy(tip).sub(base); const L = v3.length(); const h = G.world.raycast(base, v3.normalize(), L); if (h && h.kind === 'building') { this.wallCd = 0.35; G.world.damageAt(h.point, 5, 420, mv); G.fx.sparks(h.point, h.normal, 24, 2, 0xffc0f0); G.fx.debris(h.point, 1.2, 10); G.audio.play('saber_hit', { volume: 0.8 }); G.input.haptic(1, 0.9, 120); } }
  }
  private punch() { const sp = this.hv[0].length(); if (sp < 22) return; this.model.root.localToWorld(v.copy(this.hp[0])); for (const t of G.combat.targets) if (t.alive && t.team === 'enemy' && !this.hitCd.has(t) && Math.hypot(t.pos.x - v.x, t.pos.z - v.z) < t.radius + 2.2 && v.y > t.pos.y - 1 && v.y < t.pos.y + t.height + 2) { this.hitCd.set(t, 0.7); const d = v2.copy(t.pos).sub(this.pos).setY(0).normalize(); (G.combat as any).hurt(t, sp * 3.5, v.clone(), d.clone(), this.body); G.audio.play('crash', { rate: 0.6 }); G.fx.sparks(v, d, 26, 2.2, 0xffd080); G.fx.shockwave(v, 5); G.input.haptic(0, 1, 220); G.shake(0.2); } }
  private swarm(dt: number) {
    const I = G.input;
    if (I.held('triggerL')) {
      this.paint -= dt; const total = this.locks.reduce((a, l) => a + l.salvo, 0);
      for (const t of G.combat.targets) { if (!t.alive || t.team !== 'enemy') continue; v.copy(t.pos); v.y += t.height * 0.6; v.sub(G.rig.headPos); const d = v.length(); if (d > (this.space ? 900 : 450) || v.dot(G.rig.headFwd) / d < 0.94) continue; let l = this.locks.find(x => x.target === t); if (!l) { if (this.locks.length >= 6) continue; l = { target: t, progress: 0, locked: false, salvo: 0 }; this.locks.push(l); } l.progress = Math.min(1, l.progress + dt * 2.4); if (l.progress >= 1 && this.paint <= 0 && l.salvo < (t.kind === 'mech' ? 6 : 1) && total < Math.floor(this.missiles)) { l.salvo++; this.paint = 0.11; if (!l.locked) { l.locked = true; G.audio.play('lock_on'); I.haptic(0, 0.7, 60); } else { G.audio.play('lock_tick'); I.haptic(0, 0.3, 20); } } }
    } else if (this.locks.length) { let i = 0; for (const l of this.locks) for (let k = 0; k < l.salvo; k++) this.queue.push({ t: i * 0.055, target: l.target, i: i++ }); this.missiles -= i; this.locks = []; if (!i) G.audio.play('beep'); }
    this.locks = this.locks.filter(l => l.target.alive);
    for (let k = this.queue.length - 1; k >= 0; k--) { const o = this.queue[k]; if ((o.t -= dt) > 0) continue; this.queue.splice(k, 1); const pod = this.model.missilePods[o.i % this.model.missilePods.length], p = pod.getWorldPosition(new THREE.Vector3()), s = this.model.root.worldToLocal(p.clone()).x < 0 ? -1 : 1; const d = new THREE.Vector3(s * (0.3 + Math.random() * 0.9), 0.5 + Math.random() * 0.8, -0.6); this.dirW(d).normalize(); G.combat.fire({ origin: p, dir: d, speed: (this.space ? 230 : 95) + Math.random() * 60, damage: 75, splash: 5, team: 'ally', kind: 'missile', size: 0.4, homing: o.target, turnRate: (this.space ? 4.6 : 3.4) + Math.random() * 1.6, life: 7, source: this.body }); G.audio.play('missile_launch', { volume: 0.6 }); I.haptic(0, 0.6, 40); G.fx.muzzle(p, d, 1.6); }
  }
  private hud(dt: number) {
    this.lastHurt += dt; if (this.control && this.lastHurt > 7 && this.body.hp < this.body.maxHp * 0.6) this.body.hp += dt * 25; if ((this.warnT -= dt) < 0) this.warn = null; if (this.control && this.body.hp < this.body.maxHp * 0.3 && !this.warn) this.warn = 'ARMOR CRITICAL';
    this.hum?.set({ volume: this.booted ? 0.22 : 0, rate: 1 + Math.hypot(this.vel.x, this.vel.z) * 0.006 });
    this.cockpit.setHands(G.input.hands[0], G.input.hands[1]);
    this.cockpit.update(dt, { hp: this.body.hp / this.body.maxHp, boost: this.boost, heat: this.heat, km: this.space, speed: this.space || this.script ? this.vel.length() : Math.hypot(this.vel.x, this.vel.z), altitude: this.space ? this.altKm : this.pos.y - G.world.groundHeight(this.pos.x, this.pos.z), heading: this.yaw, pos: this.pos, weapon: this.weapon, missiles: Math.floor(this.missiles), locks: this.locks, targets: G.combat.targets, aimPoint: this.control ? this.aimPoint : null, shield: this.shieldUp, warning: this.warn, eyeWorld: this.seatP });
    const alt = this.view !== 'cockpit' && this.control; this.ui.reticle = alt ? this.aimPoint : null; this.ui.reticleHot = this.hot || this.locks.length > 0; this.ui.showStatus(alt); if (alt) this.ui.status(this.warn ?? `${this.weapon.toUpperCase()}   MSL ${Math.floor(this.missiles)}${this.locks.length ? '  LOCK ' + this.locks.reduce((a, l) => a + l.salvo, 0) : ''}`, [['ARMOR', this.body.hp / this.body.maxHp, '#ff5a48'], ['BOOST', this.boost, '#5ad0ff'], ['HEAT', this.heat, '#ffb03a']]);
    this.ui.vignette = clamp(this.vel.length() / (this.space ? 130 : 40), 0, 1) * 0.9;
  }
  get facing() { return yawOf(this.model.root.quaternion); }
}

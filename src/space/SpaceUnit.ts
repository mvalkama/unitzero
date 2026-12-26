import * as THREE from 'three';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { toonVC } from '../core/materials';
import { clamp, damp } from '../core/rng';
import type { Target, Team } from '../core/types';
import { MechModel, SLASH_HIT } from '../mech/MechModel';
import { trails, type Trail } from './trails';
export type SpaceKind = 'grunt' | 'ace' | 'pod';
type State = 'dash' | 'aim' | 'pass' | 'lunge' | 'salvo';
const V = THREE.Vector3, UP = new V(0, 1, 0), ZERO = new V();
const a = new V(), b = new V(), d = new V(), f = new V(), u = new V(), lv = new V(), q = new THREE.Quaternion(), qi = new THREE.Quaternion(), m = new THREE.Matrix4();
const rnd = (x: number, y: number) => x + Math.random() * (y - x);
const SPEC = { grunt: { hp: 420, r: 6, h: 18, sp: 95, cd: 2.6, dashes: 3 }, ace: { hp: 2200, r: 6, h: 18, sp: 135, cd: 1.5, dashes: 2 }, pod: { hp: 60, r: 2.5, h: 5, sp: 88, cd: 1.6, dashes: 0 } };
/** at most this many enemies line up a beam at the same time */
const MAX_AIM = 2; const aiming = new Set<SpaceUnit>();
let podGeo: THREE.BufferGeometry | null = null;
const pod = () => podGeo ??= new GB().taper(1.7, 5, 1.3, .25, .4, 0x5a6238, [0, .1, -1.2], [-Math.PI / 2, 0, 0]).sphere(1.1, 0x474e30, [0, 0, 1], [1, .8, 1.4], 8).box(.5, .5, .3, 0xffd0a0, [0, .3, -3.4]).cyl(.7, .95, 1, 0x26262e, [0, 0, 2.6], [-Math.PI / 2, 0, 0], 8)
  .taper(3.4, .22, 2.2, .5, .3, 0x9a2230, [2.1, .2, .9], [0, 0, .35], 0, .5).taper(3.4, .22, 2.2, .5, .3, 0x9a2230, [-2.1, .2, .9], [0, 0, -.35], 0, .5).taper(.2, 1.8, 1.6, 1, .4, 0x9a2230, [0, 1.3, 1.6], [0, 0, 0], 0, .4).cyl(.16, .16, 2.6, 0x4a4c56, [.9, -.5, -2], [-Math.PI / 2, 0, 0], 6).cyl(.16, .16, 2.6, 0x4a4c56, [-.9, -.5, -2], [-Math.PI / 2, 0, 0], 6).build();
const shot = { origin: new V(), dir: new V(), speed: 260, damage: 60, team: 'enemy' as Team, kind: 'beam' as 'beam' | 'bullet' | 'missile', size: .7, color: 0xff6ad5 as number | undefined, life: 3, splash: undefined as number | undefined, homing: null as Target | null, turnRate: undefined as number | undefined, source: null as Target | null };

/** Zero-g dogfighter. `pos` is the bottom of the target capsule, `c` the body centre. */
export class SpaceUnit implements Target {
  readonly kind: Target['kind']; team: Team; pos = new V(); vel = new V(); radius: number; height: number; hp: number; maxHp: number; alive = true; gone = false; paused = false;
  /** racing in from far away, before the dogfight */ inbound: boolean; readonly type: SpaceKind; pivot = new THREE.Group(); model: MechModel | null = null; c = new V(); state: State = 'dash';
  private s; private t = 0; private dur = .4; private way = new V(); private spiral = 0; private phase = Math.random() * 6; private left = 2; private cool = rnd(1.2, 3); private meleeCd = rnd(4, 7); private missCd = rnd(3, 6); private shots = 0; private shotT = 0; private salvo = 0; private hitDone = false; private slashT = -1; private foe: Target | null = null; private avoidT = Math.random() * .1; private dodge = new V(); private side = Math.random() < .5 ? -1 : 1; private lock = new V(0, 0, -1); private speed = 60; private dead = 0; private boom = false; private spin = new V(); private smoke = 0;
  private tr: (Trail | null)[] = []; private flash = 0; private glow: number;
  constructor(o: { kind: SpaceKind; pos: THREE.Vector3; team?: Team; inbound?: boolean }) {
    this.inbound = !!o.inbound;
    this.type = o.kind; this.kind = o.kind === 'pod' ? 'drone' : 'mech'; this.team = o.team ?? 'enemy'; const s = this.s = SPEC[o.kind]; this.radius = s.r; this.height = s.h; this.hp = this.maxHp = s.hp; this.c.copy(o.pos); this.c.y += s.h / 2; this.pos.copy(o.pos);
    this.glow = this.team === 'ally' ? 0x5fc8ff : o.kind === 'ace' ? 0xff3a5a : 0xff8a3a; this.pivot.position.copy(this.c); this.pivot.name = 'space-' + o.kind; G.scene.add(this.pivot);
    if (o.kind === 'pod') this.pivot.add(new THREE.Mesh(pod(), toonVC()));
    else { const M = this.model = new MechModel(this.team === 'ally' ? 'ally' : o.kind); M.root.position.set(0, -9, 0); this.pivot.add(M.root); for (let i = 0; i < 12; i++) M.animate(.05, { vel: ZERO, yawRate: 0, grounded: false, boost: true }); }
    const n = o.kind === 'pod' ? 1 : 2; for (let i = 0; i < n; i++) this.tr.push(trails().alloc(this.glow, o.kind === 'pod' ? .55 : o.kind === 'ace' ? 1.5 : 1.1)); G.combat.add(this); this.next();
  }
  dispose() { this.alive = false; this.gone = true; this.end(); G.combat.remove(this); if (this.model) this.model.dispose(); this.pivot.removeFromParent(); }
  private end() { aiming.delete(this); for (const t of this.tr) t?.free(); this.tr.length = 0; }
  takeDamage(n: number, at: THREE.Vector3, dir: THREE.Vector3) {
    if (!this.alive) return; this.hp -= n; this.model?.flash(); this.flash = .1; if (n >= 20) { this.vel.addScaledVector(dir, clamp(n * .12, 0, 26)); this.model?.impulse(dir, clamp(n / 160, .15, 1.2)); G.fx.sparks(at, a.copy(dir).negate(), 10, 1.5, 0xffd080); G.audio.play('metal_hit', { pos: at, size: 50 }); }
    if (this.hp <= 0) return this.die(dir); if (this.state === 'aim' && n > 90) { this.left = 1; this.next(); } // knocked out of its aim
  }
  private die(dir: THREE.Vector3) { this.alive = false; this.hp = 0; this.dead = 0; aiming.delete(this); this.spin.set(rnd(-5, 5), rnd(-4, 4), rnd(-6, 6)); this.vel.multiplyScalar(.6).addScaledVector(dir, 14); if (this.model) { this.model.power = 0; this.model.charge = 0; this.model.aimAt(null); } G.fx.explosion(this.c, this.type === 'pod' ? 2.5 : 5); G.audio.play('explosion', { pos: this.c.clone(), size: 60 }); if (this.type === 'pod') this.dead = .55; }
  private set(s: State) { this.state = s; this.t = 0; if (s !== 'aim') aiming.delete(this); }
  private centre(o: THREE.Vector3, t: Target) { o.copy(t.pos); o.y += t.height * .55; return o; }
  /** choose a new dash vector around the opponent */
  private next() {
    const F = this.foe; this.set('dash'); if (this.model) this.model.charge = 0; this.dur = rnd(.38, .95); this.speed = this.s.sp * rnd(.75, 1.25); this.spiral = Math.random() < .3 ? rnd(.35, .7) * (Math.random() < .5 ? -1 : 1) : 0; if (Math.random() < .35) this.side *= -1;
    if (!F) { this.way.set(rnd(-1, 1), rnd(-.5, .5), rnd(-1, 1)).normalize().multiplyScalar(120); return; }
    this.centre(a, F); d.copy(this.c).sub(a); const dist = d.length() || 1; d.divideScalar(dist); // d = foe -> me
    b.crossVectors(d, UP).normalize().multiplyScalar(this.side); const R = this.type === 'ace' ? rnd(55, 120) : rnd(85, 190); const ang = rnd(.5, 1.25); // jump to another spot on a sphere around the foe, biased to stay in front of it
    this.way.copy(d).multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang)); this.way.y = clamp(this.way.y * .6 + rnd(-.55, .55), -.65, .65); if (G.combat.player === F && Math.random() < .5) { f.set(0, 0, -1).applyQuaternion(G.rig.headQuat); this.way.lerp(f, .55); } this.way.normalize().multiplyScalar(R);
    if (dist > 350) { this.speed = 145; this.dur = 1.3; this.spiral = 0; }
    G.audio.play('thruster_burst', { pos: this.c, size: 50, volume: .7 });
  }
  private acquire() { const P = G.combat.player; if (this.team === 'enemy') { this.foe = P?.alive ? P : G.combat.nearest(this.c, 'ally', 900); if (this.foe && !this.foe.alive) this.foe = null; } else this.foe = G.combat.nearest(this.c, 'enemy', 900, 'mech') ?? G.combat.nearest(this.c, 'enemy', 900); }
  update(dt: number) {
    if (this.gone) return; if (dt <= 0) return; if (!this.alive) return this.dying(dt); this.t += dt; this.phase += dt * 5.5; this.cool -= dt; this.meleeCd -= dt; this.missCd -= dt; this.flash -= dt; this.acquire(); const F = this.foe, S = this.s; let dist = 1e4;
    if (F) { this.centre(a, F); d.copy(a).sub(this.c); dist = d.length() || 1; d.divideScalar(dist); } else d.set(0, 0, -1).applyQuaternion(this.pivot.quaternion);
    if (this.inbound && F) { // a streak of light that grows into an enemy
      const M = this.model, v = clamp((dist - 230) * 1.5, 110, 640); this.vel.copy(d).multiplyScalar(v); this.c.addScaledVector(this.vel, dt); this.pos.copy(this.c); this.pos.y -= this.height / 2; this.pivot.position.copy(this.c); m.lookAt(ZERO, d, UP); this.pivot.quaternion.setFromRotationMatrix(m); this.pivot.updateMatrixWorld();
      if (M) { M.animate(dt, { vel: ZERO, yawRate: 0, grounded: false, boost: true }); this.flames(); } else { b.copy(this.c).addScaledVector(d, -3.2); this.tr[0]?.push(b, 1); } if (dist < 320 || this.t > 6 || dist < 520 && G.world.raycast(this.c, d, 60)) { this.inbound = false; this.vel.multiplyScalar(.6); this.next(); G.audio.play('thruster_burst', { pos: this.c, size: 120 }); } return;
    }
    // d = dir to foe, a = foe centre, f = wanted velocity
    f.set(0, 0, 0); let turn = 7;
    if (this.paused) { /* drift */ } else if (this.type === 'pod') this.podBrain(dt, F, dist); else switch (this.state) {
      case 'dash': {
        if (F) f.copy(a).add(this.way).sub(this.c); else f.copy(this.way); const l = f.length() || 1; f.divideScalar(l); if (this.spiral) { b.crossVectors(f, UP).normalize(); u.crossVectors(b, f); f.addScaledVector(b, Math.cos(this.phase) * this.spiral).addScaledVector(u, Math.sin(this.phase) * this.spiral).normalize(); } f.multiplyScalar(this.speed * clamp(l / 18, .3, 1));
        if (this.t > this.dur || l < 10) this.decide(F, dist); break; }
      case 'aim': {
        f.copy(this.dodge.set(-d.z, .2, d.x)).multiplyScalar(this.side * 9); if (F) { b.copy(a).addScaledVector(F.vel, dist / 260 * .6).sub(this.muz(u)).normalize(); if (this.t < .42) this.lock.copy(b); else this.lock.lerp(b, 1 - Math.exp(-1.5 * dt)).normalize(); }
        const M = this.model!, tel = .5; if (this.shots > 0) { M.charge = clamp(this.t / tel, 0, 1); if (this.t > .1 && F) { u.copy(this.muz(b)).addScaledVector(this.lock, Math.min(dist, 500)); G.fx.beam(b, u, .05, this.glow, .02); } if (this.t >= tel) { this.beam(); this.shots--; this.t = this.shots > 0 ? tel - .28 : 0; if (this.shots <= 0) M.charge = 0; } }
        else if (this.t > .22) { this.cool = S.cd * rnd(.7, 1.4); this.left = S.dashes + (Math.random() * 2 | 0); this.next(); } if (!F) this.next(); break; }
      case 'pass': { // strafing run past the foe, guns blazing
        if (F) f.copy(a).add(this.way).sub(this.c); const l = f.length() || 1; f.multiplyScalar(this.speed / l); if ((this.shotT -= dt) < 0 && dist < 260 && dist > 40) { this.shotT = .11; this.bullet(dist, 6); } if (this.t > 2.6 || l < 25) { this.left = 1; this.next(); } break; }
      case 'lunge': {
        const M = this.model!; turn = 11; if (!F) { this.next(); break; } f.copy(d).multiplyScalar(dist > 9 ? 150 : 20).addScaledVector(F.vel, .6);
        if (this.slashT < 0) { if (dist < 95 || this.t > 2.2) { if (dist > 220) { M.setWeapon('rifle'); this.next(); break; } this.slashT = 0; M.playSlash((Math.random() * 3 | 0) as 0 | 1 | 2); } } else { this.slashT += dt; if (this.slashT < SLASH_HIT - .1) f.multiplyScalar(clamp((dist - 8) / Math.max(.05, SLASH_HIT - this.slashT) / 150, .05, 1.2)); else f.multiplyScalar(.4);
          if (!this.hitDone && this.slashT >= SLASH_HIT) { this.hitDone = true; G.audio.play('saber_swing', { pos: this.c, size: 50 }); if (dist < 19) { b.copy(a).addScaledVector(d, -4); (G.combat as any).hurt?.(F, 90, b.clone(), d.clone(), this); G.fx.sparks(b, f.copy(d).negate(), 26, 3, 0xffa0d0); G.audio.play('saber_hit', { pos: b.clone(), size: 60 }); G.shake(.5, b); } }
          if (this.slashT > 1.25) { M.setWeapon('rifle'); this.meleeCd = rnd(6, 10); this.left = 2; this.next(); this.way.copy(d).multiplyScalar(130).addScaledVector(UP, 50); this.speed = 140; } } break; }
      case 'salvo': {
        f.set(-d.z, .5, d.x).multiplyScalar(this.side * 70); if (F && (this.shotT -= dt) < 0) { this.shotT = .11; const pods = this.model!.missilePods, p = pods[this.salvo % pods.length]; p.getWorldPosition(shot.origin); shot.dir.copy(d).multiplyScalar(.5).add(b.set(rnd(-1, 1), rnd(.1, 1), rnd(-1, 1)).applyQuaternion(this.pivot.quaternion)).normalize(); this.fire('missile', 105, 40, .4, 5, 4, F, 1.6, 0xffa050); G.audio.play('missile_launch', { pos: shot.origin, size: 60 }); if (--this.salvo <= 0) { this.missCd = rnd(8, 12); this.left = 2; this.next(); } } if (!F) this.next(); break; }
    }
    this.move(dt, dist, turn); if (this.type === 'pod') return; this.look(dt, F); const M = this.model!; M.aimAt(F && this.state !== 'lunge' && dist < 420 ? this.centre(a, F) : null);
    lv.copy(this.vel).applyQuaternion(qi.copy(this.pivot.quaternion).invert()).multiplyScalar(.35); M.animate(dt, { vel: lv, yawRate: 0, grounded: false, boost: true }); this.flames();
    if (this.hp < this.maxHp * .35 && (this.smoke -= dt) < 0) { this.smoke = rnd(.15, .5); G.fx.sparks(this.c, UP, 6, 1.4, 0xffc060); }
  }
  private decide(F: Target | null, dist: number) {
    if (!F) { this.next(); return; } const ace = this.type === 'ace';
    if (ace && this.meleeCd < 0 && dist < 260 && Math.random() < .6) { this.set('lunge'); this.slashT = -1; this.hitDone = false; this.model!.setWeapon('saber'); G.audio.play('saber_on', { pos: this.c, size: 60 }); return; }
    if (ace && this.missCd < 0 && dist < 380) { this.set('salvo'); this.salvo = 8; this.shotT = 0; return; }
    if (--this.left > 0 && dist < 400) { this.next(); return; }
    if (this.cool < 0 && dist < 420 && aiming.size < MAX_AIM && !G.world.raycast(this.c, d, Math.max(1, dist - 12))) { this.set('aim'); aiming.add(this); this.shots = ace ? 2 + (Math.random() * 2 | 0) : Math.random() < .4 ? 2 : 1; return; }
    if (dist > 70 && dist < 380 && Math.random() < .35) { this.set('pass'); this.speed = this.s.sp * 1.15; b.crossVectors(d, UP).normalize(); this.way.copy(d).multiplyScalar(110).addScaledVector(b, this.side * rnd(22, 40)).addScaledVector(UP, rnd(-25, 30)); return; }
    this.next();
  }
  private podBrain(dt: number, F: Target | null, dist: number) {
    if (this.state === 'dash' && this.t > this.dur) { this.set('pass'); this.speed = this.s.sp * rnd(.8, 1.25); this.dur = rnd(1.8, 3.2); this.way.set(rnd(-1, 1), rnd(-.8, .8), rnd(-1, 1)).multiplyScalar(26); }
    if (F) { f.copy(a).add(this.way).sub(this.c).normalize(); if (this.state === 'dash') f.negate().addScaledVector(UP, .3 * this.side).addScaledVector(b.crossVectors(f, UP), .8 * this.side).normalize(); if (this.state === 'pass' && (dist < 36 || this.t > this.dur)) { this.set('dash'); this.dur = rnd(.9, 1.8); } if (dist > 330 && this.state === 'dash') { this.t = this.dur + 1; } }
    else f.copy(d); b.crossVectors(f, UP); f.addScaledVector(b, Math.sin(this.phase * .55) * .35).addScaledVector(UP, Math.cos(this.phase * .4) * .25).normalize().multiplyScalar(this.speed); // weave
    if (F && this.state === 'pass' && dist < 190 && this.cool < .55) { b.copy(this.vel).normalize(); if (b.dot(d) > .86 && (this.shotT -= dt) < 0) { this.shotT = .12; this.bullet(dist, 8); } if (this.cool < 0) this.cool = this.s.cd * rnd(.8, 1.5) + .55; }
  }
  private move(dt: number, dist: number, turn: number) {
    // stay in the arena, avoid solids
    const r2 = this.c.length(); if (r2 > 1280) f.addScaledVector(this.c, -160 / r2); if (dist > 700 && this.foe) { f.copy(d).multiplyScalar(200); }
    if ((this.avoidT -= dt) < 0) { this.avoidT = .09; const sp = this.vel.length(); this.dodge.set(0, 0, 0); if (sp > 8) { b.copy(this.vel).divideScalar(sp); const h = G.world.raycast(this.c, b, sp * .75 + 10); if (h) { this.dodge.copy(h.normal).addScaledVector(b, -h.normal.dot(b)).normalize().multiplyScalar(95).addScaledVector(h.normal, 60 * (1 - h.t / (sp * .75 + 10))); if (this.state === 'aim') this.dodge.multiplyScalar(.2); } } }
    if (this.state !== 'aim') f.add(this.dodge); this.vel.lerp(f, damp(this.type === 'pod' ? 2.6 : turn * .75, dt)); this.c.addScaledVector(this.vel, dt);
    this.pos.copy(this.c); this.pos.y -= this.height / 2; if (G.world.resolve(this.pos, this.radius, this.height)) { b.copy(this.pos); b.y += this.height / 2; u.copy(b).sub(this.c); if (u.lengthSq() > 1e-6) { u.normalize(); const k = this.vel.dot(u); if (k < 0) this.vel.addScaledVector(u, -k * 1.4); } this.c.copy(b); if (this.state === 'dash' && this.t > .15) this.t = 9; }
    this.pivot.position.copy(this.c); if (this.type !== 'pod') return;
    const sp = this.vel.length(); if (sp > 1) { b.copy(this.vel).divideScalar(sp); u.copy(f).addScaledVector(b, -f.dot(b)).multiplyScalar(.02).add(UP); m.lookAt(ZERO, b, u); this.pivot.quaternion.slerp(q.setFromRotationMatrix(m), damp(9, dt)); } this.pivot.scale.setScalar(this.flash > 0 ? 1.12 : 1);
    b.set(0, 0, 3.2).applyQuaternion(this.pivot.quaternion).add(this.c); this.tr[0]?.push(b, 1); u.set(0, 0, 1).applyQuaternion(this.pivot.quaternion); G.fx.thruster(b, u, .7, this.glow);
  }
  /** face the opponent, body stretched head-first along the flight direction */
  private look(dt: number, F: Target | null) {
    const sp = this.vel.length(), k = clamp(sp / 90, 0, 1.3); if (sp > .5) b.copy(this.vel).divideScalar(sp); else b.set(0, 0, 0); if (F) this.centre(f, F).sub(this.c).normalize(); else f.copy(sp > .5 ? b : d); const w = this.state === 'dash' ? .55 : .08; f.multiplyScalar(1 - w * k * .6).addScaledVector(b, w * k * .6); if (f.lengthSq() < .01) f.copy(d); f.normalize();
    u.copy(UP).addScaledVector(b, this.state === 'lunge' ? .3 : k * 1.15); if (Math.abs(u.dot(f)) > u.length() * .97) u.addScaledVector(UP, 1); m.lookAt(ZERO, f, u); this.pivot.quaternion.slerp(q.setFromRotationMatrix(m), damp(this.state === 'aim' ? 10 : 7.5, dt)); this.pivot.updateMatrixWorld();
  }
  private flames() { const M = this.model!, sp = clamp(this.vel.length() / 90, .25, 1.4); for (let i = 0; i < M.thrusters.length && i < 4; i++) { const o = M.thrusters[i]; o.getWorldPosition(b); u.set(0, 0, -1).applyQuaternion(o.getWorldQuaternion(q)); G.fx.thruster(b, u, M.thrusterSize[i] * (.6 + sp), this.glow); if (i < 2) this.tr[i]?.push(b, this.state === 'aim' ? .15 : clamp(sp, .2, 1)); } }
  private muz(o: THREE.Vector3) { return this.model!.muzzle.getWorldPosition(o); }
  private fire(kind: 'beam' | 'bullet' | 'missile', speed: number, damage: number, size: number, life: number, splash?: number, homing: Target | null = null, turn?: number, color?: number) { const s = shot; s.kind = kind; s.speed = speed; s.damage = damage; s.size = size; s.life = life; s.splash = splash; s.homing = homing; s.turnRate = turn; s.color = color; s.team = this.team; s.source = this; G.combat.fire(s); }
  private beam() { this.muz(shot.origin); shot.dir.copy(this.lock); this.fire('beam', 260, 60, .7, 3, undefined, null, undefined, this.team === 'ally' ? 0x7fe0ff : 0xff6ad5); G.fx.muzzle(shot.origin, shot.dir, 3.6, this.glow); G.audio.play('beam_rifle', { pos: shot.origin, size: 70 }); this.model!.impulse(b.copy(this.lock).negate(), .4); }
  private bullet(dist: number, dmg: number) { if (!this.foe) return; this.centre(a, this.foe).addScaledVector(this.foe.vel, dist / 330 * .7); shot.origin.copy(this.c).addScaledVector(d, this.radius + .6); shot.dir.copy(a).sub(shot.origin).normalize(); shot.dir.x += rnd(-.022, .022); shot.dir.y += rnd(-.022, .022); shot.dir.z += rnd(-.022, .022); this.fire('bullet', 330, dmg, .2, 1.4, undefined, null, undefined, 0xffb060); G.fx.muzzle(shot.origin, shot.dir, 1.1, 0xffc070); G.audio.play('drone_fire', { pos: shot.origin, size: 40, volume: .6 }); }
  private dying(dt: number) {
    const p = this.dead; this.dead += dt; const t = this.dead, small = this.type === 'pod';
    if (!this.boom) {
      this.c.addScaledVector(this.vel, dt); this.vel.multiplyScalar(1 - .4 * dt); this.pivot.position.copy(this.c); q.setFromAxisAngle(b.copy(this.spin).normalize(), this.spin.length() * dt * Math.min(1, .4 + t)); this.pivot.quaternion.premultiply(q); this.model?.animate(dt, { vel: ZERO, yawRate: 0, grounded: false, boost: false });
      G.fx.trail(this.c, small ? .7 : 1.6, 0xff7a30, .8); if ((this.smoke -= dt) < 0) { this.smoke = .13; b.set(rnd(-3, 3), rnd(-6, 6), rnd(-3, 3)).multiplyScalar(small ? .2 : 1).add(this.c); G.fx.sparks(b, UP, 8, small ? 1 : 2, 0xffc060); if (!small && Math.random() < .5) G.fx.explosion(b, 2.4); }
      if (t > 1.25) { this.boom = true; this.pos.copy(this.c); this.pivot.visible = false; this.end(); G.fx.explosion(this.c, small ? 6 : this.type === 'ace' ? 24 : 15); if (!small) { G.fx.shockwave(this.c, this.type === 'ace' ? 90 : 48, 0xffd0a0); G.fx.debris(this.c, 3, 20, 0x5a6238); } G.audio.play(small ? 'explosion' : 'explosion_huge', { pos: this.c.clone(), size: small ? 60 : 160 }); G.shake(small ? .15 : .6, this.c); }
    }
    this.pos.copy(this.c); this.pos.y -= this.height / 2; if (p < 3 && t >= 3) this.dispose();
  }
}

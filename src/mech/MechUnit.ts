import * as THREE from 'three';
import { G } from '../core/G';
import { clamp, damp, wrapPi } from '../core/rng';
import type { Target, Team } from '../core/types';
import { MechModel, SLASH_HIT, type MechPalette } from './MechModel';
import { PAL } from './design';
export type { MechPalette } from './design';

type State = 'approach' | 'strafe' | 'aim' | 'fire' | 'cannon' | 'melee' | 'slash' | 'recover' | 'stagger' | 'dead';
interface Spec { hp: number; walk: number; boost: number; turn: number; cd: number; burst: number; dash: number; melee: number; dmg: number }
const SPEC: Record<MechPalette, Spec> = {
  hero: { hp: 2600, walk: 8, boost: 36, turn: 1.1, cd: 2.2, burst: 2, dash: 4, melee: .5, dmg: 60 },
  ally: { hp: 900, walk: 7.5, boost: 34, turn: 1.0, cd: 2.4, burst: 2, dash: 5, melee: .5, dmg: 60 },
  grunt: { hp: 700, walk: 6.5, boost: 30, turn: .85, cd: 3.0, burst: 2, dash: 6.5, melee: .5, dmg: 60 },
  heavy: { hp: 1300, walk: 5, boost: 22, turn: .6, cd: 3.4, burst: 3, dash: 9, melee: .15, dmg: 60 },
  ace: { hp: 2600, walk: 9.5, boost: 54, turn: 2.0, cd: 1.7, burst: 3, dash: 2.2, melee: .75, dmg: 60 },
};
const V = THREE.Vector3, UP = new V(0, 1, 0), v = new V(), w = new V(), d = new V(), mv = new V(), old = new V(), aimV = new V(), pr = new V(), q = new THREE.Quaternion();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const hurt = (t: Target, n: number, at: THREE.Vector3, dir: THREE.Vector3, src: Target) => { const c = G.combat as any; if (c.hurt) c.hurt(t, n, at, dir, src); else if (t.alive) t.takeDamage(n, at, dir, src); };

export class MechUnit implements Target {
  kind = 'mech' as const; team: Team; pos = new V(); vel = new V(); radius = 3.2; height = 18; hp: number; maxHp: number; alive = true;
  model: MechModel; paused = false; order: null | { goto: THREE.Vector3 } = null;
  /** wreck finished and removed from the scene */ gone = false; state: State = 'approach'; readonly palette: MechPalette;
  private s: Spec; private skill: number; private _yaw: number; private yawRate = 0; private t = 0; private foe: Target | null = null; private thinkT = Math.random() * .4; private cool: number; private dashCd: number; private dashT = 0; private dashDir = new V(); private meleeCd = 2; private missileCd = 5; private shots = 0; private shotT = 0; private side = Math.random() < .5 ? -1 : 1; private sideT = 0; private steer = new V(0, 0, -1); private steerT = 0; private grounded = true; private boosting = false; private crash = 0; private aimP = new V(); private slashKind = 0; private slashHit = false; private combo = 0; private smokeT = 0; private deadT = 0; private boomed = false; private warnShot = 0; private salvo = 0; private salvoT = 0; private roofT = 0; private hurtAcc = 0; private stuck = 0;
  constructor(o: { palette: MechPalette; team: Team; pos: THREE.Vector3; yaw: number; hp?: number; skill?: number }) {
    this.palette = o.palette; this.team = o.team; this.s = SPEC[o.palette]; this.skill = o.skill ?? .5; this.pos.copy(o.pos); this._yaw = o.yaw; this.hp = this.maxHp = o.hp ?? this.s.hp; this.cool = rnd(1, 2.5); this.dashCd = rnd(1, this.s.dash);
    this.model = new MechModel(o.palette); this.height = 17 * this.model.dims.scale; this.model.root.position.copy(this.pos); this.model.root.rotation.y = o.yaw; G.scene.add(this.model.root); G.combat.add(this);
    this.model.onStep = (_s, p) => this.step(p); this.model.onFallImpact = dir => this.thud(dir);
  }
  get yaw() { return this._yaw; }
  /** arrival from orbit instead of popping up: falls out of the sky on its thrusters after `delay` seconds */
  private entry = -1; private entryDelay = 0; private entryDir = new V();
  drop(delay = 0) { this.entry = 0; this.entryDelay = delay; const a = Math.random() * 6.28; this.entryDir.set(Math.cos(a), 0, Math.sin(a)); this.model.root.visible = false; G.combat.remove(this); return this; }
  /** still on its way down */
  get arriving() { return this.entry >= 0; }
  private fallIn(dt: number) {
    if (this.entryDelay > 0) { this.entryDelay -= dt; return; } const M = this.model, T = 2.7;
    if (!this.entry) { M.root.visible = true; G.combat.add(this); v.copy(this.pos).setY(120); G.audio.play('missile_launch', { pos: v.clone(), size: 220, rate: .5 }); }
    this.entry += dt; const k = Math.min(1, this.entry / T), r = 1 - k; M.root.position.copy(this.pos).addScaledVector(this.entryDir, r * r * 70); M.root.position.y += 340 * (r * .3 + r * r * r * .7); M.root.rotation.set(-.25 * r, this._yaw, 0);
    M.animate(dt, { vel: this.vel, yawRate: 0, grounded: false, boost: true }); this.flames(); v.copy(M.root.position); v.y += 8; G.fx.trail(v, 3.4, this.team === 'enemy' ? 0xff8a40 : 0x6fc8ff, 1.3);
    if (k < 1) return; this.entry = -1; const p = this.pos; M.root.position.copy(p); G.audio.play('mech_land', { pos: p, size: 90 }); G.audio.play('explosion_big', { pos: p.clone(), size: 60, rate: .7 }); G.fx.shockwave(p, 26, this.team === 'enemy' ? 0xffc090 : 0xa0e0ff); G.fx.dust(p, 10, 18); G.shake(.5, p); this.stomp(p, 5); (G.world as any).mechCrush?.(p, 6);
  }
  dispose() { this.alive = false; this.gone = true; G.combat.remove(this); this.model.dispose(); }

  takeDamage(n: number, at: THREE.Vector3, dir: THREE.Vector3, _src?: Target | null) {
    if (!this.alive || this.entry >= 0) return; this.hp -= n; this.model.flash(); this.hurtAcc += n; if (n >= 20) { this.model.impulse(dir, clamp(n / 160, .15, 1.5)); this.vel.addScaledVector(v.copy(dir).setY(0), clamp(n * .025, 0, 5)); G.fx.sparks(at, v.copy(dir).negate(), 10, 1.4, 0xffd080); G.audio.play('metal_hit', { pos: at, size: 35, volume: .8 }); }
    if (this.hp <= 0) return this.die(dir);
    if ((n >= 150 || this.hurtAcc > this.maxHp * .28) && this.state !== 'stagger' && !(this.palette === 'ace' && Math.random() < .5)) { this.hurtAcc = 0; this.set('stagger'); this.dashT = 0; this.model.charge = 0; G.audio.play('metal_groan', { pos: this.pos, size: 40, volume: .7 }); }
  }
  private die(dir: THREE.Vector3) {
    this.alive = false; this.set('dead'); this.deadT = 0; this.model.charge = 0; this.model.setWeapon(this.model.slashing ? 'none' : 'rifle'); this.model.fall(dir); this.boosting = false; v.copy(this.pos); v.y += 11; G.fx.explosion(v, 5); G.fx.debris(v, 1.2, 10, PAL[this.palette].main); G.audio.play('explosion_big', { pos: v.clone(), size: 60 }); G.audio.play('metal_groan', { pos: this.pos, size: 60 });
  }
  private set(s: State) { this.state = s; this.t = 0; }
  private step(p: THREE.Vector3) {
    G.audio.play('mech_step', { pos: p, size: 40 }); G.fx.dust(p, 3, 6); G.shake(.25, p); (G.world as any).mechCrush?.(p, 3); this.stomp(p, 2.5);
  }
  private stomp(p: THREE.Vector3, r: number) { const T = G.combat.targets; for (let i = T.length - 1; i >= 0; i--) { const t = T[i]; if (t !== this && t.alive && t.team !== this.team && t.kind !== 'mech' && Math.abs(t.pos.y - p.y) < 3 && Math.hypot(t.pos.x - p.x, t.pos.z - p.z) < r + t.radius) hurt(t, 60, t.pos.clone(), UP, this); } }
  private thud(dir: THREE.Vector3) { for (let i = 0; i < 3; i++) { v.copy(this.pos).addScaledVector(dir, 3 + i * 5); G.fx.dust(v, 6, 10); } G.audio.play('mech_land', { pos: this.pos, size: 60 }); G.shake(.5, this.pos); v.copy(this.pos).addScaledVector(dir, 10); v.y += 2; G.world.damageAt(v, 7, 500, dir); }

  update(dt: number) {
    if (this.gone) return; const M = this.model;
    if (!this.alive) { this.deadUpdate(dt); if (!this.gone) M.animate(dt, { vel: this.vel, yawRate: 0, grounded: true, boost: false }); return; }
    if (this.entry >= 0) return this.fallIn(dt);
    this.t += dt; if (!this.paused) this.brain(dt); else { mv.set(0, 0, 0); this.boosting = false; M.aimAt(null); }
    this.move(dt); M.root.position.copy(this.pos); M.root.rotation.set(0, this._yaw, 0); M.animate(dt, { vel: this.vel, yawRate: this.yawRate, grounded: this.grounded, boost: this.boosting }); if (this.boosting || !this.grounded) this.flames();
    const hp = this.hp / this.maxHp; if (hp < .4 && (this.smokeT -= dt) < 0) { this.smokeT = rnd(.12, .5) + hp; v.set(rnd(-2, 2), rnd(8, 14), rnd(-1.5, 1.5)).applyAxisAngle(UP, this._yaw).add(this.pos); if (Math.random() < .5) G.fx.sparks(v, UP, 7, 1.1, 0xffc060); G.fx.smokeColumn(v, 1.2, .5); }
  }
  private flames() { const M = this.model; for (let i = 0; i < M.thrusters.length; i++) { const o = M.thrusters[i]; o.getWorldPosition(v); w.set(0, 0, -1).applyQuaternion(o.getWorldQuaternion(q)); G.fx.thruster(v, w, M.thrusterSize[i], this.team === 'enemy' ? 0xff9a50 : 0x7fd0ff); } }
  // --------------------------------------------------------------- AI
  private acquire() {
    const C = G.combat, other: Team = this.team === 'enemy' ? 'ally' : 'enemy'; let b: Target | null = null, bd = 1e9; const n = (t: Target) => { if (!t?.alive || t.team !== other || t.kind !== 'mech') return; let dd = t.pos.distanceTo(this.pos); if (t === this.foe) dd *= .75; if (dd < bd) { bd = dd; b = t; } };
    for (const t of C.targets) n(t); if (this.team === 'enemy') n(C.player); this.foe = b;
    if (!b && this.team === 'enemy' && C.player?.alive && C.player.pos.distanceTo(this.pos) < 420) this.foe = C.player;
  }
  private brain(dt: number) {
    const M = this.model, S = this.s; mv.set(0, 0, 0); if ((this.thinkT -= dt) < 0) { this.thinkT = .45; this.acquire(); } this.cool -= dt; this.dashCd -= dt; this.meleeCd -= dt; this.missileCd -= dt; this.sideT -= dt; this.hurtAcc = Math.max(0, this.hurtAcc - dt * 40); this.pods(dt);
    if (this.foe && !this.foe.alive) this.foe = null; const F = this.foe; if (this.state === 'stagger') { M.aimAt(null); this.boosting = false; if (this.t > .9) { M.setWeapon('rifle'); this.set('approach'); } return; }
    let dist = 1e9; if (F) { d.copy(F.pos).sub(this.pos).setY(0); dist = d.length() || 1; d.divideScalar(dist); }
    const small = !!F && F.kind !== 'mech', busy = this.state === 'slash' || this.state === 'melee';
    if (this.order && !busy) { mv.copy(this.order.goto).sub(this.pos).setY(0); const l = mv.length(); if (l < 6) { this.order = null; mv.set(0, 0, 0); } else mv.divideScalar(l).multiplyScalar(S.walk); }
    if (!F) { M.aimAt(null); M.charge = 0; if (!this.order) { if (this.sideT < 0) { this.sideT = rnd(4, 9); this.steer.set(rnd(-1, 1), 0, rnd(-1, 1)).normalize(); } mv.copy(this.steer).multiplyScalar(S.walk * .5); if (Math.hypot(this.pos.x, this.pos.z) > 380) mv.copy(this.pos).setY(0).normalize().multiplyScalar(-S.walk); } this.face(mv, null, dt); if (busy || this.state !== 'approach') { M.setWeapon('rifle'); this.set('approach'); } this.avoid(dt); this.boosting = false; return; }
    aimV.copy(F.pos); aimV.y += F.height * .62; if (this.state !== 'aim' && this.state !== 'fire' && this.state !== 'cannon') this.aimP.lerp(aimV, damp(6, dt)); if (this.aimP.lengthSq() === 0) this.aimP.copy(aimV); M.aimAt(dist < 320 && !busy ? this.aimP : null);
    // dash: boost bursts sideways / to close distance
    if (this.dashT > 0) { this.dashT -= dt; this.boosting = this.dashT > 0; if (this.boosting) { mv.copy(this.dashDir).multiplyScalar(S.boost); this.face(this.dashDir, d, dt); } else this.dashCd = S.dash * rnd(.7, 1.4); }
    switch (this.state) {
      case 'approach': case 'strafe': {
        if (this.dashT <= 0) {
          const far = small ? 90 : 95, near = small ? 60 : 55; if (!this.order) {
            if (this.sideT < 0) { this.sideT = rnd(2.5, 6); if (Math.random() < .5) this.side *= -1; }
            if (dist > far) mv.copy(d); else { mv.set(-d.z * this.side, 0, d.x * this.side); if (dist < near && this.palette !== 'ace') mv.addScaledVector(d, -.7); else mv.addScaledVector(d, .25); mv.normalize(); } mv.multiplyScalar(S.walk * (dist > far ? 1 : .8)); if (small) mv.multiplyScalar(.6); }
          this.avoid(dt); this.face(mv, d, dt); this.boosting = false;
          if (!small && this.dashCd < 0) this.startDash(dist);
        }
        if (!small && dist < (this.palette === 'ace' ? 60 : 26) && this.meleeCd < 0 && Math.random() < S.melee * dt * 4) { this.set('melee'); this.combo = this.palette === 'ace' ? 2 + (Math.random() * 2 | 0) : Math.random() < .35 ? 1 : 0; M.setWeapon('saber'); G.audio.play('saber_on', { pos: this.pos, size: 40 }); break; }
        if (this.palette === 'ace' && !small && this.missileCd < 0 && dist < 220) { this.missileCd = rnd(8, 12); this.salvo = 6; }
        if (this.palette === 'heavy' && !small && this.missileCd < 0 && dist < 240) { this.missileCd = rnd(9, 13); if (Math.random() < .5) this.salvo = 4; else { this.set('cannon'); break; } }
        if (this.cool < 0 && dist < 260) { if (small && Math.random() > .35) { this.cool = rnd(3, 6); break; } this.set('aim'); this.shots = small ? 1 : 1 + (Math.random() * S.burst | 0) + (this.skill > .7 ? 1 : 0); this.warnShot = small ? 1 : 0; }
        break; }
      case 'aim': case 'fire': {
        if (this.dashT <= 0) { mv.set(-d.z * this.side, 0, d.x * this.side).multiplyScalar(S.walk * .45); this.avoid(dt); this.face(mv, d, dt); }
        const tel = this.palette === 'ace' ? .45 : .6; if (this.state === 'aim') { this.lead(dist, small, dt); M.charge = clamp(this.t / tel, 0, 1); if (this.t > tel && dist > 0) { this.set('fire'); this.shotT = 0; } }
        else { M.charge = 0; this.shotT -= dt; this.lead(dist, small, dt * .35); if (this.shotT <= 0) { this.shoot(small); if (--this.shots <= 0) { this.cool = S.cd * rnd(.7, 1.5) * (1.5 - this.skill * .7); this.set('strafe'); } else this.shotT = .38; } }
        break; }
      case 'cannon': {
        mv.set(0, 0, 0); this.face(d, d, dt); const c = M.cannon; this.lead(dist, small, dt); if (c && Math.random() < dt * 30) { c.getWorldPosition(v); G.fx.sparks(v, UP, 2, 1, 0xffb050); }
        if (this.t > 1.05 && c) { const o = c.getWorldPosition(new V()), dir = this.aimP.clone(); dir.y -= 6; dir.sub(o).normalize(); G.combat.fire({ origin: o, dir, speed: 150, damage: 140, team: this.team, kind: 'rocket', size: .7, splash: 8, source: this, life: 3 }); G.fx.muzzle(o, dir, 6, 0xffb060); G.audio.play('explosion', { pos: o, size: 60, rate: .7 }); M.impulse(dir.negate(), 1.2); this.vel.addScaledVector(dir, 5); this.set('recover'); this.cool = 1.5; }
        break; }
      case 'melee': { // rush in
        this.dashT = 0; const reach = 11.5 + F.radius * .3; this.boosting = dist > reach; mv.copy(d).multiplyScalar(this.boosting ? S.boost * .9 : S.walk * .3); this.face(d, d, dt);
        if (dist < reach + 4 && this.t > .3) this.swing(); else if (this.t > 3) { M.setWeapon('rifle'); this.meleeCd = 4; this.set('approach'); } break; }
      case 'slash': {
        this.boosting = false; const k = this.t; if (k < SLASH_HIT) { this.face(d, d, dt); mv.copy(d).multiplyScalar(dist > 9 ? (k > .6 ? 24 : 5) : 0); this.boosting = k > .6 && dist > 9; }
        if (!this.slashHit && k >= SLASH_HIT) { this.slashHit = true; G.audio.play('saber_swing', { pos: this.pos, size: 40 }); this.slashDamage(); }
        if (k > (this.combo > 0 ? 1.12 : 2.1)) { if (this.combo > 0 && dist < 30) { this.combo--; this.swing(); } else { M.setWeapon('rifle'); this.meleeCd = rnd(4, 8); this.cool = rnd(.8, 1.6); this.set('approach'); if (this.palette === 'ace' || Math.random() < .4) { this.dashDir.copy(d).negate().addScaledVector(v.set(-d.z, 0, d.x), rnd(-1, 1)).normalize(); this.go(.7); } } }
        break; }
      case 'recover': this.face(d, d, dt); this.boosting = false; if (this.t > .8) this.set('strafe'); break;
    }
  }
  private swing() { this.set('slash'); this.slashHit = false; this.slashKind = (this.slashKind + 1 + (Math.random() * 2 | 0)) % 3; this.model.playSlash(this.slashKind as 0 | 1 | 2); G.audio.play('servo', { pos: this.pos, size: 40 }); }
  private slashDamage() {
    v.set(-Math.sin(this._yaw), 0, -Math.cos(this._yaw)); const R = 15; for (const t of [...G.combat.targets]) { if (!t.alive || t === this || t.team === this.team) continue; w.copy(t.pos).sub(this.pos); const dy = w.y; w.y = 0; const l = w.length(); if (l > R + t.radius || Math.abs(dy) > 14 || (l > 3 && w.dot(v) / l < .35)) continue; if (t.kind !== 'mech' && dy < 3) continue; const at = t.pos.clone(); at.y += t.height * .6; hurt(t, 160, at, w.clone().normalize(), this); G.fx.sparks(at, UP, 26, 2.4, PAL[this.palette].shell); G.audio.play('saber_hit', { pos: at, size: 50 }); G.shake(.3, at); }
    w.copy(this.pos).addScaledVector(v, 9); w.y += 7; G.world.damageAt(w, 4, 300, v);
  }
  private go(t: number) { this.dashT = t; this.boosting = true; G.audio.play('thruster_burst', { pos: this.pos, size: 45 }); G.fx.dust(this.pos, 5, 10); }
  private startDash(dist: number) {
    const a = this.palette === 'ace'; if (dist > 120) this.dashDir.copy(d).addScaledVector(v.set(-d.z, 0, d.x), rnd(-.5, .5)); else this.dashDir.set(-d.z * this.side, 0, d.x * this.side).addScaledVector(d, dist > 70 ? .5 : a ? .3 : -.3); this.dashDir.normalize();
    if (this.clear(this.dashDir) < 30) { v.copy(this.dashDir); this.dashDir.x = -v.x * .8 + d.x * .3; this.dashDir.z = -v.z * .8 + d.z * .3; this.dashDir.normalize(); this.side *= -1; if (this.clear(this.dashDir) < 30 && Math.random() < .75) { this.dashCd = 1; return; } }
    this.go(a ? rnd(.5, .9) : rnd(.8, 1.5)); if (Math.random() < (a ? .5 : .35) && this.grounded) { this.vel.y = rnd(9, 15); this.grounded = false; }
  }
  /** imperfect lead: skill 0..1. small targets are deliberately missed */
  private lead(dist: number, small: boolean, dt: number) {
    const F = this.foe!; pr.copy(F.pos); if (small) { const a = this.side * 1.3 + this.t * .2; pr.x += Math.cos(a) * 10; pr.z += Math.sin(a) * 10; pr.y = G.world.groundHeight(pr.x, pr.z); this.aimP.lerp(pr, damp(8, dt)); return; }
    const k = .35 + this.skill * .5; pr.addScaledVector(F.vel, dist / 260 * k); pr.y += F.height * .58; this.aimP.lerp(pr, damp(3 + this.skill * 5, dt));
  }
  private shoot(small: boolean) {
    const M = this.model, o = M.muzzle.getWorldPosition(new V()), dir = this.aimP.clone().sub(o); const l = dir.length(); dir.divideScalar(l || 1); // refuse to shoot through own body when aim lags
    v.set(0, 0, -1).applyQuaternion(M.muzzle.getWorldQuaternion(q)); if (v.dot(dir) < .5) dir.copy(v); const sp = small ? .004 : (1.15 - this.skill) * .024; dir.x += rnd(-sp, sp); dir.y += rnd(-sp, sp) * .7; dir.z += rnd(-sp, sp); dir.normalize(); const c = PAL[this.palette].shell;
    G.combat.fire({ origin: o, dir, speed: 260, damage: this.s.dmg, team: this.team, kind: 'beam', size: .7, color: this.team === 'enemy' ? 0xff5a4a : c, source: this, life: 2.5 }); G.fx.muzzle(o, dir, 3.2, c); G.audio.play('beam_rifle', { pos: o, size: 45 }); M.impulse(dir.negate(), .35);
  }
  private pods(dt: number) { if (this.salvo <= 0 || (this.salvoT -= dt) > 0 || !this.foe) return; this.salvoT = .11; const p = this.model.missilePods[this.salvo % this.model.missilePods.length].getWorldPosition(new V()), dir = this.foe.pos.clone().sub(this.pos).setY(0).normalize(); dir.x += rnd(-.5, .5); dir.z += rnd(-.5, .5); dir.y = rnd(.7, 1.2); G.combat.fire({ origin: p, dir, speed: 75, damage: 45, team: this.team, kind: 'missile', size: .4, splash: 4, homing: this.foe, turnRate: 1.5, life: 6, source: this }); G.audio.play('missile_launch', { pos: p, size: 40 }); this.salvo--; }

  // --------------------------------------------------------------- movement
  /** free distance ahead at waist height */
  private clear(dir: THREE.Vector3) { v.copy(this.pos); v.y += 6; const h = G.world.raycast(v, dir, 40); return h && h.kind !== 'ground' ? h.t : 40; }
  /** bends mv towards open streets */
  private avoid(dt: number) {
    const sp = mv.length(); if (sp < .5) return; mv.divideScalar(sp); if ((this.steerT -= dt) < 0) { this.steerT = .35 + Math.random() * .2; let best = -1e9; old.copy(mv); for (const a of [0, .5, -.5, 1.0, -1.0, 1.6, -1.6]) { w.copy(old).applyAxisAngle(UP, a); const c = this.clear(w), sc = Math.min(c, 26) / 26 * 1.5 + Math.cos(a) * .9 + w.dot(this.steer) * .35 + (this.stuck > 2 ? Math.cos(a) * 2 : 0); if (sc > best) { best = sc; pr.copy(w); } } this.steer.copy(pr); }
    if (this.steer.dot(mv) > -.4) mv.copy(this.steer); mv.multiplyScalar(sp);
  }
  /** legs turn towards travel, torso (aim twist up to 70 deg) keeps the target */
  private face(move: THREE.Vector3, tgt: THREE.Vector3 | null, dt: number) {
    let want = this._yaw; const ml = move.lengthSq() > .3; if (tgt) { const ty = Math.atan2(-tgt.x, -tgt.z); want = ty; if (ml) { let o = wrapPi(Math.atan2(-move.x, -move.z) - ty); if (Math.abs(o) > 1.9) o = wrapPi(o + Math.PI); want = ty + clamp(o, -.95, .95); } } else if (ml) want = Math.atan2(-move.x, -move.z);
    const e = wrapPi(want - this._yaw), T = this.s.turn * (this.boosting ? 2 : 1), r = clamp(e * 2.2, -T, T); this.yawRate += (r - this.yawRate) * damp(4, dt); this.turned = true;
  }
  private turned = false;
  private move(dt: number) {
    const p = this.pos, W = G.world; if (!this.turned) this.yawRate *= 1 - damp(4, dt); this.turned = false; this._yaw = wrapPi(this._yaw + this.yawRate * dt);
    const k = damp(this.boosting ? (this.palette === 'ace' ? 6 : 3) : this.grounded ? 1.7 : .5, dt); this.vel.x += (mv.x - this.vel.x) * k; this.vel.z += (mv.z - this.vel.z) * k;
    old.copy(p); const sp = Math.hypot(this.vel.x, this.vel.z), n = Math.max(1, Math.ceil(sp * dt / 1.5)); let hit = false; for (let i = 0; i < n; i++) { p.x += this.vel.x * dt / n; p.z += this.vel.z * dt / n; w.copy(p); if (W.resolve(p, 3.2, 17, 3.7)) { hit = true; d.copy(w).sub(p).setY(0); } }
    this.crash -= dt; if (hit) { this.stuck += dt; const l = d.length() || 1; d.divideScalar(l); const into = d.x * this.vel.x + d.z * this.vel.z; if (into > 1.5 && this.crash < 0) { const fast = into > 14; if (fast || this.stuck > 1.2) { this.crash = fast ? .3 : .8; v.copy(p).addScaledVector(d, 4.5); v.y += 8; W.damageAt(v, 5, 400, d); G.fx.dust(v, 6, 8); G.fx.debris(v, 1.2, 8); G.audio.play('crash', { pos: v.clone(), size: 45 }); G.shake(.3, v); this.model.impulse(w.copy(d).negate(), .6); this.vel.x *= .35; this.vel.z *= .35; if (this.dashT > .15 && Math.random() < .5) this.dashT = .1; } } } else this.stuck = Math.max(0, this.stuck - dt * .7);
    // keep mechs apart
    for (const t of G.combat.targets) if (t !== this && t.kind === 'mech' && t.alive) { const x = p.x - t.pos.x, z = p.z - t.pos.z, l = Math.hypot(x, z), R = 6.4; if (l < R && Math.abs(p.y - t.pos.y) < 15) { const s = (R - l) * damp(9, dt) / (l || 1); p.x += (x || .1) * s; p.z += z * s; } }
    const R = 700, rr = Math.hypot(p.x, p.z); if (rr > R) { p.x *= R / rr; p.z *= R / rr; }
    if (!this.grounded || this.vel.y > 0) { this.vel.y -= (this.boosting ? 14 : 24) * dt; p.y += this.vel.y * dt; } const f = W.floorHeight(p.x, p.z, p.y + 3.7);
    if (this.grounded && this.vel.y <= 0) { if (p.y - f > 2.2) this.grounded = false; else { p.y += (f - p.y) * damp(12, dt); this.vel.y = 0; } }
    else if (p.y <= f && this.vel.y <= 0) { p.y = f; const h = clamp(-this.vel.y / 22, .2, 1); this.grounded = true; this.vel.y = 0; G.audio.play('mech_land', { pos: p, size: 50, volume: h }); G.fx.dust(p, 8 * h, 12); G.shake(.4 * h, p); this.stomp(p, 4); (W as any).mechCrush?.(p, 5); }
    if (this.grounded && p.y > W.groundHeight(p.x, p.z) + 5) { if ((this.roofT -= dt) < 0) { this.roofT = .35; v.copy(p); v.y -= 2; W.damageAt(v, 6, 450, UP); } } // roofs do not carry a mech
  }
  private deadUpdate(dt: number) {
    this.deadT += dt; const t = this.deadT; this.vel.multiplyScalar(1 - damp(2, dt)); this.vel.y = 0; this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; const g = G.world.floorHeight(this.pos.x, this.pos.z, this.pos.y + 1); if (this.pos.y > g) this.pos.y = Math.max(g, this.pos.y - 16 * dt); this.model.root.position.copy(this.pos);
    if (!this.boomed) {
      const core = this.model.cockpitAnchor; if ((this.smokeT -= dt) < 0) { this.smokeT = rnd(.1, .35); core.getWorldPosition(v); v.x += rnd(-3, 3); v.z += rnd(-3, 3); v.y += rnd(-1, 2); G.fx.sparks(v, UP, 12, 1.6, 0xffd080); if (t > 2.4 || Math.random() < .3) { G.fx.explosion(v, rnd(1.5, 3)); G.audio.play('explosion', { pos: v.clone(), size: 30 }); } }
      if (t > 4.2) { this.boomed = true; core.getWorldPosition(v); v.y = Math.max(v.y, this.pos.y + 3); const at = v.clone(); G.fx.explosion(at, 16); G.fx.shockwave(at, 45, 0xffd0a0); G.fx.debris(at, 2.2, 22, PAL[this.palette].main); w.copy(at); w.y = this.pos.y + .5; G.fx.smokeColumn(w, 6, 14); G.audio.play('explosion_huge', { pos: at, size: 120 }); G.shake(.9, at); G.combat.splash(at, 22, 160, 'neutral', this); }
    } else if (t > 4.38 && this.model.root.visible) this.model.root.visible = false;
    if (t > 6) { this.gone = true; G.combat.remove(this); this.model.dispose(); }
  }
}

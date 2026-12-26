import * as THREE from 'three';
import { G } from '../core/G';
import { clamp, damp, lerp, wrapPi } from '../core/rng';
import type { LoopHandle, Target, Team } from '../core/types';
import { ik2, limb } from './kit';
import { S, SP, buildDrone, buildSoldier, buildSpider } from './unitModels';

const V = () => new THREE.Vector3(), M = () => new THREE.Matrix4(), R = Math.random;
const a = V(), b = V(), c = V(), d = V(), k = V(), e = V(), fr = V(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), eu = new THREE.Euler(), mU = M(), mT = M(), mG = M(), m = M();
const sm = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const MAX_UNITS = 24;
const ACTIVE_R = 250, MAX_SHOOTERS = 3, RAYS = 3;
const GUN_FORE = new THREE.Vector3(0, 0.05, -0.32), GUN_MUZ = new THREE.Vector3(0, 0.08, -0.63);
const HOMES = [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] as const;

type Kind = 'drone' | 'spider' | 'soldier';
type State = 'move' | 'hide' | 'fire' | 'idle';
interface Foot { p: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; t: number }

export class FootUnit implements Target {
  kind: Target['kind']; pos = V(); vel = V(); hp: number; maxHp: number; alive = true; radius: number; height: number;
  yaw = 0; aimYaw = 0; pitch = 0; state: State = 'move'; st = 0; goal = V(); anchor = V(); target: Target | null = null; los = false; losT = R(); think = R() * 0.5;
  shots = 0; burst = 0; next = 0; cool = 1 + R() * 1.5; bursts = 0; token = false; coverLow = false; stuck = 0; flash = 0;
  phase = R() * 6; run = 0; kneel = 0; aim = 0; cheer = 0; bob = R() * 6; alt = 3 + R() * 2.6; strafe = R() < 0.5 ? -1 : 1; tiltX = 0; tiltZ = 0; acc = V(); recoil = 0;
  charge = 0; lock = V(); feet: Foot[] | null = null; group = 0; bodyY = 0;
  /** metres still to fall when it is dropped in */ drop = 0; dead = 0; axis = new THREE.Vector3(1, 0, 0); ang = 0; spin = 0; air = false; gone = false; far = false; crash = false;
  constructor(private owner: FootEnemies, public type: Kind, public team: Team, p: THREE.Vector3) {
    this.kind = type === 'drone' ? 'drone' : type === 'spider' ? 'vehicle' : 'infantry';
    [this.hp, this.radius, this.height] = type === 'drone' ? [30, 0.6, 0.55] : type === 'spider' ? [140, 1.0, 1.75] : [40, 0.32, 1.8];
    this.maxHp = this.hp; this.pos.copy(p); this.anchor.copy(p); this.goal.copy(p); this.yaw = this.aimYaw = R() * 6.28;
    if (type === 'spider') this.feet = HOMES.map(() => ({ p: V(), from: V(), to: V(), t: 1 }));
  }
  takeDamage(n: number, _p: THREE.Vector3, dir: THREE.Vector3) {
    if (!this.alive) return; this.hp -= n; this.flash = 1;
    if (this.hp <= 0) { this.alive = false; this.owner.kill(this, dir, n); } else if (this.type === 'soldier' && this.state === 'idle') this.st = 0;
  }
}

export class FootEnemies {
  /** nobody to fight: allies who stand still face the player */ attend = false; units: FootUnit[] = []; group = new THREE.Group();
  private sol; private dro; private spi; private rays = 0; private rr = 0; private rotor: LoopHandle | null = null; private cheerT = 0; private gq = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  constructor() {
    this.group.name = 'infantry'; G.scene.add(this.group);
    this.sol = buildSoldier(this.group, MAX_UNITS); this.dro = buildDrone(this.group, MAX_UNITS); this.spi = buildSpider(this.group, 12);
    this.gq[0].setFromEuler(eu.set(-0.55, 0.95, 0.25, 'YXZ')); this.gq[1].setFromEuler(eu.set(1.25, -0.2, 0, 'YXZ')); eu.order = 'XYZ';
  }
  spawnDrone(p: THREE.Vector3) { const u = this.add('drone', 'enemy', p); if (u) { u.pos.y = Math.max(p.y, G.world.floorHeight(p.x, p.z, p.y + 2) + u.alt); } return u; }
  /** a crab tank dropped from high above */
  dropSpider(p: THREE.Vector3) { const u = this.spawnSpider(p); if (u) u.drop = 80; return u; }
  spawnSpider(p: THREE.Vector3) { const u = this.add('spider', 'enemy', p); if (u) u.feet!.forEach((f, i) => { this.home(u, i, f.p); }); return u; }
  spawnSoldier(p: THREE.Vector3, team: 'enemy' | 'ally') { return this.add('soldier', team, p); }
  /** allies raise their rifles and jump for a few seconds */
  cheerAll(seconds = 5) { this.cheerT = Math.max(this.cheerT, seconds); }
  count(team: Team) { let n = 0; for (const u of this.units) if (u.alive && u.team === team) n++; return n; }
  clear() { for (const u of this.units) G.combat.remove(u); this.units.length = 0; this.rotor?.stop(0.2); this.rotor = null; this.draw(); }
  private add(type: Kind, team: Team, p: THREE.Vector3) {
    if (this.units.length >= MAX_UNITS) { const i = this.units.findIndex(u => !u.alive); if (i < 0) return null; this.units.splice(i, 1); }
    const u = new FootUnit(this, type, team, p); if (type !== 'drone') u.pos.y = G.world.floorHeight(p.x, p.z, p.y + 1); u.bodyY = u.pos.y; this.units.push(u); G.combat.add(u); return u;
  }

  kill(u: FootUnit, dir: THREE.Vector3, dmg: number) {
    u.token = false; G.combat.remove(u); a.copy(u.pos); a.y += u.height * 0.5;
    u.axis.crossVectors(UP, b.set(dir.x, 0, dir.z)); if (u.axis.lengthSq() < 1e-4) u.axis.set(1, 0, 0); u.axis.normalize();
    if (u.type === 'soldier') {
      const boom = dmg > 25; u.vel.multiplyScalar(0.4).addScaledVector(b.normalize(), boom ? 5 : 1.4); u.vel.y = boom ? 5.5 : 0.8; u.spin = boom ? 7 : 1.6; u.air = true;
      G.fx.sparks(a, UP, 8, 0.4); G.audio.play('metal_hit', { pos: a, size: 8, volume: 0.6 }); if (u.target && u.target === G.combat.player) u.target = null;
    } else if (u.type === 'drone') {
      G.fx.explosion(a, 1.3); G.fx.debris(a, 0.25, 6, 0x6f7644); G.audio.play('drone_die', { pos: a, size: 14 });
      u.vel.multiplyScalar(0.6).addScaledVector(dir, 2.5); u.vel.y = 1.5; u.spin = 7 + R() * 7; u.air = true;
    } else {
      G.fx.explosion(a, 3.4); G.fx.debris(a, 0.5, 12, 0x6f7644); G.fx.shockwave(u.pos, 5); G.fx.smokeColumn(a, 1.4, 6); G.audio.play('explosion', { pos: a, size: 35 }); G.shake(0.12, a); u.spin = (R() - 0.5) * 0.5;
    }
  }

  // ------------------------------------------------------------------ update
  update(dt: number) {
    this.rays = RAYS; this.cheerT -= dt; const head = G.rig.headPos, n = this.units.length; let nd = 1e9, near: FootUnit | null = null;
    for (const u of this.units) {
      const D = Math.hypot(u.pos.x - head.x, u.pos.z - head.z); u.far = D > ACTIVE_R; if (u.far) { u.token = false; if (!u.alive) u.gone = true; continue; }
      u.flash = Math.max(0, u.flash - dt * 9); u.recoil *= Math.exp(-16 * dt);
      if (!u.alive) { u.drop = 0; this.die(u, dt); continue; }
      if (u.drop > 0) { u.drop -= (14 + u.drop * .5) * dt; a.copy(u.pos); a.y += Math.max(0, u.drop) + 1; G.fx.trail(a, 1, 0xff8a40, .8); if (u.drop <= 0) { u.drop = 0; G.audio.play('crash', { pos: u.pos, size: 25, rate: .7 }); G.fx.dust(u.pos, 3.5, 10); G.fx.shockwave(u.pos, 7); G.shake(.2, u.pos); } continue; }
      this.sense(u, dt); if (u.type === 'drone') { this.drone(u, dt); if (D < nd) { nd = D; near = u; } } else if (u.type === 'spider') this.spider(u, dt); else this.soldier(u, dt);
    }
    // line of sight, round robin with a fixed ray budget
    for (let i = 0; i < n && this.rays > 0; i++) { const u = this.units[(this.rr + i) % n]; if (!u.alive || u.far || !u.target || u.losT > 0) continue; this.look(u); this.rr = (this.rr + i + 1) % n; }
    // separation
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const p = this.units[i], o = this.units[j]; if (!p.alive || !o.alive || p.far || o.far) continue; const dx = p.pos.x - o.pos.x, dz = p.pos.z - o.pos.z, r = (p.radius + o.radius) * 1.25, l = dx * dx + dz * dz;
      if (l < r * r && l > 1e-6 && Math.abs(p.pos.y - o.pos.y) < 1.8) { const s = Math.sqrt(l), w = (r - s) / s * 0.25; p.pos.x += dx * w; p.pos.z += dz * w; o.pos.x -= dx * w; o.pos.z -= dz * w; }
    }
    for (let i = n - 1; i >= 0; i--) if (this.units[i].gone) { this.units[i] = this.units[this.units.length - 1]; this.units.pop(); }
    if (near && nd < 60) { a.copy(near.pos); (this.rotor ??= G.audio.loop('rotor', { pos: a, volume: 0, rate: 2.4, size: 4 })).set({ pos: near.pos, volume: 0.35, rate: 2.3 + near.vel.length() * 0.04 }); } else if (this.rotor) { this.rotor.stop(0.4); this.rotor = null; }
    this.draw();
  }

  private sense(u: FootUnit, dt: number) {
    u.losT -= dt; u.think -= dt; if (u.target && !u.target.alive) { u.target = null; this.release(u); }
    if (u.think > 0) return; u.think = 0.7 + R() * 0.6; const pl = G.combat.player, old = u.target; let best: Target | null = null, bd = u.team === 'ally' ? 130 : 95;
    const seen = (t: Target, w: number) => { const s = Math.max(0, t.pos.distanceTo(u.pos) - t.radius) * w; if (s < bd) { bd = s; best = t; } };
    for (const t of G.combat.targets) if (t.alive && t.team !== u.team && t.team !== 'neutral' && t !== pl) seen(t, t.kind === 'mech' ? 1.4 : u.type === 'spider' ? 1.2 : 1);
    if (u.team === 'enemy' && pl?.alive) seen(pl, u.token ? 0.4 : this.shooters() >= MAX_SHOOTERS ? 1.3 : 0.7);
    if (best !== old) { this.release(u); u.target = best; u.los = false; u.losT = 0; u.shots = 0; }
  }
  private shooters() { let n = 0; for (const u of this.units) if (u.token) n++; return n; }
  /** permission to shoot: at most MAX_SHOOTERS units attack the player at once */
  private acquire(u: FootUnit) { if (u.target !== G.combat.player || u.token) return true; if (this.shooters() >= Math.min(MAX_SHOOTERS, 2 + (this.count('enemy') > 7 ? 1 : 0))) return false; return (u.token = true); }
  private release(u: FootUnit) { u.token = false; u.burst = 0; u.charge = 0; }
  private eye(u: FootUnit, out: THREE.Vector3) { out.copy(u.pos); out.y += u.type === 'soldier' ? 1.45 : u.type === 'spider' ? 1.5 : 0.2; return out; }
  private mid(t: Target, out: THREE.Vector3) { out.copy(t.pos); out.y += t.height * (t.kind === 'mech' ? 0.55 : 0.68); return out; }
  private look(u: FootUnit) {
    this.rays--; u.losT = 0.35 + R() * 0.25; this.eye(u, a); this.mid(u.target!, b).sub(a); const l = b.length() - u.target!.radius - 0.1; b.normalize();
    u.los = l < 0.5 || !G.world.raycast(a, b, l);
  }
  private turn(u: FootUnit, yaw: number, rate: number, dt: number) { const x = wrapPi(yaw - u.yaw); u.yaw += clamp(x, -rate * dt, rate * dt); }
  private yawTo(u: FootUnit, p: THREE.Vector3) { return Math.atan2(-(p.x - u.pos.x), -(p.z - u.pos.z)); }

  /** fire one visible round from `from`. The first round aimed at the player always passes wide. */
  private shoot(u: FootUnit, from: THREE.Vector3, speed: number, dmg: number, size: number, color: number, err: number) {
    const t = u.target!, pl = t === G.combat.player, D = this.mid(t, b).distanceTo(from); b.addScaledVector(t.vel, clamp(D / speed, 0, 1.2) * (pl ? 0.35 : 0.8));
    c.copy(b).sub(from).normalize(); d.crossVectors(c, UP).normalize(); const side = R() < 0.5 ? -1 : 1;
    if (pl && u.shots < 2) { b.addScaledVector(d, side * (t.radius + 0.75 + R() * 0.7)); b.y += 0.15 + R() * 0.5; } else { const s = (err + D * 0.009) * (pl ? 1.5 : 0.8); b.addScaledVector(d, (R() + R() - 1) * s * 1.6); b.y += (R() + R() - 1) * s; }
    u.shots++; b.sub(from).normalize(); G.combat.fire({ origin: from, dir: b, speed, damage: dmg, team: u.team, kind: 'bullet', size, color, source: u, life: 3 }); G.fx.muzzle(from, b, size > 0.2 ? 0.9 : 0.28, color); u.recoil = 1;
  }

  // ------------------------------------------------------------------ drones
  private drone(u: FootUnit, dt: number) {
    const t = u.target; u.bob += dt; let want = 0; a.copy(t ? t.pos : u.anchor).sub(u.pos); a.y = 0; const D = a.length() || 1; a.divideScalar(D);
    u.st -= dt; if (u.st <= 0) { u.st = 1.4 + R() * 2.2; u.strafe = R() < 0.6 ? -u.strafe : u.strafe; u.alt = 3 + R() * 3; }
    const pref = t ? 13 + (u.alt - 3) * 2.2 + (t.kind === 'mech' ? 14 : 0) : 5; // orbit + range keeping
    b.set(-a.z, 0, a.x).multiplyScalar(u.strafe * (t ? 4.6 : 1.5)).addScaledVector(a, clamp((D - pref) * 0.7, -6, 7.5)); if (t && !u.los && D < 45) b.multiplyScalar(1.3);
    if (this.odd(u)) { const f = G.world.floorHeight(u.pos.x, u.pos.z, u.pos.y + 1.2); u.bodyY = f; }
    want = u.bodyY + u.alt + Math.sin(u.bob * 1.7) * 0.25; const dive = u.pos.y > want + 7; b.y = clamp((want - u.pos.y) * 1.6, dive ? -22 : -4, 4); // arrives from high up
    u.acc.copy(b).sub(u.vel).multiplyScalar(2.4); const am = dive || u.vel.y < -5 ? 34 : 13; if (u.acc.length() > am) u.acc.setLength(am); u.vel.addScaledVector(u.acc, dt); u.pos.addScaledVector(u.vel, dt);
    if (this.odd(u)) { c.copy(u.pos); if (G.world.resolve(u.pos, 0.75, 0.6, 0.1)) { c.sub(u.pos); u.vel.addScaledVector(c, -6); if (u.stuck <= 0) { u.strafe *= -1; u.stuck = 0.8; } } } u.stuck -= dt;
    this.turn(u, t ? this.yawTo(u, t.pos) : Math.atan2(-u.vel.x, -u.vel.z), 5, dt);
    const s = Math.sin(u.yaw), co = Math.cos(u.yaw), f = damp(7, dt), fx = -(u.acc.x * s + u.acc.z * co) + 0.25 * -(u.vel.x * s + u.vel.z * co), rx = u.acc.x * co - u.acc.z * s + 0.25 * (u.vel.x * co - u.vel.z * s);
    u.tiltX += (clamp(-fx * 0.055, -0.55, 0.55) - u.tiltX) * f; u.tiltZ += (clamp(-rx * 0.055, -0.6, 0.6) - u.tiltZ) * f;
    if (t) { u.pitch = Math.atan2(t.pos.y + t.height * 0.6 - u.pos.y, D); }
    // bursts
    u.cool -= dt; if (!t || D > 60) return; if (u.burst === 0 && u.cool <= 0 && u.los) { if (this.acquire(u)) { u.burst = 5; u.next = 0.35; u.shots = 0; G.audio.play('lock_tick', { pos: u.pos, size: 6, volume: 0.5 }); } else u.cool = 0.5 + R() * 0.5; }
    if (u.burst > 0 && (u.next -= dt) <= 0) {
      u.next = 0.13; const g = u.burst % 2 ? 0.13 : -0.13; a.set(g, -0.1, -0.58).applyAxisAngle(UP, u.yaw).add(u.pos); a.y += 0.25; this.shoot(u, a, 78, 4, 0.07, 0xff5a38, 0.5); G.audio.play('drone_fire', { pos: a, size: 9 });
      if (--u.burst === 0) { this.release(u); u.cool = 1.6 + R() * 1.6; }
    }
  }
  private odd(u: FootUnit) { return ((G.time * 60 | 0) + u.hp) % 2 === 0 || u.pos.distanceToSquared(G.rig.headPos) < 900; }

  // ------------------------------------------------------------------ crab tanks
  private home(u: FootUnit, i: number, out: THREE.Vector3) { const [x, z] = HOMES[i]; out.set(x * (z ? 1.22 : 1.5), 0, z * 1.18).applyAxisAngle(UP, u.yaw); out.x += u.pos.x; out.z += u.pos.z; out.y = G.world.floorHeight(out.x, out.z, u.pos.y + 1); return out; }
  private spider(u: FootUnit, dt: number) {
    const t = u.target; u.st -= dt; const D = t ? Math.hypot(t.pos.x - u.pos.x, t.pos.z - u.pos.z) : 0, busy = u.charge > 0;
    if (u.st <= 0 || (u.stuck > 1.2)) { u.st = 3 + R() * 3; u.stuck = 0; if (t) { a.copy(u.pos).sub(t.pos).setY(0).normalize().applyAxisAngle(UP, (R() - 0.5) * 1.5); u.goal.copy(t.pos).addScaledVector(a, (t.kind === 'mech' ? 30 : 15) + R() * 8); } else u.goal.copy(u.anchor).add(a.set(R() * 8 - 4, 0, R() * 8 - 4)); }
    a.copy(u.goal).sub(u.pos); a.y = 0; const l = a.length(), sp = busy || l < 0.6 ? 0 : t && !u.los ? 3 : 2.3; a.multiplyScalar(l > 0.01 ? sp / l : 0); a.y = 0; b.copy(u.pos);
    u.vel.x += (a.x - u.vel.x) * damp(4, dt); u.vel.z += (a.z - u.vel.z) * damp(4, dt); u.vel.y = 0; u.pos.addScaledVector(u.vel, dt); if (sp > 0) G.world.resolve(u.pos, 1.15, 1.6, 0.55); if (sp && b.distanceTo(u.pos) < sp * dt * 0.3) u.stuck += dt;
    this.turn(u, sp > 0 ? Math.atan2(-u.vel.x, -u.vel.z) : t ? this.yawTo(u, t.pos) : u.yaw, 1.3, dt);
    // tripod gait: only one leg group is airborne at a time
    let y = 0, moving = false; const F = u.feet!; for (let i = 0; i < 6; i++) if (F[i].t < 1) moving = true;
    if (!moving) { let worst = 0; for (let i = 0; i < 6; i++) if ((i + (i >> 1)) % 2 === u.group) { const [x, z] = HOMES[i]; c.set(x * (z ? 1.22 : 1.5), 0, z * 1.18).applyAxisAngle(UP, u.yaw); worst = Math.max(worst, Math.hypot(F[i].p.x - u.pos.x - c.x, F[i].p.z - u.pos.z - c.z)); }
      if (worst > 0.28) { for (let i = 0; i < 6; i++) if ((i + (i >> 1)) % 2 === u.group) { const f = F[i]; f.from.copy(f.p); this.home(u, i, f.to).addScaledVector(u.vel, 0.24); f.t = 0; } G.audio.play('servo', { pos: u.pos, size: 5, volume: 0.3, rate: 1.5 + R() * 0.3 }); }
      u.group ^= 1; }
    for (const f of F) { if (f.t < 1) { f.t = Math.min(1, f.t + dt / 0.2); f.p.lerpVectors(f.from, f.to, sm(f.t)); f.p.y += Math.sin(f.t * Math.PI) * 0.34; } y += (f.t < 1 ? f.to.y : f.p.y) / 6; }
    u.pos.y += (y - u.pos.y) * damp(8, dt); u.bob += dt;
    // turret
    if (t) { this.mid(t, b); const lockd = u.charge > 0.95, yw = lockd ? u.aimYaw : this.yawTo(u, b); u.aimYaw += clamp(wrapPi(yw - u.aimYaw), -2.2 * dt, 2.2 * dt); if (!lockd) u.pitch += (clamp(Math.atan2(b.y - u.pos.y - 1.55, D), -0.3, 0.9) - u.pitch) * damp(6, dt); } else u.aimYaw += wrapPi(u.yaw - u.aimYaw) * damp(2, dt);
    u.cool -= dt; if (!t) { u.charge = 0; return; }
    if (!busy && u.cool <= 0 && u.los && D < 75 && Math.abs(wrapPi(this.yawTo(u, t.pos) - u.aimYaw)) < 0.12) { if (this.acquire(u)) { u.charge = 0.001; G.audio.play('lock_on', { pos: u.pos, size: 10 }); } else u.cool = 0.6; }
    if (u.charge > 0) {
      u.charge += dt / 1.25; a.set(0, 0, -1.72).applyAxisAngle(_x, u.pitch).applyAxisAngle(UP, u.aimYaw).add(u.pos); a.y += 1.55; const s = Math.min(1, u.charge);
      b.set(0, 0, -1).applyAxisAngle(_x, u.pitch).applyAxisAngle(UP, u.aimYaw); G.fx.bolt(a, b, 0.12 + s * 0.4, 0.08 + s * 0.3 + R() * 0.05, s > 0.8 ? 0xffc0a0 : 0xff4030); // charge glow and a thin aiming line warn the target
      if (s < 0.98) { c.copy(a).addScaledVector(b, Math.min(D * 0.6, 40)); G.fx.bolt(c, b, Math.min(D * 0.6, 40), 0.008 + 0.008 * s, 0xc02018); }
      if (u.charge >= 1.1) { u.shots = R() < 0.35 || u.bursts++ === 0 ? 0 : 5; this.shoot(u, a, 62, 14, 0.26, 0xff4a30, 0.25); G.audio.play('beam_rifle', { pos: a, size: 16, rate: 1.4 }); this.release(u); u.cool = 2.2 + R() * 1.8; u.vel.addScaledVector(b, -1.5); }
    }
  }

  // ------------------------------------------------------------------ soldiers
  private plan(u: FootUnit) {
    const t = u.target; u.stuck = 0; u.bursts = 0; u.coverLow = false; if (!t) { u.goal.copy(u.anchor).add(a.set(R() * 7 - 3.5, 0, R() * 7 - 3.5)); return; }
    const D = t.pos.distanceTo(u.pos), ideal = clamp(D * 0.75, 13, t.kind === 'mech' ? 45 : 26); let bs = 26, low = false; const W = G.world;
    const free = (x: number, z: number) => { for (const o of this.units) if (o !== u && o.alive && Math.hypot(o.goal.x - x, o.goal.z - z) < 1.3) return false; return true; };
    const tryAt = (x: number, z: number, lo: boolean) => { const dt = Math.hypot(x - t.pos.x, z - t.pos.z), ds = Math.hypot(x - u.pos.x, z - u.pos.z); if (dt < 7 || ds > 24) return; const s = Math.abs(dt - ideal) + ds * 0.45 + R() * 5; if (s < bs && free(x, z)) { bs = s; low = lo; u.goal.set(x, u.pos.y, z); } };
    for (const o of W.colliders) {
      if (!o.enabled) continue; const h = o.max.y - u.pos.y, cx = (o.min.x + o.max.x) / 2, cz = (o.min.z + o.max.z) / 2, hx = (o.max.x - o.min.x) / 2, hz = (o.max.z - o.min.z) / 2; if (h < 0.7 || h > 3.5 || o.min.y > u.pos.y + 0.4 || Math.max(hx, hz) < 0.4 || Math.abs(cx - u.pos.x) > 26 || Math.abs(cz - u.pos.z) > 26) continue;
      a.set(cx - t.pos.x, 0, cz - t.pos.z).normalize(); if (Math.abs(a.x) * hz > Math.abs(a.z) * hx) tryAt(cx + Math.sign(a.x) * (hx + 0.55), cz + (R() - 0.5) * hz * 1.4, h < 1.35); else tryAt(cx + (R() - 0.5) * hx * 1.4, cz + Math.sign(a.z) * (hz + 0.55), h < 1.35);
    }
    if (bs > 25.9 || R() < 0.12) { a.copy(u.pos).sub(t.pos).setY(0).normalize(); b.set(-a.z, 0, a.x); u.goal.copy(t.pos).addScaledVector(a, clamp(D - 4 - R() * 6, 12, ideal + 8)).addScaledVector(b, (R() - 0.5) * 14); if (u.goal.distanceTo(u.pos) > 16) u.goal.sub(u.pos).setLength(16).add(u.pos); low = false; }
    u.coverLow = low;
  }
  private set(u: FootUnit, s: State, t: number) { u.state = s; u.st = t; if (s !== 'fire') this.release(u); if (s === 'move') this.plan(u); }
  private soldier(u: FootUnit, dt: number) {
    const t = u.target; u.st -= dt; u.cool -= dt; u.bob += dt; let sp = 0, kn = 0, aim = 0; const joy = u.team === 'ally' && this.cheerT > 0;
    a.copy(u.goal).sub(u.pos); a.y = 0; const l = a.length();
    if (u.state === 'move') {
      sp = joy ? 0 : t ? 4.3 : 1.9; aim = t && u.los ? 0.25 : 0;
      if (l < 0.35 || u.st < -9 || u.stuck > 0.7) this.set(u, t ? 'hide' : 'idle', t ? 0.3 + R() * 0.7 : 2 + R() * 4);
    } else if (u.state === 'hide') { kn = 1; if (!t) this.set(u, 'idle', 1); else if (u.st <= 0) this.set(u, 'fire', 2.6); }
    else if (u.state === 'fire') {
      kn = u.coverLow ? 0 : u.phase % 2 < 1 ? 1 : 0; aim = 1; if (!t) this.set(u, 'idle', 1);
      else {
        if (u.burst === 0 && u.cool <= 0 && u.los && u.aim > 0.85) { if (this.acquire(u)) { u.burst = 3 + (R() * 3 | 0); u.next = 0.12; u.shots = 0; } else u.cool = 0.4; }
        if (u.burst > 0 && (u.next -= dt) <= 0) {
          u.next = 0.14; a.set(0.09, 0, -0.95).applyAxisAngle(_x, u.pitch).applyAxisAngle(UP, u.yaw).add(u.pos); a.y += lerp(1.5, 1.07, u.kneel); const en = u.team === 'enemy';
          this.shoot(u, a, 88, en ? 5 : 4, 0.055, en ? 0xff7040 : 0x8fe4ff, 0.45); G.audio.play('infantry_fire', { pos: a, size: 9, rate: en ? 0.9 : 1.05 }); if (--u.burst === 0) { this.release(u); u.bursts++; u.cool = 0.9 + R(); if (u.coverLow) this.set(u, 'hide', 0.7 + R()); }
        }
        if (u.state === 'fire' && u.st <= 0 && u.burst === 0) this.set(u, u.los && u.bursts < 2 ? 'hide' : 'move', 0.5); if ((u.state as State) === 'hide' && u.bursts >= 3) this.set(u, 'move', 0);
      }
    } else { kn = u.phase % 2 < 0.8 && !joy ? 1 : 0; if (u.st <= 0) this.set(u, 'move', 0); if (t) this.set(u, 'move', 0); }
    // locomotion
    a.copy(u.goal).sub(u.pos); a.y = 0; if (l > 0.01) a.multiplyScalar(sp * Math.min(1, l * 2) / l); const g = damp(8, dt); u.vel.x += (a.x - u.vel.x) * g; u.vel.z += (a.z - u.vel.z) * g;
    const v = Math.hypot(u.vel.x, u.vel.z); if (v > 0.05) { b.copy(u.pos); u.pos.x += u.vel.x * dt; u.pos.z += u.vel.z * dt; G.world.resolve(u.pos, 0.3, 1.7, 0.5); if (sp && Math.hypot(b.x - u.pos.x, b.z - u.pos.z) < sp * dt * 0.35) u.stuck += dt; else u.stuck = Math.max(0, u.stuck - dt); }
    if (v > 0.05 || this.odd(u)) u.bodyY = G.world.floorHeight(u.pos.x, u.pos.z, u.pos.y + 0.7);
    if (u.pos.y > u.bodyY + 0.02) { u.vel.y -= 9.8 * dt; u.pos.y = Math.max(u.bodyY, u.pos.y + u.vel.y * dt); } else { u.pos.y += (u.bodyY - u.pos.y) * damp(14, dt); u.vel.y = 0; }
    if (t) this.mid(t, b); const face = t && (aim > 0.5 || (u.state === 'hide')) ? this.yawTo(u, b) : v > 0.6 ? Math.atan2(-u.vel.x, -u.vel.z) : !t && u.team === 'ally' && (joy || this.attend) ? this.yawTo(u, G.rig.headPos) : u.yaw; this.turn(u, face, 7, dt);
    if (t && aim) u.pitch += (clamp(Math.atan2(b.y - u.pos.y - 1.4, Math.hypot(b.x - u.pos.x, b.z - u.pos.z)), -0.7, 1.0) - u.pitch) * damp(10, dt); else u.pitch *= 1 - damp(5, dt);
    u.run += (v - u.run) * damp(12, dt); u.phase += dt * Math.PI * Math.max(0.0, u.run) / (0.3 + u.run * 0.15); u.kneel += (kn * (v < 1 ? 1 : 0) - u.kneel) * damp(9, dt); u.aim += (aim - u.aim) * damp(9, dt); u.cheer += ((joy && v < 1 ? 1 : 0) - u.cheer) * damp(6, dt);
  }

  private die(u: FootUnit, dt: number) {
    u.dead += dt; const f = u.type === 'drone' || u.air ? G.world.floorHeight(u.pos.x, u.pos.z, u.pos.y + 1) : u.pos.y;
    if (u.type === 'spider') { u.tiltX += (0.12 - u.tiltX) * damp(3, dt); u.tiltZ += (u.spin * 0.8 - u.tiltZ) * damp(3, dt); u.kneel += (1 - u.kneel) * damp(5, dt); if (u.dead > 7) u.pos.y -= dt * 0.7; if (u.dead > 10) u.gone = true; return; }
    if (u.air) {
      u.vel.y -= 9.8 * dt; u.pos.addScaledVector(u.vel, dt); u.ang += u.spin * dt; if (u.type === 'soldier') { u.spin += Math.sin(Math.min(1.57, u.ang)) * 7 * dt; G.world.resolve(u.pos, 0.3, 0.5, 0.3); }
      else if (R() < 0.7) G.fx.trail(u.pos, 0.35, 0x554a44, 0.9);
      if (u.pos.y <= f + (u.type === 'drone' ? 0.1 : 0)) {
        u.pos.y = f; if (u.type === 'drone') { u.air = false; u.crash = true; u.vel.set(0, 0, 0); G.fx.explosion(u.pos, 0.9); G.fx.debris(u.pos, 0.2, 5, 0x454b2e); G.audio.play('crash', { pos: u.pos, size: 8, volume: 0.6 }); }
        else if (u.vel.y < -3) { u.vel.y *= -0.25; u.vel.x *= 0.5; u.vel.z *= 0.5; } else { u.vel.y = 0; u.vel.multiplyScalar(Math.exp(-5 * dt)); if (u.ang > 1.4 || u.dead > 1.5) { u.air = false; u.spin = 0; G.fx.dust(u.pos, 0.6, 3); G.audio.play('metal_hit', { pos: u.pos, size: 5, volume: 0.4, rate: 0.7 }); } }
      }
    } else if (u.type === 'soldier') { const goal = Math.PI / 2 + Math.PI * 2 * Math.round((u.ang - Math.PI / 2) / (Math.PI * 2)); u.spin += (goal - u.ang) * 160 * dt; u.spin *= Math.exp(-11 * dt); u.ang += u.spin * dt; u.pos.addScaledVector(u.vel, dt); u.vel.multiplyScalar(Math.exp(-6 * dt)); u.vel.y = 0; }
    if (u.dead > 5) u.pos.y -= dt * 0.35; if (u.dead > 6.4) u.gone = true;
  }

  // ------------------------------------------------------------------ drawing
  private draw() {
    const h = G.rig.headPos, f = G.rig.headFwd; for (const u of this.units) {
      if (u.far) continue; const dx = u.pos.x - h.x, dz = u.pos.z - h.z; if (!G.quality.shadows && dx * f.x + dz * f.z < -8 && f.y > -0.7 && f.y < 0.7) continue; // behind the viewer
      if (u.type === 'drone') this.drawDrone(u); else if (u.type === 'spider') this.drawSpider(u); else this.drawSoldier(u);
    }
    for (const s of [this.sol, this.dro, this.spi]) for (const key in s) (s as any)[key].flush();
  }
  private drawDrone(u: FootUnit) {
    if (u.alive) q.setFromEuler(eu.set(u.tiltX + clamp(u.pitch * 0.35, -0.3, 0.3), u.yaw, u.tiltZ, 'YXZ')); else { q.setFromAxisAngle(u.axis, u.crash ? 0.5 : u.ang * 0.45).multiply(q2.setFromAxisAngle(UP, u.yaw + u.ang)); }
    eu.order = 'XYZ'; mU.compose(a.copy(u.pos).setY(u.pos.y + 0.27), q, ONE); this.dro.body.push(mU, 0, u.flash);
    for (let i = 0; i < 4; i++) { const x = i & 1 ? 0.52 : -0.52, z = i & 2 ? 0.42 : -0.42; m.makeRotationY(u.alive ? (G.time * 47 + i) * (i & 1 ? 1 : -1) : i).setPosition(x, 0.155, z); this.dro.rotor.push(m.premultiply(mU), 0, u.flash); }
  }
  private drawSpider(u: FootUnit) {
    const dn = u.alive ? 0 : u.kneel, H = 0.92 - 0.62 * dn + Math.sin(u.bob * 2.2) * 0.02; q.setFromEuler(eu.set(u.tiltX - u.recoil * 0.06, u.yaw, u.tiltZ, 'YXZ')); eu.order = 'XYZ'; mU.compose(a.set(u.pos.x, u.pos.y + H + u.drop, u.pos.z), q, ONE); this.spi.body.push(mU, dn ? 0 : 0, u.flash);
    q2.setFromEuler(eu.set(u.alive ? u.pitch : -0.25, u.aimYaw - u.yaw, 0, 'YXZ')); eu.order = 'XYZ'; m.compose(a.set(0, 0.34, 0.05 + u.recoil * 0.12), q2, ONE).premultiply(mU); this.spi.turret.push(m, 0, u.flash);
    for (let i = 0; i < 6; i++) {
      const [x, z] = HOMES[i]; a.set(x * SP.hipX, 0, z * 0.62).applyMatrix4(mU); b.copy(u.feet![i].p); b.y += u.drop; if (dn) { b.x += (b.x - u.pos.x) * 0.25 * dn; b.z += (b.z - u.pos.z) * 0.25 * dn; b.y += Math.min(0, u.pos.y - b.y); }
      fr.set(b.x - u.pos.x, 0, b.z - u.pos.z).normalize(); c.copy(fr).multiplyScalar(0.45).setY(1); ik2(a, b, SP.femur, SP.tibia, c, k, e); this.spi.femur.push(limb(m, a, k, c), 0, u.flash); fr.y = 0.5; this.spi.tibia.push(limb(m, k, e, fr), 0, u.flash);
    }
  }
  private drawSoldier(u: FootUnit) {
    const s = this.sol, P = u.team === 'ally' ? 0 : 1, fl = u.flash, run = clamp(u.run / 4, 0, 1), dead = u.alive ? 0 : sm(u.dead * 2.2), K = u.kneel * (1 - dead) + (dead ? Math.sin(Math.min(1, u.dead * 2) * Math.PI) * 0.5 : 0), ph = u.phase, C = u.cheer * (1 - dead), A = u.aim * (1 - dead) * (1 - C);
    const hop = C * Math.abs(Math.sin(u.bob * 6)) * 0.22, br = Math.sin(u.bob * 1.8) * 0.006, hip = lerp(0.935, 0.5, K) - run * 0.05 + run * Math.abs(Math.sin(ph)) * 0.07 + hop;
    // root, tumbling about the feet when dead
    q.setFromAxisAngle(UP, u.yaw); a.copy(u.pos); if (!u.alive) { q.premultiply(q2.setFromAxisAngle(u.axis, u.ang)); const lie = Math.abs(Math.sin(u.ang)); a.y += 0.13 * lie + (u.air ? 0.9 * (1 - Math.cos(u.ang)) * 0.5 : 0); } mU.compose(a, q, ONE);
    // pelvis + torso
    const tw = run * Math.sin(ph) * 0.14, lean = -(run * 0.3 + K * 0.1 + A * 0.06) + dead * 0.25 + C * 0.1, blade = -0.45 * A;
    m.makeRotationFromEuler(eu.set(lean * 0.4, tw * -0.7 + blade * 0.4, 0)).setPosition(0, hip, 0); s.pelvis.push(m.premultiply(mU), P, fl);
    mT.makeRotationFromEuler(eu.set(lean + u.pitch * 0.3 * A, tw + blade, 0)).setPosition(0, hip + 0.07 + br, 0);
    s.torso.push(m.multiplyMatrices(mU, mT), P, fl);
    a.set(0, S.neckY, -0.01).applyMatrix4(mT); m.makeRotationFromEuler(eu.set(u.pitch * 0.8 * A - run * 0.05 + dead * 0.4, A ? 0 : Math.sin(u.bob * 0.7) * 0.35 * (1 - run), A * -0.12)).setPosition(a); s.head.push(m.premultiply(mU), P, fl);
    // rifle: ready -> aim -> cheer
    b.set(0.07, 0.2 + br, -0.27).applyMatrix4(mT); c.set(0.09, hip + 0.07 + 0.385, -0.33 - run * 0.05 + u.recoil * 0.035); c.y += u.pitch * 0.12; b.lerp(c, sm(A)); c.set(0.34, hip + 0.98 + Math.sin(u.bob * 6) * 0.05, -0.08); b.lerp(c, C); c.set(0.42, hip + 0.25, -0.4); b.lerp(c, dead);
    q.copy(this.gq[0]); q.slerp(q2.setFromAxisAngle(_x, u.pitch + u.recoil * 0.03), sm(A)); q.slerp(this.gq[1], C); if (dead) q.slerp(q2.setFromEuler(eu.set(1.2, 0.5, 1.5)), dead); mG.compose(b, q, ONE); s.gun.push(m.multiplyMatrices(mU, mG), P, fl);
    // arms
    for (const i of [1, -1]) {
      a.set(i * S.shoulderX, S.shoulderY, 0).applyMatrix4(mT); if (i > 0) b.set(0, 0, 0.02).applyMatrix4(mG); else { b.copy(GUN_FORE).applyMatrix4(mG); c.set(-0.3, hip + 1.0 + Math.sin(u.bob * 6 + 1) * 0.08, -0.05); b.lerp(c, C); c.set(-0.5, hip + 0.55, -0.15); b.lerp(c, dead); }
      c.set(i * lerp(0.55, 0.9, A * (i > 0 ? 1 : 0)), -1, 0.35); ik2(a, b, S.upper, S.fore, c, k, e); c.set(0, 0.2, -1); this.push2(s.upper, a, k, c, P, fl); this.push2(s.fore, k, e, c, P, fl);
    }
    // legs
    const sy = Math.sin(u.yaw), cy = Math.cos(u.yaw), vl = Math.hypot(u.vel.x, u.vel.z), ux = vl > 0.2 ? (u.vel.x * cy - u.vel.z * sy) / vl : 0, uz = vl > 0.2 ? (u.vel.x * sy + u.vel.z * cy) / vl : -1, amp = u.alive ? 0.3 * Math.min(1, u.run) + u.run * 0.045 : 0;
    for (const i of [1, -1]) {
      const p = ph + (i > 0 ? 0 : Math.PI), sw = Math.sin(p) * amp, lift = Math.max(0, Math.cos(p)) * (0.05 + run * 0.24) * Math.min(1, u.run); a.set(i * S.hipX, hip - 0.04, 0);
      b.set(i * (0.12 + 0.04 * A) + ux * sw, 0.05 + lift + hop, uz * sw + (i > 0 ? 0.13 : -0.13) * A * (1 - run)); if (K) { c.set(i * 0.13, i > 0 ? 0.09 : 0.05, i > 0 ? 0.42 : -0.3); b.lerp(c, K); } if (dead) { c.set(i * 0.24, 0.08, i > 0 ? -0.16 : 0.1); b.lerp(c, dead); }
      c.set(i * 0.12, 0, -1); if (K && i > 0) c.set(0.1, -0.55 * K, -1); ik2(a, b, S.thigh, S.shin, c, k, e); fr.set(i * 0.12, 0, -1); this.push2(s.thigh, a, k, fr, P, fl); if (K && i > 0) fr.y = -0.7 * K; this.push2(s.shin, k, e, fr, P, fl);
    }
  }
  private push2(bt: { push(m: THREE.Matrix4, p: number, f: number): void }, from: THREE.Vector3, to: THREE.Vector3, front: THREE.Vector3, P: number, fl: number) { limb(m, from, to, front).premultiply(mU); bt.push(m, P, fl); }
}
const _x = new THREE.Vector3(1, 0, 0);

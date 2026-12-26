import * as THREE from 'three';
import { G } from './G';
import type { CombatAPI, FireOpts, Target, Team } from './types';
interface P extends FireOpts { pos: THREE.Vector3; d: THREE.Vector3; t: number; sp: number }
const v = new THREE.Vector3(), w = new THREE.Vector3(), n = new THREE.Vector3();
const COL = { bullet: 0xffd070, beam: 0xff6ad5, missile: 0xffa050, rocket: 0xffa050, grenade: 0x80ff80 };

export class Combat implements CombatAPI {
  targets: Target[] = []; onKill: CombatAPI['onKill'] = []; player!: Target;
  private live: P[] = []; private pool: P[] = [];
  add(t: Target) { if (!this.targets.includes(t)) this.targets.push(t); }
  remove(t: Target) { const i = this.targets.indexOf(t); if (i >= 0) this.targets.splice(i, 1); }
  clear() { this.pool.push(...this.live); this.live.length = 0; }
  fire(o: FireOpts) {
    if (this.live.length > 260) return;
    const p = this.pool.pop() ?? ({ pos: new THREE.Vector3(), d: new THREE.Vector3() } as P);
    p.color = p.splash = p.homing = p.turnRate = p.source = p.gravity = p.life = undefined;
    const { pos, d } = p; Object.assign(p, o); p.pos = pos; p.d = d;
    pos.copy(o.origin); d.copy(o.dir).normalize(); p.t = 0; p.sp = o.speed; this.live.push(p);
  }
  /** ray vs vertical capsule approximated by cylinder + pad. returns t or -1 */
  private hitT(t: Target, o: THREE.Vector3, d: THREE.Vector3, max: number, pad: number) {
    const r = t.radius + pad, ox = o.x - t.pos.x, oz = o.z - t.pos.z;
    const a = d.x * d.x + d.z * d.z, b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r;
    let tt: number;
    if (c <= 0) tt = 0; else { if (a < 1e-8) return -1; const q = b * b - a * c; if (q < 0) return -1; tt = (-b - Math.sqrt(q)) / a; }
    if (tt < 0 || tt > max) return -1;
    const y = o.y + d.y * tt, lo = t.pos.y - pad, hi = t.pos.y + t.height + pad;
    if (y < lo || y > hi) {
      if (Math.abs(d.y) < 1e-6) return -1;
      const ty = ((y < lo ? lo : hi) - o.y) / d.y; if (ty < tt || ty > max) return -1;
      const x = ox + d.x * ty, z = oz + d.z * ty; return x * x + z * z <= r * r ? ty : -1;
    }
    return tt;
  }
  rayTarget(o: THREE.Vector3, d: THREE.Vector3, max: number, ignore: Team, pad = 0) {
    let best: Target | null = null, bt = max;
    for (const t of this.targets) { if (!t.alive || t.team === ignore) continue; const h = this.hitT(t, o, d, bt, pad); if (h >= 0 && h < bt) { bt = h; best = t; } }
    return best ? { target: best, t: bt } : null;
  }
  nearest(pos: THREE.Vector3, team: Team, max: number, kind?: Target['kind']) {
    let b: Target | null = null, m = max * max;
    for (const t of this.targets) if (t.alive && t.team === team && (!kind || t.kind === kind)) { const q = t.pos.distanceToSquared(pos); if (q < m) { m = q; b = t; } }
    return b;
  }
  hurt(t: Target, dmg: number, at: THREE.Vector3, dir: THREE.Vector3, src?: Target | null) {
    if (!t.alive) return; t.takeDamage(dmg, at, dir, src); if (!t.alive) for (const f of this.onKill) f(t, src);
  }
  splash(pos: THREE.Vector3, r: number, dmg: number, team: Team, src?: Target | null) {
    for (const t of [...this.targets]) {
      if (!t.alive || t.team === team) continue;
      const cy = THREE.MathUtils.clamp(pos.y, t.pos.y, t.pos.y + t.height);
      const d = Math.max(0, Math.hypot(pos.x - t.pos.x, pos.y - cy, pos.z - t.pos.z) - t.radius);
      if (d < r) { w.set(t.pos.x - pos.x, 0.3, t.pos.z - pos.z).normalize(); this.hurt(t, dmg * (1 - 0.7 * d / r), pos, w, src); }
    }
    G.world.damageAt(pos, r, dmg);
  }
  update(dt: number) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i]; p.t += dt;
      const heavy = p.kind === 'missile' || p.kind === 'rocket';
      if (p.homing?.alive && p.t > 0.25) {
        v.copy(p.homing.pos); v.y += p.homing.height * 0.6; v.sub(p.pos).normalize();
        const k = Math.min(1, (p.turnRate ?? 3) * dt / Math.max(0.01, p.d.angleTo(v))); p.d.lerp(v, k).normalize();
      }
      if (p.gravity) { v.copy(p.d).multiplyScalar(p.sp); v.y -= p.gravity * dt; p.sp = v.length(); p.d.copy(v).divideScalar(p.sp || 1); }
      const step = p.sp * dt, th = this.rayTarget(p.pos, p.d, step + 0.01, p.team, p.size), gh = G.world.raycast(p.pos, p.d, step + p.size);
      let end = p.t > (p.life ?? 4), hit = false; n.set(0, 1, 0);
      if (th && (!gh || th.t <= gh.t)) { hit = true; w.copy(p.pos).addScaledVector(p.d, th.t); if (!p.splash) this.hurt(th.target, p.damage, w.clone(), p.d.clone(), p.source); else this.hurt(th.target, p.damage * 0.5, w.clone(), p.d.clone(), p.source); n.copy(p.d).negate(); }
      else if (gh) { hit = true; w.copy(gh.point); n.copy(gh.normal); if (gh.kind === 'building' && p.damage >= 20 && !p.splash) G.world.damageAt(w.clone(), Math.max(1, p.size * 3), p.damage, p.d); }
      if (hit) {
        const at = w.clone();
        if (p.splash) { this.splash(at, p.splash, p.damage, p.team, p.source); G.fx.explosion(at, p.splash * 0.7); G.audio.play(p.splash > 6 ? 'explosion_big' : 'explosion', { pos: at, size: p.splash * 6 }); G.shake(Math.min(0.5, p.splash * 0.04), at); }
        else if (p.size > 0.3) { G.fx.explosion(at, p.size * 3.5); G.fx.sparks(at, n, 12, p.size * 1.5, p.color ?? COL[p.kind]); G.audio.play('beam_hit', { pos: at, size: 40 }); }
        else G.fx.sparks(at, n, 4, 0.25, p.color ?? COL[p.kind]);
        end = true;
      } else {
        p.pos.addScaledVector(p.d, step);
        const c = p.color ?? COL[p.kind];
        if (heavy) { G.fx.bolt(p.pos, p.d, p.size * 5, p.size, 0xd8dde4); G.fx.trail(p.pos, p.size * 1.6, c, 0.9); }
        else if (p.kind === 'grenade') { G.fx.bolt(p.pos, p.d, 0.14, 0.14, c); G.fx.trail(p.pos, 0.08, c, 0.3); }
        else G.fx.bolt(p.pos, p.d, p.kind === 'beam' ? Math.max(3, p.size * 9) : Math.max(1.2, p.sp * 0.012), p.size, c);
        if (end && p.splash) { G.fx.explosion(p.pos, p.splash * 0.7); this.splash(p.pos.clone(), p.splash, p.damage, p.team, p.source); }
      }
      if (end) { this.live[i] = this.live[this.live.length - 1]; this.live.pop(); this.pool.push(p); }
    }
  }
}

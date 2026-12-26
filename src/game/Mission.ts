import * as THREE from 'three';
import { G } from '../core/G';
import { CAR_START, HANGAR, HELIPAD, HERO_MECH, PLAYER_START, RIVER, roadLine } from '../core/layout';
import type { ModeName, Target } from '../core/types';
import { MechUnit, type MechPalette } from '../mech/MechUnit';
import type { Game } from './Game';
import { Route } from './Route';
import { isOrbit, type OrbitPhase } from './Orbit';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Step = 'foot' | 'car' | 'run' | 'hangar' | 'lift' | 'boot' | 'launch' | 'battle' | 'free' | 'orbit';
/** Linear story with free vehicle choice; every trigger is position based so walking/driving/flying all work. */
export class Mission {
  step: Step = 'foot'; units: MechUnit[] = []; private done = new Set<string>(); private t = 0; private timers: { t: number; f: () => void }[] = []; private shell = 2; wave = 0; private nextWave = 0; private boss: MechUnit | null = null; private ambience: any;
  private route = new Route(); private feet: { p: THREE.Vector3; r: number }[] = [];
  constructor(private g: Game) { g.car.obstacles = () => { let n = 0; for (const u of this.units) if (u.alive && u.pos.distanceToSquared(g.car.pos) < 900) for (const f of [u.model.footL, u.model.footR]) { const o = this.feet[n++] ??= { p: V(0, 0, 0), r: 1.7 }; f.getWorldPosition(o.p); } this.feet.length = n; return this.feet; }; }
  private once(k: string) { if (this.done.has(k)) return false; this.done.add(k); return true; }
  /** is q between a and b metres away and within `deg` of where the player looks? Spoken hints wait for this */
  private sees(q: { x: number; z: number }, a: number, b: number, deg: number) { const p = this.g.playerPos(), f = G.rig.headFwd, x = q.x - p.x, z = q.z - p.z, d = Math.hypot(x, z); return d > a && d < b && x * f.x + z * f.z > Math.cos(deg / 57.3) * d * Math.hypot(f.x, f.z); }
  after(t: number, f: () => void) { this.timers.push({ t, f }); }
  spawn(palette: MechPalette, team: 'ally' | 'enemy', p: THREE.Vector3, yaw = 0, hp?: number, skill?: number) { p.y = G.world.floorHeight(p.x, p.z, 5); const u = new MechUnit({ palette, team, pos: p, yaw, hp, skill }); this.units.push(u); return u; }
  /** a mech that arrives while the player is looking: it falls from the sky */
  private drop(palette: MechPalette, team: 'ally' | 'enemy', p: THREE.Vector3, yaw = 0, delay = 0, hp?: number, skill?: number) { return this.spawn(palette, team, p, yaw, hp, skill).drop(delay); }
  clear() { for (const u of this.units) u.dispose(); this.units = []; this.timers = []; this.g.enemies.clear(); this.boss = null; this.route.hide(); }
  start(step: Step | OrbitPhase) {
    this.clear(); this.done.clear(); this.t = 0; this.step = isOrbit(step) ? 'orbit' : step; this.wave = 0; const g = this.g; this.ambience ??= G.audio.loop('city_war_ambience', { volume: 0.5 });
    if (isOrbit(step)) { g.orbit.start(step); return; }
    if (step === 'foot') {
      g.goFoot(PLAYER_START, 0); G.audio.music('tension'); g.ui.objective('Reach Unit Zero'); this.after(1.2, () => G.audio.voice('intro1')); this.after(1.4, () => G.audio.voice('intro2')); 
      this.spawn('ally', 'ally', V(-26, 0, 40), Math.PI, 1600); this.spawn('grunt', 'enemy', V(78, 0, -30), 0, 1600);
      for (const [x, z] of [[21, 190], [31, 187], [20.5, 172]]) g.enemies.spawnSoldier(V(x, 0, z), 'ally');
    } else if (step === 'car') { g.goFoot(V(CAR_START.x - 3, 0, CAR_START.z + 6), -0.4); ['drones', 'stomp', 'spider', 'collapse', 'heli'].forEach(k => this.done.add(k)); this.spawn('ally', 'ally', V(-78, 0, 0), Math.PI, 1600); }
    else if (step === 'run') { g.goFoot(V(-17, 0, RIVER.z0 - 12), -0.75); this.run(); }
    else if (step === 'hangar') { g.goFoot(V(HANGAR.x, 0, HANGAR.z + 40), 0); G.audio.music('hangar'); ['drones', 'stomp', 'spider', 'collapse', 'heli', 'car', 'legs'].forEach(k => this.done.add(k)); }
    else if (step === 'battle') { this.step = 'battle'; g.hangar.setGantry(1); g.hangar.doorOpen = 1; g.boardMech(true); this.battle(); }
  }
  skipEarly() { EARLY.forEach(k => this.done.add(k)); this.route.hide(); }
  /** thrown out of the car or shot out of the sky: the rest of the way is on foot, under fire */
  run(how?: 'mine' | 'sam') {
    const g = this.g; this.step = 'run'; this.skipEarly(); G.audio.music('foot'); this.shell = 1.6; g.ui.objective('Run to the hangar'); if (how) this.after(0.5, () => G.audio.voice(how === 'mine' ? 'mine_hit' : 'shot_down')); this.after(how ? 5.5 : 1, () => { if (this.step === 'run') G.audio.voice('run'); });
    for (const [x, z] of [[8, -262], [44, -258]]) g.enemies.spawnDrone(V(x, 70, z)); for (const x of [18, 34]) g.enemies.spawnSoldier(V(x, 0, -322), 'ally');
  }
  /** cockpit finished booting */
  ready() {
    if (this.step !== 'boot') { this.g.mech.arm(); return; } this.step = 'launch'; const h = this.g.hangar; h.setGantry(1); G.audio.play('clamp_release'); G.audio.play('alarm_short'); this.after(1, () => { h.doorOpen = 1; G.audio.play('metal_groan'); }); this.after(1.5, () => G.audio.voice('launch'));
    this.after(4.5, () => { this.g.mech.arm(); G.audio.music('mech'); G.audio.play('catapult'); this.g.ui.objective(G.input.vr ? 'Launch - walk out (hold right stick to recentre)' : 'Launch - walk out'); });
  }
  private battle() { this.step = 'battle'; G.audio.music('mech'); G.audio.voice('mech_intro'); this.g.ui.objective('Destroy the enemy mechs'); this.drop('ally', 'ally', V(78, 0, -234), 0, 5); this.nextWave = 0; this.wave = 0; this.waveUp(); }
  private waveUp() {
    this.wave++; const w = this.wave; if (w === 1) { this.drop('grunt', 'enemy', V(26, 0, -150), Math.PI, 1.2); this.drop('grunt', 'enemy', V(-78, 0, -130), Math.PI, 2.1); this.drop('grunt', 'enemy', V(130, 0, -120), Math.PI, 2.8); }
    else if (w === 2) { G.audio.voice('wave2'); this.after(4, () => G.audio.voice('missiles')); this.drop('grunt', 'enemy', V(-26, 0, -60), Math.PI, .4); this.drop('heavy', 'enemy', V(78, 0, -50), Math.PI, 1.3); this.drop('grunt', 'enemy', V(-130, 0, -100), Math.PI, 2); for (let i = 0; i < 6; i++) this.g.enemies.spawnDrone(V(-40 + i * 24, 85 + i * 6, -210)); }
    else if (w === 3) { G.audio.voice('boss'); G.audio.music('boss'); this.g.ui.objective('Defeat the crimson ace'); this.boss = this.drop('ace', 'enemy', V(26, 0, -40), Math.PI, 1.5, undefined, 1); }
    else if (w === 4) { this.step = 'free'; G.audio.music('victory'); G.audio.voice('win'); this.g.ui.objective('City secured'); this.after(11, () => { if (this.step === 'free') this.g.orbit.start('call'); }); this.nextWave = 45; }
  }
  private freeWave() { const p = this.g.playerPos(), n = 1 + (Math.random() * 2 | 0); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, x = p.x + Math.cos(a) * 170, z = p.z + Math.sin(a) * 170, road = roadLine(THREE.MathUtils.clamp(Math.round((x + 234) / 52), 0, 9)); this.drop(Math.random() < 0.25 ? 'heavy' : 'grunt', 'enemy', V(Math.abs(z) < 234 ? road : THREE.MathUtils.clamp(x, -400, 400), 0, THREE.MathUtils.clamp(z, -234, 400)), a, i * 0.9); } /* lands in a street, not on a roof */ if (G.mode === 'mech') G.audio.music('mech'); this.nextWave = 60; }
  onDeath() { G.audio.voice('dead'); }
  modeChanged(m: ModeName) { if (m === 'car' && this.once('car_go')) { G.audio.voice('car_go'); G.audio.music('drive'); this.g.ui.objective('Follow the arrows to the red bridge'); this.after(9, () => { if (G.mode === 'car' && this.step !== 'run') G.audio.voice('car_route'); }); } if (m === 'heli') G.audio.music('drive'); if (m === 'mech' && this.step === 'lift') { this.step = 'boot'; G.audio.music('boot'); G.audio.voice('cockpit'); } }
  update(dt: number) {
    if (this.step === 'orbit') this.g.orbit.update(dt);
    this.t += dt; for (const x of [...this.timers]) if (this.timers.includes(x) && (x.t -= dt) <= 0) { this.timers.splice(this.timers.indexOf(x), 1); x.f(); } // a restart inside f() empties the list
    for (let i = this.units.length - 1; i >= 0; i--) { const u = this.units[i]; u.update(dt); if (!u.alive && ((u as any)._gone = ((u as any)._gone ?? 0) + dt) > 9) { u.dispose(); this.units.splice(i, 1); } }
    const g = this.g, p = g.playerPos(), foes = this.units.filter(u => u.alive && u.team === 'enemy').length, near = Math.abs(p.x - 26) < 60, m = G.mode; const E = g.enemies;
    if (this.step === 'foot' || this.step === 'car') {
      if (m !== 'heli') {
      if (near && p.z < 187 && this.once('drones')) { const ds = [V(22, 62, 158), V(32, 70, 150), V(26, 80, 145)].map(v => E.spawnDrone(v)); G.audio.voice('foot_drones', { max: 20, when: () => ds.some(d => d?.alive && this.sees(d.pos, 0, 70, 45)) }); G.audio.music('foot'); }
      if (near && p.z < 172 && this.once('stomp')) { const u = this.drop('grunt', 'enemy', V(70, 0, 130), Math.PI / 2, 0, 1500); u.order = { goto: V(-60, 0, 130) }; G.audio.voice('look_up', { max: 25, when: () => u.alive && this.sees(u.pos, 0, 42, 55) }); this.after(19, () => { u.order = null; }); }
      if (near && p.z < 152 && this.once('spider')) { E.dropSpider(V(26, 0, 112)); E.spawnSoldier(V(8, 0, 127), 'enemy'); E.spawnSoldier(V(4, 0, 132), 'enemy'); /* they run in from behind the corner */ E.spawnSoldier(V(21, 0, 160), 'ally'); }
      if (near && p.z < 152 && this.once('collapse')) { // it falls as the line begins: the corner house across the junction, or the tall one further on for those who ran ahead of the radio
        const spots = [{ x: 10, z: 104, at: V(11, 13, 123), min: 136, r: 75, dir: V(0, 0, 1) }, { x: 0, z: 52, at: V(17, 16, 58), min: 95, r: 85, dir: V(1, 0, 0) }]; let hit = spots[0];
        const ok = (o: typeof hit) => { const z = g.playerPos().z; return z > o.min && z < o.min + 40 && this.sees(o.at, 14, o.r, 38) && G.world.buildings.some(b => b.standing && b.min.x < o.x && b.max.x > o.x && b.min.z < o.z && b.max.z > o.z); };
        G.audio.voice('collapse', { max: 60, when: () => { const o = G.mode !== 'heli' && this.step !== 'run' && spots.find(ok); if (o) hit = o; return !!o; }, start: () => { G.fx.explosion(hit.at, 9); G.audio.play('explosion_huge', { pos: hit.at, size: 60 }); G.world.collapseNear(hit.x, hit.z, 1, hit.dir); } });
      }
      }
      if (this.t > 26 && m === 'foot' && this.once('heli')) G.audio.voice('heli');
      if (m === 'foot' && near && p.z < 128 && this.once('car')) G.audio.voice('car');
      const rx = roadLine(Math.round((p.x + 234) / 52)); if (m !== 'foot' && (m === 'heli' ? p.z < 70 : p.z < -40 && p.z > -130 && Math.abs(p.x - rx) < 7) && this.once('legs')) { const u = this.drop('heavy', 'enemy', V(rx, 0, Math.max(-222, p.z - 185)), Math.PI, 0, 2400); u.order = { goto: V(rx, 0, p.z + 90) }; if (m === 'car') G.audio.voice('car_step', { max: 14, when: () => G.mode === 'car' && u.alive && !u.arriving && Math.abs(u.pos.x - g.car.pos.x) < 12 && this.sees(u.pos, 35, 85, 40) }); this.after(18, () => { u.order = null; }); }
      if (m === 'car' && g.car.speed > 8 && (this.shell -= dt) < 0 && p.z > -240) { this.shell = 1.1 + Math.random() * 1.6; const s = Math.random() < 0.5 ? -1 : 1, sn = Math.sin(g.car.yaw), cs = Math.cos(g.car.yaw), f = 35 + Math.random() * 30, o = s * (9 + Math.random() * 6), at = V(p.x - sn * f + cs * o, 0, p.z - cs * f - sn * o); G.fx.beam(V(at.x + s * 60, 160, at.z - 40), at, 1.2, 0xff6ad5, 0.18); G.fx.explosion(at, 7); G.audio.play('explosion_big', { pos: at, size: 30 }); G.shake(0.25, at); at.y = 6; G.world.damageAt(at, 12, 300, V(-s * cs, 0, s * sn)); }
      if (m === 'car' && p.z < -70 && p.z > -100 && Math.abs(p.x - rx) < 7 && this.once('fall2')) G.world.collapseNear(rx - 26, -104, 34, V(1, 0, -0.4));
      if (m === 'car' && g.car.flooded && this.once('flood')) { G.audio.voice('flooded'); g.ui.objective(`Press ${G.input.vr ? 'A' : 'E'} to get out`); }
      if (Math.hypot(p.x - HANGAR.x, p.z - (HANGAR.z + 25)) < 26) { this.step = 'hangar'; }
      g.ui.waypoint = this.wp.copy(m === 'foot' && !this.done.has('car_go') ? CAR_START : HANGAR); this.wp.y = m === 'foot' && !this.done.has('car_go') ? 2.6 : 20; if (m !== 'foot' || this.done.has('car_go')) this.wp.z += 25;
      const c = m === 'car' ? this.route.update(p, dt) : null; if (c) g.ui.waypoint = this.wp.copy(c); else this.route.hide();
      if (m === 'foot' && !g.foot.ride && this.step !== 'hangar' && p.z < RIVER.z1 - 2) this.run();
    } else if (this.step === 'run') {
      g.ui.waypoint = this.wp.set(HANGAR.x, 5, HANGAR.z + 25); if (Math.hypot(p.x - HANGAR.x, p.z - (HANGAR.z + 25)) < 14) this.step = 'hangar';
      if ((this.shell -= dt) < 0) { this.shell = 1.3 + Math.random() * 1.5; const a = Math.random() * 6.28, at = V(p.x + Math.cos(a) * 16, 0, Math.max(p.z + 11 + Math.random() * 14, -312)); at.y = G.world.groundHeight(at.x, at.z); G.fx.beam(V(at.x + 40, 150, at.z + 90), at, 1.2, 0xff6ad5, 0.18); G.fx.explosion(at, 5); G.audio.play('explosion_big', { pos: at, size: 30 }); G.shake(0.2, at); }
    } else if (this.step === 'hangar') { if (this.once('hv')) { G.audio.voice('hangar'); G.audio.music('hangar'); g.ui.objective('Ride the lift'); if (this.units.length > 2) this.units.splice(2).forEach(u => u.dispose()); } g.ui.waypoint = null; if (g.hangar.liftY > 8 && this.once('climb')) { this.step = 'lift'; G.audio.voice('climb'); g.ui.objective(`Ladder: press ${G.input.vr ? 'A' : 'E'} to climb`); } if (this.step === 'hangar' && m === 'foot') g.ui.waypoint = this.wp.copy(g.hangar.liftFloor).setY(g.hangar.liftFloor.y + 1.2); }
    else if (this.step === 'lift') { const l = g.hangar.ladder; g.ui.waypoint = m !== 'foot' || g.mech.booted ? null : p.y > l.yTop - 0.4 ? g.mech.model.hatchPoint.getWorldPosition(this.wp) : p.y > l.yBottom - 1 ? this.wp.set(l.x, l.yBottom + 1.9, l.z) : this.wp.copy(g.hangar.liftFloor).setY(g.hangar.liftFloor.y + 1.2); if (p.y > l.yTop - 0.4 && this.once('atHatch')) g.ui.objective(`Press ${G.input.vr ? 'A' : 'E'} to enter the cockpit`); }
    else if (this.step === 'launch') { g.ui.waypoint = this.wp.set(26, 12, -300); if (p.z > -322 && m === 'mech') { g.ui.waypoint = null; this.battle(); } }
    else if (this.step === 'battle') { g.ui.waypoint = null; if (foes === 0) { this.nextWave += dt; if (this.nextWave > 3.5) { this.nextWave = 0; this.waveUp(); } } if (m === 'mech' && g.mech.body.hp < g.mech.body.maxHp * 0.3 && this.once('low' + this.wave)) G.audio.voice('low_hp'); }
    else if (this.step === 'free') { if (foes === 0 && (this.nextWave -= dt) < 0) this.freeWave(); }
    this.ambience?.set({ volume: this.step === 'orbit' && this.g.orbit.inSpace ? 0 : this.step === 'boot' ? 0.12 : this.step === 'hangar' || this.step === 'lift' ? 0.25 : 0.5 });
  }
  private wp = new THREE.Vector3();
  boarded() { if (this.step === 'hangar') this.step = 'lift'; }
}
const EARLY = ['drones', 'stomp', 'spider', 'collapse', 'heli', 'car', 'legs', 'fall2', 'car_go'];
export { HELIPAD, HERO_MECH }; export type { Target };

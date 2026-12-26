import * as THREE from 'three';
import { G } from '../core/G';
import { BRIDGE_X, HANGAR, RIVER } from '../core/layout';
import { GB } from '../core/geo';
import { glowVC, toonVC } from '../core/materials';
import { clamp } from '../core/rng';
import type { LoopHandle } from '../core/types';
import type { Game } from './Game';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), v = V(), v2 = V(), Y = V(0, 1, 0), MINE_Z = -262;
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** The river is where the ride ends: a mine row on the bridge for cars, a missile for the tiltrotor. Either way the last stretch is on foot. */
export class Traps {
  private lamps: THREE.Mesh; private mines: THREE.Mesh; private chute: THREE.Mesh; private rocket: THREE.Mesh; private blown = false; private blink = 0; private beep = 0;
  private lockT = -1; private from = V(); private pos = V(); private last = V(); private fold = 0; private wind: LoopHandle | null = null; private slow = 0;
  constructor(private g: Game) {
    const b = new GB(), l = new GB(); for (let i = 0; i < 4; i++) { const x = BRIDGE_X - 4.2 + i * 2.8, z = MINE_Z + (i % 2 ? .9 : -.5); b.cyl(.42, .5, .16, 0x3c4038, [x, .1, z], undefined, 12).cyl(.2, .24, .12, 0x23252b, [x, .22, z], undefined, 10); for (let k = 0; k < 4; k++) b.box(.12, .1, .3, 0xe0a52a, [x + Math.cos(k * 1.571) * .4, .16, z + Math.sin(k * 1.571) * .4], [0, -k * 1.571, 0]); l.sphere(.13, 0xff2a1c, [x, .33, z], undefined, 8); }
    this.mines = new THREE.Mesh(b.build(), toonVC()); this.lamps = new THREE.Mesh(l.build(), glowVC()); this.mines.name = 'mines';
    // parachute, origin at the harness
    const c = new GB(), N = 12, R = 4.1, H = 2.5, TOP = 8.6; const P = (i: number, j: number): [number, number, number] => { const a = i / N * Math.PI * 2, t = j / 4, r = R * Math.sin(t * 1.5) * (1 + (j === 4 ? .03 : 0)); return [Math.cos(a) * r, TOP - H * (1 - Math.cos(t * 1.5)), Math.sin(a) * r]; };
    for (let i = 0; i < N; i++) { const pos: number[] = []; for (let j = 0; j < 4; j++) { const a = P(i, j), d = P(i + 1, j), e = P(i, j + 1), f = P(i + 1, j + 1); pos.push(...a, ...d, ...e, ...d, ...f, ...e, ...a, ...e, ...d, ...d, ...e, ...f); } const g0 = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g0.computeVertexNormals(); g0.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); c.add(g0, i % 2 ? 0xf2ede0 : 0xd8432f); }
    for (let i = 0; i < N; i += 2) for (const s of [0]) { const e = P(i, 4), a = V(...e), o = V(Math.sign(e[0] || 1) * .3, 1.3 + s, 0), m = a.clone().add(o).multiplyScalar(.5), d = a.clone().sub(o), q = new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()), r = new THREE.Euler().setFromQuaternion(q); c.cyl(.006, .006, d.length(), 0xd9d4c4, [m.x, m.y, m.z], [r.x, r.y, r.z], 4); }
    this.chute = new THREE.Mesh(c.build(), toonVC()); this.chute.name = 'parachute'; this.chute.visible = false; this.chute.frustumCulled = false;
    this.rocket = new THREE.Mesh(new GB().cyl(.3, .3, 3.4, 0xe8e4da, [0, 0, 0], [Math.PI / 2, 0, 0], 8).cyl(.02, .3, .9, 0xd8432f, [0, 0, -2.1], [-Math.PI / 2, 0, 0], 8).box(1.7, .06, .7, 0x3a3c44, [0, 0, 1.3]).box(.06, 1.7, .7, 0x3a3c44, [0, 0, 1.3]).build(), toonVC()); this.rocket.visible = false;
    G.scene.add(this.mines, this.lamps, this.chute, this.rocket);
  }
  reset() { this.blown = false; this.lockT = -1; this.chute.visible = this.rocket.visible = false; this.wind?.stop(.1); this.wind = null; this.fold = 0; this.g.timeScale = 1; this.slow = 0; }
  update(dt: number, armed: boolean) {
    const g = this.g, h = G.rig.headPos, near = !g.orbit.inSpace && h.z < -90 && h.z > -420; this.mines.visible = near && !this.blown; this.blink = (this.blink + dt * 2.6) % 1; this.lamps.visible = this.mines.visible && this.blink < .55;
    if (this.slow > 0 && (this.slow -= dt / g.timeScale) <= 0) g.timeScale = 1;
    if (this.fold > 0) { this.fold -= dt; const k = 1 - this.fold / 1.6; this.chute.scale.set(1 + k * .3, Math.max(.04, 1 - k * 1.05), 1 + k * .3); this.chute.position.addScaledVector(v.set(1.6, 0, .6), dt); if (this.fold <= 0) this.chute.visible = false; }
    if (!armed || g.locked) { if (this.lockT >= 0) { this.lockT = -1; this.rocket.visible = false; } return; }
    if (G.mode === 'car' && !this.blown) { const p = g.car.pos; if (Math.abs(p.x - BRIDGE_X) < 9 && p.z < MINE_Z + 60 && (this.beep -= dt) < 0) { this.beep = clamp((p.z - MINE_Z) / 70, .09, .7); G.audio.play('mine_beep', { pos: v.set(BRIDGE_X, .4, MINE_Z), size: 26 }); } if (p.z < MINE_Z + 1.9 && p.z > RIVER.z0 - 8 && p.y > -1.2 && Math.abs(p.x - BRIDGE_X) < 9) this.mine(); }
    if (G.mode === 'heli') this.missile(dt); else if (this.lockT >= 0) { this.lockT = -1; this.rocket.visible = false; }
  }
  /** keep looking where the pilot was looking */
  private view() { return Math.atan2(-G.rig.headFwd.x, -G.rig.headFwd.z); }
  private slowmo(s: number, real: number) { this.g.timeScale = s; this.slow = real; }
  private mine() {
    this.blown = true; const g = this.g; g.mission.skipEarly(); const c = g.car, at = c.pos.clone().setY(.2), yaw = this.view(), sp = clamp(c.speed, 8, 30); at.z = Math.min(at.z, MINE_Z + 1.2);
    G.fx.explosion(at, 9); G.fx.shockwave(at, 24); G.fx.debris(at, 1.3, 26, 0x8d887e); G.audio.play('mine_blast'); G.world.crater(at); G.input.haptic(2, 1, 700);
    // out through the roof, over the end of the bridge, onto the grass by the apron
    const F = g.foot, s = c.eye.getWorldPosition(V()), e = V(clamp(at.x + 7 + Math.random() * 3, -24, -12), 0, RIVER.z0 - 10 - sp * .12); e.y = G.world.floorHeight(e.x, e.z, 3); s.y = Math.max(s.y - 1.1, .6);
    g.set(F); F.teleport(s, yaw); F.body.hp = 48; F.sinceHit = 0; g.ui.hurt = .8; g.ui.white = .9; c.vel.set(-3, 7, -7); c.damage(9999); this.slowmo(.32, 1.1); const T = 1.75, up = 6.5; let t = 0;
    F.ride = dt => {
      t += dt; const k = Math.min(1, t / T); F.pos.lerpVectors(s, e, k); F.pos.y = s.y + (e.y - s.y) * k + up * 4 * k * (1 - k) * (1 - k * .25); g.ui.white = Math.max(0, .9 - t * 2.2); g.ui.vignette = .95 * smooth((1 - k) * 4);
      if (k < 1) return true; F.pos.copy(e); G.audio.play('land'); G.audio.play('hurt'); G.fx.dust(e, 2.5, 14); G.shake(.3); G.input.haptic(2, 1, 250); this.landed('mine'); return false;
    };
  }
  /** radar lock, launch, hit. Always ends within sight of the river */
  private missile(dt: number) {
    const g = this.g, h = g.heli, p = h.pos, d = Math.hypot(p.x - HANGAR.x, p.z - (HANGAR.z + 25)), parked = h.speed < 3 && h.canExit(); if (h.destroyed) return;
    if (this.lockT < 0) { if (parked || d > Math.max(185, 105 + h.speed * 2.1)) return; this.lockT = 0; G.audio.play('lock_on'); G.audio.play('alarm'); G.audio.voice('sam_lock'); g.ui.objective('MISSILE LOCK'); this.from.copy(p).add(v.set(p.x < HANGAR.x ? -150 : 150, 0, -120)); this.from.y = G.world.groundHeight(this.from.x, this.from.z) + 3; this.pos.copy(this.from); G.audio.play('missile_launch', { pos: this.from, size: 160 }); G.fx.dust(this.from, 7, 16); this.beep = 0; }
    this.lockT += dt; const k = Math.max(Math.min(1, this.lockT / 3.4), d < 125 ? this.lockT / 1.4 : 0); if ((this.beep -= dt) < 0) { this.beep = .42 - Math.min(1, k) * .3; G.audio.play('mine_beep'); G.input.haptic(2, .4, 50); }
    // curving run-in: climbs off the hill, then bends onto the aircraft
    v2.copy(p); v2.y += 1.6; this.last.copy(this.pos); const q = Math.min(1, k) ** 1.5; v.lerpVectors(this.from, v2, q); v.y += Math.sin(q * Math.PI) * 26; this.pos.copy(v); this.rocket.visible = true; this.rocket.position.copy(v); if (v.distanceToSquared(this.last) > 1e-4) this.rocket.lookAt(v2.copy(this.last)); G.fx.trail(v, 2.2, 0xffe0c0, 1.6); G.fx.trail(v, 1.2, 0xff9040, .35);
    if (k >= 1) this.shotDown();
  }
  private shotDown() {
    this.lockT = -1; this.rocket.visible = false; const g = this.g; g.mission.skipEarly(); const h = g.heli, F = g.foot, at = h.pos.clone(); at.y += 1.6; const yaw = this.view(), s = h.eye.getWorldPosition(V()); s.y -= .6;
    G.fx.explosion(at, 8); G.fx.debris(at, 1.4, 22, 0xd8d4c8); G.audio.play('explosion_huge', { volume: .9 }); G.audio.play('eject'); G.input.haptic(2, 1, 600); const hv = h.vel.clone();
    g.set(F); F.teleport(s, yaw); F.body.hp = 62; F.sinceHit = 0; g.ui.hurt = .7; g.ui.white = .8; h.vel.set(clamp(hv.x, -14, 14) + (at.x < HANGAR.x ? -10 : 10), 2, clamp(hv.z, -16, 16) * .6); h.damage(9999); this.slowmo(.45, .9);
    const e = V(clamp(at.x + (HANGAR.x - at.x) * .8, HANGAR.x - 30, HANGAR.x + 24), 0, RIVER.z0 - 12), st = V(), kick = V(clamp(hv.x, -30, 30), 0, clamp(hv.z, -30, 30)); let t = 0, open = 0; const T1 = 1.5, apex = Math.max(s.y + 17, 34), H = Math.hypot(e.x - s.x, e.z - s.z), T2 = clamp(Math.max((apex - 2) / 8.5, H / 17), 5.5, 11), a = V();
    this.wind = G.audio.loop('wind', { volume: 1 });
    F.ride = dt => {
      t += dt; const I = G.input, p = F.pos; g.ui.white = Math.max(0, .8 - t * 2);
      if (t < T1) { const k = t / T1; p.copy(s).addScaledVector(kick, t * (1 - k * .5)); p.y = s.y + (apex - s.y) * (1 - (1 - k) ** 2); a.copy(p); g.ui.vignette = .9; return true; }
      if (!open) { open = 1; this.chute.visible = true; G.audio.play('chute_open'); I.haptic(2, .9, 220); G.audio.voice('chute'); g.ui.objective(I.vr ? 'Left stick: steer the parachute' : 'WASD: steer the parachute'); }
      const u = (t - T1) / T2, k = Math.min(1, u); v.set(I.move.x, 0, -I.move.y).applyAxisAngle(Y, Math.atan2(-G.rig.headFwd.x, -G.rig.headFwd.z)); st.addScaledVector(v, dt * 4.5 * (1 - k * .5)); st.x = clamp(st.x, -16, 16); st.z = clamp(st.z, -14, 6);
      const hz = smooth(k * 1.18); p.x = a.x + (e.x - a.x) * hz + st.x; p.z = a.z + (e.z - a.z) * hz + st.z; const f = G.world.floorHeight(p.x, p.z, p.y + 1); p.y = Math.max(f, a.y + (e.y - a.y) * (k * .97 + .03 * k * k)); g.ui.vignette = .55 * smooth((1 - k) * 5);
      this.chute.position.copy(p); this.chute.scale.setScalar(Math.min(1, .15 + (t - T1) * 2.4)); this.chute.rotation.set(Math.sin(t * 1.1) * .06, .3, Math.sin(t * .8) * .07); this.wind?.set({ volume: .75 - k * .4 });
      if (k < 1 && p.y > f + .02) return true; p.y = f; this.fold = 1.6; this.wind?.stop(.6); this.wind = null; G.audio.play('land'); I.haptic(2, .8, 150); G.fx.dust(p, 1.6, 8); this.landed('sam'); return false;
    };
  }
  private landed(how: 'mine' | 'sam') { const g = this.g; g.ui.vignette = g.ui.white = 0; g.timeScale = 1; this.slow = 0; g.mission.run(how); }
}

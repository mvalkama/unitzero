import * as THREE from 'three';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { toonVC, glowVC } from '../core/materials';
import { rng } from '../core/rng';
import type { Target } from '../core/types';
import type { Solids, Zone } from './solids';
import { greeble, loft, windows } from './parts';
const V = THREE.Vector3, PI = Math.PI, OL = 0x5a6238, O2 = 0x474e30, O3 = 0x6d7544, CR = 0x9a2230, C2 = 0x5e1622, DK = 0x26262e, GM = 0x4a4c56, RED = 0xff3a2a;
/** model bow = -Z, yaw 90 deg so the bow points to -X in the world and the port side faces the arriving player (+Z) */
export const FOE = new V(420, 10, -430); const YAW = PI / 2;
class Core implements Target {
  team = 'enemy' as const; kind = 'vehicle' as const; pos = new V(); vel = new V(); radius = 9; height = 18; hp = 900; maxHp = 900; alive = false; flash = 0; c = new V();
  constructor(readonly l: THREE.Vector3, private s: Cruiser) {}
  takeDamage(n: number, at: THREE.Vector3, dir: THREE.Vector3) { if (!this.alive) return; this.hp -= n; this.flash = .12; if (n >= 20) { G.fx.sparks(at, _n.copy(dir).negate(), 14, 2.4, 0xffb060); G.audio.play('metal_hit', { pos: at, size: 80 }); } if (this.hp <= 0) { this.hp = 0; this.alive = false; this.s.coreDead(this); } }
}
const _n = new V(), _a = new V(), _b = new V(), _d = new V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new V(), _c = new THREE.Color(), ZERO = new V(), UP = new V(0, 1, 0);
export class Cruiser {
  group = new THREE.Group(); alive = false; onDestroyed: (() => void) | null = null; cores: Core[]; private bow = new THREE.Group(); private aft = new THREE.Group(); private glows: THREE.Mesh[] = []; private ball: THREE.InstancedMesh; private tur: THREE.InstancedMesh; private zone: Zone; private arr = -1; private die = -1; private boomT = 0; private stage = 0;
  private tp = [[-26, 27, -72, 1], [26, 27, -30, 1], [-24, -24, -60, -1], [24, 34, 92, 1]].map(([x, y, z, up], i) => ({ p: new V(x, y, z), up, q: new THREE.Quaternion(), d: new V(0, 0, -1), cd: 3 + i * 1.6, t: 0 }));
  constructor(sol: Solids) {
    const R = rng(31), f = new GB(), a = new GB(), fg = new GB(), ag = new GB(); this.group.name = 'cruiser'; this.group.rotation.y = YAW; this.group.position.copy(FOE); this.group.visible = false;
    type C6 = [number, number, number, number, number, number]; const hc: C6 = [OL, O3, OL, C2, O2, DK];
    // ---- bow: split jaw prow
    loft(f, [{ z: -150, w: 3, t: 8, b: 1, c: 1 }, { z: -118, w: 14, t: 17, b: 1, c: 4 }, { z: -60, w: 25, t: 25, b: 0, c: 8 }, { z: 0, w: 30, t: 27, b: -4, c: 9 }], hc); loft(f, [{ z: -128, w: 2.5, t: -7, b: -12, c: 1 }, { z: -96, w: 12, t: -5, b: -19, c: 4 }, { z: -40, w: 20, t: -2, b: -24, c: 7 }, { z: 0, w: 27, t: 2, b: -26, c: 8 }], [O2, C2, CR, O2, DK, DK]);
    f.box(12, 8, 90, DK, [0, -2, -50]).taper(5, 9, 70, .3, .8, CR, [0, 28, -48]); fg.box(6, 2.4, 60, RED, [0, -2.5, -78]).box(26, .7, 40, 0xff6a3a, [0, -2.6, -42]);
    for (const s of [-1, 1]) {
      f.taper(26, 3.4, 46, .5, .4, O2, [s * 36, 8, -34], [0, 0, -s * .12], s * 9, 14).taper(3, 26, 18, .5, .4, CR, [s * 47, 10, -22], [0, 0, -s * .3], 0, 6); f.box(1.6, 5, 60, CR, [s * 28, 13, -36], [0, -s * .09, 0]); greeble(f, R, 34, 0, s, s * 26.5, [4, 18], [-50, -4], [2, 7], [2, 5], [OL, O2, O3, GM]); greeble(f, R, 14, 0, s, s * 22, [-18, -6], [-36, -2], [2, 6], [2, 6], [O2, C2, GM]);
      windows(fg, R, s * 31.5, s, 8.5, -48, -4, 3, 0xff8a4a, .6, 1.3, .7); for (let i = 0; i < 4; i++) f.cyl(1.2, 1.5, 12, GM, [s * 10, 24.5 - i * .2, -96 + i * 14], [-PI / 2 + .1, 0, 0], 7); fg.box(1.4, 1.4, 5, RED, [s * 9, 13.6, -128]); f.taper(3, 6, 30, .3, .3, CR, [s * 11, 19, -112], [0, 0, -s * .5]);
      // ---- aft
      a.box(1.6, 6, 80, CR, [s * 36.6, 14, 44]); greeble(a, R, 46, 0, s, s * 35, [-18, 20], [4, 100], [2.4, 9], [2, 6], [OL, O2, O3, GM, O2]); windows(ag, R, s * 36, s, 7, 6, 96, 3, 0xff8a4a, .6, 1.3, .7); windows(ag, R, s * 36, s, 2, 6, 96, 3, 0xff8a4a, .4, 1.3, .7);
      loft(a, [{ z: 34, w: 5, t: 6, b: -10, c: 2, x: s * 48 }, { z: 56, w: 12, t: 11, b: -16, c: 4, x: s * 50 }, { z: 130, w: 13, t: 12, b: -17, c: 5, x: s * 50 }, { z: 146, w: 9, t: 8, b: -12, c: 3, x: s * 50 }], [CR, OL, O2, C2, DK, DK]); a.taper(3, 44, 40, .5, .35, CR, [s * 60, 26, 118], [0, 0, -s * .5], 0, 16).taper(3, 34, 34, .5, .35, C2, [s * 58, -30, 118], [0, 0, PI + s * .5], 0, 14);
      a.cyl(8, 11, 12, DK, [s * 50, -2, 150], [-PI / 2, 0, 0], 14); ag.add(new THREE.CircleGeometry(9, 14), 0xff6a2a, [s * 50, -2, 156.4]).add(new THREE.CircleGeometry(5.4, 14), 0xffe0a0, [s * 50, -2, 156.9]); a.cyl(9, 13, 12, DK, [s * 17, 2, 138], [-PI / 2, 0, 0], 14); ag.add(new THREE.CircleGeometry(11, 14), 0xff6a2a, [s * 17, 2, 144.4]).add(new THREE.CircleGeometry(6.6, 14), 0xffe0a0, [s * 17, 2, 144.9]);
    }
    greeble(f, R, 26, 1, 1, 25, [-17, 17], [-56, -4], [3, 8], [2, 6], [OL, O2, GM, CR]); greeble(f, R, 18, 1, -1, -23.5, [-14, 14], [-36, -4], [3, 8], [2, 7], [O2, DK, GM]);
    loft(a, [{ z: 0, w: 30, t: 27, b: -26, c: 9 }, { z: 40, w: 36, t: 30, b: -28, c: 11 }, { z: 104, w: 36, t: 31, b: -28, c: 11 }, { z: 134, w: 29, t: 24, b: -22, c: 9 }], hc); greeble(a, R, 40, 1, 1, 29.5, [-24, 24], [4, 124], [3, 11], [2, 7], [OL, O2, GM, O3]); greeble(a, R, 30, 1, -1, -27.5, [-24, 24], [4, 124], [4, 12], [2, 8], [O2, DK, GM, C2]);
    // tower: horned skull
    loft(a, [{ z: 50, w: 10, t: 50, b: 28, c: 4 }, { z: 60, w: 13, t: 58, b: 28, c: 4 }, { z: 88, w: 13, t: 58, b: 28, c: 5 }, { z: 104, w: 7, t: 44, b: 28, c: 3 }], hc); loft(a, [{ z: 48, w: 9, t: 66, b: 56, c: 3 }, { z: 58, w: 16, t: 71, b: 55, c: 4 }, { z: 80, w: 14, t: 69, b: 55, c: 4 }], [CR, CR, OL, C2, C2, DK]); for (const s of [-1, 1]) { a.taper(4, 30, 9, .2, .3, CR, [s * 17, 82, 66], [0, 0, -s * .55], 0, 5); ag.box(5.6, 1.7, 1.2, RED, [s * 5, 62.6, 47.6], [0, s * .22, s * -.22]); } ag.box(1.6, 1.6, 1.2, 0xffc060, [0, 59, 47.8]);
    for (let i = 0; i < 20; i++) { const b = i & 1 ? f : a; b.box(1.4, 1.4, 10 + R() * 12, i % 3 ? 0x3a2a26 : 0x8a4a30, [(R() - .5) * 50, (R() - .5) * 42, 0], [(R() - .5) * .5, (R() - .5) * .5, 0]); } // ribs revealed by the split
    // reactor cradles
    const CL = [new V(0, 38, 22), new V(-49, 4, 14), new V(0, -38, 70)]; this.cores = CL.map(l => new Core(l, this));
    const cage = (l: THREE.Vector3, ax: 'x' | 'y') => { for (const o of [-10, 10]) a.torus(9.4, 1.5, GM, [l.x, l.y, l.z + o * .55], [0, 0, 0], 16); a.torus(10.4, 1.7, CR, [l.x, l.y, l.z], ax === 'y' ? [PI / 2, 0, 0] : [0, PI / 2, 0], 18); for (const o of [-1, 1]) a.box(3, 3, 26, GM, [l.x + (ax === 'y' ? o * 10 : 0), l.y + (ax === 'x' ? o * 10 : 0), l.z]); }; CL.forEach((l, i) => cage(l, i === 1 ? 'x' : 'y')); a.box(20, 12, 26, DK, [0, 26, 22]).box(16, 14, 26, DK, [-36, 4, 14]).box(20, 12, 26, DK, [0, -26, 70]);
    const mk = (g: GB, m: THREE.Material, p: THREE.Group) => { const o = new THREE.Mesh(g.build(), m); p.add(o); return o; }; mk(f, toonVC(), this.bow); mk(a, toonVC(), this.aft); this.glows.push(mk(fg, glowVC(), this.bow), mk(ag, glowVC(), this.aft)); this.group.add(this.bow, this.aft);
    this.ball = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), new THREE.ShaderMaterial({ fog: false, vertexShader: 'varying vec3 n,e,c; void main(){ mat4 m=modelViewMatrix*instanceMatrix; vec4 p=m*vec4(position,1.); n=normalize(mat3(m)*normal); e=-normalize(p.xyz); c=instanceColor; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec3 n,e,c; void main(){ float k=max(dot(normalize(n),normalize(e)),0.); vec3 o=mix(c,vec3(1.,.95,.8),smoothstep(.55,.62,k)*step(.05,c.r)); o=mix(o*1.0,c*.55,1.-smoothstep(.22,.26,k)); gl_FragColor=vec4(o,1.);\n#include <colorspace_fragment>\n}' }), 6);
    for (let i = 0; i < 6; i++) this.ball.setColorAt(i, _c.setHex(0)); this.ball.frustumCulled = false; this.aft.add(this.ball);
    this.tur = new THREE.InstancedMesh(new GB().sphere(6, O2, [0, 0, 0], [1, .8, 1], 10).taper(9, 6, 11, .7, .6, OL, [0, 1.4, 1]).box(6, 1.6, 9, CR, [0, 5, 1.6]).cyl(1, 1.4, 16, GM, [-2.2, 1, -11], [-PI / 2, 0, 0], 8).cyl(1, 1.4, 16, GM, [2.2, 1, -11], [-PI / 2, 0, 0], 8).box(7, 3, 2, DK, [0, 1, -19]).build(), toonVC(), 4); this.tur.frustumCulled = false; this.group.add(this.tur);
    // collision: local box -> world AABB for yaw 90deg: (x,z) -> (z,-x)
    this.zone = sol.zone(FOE.x, FOE.y + 10, FOE.z, 185); const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => sol.box(this.zone, FOE.x + z0, FOE.y + y0, FOE.z - x0, FOE.x + z1, FOE.y + y1, FOE.z - x1);
    bx(-9, -10, -146, 9, 14, -108); bx(-20, -20, -108, 20, 23, -58); bx(-30, -26, -58, 30, 27, 0); bx(-36, -28, 0, 36, 30, 134); bx(-62, -16, 44, -38, 11, 150); bx(62, -16, 44, 38, 11, 150); bx(-14, 30, 50, 14, 71, 100); this.zone.on = false;
  }
  get cs() { return this.cores; }
  arrive() { if (this.arr >= 0) return; this.arr = 0; this.alive = true; this.die = -1; this.stage = 0; this.group.visible = true; for (const c of this.cores) { c.hp = c.maxHp; c.alive = true; G.combat.add(c); } this.place(0); G.audio.play('catapult', { volume: 1, rate: .5 }); }
  /** f 0..1 progress of the boost-in, bow first towards -X */
  private place(f: number) { const e = 1 - Math.pow(1 - f, 4); this.group.position.set(FOE.x + 2300 * (1 - e), FOE.y, FOE.z); this.group.scale.set(1, 1, 1 + 7 * Math.pow(1 - f, 3)); this.group.updateMatrixWorld(true); for (const c of this.cores) { c.c.copy(c.l).applyMatrix4(this.group.matrixWorld); c.pos.copy(c.c); c.pos.y -= 9; } }
  coreDead(c: Core) {
    G.fx.explosion(c.c, 20); G.fx.shockwave(c.c, 70, 0xffb080); G.fx.debris(c.c, 5, 24, O2); G.audio.play('explosion_huge', { pos: c.c.clone(), size: 260 }); G.shake(.7, c.c); G.combat.remove(c);
    if (this.cores.every(k => !k.alive)) { this.alive = false; this.die = 0; this.boomT = 0; this.stage = 0; }
  }
  reset() { for (const c of this.cores) { G.combat.remove(c); c.alive = false; c.hp = c.maxHp; } this.arr = this.die = -1; this.alive = false; this.group.visible = false; this.zone.on = false; for (const g of [this.bow, this.aft]) { g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.visible = true; } for (const g of this.glows) g.visible = true; this.tur.visible = this.ball.visible = true; }
  private rp(o: THREE.Vector3, z0: number, z1: number, g: THREE.Object3D) { const z = z0 + Math.random() * (z1 - z0), a = Math.random() * 6.283; return o.set(Math.cos(a) * 38, Math.sin(a) * 28, z).applyMatrix4(g.matrixWorld); }
  update(dt: number) {
    if (!this.group.visible) return; const T = G.time;
    if (this.arr >= 0 && this.arr < 1) { this.arr = Math.min(1, this.arr + dt / 2.4); this.place(this.arr); if (this.arr >= 1) { this.zone.on = true; _a.copy(FOE); _a.x -= 150; G.fx.explosion(_a, 3); G.fx.shockwave(_a, 90, 0xff8a5a); G.audio.play('explosion_big', { pos: FOE.clone(), size: 500, rate: .6 }); G.shake(.5); } }
    for (let i = 0; i < 3; i++) { const c = this.cores[i], a = c.alive; c.flash -= dt; const p = a ? 7.6 + Math.sin(T * 5 + i * 2) * .5 : 5; _m.compose(c.l, _q.identity(), _s.set(p, p, p)); this.ball.setMatrixAt(i, _m); this.ball.setColorAt(i, a ? (c.flash > 0 ? _c.setRGB(1, 1, 1) : _c.setHex(c.hp < 450 ? 0xffa020 : 0xff2a4a)) : _c.setHex(0x120c0c)); _m.compose(c.l, _q, _s.setScalar(0)); this.ball.setMatrixAt(i + 3, _m); if (!a && this.die < 0 && Math.random() < dt * 8) { G.fx.sparks(c.c, UP, 8, 3, 0xffa050); if (Math.random() < .3) G.fx.explosion(c.c, 5); } } this.ball.instanceMatrix.needsUpdate = true; if (this.ball.instanceColor) this.ball.instanceColor.needsUpdate = true;
    this.turrets(dt, this.alive && this.arr >= 1); if (this.die >= 0) this.dying(dt);
  }
  private turrets(dt: number, live: boolean) {
    const P = G.combat.player; for (let i = 0; i < 4; i++) {
      const t = this.tp[i]; _a.copy(t.p).applyMatrix4(this.group.matrixWorld);
      if (live && P?.alive) {
        _b.copy(P.pos); _b.y += P.height * .5; const dist = _b.distanceTo(_a), hold = t.t > .95; if (!hold) { _b.addScaledVector(P.vel, Math.min(2, dist / 220) * .55); _d.copy(_b).sub(_a).normalize(); t.d.lerp(_d, 1 - Math.exp(-3.2 * dt)).normalize(); }
        const can = t.d.y * t.up > -.12 && dist < 620; if (t.t > 0 || ((t.cd -= dt) < 0 && can)) {
          t.t += dt; _b.copy(_a).addScaledVector(t.d, 21); const k = Math.min(1, t.t / 1.2); G.fx.thruster(_b, t.d, .6 + k * 2.6, 0xff4a6a); if (t.t < 1.1) { _d.copy(_b).addScaledVector(t.d, dist); G.fx.beam(_b, _d, .10 + (hold ? .22 : 0), 0xff4a4a, .02); }
          if (t.t >= 1.25) { t.t = 0; t.cd = 3.2 + Math.random() * 3.5; if (!G.world.raycast(_b, t.d, 60)) { _fo.origin = _b; _fo.dir = t.d; _fo.source = this.cores.find(c => c.alive) ?? null; G.combat.fire(_fo); G.fx.muzzle(_b, t.d, 9, 0xff7a8a); G.audio.play('beam_rifle', { pos: _b.clone(), size: 160, rate: .6 }); } }
        }
      } else t.t = 0;
      _q.copy(this.group.quaternion).invert(); _d.copy(t.d).applyQuaternion(_q); _m.lookAt(ZERO, _d, _s.set(0, t.up, 0)); t.q.setFromRotationMatrix(_m); this.tur.setMatrixAt(i, _m.compose(t.p, t.q, _s.set(1, 1, 1)));
    } this.tur.instanceMatrix.needsUpdate = true;
  }
  private dying(dt: number) {
    const p = this.die; this.die += dt; const t = this.die; if (p < 7 && (this.boomT -= dt) < 0) { this.boomT = t < 4.6 ? .46 - t * .04 : .34; const g = Math.random() < .5 ? this.bow : this.aft; this.rp(_a, g === this.bow ? -110 : 0, g === this.bow ? 0 : 130, g); G.fx.explosion(_a, 7 + Math.random() * 9 + t); if (Math.random() < .4) G.audio.play('explosion_big', { pos: _a.clone(), size: 200 }); G.shake(.2, _a); }
    const at = (x: number, y: number, z: number) => _b.set(x, y, z).applyMatrix4(this.group.matrixWorld);
    if (this.stage === 0 && t > 2.4) { this.stage = 1; this.zone.on = false; at(0, 0, 0); G.fx.explosion(_b, 34); G.fx.shockwave(_b, 170, 0xffd0a0); G.fx.debris(_b, 10, 40, O2); G.audio.play('explosion_huge', { pos: _b.clone(), size: 500 }); G.shake(.8, _b); this.glows[0].visible = false; this.tur.visible = false; }
    if (this.stage >= 1) { const k = t - 2.4; this.bow.position.set(-k * 3, -k * 4.5, -k * 9); this.bow.rotation.set(-k * .05, k * .035, k * .06); this.aft.position.set(k * 2, k * 3, k * 5); this.aft.rotation.set(k * .035, -k * .02, -k * .04); if (t < 5.4 && Math.random() < dt * 14) { at((Math.random() - .5) * 40, (Math.random() - .5) * 40, 0); G.fx.sparks(_b, UP, 10, 8, 0xffb060); } }
    if (this.stage === 1 && t > 5.1) { this.stage = 2; at(0, 6, 72); G.fx.explosion(_b, 62); G.fx.shockwave(_b, 420, 0xffe0c0); G.fx.shockwave(_b, 260, 0xff9a70); G.fx.debris(_b, 16, 60, O2); G.fx.debris(_b, 12, 30, CR); G.audio.play('explosion_huge', { pos: _b.clone(), size: 900, rate: .7 }); G.shake(1.2); this.glows[1].visible = false; this.ball.visible = false; }
    if (this.stage === 2 && t > 5.55) { this.stage = 3; this.aft.visible = false; } if (this.stage === 3 && t > 6.7) { this.stage = 4; at(0, 0, -60).add(this.bow.position); G.fx.explosion(_b, 26); }
    if (p < 7.2 && t >= 7.2) this.onDestroyed?.(); if (t > 16) this.bow.visible = false;
  }
}
const _fo = { origin: new V(), dir: new V(), speed: 220, damage: 60, team: 'enemy' as const, kind: 'beam' as const, size: .9, color: 0xff4a78, life: 4.5, source: null as Target | null };

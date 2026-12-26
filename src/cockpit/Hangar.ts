import * as THREE from 'three';
import { G } from '../core/G';
import { Crew, repairJob, type CrewMember } from '../foot/Crew';
import { GB } from '../core/geo';
import { toonVC, glowVC } from '../core/materials';
import { HANGAR, HERO_MECH } from '../core/layout';
import { clamp, damp, lerp, rng } from '../core/rng';
import type { Collider, Ladder, LoopHandle } from '../core/types';

type V3 = [number, number, number];
const CX = HANGAR.x, X0 = CX - 22, X1 = CX + 22, Z0 = HANGAR.z - 25, Z1 = HANGAR.z + 25, H = 30;
const MX = HERO_MECH.x, MZ = HERO_MECH.z;
const DOOR_W = 26, DOOR_H = 24, DOOR_MIN = 6, PANELS = 4, PH = DOOR_H / PANELS;
/** lift: deck rises TRAVEL metres from DECK0. Bridge 8.3 m, hatch platform 11.1 m = sill of the hero mech's chest opening (chest-local 1.7..4.1). */
const DECK0 = 0.12, TRAVEL = 8.18, LIFT_T = 11, LX = MX + 7.2, LZ = MZ + 6, LS = 1.75;
const BRIDGE_Y = DECK0 + TRAVEL, HATCH_Y = BRIDGE_Y + 2.8;
const BZ0 = MZ + 4.1, BZ1 = MZ + 6.95;               // bridge z range
const PX0 = MX - 1.2, PX1 = MX + 1.3, PZ0 = MZ + 3.05, PZ1 = MZ + 5.5; // hatch platform
const SLIDE = 9.2;

const C = {
  conc: 0x7b8290, concD: 0x5d6472, steel: 0x6d7788, steelD: 0x3c4454, navy: 0x2a3d6e, white: 0xd9dde2, yellow: 0xf0b428, black: 0x1a1d24,
  red: 0xc9382e, orange: 0xe0752a, green: 0x5f8f6a, primer: 0xa9a274, teal: 0x3f7f88,
};

const LAMPS: { p: V3; c: V3; i: number; r: number }[] = [
  { p: [MX - 8, 27, MZ + 9], c: [0.8, 0.95, 1.1], i: 1.5, r: 15 }, { p: [MX + 8, 27, MZ + 9], c: [0.8, 0.95, 1.1], i: 1.5, r: 15 },
  { p: [MX - 13, 25, MZ - 8], c: [0.65, 0.8, 1.1], i: 0.9, r: 12 }, { p: [MX + 13, 25, MZ - 8], c: [0.65, 0.8, 1.1], i: 0.9, r: 12 },
  { p: [X0 + 6, 9, MZ + 16], c: [1.2, 0.85, 0.5], i: 0.8, r: 7 }, { p: [X1 - 5, 8, MZ + 18], c: [1.2, 0.85, 0.5], i: 0.8, r: 7 },
];
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _l = new THREE.Vector3();
/** Bakes the hangar light rig into the vertex colours (geometry in world space). */
function bake(g: THREE.BufferGeometry, off: V3 = [0, 0, 0]) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    _p.fromBufferAttribute(p, i); _p.x += off[0]; _p.y += off[1]; _p.z += off[2]; _n.fromBufferAttribute(n, i);
    const up = 0.62 + 0.38 * _n.y, ao = 0.65 + 0.35 * clamp(_p.y / 5, 0, 1) + (_n.y > 0.5 ? 0.25 : 0);
    let r = 0.10 * up * ao, gg = 0.13 * up * ao, b = 0.21 * up * ao;
    for (const L of LAMPS) {
      _l.set(L.p[0] - _p.x, L.p[1] - _p.y, L.p[2] - _p.z); const d = _l.length(); _l.divideScalar(d || 1);
      const cone = clamp((_l.y - 0.25) / 0.45, 0, 1), k = (Math.max(0, _n.dot(_l)) * 0.85 + 0.1) * cone * L.i / (1 + (d / L.r) ** 2);
      r += L.c[0] * k; gg += L.c[1] * k; b += L.c[2] * k;
    }
    // daylight spilling through the bay door
    _l.set(clamp(_p.x, CX - 12, CX + 12) - _p.x, 3 - _p.y, Z1 + 2 - _p.z); const d = _l.length(); _l.divideScalar(d || 1);
    const k = (Math.max(0, _n.dot(_l)) + (_n.y > 0.5 ? 0.35 : 0.06)) * 1.5 / (1 + (d / 8) ** 2);
    r += 1.25 * k; gg += 0.82 * k; b += 0.5 * k;
    c.setXYZ(i, c.getX(i) * r, c.getY(i) * gg, c.getZ(i) * b);
  }
  return g;
}

const SEG: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg' };
/** Stencil digits from boxes. ry rotates the text about its centre: 0 faces +Z. */
function digits(b: GB, s: string, x: number, y: number, z: number, h: number, color: number, ry = 0, t = 0.05) {
  const w = h * 0.56, th = h * 0.15, gap = th * 0.25, cs = Math.cos(ry), sn = Math.sin(ry);
  [...s].forEach((ch, i) => {
    const ox = (i - (s.length - 1) / 2) * (w + th * 1.3), put = (dx: number, dy: number, bw: number, bh: number) => b.box(bw, bh, t, color, [x + (ox + dx) * cs, y + dy, z - (ox + dx) * sn], [0, ry, 0]);
    for (const q of SEG[ch] ?? '') {
      const hw = w / 2 - th / 2, hh = h / 2 - th / 2;
      if (q === 'a') put(0, hh, w - th * .6, th); else if (q === 'd') put(0, -hh, w - th * .6, th); else if (q === 'g') put(0, 0, w - 2 * th - gap, th);
      else put(q === 'b' || q === 'c' ? hw : -hw, (q === 'b' || q === 'f' ? 1 : -1) * h / 4, th, h / 2 - gap);
    }
  });
}
function rail(b: GB, x0: number, z0: number, x1: number, z1: number, y: number, col = C.yellow, h = 1.08) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx), n = Math.max(1, Math.round(L / 1.4)), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  b.box(L, .06, .06, col, [mx, y + h, mz], [0, ry, 0]).box(L, .04, .04, col, [mx, y + h * .55, mz], [0, ry, 0]).box(L, .14, .025, C.steelD, [mx, y + .08, mz], [0, ry, 0]);
  for (let i = 0; i <= n; i++) b.box(.05, h, .05, col, [x0 + dx * i / n, y + h / 2, z0 + dz * i / n]);
}
/** striped hazard band lying flat (axis x or z) */
function hazard(b: GB, x0: number, z0: number, x1: number, z1: number, w: number, y: number) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / (w * 1.1))), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  for (let i = 0; i < n; i++) { const t = (i + .5) / n; b.box(alongX ? L / n : w, .02, alongX ? w : L / n, i & 1 ? C.black : C.yellow, [lerp(x0, x1, t), y, lerp(z0, z1, t)]); }
}
function hose(b: GB, pts: V3[], r: number, col: number, seg = 14) {
  b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, 6), col);
}
const grid = (w: number, h: number, step: number) => new THREE.PlaneGeometry(w, h, Math.max(1, Math.round(w / step)), Math.max(1, Math.round(h / step)));

interface GCol { c: Collider; x0: number; x1: number; on: () => boolean; lift?: [number, number] }

/** Hero mech hangar: bay door, gantry with cage lift, bridge, hatch ladder, set dressing. World space. */
export class Hangar {
  group = new THREE.Group();
  liftY = 0;
  /** 0 = car-size gap (6 m), 1 = fully open. Animated towards. */
  doorOpen = 0;
  lights = 1;
  onLiftTop?: () => void;
  ladderTop = new THREE.Vector3(MX + 0.7, HATCH_Y, MZ + 4.4);
  /** where the pilot stands in front of the hatch */
  hatchFloor = new THREE.Vector3(MX, HATCH_Y, MZ + 4.0);
  /** standing on the lift deck (follows liftY) */
  liftFloor = new THREE.Vector3(LX, DECK0, LZ);
  ladder: Ladder;
  private interior = new THREE.Group(); private gantry = new THREE.Group(); private lift: THREE.Mesh;
  private mat = new THREE.MeshBasicMaterial({ vertexColors: true }); private shaftMat: THREE.MeshBasicMaterial;
  private door: THREE.InstancedMesh; private doorY = DOOR_MIN; private doorCol: Collider; private doorMoving = 0;
  private clamps: THREE.InstancedMesh; private beacons: THREE.InstancedMesh; private crew: Crew;
  private p = 0; private dir = 0; private ret = 0; private retTarget = 0; private spin = 0; private t = 0;
  private gcols: GCol[] = []; private motor: LoopHandle | null = null; private amb: LoopHandle | null = null; private lp = new THREE.Vector3(LX, 0, LZ);
  private center = new THREE.Vector3(CX, 8, HANGAR.z);

  constructor() {
    const g = this.group; g.name = 'hangar'; g.add(this.interior); this.interior.add(this.gantry);
    const st = (m: THREE.Object3D) => { m.matrixAutoUpdate = false; return m; };
    // ---------- exterior ----------
    const ext = new THREE.Mesh(this.buildExterior(), toonVC()); ext.castShadow = ext.receiveShadow = true; g.add(st(ext));
    const extGlow = new GB(); for (const x of [X0 + 1, X1 - 1]) for (const z of [Z0 + 1, Z1 - 1]) extGlow.sphere(.45, 0xff3322, [x, H + 3.4, z], [1, 1, 1], 6);
    for (const x of [CX - DOOR_W / 2 - 1.2, CX + DOOR_W / 2 + 1.2]) for (let y = 3; y < 23; y += 4) extGlow.box(.35, 1.6, .2, 0xffc060, [x, y, Z1 + .62]);
    // ---------- interior ----------
    const int = new THREE.Mesh(bake(this.buildInterior()), this.mat); this.interior.add(st(int));
    this.interior.add(st(new THREE.Mesh(this.buildGlow(extGlow), glowVC())));
    this.interior.add(st(this.buildSigns()));
    this.shaftMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const shafts = new THREE.Mesh(this.buildShafts(), this.shaftMat); shafts.renderOrder = 5; this.interior.add(st(shafts));
    // ---------- door ----------
    const db = new GB(); db.add(new THREE.BoxGeometry(DOOR_W + .8, PH, .45, 13, 3, 1), 0x5a6a86, [0, PH / 2, 0]);
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) db.box(.5, PH - .3, .22, 0x43506a, [(i - 4) * 3.1, PH / 2, s * .3]);
    for (let i = 0; i < 18; i++) for (const s of [-1, 1]) db.box(DOOR_W / 18, .55, .12, i & 1 ? C.black : C.yellow, [(i - 8.5) * DOOR_W / 18, .35, s * .42]);
    this.door = new THREE.InstancedMesh(db.build(), toonVC(), PANELS); this.door.castShadow = true; this.door.frustumCulled = false; g.add(this.door);
    // ---------- gantry ----------
    this.gantry.add(new THREE.Mesh(bake(this.buildGantry()), this.mat));
    const gg = new GB().box(.5, .1, .1, 0xffe0b0, [LX, 12.3, LZ + LS]).box(.12, .12, 1.4, 0xbfe4ff, [PX0 - .02, HATCH_Y + 1.12, (PZ0 + PZ1) / 2]);
    for (const x of [29, 30.6]) gg.box(.5, .05, .08, 0xffd9a0, [x, BRIDGE_Y + .12, BZ1 - .1]);
    gg.box(.14, .14, .05, 0x40ff80, [LX + LS + .12, 1.25, LZ + LS + .22]).box(.14, .14, .05, 0x40ff80, [LX - LS - .2, BRIDGE_Y + 1.15, BZ1 + .02]);
    this.gantry.add(new THREE.Mesh(gg.build(), glowVC()));
    this.lift = new THREE.Mesh(bake(this.buildLift(), [LX, 4, LZ]), this.mat); this.gantry.add(this.lift);
    // ---------- clamps, beacons, people ----------
    const cb = new GB().box(1.6, .5, .7, C.steelD, [1.4, 0, 0]).box(2.6, .28, .3, C.steel, [2.6, .1, 0]).taper(.9, .8, 1.3, .6, .8, C.yellow, [.45, 0, 0], [0, 0, Math.PI / 2]).box(.25, 1.1, .35, C.red, [.05, 0, .4]).box(.25, 1.1, .35, C.red, [.05, 0, -.4]).cyl(.16, .16, 2, C.white, [2.6, -.2, 0], [0, 0, Math.PI / 2], 8);
    this.clamps = new THREE.InstancedMesh(bake(cb.build(), [MX, 8, MZ + 4]), this.mat, 6); this.clamps.frustumCulled = false; this.interior.add(this.clamps);
    const bb = new GB(); const cone = new THREE.ConeGeometry(.8, 3.4, 8, 1, true); cone.translate(0, -1.7, 0); bb.add(cone, 0x7a3300, [0, 0, 0], [0, 0, Math.PI / 2]).add(cone, 0x7a3300, [0, 0, 0], [0, 0, -Math.PI / 2]).sphere(.2, 0xffa030, [0, 0, 0], [1, 1, 1], 6);
    const bg = bb.build(); { const p = bg.attributes.position, c = bg.attributes.color; for (let i = 0; i < p.count; i++) { const k = 1 - Math.min(1, Math.abs(p.getX(i)) / 3.4); if (Math.abs(p.getX(i)) > .25) c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, 0); } }
    this.beacons = new THREE.InstancedMesh(bg, this.shaftMat, 6); this.beacons.frustumCulled = false; this.beacons.renderOrder = 6; this.interior.add(this.beacons);
    this.crew = new Crew(this.interior, FOLK, .8);
    // ---------- collision ----------
    const add = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tag = 'hangar') => G.world.addCollider(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1), tag);
    const dl = CX - DOOR_W / 2, dr = CX + DOOR_W / 2;
    add(X0, 0, Z0, X0 + 1, H, Z1); add(X1 - 1, 0, Z0, X1, H, Z1); add(X0, 0, Z0, X1, H, Z0 + 1); add(X0, H - 1, Z0, X1, H, Z1);
    add(X0, 0, Z1 - 1, dl, H, Z1); add(dr, 0, Z1 - 1, X1, H, Z1); add(dl, DOOR_H, Z1 - 1, dr, H, Z1);
    this.doorCol = add(dl, DOOR_MIN, Z1 - 1.6, dr, DOOR_H + 1, Z1 - 1, 'hangar_door');
    for (const b of SOLIDS) add(...b);
    const gc = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, on: () => boolean = () => true, lift?: [number, number]) => this.gcols.push({ c: add(x0, y0, z0, x1, y1, z1, 'gantry'), x0, x1, on, lift });
    const L = LX - LS, R = LX + LS, N = LZ - LS, S = LZ + LS, t = .08, moving = () => this.dir !== 0, top = () => this.p >= .999, bot = () => this.p <= .001;
    // deck + deck rails (travel with the lift)
    gc(L, 0, N, R, DECK0, S, undefined, [-.35, 0]);
    gc(R - t, 0, N, R, 0, S, undefined, [0, 1.15]); gc(L, 0, N, R, 0, N + t, undefined, [0, 1.15]);
    gc(L, 0, N, L + t, 0, S, () => !top(), [0, 1.15]); gc(L, 0, BZ1, L + t, 0, S, top, [0, 1.15]); gc(L, 0, S - t, R, 0, S, () => !bot(), [0, 1.15]);
    // shaft fence at the ground, keeps people out from under the deck
    gc(R, 0, N - .2, R + .2, 2.2, S); gc(L - .2, 0, N - .2, R + .2, 2.2, N); gc(L - .2, 0, N, L, 2.2, S); gc(L, 0, S, R, 2.2, S + .15, () => !bot());
    // bridge + rails + gate
    gc(PX1 - .4, BRIDGE_Y - .25, BZ0, L, BRIDGE_Y, BZ1); gc(PX1 - .4, BRIDGE_Y, BZ0 - .06, L, BRIDGE_Y + 1.15, BZ0); gc(PX1 - .4, BRIDGE_Y, BZ1, L, BRIDGE_Y + 1.15, BZ1 + .06);
    gc(L - .1, BRIDGE_Y, BZ0, L - .02, BRIDGE_Y + 1.15, BZ1, () => !top());
    gc(PX1 - .4, BRIDGE_Y, BZ0, PX1 - .3, BRIDGE_Y + 2.3, BZ1);
    // hatch platform
    gc(PX0, HATCH_Y - .25, PZ0, PX1, HATCH_Y, PZ1); gc(PX0 - .06, HATCH_Y, PZ0, PX0, HATCH_Y + 1.15, PZ1); gc(PX0, HATCH_Y, PZ1, PX1, HATCH_Y + 1.15, PZ1 + .06);
    gc(PX0, HATCH_Y, PZ0 - .3, PX1, HATCH_Y + 1.5, PZ0 + .02); gc(PX1, HATCH_Y, PZ0, PX1 + .06, HATCH_Y + 1.15, MZ + 4.45);
    this.ladder = { x: PX1 + .06, z: MZ + 4.95, yBottom: BRIDGE_Y, yTop: HATCH_Y, normal: new THREE.Vector3(1, 0, 0), topExit: this.ladderTop, enabled: true };
    G.world.ladders.push(this.ladder);
    // ---------- buttons ----------
    const mk = (x: number, y: () => number, z: number, label: string, en: () => boolean, up: () => boolean) => { const v = new THREE.Vector3(); G.interactables.push({ pos: () => v.set(x, y(), z), radius: 2.7, mode: 'use', label, enabled: () => G.mode === 'foot' && this.ret < .01 && !moving() && en(), onUse: () => { G.audio.play('button', { pos: v }); this.callLift(up()); } }); };
    const deck = () => DECK0 + this.liftY + 1.1;
    const onDeck = () => { const h = G.rig.headPos; return Math.abs(h.x - LX) < LS + .1 && Math.abs(h.z - LZ) < LS + .1; };
    mk(LX - .5, deck, LZ - LS + .15, 'LIFT UP', () => bot() && onDeck(), () => true);
    mk(LX - .5, deck, LZ - LS + .15, 'LIFT DOWN', () => top() && onDeck(), () => false);
    mk(R + .12, () => 1.25, S + .2, 'CALL LIFT', () => top(), () => false);
    mk(L - .2, () => BRIDGE_Y + 1.15, BZ1, 'CALL LIFT', () => bot() && G.rig.headPos.y > BRIDGE_Y, () => true);
    this.reset();
  }

  callLift(up: boolean) {
    if (this.ret > .01 || (up ? this.p >= 1 : this.p <= 0)) return;
    this.dir = up ? 1 : -1; G.audio.play('clamp_release', { pos: this.lp, size: 8 }); G.shake(.02, this.lp);
    this.motor ??= G.audio.loop('lift_motor', { pos: this.lp, volume: .8, size: 8 });
  }
  /** 0 = docked at the mech, 1 = slid aside with clamps open. Animated (~4 s). */
  setGantry(r: number) {
    r = clamp(r, 0, 1); if (r === this.retTarget) return; this.retTarget = r;
    G.audio.play('clamp_release', { pos: this.hatchFloor, size: 25 }); G.audio.play('steam', { pos: this.hatchFloor, size: 20, delay: .3 }); G.audio.play('servo', { pos: this.lp, size: 25, delay: .6, rate: .6 });
    for (const s of [-1, 1]) G.fx.dust(_p.set(MX + s * 6, 1, MZ + 1), 2.5, 6);
  }
  get gantryClear() { return this.ret > .98; }
  /** metres of clear height under the bay door */
  get doorGap() { return this.doorY; }
  reset() {
    this.p = 0; this.dir = 0; this.liftY = 0; this.ret = this.retTarget = 0; this.doorOpen = 0; this.doorY = DOOR_MIN; this.spin = 0; this.lights = 1;
    this.motor?.stop(.2); this.motor = null; this.ladder.enabled = true; this.applyGantry(); this.applyDoor(); this.applyLift(); this.applyClamps();
  }
  update(dt: number) {
    this.t += dt;
    const h = G.rig.headPos, far = Math.hypot(h.x - CX, h.z - HANGAR.z), vis = far < 260;
    // lift
    if (this.dir) {
      this.p = clamp(this.p + this.dir * dt / LIFT_T, 0, 1);
      this.motor?.set({ pos: this.lp, rate: .8 + .35 * Math.sin(Math.PI * this.p) });
      if (this.p === 0 || this.p === 1) { const up = this.dir > 0; this.dir = 0; this.motor?.stop(.3); this.motor = null; G.audio.play('mech_land', { pos: this.lp, volume: .25, size: 5, rate: 1.7 }); G.shake(.03, this.lp); if (up) this.onLiftTop?.(); }
    }
    this.applyLift();
    // door
    const want = lerp(DOOR_MIN, DOOR_H, clamp(this.doorOpen, 0, 1)), dy = want - this.doorY, was = this.doorMoving;
    this.doorMoving = Math.abs(dy) > .02 ? 1 : 0;
    if (this.doorMoving) { this.doorY += Math.sign(dy) * Math.min(Math.abs(dy), 3.6 * dt * clamp(Math.abs(dy) * .8, .15, 1)); this.applyDoor(); }
    if (this.doorMoving && !was) { G.audio.play('metal_groan', { pos: this.center, size: 40 }); G.audio.play('alarm_short', { pos: this.center, size: 30 }); }
    // gantry
    if (this.ret !== this.retTarget) { this.ret += clamp(this.retTarget - this.ret, -dt / 4, dt / 4); this.applyGantry(); this.applyClamps(); }
    this.ladder.enabled = this.ret < .01;
    this.interior.visible = vis;
    if (far < 90) this.amb ??= G.audio.loop('hangar_ambience', { pos: this.center, size: 22, volume: .6 }); else if (this.amb && far > 110) { this.amb.stop(1); this.amb = null; }
    if (!vis) return;
    const L = this.lights; this.mat.color.setScalar(L); this.shaftMat.color.setScalar(L);
    // beacons run whenever something heavy moves
    const act = this.dir || this.doorMoving || (this.ret > 0 && this.ret < 1); this.spin = lerp(this.spin, act ? 1 : 0, damp(5, dt));
    for (let i = 0; i < 6; i++) { const b = BEACONS[i]; _q.setFromAxisAngle(UP, this.t * 4.2 + i * 1.3); this.beacons.setMatrixAt(i, _m.compose(_p.set(b[0], b[1], b[2]), _q, _s.setScalar(Math.max(.001, this.spin)))); }
    this.beacons.visible = this.spin > .02; this.beacons.instanceMatrix.needsUpdate = true;
    this.crew.visible(far < 90); if (far < 90) this.crew.update(dt);
  }

  private applyLift() {
    const p = this.p, e = p < .08 ? p * p / .16 : p > .92 ? .92 - (1 - p) ** 2 / .16 + 0 : p - .04; // trapezoid speed profile
    this.liftY = clamp(e / .92, 0, 1) * TRAVEL; this.lift.position.set(LX, DECK0 + this.liftY, LZ);
    const y = DECK0 + this.liftY; this.liftFloor.set(LX, y, LZ); this.lp.y = y;
    for (const g of this.gcols) { if (g.lift) { g.c.min.y = y + g.lift[0]; g.c.max.y = y + g.lift[1]; } g.c.enabled = this.ret < .01 && g.on(); }
  }
  private applyDoor() {
    for (let i = 0; i < PANELS; i++) this.door.setMatrixAt(i, _m.makeTranslation(CX, Math.max(i * PH, this.doorY) + .02 + i * .02, Z1 - 1.45 - (PANELS - 1 - i) * .5));
    this.door.instanceMatrix.needsUpdate = true; this.doorCol.min.y = this.doorY; this.doorCol.enabled = this.doorY < DOOR_H - .1;
  }
  private applyGantry() {
    const t = this.ret, e = t * t * (3 - 2 * t); this.gantry.position.x = e * SLIDE;
  }
  private applyClamps() {
    const e = clamp(this.ret * 2.2, 0, 1), o = 1 - (1 - e) ** 3;
    CLAMPS.forEach((c, i) => { const s = c[0]; _q.setFromAxisAngle(UP, s > 0 ? 0 : Math.PI); this.clamps.setMatrixAt(i, _m.compose(_p.set(MX + s * (c[3] + o * 2.6), c[1], MZ + c[2]), _q, _s.setScalar(c[4]))); });
    this.clamps.instanceMatrix.needsUpdate = true;
  }

  // ======================================================= geometry
  private buildExterior() {
    const b = new GB(), dl = CX - DOOR_W / 2, dr = CX + DOOR_W / 2, sw = (44 - DOOR_W) / 2, wall = 0x9aa3b2, dark = 0x59637a;
    b.box(1, H, 50, wall, [X0 + .5, H / 2, CZ]).box(1, H, 50, wall, [X1 - .5, H / 2, CZ]).box(44, H, 1, wall, [CX, H / 2, Z0 + .5]);
    b.box(sw, H, 1, wall, [X0 + sw / 2, H / 2, Z1 - .5]).box(sw, H, 1, wall, [X1 - sw / 2, H / 2, Z1 - .5]).box(DOOR_W, H - DOOR_H, 1, wall, [CX, (H + DOOR_H) / 2, Z1 - .5]);
    b.box(45, 1, 51, dark, [CX, H + .2, CZ]).taper(30, 3, 46, .8, .95, wall, [CX, H + 2, CZ]);
    for (const [y, h, t, k] of [[26.5, 2.2, .3, C.navy], [25, .4, .36, C.red]]) { for (const q of [-1, 1]) b.box(44 + t * 2, h, t, k, [CX, y, CZ + q * (25 + t / 2)]).box(t, h, 50, k, [CX + q * (22 + t / 2), y, CZ]); }
    for (let i = 0; i < 6; i++) { const z = Z0 + 4 + i * 8.4; for (const s of [-1, 1]) b.taper(1.8, 24, 2, .45, .7, dark, [CX + s * 22.6, 12, z], [0, 0, 0], -s * .35); }
    for (const x of [dl - 1.2, dr + 1.2]) b.box(2.2, 25, 1.1, dark, [x, 12.5, Z1 + .1]); b.box(DOOR_W + 6, 1.6, 1.5, dark, [CX, 25, Z1 + .2]);
    for (let i = 0; i < 20; i++) b.box(DOOR_W / 20 + .02, .6, .1, i & 1 ? C.black : C.yellow, [dl + (i + .5) * DOOR_W / 20, 24.5, Z1 + 1]);
    digits(b, '00', X1 - 3.5, 15, Z1 + .08, 4.2, C.white, 0, .2); digits(b, '00', X0 + 3.5, 15, Z1 + .08, 4.2, C.white, 0, .2);
    for (const s of [-1, 1]) digits(b, '00', CX + s * 22.05, 14, CZ + 8.4, 9, C.white, s * Math.PI / 2, .2);
    for (const x of [X0 + 1, X1 - 1]) for (const z of [Z0 + 1, Z1 - 1]) b.cyl(.12, .2, 3.2, dark, [x, H + 1.8, z], undefined, 6);
    for (let i = 0; i < 4; i++) b.box(4, 1.8, 4, dark, [CX - 9 + (i & 1) * 18, H + 4, CZ - 14 + (i >> 1) * 26]).cyl(1.4, 1.4, .5, C.steelD, [CX - 9 + (i & 1) * 18, H + 5, CZ - 14 + (i >> 1) * 26]);
    b.cyl(1.2, 1.6, 9, wall, [X1 - 6, H + 5, Z0 + 6]).cyl(1.25, 1.25, 1.2, C.red, [X1 - 6, H + 8.4, Z0 + 6]);
    // service door + kit outside
    b.box(1.6, 2.6, .2, C.orange, [X1 - 4.6, 1.3, Z1 + .05]).box(3, 1.2, 1.4, C.navy, [X0 + 3.4, .6, Z1 + 1.4]).box(2.4, 1.6, 1.4, 0x6b7a4a, [X0 + 6.6, .8, Z1 + 1.3]);
    return b.build();
  }

  private buildInterior() {
    const b = new GB(), r = rng(7), HP = Math.PI / 2, zi0 = Z0 + 1.06, zi1 = Z1 - 1.06, xi0 = X0 + 1.06, xi1 = X1 - 1.06, W = xi1 - xi0, D = zi1 - zi0, cz = (zi0 + zi1) / 2;
    // shell
    b.add(grid(W, D, 1.5), 0x7d8390, [CX, .04, cz], [-HP, 0, 0]).add(grid(W, D, 3.5), 0x4c5566, [CX, H - 1.1, cz], [HP, 0, 0]);
    b.add(grid(D, H - 1, 2.4), 0x6b7688, [xi0, (H - 1) / 2, cz], [0, HP, 0]).add(grid(D, H - 1, 2.4), 0x6b7688, [xi1, (H - 1) / 2, cz], [0, -HP, 0]).add(grid(W, H - 1, 2.4), 0x6b7688, [CX, (H - 1) / 2, zi0]);
    const sw = (W - DOOR_W) / 2; for (const s of [-1, 1]) b.add(grid(sw, H - 1, 2.4), 0x66718a, [CX + s * (DOOR_W + sw) / 2, (H - 1) / 2, zi1], [0, Math.PI, 0]);
    b.add(grid(DOOR_W, H - 1 - DOOR_H, 2.4), 0x66718a, [CX, (H - 1 + DOOR_H) / 2, zi1], [0, Math.PI, 0]);
    // lower wall band
    for (const [x, ry] of [[xi0 + .04, HP], [xi1 - .04, -HP]]) b.add(grid(D, 3, 1.8), C.navy, [x, 1.5, cz], [0, ry, 0]).add(grid(D, .25, 2.5), C.yellow, [x + (ry > 0 ? .02 : -.02), 3.1, cz], [0, ry, 0]);
    b.add(grid(W, 3, 1.8), C.navy, [CX, 1.5, zi0 + .04]).add(grid(W, .25, 2.5), C.yellow, [CX, 3.1, zi0 + .06]);
    // columns, girders, roof trusses
    const seg = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d, 1, Math.max(1, Math.round(h / 4)), Math.max(1, Math.round(d / 4)));
    for (let i = 0; i < 6; i++) {
      const z = zi0 + 2 + i * (D - 6.6) / 5;
      for (const s of [-1, 1]) { const x = CX + s * (W / 2 - .45); b.add(seg(.25, H - 1, .9), C.steel, [x, (H - 1) / 2, z]).add(seg(.8, H - 1, .2), C.steelD, [x + s * .1, (H - 1) / 2, z]).box(1.3, .5, 1.3, C.yellow, [x, .25, z]); }
      b.add(new THREE.BoxGeometry(W, .4, .5, 12, 1, 1), C.steelD, [CX, 25.2, z]).add(new THREE.BoxGeometry(W, .35, .4, 12, 1, 1), C.steelD, [CX, 28.4, z]);
      for (let k = 0; k < 12; k++) b.box(.16, 4.3, .16, C.steelD, [CX - W / 2 + (k + .5) * W / 12, 26.8, z], [0, 0, k & 1 ? .82 : -.82]);
    }
    for (const x of [CX - 13, CX + 13]) b.add(new THREE.BoxGeometry(.6, .7, D, 1, 1, 14), C.yellow, [x, 24.6, cz]);          // crane rails
    b.add(new THREE.BoxGeometry(27, 1.1, 1.3, 8, 1, 1), C.orange, [CX, 24.3, zi0 + 7]).box(2.4, 1.2, 2, C.steelD, [CX - 6, 23.4, zi0 + 7]).cyl(.05, .05, 5, C.black, [CX - 6, 20.4, zi0 + 7], undefined, 5).box(.7, .9, .5, C.yellow, [CX - 6, 17.8, zi0 + 7]);
    // wall catwalks
    for (const s of [-1, 1]) { const x = CX + s * (W / 2 - .95); b.add(new THREE.BoxGeometry(1.5, .16, D - 1, 1, 1, 16), C.steelD, [x, 11.6, cz]); rail(b, x - s * .72, zi0 + .6, x - s * .72, zi1 - .6, 11.7); for (let i = 0; i < 9; i++) b.box(1.4, .12, .12, C.steelD, [x, 11.0, zi0 + 2 + i * 5.4], [0, 0, s * .5]); }
    b.add(new THREE.BoxGeometry(W - 3, .16, 1.5, 16, 1, 1), C.steelD, [CX, 16.2, zi0 + .8]); rail(b, xi0 + 1.6, zi0 + 1.55, xi1 - 1.6, zi0 + 1.55, 16.3);
    // control room (east wall)
    b.box(3.4, 3.6, 9, C.steel, [xi1 - 1.7, 14.6, zi1 - 9]).box(3.6, .3, 9.4, C.navy, [xi1 - 1.7, 16.5, zi1 - 9]);
    // back wall 00 + stripe
    digits(b, '00', CX, 9.4, zi0 + .14, 11.5, C.white, 0, .1); b.box(W, .5, .08, C.red, [CX, 3.7, zi0 + .1]);
    digits(b, '00', xi0 + .12, 19, cz + 4, 6, 0xb9c2cf, HP, .08); digits(b, '00', xi1 - .12, 20.5, cz - 6, 6, 0xb9c2cf, -HP, .08);
    // support frame behind the mech
    for (const s of [-1, 1]) { b.add(seg(1.1, 20, 1.1), C.navy, [MX + s * 4.4, 10, MZ - 8]).box(1.7, .8, 1.7, C.yellow, [MX + s * 4.4, .4, MZ - 8]); for (let k = 0; k < 6; k++) b.box(.2, 3.6, .2, C.steel, [MX + s * 4.4, 2.6 + k * 3.1, MZ - 9.2], [k & 1 ? .6 : -.6, 0, 0]); b.box(.3, 20, .3, C.steelD, [MX + s * 4.4, 10, MZ - 10.2]); }
    for (const y of [4.5, 9.5, 14.5, 19.5]) { b.box(9.4, .5, .7, C.steelD, [MX, y, MZ - 8]); if (y > 5 && y < 18) { b.box(9, .12, 1.6, C.steel, [MX, y + .4, MZ - 9]); rail(b, MX - 4.4, MZ - 9.8, MX + 4.4, MZ - 9.8, y + .46); } }
    hose(b, [[MX - 3, 14.8, MZ - 7.8], [MX - 3.4, 12.5, MZ - 6], [MX - 2, 13.2, MZ - 4.2]], .18, C.orange); hose(b, [[MX + 3, 14.8, MZ - 7.8], [MX + 3.2, 12, MZ - 5.8], [MX + 2, 12.8, MZ - 4.2]], .18, C.black); hose(b, [[MX + 1, 9.8, MZ - 7.8], [MX + .6, 7.2, MZ - 6], [MX + .4, 9, MZ - 3.4]], .24, C.teal);
    hose(b, [[MX - 12, .2, MZ - 10], [MX - 10, .15, MZ - 6], [MX - 7.4, .15, MZ - 7], [MX - 4.4, .3, MZ - 7.4]], .14, C.orange, 18);
    // clamp pylons (outside the launch lane)
    for (const c of CLAMPS) { const s = c[0]; if (c[1] > 3) b.add(seg(1.2, c[1] + 1.4, 1.4), C.steelD, [MX + s * 11.8, (c[1] + 1.4) / 2, MZ + c[2]]).box(1.8, .7, 2, C.yellow, [MX + s * 11.8, .35, MZ + c[2]]); else b.box(3.4, .35, 1.5, C.steelD, [MX + s * 7.6, .2, MZ + c[2]]); }
    // floor paint
    const y = .065; hazard(b, MX - 7.4, MZ - 5, MX - 7.4, MZ + 5, .5, y); hazard(b, MX + 7.4, MZ - 5, MX + 7.4, MZ + 2.5, .5, y); hazard(b, MX - 7.4, MZ + 5, MX + 4.2, MZ + 5, .5, y); hazard(b, MX - 7.4, MZ - 5, MX + 7.4, MZ - 5, .5, y);
    for (const s of [-1, 1]) { b.box(.3, .02, 22, C.white, [MX + s * 7.4, y, MZ + 17]); b.box(2.6, .02, 5.4, 0x3a4252, [MX + s * 2.6, y, MZ + .3]); }
    for (let i = 0; i < 4; i++) { const z = MZ + 9 + i * 5; for (const s of [-1, 1]) b.box(.45, .02, 2.4, C.yellow, [MX + s * .72, y, z], [0, -s * -.62, 0]); }
    for (const z of [LZ - 1.4, LZ + 1.4]) b.box(15, .05, .18, C.steelD, [LX + 4.4, .06, z]); // gantry tracks
    // hanging half-built torso + work stand (west)
    const tx = X0 + 8, tz = MZ + 4;
    b.taper(5.4, 4.2, 3.4, .75, .8, C.primer, [tx, 9, tz]).box(3, 2.2, 2.6, C.steelD, [tx, 6, tz]).taper(2.2, 1.6, .8, .7, .6, C.white, [tx + 1.3, 9.4, tz + 1.8], [.15, 0, 0]).taper(2.2, 1.6, .8, .7, .6, C.navy, [tx - 1.3, 9.4, tz + 1.8], [.15, 0, 0]).cyl(.9, .9, 1, C.steelD, [tx + 3.1, 9.8, tz], [0, 0, HP]).cyl(.9, .9, 1, C.steelD, [tx - 3.1, 9.8, tz], [0, 0, HP]).box(1.3, .8, 1.3, C.steelD, [tx, 11.4, tz]).torus(.5, .12, C.yellow, [tx, 12.1, tz]);
    for (const s of [-1, 1]) b.cyl(.06, .06, 12.6, C.black, [tx + s * 1.4, 18, tz], [0, 0, s * .11], 5).cyl(.07, .07, 1.4, C.red, [tx + s * .7, 4.6, tz + s * .5], [.3, 0, s * .3], 5);
    for (const s of [-1, 1]) for (const q of [-1, 1]) b.box(.25, 5, .25, C.yellow, [tx + s * 2.4, 2.5, tz + q * 2]); b.box(5.2, .18, 4.4, C.steel, [tx, 4.9, tz]); 
    // hanging arm
    const ax = X0 + 7, az = MZ + 14; b.cyl(.05, .05, 13, C.black, [ax, 18, az], undefined, 5).sphere(1.2, C.steelD, [ax, 11, az]).taper(1.9, 3, 1.9, .8, .8, C.white, [ax, 9, az]).cyl(.7, .7, 2, C.steelD, [ax, 7, az], [0, 0, HP]).taper(2.1, 3.4, 2.1, .75, .75, C.white, [ax, 4.9, az], [Math.PI, 0, 0]).box(1.6, .7, 1.2, C.navy, [ax, 5.4, az + .7]).box(1.2, 1, 1.1, C.steelD, [ax, 2.7, az]); for (let i = 0; i < 4; i++) b.box(.24, .9, .3, C.steelD, [ax - .45 + i * .3, 1.9, az + .3], [-.25, 0, 0]);
    b.box(3.6, .5, 3, C.yellow, [ax, .3, az]).box(3.2, .5, 2.6, C.steelD, [ax, .8, az]);
    // crates, carts, drums, benches: human scale everywhere
    for (const s of SOLIDS.slice(0, N_CRATES)) { const w = s[3] - s[0], h = s[4], d = s[5] - s[2], c = [0x6b7a4a, C.navy, C.orange, 0x8a7b5a][r() * 4 | 0], m: V3 = [(s[0] + s[3]) / 2, h / 2, (s[2] + s[5]) / 2]; b.box(w, h, d, c, m).box(w + .04, .1, d + .04, C.steelD, [m[0], h * .33, m[2]]).box(w + .04, .1, d + .04, C.steelD, [m[0], h * .8, m[2]]).box(w * .4, h * .3, d + .05, C.white, [m[0], h * .55, m[2]]); }
    const cart = (x: number, z: number, ry: number, col: number) => { const c = Math.cos(ry), s = Math.sin(ry), P = (lx: number, ly: number, lz: number): V3 => [x + lx * c + lz * s, ly, z - lx * s + lz * c]; b.box(1, .78, .5, col, P(0, .55, 0), [0, ry, 0]).box(1.08, .05, .58, C.steelD, P(0, .97, 0), [0, ry, 0]); for (let i = 0; i < 3; i++) b.box(.9, .03, .03, C.white, P(0, .38 + i * .22, .27), [0, ry, 0]); for (const q of [-.4, .4]) for (const e of [-.18, .18]) b.cyl(.07, .07, .05, C.black, P(q, .08, e), [0, ry, HP], 8); b.box(.3, .12, .2, C.yellow, P(-.25, 1.05, 0), [0, ry, .1]).cyl(.03, .03, .4, C.steel, P(.2, 1.02, 0), [HP, ry, 0], 6); };
    cart(MX + 9.4, MZ + 9.6, .4, C.red); cart(MX - 9, MZ + 7.4, -1.2, C.red); cart(MX - 9.6, MZ - 1.5, 1.4, C.teal); cart(MX + 11, MZ + 13.4, 1.7, C.orange); repairJob(b, MX + 1, 9.96, MZ - 9, -Math.PI / 2);
    for (let i = 0; i < 7; i++) b.cyl(.3, .3, .9, [C.teal, C.red, C.navy][i % 3], [X1 - 2.6 - (i % 3) * .68, .5, MZ + 24 - (i / 3 | 0) * .7], undefined, 10);
    for (let i = 0; i < 5; i++) b.cyl(.13, .13, 1.6, i % 2 ? C.green : C.white, [X0 + 2 + i * .34, .85, MZ - 14], undefined, 8);
    for (const [x, z] of [[MX - 8.6, MZ + 11], [MX + 8.3, MZ + 9], [MX - 8.4, MZ + 21], [MX + 8.4, MZ + 21], [MX + 8.4, MZ + 25], [MX - 8.4, MZ + 25]]) b.cyl(.04, .2, .62, C.orange, [x, .37, z], undefined, 8).box(.44, .05, .44, C.black, [x, .08, z]);
    // missiles on a trolley
    { const x = X1 - 7, z = MZ + 12.5; b.box(1.8, .2, 5, C.yellow, [x, .55, z]); for (const q of [-2, 2]) for (const e of [-.8, .8]) b.cyl(.25, .25, .2, C.black, [x + e, .28, z + q], [0, 0, HP], 10); for (let i = 0; i < 3; i++) b.cyl(.26, .26, 4, C.white, [x - .6 + i * .6, .95, z], [HP, 0, 0], 10).cyl(.02, .26, .7, C.red, [x - .6 + i * .6, .95, z + 2.35], [HP, 0, 0], 10).box(.7, .05, .5, C.steelD, [x - .6 + i * .6, .95, z - 1.8]); }
    // pipes and cabinets along the walls
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.add(new THREE.CylinderGeometry(.14, .14, D - 2, 6, 12), [C.teal, C.steel, C.orange][i], [CX + s * (W / 2 - .25), 8.4 + i * .42, cz], [HP, 0, 0]);
    for (let i = 0; i < 7; i++) b.box(.6, 2.1, 1.2, i % 3 ? C.steel : C.teal, [xi0 + .32, 1.1, MZ - 12 + i * 1.3]).box(.05, .5, .6, C.black, [xi0 + .65, 1.6, MZ - 12 + i * 1.3]);
    return b.build();
  }

  private buildGlow(b: GB) {
    for (const L of LAMPS) L.p[1] > 20 ? b.box(2.2, .15, 1.1, 0xe8f6ff, [L.p[0], L.p[1] - .4, L.p[2]]) : b.sphere(.22, 0xffd08a, [L.p[0], L.p[1], L.p[2]], [1, 1, 1], 6);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.box(.12, .1, 2.6, 0x9fd4ff, [CX + s * 20.6, 11.4, Z0 + 6 + i * 9.6]);
    for (let i = 0; i < 4; i++) b.box(.06, 1.6, 1.7, 0xffcf8a, [X1 - 4.5, 14.9, Z1 - 13.3 + i * 2.1]);
    for (let i = 0; i < 7; i++) b.box(.04, .1, .3, i % 2 ? 0x55ff99 : 0xff5533, [X0 + 1.74, 1.7, MZ - 12 + i * 1.3]);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.box(.22, .05, .5, 0x4fd2ff, [MX + s * 6.6, .08, MZ + 8 + i * 3.8]); // launch lane lights
    for (const B of BEACONS) b.cyl(.16, .2, .3, 0xff8a20, [B[0], B[1], B[2]], undefined, 8);
    return b.build();
  }
  private buildShafts() {
    const b = new GB();
    for (let i = 0; i < 4; i++) { const L = LAMPS[i], len = L.p[1] - 1.5; b.add(new THREE.CylinderGeometry(.9, 5.2, len, 16, 5, true), i < 2 ? 0x1c2733 : 0x121a26, [L.p[0], L.p[1] - .5 - len / 2, L.p[2]]); }
    const g = b.build(), p = g.attributes.position, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) { const k = clamp((p.getY(i) - 3) / 23, 0, 1) ** 1.6; c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    return g;
  }
  private buildSigns() {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const x = cv.getContext('2d')!;
    const F = '"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif';
    const S: [string, string, string, string][] = [['第零格納庫', 'HANGAR 00', '#22335c', '#e8ecf2'], ['頭上注意', 'CAUTION OVERHEAD', '#e5aa22', '#15171c'], ['機体発進路', 'KEEP LANE CLEAR', '#b52f27', '#ffffff'], ['昇降機', 'GANTRY LIFT ▲', '#e8ecf2', '#22335c'], ['搭乗口', 'COCKPIT ACCESS', '#e8ecf2', '#b52f27'], ['火気厳禁', 'NO OPEN FLAME', '#b52f27', '#ffe9c0'], ['整備中', 'UNDER REPAIR', '#e5aa22', '#15171c'], ['型式 00 全高 18.0m', 'TYPE-00  MASS 61.4 t', '#1b2230', '#9fd8ff']];
    S.forEach(([a, e, bg, fg], i) => { const X = (i % 2) * 512, Y = (i >> 1) * 128; x.fillStyle = bg; x.fillRect(X, Y, 512, 128); x.strokeStyle = fg; x.lineWidth = 5; x.strokeRect(X + 8, Y + 8, 496, 112); x.fillStyle = fg; x.textAlign = 'center'; x.font = `900 ${a.length > 8 ? 42 : 58}px ${F}`; x.fillText(a, X + 256, Y + 70, 470); x.font = `bold 28px ${F}`; x.fillText(e, X + 256, Y + 106, 470); });
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const pos: number[] = [], uv: number[] = []; const v = new THREE.Vector3(), q = new THREE.Quaternion();
    const put = (i: number, w: number, at: V3, ry: number) => { const h = w / 4, u0 = (i % 2) / 2, v1 = 1 - (i >> 1) / 4; q.setFromAxisAngle(UP, ry); for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { v.set((a - .5) * w, (b - .5) * h, 0).applyQuaternion(q); pos.push(v.x + at[0], v.y + at[1], v.z + at[2]); uv.push(u0 + a / 2, v1 - (1 - b) / 4); } };
    const HP = Math.PI / 2;
    put(0, 9, [CX, 27, Z1 + .36 + 1], 0); put(0, 6, [CX, 18.8, Z0 + 1.2], 0); put(1, 3.6, [X0 + 1.2, 5, MZ + 4], HP); put(2, 4.4, [X1 - 1.2, 5, MZ + 16], -HP); put(5, 3, [X1 - 1.2, 5, MZ + 23], -HP); put(6, 2.6, [X0 + 8, 4.4, MZ + 6.25], 0);
    put(7, 3.4, [MX - 9.3, 2.5, MZ + 5.2], .35); put(7, 3.4, [MX + 4.4, 5.2, MZ - 7.4], 0); put(2, 4, [X0 + 1.2, 5, MZ + 18], HP); put(3, 2.4, [X1 - 1.2, 5, LZ], -HP);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, color: 0x9aa4b4 }));
  }
  private buildGantry() {
    const b = new GB(), L = LX - LS - .14, R = LX + LS + .14, N = LZ - LS - .14, S = LZ + LS + .14, top = 12.6, seg = (h: number) => new THREE.BoxGeometry(.2, h, .2, 1, 6, 1), BY = BRIDGE_Y - .15;
    for (const x of [L, R]) for (const z of [N, S]) b.add(seg(top), C.yellow, [x, top / 2, z]).box(.6, .25, .6, C.steelD, [x, .13, z]);
    for (const y of [2.3, 5.3, BY, 12.5]) { b.box(R - L, .14, .14, C.steel, [LX, y, S]).box(.14, .14, S - N, C.steel, [R, y, LZ]); if (y !== BY) b.box(.14, .14, S - N, y === 5.3 ? C.yellow : C.steel, [L, y, LZ]).box(R - L, .14, .14, C.steel, [LX, y, N]); }
    for (let i = 0; i < 3; i++) { const y0 = [2.3, 5.3, BY][i], h = [3, BY - 5.3, 12.5 - BY][i], a = Math.atan2(S - N, h); b.box(.08, Math.hypot(h, S - N), .08, C.steelD, [R, y0 + h / 2, LZ], [a, 0, 0]).box(.08, Math.hypot(h, S - N), .08, C.steelD, [R, y0 + h / 2, LZ], [-a, 0, 0]); }
    b.box(1.4, .8, 1.2, C.steelD, [LX + .6, 13.1, LZ]).cyl(.35, .35, .5, C.orange, [LX - .5, 13, LZ], [Math.PI / 2, 0, 0]);
    b.box(.3, .3, S - N, C.steelD, [LX, 12.6, LZ]);
    // base fence
    for (let i = 0; i < 11; i++) { const t = i / 10; b.box(.03, 2.1, .03, C.steel, [lerp(L, R, t), 1.1, N]).box(.03, 2.1, .03, C.steel, [L, 1.1, lerp(N, S, t)]).box(.03, 2.1, .03, C.steel, [R, 1.1, lerp(N, S, t)]); }
    b.box(.3, 1.4, .2, C.steelD, [R, .7, S + .1]).box(.26, .3, .1, C.yellow, [R, 1.25, S + .17]);
    // height marks you ride past
    for (let y = 2; y <= 10; y += 2) { digits(b, String(y), L - .02, y + .32, N + .32, .34, C.white, Math.PI / 2, .03); b.box(.04, .04, .5, C.white, [L - .02, y, N + .3]); }
    for (let y = 1; y < 12; y++) b.box(.24, .06, .24, C.black, [L, y, N]).box(.24, .06, .24, C.black, [R, y, S]);
    // bridge
    const bx0 = PX1 - .4, bx1 = LX - LS - .03, bw = bx1 - bx0, bcx = (bx0 + bx1) / 2, bz = (BZ0 + BZ1) / 2;
    b.box(bw, .1, BZ1 - BZ0, C.steel, [bcx, BRIDGE_Y - .05, bz]).box(bw, .3, .14, C.yellow, [bcx, BRIDGE_Y - .2, BZ0]).box(bw, .3, .14, C.yellow, [bcx, BRIDGE_Y - .2, BZ1]);
    for (let i = 0; i < 16; i++) b.box(.03, .012, BZ1 - BZ0 - .2, C.steelD, [bx0 + (i + .5) * bw / 16, BRIDGE_Y + .003, bz]);
    rail(b, bx0, BZ0 + .02, bx1, BZ0 + .02, BRIDGE_Y); rail(b, bx0, BZ1 - .02, bx1, BZ1 - .02, BRIDGE_Y);
    b.box(.16, Math.hypot(4, 4), .16, C.steelD, [L - 1.9, BRIDGE_Y - 2.2, bz], [0, 0, Math.PI / 4]).box(.2, 1.1, .16, C.steelD, [L - .06, BRIDGE_Y + .6, BZ1 + .02]);
    // hatch platform + ladder
    const pw = PX1 - PX0, pd = PZ1 - PZ0, pcx = (PX0 + PX1) / 2, pcz = (PZ0 + PZ1) / 2;
    b.box(pw, .12, pd, C.steel, [pcx, HATCH_Y - .06, pcz]).box(pw, .22, .1, C.yellow, [pcx, HATCH_Y - .14, PZ1]).box(.1, .22, pd, C.yellow, [PX0, HATCH_Y - .14, pcz]).box(.1, .22, pd, C.yellow, [PX1, HATCH_Y - .14, pcz]);
    for (let i = 0; i < 9; i++) b.box(pw / 9, .015, .22, i & 1 ? C.black : C.yellow, [PX0 + (i + .5) * pw / 9, HATCH_Y + .006, PZ0 + .12]);
    rail(b, PX0, PZ0 + .15, PX0, PZ1, HATCH_Y); rail(b, PX0, PZ1, PX1, PZ1, HATCH_Y); rail(b, PX1, PZ0 + .15, PX1, MZ + 4.42, HATCH_Y);
    for (const z of [MZ + 4.68, MZ + 5.22]) { b.box(.07, 3.9, .07, C.yellow, [PX1 + .06, BRIDGE_Y + 1.95, z]); }
    for (let i = 0; i < 10; i++) b.cyl(.022, .022, .54, C.white, [PX1 + .06, BRIDGE_Y + .22 + i * .28, MZ + 4.95], [Math.PI / 2, 0, 0], 6);
    for (const z of [BZ0 + .1, BZ1 - .1]) b.box(.14, 2.7, .14, C.steelD, [bx0 + .05, BRIDGE_Y + 1.35, z]); b.box(.12, .12, 2.2, C.steelD, [bx0 + .05, BRIDGE_Y + 2.5, bz]);
    // umbilicals hanging from the bridge to the chest
    hose(b, [[bx0 + 1.8, BRIDGE_Y - .2, BZ0], [bx0 + 1.6, BRIDGE_Y - 1.4, MZ + 3.6], [MX + 2.2, BRIDGE_Y - .6, MZ + 2.4]], .09, C.orange, 10); hose(b, [[bx0 + 2.2, BRIDGE_Y - .2, BZ0], [bx0 + 2.3, BRIDGE_Y - 1.8, MZ + 3.6], [MX + 2.6, BRIDGE_Y - .9, MZ + 2.3]], .07, C.black, 10);
    return b.build();
  }
  private buildLift() {
    const b = new GB(), s = LS - .06, y = 0;
    b.box(2 * s, .1, 2 * s, C.steel, [0, -.05, 0]).box(2 * s, .2, .12, C.yellow, [0, -.14, -s]).box(2 * s, .2, .12, C.yellow, [0, -.14, s]);
    for (let i = 0; i < 14; i++) b.box(.03, .012, 2 * s - .5, C.steelD, [-s + (i + .5) * 2 * s / 14, .003, 0]);
    for (let i = 0; i < 12; i++) { const x = -s + (i + .5) * 2 * s / 12, c = i & 1 ? C.black : C.yellow; b.box(2 * s / 12, .014, .2, c, [x, .005, s - .1]).box(2 * s / 12, .014, .2, c, [x, .005, -s + .1]).box(.2, .014, 2 * s / 12, c, [-s + .1, .005, x]); }
    rail(b, s, -s, s, s, y); rail(b, -s, -s, s, -s, y); rail(b, -s, BZ1 - LZ, -s, s, y);
    b.box(.34, 1, .2, C.steelD, [-.5, .5, -s + .14]).box(.38, .1, .3, C.yellow, [-.5, 1.03, -s + .16], [.4, 0, 0]).cyl(.05, .05, .06, 0x40ff80, [-.58, 1.1, -s + .18], [.4, 0, 0], 8).cyl(.05, .05, .06, C.red, [-.42, 1.1, -s + .18], [.4, 0, 0], 8);
    for (const q of [-1, 1]) for (const e of [-1, 1]) b.box(.2, .34, .2, C.steelD, [q * (s + .02), .1, e * (s + .02)]);
    return b.build();
  }
}

const CZ = HANGAR.z, UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _base = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _c = new THREE.Color();
/** crates etc.: x0,y0,z0,x1,y1,z1. First N_CRATES are also drawn as crates. */
const N_CRATES = 13;
const SOLIDS: [number, number, number, number, number, number][] = ([
  [X0 + 2, 0, MZ + 20.5, 2.4, 1.8, 2.2], [X0 + 4.8, 0, MZ + 21, 1.6, 1.2, 1.6], [X0 + 2.3, 0, MZ + 23.4, 1.5, 1.5, 1.5], [X1 - 4, 0, MZ + 18.6, 2.4, 2.2, 2], [X1 - 5.6, 0, MZ + 19, 1.2, 1, 1.2],
  [X0 + 2, 0, MZ - 18, 3, 2.4, 2.4], [X0 + 5.6, 0, MZ - 18, 2, 1.6, 2], [X1 - 5, 0, MZ - 18, 3, 2.6, 3], [X1 - 8.4, 0, MZ - 17.6, 2.4, 1.6, 2], [X1 - 3.4, 0, MZ - 12, 2, 1.6, 2.4],
  [MX - 12.6, 0, MZ + 10.4, 1.4, 1, 1], [MX - 12.4, 0, MZ + 22, 1.8, 1.2, 1.4], [X1 - 4, 0, MZ + 8, 1.8, 1.4, 1.6],
  [X1 - 8, 0, MZ + 10, 2, 1.3, 5], [X0 + 5.4, 0, MZ + 12.4, 3.4, 1.1, 3], [X0 + 1, 0, MZ - 13, .7, 2.2, 9.5], [MX - 5, 0, MZ - 8.6, 1.2, 20, 1.2], [MX + 3.8, 0, MZ - 8.6, 1.2, 20, 1.2],
] as number[][]).map(a => [a[0], a[1], a[2], a[0] + a[3], a[1] + a[4], a[2] + a[5]] as [number, number, number, number, number, number]);
/** side, y, z offset, x offset when closed, scale */
const CLAMPS = [[-1, 13.2, -2, 6.6, 1.2], [1, 13.2, -2, 6.6, 1.2], [-1, 1, 1.2, 4.6, .9], [1, 1, 1.2, 4.6, .9], [-1, 1, -1.6, 4.6, .9], [1, 1, -1.6, 4.6, .9]];
const BEACONS: V3[] = [[CX - 14.4, 10, Z1 - 1.6], [CX + 14.4, 10, Z1 - 1.6], [X0 + 2.4, 13.6, MZ + 2], [X1 - 2.4, 13.6, MZ - 6], [MX - 4.4, 20.3, MZ - 8], [MX + 4.4, 20.3, MZ - 8]];
const OR = 0xe2762c, BL = 0x3d64a8, OL = 0x7c8450, WHT = 0xe9e6dc, YL = 0xf0c22e, RED = 0xc23a30, GRN = 0x3f9a5c;
/** r: yaw (0 faces -Z) */
const FOLK: CrewMember[] = ([
  { x: MX - 9, z: MZ + 6.25, r: Math.PI, a: 'work', c: OR, c2: YL, hat: 2 }, { x: MX - 10.6, z: MZ + 8, r: -1, a: 'tablet', c: BL, c2: WHT, hat: 3 }, { x: MX + 10, z: MZ + 8.6, r: 2.8, a: 'weld', c: 0x8a5a3a, c2: 0x5b6472, hat: 4 },
  { x: MX - 9.8, z: MZ + 10, r: 0, a: 'walk', l: 13, c: OL, c2: YL, hat: 1 }, { x: MX + 9.2, z: MZ + 15.6, r: .9, a: 'salute', c: OL, c2: RED, hat: 3 }, { x: MX - 7.9, z: MZ + 23.2, r: 0, a: 'signal', c: BL, c2: YL, hat: 1 },
  { x: X1 - 1.9, z: MZ + 1, r: Math.PI / 2, a: 'rail', c: BL, c2: WHT, hat: 3, y: 11.7 }, { x: X0 + 1.9, z: MZ - 6, r: -Math.PI / 2, a: 'rail', c: OR, c2: GRN, hat: 2, y: 11.7 }, { x: X0 + 8.8, z: MZ + 5.6, r: .3, a: 'work', c: OR, c2: YL, hat: 2, y: 5 }, { x: MX + 1, z: MZ - 9, r: -Math.PI / 2, a: 'work', c: BL, c2: RED, hat: 1, y: 9.96 },
] as (Omit<CrewMember, 'y'> & { y?: number })[]).map(f => ({ ...f, y: f.y ?? .04 }));

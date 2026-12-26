import * as THREE from 'three';
import { AVENUE_X, HELIPAD, RIVER, N_BLOCKS, blockCenter } from '../core/layout';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { rng } from '../core/rng';
import { worldMat, SunMap } from './mats';
import { APRON, KERB, groundHeight, inFlat } from './ground';
import { City, isLot, isPark } from './buildings';
import { Solids } from './solids';
import type { Spot } from './ambient';
import { U } from './mats';

const TYPES = ['lamp', 'pole', 'signal', 'vend', 'rail', 'tree', 'sedan', 'van'] as const;
type TN = typeof TYPES[number];
const FAR: Record<TN, number> = { lamp: 210, pole: 210, signal: 210, vend: 90, rail: 100, tree: 270, sedan: 220, van: 220 };
interface Prop { t: TN; k: number; x: number; y: number; z: number; yaw: number; s: number; st: 0 | 1 | 2; hp: number; car: boolean; wires?: number[] }
interface Dyn { p: Prop; fall: boolean; t: number; ax: THREE.Vector3; pos: THREE.Vector3; vel: THREE.Vector3; q: THREE.Quaternion; w: number; q0: THREE.Quaternion }

function geos(): Record<TN, THREE.BufferGeometry> {
  const s = 0x8b919c, H = Math.PI / 2;
  const car = (van: boolean) => { const g = new GB(), h = van ? 1.05 : .62, w = 1.7, l = van ? 4.3 : 4.4, W = 0xffffff, gl = 0x26333f;
    g.box(w, .56, l, W, [0, .56, 0]).box(w + .04, .16, l + .1, 0x3a3c44, [0, .34, 0]);
    if (van) g.taper(w, h, l * .84, .88, .92, gl, [0, .84 + h / 2, .25]).box(w * .9, .1, l * .74, W, [0, .87 + h, .27]).box(w + .02, .5, 1.5, W, [0, 1.1, 1.3]); else g.taper(w * .96, h, l * .55, .8, .66, gl, [0, .84 + h / 2, .2]).box(w * .76, .07, l * .36, W, [0, .86 + h, .2]);
    for (const x of [-1, 1]) { g.box(.36, .16, .06, 0xfff6d8, [x * .58, .66, -l / 2 - .02]).box(.3, .2, .06, 0xd02a24, [x * .62, .68, l / 2 + .02]).box(.2, .12, .1, W, [x * .95, .98, -l * .2]); for (const z of [-1, 1]) g.cyl(.32, .32, .2, 0x1b1c20, [x * .78, .32, z * l * .31], [0, 0, H], 8).box(.21, .2, .2, 0xb8bcc4, [x * .78, .32, z * l * .31]); }
    return g.box(.42, .16, .04, 0xf4f4ee, [0, .5, -l / 2 - .06]).box(.42, .16, .04, 0xf4f4ee, [0, .5, l / 2 + .06]).build(); };
  // canopy: lumpy blobs shaded dark underneath to sunny on top, with loose leaf tufts breaking the outline
  const tree = new GB().cyl(.1, .18, 2.7, 0x6d5648, [0, 1.35, 0], [0, 0, 0], 5).cyl(.05, .08, 1.3, 0x6d5648, [.4, 2.9, .1], [0, 0, -.7], 4); const R = rng(3), blob = (r: number, x: number, y: number, z: number) => { const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const h = 1 + Math.sin(p.getX(i) * 7.3 + p.getY(i) * 5.1 + x * 9) * Math.cos(p.getZ(i) * 6.7 + p.getY(i) * 3) * .17; p.setXYZ(i, p.getX(i) * h, p.getY(i) * h * .86, p.getZ(i) * h); } tree.add(g, 0xffffff, [x, y, z]); };
  blob(1.4, 0, 4.1, 0); for (let i = 0; i < 2; i++) { const a = i * 2.7 + .4; blob(1.1 + R() * .25, Math.cos(a) * 1.05, 3.05 + i * .42, Math.sin(a) * 1.05); }
  for (let i = 0; i < 22; i++) { const a = R() * 6.28, e = R() * 2 - .7, r = 1.75 + R() * .3; tree.add(new THREE.CircleGeometry(.2 + R() * .16, 3, 0, 2.1).setIndex([0, 1, 3]), 0xffffff, [Math.cos(a) * Math.cos(e) * r, 3.75 + Math.sin(e) * 1.45, Math.sin(a) * Math.cos(e) * r], [R() * 3, a, R() * 3]); }
  const TG = tree.build(); { const p = TG.attributes.position, c = TG.attributes.color, n = TG.attributes.normal, lo = new THREE.Color(0x2f6a40), mi = new THREE.Color(0x5c9a45), hi = new THREE.Color(0xa3bf55), q = new THREE.Color(); for (let i = 0; i < p.count; i++) { if (c.getX(i) < .9) continue; const y = (p.getY(i) - 2.3) / 3.2 + (-p.getX(i) + p.getZ(i)) * .09; q.copy(lo).lerp(mi, Math.min(1, Math.max(0, y * 2))).lerp(hi, Math.min(1, Math.max(0, y * 2 - 1))); c.setXYZ(i, q.r, q.g, q.b); if (Math.hypot(p.getX(i), p.getZ(i)) > .3) { const l = new THREE.Vector3(p.getX(i), (p.getY(i) - 3.6) * 1.2, p.getZ(i)).normalize().lerp(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)), .45).normalize(); n.setXYZ(i, l.x, l.y, l.z); } } }
  const pole = new GB().cyl(.13, .19, 10, 0xa9a5a2, [0, 5, 0], [0, 0, 0], 7).box(1.9, .1, .1, s, [0, 9.4, 0]).box(1.5, .1, .1, s, [0, 8.5, 0]).cyl(.27, .27, .85, 0xb9bec6, [.45, 7.5, 0], [0, 0, 0], 8).box(.4, .06, .06, s, [.25, 7.2, 0]).box(.42, 1, .05, 0xf0c040, [0, 2.1, -.2]).box(.44, .16, .06, 0x2a2a30, [0, 2.1, -.2]); for (const x of [-.85, 0, .85]) pole.box(.07, .2, .07, 0xf2f0ea, [x, 9.55, 0]);
  const rail = new GB().box(2, .06, .06, 0xf0efe8, [0, .8, 0]).box(2, .05, .05, 0xf0efe8, [0, .45, 0]); for (const x of [-.95, .95]) rail.box(.07, .82, .07, 0xf0efe8, [x, .41, 0]);
  return {
    lamp: new GB().cyl(.06, .1, 7, 0x59636e, [0, 3.5, 0], [0, 0, 0], 6).box(.08, .08, 2, 0x59636e, [0, 7, -.95]).box(.3, .12, .75, 0x7b858f, [0, 7, -2]).box(.24, .04, .6, 0xfff0c0, [0, 6.92, -2]).box(.28, .9, .28, 0x4b545e, [0, .45, 0]).build(),
    pole: pole.build(), rail: rail.build(), tree: TG, sedan: car(false), van: car(true),
    signal: new GB().cyl(.09, .12, 6, s, [0, 3, 0], [0, 0, 0], 6).box(.1, .1, 4.4, s, [0, 5.8, -2.2]).box(1.25, .42, .24, 0x3c454c, [0, 5.75, -3.9]).box(.28, .28, .04, 0x39d6a2, [-.38, 5.75, -3.76]).box(.28, .28, .04, 0x6a5a22, [0, 5.75, -3.76]).box(.28, .28, .04, 0x6a2622, [.38, 5.75, -3.76]).box(.3, .62, .22, 0x3c454c, [.2, 2.7, 0]).box(.2, .22, .04, 0xe04a3a, [.2, 2.85, .12]).box(1.7, .4, .05, 0x2a63b0, [0, 5.2, -1.6], [0, H, 0]).build(),
    vend: new GB().box(1, 1.83, .7, 0xffffff, [0, .915, 0]).box(.84, .95, .03, 0xe8f3f6, [0, 1.25, -.36]).box(.84, .05, .05, 0x8a9096, [0, 1.42, -.37]).box(.84, .05, .05, 0x8a9096, [0, 1.08, -.37]).box(.6, .16, .04, 0x24262c, [-.08, .35, -.36]).box(.12, .3, .05, 0x2c3036, [.36, .66, -.36]).box(.7, .2, .04, 0xc8402f, [-.06, 1.22, -.38]).box(.7, .2, .04, 0x3f8f5a, [-.06, 1.55, -.38]).build(),
  };
}
const CARS = [0xf2f2ee, 0xe9e9e6, 0x2d3038, 0xa9afb6, 0xb23a32, 0x2f5f94, 0xd8c48a, 0x6f9a8a], VEND = [0xd23a30, 0xf2f2f0, 0x2c62ac];
/** speed lost by a car running into it */
const MASS: Record<TN, number> = { lamp: .1, pole: .24, signal: .14, vend: .2, rail: .04, tree: .26, sedan: .35, van: .42 };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _u = new THREE.Vector3(), _c = new THREE.Color();

export class Props {
  list: Prop[] = []; /** burning wrecks and cars left with hazard lights on */ fires: Spot[] = []; hazards: Spot[] = []; private by = {} as Record<TN, { mesh: THREE.InstancedMesh; M: Float32Array; C: Float32Array; M0: Float32Array; C0: Float32Array; n: number; items: Prop[] }>;
  private grid = new Map<number, Prop[]>(); private dyn: Dyn[] = []; private dirty = true; private cam = new THREE.Vector3(1e9, 0, 0); private fwd = new THREE.Vector3();
  private wire: THREE.LineSegments; private wire0: Float32Array;
  constructor(group: THREE.Group, solids: Solids, city: City, sun: SunMap, pylonWires: number[]) {
    const R = rng(99), add = (t: TN, x: number, z: number, yaw: number, s = 1, col = 0xffffff, y = KERB) => { const p: Prop = { t, k: 0, x, y, z, yaw, s, st: 0, hp: 90, car: t === 'sedan' || t === 'van' }; (p as any).col = col; this.list.push(p); return p; };
    const parked = (x: number, z: number, yaw: number, y = 0) => { add(R() < .72 ? 'sedan' : 'van', x, z, yaw, 1, CARS[R() * CARS.length | 0], y); };
    const poles: Prop[][] = []; const HP = Math.PI / 2;
    for (let i = 0; i < N_BLOCKS; i++) for (let j = 0; j < N_BLOCKS; j++) {
      const x = blockCenter(i), z = blockCenter(j), av = x + 26 === AVENUE_X || x - 26 === AVENUE_X;
      // x-facing kerbs (N-S roads): lamps + trees. local -Z of the prop points to the road
      for (const s of [-1, 1]) { const yaw = s > 0 ? -HP : HP, kx = x + s * 20.55; add('lamp', kx, z + s * 9, yaw); if (x + s * 26 === AVENUE_X) { for (const o of [-14, -4.5, 4, 14]) add('tree', x + s * 20.2, z + o, R() * 6, .95 + R() * .35); } for (let k = -3; k <= 3; k++) if (R() < .3) add('rail', kx + s * .1, z + k * 4.2 + 1, HP); }
      // E-W roads: utility poles along the south side of each block
      const row: Prop[] = [add('pole', x - 13, z + 20.4, HP), add('pole', x + 13, z + 20.4, HP)]; (poles[j] ??= []).push(...row);
      for (let k = -3; k <= 3; k++) if (R() < .3) add('rail', x + k * 4.2, z - 20.65, 0);
      add('signal', x + 20.4, z + 20.4, 0); if ((i + j) % 2) add('signal', x - 20.4, z - 20.4, Math.PI);
      if (!isPark(i, j) && !isLot(i, j)) { if (R() < .75) { const o = -12 + R() * 24, c = VEND[R() * 3 | 0]; add('vend', x + 19.0, z + o, -HP, 1, c); if (R() < .6) add('vend', x + 19.0, z + o + 1.08, -HP, 1, VEND[R() * 3 | 0]); } if (R() < .5) add('vend', x - 12 + R() * 24, z + 19.0, Math.PI, 1, VEND[R() * 3 | 0]); }
      // kerb-parked cars on side streets only
      if (!av) for (let k = 0; k < 2; k++) if (R() < .42) parked(x + 22.05, z - 9 + k * 11 + R() * 4, 0); for (let k = 0; k < 2; k++) if (R() < .35) parked(x - 9 + k * 11 + R() * 4, z + 22.05, HP);
      // abandoned / burnt out on the side streets, slewed against the kerb; the lane centre stays drivable
      if (!av && R() < .5) { const wreck = R() < .45, s = R() < .5 ? 1 : -1, px = x + 26 + s * 3.7, pz = z + 1.5 + R() * 4 - s * 9, yaw = (R() - .5) * .5, p = add(R() < .7 ? 'sedan' : 'van', px, pz, yaw, 1, wreck ? 0x2b2522 : CARS[R() * CARS.length | 0], 0); const live = () => p.st === 0; if (wreck) this.fires.push({ x: px, y: .8, z: pz - 1.1, alive: live }); else for (const q of [-1, 1]) this.hazards.push({ x: px + q * .7 * Math.cos(yaw) + 2.26 * Math.sin(yaw), y: .72, z: pz + 2.26 * Math.cos(yaw) - q * .7 * Math.sin(yaw), alive: live }); }
      if (isLot(i, j)) for (let k = 0; k < 11; k++) for (const s of [-1, 0, 1]) if (R() < .68) parked(x - 15 + k * 3, z + s * 11, s > 0 ? Math.PI : 0, KERB);
      if (isPark(i, j)) for (let k = 0; k < 26; k++) { const a = R() * 6.28, r = 12.5 + R() * 5, tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r; if (Math.hypot(tx - HELIPAD.x, tz - HELIPAD.z) > 12) add('tree', tx, tz, a, .8 + R() * .7); }
    }
    for (let k = 0; k < 114; k++) { const t = -1 + (k % 38) / 19 + R() * .03, w = k / 38 | 0, x = w === 0 ? t * 420 : w === 1 ? -345 + 34 * Math.sin(t * 420 * .0085) + 13 * Math.sin(t * 420 * .021 + 1) + 32 + R() * 4 : 262 + R() * 9, z = w === 0 ? 318 + 26 * Math.sin(x * .0052) - 17 - R() * 5 : w === 1 ? t * 420 : t * 330; /* rows along motorway, river and city edge */ if (inFlat(x, z) || (z > RIVER.z0 - 3 && z < RIVER.z1 + 3) || (x > APRON.x0 - 25 && x < APRON.x1 + 25 && z > APRON.z0 - 25 && z < 0)) continue; add('tree', x, z, R() * 6, 1.4 + R() * 1.3, 0xffffff, groundHeight(x, z) - .1); }
    // instancing
    const mat = worldMat('plain'), leaf = worldMat('tree', { side: THREE.DoubleSide }), gs = geos();
    for (const t of TYPES) {
      const items = this.list.filter(p => p.t === t), n = items.length, mesh = new THREE.InstancedMesh(gs[t], t === 'tree' ? leaf : mat, n), C = new Float32Array(n * 3); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      mesh.frustumCulled = false; mesh.castShadow = t !== 'rail' && t !== 'vend'; mesh.receiveShadow = true; mesh.name = t; group.add(mesh);
      const e = this.by[t] = { mesh, M: new Float32Array(n * 16), C, M0: new Float32Array(0), C0: new Float32Array(0), n, items };
      items.forEach((p, k) => { p.k = k; _c.setHex((p as any).col).toArray(C, k * 3); this.set(p, _p.set(p.x, p.y, p.z), _q.setFromAxisAngle(UP, p.yaw), _s.setScalar(p.s)); });
      e.M0 = e.M.slice(); e.C0 = C.slice();
    }
    for (const p of this.list) { const k = this.key(p.x, p.z); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(p); if (p.car) { const ew = Math.abs(Math.sin(p.yaw)) > .5, a = ew ? 2.2 : .87, b = ew ? .87 : 2.2; const q = { x0: p.x - a, z0: p.z - b, x1: p.x + a, z1: p.z + b }; solids.add({ ...q, y0: p.y, y1: p.y + (p.t === 'van' ? 1.9 : 1.5), kind: 'static', id: 10000 + this.list.indexOf(p), on: () => p.st === 0 }); sun.boxes.push({ ...q, h: 0, soft: .9, on: () => true }); } }
    // sagging wires between consecutive poles
    const w: number[] = [...pylonWires];
    for (const row of poles) for (let i = 0; i < row.length - 1; i++) { const a = row[i], b = row[i + 1]; for (const [h, o] of [[9.6, -.85], [9.6, 0], [9.6, .85], [8.55, .5]]) { const v = w.length / 3; for (let s = 0; s < 5; s++) for (const u of [s / 5, (s + 1) / 5]) w.push(a.x + (b.x - a.x) * u, KERB + h - 3 * u * (1 - u), a.z + o); (a.wires ??= []).push(v); (b.wires ??= []).push(v); } }
    const wm = new THREE.LineBasicMaterial({ color: 0x3a3842 }); wm.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z+=sin(uTime*1.4+position.x*.21+position.y)*.06; transformed.y+=sin(uTime*1.9+position.x*.3)*.03;'); };
    this.wire0 = new Float32Array(w); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.wire0.slice(), 3)); this.wire = new THREE.LineSegments(g, wm); this.wire.frustumCulled = false; this.wire.name = 'wires'; group.add(this.wire);
  }
  private key(x: number, z: number) { return Math.floor((x + 2048) / 12) * 512 + Math.floor((z + 2048) / 12); }
  private set(p: Prop, pos: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3) { _m.compose(pos, q, s).toArray(this.by[p.t].M, p.k * 16); this.dirty = true; }
  private each(x: number, z: number, r: number, f: (p: Prop) => void) { for (let a = Math.floor((x - r + 2048) / 12); a <= Math.floor((x + r + 2048) / 12); a++) for (let b = Math.floor((z - r + 2048) / 12); b <= Math.floor((z + r + 2048) / 12); b++) { const c = this.grid.get(a * 512 + b); if (c) for (const p of c) if (p.st === 0 && (p.x - x) ** 2 + (p.z - z) ** 2 < (r + (p.car ? 1.2 : .2)) ** 2) f(p); } }
  private cut(p: Prop) { if (!p.wires) return; const a = this.wire.geometry.attributes.position as THREE.BufferAttribute; for (const v of p.wires) (a.array as Float32Array).fill(-50, v * 3, (v + 10) * 3); a.needsUpdate = true; }
  private tint(p: Prop, k: number) { const C = this.by[p.t].C; for (let i = 0; i < 3; i++) C[p.k * 3 + i] *= k; this.dirty = true; }
  private topple(p: Prop, dx: number, dz: number) { p.st = 1; this.cut(p); const l = Math.hypot(dx, dz) || 1; this.start({ p, fall: true, t: 0, ax: new THREE.Vector3(dz / l, 0, -dx / l), pos: new THREE.Vector3(p.x, p.y, p.z), vel: new THREE.Vector3(), q: new THREE.Quaternion(), w: 0, q0: new THREE.Quaternion().setFromAxisAngle(UP, p.yaw) }); }
  private fly(p: Prop, v: THREE.Vector3) { p.st = 1; this.cut(p); const l = Math.hypot(v.x, v.z) || 1; this.start({ p, fall: false, t: 0, ax: new THREE.Vector3(v.z / l, .25, -v.x / l).normalize(), pos: new THREE.Vector3(p.x, p.y + .05, p.z), vel: v.clone(), q: new THREE.Quaternion().setFromAxisAngle(UP, p.yaw), w: Math.min(9, 1.5 + v.length() * .3), q0: new THREE.Quaternion() }); }
  private start(d: Dyn) { if (this.dyn.length >= 48) { const o = this.dyn.shift()!; o.p.st = 2; } this.dyn.push(d); }
  /** giant foot */
  crush(pos: THREE.Vector3, r: number, quiet = false) {
    let n = 0; this.each(pos.x, pos.z, r, p => {
      if (pos.y > p.y + (p.car ? 1.6 : 7)) return; _p.set(p.x, p.y + .6, p.z);
      if (p.car) { p.st = 2; this.tint(p, .45); _q.setFromAxisAngle(UP, p.yaw); _q.multiply(new THREE.Quaternion().setFromAxisAngle(_u.set(0, 0, 1), .06)); this.set(p, _s.set(p.x, p.y, p.z).clone(), _q, new THREE.Vector3(1.18, .27, 1.08)); if (!quiet && n++ < 2) { G.fx.sparks(_p, UP, 14, .6); G.fx.debris(_p, .5, 5, 0x555a66); G.audio.play('crash', { pos: _p.clone(), size: 25, rate: .8 }); } }
      else { this.topple(p, p.x - pos.x || .1, p.z - pos.z || .1); if (!quiet && p.t !== 'tree' && p.t !== 'rail' && n++ < 3) { G.fx.sparks(_p, UP, 8, .4); G.audio.play('metal_hit', { pos: _p.clone(), size: 14 }); } }
    });
  }
  /** car bumper / blast wave. light props fly off, parked cars get shoved only by hard hits */
  /** returns the fraction of speed the hit costs */
  knock(pos: THREE.Vector3, vel: THREE.Vector3, r: number) {
    let n = 0, cost = 0; const sp = vel.length(); if (sp < 2) return 0; this.each(pos.x, pos.z, r, p => {
      if (p.car && sp < 16) return; if (pos.y > p.y + 3) return; cost += MASS[p.t];
      _u.copy(vel).multiplyScalar(p.car ? .45 : .75); _u.x += (p.x - pos.x) * 1.5; _u.z += (p.z - pos.z) * 1.5; _u.y = 1.5 + sp * (p.t === 'pole' ? .05 : .18);
      if (p.t === 'pole' || p.t === 'tree') this.topple(p, vel.x, vel.z); else this.fly(p, _u);
      if (n++ < 3) { _p.set(p.x, p.y + .7, p.z); G.fx.sparks(_p, UP, 8, .3); G.audio.play('metal_hit', { pos: _p.clone(), size: 12 }); }
    });
    return Math.min(.6, cost);
  }
  blast(pos: THREE.Vector3, r: number, dmg: number) {
    if (dmg < 30 || pos.y > 9) return; this.each(pos.x, pos.z, r, p => {
      const dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz), k = 1 - .6 * Math.min(1, d / r);
      if (p.car) { p.hp -= dmg * k; if (p.hp > 0) return; this.tint(p, .22); this.fly(p, _u.set(dx / (d + .5) * 3, 7 + dmg * .012, dz / (d + .5) * 3)); _p.set(p.x, p.y + .8, p.z); G.fx.explosion(_p, 4.5); G.fx.smokeColumn(_p, 2, 9); G.audio.play('explosion', { pos: _p.clone(), size: 30 }); }
      else if (dmg * k > 40) this.topple(p, dx || .1, dz || .1);
    });
  }
  update(dt: number) {
    for (let i = this.dyn.length - 1; i >= 0; i--) {
      const d = this.dyn[i], p = d.p; d.t += dt; let done = false; _s.setScalar(p.s);
      if (d.fall) { d.w += (1.2 + 7 * Math.sin(Math.min(1.5, d.t * 1.2))) * dt; const a = Math.min(1.5, (d.vel.x += d.w * dt)); _q.setFromAxisAngle(d.ax, a).multiply(d.q0); this.set(p, d.pos, _q, _s); if (a >= 1.5) { done = true; if (p.t !== 'rail') G.fx.dust(d.pos, 1.5, 2); } }
      else {
        d.vel.y -= 12 * dt; d.pos.addScaledVector(d.vel, dt); _q.setFromAxisAngle(d.ax, d.w * dt); d.q.premultiply(_q); const g = groundHeight(d.pos.x, d.pos.z) + (p.car ? .1 : .12);
        if (d.pos.y < g) { d.pos.y = g; if (d.vel.y < -3 && p.car) G.fx.sparks(d.pos, UP, 8, .5); d.vel.y *= -.25; d.vel.x *= .6; d.vel.z *= .6; d.w *= .5; }
        if (d.t > .9 && d.pos.y < g + .1) { _u.copy(UP).applyQuaternion(d.q); const up = p.car; if (up) _u.set(0, _u.y < 0 ? -1 : 1, 0); else { _u.y = 0; if (_u.lengthSq() < .01) _u.x = 1; } _u.normalize(); _q.setFromUnitVectors(_p.copy(UP).applyQuaternion(d.q), _u).multiply(d.q); d.q.slerp(_q, Math.min(1, dt * 8)); if (up && _u.y < 0) d.pos.y = g + 1.35; }
        this.set(p, d.pos, d.q, _s); done = d.t > 2.8;
      }
      if (done) { p.st = 2; this.dyn.splice(i, 1); }
    }
    // visible list: by distance, and (headsets only, desktop needs off-screen shadow casters) a wide cone round the gaze
    const h = G.rig.headPos, cone = !G.quality.shadows, F = G.rig.headFwd; if (!this.dirty && h.distanceToSquared(this.cam) < 36 && (!cone || F.dot(this.fwd) > .985)) return; this.dirty = false; this.cam.copy(h); this.fwd.copy(F);
    for (const t of TYPES) { const e = this.by[t], A = e.mesh.instanceMatrix.array as Float32Array, B = e.mesh.instanceColor!.array as Float32Array, f = FAR[t] ** 2, M = e.M, C = e.C; let n = 0;
      for (let k = 0; k < e.n; k++) { const o = k * 16, dx = M[o + 12] - h.x, dy = M[o + 13] - h.y, dz = M[o + 14] - h.z; if (dx * dx + dy * dy + dz * dz > f) continue; if (cone && dx * dx + dz * dz > 400) { const l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (dx * F.x + dy * F.y + dz * F.z < .34 * l) continue; } const q = n * 16; for (let i = 0; i < 16; i++) A[q + i] = M[o + i]; for (let i = 0; i < 3; i++) B[n * 3 + i] = C[k * 3 + i]; n++; }
      e.mesh.count = n; e.mesh.visible = n > 0; e.mesh.instanceMatrix.needsUpdate = true; e.mesh.instanceColor!.needsUpdate = true; }
  }
  reset() { this.dyn.length = 0; for (const p of this.list) { p.st = 0; p.hp = 90; } for (const t of TYPES) { const e = this.by[t]; e.M.set(e.M0); e.C.set(e.C0); } const a = this.wire.geometry.attributes.position as THREE.BufferAttribute; (a.array as Float32Array).set(this.wire0); a.needsUpdate = true; this.dirty = true; }
}

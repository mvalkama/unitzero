import * as THREE from 'three';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { rng } from '../core/rng';
import { Building, City } from './buildings';
import { FB, rgb } from './facade';
import { makeScorch } from './tex';
import { worldMat } from './mats';
import type { Props } from './props';

const V = () => new THREE.Vector3(), R = Math.random, UP = new THREE.Vector3(0, 1, 0);
const _p = V(), _s = V(), _n = V(), _a = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
/** rubble mound profile over the unit footprint u,v in [-1,1] => 0..1 */
export const mound = (u: number, v: number) => { const e = Math.max(Math.abs(u), Math.abs(v)); if (e >= 1) return 0; const k = Math.min(1, (1 - e) / .62); return k * k * (3 - 2 * k) * (.84 + .16 * Math.sin(u * 5 + 1) * Math.cos(v * 4.3)); };
export const SPILL = 1.5;
const SEG = 4, SLOTS = 4;

interface Slot { b: Building | null; mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; seg: { value: THREE.Matrix4[] }; cut: { value: THREE.Vector4[] }; er: { value: THREE.Vector4 }; n: number; t: number; T: number; acc: number; dir: THREE.Vector3; ax: THREE.Vector3; lean: number; h: number; cx: number; cz: number; wave: number; emit: number; free: boolean; fp: THREE.Vector3; fv: THREE.Vector3; fq: THREE.Quaternion; hit: number; prev: THREE.Vector3; crushed: boolean }

export class Destruct {
  private slots: Slot[] = []; private chunk: THREE.InstancedMesh; private rubble: THREE.InstancedMesh; private hole: THREE.InstancedMesh; private scorch: THREE.InstancedMesh;
  private C: { on: boolean; rest: boolean; t: number; p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; ax: THREE.Vector3; w: number; s: THREE.Vector3 }[] = []; private ci = 0; private hi = 0; private hid: number[]; private live = false; private rubIdx = new Map<number, number>();
  constructor(group: THREE.Group, private city: City, private props: Props) {
    const plain = worldMat('plain'), N = G.quality.vr ? 220 : 360, r = rng(8);
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string) => { const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; i.name = name; i.count = 0; group.add(i); return i; };
    const jag = (g: THREE.BufferGeometry, k: number) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const h = (a: number) => (Math.sin(p.getX(i) * 12.9 + p.getY(i) * 78.2 + p.getZ(i) * 37.7 + a) * 43758.5 % 1) * k; p.setXYZ(i, p.getX(i) + h(1), p.getY(i) + h(2), p.getZ(i) + h(3)); } const n = g.toNonIndexed(); n.computeVertexNormals(); return n; };
    this.chunk = inst(new GB().add(jag(new THREE.BoxGeometry(1, 1, 1), .22), 0xffffff).box(.05, .05, 1.7, 0x7a5a4a, [.2, .1, 0]).build(), plain, N, 'chunks'); this.chunk.castShadow = true; this.chunk.setColorAt(0, _c); this.chunk.count = N;
    for (let i = 0; i < N; i++) { this.C.push({ on: false, rest: false, t: 0, p: V(), v: V(), q: new THREE.Quaternion(), ax: V(), w: 0, s: V() }); this.chunk.setMatrixAt(i, ZERO); this.chunk.setColorAt(i, _c.setHex([0xb9b2ae, 0x9d979a, 0xcfc7bf, 0x8a8790, 0x7f9ca4][i % 5])); }
    // rubble mound: heightfield + slabs, girders
    { const g = new THREE.PlaneGeometry(2, 2, 11, 11).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), m = mound(x, z); p.setY(i, m > .02 ? m + (r() - .5) * .28 : -.05); } const n = g.toNonIndexed(); n.computeVertexNormals(); const b = new GB().add(n, 0x9a9390); const cols = [0xc4bcb6, 0x8c8890, 0xb0a49c, 0x6d6a74, 0xd4ccc2, 0x5f7f88];
      for (let i = 0; i < 42; i++) { const u = (r() - .5) * 1.75, v = (r() - .5) * 1.75, s = .08 + r() * .2; b.box(s, .12 + r() * .2, s * (.6 + r()), cols[i % 6], [u, mound(u, v) + .02, v], [(r() - .5) * .9, r() * 6, (r() - .5) * .9]); }
      for (let i = 0; i < 12; i++) { const u = (r() - .5) * 1.4, v = (r() - .5) * 1.4; b.box(.014, .5 + r() * .5, .014, 0x7a4a3a, [u, mound(u, v) + .2, v], [(r() - .5) * 1.4, 0, (r() - .5) * 1.4]); }
      this.rubble = inst(b.build(), plain, city.list.length, 'rubble'); this.rubble.receiveShadow = true; }
    // blast holes: dark recess with a broken concrete rim and floor stubs (+Z = out of the wall)
    { const b = new GB(), sh = new THREE.Shape(); for (let i = 0; i < 13; i++) { const a = i / 13 * 6.283, q = .72 + r() * .3; i ? sh.lineTo(Math.cos(a) * q, Math.sin(a) * q) : sh.moveTo(Math.cos(a) * q, Math.sin(a) * q); } b.add(new THREE.ShapeGeometry(sh), 0x17131a, [0, 0, .03]); b.box(1.1, .1, .03, 0x5a5058, [0, .1, .04]); b.box(.9, .05, .03, 0x7a3a24, [0, -.42, .04]);
      for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + .2, q = .8 + r() * .14, s = .22 + r() * .18; b.add(jag(new THREE.BoxGeometry(s, s * .8, .16), .05), i % 2 ? 0xb4aca8 : 0x8e888c, [Math.cos(a) * q, Math.sin(a) * q, .05], [r(), r(), a]); } for (let i = 0; i < 3; i++) b.box(.02, .5, .02, 0x6a4636, [(r() - .5) * 1.2, (r() - .5) * .9, .14], [(r() - .5) * 1.5, 0, (r() - .5) * 2]);
      this.hole = inst(b.build(), plain, 96, 'holes'); this.hole.count = 0; }
    this.scorch = inst(new THREE.PlaneGeometry(4.4, 4.4).translate(0, .3, .06), new THREE.MeshBasicMaterial({ map: makeScorch(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 96, 'scorch');
    this.hid = new Array(96).fill(-1);
    for (let i = 0; i < SLOTS; i++) {
      const seg = { value: Array.from({ length: SEG }, () => new THREE.Matrix4()) }, cut = { value: Array.from({ length: SEG + 1 }, () => new THREE.Vector4()) }, er = { value: new THREE.Vector4() }, geo = new THREE.InstancedBufferGeometry(); geo.instanceCount = SEG;
      const mesh = new THREE.Mesh(geo, worldMat('collapse', { side: THREE.DoubleSide }, { uSeg: seg, uCut: cut, uEr: er })); mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'collapse'; group.add(mesh);
      this.slots.push({ b: null, mesh, geo, seg, cut, er, n: SEG, t: 0, T: 1, acc: 5, dir: V(), ax: V(), lean: 1, h: 0, cx: 0, cz: 0, wave: 0, emit: 0, free: false, fp: V(), fv: V(), fq: new THREE.Quaternion(), hit: 0, prev: V(), crushed: false });
    }
    this.prewar();
  }
  chunks(p: THREE.Vector3, n: number, size: number, vel: THREE.Vector3 | null, spread: number, up: number) {
    for (let i = 0; i < n; i++) { const c = this.C[this.ci]; this.ci = (this.ci + 1) % this.C.length; c.on = true; c.rest = false; c.t = 0; c.p.copy(p); c.p.x += (R() - .5) * spread; c.p.z += (R() - .5) * spread; c.p.y += R() * spread * .3; c.v.set((R() - .5) * spread * 1.3, R() * up, (R() - .5) * spread * 1.3); if (vel) c.v.add(vel); const s = size * (.35 + R() * R()); c.s.set(s * (.7 + R()), s * (.4 + R() * .5), s); c.ax.set(R() - .5, R() - .5, R() - .5).normalize(); c.w = 2 + R() * 7; c.q.setFromAxisAngle(c.ax, R() * 6); } this.live = true;
  }
  /** old battle damage present from the start: hit facades and burn marks on side-street asphalt */
  prewar() {
    const r = rng(1945), L = this.city.list.filter(b => b.max.y > 11); for (let i = 0; i < 13; i++) { const b = L[r() * L.length | 0], s = r() * 4 | 0, k = .2 + r() * .6, w = b.max.x - b.min.x, d = b.max.z - b.min.z; const x = s < 2 ? (s ? b.max.x : b.min.x) : b.min.x + k * w, z = s < 2 ? b.min.z + k * d : s === 2 ? b.min.z : b.max.z; this.wound(b, new THREE.Vector3(x, 5.5 + r() * (b.max.y - 8), z), 1.3 + r() * 1.5, true); }
    for (const [x, z] of [[-26, 40], [78, 10], [-78, -60], [130, 80], [2, 26], [-10, -26], [52, -78], [90, 130], [-52, 130], [0, 182], [-130, 60], [60, -130], [21, 150], [31, 60], [24, -40]]) { const i = this.hi; this.hi = (i + 1) % 96; this.hid[i] = -1; _q.setFromAxisAngle(_s.set(1, 0, 0), -Math.PI / 2); _m.compose(_p.set(x + r() * 3, 0, z + r() * 6), _q, _s.set(.8 + r(), .8 + r(), 1)); this.scorch.setMatrixAt(i, _m); this.hole.setMatrixAt(i, ZERO); this.scorch.count = this.hole.count = i + 1; }
    this.hole.instanceMatrix.needsUpdate = this.scorch.instanceMatrix.needsUpdate = true;
  }
  /** visible wound at the wall point nearest to p */
  wound(b: Building, p: THREE.Vector3, size: number, quiet = false) {
    let best = 1e9, y = Math.max(1, p.y); for (const q of b.parts) { if (y > q.h + .5) continue; const x = Math.max(q.x0, Math.min(q.x1, p.x)), z = Math.max(q.z0, Math.min(q.z1, p.z)); const e: [number, number, number, number, number][] = [[Math.abs(q.x0 - p.x), q.x0, z, -1, 0], [Math.abs(q.x1 - p.x), q.x1, z, 1, 0], [Math.abs(q.z0 - p.z), x, q.z0, 0, -1], [Math.abs(q.z1 - p.z), x, q.z1, 0, 1]]; for (const [, X, Z, nx, nz] of e) { const D = Math.hypot(X - p.x, Z - p.z); if (D < best) { best = D; _p.set(X + nx * .1, y, Z + nz * .1); _n.set(nx, 0, nz); } } }
    if (best > 1e8) return; const i = this.hi; this.hi = (i + 1) % 96; this.hid[i] = b.id;
    _q.setFromAxisAngle(UP, Math.atan2(_n.x, _n.z)); _q.multiply(new THREE.Quaternion().setFromAxisAngle(_s.set(0, 0, 1), (R() - .5) * .6)); _m.compose(_p, _q, _s.set(size, size * (.8 + R() * .3), Math.min(1.6, size)));
    this.hole.setMatrixAt(i, _m); this.scorch.setMatrixAt(i, _m); this.hole.count = Math.max(this.hole.count, i + 1); this.scorch.count = this.hole.count; this.hole.instanceMatrix.needsUpdate = this.scorch.instanceMatrix.needsUpdate = true;
    if (quiet) return; _a.copy(_n).multiplyScalar(5); this.chunks(_p, Math.min(14, 3 + size * 3 | 0), .3 + size * .22, _a, size, 4); G.fx.dust(_p, size * 1.6, 3);
  }
  start(b: Building, dir: THREE.Vector3 | undefined, blocked: (b: Building, d: THREE.Vector3) => boolean) {
    b.standing = false; this.city.hide(b); for (let i = 0; i < 96; i++) if (this.hid[i] === b.id) { this.hid[i] = -1; this.hole.setMatrixAt(i, ZERO); this.scorch.setMatrixAt(i, ZERO); } this.hole.instanceMatrix.needsUpdate = this.scorch.instanceMatrix.needsUpdate = true;
    let s = this.slots.find(o => !o.b); if (!s) { s = this.slots.reduce((a, o) => (o.t / o.T > a.t / a.T ? o : a)); this.finish(s); }
    const h = b.max.y, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2; s.b = b; s.h = h; s.cx = cx; s.cz = cz; s.t = s.wave = s.emit = s.hit = 0; s.free = s.crushed = false;
    s.dir.copy(dir ?? _p.set(R() - .5, 0, R() - .5)); s.dir.y = 0; if (s.dir.lengthSq() < 1e-4) s.dir.set(1, 0, 0); s.dir.normalize(); s.lean = 1;
    if (blocked(b, s.dir)) { _a.copy(s.dir); let best = -2; for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { _p.set(x, 0, z); const k = _p.dot(_a); if (k > best && !blocked(b, _p)) { best = k; s.dir.copy(_p); } } if (best < -1) s.lean = .3; }
    s.ax.set(s.dir.z, 0, -s.dir.x); s.acc = 4.6; s.T = Math.max(2.4, Math.min(5, Math.sqrt(2 * h / s.acc)));
    s.acc = 2 * h / (s.T * s.T);
    // geometry: copy of the building relative to its base + floor plates seen through the breaks
    const src = this.city.geo(b), A = src.attributes, f = new FB(), g = s.geo; for (const p of b.parts) for (let y = 4.2; y < p.h - 1; y += 3.2) f.top(p.x0 + .15 - cx, p.z0 + .15 - cz, p.x1 - .15 - cx, p.z1 - .15 - cz, y, rgb(0x8d868a), 0);
    const nv = b.v1 - b.v0, tot = nv + f.v; const cat = (name: string, extra: number[], sub?: boolean) => { const a = A[name].array as Float32Array, out = new Float32Array(tot * 3), k = name === 'color' ? 1 / 65535 : 1; for (let i = 0; i < nv * 3; i++) out[i] = a[b.v0 * 3 + i] * k; if (sub) for (let i = 0; i < nv; i++) { out[i * 3] -= cx; out[i * 3 + 2] -= cz; } out.set(extra, nv * 3); g.setAttribute(name, new THREE.BufferAttribute(out, 3)); };
    g.dispose(); cat('position', f.pos, true); cat('normal', f.nor); cat('color', f.col); cat('fac', f.fac);
    const ix = this.city.indexCopy![b.sector], nc = b.i1 - b.i0, ni = nc + b.j1 - b.j0, I = new Uint16Array(ni + f.idx.length); for (let i = 0; i < ni; i++) I[i] = ix[i < nc ? b.i0 + i : b.j0 + i - nc] - b.v0; for (let i = 0; i < f.idx.length; i++) I[ni + i] = f.idx[i] + nv; g.setIndex(new THREE.BufferAttribute(I, 1));
    s.n = h > 26 ? 4 : h > 14 ? 3 : 2; g.instanceCount = s.n; s.cut.value[0].set(-9, 0, 0, 0); for (let i = 1; i < s.n; i++) s.cut.value[i].set(h * (i / s.n) * (.9 + R() * .2), (R() - .5) * .5, (R() - .5) * .5, 0); s.cut.value[s.n].set(h + 60, 0, 0, 0); s.er.value.set(0, 0, 0, 0); for (const m of s.seg.value) m.identity(); s.mesh.position.set(cx, 0, cz); s.mesh.visible = true;
    _p.set(cx, h * .4, cz); G.audio.play('building_collapse', { pos: _p.clone(), size: 80 }); G.shake(.5, _p); const w = b.max.x - b.min.x, d = b.max.z - b.min.z;
    for (let i = 0; i < 5; i++) { _p.set(cx + (R() - .5) * w, 1 + R() * h * .5, cz + (i % 2 ? .5 : -.5) * d); G.fx.explosion(_p, 3 + R() * 3); } G.fx.debris(_p.set(cx, h * .5, cz), 1.2, 14, 0xb0a8a4); for (const q of b.parts) this.city.sun.dirty({ ...q, on: () => false });
  }
  private setRub(b: Building, y: number) { b.rub = y; const w = (b.max.x - b.min.x) / 2 + SPILL, d = (b.max.z - b.min.z) / 2 + SPILL; _m.compose(_p.set((b.min.x + b.max.x) / 2, .1, (b.min.z + b.max.z) / 2), _q.identity(), _s.set(w, Math.max(.01, y), d)); let k = this.rubIdx.get(b.id); if (k === undefined) { this.rubIdx.set(b.id, k = this.rubIdx.size); this.rubble.count = k + 1; } this.rubble.setMatrixAt(k, _m); this.rubble.instanceMatrix.needsUpdate = true; }
  private finish(s: Slot) { if (s.b) this.setRub(s.b, s.b.rubMax); s.b = null; s.mesh.visible = false; }
  update(dt: number) {
    for (const s of this.slots) if (s.b) this.step(s, dt);
    this.chunk.visible = this.live; if (!this.live) return; this.live = false; let i = -1;
    for (const c of this.C) { i++; if (!c.on) continue; c.t += dt; this.live = true;
      if (!c.rest) { c.v.y -= 9.8 * dt; c.p.addScaledVector(c.v, dt); _q.setFromAxisAngle(c.ax, c.w * dt); c.q.premultiply(_q); const g = G.world.groundHeight(c.p.x, c.p.z) + c.s.y * .35; if (c.p.y < g) { c.p.y = g; if (Math.abs(c.v.y) < 2.2) c.rest = true; c.v.y *= -.32; c.v.x *= .62; c.v.z *= .62; c.w *= .5; } }
      else if (c.t < 14) continue; else { c.p.y -= dt * .4; if (c.t > 17) { c.on = false; c.s.setScalar(0); } }
      this.chunk.setMatrixAt(i, _m.compose(c.p, c.q, c.s)); }
    this.chunk.instanceMatrix.needsUpdate = true;
  }
  private step(s: Slot, dt: number) {
    const b = s.b!, T0 = .55; s.t += dt; const t = Math.max(0, s.t - T0), u = t / s.T, sink = .5 * s.acc * t * t, w = b.max.x - b.min.x, d = b.max.z - b.min.z, ext = Math.abs(s.dir.x) * w / 2 + Math.abs(s.dir.z) * d / 2;
    const j = s.t < T0 ? .12 * s.t / T0 : .05, M = s.seg.value; let acc: THREE.Matrix4 | null = null;
    for (let i = 0; i < s.n; i++) {
      const m = M[i], y = i ? s.cut.value[i].x : 0, ang = s.lean * (i ? .55 * Math.pow(u, 2.1) * (1 + i * .25) * (3 / s.n) : .16 * u * u);
      if (i === s.n - 1 && s.free) { m.compose(s.fp, s.fq, _s.set(1, 1, 1)); m.multiply(_m.makeTranslation(0, -s.h * (1 - .5 / s.n), 0)); break; }
      // hinge on the leading edge of the segment below
      _q.setFromAxisAngle(s.ax, ang); _p.copy(s.dir).multiplyScalar(ext * .8); _p.y = y; m.makeTranslation(_p.x, _p.y, _p.z).multiply(_m.makeRotationFromQuaternion(_q)).multiply(_m.makeTranslation(-_p.x, -_p.y, -_p.z));
      if (acc) m.premultiply(acc); else m.premultiply(_m.makeTranslation((R() - .5) * j, -sink, (R() - .5) * j)); acc = m;
      if (i === s.n - 1) { _a.set(0, s.h * (1 - .5 / s.n), 0).applyMatrix4(m); if (dt > 0) s.fv.copy(_a).sub(s.prev).divideScalar(dt); s.prev.copy(_a); if (s.h > 13 && s.lean > .5 && u > .42) { s.free = true; s.fp.copy(_a); s.fq.setFromRotationMatrix(m); s.fv.addScaledVector(s.dir, 2.5); if (s.fv.length() > 26) s.fv.setLength(26); } }
    }
    const e = s.er.value; for (let i = 0; i < s.n; i++) e.setComponent(i, Math.max(0, Math.min(.8, (u - .15 - i * .12) * .75)));
    if (s.free) {
      const half = s.h / s.n * .5; s.fv.y -= 9 * dt; if (s.fp.y < half * .75) { if (!s.hit) { s.hit = s.t; _p.copy(s.fp).add(s.mesh.position); _p.y = 1; G.fx.dust(_p, 11, 12); G.fx.debris(_p, 1.4, 16, 0xaaa29e); G.shake(.7, _p); G.audio.play('explosion_big', { pos: _p.clone(), size: 60, rate: .6 }); this.chunks(_p, 34, 1.7, _a.copy(s.dir).multiplyScalar(5), ext * 1.4, 9); this.props.crush(_p, ext + 3, true); } s.fv.multiplyScalar(Math.exp(-dt * 5)); s.fv.y = -half * 1.3; } s.fp.addScaledVector(s.fv, dt);
      _q.setFromAxisAngle(s.ax, dt * (s.hit ? .25 : .75)); s.fq.premultiply(_q); if (s.hit) e.setComponent(s.n - 1, Math.min(1.1, .3 + (s.t - s.hit) * .6));
    }
    // crumbling base: dust, chunks, shock wave running down the streets
    s.emit -= dt; if (s.emit < 0 && u < 1.05) { s.emit = .13; const a = R() * 4 | 0, k = R() - .5; _p.set(s.cx + (a < 2 ? (a ? .5 : -.5) * w : k * w), 1 + R() * 2, s.cz + (a < 2 ? k * d : (a - 2.5) * d)); _a.set(_p.x - s.cx, 0, _p.z - s.cz).setLength(7); if (t > 0) this.chunks(_p, 5, 1.2, _a, 4, 7); G.fx.dust(_p, 8 + s.h * .12, 2); if (u > .1) { _p.set(s.cx + (R() - .5) * w, Math.max(3, (s.h - sink) * R()), s.cz + (R() - .5) * d); G.fx.dust(_p, 6, 2); } }
    if (t > .5 && s.wave < 6) { const k = Math.floor((t - .5) / .28); if (k > s.wave) { s.wave = k; for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) G.fx.dust(_p.set(s.cx + x * (w / 2 + k * 7), 2, s.cz + z * (d / 2 + k * 7)), 8 + k * 1.3, 2); G.shake(.25, _p.set(s.cx, 2, s.cz)); } }
    if (!s.crushed && u > .3) { s.crushed = true; this.props.crush(_p.set(s.cx, 0, s.cz), Math.max(w, d) / 2 + 3, true); }
    if (u > .3) this.setRub(b, b.rubMax * Math.min(1, (u - .3) / .65));
    if (u > 1 && (!s.free || (s.hit && s.t - s.hit > 1.5) || u > 2)) { this.finish(s); G.fx.smokeColumn(_p.set(s.cx, 2, s.cz), 6, 25); }
  }
  reset() { for (const s of this.slots) { s.b = null; s.mesh.visible = false; } for (const c of this.C) c.on = false; for (let i = 0; i < this.C.length; i++) this.chunk.setMatrixAt(i, ZERO); this.rubIdx.clear(); this.rubble.count = 0; this.live = false; this.chunk.visible = false; this.hole.count = this.scorch.count = this.hi = 0; this.hid.fill(-1); this.prewar(); this.chunk.instanceMatrix.needsUpdate = this.rubble.instanceMatrix.needsUpdate = true; }
}

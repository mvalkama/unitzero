import * as THREE from 'three';
import { rng } from '../core/rng';
/** Low level hard-surface kit. Everything is authored in BONE-LOCAL space (skeleton bone inverses are identity).
 *  Three targets: body (always drawn), detail (human-scale greebles, only drawn close up), glow (unlit). */
export type V3 = [number, number, number];
/** loft section: y, half width, half depth, centre x, centre z, chamfer */
export type Sec = [number, number, number, number?, number?, number?];
export const F: V3 = [0, Math.PI, 0], R: V3 = [0, Math.PI / 2, 0], L: V3 = [0, -Math.PI / 2, 0], B: V3 = [0, 0, 0], U: V3 = [-Math.PI / 2, 0, 0], D: V3 = [Math.PI / 2, 0, 0];
const BODY = 0, DETAIL = 1, GLOW = 2;

class Buf { p: number[] = []; n: number[] = []; c: number[] = []; b: number[] = []; }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _col = new THREE.Color();

export class Kit {
  bufs = [new Buf(), new Buf(), new Buf()];
  names: string[]; private bi = 0; private t = BODY; mir = false; private rnd = rng(77);
  constructor(names: string[]) { this.names = names; }
  bone(name: string, mirror = false) { this.bi = this.names.indexOf(name); if (this.bi < 0) throw new Error('bone ' + name); this.mir = mirror; return this; }
  det(f: () => void) { const o = this.t; this.t = DETAIL; f(); this.t = o; return this; }
  glow(f: () => void) { const o = this.t; this.t = GLOW; f(); this.t = o; return this; }
  /** tris: flat xyz list. normals optional (flat otherwise) */
  emit(v: ArrayLike<number>, color: number, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], nrm?: ArrayLike<number>, readable = false) {
    const o = this.bufs[this.t]; _m.compose(_p.set(...pos), _q.setFromEuler(_e.set(...rot)), _s);
    _col.set(color); const j = this.t === GLOW ? 1 : 1 + (this.rnd() - 0.5) * 0.07; const r = Math.min(1, _col.r * j), g = Math.min(1, _col.g * j), b = Math.min(1, _col.b * j);
    const pre = readable && this.mir ? -1 : 1, flip = this.mir !== (pre < 0), sx = this.mir ? -1 : 1;
    for (let i = 0; i < v.length; i += 9) {
      _a.set(v[i] * pre, v[i + 1], v[i + 2]).applyMatrix4(_m); _b.set(v[i + 3] * pre, v[i + 4], v[i + 5]).applyMatrix4(_m); _c.set(v[i + 6] * pre, v[i + 7], v[i + 8]).applyMatrix4(_m);
      _a.x *= sx; _b.x *= sx; _c.x *= sx;
      const T = flip ? [_a, _c, _b] : [_a, _b, _c], idx = flip ? [0, 2, 1] : [0, 1, 2];
      _n.crossVectors(T[1].clone().sub(T[0]), T[2].clone().sub(T[0])); if (_n.lengthSq() < 1e-12) continue; _n.normalize();
      const fx = _n.x, fy = _n.y, fz = _n.z;
      for (let k = 0; k < 3; k++) {
        o.p.push(T[k].x, T[k].y, T[k].z); o.c.push(r, g, b); o.b.push(this.bi);
        if (nrm) { const q = i + idx[k] * 3; _n.set(nrm[q] * pre, nrm[q + 1], nrm[q + 2]).transformDirection(_m); o.n.push(_n.x * sx, _n.y, _n.z); } else o.n.push(fx, fy, fz);
      }
    }
    return this;
  }
  geo(g: THREE.BufferGeometry, color: number, pos?: V3, rot?: V3) { const n = g.index ? g.toNonIndexed() : g; this.emit(n.attributes.position.array, color, pos, rot, n.attributes.normal.array); g.dispose(); return this; }
  box(w: number, h: number, d: number, color: number, pos?: V3, rot?: V3) { return this.loft([[-h / 2, w / 2, d / 2], [h / 2, w / 2, d / 2]], color, pos, rot); }
  /** chamfered box (vertical edges + top/bottom bevel) */
  cbox(w: number, h: number, d: number, c: number, color: number, pos?: V3, rot?: V3) {
    const a = w / 2, b = d / 2; return this.loft([[-h / 2, a - c, b - c, 0, 0, c * .6], [-h / 2 + c, a, b, 0, 0, c], [h / 2 - c, a, b, 0, 0, c], [h / 2, a - c, b - c, 0, 0, c * .6]], color, pos, rot);
  }
  /** stack of (chamfered) rectangles along Y */
  loft(secs: Sec[], color: number, pos?: V3, rot?: V3) {
    const oct = secs.some(s => (s[5] ?? 0) > 0), v: number[] = [];
    const rings = secs.map(([y, w, d, cx = 0, cz = 0, c = 0]) => {
      c = Math.max(oct ? 0.004 : 0, Math.min(c, w * .95, d * .95));
      const q = oct ? [[w - c, -d], [w, -d + c], [w, d - c], [w - c, d], [-w + c, d], [-w, d - c], [-w, -d + c], [-w + c, -d]] : [[w, -d], [w, d], [-w, d], [-w, -d]];
      return q.map(([x, z]) => [x + cx, y, z + cz]);
    });
    const N = rings[0].length;
    for (let i = 0; i + 1 < rings.length; i++) { const A = rings[i], T = rings[i + 1]; for (let k = 0; k < N; k++) { const l = (k + 1) % N; v.push(...A[k], ...T[k], ...A[l], ...A[l], ...T[k], ...T[l]); } }
    const lo = rings[0], hi = rings[rings.length - 1];
    for (let k = 1; k + 1 < N; k++) { v.push(...lo[0], ...lo[k], ...lo[k + 1]); v.push(...hi[0], ...hi[k + 1], ...hi[k]); }
    return this.emit(v, color, pos, rot);
  }
  /** polygon [u,v] extruded by `depth` (centred). side=true: u = FORWARD (-Z), v = up, extruded along X. otherwise u=x v=y extruded along Z.
   *  bevel shrinks both outer faces. */
  ext(pts: [number, number][], depth: number, color: number, pos?: V3, rot?: V3, bevel = 0, side = false) {
    const P = pts.map(p => new THREE.Vector2(p[0], p[1])); if (THREE.ShapeUtils.area(P) < 0) P.reverse();
    const tri = THREE.ShapeUtils.triangulateShape(P, []), v: number[] = [], N = P.length;
    // inset ring by mitred edge offset
    const inn = P.map((p, i) => {
      if (!bevel) return p; const a = P[(i + N - 1) % N], b = P[(i + 1) % N];
      const e1 = p.clone().sub(a).normalize(), e2 = b.clone().sub(p).normalize(), n1 = new THREE.Vector2(-e1.y, e1.x), n2 = new THREE.Vector2(-e2.y, e2.x);
      const m = n1.add(n2); const l = m.length() || 1; m.divideScalar(l); const k = bevel / Math.max(0.45, l / 2); return p.clone().addScaledVector(m, k);
    });
    const h = depth / 2, w = (p: THREE.Vector2, z: number) => side ? [z, p.y, -p.x] : [p.x, p.y, z];
    const wall = (A: THREE.Vector2[], za: number, Bq: THREE.Vector2[], zb: number) => { for (let i = 0; i < N; i++) { const j = (i + 1) % N; v.push(...w(A[i], za), ...w(A[j], za), ...w(Bq[i], zb), ...w(A[j], za), ...w(Bq[j], zb), ...w(Bq[i], zb)); } };
    if (bevel) { wall(inn, -h, P, -h + bevel); wall(P, -h + bevel, P, h - bevel); wall(P, h - bevel, inn, h); } else wall(P, -h, P, h);
    for (const [a, b, c] of tri) { v.push(...w(inn[a], h), ...w(inn[b], h), ...w(inn[c], h)); v.push(...w(inn[a], -h), ...w(inn[c], -h), ...w(inn[b], -h)); }
    return this.emit(v, color, pos, rot);
  }
  side(pts: [number, number][], width: number, color: number, pos?: V3, bevel = 0, rot?: V3) { return this.ext(pts, width, color, pos, rot, bevel, true); }
  cyl(r1: number, r0: number, h: number, color: number, pos?: V3, rot?: V3, seg = 10) { return this.geo(new THREE.CylinderGeometry(r1, r0, h, seg), color, pos, rot); }
  /** cylinder along X */
  axle(r: number, w: number, color: number, pos?: V3, seg = 12) { return this.cyl(r, r, w, color, pos, [0, 0, Math.PI / 2], seg); }
  ball(r: number, color: number, pos?: V3, seg = 8) { return this.geo(new THREE.SphereGeometry(r, seg, Math.ceil(seg * .6)), color, pos); }
  /** flexible hose through points */
  hose(pts: V3[], r: number, color: number, seg = 8, rad = 5) { return this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, rad), color); }
  /** thruster bell opening towards local -Y */
  nozzle(r: number, h: number, color: number, glow: number, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], seg = 10) {
    const g = new THREE.CylinderGeometry(r * .6, r, h, seg, 1, true), inner = new THREE.CylinderGeometry(r * .5, r * .86, h * .96, seg, 1, true).toNonIndexed();
    this.geo(g, color, pos, rot);
    const p = inner.attributes.position.array as Float32Array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
    this.emit(p, 0x2a2020, pos, rot); inner.dispose();
    this.geo(new THREE.RingGeometry(r * .84, r, seg).rotateX(Math.PI / 2).translate(0, -h / 2, 0), color, pos, rot);
    this.glow(() => this.geo(new THREE.CircleGeometry(r * .62, seg).rotateX(Math.PI / 2).translate(0, -h * .1, 0), glow, pos, rot)); return this;
  }
  // ---- decals / greebles (quads face local +Z; use F,R,L,B,U) ----
  quad(w: number, h: number, color: number, pos?: V3, rot?: V3, dx = 0, dy = 0) { const a = w / 2, b = h / 2; return this.emit([-a + dx, -b + dy, 0, a + dx, -b + dy, 0, a + dx, b + dy, 0, -a + dx, -b + dy, 0, a + dx, b + dy, 0, -a + dx, b + dy, 0], color, pos, rot, undefined, true); }
  bolt(pos: V3, rot: V3 = B, r = .045, color = 0x8d929a) {
    return this.det(() => { const v: number[] = [], h = r * .8; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, b = a + Math.PI / 3, x = Math.cos(a) * r, y = Math.sin(a) * r, X = Math.cos(b) * r, Y = Math.sin(b) * r; v.push(0, 0, h, x, y, h, X, Y, h, x, y, 0, X, Y, 0, X, Y, h, x, y, 0, X, Y, h, x, y, h); } this.emit(v, color, pos, rot); });
  }
  /** n bolts spread along local X (dx) or Y */
  bolts(n: number, dx: number, dy: number, pos: V3, rot: V3 = B, r = .045) {
    _q.setFromEuler(_e.set(...rot)); const d = new THREE.Vector3(dx, dy, 0).applyQuaternion(_q);
    for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) - .5 : 0; this.bolt([pos[0] + d.x * k, pos[1] + d.y * k, pos[2] + d.z * k], rot, r); } return this;
  }
  line(w: number, h: number, pos: V3, rot: V3 = B, color = 0x2b2f3a) { return this.det(() => this.quad(w, h, color, pos, rot)); }
  /** caution micro text: rows of dashes */
  text(w: number, h: number, rows: number, pos: V3, rot: V3 = B, color = 0x33363f) {
    return this.det(() => { const rh = h / rows; for (let i = 0; i < rows; i++) { let x = -w / 2; const end = w / 2 * (i === rows - 1 ? .2 : 1); while (x < end - .02) { const l = Math.min(end - x, w * (.08 + this.rnd() * .22)); this.quad(l, rh * .55, color, pos, rot, x + l / 2, h / 2 - (i + .5) * rh); x += l + w * .035; } } });
  }
  /** block stencil digits 0-9 A-F- readable on both sides */
  digits(s: string, h: number, pos: V3, rot: V3 = B, color = 0x2b2f3a, inBody = false) {
    const SEG: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', A: 'abcefg', E: 'afged', F: 'afge', H: 'fbgec', '-': 'g', U: 'fbedc' };
    const w = h * .55, t = h * .17, draw = () => { [...s].forEach((c, i) => { const cx = (i - (s.length - 1) / 2) * (w + t * 1.1); for (const q of SEG[c] ?? '') { const [dx, dy, a, b] = ({ a: [0, h / 2 - t / 2, w, t], g: [0, 0, w, t], d: [0, -h / 2 + t / 2, w, t], f: [-w / 2 + t / 2, h / 4, t, h / 2], b: [w / 2 - t / 2, h / 4, t, h / 2], e: [-w / 2 + t / 2, -h / 4, t, h / 2], c: [w / 2 - t / 2, -h / 4, t, h / 2] } as any)[q]; this.quad(a, b * .93, color, pos, rot, cx + dx, dy); } }); };
    return inBody ? (draw(), this) : this.det(draw);
  }
  stripes(w: number, h: number, n: number, pos: V3, rot: V3 = B, c1 = 0xf0b820, c2 = 0x24262c) {
    return this.det(() => { const s = w / n, k = Math.min(h * .5, s); for (let i = 0; i < n; i++) { const x = -w / 2 + i * s, l = i ? k / 2 : 0, r = i < n - 1 ? k / 2 : 0; this.emit([x - l, -h / 2, 0, x + s - r, -h / 2, 0, x + s + r, h / 2, 0, x - l, -h / 2, 0, x + s + r, h / 2, 0, x + l, h / 2, 0], i & 1 ? c2 : c1, pos, rot); } });
  }
  /** framed louvre: dark recess with slats */
  vent(w: number, h: number, n: number, pos: V3, rot: V3, frame: number, slat: number, depth = .12) {
    _m.makeRotationFromEuler(_e.set(...rot)); const m = _m.clone(), at = (x: number, y: number, z: number): V3 => { const q = new THREE.Vector3(x, y, z).applyMatrix4(m); return [pos[0] + q.x, pos[1] + q.y, pos[2] + q.z]; };
    const t = Math.min(w, h) * .12;
    this.box(w, t, depth, frame, at(0, h / 2, depth / 2), rot); this.box(w, t, depth, frame, at(0, -h / 2, depth / 2), rot); this.box(t, h, depth, frame, at(-w / 2, 0, depth / 2), rot); this.box(t, h, depth, frame, at(w / 2, 0, depth / 2), rot);
    this.quad(w, h, 0x17181d, at(0, 0, .03), rot);
    for (let i = 0; i < n; i++) { const y = -h / 2 + (i + .5) * h / n; this.emit([-w / 2, y - h / n * .32, .04, w / 2, y - h / n * .32, .04, w / 2, y + h / n * .28, depth * .85, -w / 2, y - h / n * .32, .04, w / 2, y + h / n * .28, depth * .85, -w / 2, y + h / n * .28, depth * .85], slat, pos, rot); } return this;
  }
  /** ladder rung / grab handle */
  rung(w: number, pos: V3, rot: V3 = B, color = 0xd9a21c, out = .16) {
    return this.det(() => { _q.setFromEuler(_e.set(...rot)); const f = (x: number, z: number): V3 => { const q = new THREE.Vector3(x, 0, z).applyQuaternion(_q); return [pos[0] + q.x, pos[1] + q.y, pos[2] + q.z]; }; this.box(w, .045, .045, color, f(0, out), rot); this.box(.04, .04, out, color, f(-w / 2, out / 2), rot); this.box(.04, .04, out, color, f(w / 2, out / 2), rot); });
  }
  /** service hatch with bolts, handle, label */
  hatch(w: number, h: number, pos: V3, rot: V3, color: number) {
    return this.det(() => { _q.setFromEuler(_e.set(...rot)); const q0 = _q.clone(), f = (x: number, y: number, z: number): V3 => { const q = new THREE.Vector3(x, y, z).applyQuaternion(q0); return [pos[0] + q.x, pos[1] + q.y, pos[2] + q.z]; };
      this.quad(w + .05, h + .05, 0x2b2f3a, f(0, 0, .012), rot); this.box(w, h, .05, color, f(0, 0, .02), rot);
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.bolt(f(x * (w / 2 - .06), y * (h / 2 - .06), .045), rot, .028);
      this.text(w * .55, h * .22, 3, f(0, h * .2, .05), rot); this.rung(w * .34, f(0, -h * .22, .045), rot, 0x3a3d45, .05); });
  }
  build() { return this.bufs.map(pack); }
  tris() { return this.bufs.map(b => b.b.length / 3); }
}
/** index + compact attributes */
function pack(b: Buf) {
  const map = new Map<string, number>(), P: number[] = [], N: number[] = [], C: number[] = [], S: number[] = [], I: number[] = [];
  for (let i = 0; i < b.b.length; i++) {
    const j = i * 3, k = `${b.b[i]}|${(b.p[j] * 2000) | 0},${(b.p[j + 1] * 2000) | 0},${(b.p[j + 2] * 2000) | 0}|${(b.n[j] * 50) | 0},${(b.n[j + 1] * 50) | 0},${(b.n[j + 2] * 50) | 0}|${(b.c[j] * 999) | 0},${(b.c[j + 1] * 999) | 0},${(b.c[j + 2] * 999) | 0}`;
    let q = map.get(k); if (q === undefined) { q = P.length / 3; map.set(k, q); P.push(b.p[j], b.p[j + 1], b.p[j + 2]); N.push(b.n[j] * 127, b.n[j + 1] * 127, b.n[j + 2] * 127); C.push(b.c[j] * 65535, b.c[j + 1] * 65535, b.c[j + 2] * 65535); S.push(b.b[i], 0, 0, 0); } I.push(q);
  }
  const g = new THREE.BufferGeometry(), n = P.length / 3, w = new Uint8Array(n * 4); for (let i = 0; i < n; i++) w[i * 4] = 255;
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); const n4 = new Int8Array(n * 4); for (let i = 0; i < n; i++) { n4[i * 4] = Math.round(N[i * 3]); n4[i * 4 + 1] = Math.round(N[i * 3 + 1]); n4[i * 4 + 2] = Math.round(N[i * 3 + 2]); }
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(n4, 4), 3, 0, true));
  g.setAttribute('color', new THREE.BufferAttribute(new Uint16Array(C), 3, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(S), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true));
  g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 9, 0), 24); return g;
}

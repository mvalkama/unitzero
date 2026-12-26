import * as THREE from 'three';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { glowVC, toonRamp, toonVC } from '../core/materials';
import type { Target } from '../core/types';

export interface Vehicle {
  root: THREE.Group; body: Target;
  /** driver's eye point, child of root, -Z forward */
  eye: THREE.Object3D;
  exitPoint(out: THREE.Vector3): THREE.Vector3;
  canExit(): boolean;
  chase: { back: number; up: number };
  occupied: boolean; speed: number; yaw: number;
  destroyed: boolean; onDestroyed: (() => void) | null;
  enter(): void; exit(): void;
  update(dt: number): void;
  place(pos: THREE.Vector3, yaw: number): void; reset(): void;
}

export type P2 = [number, number];
export type P3 = [number, number, number];
export const C = { white: 0xe9e6dc, sand: 0xcbbf9f, navy: 0x27365f, navyD: 0x18213d, orange: 0xf07a28, red: 0xc8323a, yellow: 0xf2c230, dark: 0x2a2d36, black: 0x17181e, steel: 0x7d8594, grey: 0x565c69, seat: 0x3d3a3f, tan: 0x8d6f4c, olive: 0x66694a, sky: 0xa9d4ee, green: 0x59f0a8, amber: 0xffb648, cyan: 0x6fe6ff };

// ---------- modelling helpers ----------
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), qa = new THREE.Quaternion(), ea = new THREE.Euler();
const Y = new THREE.Vector3(0, 1, 0);
export function bar(g: GB, a: P3, b: P3, r: number, color: number, seg = 6, ext = 0) {
  va.set(...a); vb.set(...b); const len = va.distanceTo(vb) + ext * 2; vc.copy(vb).sub(va).normalize(); ea.setFromQuaternion(qa.setFromUnitVectors(Y, vc));
  g.add(new THREE.CylinderGeometry(r, r, len, seg, 1, r < 0.03), color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [ea.x, ea.y, ea.z]); // thin rods: no caps
}
export function pipe(g: GB, pts: P3[], r: number, color: number, seg = 6) {
  for (let i = 0; i < pts.length - 1; i++) { bar(g, pts[i], pts[i + 1], r, color, seg, r * 0.22); if (i) g.add(new THREE.OctahedronGeometry(r * 1.05, 0), color, pts[i]); }
}
/** side profile (z,y) extruded across x, centred on `x` */
export function prof(g: GB, color: number, shape: P2[] | THREE.Shape, width: number, x = 0, bevel = 0.015, seg = 10) {
  const s = shape instanceof THREE.Shape ? shape : new THREE.Shape(shape.map(p => new THREE.Vector2(p[0], p[1])));
  const w = Math.max(0.002, width - bevel * 2);
  const e = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: bevel > 0, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.8, bevelThickness: bevel, bevelSegments: 1, curveSegments: seg });
  e.translate(0, 0, -w / 2).rotateY(-Math.PI / 2); g.add(e, color, [x, 0, 0]);
}
/** top view outline (x,z) extruded upwards from y */
export function plan(g: GB, color: number, pts: P2[], h: number, y: number, bevel = 0.015) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))), d = Math.max(0.002, h - bevel * 2);
  g.add(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1 }).translate(0, 0, bevel).rotateX(-Math.PI / 2), color, [0, y, 0]);
}
/** ring segment shape around (cz,cy) */
export function arcShape(cz: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const s = new THREE.Shape(); s.absarc(cz, cy, r1, a0, a1, false); s.absarc(cz, cy, r0, a1, a0, true); return s;
}
export interface Sec { z: number; h: P2[]; y?: number }
/** symmetric hull. every section = right half profile, bottom to top. col(section, strip) strip -1 = belly, n-1 = spine */
export function loft(g: GB, secs: Sec[], col: (s: number, k: number) => number, caps: [number | null, number | null] = [null, null]) {
  const n = secs[0].h.length, N = n * 2, tri = new Map<number, number[]>();
  const ring = secs.map(s => { const r: P3[] = s.h.map(p => [p[0], p[1] + (s.y ?? 0), s.z]); for (let i = n - 1; i >= 0; i--) r.push([-s.h[i][0], s.h[i][1] + (s.y ?? 0), s.z]); return r; });
  const cen = ring.map(r => { let y = 0; for (const p of r) y += p[1] / N; return y; });
  const put = (c: number, a: P3, b: P3, d: P3, ox: number, oy: number, oz: number, cap = 0) => {
    va.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); vb.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); va.cross(vb); if (va.lengthSq() < 1e-10) return;
    const s = cap ? va.z * cap : va.x * ((a[0] + b[0] + d[0]) / 3 - ox) + va.y * ((a[1] + b[1] + d[1]) / 3 - oy) + va.z * ((a[2] + b[2] + d[2]) / 3 - oz) * 0.05;
    let t = tri.get(c); if (!t) tri.set(c, t = []); if (s >= 0) t.push(...a, ...b, ...d); else t.push(...a, ...d, ...b);
  };
  for (let s = 0; s < secs.length - 1; s++) for (let k = 0; k < N; k++) {
    const k2 = (k + 1) % N, id = k < n ? k : k === N - 1 ? -1 : N - 2 - k, c = col(s, id), oy = (cen[s] + cen[s + 1]) / 2, oz = (secs[s].z + secs[s + 1].z) / 2;
    const a = ring[s][k], b = ring[s][k2], d = ring[s + 1][k2], e = ring[s + 1][k]; put(c, a, b, d, 0, oy, oz); put(c, a, d, e, 0, oy, oz);
  }
  [0, 1].forEach(q => { const c = caps[q]; if (c === null) return; const i = q ? secs.length - 1 : 0, r = ring[i], m: P3 = [0, cen[i], secs[i].z]; for (let k = 0; k < N; k++) put(c, m, r[k], r[(k + 1) % N], 0, 0, 0, q ? 1 : -1); });
  for (const [c, t] of tri) { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(t, 3)); geo.computeVertexNormals(); g.add(geo, c); }
}
const FONT: Record<string, string> = { '0': '757557', '7': '711244', '3': '717117', '1': '262227', R: '656655', V: '555552', T: '722222', O: '755557', L: '444447', E: '746447', S: '747117', C: '744447', U: '555557' };
/** chunky 3x6 pixel lettering, in plane facing `rotY` */
export function letters(g: GB, txt: string, px: number, color: number, pos: P3, rotY: number) {
  const c = Math.cos(rotY), s = Math.sin(rotY); let cx = -(txt.length * 4 - 1) / 2;
  for (const ch of txt) { const f = FONT[ch]; if (f) for (let r = 0; r < 6; r++) for (let k = 0; k < 3; k++) if (+f[r] & (4 >> k)) { const u = (cx + k + 0.5) * px; g.add(new THREE.PlaneGeometry(px, px), color, [pos[0] + u * c, pos[1] + (2.5 - r) * px, pos[2] - u * s], [0, rotY, 0]); } cx += 4; }
}
/** analogue dial face in the glow buffer. local frame: +Z towards viewer. Rotation `tilt` about X. */
export function dial(gt: GB, gg: GB, r: number, pos: P3, tilt: number, color: number, ticks: number, redFrom = 99) {
  ea.set(tilt, 0, 0); const place = (x: number, y: number, z: number): P3 => { va.set(x, y, z).applyEuler(ea); return [va.x + pos[0], va.y + pos[1], va.z + pos[2]]; };
  gt.cyl(r * 1.14, r * 1.2, 0.02, C.black, place(0, 0, -0.004), [tilt + Math.PI / 2, 0, 0], 20);
  gt.torus(r * 1.1, r * 0.07, C.steel, place(0, 0, 0.008), [tilt, 0, 0], 20);
  for (let i = 0; i <= ticks; i++) { const a = dialAngle(i / ticks), big = i % 2 === 0, l = r * (big ? 0.24 : 0.13), m = r * 0.96 - l / 2; const g = new THREE.BoxGeometry(r * (big ? 0.07 : 0.04), l, 0.001).rotateZ(a - Math.PI / 2); gg.add(g, i >= redFrom ? 0xff5040 : color, place(Math.cos(a) * m, Math.sin(a) * m, 0.0085), [tilt, 0, 0]); }
}
/** needle sweep: 0 = lower left, 1 = lower right (clockwise) */
export const dialAngle = (t: number) => Math.PI * (1.25 - 1.5 * Math.min(1.03, Math.max(0, t)));
export const needleGeo = (g: GB, r: number, color: number) => { g.box(r * 1.0, r * 0.075, 0.003, color, [r * 0.36, 0, 0.013]); g.cyl(r * 0.1, r * 0.1, 0.006, color, [0, 0, 0.013], [Math.PI / 2, 0, 0], 8); };

/** Rigid skinned pair (toon + glow [+ transparent]) sharing one skeleton. Parts are authored in bone-local space => 1 draw per material. */
export class RigidSkin {
  bones: THREE.Bone[] = []; meshes: THREE.SkinnedMesh[] = []; tris = 0;
  private skel!: THREE.Skeleton;
  constructor(private root: THREE.Object3D) {}
  bone(pos: P3 = [0, 0, 0], parent?: THREE.Object3D) { const b = new THREE.Bone(); b.position.set(...pos); (parent ?? this.root).add(b); this.bones.push(b); return b; }
  mesh(geo: THREE.BufferGeometry, mat: THREE.Material, center: THREE.Vector3, radius: number, shadow = false) {
    this.skel ??= new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    const m = new THREE.SkinnedMesh(geo, mat); m.bind(this.skel, new THREE.Matrix4()); m.boundingSphere = new THREE.Sphere(center.clone(), radius); m.castShadow = m.receiveShadow = shadow;
    this.root.add(m); this.meshes.push(m); this.tris += geo.attributes.position.count / 3; return m;
  }
}
/** merge parts that carry RGBA colours (glass, rotor discs) */
export function rgba(geo: THREE.BufferGeometry, color: number, alpha: number, bone: number) {
  const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 4), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { a.set([c.r, c.g, c.b, alpha], i * 4); si[i * 4] = bone; sw[i * 4] = 1; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 4)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g;
}
let clearM: THREE.MeshBasicMaterial | null = null, charM: THREE.MeshToonMaterial | null = null;
/** front faces only: glass disappears when seen from inside, so no overdraw in the cockpit */
export const clearVC = () => (clearM ??= new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
export const charred = () => (charM ??= new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp(), color: 0x35302e }));
export { toonVC, glowVC };

/** small live canvas display */
export class Screen {
  mesh: THREE.Mesh; ctx: CanvasRenderingContext2D; private tex: THREE.CanvasTexture; private t = 0;
  constructor(w: number, h: number, public px = 256, public py = 128) {
    const c = document.createElement('canvas'); c.width = px; c.height = py; this.ctx = c.getContext('2d')!; this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, fog: false })); this.clear();
  }
  clear() { this.ctx.fillStyle = '#071018'; this.ctx.fillRect(0, 0, this.px, this.py); this.tex.needsUpdate = true; }
  tick(dt: number, draw: (c: CanvasRenderingContext2D) => void) { this.t -= dt; if (this.t > 0) return; this.t = 0.11; this.ctx.fillStyle = '#071018'; this.ctx.fillRect(0, 0, this.px, this.py); draw(this.ctx); this.tex.needsUpdate = true; }
}

// ---------- aiming ----------
const inv = new THREE.Quaternion();
const ao = new THREE.Vector3(), ad = new THREE.Vector3(), aim = new THREE.Vector3();
/** world point looked/pointed at. returns ray origin/dir in `ray`. */
export const ray = { o: ao, d: ad };
export function aimPoint(useHand: boolean, max: number, out: THREE.Vector3) {
  const h = G.input.hands[1];
  if (useHand && h.active) { ao.copy(h.pos); ad.set(0, 0, -1).applyQuaternion(h.quat); } else { ao.copy(G.rig.headPos); ad.copy(G.rig.headFwd); }
  ad.normalize(); let t = max; const th = G.combat.rayTarget(ao, ad, max, 'ally', 0.6); if (th) t = Math.max(4, th.t); const gh = G.world.raycast(ao, ad, t); if (gh) t = Math.max(4, gh.t);
  return out.copy(ao).addScaledVector(ad, t);
}
/** direction muzzle->point in `parent` local space, limited to a cone round -Z. result written to `out` (local). */
export function coneLocal(muzzle: THREE.Vector3, point: THREE.Vector3, parentQ: THREE.Quaternion, maxAng: number, out: THREE.Vector3) {
  out.copy(point).sub(muzzle).normalize().applyQuaternion(inv.copy(parentQ).invert());
  const a = Math.acos(THREE.MathUtils.clamp(-out.z, -1, 1)); if (a > maxAng) { const k = Math.hypot(out.x, out.y) || 1, s = Math.sin(maxAng); out.set(out.x / k * s, out.y / k * s, -Math.cos(maxAng)); } return out;
}
/** aim marker of constant angular size */
export class Reticle {
  mesh: THREE.Mesh;
  constructor(kind: 'gun' | 'lock', color: number) {
    const parts = new GB();
    if (kind === 'gun') { parts.add(new THREE.RingGeometry(0.8, 1, 28), 0xffffff); parts.add(new THREE.CircleGeometry(0.12, 8), 0xffffff); for (let i = 0; i < 4; i++) parts.add(new THREE.PlaneGeometry(0.12, 0.5).translate(0, 1.3, 0).rotateZ(i * Math.PI / 2), 0xffffff); }
    else for (let i = 0; i < 4; i++) { parts.add(new THREE.PlaneGeometry(0.1, 0.62).translate(-1, 0.72, 0).rotateZ(i * Math.PI / 2), 0xffffff); parts.add(new THREE.PlaneGeometry(0.62, 0.1).translate(-0.72, 1, 0).rotateZ(i * Math.PI / 2), 0xffffff); }
    this.mesh = new THREE.Mesh(parts.build(), new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false })); this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  show(p: THREE.Vector3, ang: number, min = 0) {
    aim.copy(p).sub(G.rig.headPos); const d = aim.length(); if (d < 0.5) { this.mesh.visible = false; return; }
    this.mesh.visible = true; this.mesh.position.copy(G.rig.headPos).addScaledVector(aim, 0.96); this.mesh.quaternion.copy(G.rig.headQuat); this.mesh.scale.setScalar(Math.max(min, d * ang) * 0.96);
  }
  attach(on: boolean) { if (on) G.scene.add(this.mesh); else { this.mesh.removeFromParent(); this.mesh.visible = false; } }
}
/** damage that also triggers onKill callbacks */
export function hurt(t: Target, dmg: number, at: THREE.Vector3, dir: THREE.Vector3, src: Target) {
  const c = G.combat as any; if (c.hurt) c.hurt(t, dmg, at.clone(), dir.clone(), src); else t.takeDamage(dmg, at.clone(), dir.clone(), src);
}
const probe = new THREE.Vector3();
/** find a free standing spot next to a vehicle. candidates in local x,z */
export function findExit(pos: THREE.Vector3, yaw: number, cand: P2[], out: THREE.Vector3) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const [x, z] of cand) {
    out.set(pos.x + x * c + z * s, pos.y + 0.3, pos.z - x * s + z * c); out.y = G.world.floorHeight(out.x, out.z, pos.y + 1); if (Math.abs(out.y - pos.y) > 1.6) continue;
    probe.copy(out); G.world.resolve(probe, 0.35, 1.8, 0.4); if (Math.hypot(probe.x - out.x, probe.z - out.z) < 0.5) { out.copy(probe); out.y = G.world.floorHeight(out.x, out.z, pos.y + 1); return out; }
  }
  return out.set(pos.x, G.world.floorHeight(pos.x, pos.z, pos.y + 1.5), pos.z);
}
/** WASD diagonals come in normalised; restore full deflection per axis */
export function axes(out: { x: number; y: number }) {
  const m = G.input.move; out.x = m.x; out.y = m.y; if (!G.input.vr && m.lengthSq() > 0.98) { const k = Math.max(Math.abs(m.x), Math.abs(m.y)); out.x /= k; out.y /= k; } return out;
}
export const step01 = (t: number) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

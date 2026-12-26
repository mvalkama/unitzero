// Finds surfaces that would flicker: nearly parallel, same facing, different colour, closer than `eps`, overlapping. window.zf(mesh, eps, colourTol)
import * as THREE from 'three';
import { bench } from './bench';
import { G } from '../src/core/G';
import { createFX } from '../src/fx';
import { createSpace } from '../src/space';
const b = bench({ stubWorld: false }); G.fx = createFX(b.scene); const S = createSpace(b.scene); (window as any).S = S; G.world = S;
type T = { p: THREE.Vector3[]; n: THREE.Vector3; d: number; c: number[]; lo: THREE.Vector3; hi: THREE.Vector3; i: number };
/** overlap polygon of two triangles projected on the main plane of a */
function clip(a: T, q: T) {
  const ax = [Math.abs(a.n.x), Math.abs(a.n.y), Math.abs(a.n.z)], k = ax.indexOf(Math.max(...ax)), u = (k + 1) % 3, v = (k + 2) % 3, P = (t: T) => t.p.map(p => [p.getComponent(u), p.getComponent(v)]);
  let poly = P(q); const s = P(a), area2 = (s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[1][1] - s[0][1]) * (s[2][0] - s[0][0]), sg = Math.sign(area2);
  for (let i = 0; i < 3 && poly.length; i++) { const A = s[i], B = s[(i + 1) % 3], f = (p: number[]) => sg * ((B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0])), out: number[][] = []; for (let j = 0; j < poly.length; j++) { const c = poly[j], d = poly[(j + 1) % poly.length], fc = f(c), fd = f(d); if (fc >= 0) out.push(c); if (fc * fd < 0) { const t = fc / (fc - fd); out.push([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t]); } } poly = out; }
  if (poly.length < 3) return null; let ar = 0; for (let i = 0; i < poly.length; i++) { const c = poly[i], d = poly[(i + 1) % poly.length]; ar += c[0] * d[1] - c[1] * d[0]; } ar = Math.abs(ar) / 2; const m = poly.reduce((o, p) => [o[0] + p[0] / poly.length, o[1] + p[1] / poly.length], [0, 0]);
  const at = (t: T, w: number[]) => { const o = new THREE.Vector3(); o.setComponent(u, w[0]); o.setComponent(v, w[1]); o.setComponent(k, (t.d - t.n.getComponent(u) * w[0] - t.n.getComponent(v) * w[1]) / t.n.getComponent(k)); return o; };
  let gap = 1e9; for (const w of [...poly, m]) gap = Math.min(gap, at(a, w).distanceTo(at(q, w))); const x = poly.map(w => (at(a, w).sub(at(q, w))).dot(a.n)); if (Math.min(...x) < 0 && Math.max(...x) > 0) gap = 0; return { ar, gap, at: at(a, m) };
}
(window as any).zf = (mesh: THREE.Mesh, eps: number, tol = .02, minArea = .01, dot = .995) => {
  const g = mesh.geometry, ix = g.index, pa = g.attributes.position, ca = g.attributes.color, N = (ix ? ix.count : pa.count) / 3, L: T[] = [];
  for (let i = 0; i < N; i++) { const id = [0, 1, 2].map(k => ix ? ix.getX(i * 3 + k) : i * 3 + k), p = id.map(k => new THREE.Vector3().fromBufferAttribute(pa, k)), n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])); if (n.lengthSq() < 1e-10) continue; n.normalize(); const c = [0, 1, 2].map(k => ca ? id.reduce((s, q) => s + ca.getComponent(q, k), 0) / 3 : 1); L.push({ p, n, d: n.dot(p[0]), c, lo: p[0].clone().min(p[1]).min(p[2]).subScalar(eps), hi: p[0].clone().max(p[1]).max(p[2]).addScalar(eps), i }); }
  L.sort((a, q) => a.lo.z - q.lo.z); const out: any[] = [];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && L[j].lo.z < L[i].hi.z; j++) { const a = L[i], q = L[j]; if (a.lo.x > q.hi.x || q.lo.x > a.hi.x || a.lo.y > q.hi.y || q.lo.y > a.hi.y || a.n.dot(q.n) < dot) continue; const dc = Math.hypot(...a.c.map((v, k) => v - q.c[k])); if (dc < tol) continue; const r = clip(a, q); if (r && r.ar > minArea && r.gap < eps) out.push({ at: r.at.toArray().map(v => +v.toFixed(2)), gap: +r.gap.toFixed(3), ar: +r.ar.toFixed(2), N: a.n, n: a.n.toArray().map(v => +v.toFixed(1)).join(), c: [a.c, q.c].map(c => '#' + new THREE.Color(...c as [number, number, number]).getHexString()).join(' ') }); }
  // drop what is buried inside a solid: looking out along the normal you would first meet the back of something
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), M = new THREE.Mesh(g, mat), rc = new THREE.Raycaster(); mesh.updateMatrixWorld(); const vis = out.filter(o => { const n = o.N as THREE.Vector3; delete o.N; for (const t of [[0, 0, 0], [.35, .2, .1], [-.2, .3, -.3]]) { rc.set(new THREE.Vector3(...o.at as [number, number, number]).addScaledVector(n, o.gap + .03), n.clone().add(new THREE.Vector3(...t as [number, number, number])).normalize()); const h = rc.intersectObject(M)[0]; if (h && h.face!.normal.dot(rc.ray.direction) > 0) return false; } return true; });
  return vis.sort((a, q) => q.ar - a.ar);
};

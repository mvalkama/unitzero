import * as THREE from 'three';
import { GB } from '../core/geo';
export type V3 = [number, number, number];
export interface Sec { z: number; w: number; t: number; b: number; c: number; x?: number }
/** Ship hull from chamfered cross sections along z (ascending). colours: top, upper chamfer, side, lower chamfer, bottom, caps. Flat shaded. */
export function loft(g: GB, s: Sec[], col: [number, number, number, number, number, number], caps = 3) {
  const ring = (k: Sec): V3[] => { const x = k.x ?? 0, { w, t, b, c, z } = k; return [[x - w + c, t, z], [x + w - c, t, z], [x + w, t - c, z], [x + w, b + c, z], [x + w - c, b, z], [x - w + c, b, z], [x - w, b + c, z], [x - w, t - c, z]]; };
  const cl = [col[0], col[1], col[2], col[3], col[4], col[3], col[2], col[1]], by = new Map<number, number[]>();
  const push = (c: number, ...p: V3[]) => { let a = by.get(c); if (!a) by.set(c, a = []); for (const q of p) a.push(...q); };
  for (let i = 0; i + 1 < s.length; i++) { const a = ring(s[i]), b = ring(s[i + 1]); for (let j = 0; j < 8; j++) { const k = (j + 1) % 8; push(cl[j], a[j], b[j], b[k], a[j], b[k], a[k]); } }
  if (caps & 1) { const a = ring(s[0]); for (let j = 1; j < 7; j++) push(col[5], a[0], a[j], a[j + 1]); }
  if (caps & 2) { const a = ring(s[s.length - 1]); for (let j = 1; j < 7; j++) push(col[5], a[0], a[j + 1], a[j]); }
  for (const [c, a] of by) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); q.computeVertexNormals(); g.add(q, c); }
}
/** hull height along z, as [z, height] points */
type Skin = [number, number][];
const skinAt = (k: Skin, z: number) => { let i = 1; while (i < k.length - 1 && z > k[i][0]) i++; const [a, p] = k[i - 1], [b, q] = k[i]; return p + (q - p) * Math.max(0, Math.min(1, (z - a) / (b - a))); };
/** scatter hull plates/boxes over a rectangle. axis = normal axis (0,1,2), s = side, at = plane.
 *  No two plates, and no plate and the hull (`skin`), end up at nearly the same height: that flickers from afar. `keep` = areas [u0,u1,v0,v1] left free */
export function greeble(g: GB, R: () => number, n: number, axis: number, s: number, at: number, u: [number, number], v: [number, number], size: [number, number], h: [number, number], cols: number[], skin?: Skin, keep: [number, number, number, number][] = []) {
  const done: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = size[0] + R() * R() * (size[1] - size[0]), b = size[0] + R() * R() * (size[1] - size[0]), k0 = h[0] + R() * (h[1] - h[0]), U = u[0] + R() * (u[1] - u[0]), W = v[0] + R() * (v[1] - v[0]), c = cols[R() * cols.length | 0], hu = axis === 2 ? a * .75 : a / 2, hv = axis === 2 ? b / 2 : b * .9;
    if (keep.some(r => U + hu > r[0] && U - hu < r[1] && W + hv > r[2] && W - hv < r[3])) continue;
    let k = k0; for (let n = 0; n < 12; n++) { const top = at + s * k, near = skin && [-1, 0, 1].some(e => Math.abs(top - skinAt(skin, W + e * hv)) < .35); if (!near && !done.some(d => Math.abs(d[4] - k) < .25 && Math.abs(d[0] - U) < d[2] + hu && Math.abs(d[1] - W) < d[3] + hv)) break; k += .3; }
    done.push([U, W, hu, hv, k]); const o = at + s * k * .5;
    if (axis === 0) g.box(k, a, b * 1.8, c, [o, U, W]); else if (axis === 1) g.box(a, k, b * 1.8, c, [U, o, W]); else g.box(a * 1.5, b, k, c, [U, W, o]);
  }
}
/** one-sided quad facing `n` axis */
export const quad = (g: GB, w: number, h: number, c: number, p: V3, r: V3) => g.add(new THREE.PlaneGeometry(w, h), c, p, r);
/** row of lit windows on a side wall (normal ±x) */
export function windows(g: GB, R: () => number, x: number, s: number, y: number, z0: number, z1: number, gap: number, c: number, fill = .75, w = 1.1, h = .7) { for (let z = z0; z < z1; z += gap) if (R() < fill) quad(g, w, h, c, [x + s * .35, y, z], [0, s * Math.PI / 2, 0]); }

const SIGNS: [string, number, number, (c: CanvasRenderingContext2D, w: number, h: number) => void][] = [];
const F = (px: number, w = 900) => `${w} ${px}px "Hiragino Sans","Noto Sans JP","Noto Sans CJK JP","Yu Gothic",Arial,sans-serif`;
const txt = (c: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, col: string, al: CanvasTextAlign = 'center', max?: number) => { c.font = F(px); c.fillStyle = col; c.textAlign = al; c.textBaseline = 'middle'; c.fillText(s, x, y, max); };
const plate = (bg: string, fg: string, a: string, b: string) => (c: CanvasRenderingContext2D, w: number, h: number) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = fg; c.lineWidth = 4; c.strokeRect(6, 6, w - 12, h - 12); txt(c, a, w / 2, h * .36, h * .4, fg, 'center', w - 24); txt(c, b, w / 2, h * .74, h * .24, fg, 'center', w - 24); };
SIGNS.push(
  ['name', 1024, 190, (c, w) => { txt(c, 'KAGUYA', 24, 100, 170, '#1d2b52', 'left', 640); txt(c, '輝夜', w - 24, 100, 160, '#c8322c', 'right', 330); }],
  ['moon', 256, 256, c => { c.fillStyle = '#c8322c'; c.beginPath(); c.arc(128, 128, 118, 0, 7); c.fill(); c.fillStyle = '#f6f1e2'; c.beginPath(); c.arc(128, 128, 88, 0, 7); c.fill(); c.fillStyle = '#c8322c'; c.beginPath(); c.arc(162, 104, 76, 0, 7); c.fill(); }],
  ['num', 256, 256, c => txt(c, '07', 128, 136, 220, '#1d2b52', 'center', 250)],
  ['deck01', 512, 256, c => { txt(c, '01', 256, 110, 200, '#ffd84a'); txt(c, '着艦デッキ', 256, 226, 48, '#ffd84a'); }],
  ['danger', 256, 128, plate('#ffc21a', '#1a1a1a', '危 険', 'DANGER / THRUST AREA')],
  ['fire', 256, 128, plate('#c8322c', '#ffffff', '火気厳禁', 'NO OPEN FLAME')],
  ['lock', 256, 128, plate('#1d4e8a', '#ffffff', '気密扉', 'AIRLOCK 3-B')],
  ['maint', 256, 128, plate('#2b7a55', '#ffffff', '整備区画', 'MAINTENANCE')],
  ['out', 512, 128, plate('#1a1e2a', '#7be8ff', '発着口  真空注意', 'FLIGHT MOUTH - VACUUM BEYOND FIELD')],
  ['head', 256, 128, plate('#ffffff', '#c8322c', '頭上注意', 'WATCH YOUR HEAD')],
  ['ready', 256, 128, plate('#14211c', '#73ffb0', 'おかえり', 'WELCOME HOME, PILOT')],
);
/** All lettering of the ship: one texture, one mesh. */
export class Signs {
  private rect: Record<string, [number, number, number, number]> = {}; private p: THREE.BufferGeometry[] = []; tex: THREE.CanvasTexture;
  constructor() {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024; const c = cv.getContext('2d')!; let x = 0, y = 0, rh = 0;
    for (const [n, w, h, f] of SIGNS) { if (x + w > 1024) { x = 0; y += rh + 8; rh = 0; } c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); f(c, w, h); c.restore(); this.rect[n] = [x, y, w, h]; x += w; rh = Math.max(rh, h); }
    this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
  }
  add(n: string, w: number, p: V3, r: V3) {
    const [x, y, W, H] = this.rect[n], g = new THREE.PlaneGeometry(w, w * H / W), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, (x + 1 + u.getX(i) * (W - 2)) / 1024, 1 - (y + 1 + (1 - u.getY(i)) * (H - 2)) / 1024);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), new THREE.Vector3(1, 1, 1))); this.p.push(g); return this;
  }
  parts() { return this.p; }
}

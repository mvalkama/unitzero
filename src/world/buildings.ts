import * as THREE from 'three';
import { HELIPAD, N_BLOCKS, blockCenter } from '../core/layout';
import { rng } from '../core/rng';
import { FB, RGB, rgb, TILE } from './facade';
import { L } from './tex';
import { SunMap, worldMat } from './mats';

export interface Part { x0: number; z0: number; x1: number; z1: number; h: number }
export interface Building {
  id: number; min: THREE.Vector3; max: THREE.Vector3; standing: boolean;
  parts: Part[]; hp: number; maxHp: number; stage: number;
  sector: number; v0: number; v1: number; i0: number; i1: number; /** detail index range */ j0: number; j1: number; tint: RGB;
  /** rubble: current height (0 none) */
  rub: number; rubMax: number;
}
export const isPark = (i: number, j: number) => blockCenter(i) === HELIPAD.x && blockCenter(j) === HELIPAD.z;
/** open car park blocks give sight lines */
export const isLot = (i: number, j: number) => (i === 2 && j === 3) || (i === 6 && j === 1);

const WALLS = [0xe8e2d6, 0xd9d3cf, 0xc9d2d6, 0xe6d2bd, 0xcfb7a6, 0xb9c4c0, 0xf0ece4, 0xc6a693, 0xa9b4c4, 0xdcc7b0];
const ACC = [0xc8402f, 0x2f6f9f, 0xe0a030, 0x2f8a6a, 0x8f4a7a, 0xd96a2c];

export class City {
  list: Building[] = []; meshes: THREE.Mesh[] = []; private orig: Uint16Array[] = [];
  mat = worldMat('facade'); private core: number[] = [];
  /** drop signs/balconies/roof clutter of sectors that are far away */
  lod(h: THREE.Vector3) { this.meshes.forEach((m, i) => { const b = m.geometry.boundingBox!, far = b.distanceToPoint(h) > (m.geometry.drawRange.count === Infinity ? 150 : 135); m.geometry.setDrawRange(0, far ? this.core[i] : Infinity); }); }
  constructor(group: THREE.Group, public sun: SunMap) {
    const SEC = 3, fbs = Array.from({ length: SEC * SEC }, () => new FB()), R = rng(4711);
    for (let j = 0; j < N_BLOCKS; j++) for (let i = 0; i < N_BLOCKS; i++) {
      if (isPark(i, j) || isLot(i, j)) continue;
      const s = Math.floor(j / 3) * SEC + Math.floor(i / 3), cx = blockCenter(i), cz = blockCenter(j), dc = Math.max(Math.abs(i - 4), Math.abs(j - 4));
      const q = 18.6, gap = 1.3 + R() * .8, sp = (R() - .5) * 7, sp2 = (R() - .5) * 7, r = R();
      const top = [58, 46, 34, 24, 17][dc], H = () => Math.max(8, top * (.45 + R() * .62));
      const add = (x0: number, z0: number, x1: number, z1: number, h: number) => this.make(fbs[s], s, cx + x0, cz + z0, cx + x1, cz + z1, h, [z1 > q - 1, x1 > q - 1, z0 < 1 - q, x0 < 1 - q], R);
      if (r < (dc < 2 ? .45 : .12)) add(-q + 1.5, -q + 1.5, q - 1.5, q - 1.5, Math.max(H(), top * .8));
      else if (r < .5) { if (R() < .5) { add(-q, -q, sp - gap, q, H()); add(sp + gap, -q, q, q, H()); } else { add(-q, -q, q, sp - gap, H()); add(-q, sp + gap, q, q, H()); } }
      else if (r < .75) { add(-q, -q, sp - gap, q, H()); add(sp + gap, -q, q, sp2 - gap, H() * .8); add(sp + gap, sp2 + gap, q, q, H() * .7); }
      else { add(-q, -q, sp - gap, sp2 - gap, H()); add(sp + gap, -q, q, sp2 - gap, H() * .7); add(-q, sp2 + gap, sp - gap, q, H() * .75); add(sp + gap, sp2 + gap, q, q, H()); }
    }
    for (const f of fbs) { const m = new THREE.Mesh(f.geometry(), this.mat); m.castShadow = m.receiveShadow = true; m.name = 'city'; group.add(m); this.meshes.push(m); this.orig.push((m.geometry.attributes.color.array as Uint16Array).slice()); }
    this.core = fbs.map(f => f.idx.length); for (const b of this.list) { b.j0 += this.core[b.sector]; b.j1 += this.core[b.sector]; }
    for (const b of this.list) for (const p of b.parts) sun.boxes.push({ ...p, on: () => b.standing });
  }
  private make(f: FB, sector: number, x0: number, z0: number, x1: number, z1: number, h: number, street: boolean[], R: () => number) {
    const w = x1 - x0, d = z1 - z0, area = w * d, G0 = 4.2, id = this.list.length, v0 = f.v, i0 = f.idx.length, j0 = f.idx2.length, parts: Part[] = [];
    let floors = Math.max(1, Math.round((h - G0) / 3.2)); const tall = floors > 9, small = Math.min(w, d) < 15 && floors < 9;
    const pickW = WALLS[R() * WALLS.length | 0], tint = rgb(pickW, .86 + R() * .16), acc = rgb(ACC[R() * ACC.length | 0]), grey = rgb(0x9a98a0), dark = rgb(0x55565f), white = rgb(0xe9e8e4);
    const style = tall ? (R() < .55 ? L.curtain : R() < .6 ? L.ribbon : L.office) : small ? (R() < .5 ? L.tile : L.office) : [L.balcony, L.balcony, L.ribbon, L.office, L.tile][R() * 5 | 0];
    // tall ones sit on a podium
    let X0 = x0, X1 = x1, Z0 = z0, Z1 = z1, podium = 0;
    if (tall && area > 700) { podium = 2 + (R() * 2 | 0); const m = 3 + R() * 2.5; X0 += m; X1 -= m; Z0 += m; Z1 -= m; }
    const top = G0 + floors * 3.2, yP = G0 + podium * 3.2;
    // side s of a rect: 0 +Z, 1 +X, 2 -Z, 3 -X
    const side = (s: number, a0: number, b0: number, a1: number, b1: number, o = 0): [number, number, number, number] => s === 0 ? [a0, b1 + o, a1, b1 + o] : s === 1 ? [a1 + o, b1, a1 + o, b0] : s === 2 ? [a1, b0 - o, a0, b0 - o] : [a0 - o, b0, a0 - o, b1];
    const N: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const uOff = (R() * 16 | 0), vOff = (R() * 16 | 0) / 4;
    const facade = (s: number, a0: number, b0: number, a1: number, b1: number, y0: number, y1: number, lay: number, col: RGB) => { const e = side(s, a0, b0, a1, b1), l = Math.hypot(e[2] - e[0], e[3] - e[1]), bays = Math.max(1, Math.round(l / 3.2)); f.wall(e[0], e[1], e[2], e[3], y0, y1, col, lay, uOff + s, vOff, uOff + s + bays / 4, vOff + (y1 - y0) / TILE); };
    /** box glued to side s: from u along, depth out */
    const stick = (s: number, a0: number, b0: number, a1: number, b1: number, u: number, wid: number, y0: number, y1: number, out: number, col: RGB, sides: number, off = 0) => {
      const e = side(s, a0, b0, a1, b1), l = Math.hypot(e[2] - e[0], e[3] - e[1]), dx = (e[2] - e[0]) / l, dz = (e[3] - e[1]) / l, n = N[s];
      const ax = e[0] + dx * u + n[0] * off, az = e[1] + dz * u + n[1] * off, bx = ax + dx * wid, bz = az + dz * wid, ox = n[0] * out, oz = n[1] * out;
      if (sides & 1) f.wall(ax + ox, az + oz, bx + ox, bz + oz, y0, y1, col); if (sides & 2) f.wall(bx + ox, bz + oz, bx, bz, y0, y1, col); if (sides & 4) f.wall(ax, az, ax + ox, az + oz, y0, y1, col);
      const mx0 = Math.min(ax, bx, ax + ox, bx + ox), mx1 = Math.max(ax, bx, ax + ox, bx + ox), mz0 = Math.min(az, bz, az + oz, bz + oz), mz1 = Math.max(az, bz, az + oz, bz + oz);
      if (sides & 16) f.top(mx0, mz0, mx1, mz1, y1, col); if (sides & 32) f.top(mx0, mz0, mx1, mz1, y0, col, 0, true); return l;
    };
    // --- ground floor
    for (let s = 0; s < 4; s++) {
      const e = side(s, x0, z0, x1, z1), l = Math.hypot(e[2] - e[0], e[3] - e[1]), n = N[s];
      if (!street[s]) { f.wall(e[0], e[1], e[2], e[3], 0, G0, [tint[0] * .8, tint[1] * .8, tint[2] * .8], L.plain); if (R() < .6) stick(s, x0, z0, x1, z1, l * .4, .95, .12, 2.2, .04, dark, 23); for (let k = 0; k < 2; k++) stick(s, x0, z0, x1, z1, l * (.2 + R() * .6), .85, .2, .95, .4, white, 23); continue; }
      const row = tall ? 1 : R() < .7 ? 0 : 1, seg = Math.max(1, Math.round(l / 6.4)), o = (R() * 2 | 0) / 2;
      f.wall(e[0], e[1], e[2], e[3], 0, G0, [1, 1, 1], L.shop, o, row ? .002 : .502, o + seg / 2, row ? .498 : .998);
      stick(s, x0, z0, x1, z1, 0, l, G0 - .22, G0 + .1, .45, grey, 55);            // canopy ledge
      if (row === 0) for (let k = 0; k < seg; k++) if (R() < .75) { // sloped awnings
        const a = (k + .06) * l / seg, bb = (k + (R() < .5 ? .47 : .94)) * l / seg, dx = (e[2] - e[0]) / l, dz = (e[3] - e[1]) / l, c = R() < .5 ? acc : rgb(ACC[R() * ACC.length | 0]);
        const P = (u: number, out: number, y: number): RGB => [e[0] + dx * u + n[0] * out, y, e[1] + dz * u + n[1] * out], out = 1.25;
        f.quad(P(a, out, 2.55), P(bb, out, 2.55), P(bb, .02, 3.05), P(a, .02, 3.05), [n[0] * .37, .93, n[1] * .37], c, 0, 0, 0, .01, .01); f.quad(P(a, out, 2.35), P(bb, out, 2.35), P(bb, out, 2.55), P(a, out, 2.55), [n[0], 0, n[1]], [c[0] * .8, c[1] * .8, c[2] * .8], 0, 0, 0, .01, .01); f.quad(P(bb, out, 2.53), P(a, out, 2.53), P(a, .02, 3.03), P(bb, .02, 3.03), [-n[0] * .37, -.93, -n[1] * .37], [c[0] * .5, c[1] * .5, c[2] * .5], 0, 0, 0, .01, .01);
      }
    }
    // --- bodies
    const body = (a0: number, b0: number, a1: number, b1: number, y0: number, y1: number, lay: number, roof: boolean) => {
      for (let s = 0; s < 4; s++) { const st = street[s] || podium > 0; facade(s, a0, b0, a1, b1, y0, y1, st ? lay : lay === L.balcony || lay === L.curtain ? L.office : lay, tint); }
      f.top(a0, b0, a1, b1, y1, roof ? grey : dark); parts.push({ x0: a0, z0: b0, x1: a1, z1: b1, h: y1 });
      const p = .28, ph = y1 + 1.05, c: RGB = [tint[0] * .92, tint[1] * .92, tint[2] * .92];
      f.box(a0 - .08, y1 - .15, b0 - .08, a1 + .08, ph, b0 + p, c, 31); f.box(a0 - .08, y1 - .15, b1 - p, a1 + .08, ph, b1 + .08, c, 31); f.box(a0 - .08, y1 - .15, b0 + p, a0 + p, ph, b1 - p, c, 26); f.box(a1 - p, y1 - .15, b0 + p, a1 + .08, ph, b1 - p, c, 26);
    };
    if (podium) { body(x0, z0, x1, z1, G0, yP, L.ribbon, false); body(X0, Z0, X1, Z1, yP, top, style, true); } else body(x0, z0, x1, z1, G0, top, style, true);
    f.detail = true;
    // --- relief per style
    for (let s = 0; s < 4; s++) {
      if (!street[s] && !podium) { if (floors < 9) for (let k = 0; k < 3; k++) { const y = G0 + 3.2 * (R() * floors | 0) + .3; stick(s, X0, Z0, X1, Z1, 1.5 + R() * ((s & 1 ? Z1 - Z0 : X1 - X0) - 4), .85, y, y + .7, .4, white, 55); } continue; }
      const e = side(s, X0, Z0, X1, Z1), l = Math.hypot(e[2] - e[0], e[3] - e[1]), bays = Math.max(1, Math.round(l / 3.2)), y0 = podium ? yP : G0;
      if (style === L.balcony) for (let k = 0; k < floors; k++) { const y = G0 + k * 3.2; stick(s, X0, Z0, X1, Z1, .3, l - .6, y - .14, y + 1.05, 1.25, k % 2 ? [tint[0] * .95, tint[1] * .95, tint[2] * .95] : tint, 39); if (k < 6) for (let u = 6.4; u < l - 3; u += 6.4) stick(s, X0, Z0, X1, Z1, u - .05, .1, y + 1.05, y + 3.06, 1.1, white, 7); }
      else if (style === L.office) for (let b = 0; b <= bays; b += tall ? 1 : 2) stick(s, X0, Z0, X1, Z1, b * l / bays - .2, .4, y0, top + .6, .4, tint, 23);
      else if (style === L.ribbon) for (let k = 1; k <= floors - podium; k++) stick(s, X0, Z0, X1, Z1, 0, l, y0 + k * 3.2 - .12, y0 + k * 3.2 + .12, .35, white, 49 | 6);
      else if (style === L.curtain) { for (let b = 0; b <= bays; b += 2) stick(s, X0, Z0, X1, Z1, b * l / bays - .1, .2, y0, top + 1.2, .3, white, 7); stick(s, X0, Z0, X1, Z1, 0, l, top - .3, top + 1.6, .35, acc, 55); }
      // blade signs over the pavement
      if (street[s] && floors < 14 && R() < .8) { const nS = 1 + (R() * 2 | 0); for (let k = 0; k < nS; k++) {
        const u = k ? l - 1.2 : 1, hS = Math.min(6.4, 3.2 * Math.max(1, floors - 1)), y = G0 + .5 + R() * Math.max(0, Math.min(6, top - G0 - hS - 1)), i = R() * 8 | 0, n = N[s], sx = podium ? side(s, x0, z0, x1, z1) : e, dx = (e[2] - e[0]) / l, dz = (e[3] - e[1]) / l, W = hS / 4, a = .35 + (style === L.balcony ? 1.2 : 0);
        const px = sx[0] + dx * u, pz = sx[1] + dz * u, qx = n[0], qz = n[1], t = .13, A = [px + qx * a, pz + qz * a], B = [px + qx * (a + W), pz + qz * (a + W)]; if (a + W > 2.4 && style === L.balcony) continue;
        // two faces, seen from both directions along the street
        f.wall(A[0] + dx * t, A[1] + dz * t, B[0] + dx * t, B[1] + dz * t, y, y + hS, white, L.sign, i / 8, .5, (i + 1) / 8, 1); f.wall(B[0] - dx * t, B[1] - dz * t, A[0] - dx * t, A[1] - dz * t, y, y + hS, white, L.sign, i / 8, .5, (i + 1) / 8, 1);
        f.wall(B[0] + dx * t, B[1] + dz * t, B[0] - dx * t, B[1] - dz * t, y, y + hS, dark); stick(s, podium ? x0 : X0, podium ? z0 : Z0, podium ? x1 : X1, podium ? z1 : Z1, u - .05, .1, y + hS * .8, y + hS * .8 + .1, a, dark, 55); stick(s, podium ? x0 : X0, podium ? z0 : Z0, podium ? x1 : X1, podium ? z1 : Z1, u - .05, .1, y + hS * .2, y + hS * .2 + .1, a, dark, 55);
      } }
    }
    // --- outside stair on one alley side of small buildings
    const al = street.findIndex(v => !v); if (small && al >= 0 && floors > 1 && Math.min(w, d) > 9) { for (let k = 0; k < Math.min(6, floors); k++) { const y = G0 + k * 3.2; stick(al, x0, z0, x1, z1, 1, 5, y - .1, y + .02, 1, dark, 55); stick(al, x0, z0, x1, z1, 1, 5, y + .9, y + 1, .05, dark, 1, .98); } }
    // --- roof clutter
    const rw = X1 - X0, rd = Z1 - Z0, rx = (k: number) => X0 + 1 + (rw - 2) * k, rz = (k: number) => Z0 + 1 + (rd - 2) * k, y = top;
    { const a = rx(.12), b = rz(.15); f.box(a, y, b, a + 3.6, y + 2.9, b + 3, tint, 31); f.wall(a + 1, b + 3.02, a + 1.9, b + 3.02, y, y + 2.1, dark); f.box(a - .15, y + 2.9, b - .15, a + 3.75, y + 3.1, b + 3.15, grey, 31);
      const cx = a + 1.8, cz = b + 1.5, yy = y + 4; for (const [p, q] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) f.box(cx + p - .08, y + 3.1, cz + q - .08, cx + p + .08, yy, cz + q + .08, dark, 15); const n = 8, cr = 1.25; for (let k = 0; k < n; k++) { const t = k / n * 6.2832, u = (k + 1) / n * 6.2832; f.wall(cx + Math.sin(t) * cr, cz + Math.cos(t) * cr, cx + Math.sin(u) * cr, cz + Math.cos(u) * cr, yy, yy + 2, rgb(0xe6ddc8)); f.quad([cx + Math.sin(t) * cr, yy + 2, cz + Math.cos(t) * cr], [cx + Math.sin(u) * cr, yy + 2, cz + Math.cos(u) * cr], [cx, yy + 2.4, cz], [cx, yy + 2.4, cz], [0, 1, 0], rgb(0xd8cdb8)); } }
    const nAC = Math.min(5, 1 + (rw * rd / 90 | 0)); for (let k = 0; k < nAC; k++) { const a = rx(.42) + k * 1.9; if (a > X1 - 2.6) break; const b = rz(.78); f.box(a, y + .25, b, a + 1.5, y + 1.75, b + 1.1, white, 31); f.top(a + .3, b + .15, a + 1.2, b + .95, y + 1.77, dark); }
    if (R() < .7) { const a = rx(.75), b = rz(.3), hA = 5 + R() * 6 + (tall ? 5 : 0); f.box(a - .07, y, b - .07, a + .07, y + hA, b + .07, tall ? rgb(0xc8402f) : grey, 15); for (let k = 0; k < 4; k++) f.box(a - .9 + k * .1, y + hA - .5 - k * .55, b - .03, a + .9 - k * .1, y + hA - .44 - k * .55, b + .03, grey, 53); }
    if (!small && floors > 3 && R() < .5) { const s = street[1] ? 1 : street[3] ? 3 : 0, i = R() * 4 | 0, e = side(s, X0, Z0, X1, Z1, -1), l = Math.hypot(e[2] - e[0], e[3] - e[1]), W = Math.min(12, l - 3), o = (l - W) / 2, dx = (e[2] - e[0]) / l, dz = (e[3] - e[1]) / l, n = N[s], hB = W / 2, yB = y + 1.6;
      const A = [e[0] + dx * o, e[1] + dz * o], B = [A[0] + dx * W, A[1] + dz * W], U0 = (i % 2) / 2, V0 = i < 2 ? .25 : 0; f.wall(A[0], A[1], B[0], B[1], yB, yB + hB, white, L.sign, U0, V0, U0 + .5, V0 + .25); f.wall(B[0] - n[0] * .3, B[1] - n[1] * .3, A[0] - n[0] * .3, A[1] - n[1] * .3, yB, yB + hB, grey);
      for (let k = 0; k <= 3; k++) { const u = o + W * k / 3 - .1; stick(s, X0, Z0, X1, Z1, u, .2, y, yB + hB, .2, dark, 7, -1.5); stick(s, X0, Z0, X1, Z1, u, .2, y + 2.5, y + 2.7, 1.6, dark, 55, -3); } }
    f.detail = false;
    const b: Building = { id, min: new THREE.Vector3(x0, 0, z0), max: new THREE.Vector3(x1, top, z1), standing: true, parts, hp: 0, maxHp: 0, stage: 0, sector, v0, v1: f.v, i0, i1: f.idx.length, j0, j1: f.idx2.length, tint, rub: 0, rubMax: Math.min(3, 1 + top * .045) };
    b.maxHp = b.hp = 90 + 16 * top * Math.max(.6, Math.min(1.3, Math.sqrt(area / 420))); this.list.push(b);
  }
  geo(b: Building) { return this.meshes[b.sector].geometry; }
  /** hide by collapsing the index range */
  hide(b: Building) { const ix = this.geo(b).index!, a = ix.array as Uint16Array; a.fill(b.v0, b.i0, b.i1); a.fill(b.v0, b.j0, b.j1); ix.addUpdateRange(b.i0, b.i1 - b.i0); ix.addUpdateRange(b.j0, b.j1 - b.j0); ix.needsUpdate = true; }
  scorch(b: Building, k: number) { const c = this.geo(b).attributes.color as THREE.BufferAttribute, a = c.array as Uint16Array; for (let i = b.v0 * 3; i < b.v1 * 3; i++) a[i] = a[i] * k; c.addUpdateRange(b.v0 * 3, (b.v1 - b.v0) * 3); c.needsUpdate = true; }
  indexCopy: (Uint16Array | Uint32Array)[] | null = null;
  snapshot() { this.indexCopy = this.meshes.map(m => (m.geometry.index!.array as Uint16Array).slice()); }
  reset() {
    this.meshes.forEach((m, s) => { const ix = m.geometry.index!, c = m.geometry.attributes.color as THREE.BufferAttribute; (ix.array as Uint16Array).set(this.indexCopy![s] as Uint16Array); ix.clearUpdateRanges(); ix.needsUpdate = true; (c.array as Uint16Array).set(this.orig[s]); c.clearUpdateRanges(); c.needsUpdate = true; });
    for (const b of this.list) { b.standing = true; b.hp = b.maxHp; b.stage = 0; b.rub = 0; }
  }
}

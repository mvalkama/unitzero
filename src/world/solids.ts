import * as THREE from 'three';
import type { Collider, RayHit } from '../core/types';
import { WORLD_R } from '../core/layout';
import { groundHeight, slabHeight, inFlat } from './ground';

/** static AABB in the spatial grid */
export interface Solid { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; kind: 'building' | 'static'; id: number; on: () => boolean; stamp: number }
const CS = 16, GN = 32, HALF = 256;
const cell = (v: number) => Math.max(0, Math.min(GN - 1, Math.floor((v + HALF) / CS)));

export class Solids {
  cells: Solid[][] = Array.from({ length: GN * GN }, () => []);
  colliders: Collider[] = []; private stamp = 0;
  private hn = new THREE.Vector3(); private ht = 0;
  add(s: Omit<Solid, 'stamp'>) { const o = { ...s, stamp: 0 }; for (let j = cell(s.z0); j <= cell(s.z1); j++) for (let i = cell(s.x0); i <= cell(s.x1); i++) this.cells[j * GN + i].push(o); }
  private slab(o: THREE.Vector3, d: THREE.Vector3, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, max: number) {
    if (o.x > x0 && o.x < x1 && o.y > y0 && o.y < y1 && o.z > z0 && o.z < z1) return false;
    let a = 0, b = max, ax = -1;
    for (let k = 0; k < 3; k++) {
      const oo = k === 0 ? o.x : k === 1 ? o.y : o.z, dd = k === 0 ? d.x : k === 1 ? d.y : d.z, lo = k === 0 ? x0 : k === 1 ? y0 : z0, hi = k === 0 ? x1 : k === 1 ? y1 : z1;
      if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) return false; continue; }
      let p = (lo - oo) / dd, q = (hi - oo) / dd; if (p > q) { const t = p; p = q; q = t; }
      if (p > a) { a = p; ax = k; } if (q < b) b = q; if (a > b) return false;
    }
    if (ax < 0) return false;
    this.ht = a; this.hn.set(ax === 0 ? -Math.sign(d.x) : 0, ax === 1 ? -Math.sign(d.y) : 0, ax === 2 ? -Math.sign(d.z) : 0); return true;
  }
  raycast(o: THREE.Vector3, d: THREE.Vector3, max: number, skipB = false): RayHit | null {
    let t = max, kind: RayHit['kind'] = 'ground', id: number | undefined, hit = false, nx = 0, ny = 1, nz = 0;
    const take = () => { t = this.ht; nx = this.hn.x; ny = this.hn.y; nz = this.hn.z; hit = true; };
    // grid walk
    const st = ++this.stamp; let i = Math.floor((o.x + HALF) / CS), j = Math.floor((o.z + HALF) / CS);
    const si = d.x > 0 ? 1 : -1, sj = d.z > 0 ? 1 : -1, ix = Math.abs(d.x) > 1e-9 ? 1 / d.x : 1e9 * si, iz = Math.abs(d.z) > 1e-9 ? 1 / d.z : 1e9 * sj;
    let tx = ((i + (si > 0 ? 1 : 0)) * CS - HALF - o.x) * ix, tz = ((j + (sj > 0 ? 1 : 0)) * CS - HALF - o.z) * iz, te = 0; const dx = Math.abs(CS * ix), dz = Math.abs(CS * iz);
    for (let n = 0; n < 160 && te <= t; n++) {
      if (i >= 0 && j >= 0 && i < GN && j < GN) for (const s of this.cells[j * GN + i]) {
        if (s.stamp === st) continue; s.stamp = st; if ((skipB && s.kind === 'building') || !s.on()) continue;
        if (this.slab(o, d, s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, t)) { take(); kind = s.kind; id = s.id; }
      } else if ((i < 0 && si < 0) || (i >= GN && si > 0) || (j < 0 && sj < 0) || (j >= GN && sj > 0)) break;
      if (tx < tz) { te = tx; tx += dx; i += si; } else { te = tz; tz += dz; j += sj; }
    }
    for (const c of this.colliders) if (c.enabled && this.slab(o, d, c.min.x, c.min.y, c.min.z, c.max.x, c.max.y, c.max.z, t)) { take(); kind = 'static'; id = undefined; }
    // ground: flat city shortcut, sphere tracing on the hills
    const ex = o.x + d.x * t, ez = o.z + d.z * t; let g = -1;
    if (inFlat(o.x, o.z) && inFlat(ex, ez)) {
      if (d.y < 0 && o.y >= 0) { g = Math.max(0, (slabHeight(o.x + d.x * -o.y / d.y, o.z + d.z * -o.y / d.y) - o.y) / d.y); }
    } else if (Math.min(o.y, o.y + d.y * t) < 85) {
      let q = 0, p = 0; for (let n = 0; n < 64 && q <= t; n++) { const h = o.y + d.y * q - groundHeight(o.x + d.x * q, o.z + d.z * q); if (h <= 0.01) { let a = p, b = q; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (o.y + d.y * m > groundHeight(o.x + d.x * m, o.z + d.z * m)) a = m; else b = m; } g = q === 0 && d.y >= 0 ? -1 : b; break; } if (d.y >= 0 && h > 85) break; p = q; q += Math.max(.5, h * .75); }
    }
    if (g >= 0 && g < t) { t = g; hit = true; kind = 'ground'; id = undefined; const x = o.x + d.x * t, z = o.z + d.z * t; nx = groundHeight(x - 1, z) - groundHeight(x + 1, z); nz = groundHeight(x, z - 1) - groundHeight(x, z + 1); ny = 2; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; }
    return hit ? { t, point: new THREE.Vector3().copy(o).addScaledVector(d, t), normal: new THREE.Vector3(nx, ny, nz), kind, id } : null;
  }
  top(x: number, z: number, maxY: number, h: number) {
    if (Math.abs(x) < HALF && Math.abs(z) < HALF) for (const s of this.cells[cell(z) * GN + cell(x)]) if (s.y1 > h && s.y1 <= maxY && x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.on()) h = s.y1;
    for (const c of this.colliders) if (c.enabled && c.max.y > h && c.max.y <= maxY && x >= c.min.x && x <= c.max.x && z >= c.min.z && z <= c.max.z) h = c.max.y;
    return h;
  }
  private push(p: THREE.Vector3, r: number, x0: number, z0: number, x1: number, z1: number) {
    const cx = Math.max(x0, Math.min(x1, p.x)), cz = Math.max(z0, Math.min(z1, p.z)), dx = p.x - cx, dz = p.z - cz, q = dx * dx + dz * dz; if (q >= r * r) return false;
    if (q > 1e-9) { const l = Math.sqrt(q); p.x = cx + dx / l * r; p.z = cz + dz / l * r; return true; }
    const a = p.x - x0, b = x1 - p.x, e = p.z - z0, f = z1 - p.z, m = Math.min(a, b, e, f);
    if (m === a) p.x = x0 - r; else if (m === b) p.x = x1 + r; else if (m === e) p.z = z0 - r; else p.z = z1 + r; return true;
  }
  resolve(p: THREE.Vector3, r: number, h: number, step = .4) {
    let any = false; const lo = p.y + step, hi = p.y + h;
    for (let pass = 0; pass < 2; pass++) {
      let hit = false; const st = ++this.stamp;
      if (Math.abs(p.x) < HALF + r && Math.abs(p.z) < HALF + r) { const i1 = cell(p.x + r), j1 = cell(p.z + r); for (let j = cell(p.z - r); j <= j1; j++) for (let i = cell(p.x - r); i <= i1; i++) for (const s of this.cells[j * GN + i]) { if (s.stamp === st) continue; s.stamp = st; if (s.y1 < lo || s.y0 > hi || !s.on()) continue; if (this.push(p, r, s.x0, s.z0, s.x1, s.z1)) hit = true; } }
      for (const c of this.colliders) if (c.enabled && c.max.y >= lo && c.min.y <= hi && this.push(p, r, c.min.x, c.min.z, c.max.x, c.max.z)) hit = true;
      if (!hit) break; any = true;
    }
    const q = Math.hypot(p.x, p.z); if (q > WORLD_R) { p.x *= WORLD_R / q; p.z *= WORLD_R / q; any = true; }
    return any;
  }
}

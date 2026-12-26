import * as THREE from 'three';
import type { Collider, RayHit } from '../core/types';
export interface Ball { x: number; y: number; z: number; r: number }
/** group of boxes behind one bounding sphere */
export interface Zone { x: number; y: number; z: number; r: number; on: boolean; boxes: Collider[] }
export const VOID = -1e5;
/** Collision for space: AABB zones (ships) + free balls (asteroids, wrecks). Boxes tagged 'foot' only stop humans. */
export class Solids {
  colliders: Collider[] = []; zones: Zone[] = []; balls: Ball[] = [];
  private n0 = 0; private nx = 0; private ny = 0; private nz = 0;
  private extra: Zone = { x: 0, y: 0, z: 0, r: 1e9, on: true, boxes: [] };
  zone(x: number, y: number, z: number, r: number): Zone { const o = { x, y, z, r, on: true, boxes: [] }; this.zones.push(o); return o; }
  box(z: Zone, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tag?: string) {
    const c: Collider = { min: new THREE.Vector3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), max: new THREE.Vector3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), enabled: true, tag };
    z.boxes.push(c); this.colliders.push(c); return c;
  }
  /** everything in `colliders` after this point was added from outside */
  seal() { this.n0 = this.colliders.length; this.zones.push(this.extra); }
  private sync() { const e = this.extra.boxes, n = this.colliders.length - this.n0; if (e.length !== n || (n && e[n - 1] !== this.colliders[this.n0 + n - 1])) { e.length = 0; for (let i = this.n0; i < this.colliders.length; i++) e.push(this.colliders[i]); } }
  raycast(o: THREE.Vector3, d: THREE.Vector3, max: number): RayHit | null {
    this.sync(); let t = max, hit = false; const dx = d.x || 1e-9, dy = d.y || 1e-9, dz = d.z || 1e-9;
    for (const b of this.balls) {
      const x = b.x - o.x, y = b.y - o.y, z = b.z - o.z, a = x * dx + y * dy + z * dz; if (a < 0 || a - b.r > t) continue;
      const m = b.r * b.r - (x * x + y * y + z * z - a * a); if (m < 0) continue; const q = a - Math.sqrt(m); if (q < 0 || q >= t) continue;
      t = q; hit = true; this.nx = (dx * q - x) / b.r; this.ny = (dy * q - y) / b.r; this.nz = (dz * q - z) / b.r;
    }
    for (const g of this.zones) {
      if (!g.on || !g.boxes.length) continue; const x = g.x - o.x, y = g.y - o.y, z = g.z - o.z, a = Math.max(0, Math.min(t, x * dx + y * dy + z * dz)), ex = x - dx * a, ey = y - dy * a, ez = z - dz * a; if (ex * ex + ey * ey + ez * ez > g.r * g.r) continue;
      for (const c of g.boxes) {
        if (!c.enabled || c.tag === 'foot') continue; let lo = -1e9, hi = t, ax = 0;
        let p = (c.min.x - o.x) / dx, q = (c.max.x - o.x) / dx; if (p > q) { const s = p; p = q; q = s; } if (p > lo) { lo = p; ax = 0; } if (q < hi) hi = q; if (lo > hi) continue;
        p = (c.min.y - o.y) / dy; q = (c.max.y - o.y) / dy; if (p > q) { const s = p; p = q; q = s; } if (p > lo) { lo = p; ax = 1; } if (q < hi) hi = q; if (lo > hi) continue;
        p = (c.min.z - o.z) / dz; q = (c.max.z - o.z) / dz; if (p > q) { const s = p; p = q; q = s; } if (p > lo) { lo = p; ax = 2; } if (q < hi) hi = q; if (lo > hi || lo < 0 || lo >= t) continue;
        t = lo; hit = true; this.nx = ax === 0 ? -Math.sign(dx) : 0; this.ny = ax === 1 ? -Math.sign(dy) : 0; this.nz = ax === 2 ? -Math.sign(dz) : 0;
      }
    }
    return hit ? { t, point: new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t), normal: new THREE.Vector3(this.nx, this.ny, this.nz), kind: 'static' } : null;
  }
  resolve(pos: THREE.Vector3, r: number, h: number, step = 0.4) {
    this.sync(); if (r < 1) return this.walk(pos, r, h, step);
    let hit = false; const k = h / 2;
    for (const b of this.balls) { const x = pos.x - b.x, y = pos.y + k - b.y, z = pos.z - b.z, R = r + b.r, q = x * x + y * y + z * z; if (q < R * R) { const l = Math.sqrt(q) || 1, s = R / l; pos.x = b.x + x * s; pos.y = b.y + y * s - k; pos.z = b.z + z * s; hit = true; } }
    for (const g of this.zones) {
      if (!g.on) continue; const X = pos.x - g.x, Y = pos.y + k - g.y, Z = pos.z - g.z, R = g.r + r; if (X * X + Y * Y + Z * Z > R * R) continue;
      for (const c of g.boxes) {
        if (!c.enabled || c.tag === 'foot') continue; const py = pos.y + k, a = c.min, b = c.max;
        const cx = pos.x < a.x ? a.x : pos.x > b.x ? b.x : pos.x, cy = py < a.y ? a.y : py > b.y ? b.y : py, cz = pos.z < a.z ? a.z : pos.z > b.z ? b.z : pos.z, x = pos.x - cx, y = py - cy, z = pos.z - cz, q = x * x + y * y + z * z;
        if (q >= r * r) continue; hit = true;
        if (q > 1e-8) { const s = r / Math.sqrt(q); pos.x = cx + x * s; pos.y = cy + y * s - k; pos.z = cz + z * s; continue; }
        const l0 = pos.x - a.x, l1 = b.x - pos.x, l2 = py - a.y, l3 = b.y - py, l4 = pos.z - a.z, l5 = b.z - pos.z, m = Math.min(l0, l1, l2, l3, l4, l5);
        if (m === l0) pos.x = a.x - r; else if (m === l1) pos.x = b.x + r; else if (m === l2) pos.y = a.y - r - k; else if (m === l3) pos.y = b.y + r - k; else if (m === l4) pos.z = a.z - r; else pos.z = b.z + r;
      }
    }
    return hit;
  }
  private walk(pos: THREE.Vector3, r: number, h: number, step: number) {
    let hit = false;
    for (const g of this.zones) {
      if (!g.on) continue; const X = pos.x - g.x, Y = pos.y - g.y, Z = pos.z - g.z, R = g.r + 3; if (X * X + Y * Y + Z * Z > R * R) continue;
      for (const c of g.boxes) {
        if (!c.enabled || c.max.y < pos.y + step || c.min.y > pos.y + h) continue; const a = c.min, b = c.max;
        const cx = pos.x < a.x ? a.x : pos.x > b.x ? b.x : pos.x, cz = pos.z < a.z ? a.z : pos.z > b.z ? b.z : pos.z, x = pos.x - cx, z = pos.z - cz, q = Math.hypot(x, z); if (q >= r) continue; hit = true;
        if (q > 1e-5) { pos.x = cx + x / q * r; pos.z = cz + z / q * r; continue; }
        const l0 = pos.x - a.x, l1 = b.x - pos.x, l4 = pos.z - a.z, l5 = b.z - pos.z, m = Math.min(l0, l1, l4, l5); if (m === l0) pos.x = a.x - r; else if (m === l1) pos.x = b.x + r; else if (m === l4) pos.z = a.z - r; else pos.z = b.z + r;
      }
    }
    return hit;
  }
  floor(x: number, z: number, maxY: number) {
    this.sync(); let h = VOID;
    for (const g of this.zones) { if (!g.on || (x - g.x) ** 2 + (z - g.z) ** 2 > g.r * g.r) continue; for (const c of g.boxes) if (c.enabled && c.tag !== 'foot' && c.max.y <= maxY && c.max.y > h && x >= c.min.x && x <= c.max.x && z >= c.min.z && z <= c.max.z) h = c.max.y; }
    return h;
  }
}

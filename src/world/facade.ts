import * as THREE from 'three';
export type RGB = [number, number, number];
const _c = new THREE.Color();
export const rgb = (hex: number, k = 1): RGB => { _c.setHex(hex); return [_c.r * k, _c.g * k, _c.b * k]; };
export const TILE = 12.8;
/** Quad soup builder: position, normal, colour, fac(u, v, layer) */
export class FB {
  pos: number[] = []; nor: number[] = []; col: number[] = []; fac: number[] = []; idx: number[] = []; /** far-LOD-culled details */ idx2: number[] = []; detail = false;
  get v() { return this.pos.length / 3; }
  quad(a: RGB, b: RGB, c: RGB, d: RGB, n: RGB, col: RGB, layer = 0, u0 = 0, v0 = 0, u1 = .1, v1 = .1) {
    const o = this.v; this.pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) { this.nor.push(...n); this.col.push(...col); }
    this.fac.push(u0, v0, layer, u1, v0, layer, u1, v1, layer, u0, v1, layer); (this.detail ? this.idx2 : this.idx).push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  /** vertical wall from (ax,az) to (bx,bz); outward normal is (-dz, dx) */
  wall(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, col: RGB, layer = 0, u0?: number, v0?: number, u1?: number, v1?: number) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [-dz / l, 0, dx / l], col, layer, u0 ?? 0, v0 ?? y0 / TILE, u1 ?? l / TILE, v1 ?? y1 / TILE);
  }
  top(x0: number, z0: number, x1: number, z1: number, y: number, col: RGB, layer = 0, down = false) {
    const s = 1 / TILE; if (!down) this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], col, layer, x0 * s, -z1 * s, x1 * s, -z0 * s);
    else this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], col, layer, x0 * s, z0 * s, x1 * s, z1 * s);
  }
  /** sides: bitmask 1 +Z, 2 +X, 4 -Z, 8 -X, 16 top, 32 bottom */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: RGB, sides = 31, layer = 0) {
    if (sides & 1) this.wall(x0, z1, x1, z1, y0, y1, col, layer); if (sides & 2) this.wall(x1, z1, x1, z0, y0, y1, col, layer);
    if (sides & 4) this.wall(x1, z0, x0, z0, y0, y1, col, layer); if (sides & 8) this.wall(x0, z0, x0, z1, y0, y1, col, layer);
    if (sides & 16) this.top(x0, z0, x1, z1, y1, col, layer); if (sides & 32) this.top(x0, z0, x1, z1, y0, col, layer, true);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.v, all = this.idx.concat(this.idx2);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint16Array(this.col.map(c => Math.min(65535, c * 65535))), 3, true));
    g.setAttribute('fac', new THREE.BufferAttribute(new Float32Array(this.fac), 3));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(all) : new Uint16Array(all), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

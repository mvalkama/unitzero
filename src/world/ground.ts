import * as THREE from 'three';
import { AVENUE_X, BRIDGE_X, CITY_HALF, HANGAR, HANGAR_SIZE, HELIPAD, N_BLOCKS, PITCH, RIVER, blockCenter, roadLine } from '../core/layout';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { makeGrain, makeGrass, makeRoadTile } from './tex';
import { U, worldMat } from './mats';

export const KERB = 0.12, EDGE = CITY_HALF + 7;            // 241: outer edge of the ring road
export const APRON = { x0: AVENUE_X - 62, x1: AVENUE_X + 52, z0: -411, z1: -281 };
const DOOR_Z = HANGAR.z + HANGAR_SIZE.z / 2;               // -331
export const PAD_R = 9;

// ---- terrain: tensor grid, groundHeight interpolates the very same triangles ----
function lines(req: number[], lo: number, hi: number) {
  req = [lo, ...req, hi].sort((a, b) => a - b); const out: number[] = [];
  for (let i = 0; i < req.length - 1; i++) { const a = req[i], b = req[i + 1], m = Math.abs((a + b) / 2), n = Math.max(1, Math.round((b - a) / (m > 750 ? 70 : 38))); for (let k = 0; k < n; k++) out.push(a + (b - a) * k / n); }
  out.push(req[req.length - 1]); return new Float32Array(out);
}
const XL = lines([-EDGE, APRON.x0, BRIDGE_X - 7, BRIDGE_X + 7, 19, 33, APRON.x1, EDGE], -1150, 1150), ZL = lines([APRON.z0, APRON.z1, RIVER.z0, RIVER.b0, RIVER.b1, RIVER.z1, -EDGE, EDGE], -1150, 1150);
const rectD = (x: number, z: number, x0: number, x1: number, z0: number, z1: number) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
const ss = (a: number, b: number, v: number) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
/** the river has cut itself a valley through the hills */
const hill = (x: number, z: number) => hill0(x, z) * ss(18, 130, Math.abs(z - (RIVER.z0 + RIVER.z1) / 2));
function hill0(x: number, z: number) {
  const d = Math.min(rectD(x, z, -EDGE, EDGE, -EDGE, EDGE), rectD(x, z, APRON.x0 - 20, APRON.x1 + 20, APRON.z0 - 20, 0)), k = ss(12, 330, d); if (k <= 0) return 0;
  const n = Math.sin(x * .0091 + 1.3) * Math.cos(z * .0083 - .6) + .55 * Math.sin(x * .021 + z * .013) + .3 * Math.sin(z * .031 - x * .017 + 2);
  return k * (9 + n * 9) + ss(700, 1150, Math.hypot(x, z)) * 45;
}
const NX = XL.length, NZ = ZL.length, HH = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) HH[j * NX + i] = ZL[j] >= RIVER.b0 && ZL[j] <= RIVER.b1 ? RIVER.bed : Math.max(0, hill(XL[i], ZL[j]));
const lut = (A: Float32Array) => { const t = new Uint8Array(1152); let k = 0; for (let i = 0; i < 1152; i++) { const v = -1150 + i * 2; while (k < A.length - 2 && A[k + 1] <= v) k++; t[i] = k; } return t; };
const XT = lut(XL), ZT = lut(ZL);
const find = (A: Float32Array, T: Uint8Array, v: number) => { let k = T[Math.max(0, Math.min(1151, (v + 1150) >> 1))]; while (k < A.length - 2 && A[k + 1] <= v) k++; return k; };
export const inFlat = (x: number, z: number) => (x > -EDGE && x < EDGE && z > -EDGE && z < EDGE);
export function groundHeight(x: number, z: number) {
  if (inFlat(x, z)) return 0;
  x = Math.max(-1149, Math.min(1149, x)); z = Math.max(-1149, Math.min(1149, z));
  const i = find(XL, XT, x), j = find(ZL, ZT, z), o = j * NX + i, a = HH[o], b = HH[o + 1], c = HH[o + NX], d = HH[o + NX + 1];
  if (a + b + c + d === 0) return 0;
  const u = (x - XL[i]) / (XL[i + 1] - XL[i]), v = (z - ZL[j]) / (ZL[j + 1] - ZL[j]);
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
/** paved block surface height above y=0 inside the city (kerbs) */
export function slabHeight(x: number, z: number) {
  if (!(x > -EDGE && x < EDGE && z > -EDGE && z < EDGE)) return 0;
  if (Math.abs(x) > CITY_HALF + 5 || Math.abs(z) > CITY_HALF + 5) return (Math.abs(x - AVENUE_X) < 5 || Math.abs(x - BRIDGE_X) < 5) && z < 0 ? 0 : KERB;
  const lx = x - Math.round(x / PITCH) * PITCH, lz = z - Math.round(z / PITCH) * PITCH;
  return Math.abs(lx) < 21 && Math.abs(lz) < 21 ? KERB : 0;
}

class QB { p: number[] = []; n: number[] = []; c: number[] = []; uv: number[] = []; ix: number[] = [];
  q(x0: number, z0: number, x1: number, z1: number, y: number, col: number[], u0: number, w0: number, u1: number, w1: number) {
    const o = this.p.length / 3; this.p.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0); for (let i = 0; i < 4; i++) { this.n.push(0, 1, 0); this.c.push(...col); }
    this.uv.push(u0, -w1, u1, -w1, u1, -w0, u0, -w0); this.ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  /** periodic city tile mapping */
  tile(x0: number, z0: number, x1: number, z1: number, y: number, col: number[]) { const f = (v: number) => (v + 26) / 52; this.q(x0, z0, x1, z1, y, col, f(x0), f(z0), f(x1), f(z1)); }
  side(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, col: number[]) { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), o = this.p.length / 3; this.p.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az); for (let i = 0; i < 4; i++) { this.n.push(-dz / l, 0, dx / l); this.c.push(...col); this.uv.push(.0985, .5); } this.ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  geo() { const g = new THREE.BufferGeometry(); const F = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n); g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('color', F(this.c, 3)); g.setAttribute('uv', F(this.uv, 2)); g.setIndex(this.ix); g.computeBoundingSphere(); return g; }
}
export function createGround(group: THREE.Group, isPark: (i: number, j: number) => boolean) {
  U.uGrain.value = makeGrain();
  const b = new QB(), W = [1, 1, 1], C5 = CITY_HALF + 5, lawn: [number, number, number, number][] = [];
  // road strips: N-S full length, E-W pieces between them (no overlaps => no z-fighting)
  for (let i = 0; i <= N_BLOCKS; i++) { const r = roadLine(i); for (let j = -1; j < N_BLOCKS; j++) { const z0 = j < 0 ? -C5 : roadLine(j) + 5, z1 = roadLine(j + 1) + 5; b.tile(r - 5, z0, r + 5, z1, 0, W); if (i < N_BLOCKS && j >= 0) b.tile(r + 5, roadLine(j) + 5 - 10, roadLine(i + 1) - 5, roadLine(j) + 5, 0, W); } if (i < N_BLOCKS) b.tile(r + 5, C5 - 10, roadLine(i + 1) - 5, C5, 0, W); }
  for (let i = 0; i < N_BLOCKS; i++) for (let j = 0; j < N_BLOCKS; j++) {
    const x = blockCenter(i), z = blockCenter(j), k = .93 + ((i * 7 + j * 13) % 5) * .035, c = [k, k, k];
    if (isPark(i, j)) { b.tile(x - 21, z - 21, x + 21, z - 17, KERB, c); b.tile(x - 21, z + 17, x + 21, z + 21, KERB, c); b.tile(x - 21, z - 17, x - 17, z + 17, KERB, c); b.tile(x + 17, z - 17, x + 21, z + 17, KERB, c); lawn.push([x - 17, z - 17, x + 17, z + 17]); }
    else b.tile(x - 21, z - 21, x + 21, z + 21, KERB, c);
    b.side(x - 21, z + 21, x + 21, z + 21, 0, KERB, W); b.side(x + 21, z + 21, x + 21, z - 21, 0, KERB, W); b.side(x + 21, z - 21, x - 21, z - 21, 0, KERB, W); b.side(x - 21, z - 21, x - 21, z + 21, 0, KERB, W);
  }
  // outer pavement rim, open where the avenue leaves
  const A = AVENUE_X; b.tile(-EDGE, C5, EDGE, EDGE, KERB, W); b.tile(-EDGE, -C5, -C5, C5, KERB, W); b.tile(C5, -C5, EDGE, C5, KERB, W); b.tile(-EDGE, -EDGE, BRIDGE_X - 5, -C5, KERB, W); b.tile(BRIDGE_X + 5, -EDGE, A - 5, -C5, KERB, W); b.tile(A + 5, -EDGE, EDGE, -C5, KERB, W);
  b.side(C5, -C5, -C5 + (A - 5 + C5) + 10, -C5, 0, KERB, W);
  // avenue: 24 m pieces of junction-free road, to the hangar door
  const F = (v: number) => (v + 26) / 52, av = (A: number, z0: number, z1: number) => { const n = Math.ceil((z1 - z0) / 24), l = (z1 - z0) / n; for (let i = 0; i < n; i++) { const a = z0 + i * l; b.q(A - 5, a, A + 5, a + l, 0, W, F(21), F(-12), F(31), F(12)); b.q(A - 7, a, A - 5, a + l, 0, W, F(19), F(-12), F(21), F(12)); b.q(A + 5, a, A + 7, a + l, 0, W, F(-21), F(-12), F(-19), F(12)); } };
  for (const x of [A, BRIDGE_X]) b.q(x - 5, -EDGE, x + 5, -C5, 0, W, F(21), F(-1), F(31), F(1)); av(BRIDGE_X, APRON.z1, -EDGE); av(A, RIVER.z1 - 8, -EDGE); av(A, APRON.z1, RIVER.z0 + 8); av(A, DOOR_Z, APRON.z1);
  const conc = (x0: number, z0: number, x1: number, z1: number) => { const nx = Math.ceil((x1 - x0) / 34), nz = Math.ceil((z1 - z0) / 34); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz; b.q(x, z, x + (x1 - x0) / nx, z + (z1 - z0) / nz, 0, [1.06, 1.04, 1], F(-17), F(-17), F(17), F(17)); } };
  conc(APRON.x0, DOOR_Z, A - 7, APRON.z1); conc(A + 7, DOOR_Z, APRON.x1, APRON.z1); conc(APRON.x0, APRON.z0, APRON.x1, DOOR_Z);
  const road = new THREE.Mesh(b.geo(), worldMat('ground', { map: makeRoadTile() })); road.receiveShadow = true; road.name = 'roads'; group.add(road);
  // terrain
  const t = new QB(), col = new THREE.Color(), id = new Int32Array(NX * NZ).fill(-1);
  const vert = (i: number, j: number) => {
    const o = j * NX + i; if (id[o] >= 0) return id[o]; const x = XL[i], z = ZL[j], e = 12, n = new THREE.Vector3(hill(x - e, z) - hill(x + e, z), 2 * e, hill(x, z - e) - hill(x, z + e)).normalize();
    const f = Math.sin(x * .013 + z * .007) * Math.cos(z * .017 - x * .004); col.setHex(f > .25 ? 0xb9b26a : f < -.35 ? 0x5f8a4c : 0x8ba556).lerp(new THREE.Color(0x93905e), ss(10, 26, HH[o]) * .6);
    id[o] = t.p.length / 3; t.p.push(x, HH[o], z); t.n.push(n.x, n.y, n.z); t.c.push(col.r, col.g, col.b); t.uv.push(x / 9, z / 9); return id[o];
  };
  // river bed and concrete revetment: plain vertex colour (uv -500), own flat normals
  const bank = (i: number, j: number) => { const bed = ZL[j] >= RIVER.b0 && ZL[j + 1] <= RIVER.b1, k = .94 + ((i * 7 + j * 3) % 4) * .04, o = t.p.length / 3; col.setHex(bed ? 0x5d5a48 : 0xa39d90).multiplyScalar(k); const s = HH[(j + 1) * NX + i] - HH[j * NX + i], d = ZL[j + 1] - ZL[j], l = Math.hypot(s, d);
    for (const [a, c] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) { t.p.push(XL[a], HH[c * NX + a], ZL[c]); t.n.push(0, d / l, -s / l); t.c.push(col.r, col.g, col.b); t.uv.push(-500, -500); } t.ix.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); };
  for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const x = (XL[i] + XL[i + 1]) / 2, z = (ZL[j] + ZL[j + 1]) / 2; if (inFlat(x, z) || (x > APRON.x0 && x < APRON.x1 && z > APRON.z0 && z < APRON.z1) || ((Math.abs(x - A) < 7 || Math.abs(x - BRIDGE_X) < 7) && z > APRON.z1 && z < 0 && (z < RIVER.z0 || z > RIVER.z1))) continue;
    if (z > RIVER.z0 && z < RIVER.z1) { bank(i, j); continue; }
    const a = vert(i, j), b2 = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1); t.ix.push(a, c, b2, b2, c, d);
  }
  const g1 = new THREE.Color(0x7fa552); for (const [x0, z0, x1, z1] of lawn) t.q(x0, z0, x1, z1, KERB, [g1.r, g1.g, g1.b], x0 / 9, z0 / 9, x1 / 9, z1 / 9);
  // static landmarks: helipad and a line of power pylons marching over the plain
  const k = new GB(), P = HELIPAD, w = 0xf4f1e6;
  k.cyl(PAD_R, PAD_R + .15, P.y, 0x6c6f7a, [P.x, P.y / 2, P.z], [0, 0, 0], 32); const yy = P.y + .02;
  k.add(new THREE.RingGeometry(7.4, 7.9, 40).rotateX(-Math.PI / 2), 0xf0c040, [P.x, yy, P.z]).box(.9, .02, 6, w, [P.x - 2, yy, P.z]).box(.9, .02, 6, w, [P.x + 2, yy, P.z]).box(3.2, .02, .9, w, [P.x, yy, P.z]);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; k.box(.18, .12, .18, i % 2 ? 0x59ffb0 : 0xffe08a, [P.x + Math.cos(a) * 8.6, P.y + .05, P.z + Math.sin(a) * 8.6]); }
  const py = (x: number, z: number) => { const y = groundHeight(x, z) - .5, s = 0x9fa6b4; for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.add(new THREE.CylinderGeometry(.16, .22, 40.4, 4), s, [x + a * 2.1, y + 20, z + c * 2.1], [-c * .085, 0, a * .085]);
    for (let l = 0; l < 6; l++) { const h = 3 + l * 6.4, r = 3.7 - h * .083; for (const q of [-1, 1]) { k.box(r * 2, .16, .16, s, [x, y + h, z + q * r]).box(.16, .16, r * 2, s, [x + q * r, y + h, z]); k.box(Math.hypot(r * 2, 6.2), .1, .1, s, [x, y + h + 3.1, z + q * (r - .25)], [0, 0, q * Math.atan2(6.2, r * 2)]); } }
    for (const h of [27, 33, 39]) k.box(h === 33 ? 16 : 12, .35, .5, s, [x, y + h, z]).box(.2, 1.6, .2, 0x4b6a66, [x - (h === 33 ? 7.6 : 5.6), y + h - .9, z]).box(.2, 1.6, .2, 0x4b6a66, [x + (h === 33 ? 7.6 : 5.6), y + h - .9, z]);
    k.box(.5, .5, .5, 0xff4a30, [x, y + 41, z]); };
  const wire: number[] = []; let prev: number[] | null = null;
  for (let i = 0; i < 8; i++) { const X = i < 5 ? 160 + i * 20 : 260 + (i - 5) * 60, Z = -290 - i * 85; py(X, Z); const y = groundHeight(X, Z) - .5; if (prev) for (const [h, r] of [[25.3, 5.6], [31.3, 7.6], [37.3, 5.6]]) for (const q of [-1, 1]) for (let s = 0; s < 10; s++) { const f = (u: number) => [prev![0] + (X - prev![0]) * u + q * r, prev![1] + (y - prev![1]) * u + h - 7 * 4 * u * (1 - u) * .8, prev![2] + (Z - prev![2]) * u]; wire.push(...f(s / 10), ...f((s + 1) / 10)); } prev = [X, y, Z]; }
  // landmarks share the terrain draw; uv -500 flags them as plain vertex colour
  const lg = k.build(), a = lg.attributes, o0 = t.p.length / 3; for (let i = 0; i < a.position.count; i++) { t.p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); t.n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); t.c.push(a.color.getX(i), a.color.getY(i), a.color.getZ(i)); t.uv.push(-500, -500); t.ix.push(o0 + i); } lg.dispose();
  const ter = new THREE.Mesh(t.geo(), worldMat('terrain', { map: makeGrass() })); ter.receiveShadow = true; ter.name = 'terrain'; group.add(ter);
  return { road, ter, pylonWires: wire };
}

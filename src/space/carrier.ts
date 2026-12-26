import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { toonVC, glowVC } from '../core/materials';
import { rng } from '../core/rng';
import type { Ladder } from '../core/types';
import { Crew, repairJob, type CrewMember } from '../foot/Crew';
import { MechModel } from '../mech/MechModel';
import type { Solids, Zone } from './solids';
import { greeble, loft, quad, Signs, windows, type V3 } from './parts';
const V = THREE.Vector3, PI = Math.PI;
/** ship origin in the world, bow = -Z. Bay deck at local y = DY, mouth at local z = MZ */
export const SHIP = new V(-560, 20, 420); const DY = -14, MZ = -150, BW = 22, BH = 36, BL = 96, CZ = 48;
const WH = 0xeceae2, W2 = 0xd5d6d6, NV = 0x27375f, NV2 = 0x1b2543, RD = 0xc8322c, GR = 0x8a92a3, DK = 0x3a4055, YE = 0xf2b632;
/** KAGUYA. */
export class Carrier {
  group = new THREE.Group(); corridor: THREE.Vector3[] = []; mouth = new V(SHIP.x, SHIP.y + DY + 17, SHIP.z + MZ); approachDir = new V(0, 0, 1);
  cradle = { pos: new V(SHIP.x, SHIP.y + DY, SHIP.z + MZ + CZ), yaw: 0 }; officerHead = new V(SHIP.x + 1.3, SHIP.y + DY + 1.6, SHIP.z + MZ + 39.8); footSpawn = new V(SHIP.x + 5.5, SHIP.y + DY, SHIP.z + MZ + CZ + 9); ladders: Ladder[] = [];
  private door: THREE.InstancedMesh; private doorK = 0; private doorT = 0; private doorCol; private guides: THREE.Mesh; private field: THREE.Mesh; private inner = new THREE.Group(); crew: Crew; /** crew live in world space */ people = new THREE.Group(); private parked: MechModel | null = null; private parkedOn = 0; private uT = { value: 0 }; private uG = { value: 0 }; private gT = 0;
  private tur: THREE.InstancedMesh; private tp: { p: THREE.Vector3; up: number; q: THREE.Quaternion; cd: number; n: number }[] = [];
  constructor(sol: Solids) {
    const R = rng(12), g = new GB(), gl = new GB(), sg = new Signs(); this.group.position.copy(SHIP); this.group.name = 'KAGUYA';
    // ------------------------------------------------ outer hull
    const col: [number, number, number, number, number, number] = [WH, W2, WH, NV, NV2, GR];
    loft(g, [{ z: MZ + 6, w: 35, t: 31, b: -27, c: 8 }, { z: -51, w: 37, t: 33, b: -30, c: 9 }], col, 2);
    loft(g, [{ z: -51.5, w: 34, t: 30, b: -28, c: 9 }, { z: -20, w: 40, t: 34, b: -34, c: 12 }, { z: 60, w: 40, t: 34, b: -36, c: 12 }, { z: 120, w: 32, t: 28, b: -28, c: 10 }], col, 3);
    loft(g, [{ z: 116, w: 38, t: 32, b: -32, c: 12 }, { z: 160, w: 42, t: 36, b: -34, c: 14 }, { z: 186, w: 37, t: 31, b: -30, c: 12 }], [WH, NV, W2, NV, NV2, DK], 3);
    // mouth frame (thick collar around the opening)
    const mz = MZ + 3; /* opening a hand wider than the bay lining: the two must not share a plane */ g.box(72, 9.5, 9, WH, [0, DY + BH + 5.05, mz]).box(72, 13, 9, NV, [0, DY - 6.8, mz]); for (const s of [-1, 1]) { g.box(14, BH + 1, 9, WH, [s * (BW + 7.3), DY + BH / 2, mz]).box(3, BH + 14, 11, RD, [s * 37, DY + BH / 2 - 1, mz]); g.taper(14, 8, 9.6, .5, 1, NV, [s * 29, DY + BH + 13, mz], [0, 0, 0], s * -3); }
    g.taper(46, 6, 9.6, .8, .7, NV, [0, DY + BH + 12.4, mz]).box(30, 1.8, 10.4, RD, [0, DY + BH + 9.8, mz]);
    for (let i = -5; i <= 5; i++) g.box(2.2, 1.2, .5, i % 2 ? 0x20222c : YE, [i * 4, DY - .95, MZ - 1.7], [0, 0, 0]); // lip chevrons
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) gl.box(.7, 2.4, .5, 0xffc46a, [s * (BW + 1.3), DY + 2.5 + i * 4, MZ - 1.8]); for (let i = 0; i < 11; i++) gl.box(2.4, .7, .5, 0xffc46a, [-20 + i * 4, DY + BH + 1.2, MZ - 1.8]);
    // catapult prongs
    for (const s of [-1, 1]) {
      const pc: typeof col = [NV, WH, WH, W2, NV2, NV]; loft(g, [{ z: -212, w: 5, t: 2, b: -5, c: 1.5, x: s * 54 }, { z: -196, w: 11, t: 6, b: -11, c: 4, x: s * 54 }, { z: -90, w: 13, t: 8, b: -15, c: 5, x: s * 53 }, { z: 40, w: 14, t: 9, b: -17, c: 6, x: s * 52 }, { z: 84, w: 7, t: 4, b: -9, c: 3, x: s * 48 }], pc);
      g.box(3, 1.6, 150, GR, [s * 53, 8.3, -110]).box(1, 2.4, 150.6, 0x20222c, [s * 53, 8.3, -110]); for (let i = 0; i < 9; i++) g.box(12, 1.2, 1.6, YE, [s * 53, 8.2, -180 + i * 18]); g.box(3.2, 5, 60, RD, [s * 66, -2, -40]); // red flank stripe
      for (const z of [-110, -20]) g.box(22, 10, 22, GR, [s * 38, -5, z]); greeble(g, R, 22, 0, s, s * 66.5 - s * 1.5, [-9, 2], [-85, 30], [2, 6], [1.4, 3], [W2, GR, WH], undefined, [[-5, 1, -71, -9]]); for (let i = 0; i < 14; i++) gl.box(.8, .5, 2, 0x8fe6ff, [s * (53 - 6.5), 8.6, -195 + i * 12]);
      windows(gl, R, s * 40, s, 6, -10, 56, 3, 0xffe2a8); windows(gl, R, s * 40, s, 1, -10, 56, 3, 0xffe2a8, .6); windows(gl, R, s * 40, s, 17, -14, 54, 4, 0xffe2a8, .5);
      g.box(1.6, 7, 76, RD, [s * 40.4, 11.5, 22]).box(1.6, 5, 76, NV, [s * 40.4, -13, 22]); greeble(g, R, 40, 0, s, s * 39.6, [-20, 20], [-14, 56], [2, 8], [.9, 2.6], [W2, GR, WH, WH, DK], [[-20, s * 40], [60, s * 40], [120, s * 32]], [[7.6, 15.4, -17, 61], [-16, -10, -17, 61], [18, 28, -6, 46]]); greeble(g, R, 26, 0, s, s * 40, [-20, 20], [124, 176], [2, 9], [1, 3.4], [W2, GR, NV], [[116, s * 38], [160, s * 42], [186, s * 37]], [[4.5, 27.5, 134.5, 157.5]]); greeble(g, R, 18, 0, s, s * 36, [-16, 20], [MZ + 14, -66], [3, 9], [.9, 1.8], [W2, GR, WH], [[MZ + 6, s * 35], [-51, s * 37]]);
      // stern fins / radiators
      g.taper(3.4, 52, 40, .6, .45, WH, [s * 50, 40, 158], [0, 0, -s * .55], 0, 12);
      { // red cap: the same fin profile a size larger, so it wraps the white instead of cutting through it
        const w = (t: number) => 3.4 * (1 - .4 * t) + .9, d = (t: number) => 40 * (1 - .55 * t) + 1.6, t0 = .74, t1 = 1.05, y = ((t0 + t1) / 2 - .5) * 52; g.taper(w(t0), (t1 - t0) * 52, d(t0), w(t1) / w(t0), d(t1) / d(t0), RD, [s * (50 + Math.sin(.55) * y), 40 + Math.cos(.55) * y, 158 + 12 * t0], [0, 0, -s * .55], 0, 12 * (t1 - t0)); }
      g.taper(3.4, 40, 34, .6, .5, NV, [s * 48, -38, 158], [0, 0, PI + s * .6], 0, 10); for (let i = 0; i < 5; i++) g.box(26, 1, 9, i % 2 ? 0x5a2a30 : 0x7a3438, [s * 52, 4 - i * 4, 142 + i * 2], [0, 0, s * .12]);
      sg.add('name', 50, [s * 41.7, 25 - 2, 20], [0, s * PI / 2, 0]).add('moon', 22, [s * 43.2, 16, 146], [0, s * PI / 2, 0]).add('name', 34, [s * 66.6 + s * .8, -2, -120], [0, s * PI / 2, 0]);
    }
    // top: runway spine, bridge tower
    greeble(g, R, 60, 1, 1, 33, [-26, 26], [-54, 64], [3, 11], [1, 4], [W2, GR, WH, WH, NV, DK], [[-51.5, 30], [-20, 34], [60, 34], [120, 28]]); greeble(g, R, 30, 1, 1, 34, [-26, 26], [122, 180], [3, 10], [1.4, 5], [W2, GR, NV], [[116, 32], [160, 36], [186, 31]]); greeble(g, R, 40, 1, -1, -33, [-28, 28], [-50, 100], [4, 14], [1.4, 6], [NV, NV2, GR], [[-51.5, -28], [-20, -34], [60, -36], [120, -28]]);
    g.box(14, 5, 86, NV, [0, 35, -96]).box(5, 6, 84, RD, [0, 36, -96]); greeble(g, R, 24, 1, 1, 32, [-30, 30], [-140, -64], [3, 8], [1, 2.4], [W2, GR, WH], [[MZ + 6, 31], [-51, 33]]);
    loft(g, [{ z: -6, w: 13, t: 50, b: 30, c: 5 }, { z: 6, w: 17, t: 54, b: 30, c: 5 }, { z: 58, w: 17, t: 54, b: 30, c: 6 }, { z: 78, w: 11, t: 44, b: 30, c: 4 }], col);
    loft(g, [{ z: 8, w: 9, t: 74, b: 52, c: 4 }, { z: 14, w: 11, t: 80, b: 52, c: 4 }, { z: 40, w: 11, t: 80, b: 52, c: 4 }, { z: 52, w: 7, t: 70, b: 52, c: 3 }], col);
    loft(g, [{ z: 2, w: 13, t: 84, b: 75, c: 2.4 }, { z: 8, w: 19, t: 87, b: 74, c: 3 }, { z: 28, w: 19, t: 87, b: 74, c: 3 }, { z: 36, w: 12, t: 84, b: 76, c: 2.4 }], [WH, WH, WH, NV, NV, NV]); g.box(39.4, 2.6, 22, RD, [0, 76.4, 18]);
    for (let i = -7; i <= 7; i++) gl.box(1.5, 1.9, 1, 0xbdf2ff, [i * 1.7, 81.2, 1.7]); for (const s of [-1, 1]) for (let i = 0; i < 9; i++) gl.box(1, 1.9, 1.6, 0xbdf2ff, [s * 18.8, 81.2, 9.6 + i * 2.1]);
    for (const s of [-1, 1]) { windows(gl, R, s * 17, s, 46, 10, 56, 3, 0xffe2a8, .7); windows(gl, R, s * 11, s, 66, 15, 40, 2.6, 0xffe2a8, .7); windows(gl, R, s * 11, s, 60, 15, 40, 2.6, 0xffe2a8, .6); g.taper(1.6, 22, 15, .6, .4, NV, [s * 14, 97, 26], [0, 0, -s * .3], 0, 5); gl.box(1.2, 1.2, 1.2, s < 0 ? 0xff3b30 : 0x3bff7a, [s * 18.2, 109.5, 30]); }
    g.cyl(.8, 1.2, 26, GR, [0, 99, 20], [0, 0, 0], 6).box(14, .8, 1, WH, [0, 104, 20]).box(9, .8, 1, WH, [0, 108, 20]).cyl(5, 5, 1, WH, [0, 92, 14], [PI / 2 - .4, 0, 0], 12); sg.add('num', 14, [-12, 66, 27], [0, -PI / 2, 0]).add('num', 14, [12, 66, 27], [0, PI / 2, 0]).add('moon', 13, [0, DY + BH + 12.6, MZ - 1.9], [0, PI, 0]);
    // engines
    for (const [x, y, r] of [[-20, 12, 12], [20, 12, 12], [-20, -14, 12], [20, -14, 12], [0, 0, 7]]) { g.cyl(r * .82, r * 1.12, 22, DK, [x, y, 194], [-PI / 2, 0, 0], 18).cyl(r * 1.16, r * 1.16, 3, RD, [x, y, 190], [PI / 2, 0, 0], 18).cyl(r * 1.02, r * 1.18, 4, GR, [x, y, 204], [-PI / 2, 0, 0], 18); gl.add(new THREE.CircleGeometry(r * .98, 18), 0x49b8ff, [x, y, 206.3]).add(new THREE.CircleGeometry(r * .62, 18), 0xd6f4ff, [x, y, 206.9]); }
    const hull = new THREE.Mesh(g.build(), toonVC()), hg = new THREE.Mesh(gl.build(), glowVC()); hull.name = 'kaguya'; this.group.add(hull, hg);
    // ------------------------------------------------ bay interior (baked warm light)
    this.inner.position.set(0, DY, MZ); this.group.add(this.inner); const b = new GB(), L = new GB(), P = [0x8f9099, 0x9a9aa0, 0x868893, 0x94949c], WL = [0xb9b2a6, 0xaea89e, 0xc2bbad];
    const lamps: V3[] = []; for (const x of [-12, 12]) for (let z = 8; z < BL; z += 16) { lamps.push([x, BH - 2.4, z]); b.box(2.6, 1, 7, DK, [x, BH - 1.2, z]); L.box(2, .4, 6.2, 0xfff0cf, [x, BH - 1.85, z]); }
    const nx = 8, nz = 24; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) quad(b, BW * 2 / nx - .07, BL / nz - .07, P[(i * 7 + j * 13 + (R() * 2 | 0)) % 4], [-BW + (i + .5) * BW * 2 / nx, 0, (j + .5) * BL / nz], [-PI / 2, 0, 0]); quad(b, BW * 2, BL, 0x3a3c46, [0, -.3, BL / 2], [-PI / 2, 0, 0]);
    const mark = (w: number, l: number, c: number, x: number, z: number, y = .06, r = 0) => b.add(new THREE.PlaneGeometry(w, l), c, [x, y, z], [-PI / 2, 0, r]);
    for (const x of [-9, 9]) for (let z = 2; z < 88; z += 4) mark(.5, 4, YE, x, z); for (let z = 6; z < 34; z += 6) mark(.8, 3.4, 0xe8e8e8, 0, z); for (let i = 0; i < 22; i++) mark(1.2, 3.4, i % 2 ? 0x20222c : YE, -21 + i * 2, 1.7, .09); b.box(BW * 2 + .6, .24, .3, DK, [0, -.2, .15]).box(BW * 2 + .6, .26, .3, DK, [0, BH + .2, .15]); for (const s of [-1, 1]) b.box(.24, BH + .6, .3, DK, [s * (BW + .19), BH / 2, .15]); // trim closing the gap to the frame
    b.add(new THREE.RingGeometry(8, 8.7, 40), 0xf4f1e6, [0, .08, CZ], [-PI / 2, 0, 0]).add(new THREE.RingGeometry(6.3, 6.6, 40), RD, [0, .08, CZ], [-PI / 2, 0, 0]); for (const s of [-1, 1]) { b.box(3, .5, 6.4, DK, [s * 2.7, .02 - .22, CZ]); mark(3.2, 6.6, 0x4a5168, s * 2.7, CZ, .1); }
    for (const s of [-1, 1]) { // side walls
      for (let j = 0; j < 12; j++) for (let k = 0; k < 7; k++) quad(b, BL / 12 - .15, BH / 7 - .15, k === 0 ? 0x5e6474 : k === 3 ? 0xa3483e : WL[(j * 5 + k * 3 + (R() * 2 | 0)) % 3], [s * BW, (k + .5) * BH / 7, (j + .5) * BL / 12], [0, -s * PI / 2, 0]); quad(b, BL, BH, 0x4a4844, [s * (BW + .4), BH / 2, BL / 2], [0, -s * PI / 2, 0]);
      for (let j = 0; j <= 12; j++) if (j) { const z = j * BL / 12 - (j === 12 ? .5 : 0); b.taper(1.3, BH, 1.1, 1, 1, 0x8a8578, [s * (BW - .6), BH / 2, z]).box(1.6, 1.8, 1.5, YE, [s * (BW - .7), 1, z]).box(6, 1.2, 1.1, 0x8a8578, [s * (BW - 3.4), BH - 2.6, z], [0, 0, s * .75]); }
      // catwalk y=12
      const x0 = BW - 2.6; b.box(2.44, .25, 77.6, 0x6a7080, [s * (BW - 1.2), 11.87, 49]).box(.25, .5, 78, YE, [s * x0, 11.95, 49]); const gap = s < 0 ? 40 : 64; for (let z = 10; z <= 88; z += 2) { if (Math.abs(z - gap) < 1) continue; b.box(.1, 1.1, .1, YE, [s * (x0 + .1), 12.55, z]); } for (const [a, c] of [[10, gap - 1], [gap + 1, 88]]) for (const y of [12.55, 13.1]) b.box(.06, .06, c - a, YE, [s * (x0 + .1), y, (a + c) / 2]); for (const z of [10, 88]) b.box(2.4, .06, .06, YE, [s * (BW - 1.25), 13.1, z]);
      for (let z = 16; z < 90; z += 8) b.box(2.6, .3, .3, 0x6a7080, [s * (BW - 1.3), 10.72, z], [0, 0, -s * .7]);
      // ladder
      const lx = x0 - .16; for (const dz of [-.26, .26]) b.box(.07, 13.2, .07, 0xe8e8e8, [s * lx, 6.6, gap + dz]); for (let y = .3; y < 12.9; y += .3) b.box(.05, .05, .5, 0xe8e8e8, [s * lx, y, gap]);
      // pipes, lockers, doors
      for (const [y, c, r] of [[8.4, 0x9a4a3a, .28], [9.2, 0x4a6a8a, .2], [22, 0x8a8578, .5], [23.4, 0x6a7080, .3]] as const) b.cyl(r, r, BL - 2, c, [s * (BW - 1.45), y, BL / 2], [PI / 2, 0, 0], 7); for (const z of [21, 60]) { b.box(.3, 2.5, 1.5, 0x4a5168, [s * (BW - .12), 1.25, z]).box(.35, 2.1, 1, 0xd8dade, [s * (BW - .16), 1.05, z]).box(.4, .12, .3, RD, [s * (BW - .2), 1.05, z - .3]); L.box(.3, .22, .7, 0x73ffb0, [s * (BW - .25), 2.75, z]); sg.add(z === 21 ? 'lock' : 'maint', 1.5, [s * (BW - .3), DY + 3.4, MZ + z], [0, -s * PI / 2, 0]); }
      sg.add('danger', 5, [s * (BW - .25), DY + 7, MZ + 12], [0, -s * PI / 2, 0]).add('fire', 3.4, [s * (BW - .25), DY + 6, MZ + 36], [0, -s * PI / 2, 0]); for (let z = 14; z < 90; z += 8) L.box(.2, .25, 2.4, 0xffd9a0, [s * (BW - .5), 11.4, z]); for (let j = 0; j < 22; j++) L.box(.5, .1, .8, 0x6fe3ff, [s * 9.6, .04, 3 + j * 4]);
      // gantry towers beside the cradle
      for (const dz of [-2.4, 2.4]) for (const dx of [10.6, 13.4]) b.box(.55, 19, .55, YE, [s * dx, 9.5, CZ + dz]); for (let y = 0; y < 19; y += 3.8) for (const dz of [-2.4, 2.4]) b.box(.25, 4.4, .25, 0xb8862a, [s * 12, y + 1.9, CZ + dz], [0, 0, (y / 3.8 % 2 ? 1 : -1) * .66]); for (const y of [6.4, 12.6, 18.8]) { b.box(3.6, .25, 6, 0x6a7080, [s * 12, y, CZ]); for (const dz of [-3, 3]) b.box(3.6, .08, .08, YE, [s * 12, y + 1.1, CZ + dz]); b.box(.08, .08, 6, YE, [s * 13.8, y + 1.1, CZ]); } b.box(3.4, .9, 1.2, 0xe4e4de, [s * 9.2, 13.2, CZ + 1.2]).box(1, 1.6, 2, RD, [s * 7.6, 13.2, CZ + 1.2]).box(3.4, .7, 1, 0xe4e4de, [s * 9.4, 6.9, CZ - 1]); L.box(.3, .3, 3, 0xffb040, [s * 10.2, 18.4, CZ]);
    }
    for (let i = 0; i < 6; i++) for (let j = 0; j < 12; j++) quad(b, BW * 2 / 6 - .15, BL / 12 - .15, [0x7d7a76, 0x72706e][(i + j) % 2], [-BW + (i + .5) * BW * 2 / 6, BH, (j + .5) * BL / 12], [PI / 2, 0, 0]); quad(b, BW * 2, BL, 0x3a3a3e, [0, BH + .4, BL / 2], [PI / 2, 0, 0]);
    for (const x of [-5, 5]) b.box(.9, 1.5, BL - 2, YE, [x, BH - 2.2, BL / 2]); b.box(14, 1.8, 3, 0xd8902a, [0, BH - 3.6, 66]).box(3, 2.4, 3.4, DK, [1.5, BH - 5.2, 66]).cyl(.09, .09, 9, 0x20222c, [1.5, BH - 10.6, 66], [0, 0, 0], 5).torus(.8, .22, YE, [1.5, BH - 15.8, 66], [0, 0, 0], 10);
    // back wall
    for (let i = 0; i < 8; i++) for (let k = 0; k < 7; k++) quad(b, BW / 4 - .15, BH / 7 - .15, k === 0 ? 0x5e6474 : WL[(i * 3 + k * 5) % 3], [-BW + (i + .5) * BW / 4, (k + .5) * BH / 7, BL], [0, PI, 0]); quad(b, BW * 2, BH, 0x4a4844, [0, BH / 2, BL + .4], [0, PI, 0]);
    b.box(17, 21, 1, 0x59617a, [5, 10.5, BL - .5]).box(18.4, 1.4, 1.6, YE, [5, 21.6, BL - .8]).box(.4, 21, 1.2, 0x20222c, [5, 10.5, BL - .55]); for (const s of [-1, 1]) b.box(1.2, 22, 1.6, YE, [5 + s * 9, 11, BL - .8]); for (let i = 0; i < 4; i++) b.box(16.4, .5, 1.3, 0x49506a, [5, 3 + i * 5, BL - .6]);
    b.box(17, 5, 2.4, 0x8a8578, [-11.5, 27, BL - 1.2]); for (let i = 0; i < 6; i++) L.box(2.4, 2.5, .3, i % 5 === 2 ? 0x9fe8ff : 0xffe6b0, [-18.2 + i * 2.7, 27.2, BL - 2.45]); b.box(3, 3, .5, 0x4a5168, [-13, 1.5, BL - .2]).box(1, 2.1, .6, 0xd8dade, [-13, 1.05, BL - .25]); L.box(1.6, .25, .3, 0x73ffb0, [-13, 3.3, BL - .5]);
    sg.add('deck01', 13, [5, DY + 12, MZ + BL - 1.4], [0, PI, 0]).add('ready', 6, [-13, DY + 6.4, MZ + BL - .4], [0, PI, 0]).add('out', 14, [0, DY + BH - 4.4, MZ + 3.5], [0, 0, 0]).add('head', 1.8, [-BW + 2.8, DY + 9.6, MZ + 40], [0, PI / 2, 0]).add('deck01', 9, [-15.5, DY + .06, MZ + 14], [-PI / 2, PI, 0]).add('num', 6, [15, DY + .06, MZ + 14], [-PI / 2, PI, 0]);
    // props + crew
    const crate = (x: number, z: number, s: number, c: number, y = 0, r = 0) => { b.box(s, s, s, c, [x, y + s / 2, z], [0, r, 0]).box(s * 1.04, s * .12, s * 1.04, DK, [x, y + s * .5, z], [0, r, 0]); this.cr.push([x, z, s, y + s]); };
    crate(18, 30, 2, 0x5d7a4a); crate(18.4, 32.4, 2, 0x5d7a4a, 0, .1); crate(18.1, 31.2, 1.7, 0xa3483e, 2, .3); crate(-18, 72, 2.4, 0x4a6a8a); crate(-15.2, 72.6, 1.4, 0xc8a24a, 0, .4); crate(17.6, 82, 2.6, 0x4a6a8a); crate(18, 85.2, 2, 0xc8a24a, 0, .2); crate(-18.6, 24, 1.6, 0xa3483e);
    repairJob(b, -14.6, 0, 71, .8); this.cr.push([-15.3, 70.3, 1.1, 1.4]); repairJob(b, 15.6, 0, 27.6, 0, true); this.cr.push([15.6, 26.6, 1, .7]); // what the two mechanics work on
    for (let i = 0; i < 5; i++) b.cyl(.35, .35, 1, i % 2 ? RD : 0x4a6a8a, [16.5 + (i % 3) * .9, .5, 40 + (i / 3 | 0) * .9], [0, 0, 0], 10); { const x = 14.5, z = 22; b.box(1.6, .8, 2.8, YE, [x, .8, z]).box(1.4, .9, .9, DK, [x, 1.6, z + .8]).box(.12, 2.4, .12, DK, [x - .5, 1.6, z - 1.5]).box(.12, 2.4, .12, DK, [x + .5, 1.6, z - 1.5]).box(1.2, .1, 1.4, GR, [x, .35, z - 2.1]); for (const s of [-1, 1]) for (const d of [-1, 1]) b.cyl(.38, .38, .3, 0x20222c, [x + s * .75, .38, z + d], [0, 0, PI / 2], 9); this.cr.push([x, z, 2.6, 2]); }
    const ig = b.build(), ip = ig.attributes.position, inn = ig.attributes.normal, ic = ig.attributes.color; // bake lamps
    for (let i = 0; i < ip.count; i++) {
      const x = ip.getX(i), y = ip.getY(i), z = ip.getZ(i), a = inn.getX(i), e = inn.getY(i), f = inn.getZ(i); let w = 0; for (const l of lamps) { const dx = l[0] - x, dy = l[1] - y, dz = l[2] - z, d = Math.hypot(dx, dy, dz) + .01, n = (dx * a + dy * e + dz * f) / d; w += Math.max(0, n * .85 + .15) * 330 / (260 + d * d * 1.5) * (n > -.3 ? 1 : .5); }
      const sky = Math.max(0, -f * .7 + .3) * Math.exp(-z / 26) * .55, amb = .24 + .08 * e, ao = y < .6 && e < .5 ? .8 : 1; w = Math.min(1.35, w * .52); ic.setXYZ(i, ic.getX(i) * ao * (amb * .95 + w * 1.05 + sky * .35), ic.getY(i) * ao * (amb * .98 + w * .84 + sky * .75), ic.getZ(i) * ao * (amb * 1.25 + w * .58 + sky * 1.2));
    }
    const bay = new THREE.Mesh(mergeGeometries([ig, L.build()])!, glowVC()); bay.name = 'bay'; this.inner.add(bay);
    const sm = new THREE.Mesh(mergeGeometries(sg.parts())!, new THREE.MeshBasicMaterial({ map: sg.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false, color: 0xdedbd4 })); sm.name = 'signs'; sm.renderOrder = 1; this.group.add(sm);
    // ------------------------------------------------ crew, a welcome party ahead of the cradle
    const X0 = SHIP.x, Y0 = SHIP.y + DY, Z0 = SHIP.z + MZ, OR = 0xe2762c, BLU = 0x3d64a8, GRN = 0x3f9a5c, WT = 0xe9e6dc, YLW = 0xf0c22e, RDD = 0xc23a30, PUR = 0x7450a8, SL = 0x59637a, who = (x: number, y: number, z: number, r: number, a: CrewMember['a'], c: number, c2: number, hat: CrewMember['hat'], l?: number): CrewMember => ({ x: X0 + x, y: Y0 + y, z: Z0 + z, r, a, c, c2, hat, l });
    const mech = (x: number, z: number) => Math.atan2(x, z - 45); // yaw that faces the foot of the winch line
    this.crew = new Crew(this.people, [who(-6.6, 0, 35.4, mech(-6.6, 35.4), 'wave', BLU, YLW, 1), who(-8.2, 0, 34.2, mech(-8.2, 34.2), 'salute', SL, RDD, 3), who(6.8, 0, 34.8, mech(6.8, 34.8), 'stand', OR, YLW, 2), who(8.4, 0, 35.8, mech(8.4, 35.8), 'tablet', GRN, WT, 3), who(-8.8, 0, 37.2, mech(-8.8, 37.2), 'stand', PUR, GRN, 1), who(-14.6, 0, 71, .8, 'work', OR, YLW, 2), who(15.6, 0, 27.6, 0, 'weld', 0x8a5a3a, 0x5b6472, 4),
      who(-20.4, 12, 52, -PI / 2, 'rail', BLU, WT, 3), who(20.4, 12, 44, PI / 2, 'rail', OR, RDD, 2), who(20.4, 12, 46, PI / 2, 'wave', SL, YLW, 1), who(-16, 0, 28, 0, 'walk', GRN, YLW, 1, 32), who(-9.5, 0, 58, 0, 'signal', BLU, YLW, 1), { ...who(1.3, 0, 39.8, PI - .3, 'officer', 0xeceae4, 0x24304f, 5), s: .96, skin: 0 } /* Hoshino, last in the list */], 1.05);
    // ------------------------------------------------ door: 6 telescoping leaves
    this.door = new THREE.InstancedMesh(new GB().box(7.5, BH, .8, 0xd5d6d6).box(6.6, 2.2, 1, RD, [0, 4, 0]).box(6.6, .5, 1.1, NV, [0, -6, 0]).box(.5, BH, 1.1, YE, [3.5, 0, 0]).box(5, 4, 1, 0xb7bcc6, [0, -11, 0]).box(5, 4, 1, 0xb7bcc6, [0, 11, 0]).build(), toonVC(), 6); this.door.frustumCulled = false; this.group.add(this.door);
    // force field
    this.field = new THREE.Mesh(new THREE.PlaneGeometry(BW * 2, BH), new THREE.ShaderMaterial({ uniforms: { t: this.uT }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, vertexShader: 'varying vec2 u; void main(){ u=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 u; uniform float t; void main(){ vec2 h=vec2(22.,18.)-abs(u); float e=min(h.x,h.y); float b=exp(-e*.55); vec2 g=u*vec2(.5,.866); vec2 q=abs(fract(vec2(u.x/2.4+.5*mod(floor(u.y/2.08),2.),u.y/2.08))-.5); float hx=smoothstep(.44,.5,max(q.x,q.y)); float w=pow(.5+.5*sin(u.y*.35-t*1.6+sin(u.x*.22+t*.7)*1.6),10.); gl_FragColor=vec4(vec3(.25,.75,1.)*(b*.5+w*.05+hx*(.018+.10*w+b*.25)),1.); }` })); this.field.position.set(0, DY + BH / 2, MZ + 1.5); this.field.renderOrder = 4; this.group.add(this.field);
    // ------------------------------------------------ holographic guides
    const gp: THREE.BufferGeometry[] = [], ph = (q: THREE.BufferGeometry, k: number, c: number) => { let n = q.index ? q.toNonIndexed() : q; const cn = n.attributes.position.count, a = new Float32Array(cn * 4), cc = new THREE.Color(c); for (let i = 0; i < cn; i++) { a[i * 4] = cc.r; a[i * 4 + 1] = cc.g; a[i * 4 + 2] = cc.b; a[i * 4 + 3] = k; } n.deleteAttribute('normal'); n.deleteAttribute('uv'); n.setAttribute('c', new THREE.BufferAttribute(a, 4)); gp.push(n); };
    for (let i = 0; i < 10; i++) { const z = MZ - 400 + i * 400 / 9, y = DY + 17; if (i < 9) { const r = 27 - i * .7; ph(new THREE.RingGeometry(r, r + 1.1, 6).translate(0, y, z), i, 0x4fd8ff); ph(new THREE.RingGeometry(r + 2, r + 2.5, 6).translate(0, y, z), i, 0x4fd8ff); for (const a of [0, 1, 2]) ph(new THREE.CircleGeometry(2.2, 3).rotateZ(-PI / 2).translate(r - 3.2, 0, 0).rotateZ(PI + a * PI * 2 / 3 + PI / 6).translate(0, y, z), i, 0xffd84a); } this.corridor.push(new V(SHIP.x, SHIP.y + y, SHIP.z + z)); }
    for (let i = 0; i < 16; i++) for (const s of [-1, 1]) ph(new THREE.OctahedronGeometry(.9).translate(s * 42, -2, -206 + i * 4), 5 + i * .32, 0xfff2b0); for (let i = 0; i < 24; i++) for (const s of [-1, 1]) ph(new THREE.OctahedronGeometry(.35).translate(s * 10.6, DY + .3, MZ + 2 + i * 1.7), 10 + i * .25, 0x7dffb0);
    this.guides = new THREE.Mesh(mergeGeometries(gp)!, new THREE.ShaderMaterial({ uniforms: { t: this.uT, k: this.uG }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, vertexShader: 'attribute vec4 c; uniform float t,k; varying vec3 v; void main(){ float p=fract(c.a/9.-t*.7); v=c.rgb*(.30+1.1*pow(1.-p,5.))*k; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 v; void main(){ gl_FragColor=vec4(v,1.); }' })); this.guides.visible = false; this.guides.renderOrder = 4; this.group.add(this.guides);
    // ------------------------------------------------ point defence turrets
    const T: [number, number, number, number][] = [[-24, 34.5, -40, 1], [24, 34.5, -40, 1], [-26, 34.5, 52, 1], [26, 34.5, 52, 1], [-60, 8, -30, 1], [60, 8, -30, 1], [-22, -36, 10, -1], [22, -36, 40, -1]];
    this.tur = new THREE.InstancedMesh(new GB().cyl(4, 5, 3, DK, [0, 0, 0], [0, 0, 0], 10).taper(7, 4.4, 8, .7, .6, WH, [0, 3, .6]).box(5, 1, 6, RD, [0, 5.2, 1]).cyl(.6, .75, 13, GR, [-1.6, 3.4, -8], [-PI / 2, 0, 0], 7).cyl(.6, .75, 13, GR, [1.6, 3.4, -8], [-PI / 2, 0, 0], 7).build(), toonVC(), T.length);
    T.forEach(([x, y, z, up], i) => this.tp.push({ p: new V(x, y, z), up, q: new THREE.Quaternion(), cd: 2 + i * .7, n: 0 })); this.tur.frustumCulled = false; this.group.add(this.tur); this.aim(0);
    // ------------------------------------------------ collision
    const z = sol.zone(SHIP.x, SHIP.y + 20, SHIP.z, 235); this.zone = z; const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t?: string) => sol.box(z, SHIP.x + x0, SHIP.y + y0, SHIP.z + z0, SHIP.x + x1, SHIP.y + y1, SHIP.z + z1, t), by = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t?: string) => bx(x0, DY + y0, MZ + z0, x1, DY + y1, MZ + z1, t);
    by(-37, -14, -1.5, 37, 0, BL, 'deck'); by(-37, BH, -1.5, 37, BH + 11, BL); for (const s of [-1, 1]) {
      by(s * BW, 0, -1.5, s * 37, BH, BL); by(s * (BW - 1.2), 0, 7.4, s * BW, .02, 7.6, 'foot'); bx(s * 40, -16, -200, s * 66, 8, 60); by(s * (BW - 2.6), 11.75, 10, s * BW, 12, 88, 'catwalk'); const gap = s < 0 ? 40 : 64, xr = BW - 2.55; by(s * (xr - .05), 12, 10, s * (xr + .1), 13.1, gap - .8, 'foot'); by(s * (xr - .05), 12, gap + .8, s * (xr + .1), 13.1, 88, 'foot'); by(s * (BW - 2.6), 12, 9.9, s * BW, 13.1, 10, 'foot'); by(s * (BW - 2.6), 12, 88, s * BW, 13.1, 88.1, 'foot');
      by(s * 10.3, 0, CZ - 2.8, s * 13.8, 18.9, CZ + 2.8); this.ladders.push({ x: SHIP.x + s * (BW - 2.76), z: SHIP.z + MZ + gap, yBottom: SHIP.y + DY, yTop: SHIP.y + DY + 12, normal: new V(-s, 0, 0), topExit: new V(SHIP.x + s * (BW - 1.4), SHIP.y + DY + 12, SHIP.z + MZ + gap), enabled: true });
    }
    for (const [x, w, s, t] of this.cr) by(x - s / 2, 0, w - s / 2, x + s / 2, t, w + s / 2); by(-BW, 0, BL - .9, BW, BH, BL); by(-17, 0, 76, -9, 6, 84, 'foot'); by(-BW, 0, -1.6, BW, BH, -1.2, 'foot'); // force field stops people only
    bx(-40, -35, -54, 40, 34, 122); bx(-41, -34, 122, 41, 35, 206); bx(-17, 34, -6, 17, 54, 78); bx(-19, 54, 2, 19, 87, 52); for (const s of [-1, 1]) bx(s * 40, 18, 142, s * 62, 62, 182);
    this.doorCol = by(-BW, 0, 2, BW, BH, 6); this.setDoor(0, true);
  }
  private zone: Zone; private cr: [number, number, number, number][] = [];
  setDoor(o: number, snap = false) { this.doorT = Math.max(0, Math.min(1, o)); if (snap) { this.doorK = this.doorT; this.leaves(); } }
  setGuides(on: boolean) { this.gT = on ? 1 : 0; }
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new V(); private w = new V(); private one = new V(1, 1, 1); private zero = new V();
  private leaves() { const o = this.doorK * this.doorK * (3 - 2 * this.doorK); this.doorCol.enabled = o < .85; for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, k = i % 3, x = 3.7 + k * 7.35, park = 25.8 + k * .5; this.q.set(0, s > 0 ? 0 : 1, 0, s > 0 ? 1 : 0); this.m.compose(this.v.set(s * (x + (park - x) * o), DY + BH / 2, MZ + 2.6 + k * 1.25), this.q, this.one); this.door.setMatrixAt(i, this.m); } this.door.instanceMatrix.needsUpdate = true; this.door.visible = o < 1; /* fully open = inside the frame */ }
  private aim(dt: number) {
    const foe = dt && !this.gT ? G.combat.nearest(this.w.copy(SHIP), 'enemy', 1100) : null;
    for (let i = 0; i < this.tp.length; i++) {
      const t = this.tp[i]; this.v.copy(t.p); if (foe) { this.w.copy(foe.pos).sub(SHIP).sub(this.v); this.w.y += foe.height / 2; } else this.w.set(Math.sin(G.time * .11 + i * 2) * .9, t.up * .18, -1); const ok = this.w.y * t.up > -this.w.length() * .1; this.w.y = t.up * Math.max(.04, this.w.y * t.up / this.w.length()) * this.w.length(); this.w.normalize();
      this.m.lookAt(this.zero, this.w, _u.set(0, t.up, 0)); this.q.setFromRotationMatrix(this.m); t.q.slerp(this.q, dt ? 1 - Math.exp(-1.6 * dt) : 1); this.tur.setMatrixAt(i, this.m.compose(t.p, t.q, this.one));
      if ((t.cd -= dt) < 0 && foe) { if (t.n <= 0) t.n = 7; if (ok) { this.w.set(t.n & 1 ? 1.6 : -1.6, 3.4, -15).applyQuaternion(t.q).add(t.p).add(SHIP); _u.set(0, 0, -1).applyQuaternion(t.q); _u.x += (Math.random() - .5) * .03; _u.y += (Math.random() - .5) * .03; _f.origin = this.w; _f.dir = _u; G.combat.fire(_f); G.fx.muzzle(this.w, _u, 2.2, 0x9fe8ff); } t.cd = --t.n > 0 ? .13 : 2 + Math.random() * 5; }
    }
    this.tur.instanceMatrix.needsUpdate = true;
  }
  /** 0..1 how much the head is inside the bay */
  inside(p: THREE.Vector3) { return Math.abs(p.x - SHIP.x) < BW && p.z > SHIP.z + MZ && p.z < SHIP.z + MZ + BL && p.y > SHIP.y + DY && p.y < SHIP.y + DY + BH; }
  update(dt: number) {
    this.uT.value += dt; const h = G.rig.headPos, d = h.distanceTo(this.mouth); if (this.doorK !== this.doorT) { const s = dt / 3.2, e = this.doorT - this.doorK; this.doorK = Math.abs(e) <= s ? this.doorT : this.doorK + Math.sign(e) * s; this.leaves(); }
    this.uG.value += (this.gT - this.uG.value) * Math.min(1, dt * 2.5); this.guides.visible = this.uG.value > .02; const see = this.doorK > .001 || this.inside(h), front = h.z < SHIP.z + MZ + BL; this.inner.visible = see && front && d < 900; this.people.visible = see && front && d < 260; if (this.people.visible) this.crew.update(dt); this.field.visible = see && front && d < 600;
    if (this.inner.visible && d < 330) { if (!this.parked) { const p = this.parked = new MechModel('ally'); p.root.position.set(SHIP.x - 13, SHIP.y + DY, SHIP.z + MZ + 80); p.power = .3; (this.group.parent ?? this.group).add(p.root); /* MechModel plants its feet from root.position in world space */ this.parkedOn = 0; } this.parked.root.visible = true; if (this.parkedOn < 40) { this.parkedOn++; this.parked.animate(.05, { vel: this.zero, yawRate: 0, grounded: true, boost: false }); } } else if (this.parked) this.parked.root.visible = false;
    this.aim(dt);
  }
}
const _u = new V(), _f = { origin: new V(), dir: new V(), speed: 620, damage: 3, team: 'ally' as const, kind: 'bullet' as const, size: .35, color: 0x9fe8ff, life: 1.7 };

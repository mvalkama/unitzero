import * as THREE from 'three';
import { GB } from '../core/geo';
import { bar, C, clearVC, dial, glowVC, letters, loft, needleGeo, pipe, plan, prof, rgba, RigidSkin, Screen, toonVC, type P2, type P3 } from './common';

const CZ = -3.55, CY = 1.95, RX = 0.94, RY = 1.02, RZ = 1.75;
/** point on the bubble. phi 0 = right, PI/2 = top */
const bub = (z: number, phi: number, k = 1): P3 => { const q = Math.sqrt(Math.max(0, 1 - ((z - CZ) / RZ) ** 2)) * k; return [RX * q * Math.cos(phi), CY + RY * q * Math.sin(phi), z]; };
export const NAC: P3[] = [[-5.0, 2.95, 0.35], [5.0, 2.95, 0.35]];
export const STICK: P3 = [0, 1.3, -3.66], GRIP_Y = 0.33, GUN: P3 = [0, 0.84, -2.2];
export const PODS: P3[] = [[-2.25, 2.42, -0.75], [2.25, 2.42, -0.75]];
const DT = -0.55, BALL: P3 = [0, 1.735, -4.055], ASI: P3 = [-0.155, 1.725, -4.036], ALT: P3 = [0.155, 1.725, -4.036];

export function buildTiltrotor(root: THREE.Group) {
  const r = new RigidSkin(root), t = new GB(), g = new GB(), PI = Math.PI;
  r.bone(); const nac = NAC.map(p => r.bone(p)), rotor = nac.map(n => r.bone([0, 0.1, 0], n)), disc = nac.map(n => r.bone([0, 0.14, 0], n));
  const gun = r.bone(GUN), stick = r.bone(STICK), coll = r.bone([-0.4, 1.34, -3.02]), gear = r.bone(), ball = r.bone(BALL), nAsi = r.bone(ASI), nAlt = r.bone(ALT);
  const B = { nac: 1, rotor: 3, disc: 5, gun: 7, stick: 8, coll: 9, gear: 10, ball: 11, asi: 12, alt: 13 };
  t.setBone(0); g.setBone(0); const W = C.white, N = C.navy, O = C.orange;
  // fuselage
  const S: { z: number; h: P2[] }[] = [
    { z: -2.5, h: [[0.4, 0.98], [0.84, 1.4], [0.92, 2.02], [0.72, 2.6], [0.28, 2.93]] },
    { z: -1.3, h: [[0.55, 0.8], [1.08, 1.12], [1.14, 2.1], [0.88, 2.82], [0.4, 3.14]] },
    { z: 1.3, h: [[0.55, 0.78], [1.12, 1.08], [1.18, 2.12], [0.94, 2.92], [0.42, 3.24]] },
    { z: 2.9, h: [[0.35, 1.2], [0.7, 1.5], [0.78, 2.22], [0.62, 2.74], [0.3, 3.0]] },
    { z: 4.6, h: [[0.18, 1.8], [0.34, 1.95], [0.38, 2.35], [0.3, 2.68], [0.14, 2.82]] },
    { z: 5.9, h: [[0.1, 2.12], [0.2, 2.2], [0.22, 2.4], [0.16, 2.58], [0.07, 2.66]] }];
  loft(t, S, (_s, k) => k < 0 ? C.dark : k === 0 ? C.navyD : k === 1 ? W : k === 2 ? W : N, [C.dark, C.steel]);
  for (const s of [-1, 1]) {
    // stripes, door, windows, panel lines
    t.box(0.03, 0.09, 2.3, O, [s * 1.165, 1.72, 0.05], [0, s * 0.01, 0]); t.box(0.03, 0.05, 2.3, N, [s * 1.15, 1.62, 0.05], [0, s * 0.01, 0]);
    prof(t, C.steel, [[-1.05, 1.15], [-1.1, 2.12], [-0.05, 2.14], [-0.05, 1.12]], 0.05, s * 1.135, 0.015); prof(t, C.black, [[-0.92, 1.8], [-0.92, 2.04], [-0.2, 2.05], [-0.2, 1.8]], 0.05, s * 1.155, 0.012); t.box(0.05, 0.03, 0.16, C.yellow, [s * 1.17, 1.5, -0.2]);
    for (let i = 0; i < 2; i++) prof(t, C.black, [[0.3 + i * 0.5, 1.82], [0.3 + i * 0.5, 2.04], [0.62 + i * 0.5, 2.04], [0.62 + i * 0.5, 1.82]], 0.05, s * 1.16, 0.012);
    t.box(0.012, 0.9, 0.02, C.grey, [s * 1.135, 1.6, -1.35]); t.box(0.012, 0.95, 0.02, C.grey, [s * 1.175, 1.62, 1.28]);
    letters(t, '03', 0.1, N, [s * 0.905, 2.1, 2.35], s * (PI / 2 + 0.24)); 
    // engines
    prof(t, W, [[-0.95, 2.95], [-0.75, 3.38], [1.3, 3.42], [2.1, 3.1], [2.0, 2.85]], 0.5, s * 0.55, 0.06); t.box(0.38, 0.3, 0.1, C.black, [s * 0.55, 3.15, -0.88], [-0.42, 0, 0]); for (let i = 0; i < 3; i++) t.box(0.38, 0.02, 0.12, C.steel, [s * 0.55, 3.07 + i * 0.08, -0.93 + i * 0.03], [-0.42, 0, 0]);
    t.cyl(0.2, 0.17, 0.5, C.steel, [s * 0.62, 3.12, 2.15], [PI / 2 - 0.1, 0, 0], 12); g.cyl(0.14, 0.14, 0.02, 0xff8a3a, [s * 0.62, 3.095, 2.405], [PI / 2 - 0.1, 0, 0], 12); for (let i = 0; i < 4; i++) t.box(0.04, 0.12, 0.2, C.black, [s * 0.815, 3.2, 0.1 + i * 0.3]);
    t.box(0.02, 0.05, 1.5, O, [s * 0.815, 3.33, 0.4]);
    // wing
    const out: P2[] = [[s * 0.8, -0.5], [s * 3.35, -0.12], [s * 3.42, 0.8], [s * 0.8, 1.35]]; if (s > 0) out.reverse(); plan(t, W, out, 0.24, 2.84, 0.06);
    const st: P2[] = [[s * 2.75, -0.24], [s * 3.02, -0.2], [s * 3.02, 0.92], [s * 2.75, 0.97]]; if (s > 0) st.reverse(); plan(t, O, st, 0.26, 2.83, 0.05); const fl: P2[] = [[s * 1.2, 0.98], [s * 3.3, 0.6], [s * 3.3, 0.9], [s * 1.2, 1.32]]; if (s > 0) fl.reverse(); plan(t, C.steel, fl, 0.26, 2.83, 0.05);
    bar(t, [s * 3.2, 2.95, 0.35], [s * 3.55, 2.95, 0.35], 0.2, C.grey, 14); t.box(0.3, 0.42, 0.7, N, [s * 3.3, 2.95, 0.35]);
    // pods
    const [px, py, pz] = PODS[s < 0 ? 0 : 1]; t.box(0.1, 0.3, 0.7, C.grey, [px, 2.72, 0.15]); t.cyl(0.25, 0.25, 1.3, C.olive, [px, py, pz + 0.75], [PI / 2, 0, 0], 12); t.cyl(0.25, 0.2, 0.06, N, [px, py, pz + 0.08], [-PI / 2, 0, 0], 12); t.torus(0.252, 0.015, C.yellow, [px, py, pz + 0.4], [0, 0, 0], 16);
    for (let i = 0; i < 7; i++) { const a = i * PI / 3, q = i < 6 ? 0.15 : 0, x = px + Math.cos(a) * q, y = py + Math.sin(a) * q; t.cyl(0.052, 0.052, 0.03, C.black, [x, y, pz + 0.05], [PI / 2, 0, 0], 8); t.cyl(0.005, 0.04, 0.08, O, [x, y, pz + 0.02], [-PI / 2, 0, 0], 8); }
    // tail
    prof(t, W, [[4.75, 1.9], [4.95, 3.35], [5.3, 3.75], [5.95, 3.75], [6.0, 1.9], [5.7, 1.7]], 0.1, s * 1.55, 0.025); prof(t, O, [[4.93, 3.2], [4.96, 3.36], [5.3, 3.76], [5.96, 3.76], [5.96, 3.2]], 0.115, s * 1.55, 0.02); prof(t, N, [[5.62, 1.8], [5.62, 3.1], [6.02, 3.1], [6.02, 1.9]], 0.115, s * 1.55, 0.02);
    letters(t, '7', 0.09, N, [s * 1.605, 2.6, 5.22], s * PI / 2); g.box(0.05, 0.05, 0.12, s < 0 ? 0xff3a2c : 0x3cff7a, [s * 1.63, 3.6, 5.6]); g.box(0.16, 0.05, 0.1, s < 0 ? 0xff3a2c : 0x3cff7a, [s * 3.36, 3.11, 0.0]);
    // sponsons
    prof(t, N, [[0.45, 0.72], [0.7, 1.12], [2.0, 1.14], [2.35, 0.95], [2.0, 0.66], [0.7, 0.62]], 0.5, s * 1.2, 0.06); t.box(0.02, 0.05, 1.0, O, [s * 1.46, 1.02, 1.35]);
  }
  const tl: P2[] = [[-1.55, 4.95], [-1.55, 5.75], [1.55, 5.75], [1.55, 4.95], [0.3, 4.55], [-0.3, 4.55]]; plan(t, W, tl, 0.11, 2.42, 0.03); plan(t, N, [[-1.5, 5.6], [-1.5, 5.95], [1.5, 5.95], [1.5, 5.6]], 0.08, 2.435, 0.02);
  // spine: mast camera ball, antennas, beacon
  t.box(0.7, 0.1, 2.6, N, [0, 3.24, 0.4]); t.cyl(0.12, 0.16, 0.18, C.grey, [0, 3.36, -0.6], [0, 0, 0], 12); t.sphere(0.17, C.dark, [0, 3.52, -0.6], [1, 1, 1], 14); g.cyl(0.07, 0.07, 0.02, 0x66d8ff, [0, 3.53, -0.765], [PI / 2, 0, 0], 12); g.sphere(0.06, 0xff3a2c, [0, 3.34, 1.3], [1, 1, 1], 8);
  bar(t, [0, 3.0, 2.6], [0, 3.7, 2.9], 0.014, C.black); bar(t, [0, 0.8, 0.4], [0, 0.5, 0.5], 0.02, C.black);
  for (let i = 0; i < 6; i++) t.box(0.9 - i * 0.02, 0.012, 0.04, C.grey, [0, 0.785, -0.9 + i * 0.35]);
  // ---- cockpit bubble frame ----
  const F = N, hoop = (z: number, a0: number, a1: number, rad: number, n: number, c = F) => pipe(t, Array.from({ length: n + 1 }, (_, i) => bub(z, a0 + (a1 - a0) * i / n)), rad, c, 6);
  hoop(-2.55, -0.9, PI + 0.9, 0.05, 18); hoop(-4.32, -0.12, PI + 0.12, 0.022, 14);
  const rib = (phi: number, z0: number, z1: number, rad: number, n: number) => pipe(t, Array.from({ length: n + 1 }, (_, i) => bub(z0 + (z1 - z0) * (1 - (1 - i / n) ** 1.0), phi)), rad, F, 6);
  for (const s of [0, 1]) { const m = (p: number) => s ? PI - p : p; rib(m(-0.16), -2.55, -5.2, 0.032, 10); rib(m(1.05), -2.55, -4.32, 0.02, 6); rib(m(-1.02), -2.55, -5.0, 0.022, 9); }
  // keel + nose cap + sensor
  prof(t, C.dark, [[-2.5, 0.9], [-2.5, 1.06], [-4.1, 1.04], [-4.95, 1.42], [-5.25, 1.85], [-5.32, 1.8], [-5.02, 1.3], [-4.2, 0.92]], 0.3, 0, 0.02); prof(t, W, [[-2.5, 0.87], [-4.2, 0.89], [-5.05, 1.27], [-5.06, 1.3], [-4.2, 0.93], [-2.5, 0.92]], 0.34, 0, 0.004);
  t.sphere(0.17, N, [0, 1.86, -5.24], [1.1, 1, 0.8], 14); t.cyl(0.03, 0.04, 0.7, C.steel, [0, 1.84, -5.65], [-PI / 2, 0, 0], 8); t.sphere(0.14, C.dark, [0, 1.1, -5.02], [1, 1, 1], 12); g.cyl(0.055, 0.055, 0.02, 0x66d8ff, [0, 1.11, -5.155], [PI / 2, 0, 0], 12);
  // bulkhead
  t.box(1.3, 1.3, 0.05, C.grey, [0, 1.9, -2.52]); t.box(0.5, 0.9, 0.06, C.dark, [0, 1.95, -2.55]); for (const s of [-1, 1]) { t.box(0.24, 0.4, 0.08, C.black, [s * 0.45, 2.0, -2.57]); t.box(0.2, 0.05, 0.09, C.yellow, [s * 0.45, 2.24, -2.57]); t.cyl(0.05, 0.05, 0.35, s > 0 ? C.red : C.olive, [s * 0.45, 1.55, -2.62], [0, 0, 0], 10); }
  // seat
  t.box(0.48, 0.1, 0.48, C.seat, [0, 1.4, -3.1], [0.08, 0, 0]); t.box(0.34, 0.1, 0.42, C.tan, [0, 1.415, -3.1], [0.08, 0, 0]); t.box(0.46, 0.78, 0.09, C.seat, [0, 1.78, -2.8], [0.12, 0, 0]); t.box(0.3, 0.66, 0.09, C.tan, [0, 1.78, -2.815], [0.12, 0, 0]); t.box(0.26, 0.18, 0.1, C.seat, [0, 2.26, -2.73], [0.12, 0, 0]); t.box(0.3, 0.3, 0.36, C.black, [0, 1.2, -3.05]);
  for (const s of [-1, 1]) { t.box(0.07, 0.6, 0.16, C.seat, [s * 0.22, 1.76, -2.86], [0.12, 0, 0]); bar(t, [s * 0.09, 2.12, -2.7], [s * 0.1, 1.48, -2.88], 0.017, C.red, 4); 
    // side consoles
    prof(t, C.dark, [[-2.55, 1.28], [-2.55, 1.5], [-3.5, 1.46], [-3.62, 1.36], [-3.55, 1.28]], 0.17, s * 0.62, 0.015); for (let i = 0; i < 7; i++) { t.cyl(0.006, 0.006, 0.035, C.steel, [s * 0.59, 1.5, -2.75 - i * 0.1], [i % 2 ? 0.4 : -0.4, 0, 0], 6); g.box(0.022, 0.004, 0.022, [0x55ff88, 0xffb040, 0x66d8ff][i % 3], [s * 0.655, 1.502 - i * 0.004, -2.75 - i * 0.1]); }
    t.box(0.1, 0.02, 0.16, C.steel, [s * 0.13, 1.14, -4.22], [0.6, 0, 0]); bar(t, [s * 0.13, 1.12, -4.26], [s * 0.05, 1.06, -4.1], 0.012, C.black);
    pipe(t, [[s * 0.66, 1.95, -4.3], [s * 0.6, 1.98, -4.2], [s * 0.56, 2.12, -4.22], [s * 0.64, 2.16, -4.32]], 0.012, C.yellow); }
  // instrument pod on a stalk
  prof(t, C.black, [[-4.45, 1.0], [-4.3, 1.55], [-4.08, 1.5], [-4.2, 1.0]], 0.12, 0, 0.015); prof(t, C.dark, [[-4.34, 1.84], [-4.08, 1.85], [-3.985, 1.47], [-4.02, 1.43], [-4.24, 1.47]], 0.5, 0, 0.02); prof(t, C.black, [[-4.33, 1.855], [-4.04, 1.862], [-4.04, 1.845], [-4.3, 1.83]], 0.54, 0, 0.004);
  dial(t, g, 0.058, ASI, DT + 0.3, 0xffe9b0, 12, 10); dial(t, g, 0.058, ALT, DT + 0.3, 0xffe9b0, 10);
  t.torus(0.072, 0.012, C.steel, [0, 1.737, -4.043], [DT + 0.3, 0, 0], 24); g.box(0.045, 0.004, 0.004, 0xffb040, [-0.036, 1.735, -3.986]); g.box(0.045, 0.004, 0.004, 0xffb040, [0.036, 1.735, -3.986]); g.box(0.006, 0.006, 0.004, 0xffb040, [0, 1.735, -3.986]);
  t.box(0.28, 0.15, 0.03, C.black, [0, 1.575, -4.025], [DT + 0.3, 0, 0]); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) g.box(0.018, 0.012, 0.004, i % 2 ? 0x55ff88 : 0xffb040, [s * 0.175, 1.52 + i * 0.03, -3.995 - i * 0.0075], [DT + 0.3, 0, 0]);

  // ---- nacelles ----
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1; t.setBone(B.nac + i); g.setBone(B.nac + i);
    const L = (p: P2[], c: number) => t.add(new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), 28), c);
    L([[1.43, -0.44], [1.43, 0.22], [1.47, 0.33], [1.53, 0.36]].reverse() as P2[], C.dark); L([[1.53, 0.36], [1.6, 0.32], [1.65, 0.2]].reverse() as P2[], O); L([[1.65, 0.2], [1.66, 0.02], [1.62, -0.2]].reverse() as P2[], W); L([[1.62, -0.2], [1.53, -0.46], [1.43, -0.44]].reverse() as P2[], N);
    for (let k = 0; k < 8; k++) { const a = k * PI / 4 + 0.2; t.box(0.05, 0.36, 0.05, C.steel, [Math.cos(a) * 1.63, -0.02, Math.sin(a) * 1.63], [0, -a, 0]); }
    t.cyl(0.24, 0.26, 0.5, W, [0, -0.22, 0], [0, 0, 0], 16); t.cyl(0.12, 0.24, 0.35, C.steel, [0, -0.62, 0], [PI, 0, 0], 16); g.cyl(0.1, 0.1, 0.02, 0xff8a3a, [0, -0.79, 0], [0, 0, 0], 12);
    for (let k = 0; k < 4; k++) { const a = k * PI / 2; t.box(1.25, 0.26, 0.05, k % 2 ? C.steel : N, [Math.cos(a) * 0.83, -0.24, Math.sin(a) * 0.83], [0, -a, 0]); }
    bar(t, [-s * 1.45, 0, 0], [-s * 1.72, 0, 0], 0.26, C.grey, 14); t.box(0.1, 0.5, 0.5, N, [-s * 1.66, 0, 0]);
    g.box(0.06, 0.06, 0.16, s < 0 ? 0xff3a2c : 0x3cff7a, [s * 1.68, 0.1, 0]);
    t.setBone(B.rotor + i); t.sphere(0.23, O, [0, 0.12, 0], [1, 1.25, 1], 14); for (let k = 0; k < 5; k++) { const a = k * PI * 0.4, geo = new THREE.BoxGeometry(1.2, 0.03, 0.2, 4, 1, 1), p = geo.attributes.position; for (let j = 0; j < p.count; j++) { const u = (p.getX(j) + 0.6) / 1.2, tw = s * (0.62 - u * 0.42), y = p.getY(j), z = p.getZ(j) * (1 - u * 0.35); p.setY(j, y * Math.cos(tw) - z * Math.sin(tw)); p.setZ(j, y * Math.sin(tw) + z * Math.cos(tw)); } geo.computeVertexNormals(); t.add(geo.translate(0.8, 0.04, 0).rotateY(a), C.dark); t.add(new THREE.BoxGeometry(0.09, 0.035, 0.14).translate(1.35, 0.04, 0).rotateY(a), C.yellow); }
  }
  // gun turret
  t.setBone(B.gun); t.sphere(0.24, C.dark, [0, 0, 0], [1, 0.8, 1], 14); t.box(0.2, 0.18, 0.4, N, [0, -0.06, -0.12]); for (let k = 0; k < 6; k++) { const a = k * PI / 3; bar(t, [Math.cos(a) * 0.045, -0.06 + Math.sin(a) * 0.045, -0.3], [Math.cos(a) * 0.045, -0.06 + Math.sin(a) * 0.045, -1.0], 0.016, C.steel, 6); } t.cyl(0.075, 0.075, 0.05, C.black, [0, -0.06, -0.92], [PI / 2, 0, 0], 12); t.cyl(0.075, 0.075, 0.05, C.black, [0, -0.06, -0.55], [PI / 2, 0, 0], 12); t.box(0.14, 0.2, 0.3, C.olive, [0.17, -0.02, -0.05]);
  // stick, collective
  t.setBone(B.stick); g.setBone(B.stick); t.cyl(0.035, 0.06, 0.08, C.black, [0, -0.02, 0], [0, 0, 0], 12); bar(t, [0, 0, 0], [0, 0.25, 0.02], 0.013, C.steel, 8); t.box(0.036, 0.12, 0.045, C.black, [0, 0.31, 0.02], [-0.15, 0, 0]); t.box(0.055, 0.04, 0.05, C.dark, [0, 0.38, 0.01], [-0.15, 0, 0]); t.box(0.014, 0.03, 0.02, C.red, [0, 0.35, -0.022]); g.cyl(0.007, 0.007, 0.01, 0xff4a3a, [-0.014, 0.402, 0.012], [0, 0, 0], 8);
  t.setBone(B.coll); g.setBone(B.coll); bar(t, [0, 0, 0], [0, 0.02, -0.36], 0.016, C.steel, 8); bar(t, [0, 0.02, -0.3], [0, 0.025, -0.45], 0.024, C.black, 10); t.box(0.05, 0.045, 0.06, C.dark, [0, 0.03, -0.47]); g.box(0.02, 0.006, 0.02, 0xffb040, [0, 0.055, -0.47]); t.cyl(0.05, 0.05, 0.06, C.black, [0, 0, 0], [0, 0, PI / 2], 12);
  // landing gear
  t.setBone(B.gear); const wheel = (x: number, z: number, rad: number, w: number) => { t.cyl(rad, rad, w, C.black, [x, rad, z], [0, 0, PI / 2], 16); t.cyl(rad * 0.55, rad * 0.55, w + 0.02, C.steel, [x, rad, z], [0, 0, PI / 2], 12); };
  for (const s of [-1, 1]) { wheel(s * 1.2, 1.35, 0.27, 0.2); bar(t, [s * 1.2, 0.27, 1.35], [s * 1.2, 0.85, 1.2], 0.05, C.steel, 8); bar(t, [s * 1.2, 0.3, 1.4], [s * 1.2, 0.8, 1.75], 0.03, C.grey); wheel(s * 0.12, -1.65, 0.2, 0.1); } bar(t, [-0.16, 0.2, -1.65], [0.16, 0.2, -1.65], 0.03, C.steel, 8); bar(t, [0, 0.2, -1.65], [0, 0.9, -1.55], 0.05, C.steel, 8);
  // attitude ball: sky above, ground below
  g.setBone(B.ball); const half = (c: number, a: number) => g.add(new THREE.SphereGeometry(0.063, 24, 8, 0, PI * 2, a, PI / 2), c); half(0x4aa8e8, 0); half(0x9a6234, PI / 2); g.add(new THREE.CylinderGeometry(0.0635, 0.0635, 0.003, 24, 1, true), 0xffffff);
  for (let k = 1; k < 4; k++) for (const s of [-1, 1]) { const a = s * k * 0.262, cr = Math.cos(a) * 0.0638; g.add(new THREE.CylinderGeometry(cr, cr, 0.0014, 6, 1, true, -0.22 - (k % 2 ? 0 : 0.15), 0.44 + (k % 2 ? 0 : 0.3)), 0xffffff, [0, Math.sin(a) * 0.0638, 0]); }
  g.setBone(B.asi); needleGeo(g, 0.058, 0xff5a30); g.setBone(B.alt); needleGeo(g, 0.058, 0xff5a30);

  // ---- transparent: front-face glass (invisible from the pilot seat) + rotor blur discs ----
  const parts: THREE.BufferGeometry[] = [], sp = new THREE.SphereGeometry(1, 22, 14).toNonIndexed(), P = sp.attributes.position, keep: number[] = [];
  for (let i = 0; i < P.count; i += 3) { const zc = (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3 * RZ + CZ; if (zc > -2.56) continue; for (let k = 0; k < 3; k++) keep.push(P.getX(i + k) * RX * 0.985, P.getY(i + k) * RY * 0.985 + CY, P.getZ(i + k) * RZ * 0.985 + CZ); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); gg.computeVertexNormals(); parts.push(rgba(gg, 0x9fd4ea, 0.3, 0));
  for (let i = 0; i < 2; i++) for (let k = 0; k < 10; k++) for (const f of [1, -1]) parts.push(rgba(new THREE.RingGeometry(0.24, 1.42, 4, 1, k * PI / 5, PI / 5).rotateX(f * PI / 2), k % 2 ? 0x2a3040 : 0xdfe6ee, k % 2 ? 0.2 : 0.1, B.disc + i));
  const all = new GB(); all.parts = parts;
  const cen = new THREE.Vector3(0, 2.2, 0.3), R = 8.2; r.mesh(t.build(), toonVC(), cen, R, true); r.mesh(g.build(), glowVC(), cen, R); const mc = r.mesh(all.build(), clearVC(), cen, R); mc.renderOrder = 3;
  const screen = new Screen(0.25, 0.125); screen.mesh.position.set(0, 1.578, -4.008); screen.mesh.rotation.x = DT + 0.3; root.add(screen.mesh);
  return { skin: r, nac, rotor, disc, gun, stick, coll, gear, ball, nAsi, nAlt, screen, tilt: DT + 0.3 };
}

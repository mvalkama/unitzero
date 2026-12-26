import * as THREE from 'three';
import { GB } from '../core/geo';
import { arcShape, bar, C, clearVC, dial, glowVC, letters, loft, needleGeo, pipe, prof, rgba, RigidSkin, Screen, toonVC } from './common';

export const WHEEL_R = 0.42, AXLE = 1.3, TRACK = 0.8;
export const HUB = new THREE.Vector3(-0.4, 1.08, -0.08), HUB_TILT = -0.42, RIM_R = 0.185;
/** order: FL FR RL RR */
export const WHEELS: [number, number][] = [[-TRACK, -AXLE], [TRACK, -AXLE], [-TRACK, AXLE], [TRACK, AXLE]];
const SPD: [number, number, number] = [-0.49, 1.222, -0.36], RPM: [number, number, number] = [-0.31, 1.222, -0.36], DT = -0.42;

export function buildCar(root: THREE.Group) {
  const r = new RigidSkin(root), t = new GB(), g = new GB(), PI = Math.PI;
  r.bone(); const wheels = WHEELS.map(([x, z]) => r.bone([x, WHEEL_R, z]));
  const steer = r.bone([HUB.x, HUB.y, HUB.z]), gun = r.bone([0, 1.2, -1.2]), lever = r.bone([0, 0.8, -0.02]), brake = r.bone([0.1, 0.76, 0.3]), nSpd = r.bone(SPD), nRpm = r.bone(RPM);
  t.setBone(0); g.setBone(0);
  const BODY = C.white, TRIM = C.navy, ACC = C.orange;
  // chassis + underbody
  t.box(0.9, 0.16, 3.9, C.dark, [0, 0.44, 0]); for (const s of [-1, 1]) t.box(0.1, 0.14, 4.0, C.black, [s * 0.42, 0.4, 0]);
  for (const z of [-AXLE, AXLE]) { bar(t, [-0.72, WHEEL_R, z], [0.72, WHEEL_R, z], 0.05, C.grey, 8); t.sphere(0.13, C.steel, [0.1, WHEEL_R, z], [1, 1, 1], 10); for (const s of [-1, 1]) { bar(t, [s * 0.58, 0.42, z + 0.09], [s * 0.5, 0.86, z + 0.13], 0.045, ACC, 8); bar(t, [s * 0.58, 0.42, z + 0.09], [s * 0.53, 0.72, z + 0.12], 0.06, C.steel, 8); bar(t, [s * 0.6, 0.38, z], [s * 0.35, 0.42, z * 0.5], 0.03, C.grey); } }
  // side panels with wheel arches + low door cut
  const a = Math.asin(0.08 / 0.53), dz = Math.cos(a) * 0.53;
  const side = new THREE.Shape(); side.moveTo(-2.02, 0.62); side.lineTo(-2.05, 0.94); side.lineTo(-1.7, 0.99); side.lineTo(-0.62, 1.08); side.lineTo(-0.48, 1.08); side.lineTo(-0.34, 0.86); side.lineTo(0.62, 0.86); side.lineTo(0.82, 1.1); side.lineTo(1.9, 1.08); side.lineTo(2.05, 0.94); side.lineTo(2.0, 0.6);
  side.lineTo(AXLE + dz, 0.5); side.absarc(AXLE, 0.42, 0.53, a, PI - a, false); side.lineTo(-AXLE + dz, 0.5); side.absarc(-AXLE, 0.42, 0.53, a, PI - a, false); side.closePath();
  for (const s of [-1, 1]) {
    prof(t, BODY, side, 0.09, s * 0.79, 0.018, 9);
    for (const z of [-AXLE, AXLE]) { prof(t, TRIM, arcShape(z, 0.42, 0.52, 0.6, -0.12, PI + 0.12), 0.24, s * 0.89, 0.02, 9); prof(t, C.black, arcShape(z, 0.42, 0.5, 0.525, 0, PI), 0.34, s * 0.62, 0, 7); for (let i = 0; i < 6; i++) { const q = 0.25 + i * (PI - 0.5) / 5; t.cyl(0.014, 0.014, 0.02, C.steel, [s * 1.012, 0.42 + Math.sin(q) * 0.56, z + Math.cos(q) * 0.56], [0, 0, PI / 2], 6); } }
    // sill step, door details, stripe
    t.box(0.16, 0.07, 1.45, C.dark, [s * 0.88, 0.46, 0]); for (let i = 0; i < 9; i++) t.box(0.12, 0.012, 0.05, C.steel, [s * 0.89, 0.5, -0.6 + i * 0.15]);
    prof(t, ACC, [[-0.3, 0.62], [-0.23, 0.7], [0.56, 0.7], [0.49, 0.62]], 0.02, s * 0.84, 0.004); prof(t, TRIM, [[-0.33, 0.55], [-0.3, 0.6], [0.48, 0.6], [0.44, 0.55]], 0.02, s * 0.84, 0.004);
    t.box(0.03, 0.03, 0.14, C.black, [s * 0.845, 0.79, 0.4]); t.box(0.012, 0.32, 0.012, C.grey, [s * 0.836, 0.69, -0.36]); t.box(0.012, 0.32, 0.012, C.grey, [s * 0.836, 0.69, 0.62]);
    pipe(t, [[s * 0.79, 0.88, -0.32], [s * 0.79, 0.95, -0.22], [s * 0.79, 0.95, 0.45], [s * 0.79, 0.88, 0.58]], 0.018, C.black);
    // inner door
    t.box(0.03, 0.34, 0.92, C.dark, [s * 0.735, 0.68, 0.14]); t.box(0.05, 0.12, 0.42, C.tan, [s * 0.715, 0.74, 0.12]); t.box(0.05, 0.03, 0.16, C.steel, [s * 0.7, 0.8, -0.15]);
    letters(t, '07', 0.034, TRIM, [s * 0.838, 0.96, 1.0], s * PI / 2); 
    // mudflaps + tail
    t.box(0.26, 0.28, 0.02, C.black, [s * 0.86, 0.36, 1.92], [0.12, 0, 0]);
    t.box(0.2, 0.12, 0.06, C.dark, [s * 0.66, 0.82, 2.04]); g.box(0.09, 0.08, 0.02, 0xff3a2c, [s * 0.7, 0.82, 2.08]); g.box(0.06, 0.08, 0.02, 0xffa030, [s * 0.61, 0.82, 2.08]);
    // headlights
    t.cyl(0.125, 0.125, 0.1, C.black, [s * 0.52, 0.8, -2.06], [PI / 2, 0, 0], 16); t.torus(0.12, 0.018, C.steel, [s * 0.52, 0.8, -2.115], [0, 0, 0], 16); g.cyl(0.1, 0.1, 0.02, 0xfff0c0, [s * 0.52, 0.8, -2.11], [PI / 2, 0, 0], 16); g.box(0.12, 0.04, 0.03, 0xffa030, [s * 0.74, 0.86, -2.045]);
    // mirrors
    pipe(t, [[s * 0.76, 1.1, -0.5], [s * 0.92, 1.2, -0.48], [s * 0.97, 1.26, -0.47]], 0.012, C.black); t.box(0.17, 0.12, 0.045, TRIM, [s * 0.98, 1.3, -0.47], [0, s * -0.18, 0]); g.box(0.14, 0.092, 0.004, C.sky, [s * 0.976, 1.3, -0.445], [0, s * -0.18, 0]); g.box(0.14, 0.03, 0.005, 0x7a8890, [s * 0.976, 1.27, -0.4445], [0, s * -0.18, 0]);
  }
  // front clip: engine bay, hood, grille, bumper, winch
  t.box(0.98, 0.42, 1.36, C.dark, [0, 0.72, -1.3]);
  loft(t, [{ z: -2.06, h: [[0.76, 0.9], [0.76, 0.95], [0.4, 0.97], [0.36, 0.99]] }, { z: -1.6, h: [[0.76, 0.92], [0.76, 1.0], [0.42, 1.03], [0.36, 1.07]] }, { z: -0.58, h: [[0.76, 0.98], [0.76, 1.09], [0.44, 1.12], [0.36, 1.17]] }], (_s, k) => k === 3 ? BODY : k === 2 ? TRIM : k < 0 ? C.dark : BODY, [BODY, C.dark]);
  t.box(0.2, 0.012, 1.42, ACC, [0.2, 1.093, -1.32], [0.075, 0, 0]);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) t.box(0.16, 0.014, 0.03, C.black, [s * 0.58, 1.07 + i * 0.006, -1.05 + i * 0.08], [0.09, 0, s * -0.09]);
  for (const s of [-1, 1]) { t.box(0.035, 0.03, 0.1, C.black, [s * 0.7, 1.03, -1.6]); }
  t.box(0.8, 0.26, 0.05, C.black, [0, 0.77, -2.04]); for (let i = 0; i < 7; i++) t.box(0.035, 0.24, 0.05, BODY, [-0.33 + i * 0.11, 0.77, -2.065]);
  prof(t, TRIM, [[-2.24, 0.5], [-2.27, 0.64], [-2.06, 0.66], [-2.0, 0.46]], 1.62, 0, 0.02); t.box(0.42, 0.13, 0.1, C.black, [0, 0.58, -2.27]); bar(t, [-0.16, 0.58, -2.31], [0.16, 0.58, -2.31], 0.045, C.steel, 10); t.torus(0.04, 0.012, C.yellow, [0.12, 0.5, -2.33], [0, 0, 0], 10);
  for (const s of [-1, 1]) t.torus(0.05, 0.015, C.red, [s * 0.55, 0.56, -2.27], [0, PI / 2, 0], 10);
  pipe(t, [[-0.42, 0.62, -2.2], [-0.38, 0.99, -2.17], [0.38, 0.99, -2.17], [0.42, 0.62, -2.2]], 0.024, C.black, 8); prof(t, C.steel, [[-2.2, 0.47], [-1.9, 0.33], [-1.88, 0.35], [-2.18, 0.5]], 0.8, 0, 0.004);
  // light pods on bull bar
  for (const s of [-1, 1]) { t.cyl(0.075, 0.06, 0.07, C.black, [s * 0.2, 1.06, -2.17], [-PI / 2, 0, 0], 12); g.cyl(0.062, 0.062, 0.01, 0xffe08a, [s * 0.2, 1.06, -2.208], [PI / 2, 0, 0], 12); }
  // snorkel
  pipe(t, [[0.8, 0.98, -0.8], [0.84, 1.08, -0.72], [0.76, 1.62, -0.42]], 0.034, C.black, 8); t.box(0.09, 0.1, 0.11, C.black, [0.76, 1.66, -0.42]);
  // tub: floor, firewall, tunnel
  t.box(1.46, 0.05, 1.8, C.dark, [0, 0.52, 0.28]); for (const s of [-1, 1]) for (let i = 0; i < 8; i++) t.box(0.46, 0.012, 0.02, C.grey, [s * 0.4, 0.55, -0.45 + i * 0.09]);
  t.box(1.46, 0.5, 0.04, C.dark, [0, 0.8, -0.6]); prof(t, C.grey, [[-0.58, 0.54], [-0.58, 0.8], [-0.2, 0.76], [0.6, 0.72], [0.75, 0.54]], 0.2, 0, 0.015);
  for (let i = 0; i < 3; i++) { const x = -0.52 + i * 0.12; bar(t, [x, 0.78, -0.55], [x, 0.66, -0.4], 0.01, C.steel); t.box(i ? 0.065 : 0.07, 0.09, 0.02, C.black, [x, 0.65, -0.39], [-0.5, 0, 0]); }
  // dash
  prof(t, C.dark, [[-0.6, 0.94], [-0.6, 1.13], [-0.5, 1.16], [-0.35, 1.13], [-0.27, 1.04], [-0.29, 0.95], [-0.4, 0.9]], 1.48, 0, 0.02);
  prof(t, C.tan, [[-0.345, 1.137], [-0.262, 1.045], [-0.25, 1.05], [-0.335, 1.15]], 1.47, 0, 0.004);
  prof(t, C.black, [[-0.46, 1.1], [-0.48, 1.34], [-0.31, 1.352], [-0.28, 1.333], [-0.41, 1.322], [-0.38, 1.09]], 0.46, SPD[0] + 0.09, 0.012); // gauge hood
  t.box(0.42, 0.21, 0.05, C.black, [SPD[0] + 0.09, 1.222, -0.4], [DT, 0, 0]);
  dial(t, g, 0.072, SPD, DT, 0xffe9b0, 16, 14); dial(t, g, 0.072, RPM, DT, 0xffe9b0, 10, 8);
  for (let i = 0; i < 3; i++) g.box(0.012, 0.012, 0.004, [0x55ff88, 0xffb040, 0xff4a3a][i], [-0.4, 1.16 + i * 0.03, -0.365 - i * 0.012], [DT, 0, 0]);
  // centre stack: screen frame, switches, vents
  t.box(0.32, 0.18, 0.05, C.black, [0.02, 1.2, -0.38], [-0.3, 0, 0]);
  for (let i = 0; i < 6; i++) { t.box(0.034, 0.012, 0.04, C.black, [-0.11 + i * 0.052, 1.075, -0.29], [0.7, 0, 0]); t.cyl(0.006, 0.006, 0.035, C.steel, [-0.11 + i * 0.052, 1.09, -0.27], [i % 2 ? 0.3 : 1.2, 0, 0], 6); g.box(0.01, 0.01, 0.004, i % 3 ? 0x55ff88 : 0xffb040, [-0.11 + i * 0.052, 1.055, -0.257], [-0.8, 0, 0]); }
  t.box(0.24, 0.1, 0.03, C.grey, [0.02, 0.985, -0.275], [0.15, 0, 0]); for (const s of [-1, 1]) t.cyl(0.02, 0.02, 0.03, C.black, [0.02 + s * 0.09, 0.985, -0.25], [PI / 2, 0, 0], 12); g.box(0.1, 0.03, 0.004, 0x3ff0c0, [0.02, 0.99, -0.258], [0.15, 0, 0]);
  pipe(t, [[0.32, 1.17, -0.34], [0.32, 1.2, -0.27], [0.62, 1.2, -0.27], [0.62, 1.17, -0.34]], 0.014, C.yellow, 8); t.box(0.34, 0.13, 0.012, C.grey, [0.48, 1.0, -0.283], [0.15, 0, 0]); t.box(0.08, 0.02, 0.02, C.steel, [0.48, 1.03, -0.275]);
  letters(t, 'V7', 0.012, C.orange, [0.6, 0.97, -0.272], 0);
  // steering column
  bar(t, [HUB.x, HUB.y - 0.012, HUB.z - 0.03], [HUB.x, 0.96, -0.4], 0.028, C.black, 8); bar(t, [HUB.x - 0.13, HUB.y - 0.01, HUB.z - 0.07], [HUB.x + 0.13, HUB.y - 0.01, HUB.z - 0.07], 0.008, C.black);
  // windscreen frame
  const wf = (x: number, u: number): [number, number, number] => [x, 1.12 + u * 0.52, -0.54 + u * 0.2];
  for (const s of [-1, 1]) { bar(t, wf(s * 0.72, 0), wf(s * 0.66, 1), 0.022, TRIM, 8); t.box(0.06, 0.06, 0.08, C.black, [s * 0.72, 1.12, -0.53]); }
  bar(t, wf(-0.66, 1), wf(0.66, 1), 0.022, TRIM, 8); bar(t, wf(-0.72, 0.02), wf(0.72, 0.02), 0.02, TRIM, 8);
  for (const s of [-1, 1]) { bar(t, [s * 0.3, 1.15, -0.56], [s * 0.3 - 0.26, 1.24, -0.52], 0.006, C.black, 5); }
  t.box(0.2, 0.055, 0.03, C.black, [0, 1.585, -0.33]); g.box(0.18, 0.04, 0.004, C.sky, [0, 1.585, -0.313]); g.box(0.18, 0.012, 0.005, 0x7a8890, [0, 1.571, -0.3125]);
  // seats
  for (const x of [-0.4, 0.4]) {
    const c = x < 0 ? C.seat : C.seat; t.box(0.44, 0.1, 0.46, c, [x, 0.7, 0.42], [0.1, 0, 0]); t.box(0.3, 0.1, 0.4, C.tan, [x, 0.715, 0.42], [0.1, 0, 0]); for (const s of [-1, 1]) { t.taper(0.08, 0.12, 0.44, 0.6, 1, c, [x + s * 0.2, 0.76, 0.42], [0.1, 0, 0]); t.taper(0.07, 0.56, 0.14, 0.8, 0.7, c, [x + s * 0.19, 1.02, 0.66], [0.22, 0, 0]); bar(t, [x + s * 0.07, 1.32, 0.735], [x + s * 0.09, 0.8, 0.6], 0.016, C.red, 4); t.box(0.05, 0.16, 0.4, C.black, [x + s * 0.15, 0.6, 0.42]); }
    t.box(0.4, 0.66, 0.09, c, [x, 1.05, 0.7], [0.22, 0, 0]); t.box(0.26, 0.56, 0.09, C.tan, [x, 1.05, 0.685], [0.22, 0, 0]); t.taper(0.24, 0.16, 0.09, 0.8, 0.8, c, [x, 1.42, 0.79], [0.22, 0, 0]);
  }
  // roll cage
  const TUBE = C.black; pipe(t, [[-0.7, 0.9, 0.95], [-0.68, 1.66, 0.98], [-0.56, 1.78, 0.98], [0.56, 1.78, 0.98], [0.68, 1.66, 0.98], [0.7, 0.9, 0.95]], 0.03, TUBE, 8);
  for (const s of [-1, 1]) { bar(t, [s * 0.62, 1.7, 0.99], [s * 0.7, 1.06, 1.8], 0.026, TUBE, 8); t.box(0.1, 0.03, 0.12, C.steel, [s * 0.7, 1.08, 1.8]); } bar(t, [-0.66, 1.62, 0.98], [0.66, 1.1, 0.96], 0.02, TUBE, 8); bar(t, [-0.69, 1.4, 0.98], [0.69, 1.4, 0.98], 0.02, TUBE, 8);
  for (let i = 0; i < 4; i++) { const x = -0.42 + i * 0.28; t.cyl(0.085, 0.06, 0.08, i % 2 ? TRIM : C.black, [x, 1.88, 0.95], [-PI / 2, 0, 0], 14); g.cyl(0.07, 0.07, 0.012, 0xfff2c8, [x, 1.88, 0.906], [PI / 2, 0, 0], 14); }
  // cargo deck
  t.box(1.5, 0.05, 0.95, C.dark, [0, 0.86, 1.5]); t.box(1.5, 0.36, 0.05, BODY, [0, 0.9, 2.0]); t.box(1.5, 0.3, 0.04, C.dark, [0, 0.72, 1.02]); t.box(0.7, 0.05, 0.02, ACC, [0, 0.98, 2.03]);
  t.box(0.5, 0.26, 0.34, C.olive, [0.42, 1.02, 1.32]); for (const z of [1.2, 1.44]) t.box(0.52, 0.275, 0.03, C.grey, [0.42, 1.02, z]); t.box(0.14, 0.04, 0.03, C.black, [0.42, 1.1, 1.14]);
  for (const x of [-0.6, -0.42]) { t.box(0.15, 0.36, 0.3, x < -0.5 ? C.red : C.olive, [x, 1.07, 1.3]); t.box(0.02, 0.3, 0.24, C.dark, [x, 1.07, 1.3]); t.cyl(0.025, 0.025, 0.05, C.black, [x, 1.27, 1.2], [0.4, 0, 0], 8); bar(t, [x, 1.29, 1.28], [x, 1.29, 1.42], 0.014, C.black); }
  t.cyl(0.13, 0.13, 0.7, C.tan, [0, 1.02, 1.72], [0, 0, PI / 2], 12); for (const x of [-0.22, 0.22]) t.cyl(0.135, 0.135, 0.03, C.black, [x, 1.02, 1.72], [0, 0, PI / 2], 12);
  t.cyl(0.05, 0.05, 0.3, C.red, [0.12, 0.72, 0.2], [0.2, 0, 0], 10); t.cyl(0.02, 0.03, 0.05, C.black, [0.12, 0.88, 0.23], [0.2, 0, 0], 8);
  // bumper rear + tow
  prof(t, TRIM, [[2.02, 0.48], [2.02, 0.62], [2.18, 0.6], [2.16, 0.48]], 1.6, 0, 0.02); t.torus(0.05, 0.016, C.red, [0.3, 0.52, 2.2], [0, PI / 2, 0], 10); bar(t, [-0.5, 0.36, 1.3], [-0.5, 0.36, 2.12], 0.035, C.steel, 8);
  bar(t, [0.66, 1.05, 1.95], [0.7, 2.5, 2.1], 0.008, C.black, 5); t.box(0.012, 0.16, 0.26, ACC, [0.7, 2.4, 2.22]);
  tyre(t, 0, [0, 0.86, 2.18], true);
  // hood gun mount
  t.cyl(0.13, 0.17, 0.05, C.black, [0, 1.13, -1.2], [0.08, 0, 0], 14); t.cyl(0.05, 0.06, 0.08, C.steel, [0, 1.165, -1.2], [0, 0, 0], 10);

  // --- moving parts, bone local ---
  for (let i = 0; i < 4; i++) { t.setBone(1 + i); tyre(t, WHEELS[i][0] < 0 ? -1 : 1, [0, 0, 0]); }
  t.setBone(5); g.setBone(5);
  t.add(new THREE.TorusGeometry(RIM_R, 0.017, 7, 28), C.black); for (const q of [0, PI, -PI / 2]) t.add(new THREE.BoxGeometry(0.15, 0.034, 0.01).translate(0.095, 0, 0).rotateZ(q), C.steel, [0, 0, -0.012]);
  t.cyl(0.048, 0.055, 0.03, C.dark, [0, 0, -0.005], [PI / 2, 0, 0], 16); t.cyl(0.03, 0.03, 0.01, ACC, [0, 0, 0.014], [PI / 2, 0, 0], 12); t.add(new THREE.BoxGeometry(0.03, 0.042, 0.042), ACC, [0, RIM_R, 0]); for (const s of [-1, 1]) g.box(0.012, 0.012, 0.006, s < 0 ? 0xff4a3a : 0x55ff88, [s * 0.075, 0, -0.004]);
  t.setBone(6); t.box(0.2, 0.09, 0.3, TRIM, [0, 0.05, 0.02]); t.box(0.08, 0.14, 0.12, C.black, [0, 0.0, 0]);
  for (const s of [-1, 1]) { t.box(0.065, 0.085, 0.42, C.black, [s * 0.075, 0.09, -0.08]); bar(t, [s * 0.075, 0.095, -0.28], [s * 0.075, 0.095, -0.78], 0.024, C.grey, 8); bar(t, [s * 0.075, 0.095, -0.74], [s * 0.075, 0.095, -0.86], 0.034, C.black, 8); for (let i = 0; i < 4; i++) t.cyl(0.031, 0.031, 0.015, C.steel, [s * 0.075, 0.095, -0.38 - i * 0.08], [PI / 2, 0, 0], 8); t.box(0.1, 0.15, 0.18, C.olive, [s * 0.17, 0.06, 0.04]); }
  t.setBone(7); bar(t, [0, -0.06, 0], [0, 0.2, 0.03], 0.012, C.steel, 8); t.sphere(0.032, ACC, [0, 0.22, 0.033], [1, 1.1, 1], 12); t.cyl(0.03, 0.07, 0.07, C.black, [0, -0.02, 0], [0, 0, 0], 10);
  t.setBone(8); bar(t, [0, 0, 0.1], [0, 0.03, -0.12], 0.014, C.black, 8); t.cyl(0.01, 0.01, 0.02, C.red, [0, 0.033, -0.135], [PI / 2, 0, 0], 8);
  g.setBone(9); needleGeo(g, 0.072, 0xff5a30); g.setBone(10); needleGeo(g, 0.072, 0xff5a30);

  const cen = new THREE.Vector3(0, 1, 0); r.mesh(t.build(), toonVC(), cen, 2.9, true); r.mesh(g.build(), glowVC(), cen, 2.9);
  // single sided windscreen: only seen from outside
  const gl = new THREE.BufferGeometry(), w = [wf(-0.71, 0.04), wf(0.71, 0.04), wf(0.65, 0.97), wf(-0.65, 0.97)]; gl.setAttribute('position', new THREE.Float32BufferAttribute([...w[0], ...w[2], ...w[1], ...w[0], ...w[3], ...w[2]], 3)); gl.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
  r.mesh(rgba(gl, 0xbfe6f5, 0.28, 0), clearVC(), cen, 2.9);
  const screen = new Screen(0.28, 0.14); screen.mesh.position.set(0.02, 1.206, -0.352); screen.mesh.rotation.x = -0.3; root.add(screen.mesh);
  return { skin: r, wheels, steer, gun, lever, brake, nSpd, nRpm, screen, gaugeTilt: DT };
}
/** side -1/1: which way the rim faces, 0 = rear mounted spare (axis Z) */
function tyre(t: GB, side: number, p: [number, number, number], spare = false) {
  const m = new THREE.Matrix4(); if (spare) m.makeRotationY(-Math.PI / 2); const s = side || 1, k = spare ? 0.86 : 1;
  const put = (g: THREE.BufferGeometry, c: number) => t.add(g.applyMatrix4(m), c, p, [0, 0, 0], [k, k, k]);
  const R = WHEEL_R, W = 0.3, seg = 16;
  const pts = [[0.24, -W / 2], [0.36, -W / 2], [R - 0.022, -W / 2 + 0.05], [R - 0.018, W / 2 - 0.05], [0.36, W / 2], [0.24, W / 2]].map(q => new THREE.Vector2(q[0], q[1]));
  put(new THREE.LatheGeometry(pts, seg).rotateZ(-Math.PI / 2), C.black);
  for (let i = 0; i < seg; i++) for (const q of [-1, 1]) put(new THREE.BoxGeometry(0.13, 0.03, 0.062).rotateY(q * 0.3).translate(q * 0.075, R - 0.014, 0).rotateX((i + (q > 0 ? 0.5 : 0)) * Math.PI * 2 / seg), C.dark);
  put(new THREE.CylinderGeometry(0.25, 0.25, 0.2, 18, 1, true).rotateZ(Math.PI / 2), C.steel); put(new THREE.CircleGeometry(0.25, 18).rotateY(s * Math.PI / 2).translate(s * 0.05, 0, 0), C.dark); put(new THREE.CircleGeometry(0.25, 18).rotateY(-s * Math.PI / 2).translate(-s * 0.06, 0, 0), C.dark);
  put(new THREE.TorusGeometry(0.245, 0.018, 5, 18).rotateY(Math.PI / 2).translate(s * 0.13, 0, 0), C.orange);
  for (let i = 0; i < 6; i++) put(new THREE.BoxGeometry(0.05, 0.2, 0.06).translate(s * 0.085, 0.13, 0).rotateX(i * Math.PI / 3), C.white);
  put(new THREE.CylinderGeometry(0.06, 0.075, 0.1, 10).rotateZ(-s * Math.PI / 2).translate(s * 0.1, 0, 0), C.steel);
}

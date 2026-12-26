import * as THREE from 'three';
import { GB } from '../core/geo';
import { glow } from './kit';
const WHITE = 0xe9ecf2, NAVY = 0x27365f, DARK = 0x23262e, GREY = 0x525b6c, STEEL = 0x8b95a6, RED = 0xd8372f, YEL = 0xf2b632, CYAN = 0x49d8ff, OLIVE = 0x5b6448;
const HP = Math.PI / 2;

/** Origin = centre of the pistol grip, forward -Z. Bones: 0 body, 1 magazine, 2 bolt, 3 trigger */
export const RIFLE = {
  muzzle: new THREE.Vector3(0, 0.078, -0.585), sight: new THREE.Vector3(0, 0.163, -0.06), fore: new THREE.Vector3(0, -0.012, -0.315),
  mag: new THREE.Vector3(0, -0.02, -0.115), bolt: new THREE.Vector3(0.038, 0.098, 0.005), eject: new THREE.Vector3(0.035, 0.09, -0.06), panel: new THREE.Vector3(0, 0.127, 0.045),
};
export function rifleGeometry() {
  const g = new GB(); g.setBone(0);
  // pistol grip
  g.taper(0.031, 0.105, 0.045, 1, 0.92, DARK, [0, -0.005, 0.008], [-0.2, 0, 0]); g.box(0.033, 0.01, 0.05, GREY, [0, -0.058, 0.02], [-0.2, 0, 0]);
  for (let i = 0; i < 4; i++) g.box(0.033, 0.004, 0.035, GREY, [0, 0.018 - i * 0.017, 0.004 + i * 0.0035], [-0.2, 0, 0]);
  // trigger guard
  g.box(0.012, 0.005, 0.075, DARK, [0, 0.006, -0.05]); g.box(0.012, 0.035, 0.006, DARK, [0, 0.022, -0.087]);
  // receiver
  g.box(0.046, 0.05, 0.36, GREY, [0, 0.066, -0.04]); g.taper(0.056, 0.036, 0.3, 0.72, 0.96, WHITE, [0, 0.094, -0.05]);
  g.box(0.058, 0.022, 0.13, WHITE, [0, 0.062, -0.13]); g.box(0.059, 0.007, 0.13, NAVY, [0, 0.051, -0.13]);
  g.box(0.06, 0.012, 0.02, RED, [0, 0.066, -0.075]);
  g.box(0.004, 0.018, 0.07, 0x0f1116, [0.0245, 0.094, -0.05], [0, 0, 0.42]); // ejection port
  g.box(0.058, 0.03, 0.05, NAVY, [0, 0.072, 0.085]); for (let i = 0; i < 3; i++) g.box(0.0595, 0.018, 0.004, DARK, [0, 0.074, 0.075 + i * 0.011]);
  g.cyl(0.006, 0.006, 0.062, STEEL, [0, 0.05, 0.03], [0, 0, HP], 6); g.cyl(0.005, 0.005, 0.0605, STEEL, [0, 0.062, -0.18], [0, 0, HP], 6);
  // mag well
  g.taper(0.05, 0.05, 0.085, 1, 1, NAVY, [0, 0.03, -0.115]); g.box(0.052, 0.006, 0.088, YEL, [0, 0.012, -0.115]);
  // stock
  g.box(0.026, 0.028, 0.11, GREY, [0, 0.082, 0.185]); for (let i = 0; i < 3; i++) g.box(0.03, 0.032, 0.008, DARK, [0, 0.082, 0.155 + i * 0.02]); g.taper(0.04, 0.085, 0.13, 0.9, 0.72, WHITE, [0, 0.055, 0.245], [0, 0, 0], 0, 0.012);
  g.box(0.042, 0.02, 0.08, NAVY, [0, 0.075, 0.245]); g.box(0.044, 0.118, 0.018, DARK, [0, 0.05, 0.313]); g.taper(0.036, 0.014, 0.1, 0.7, 0.9, NAVY, [0, 0.104, 0.24]); g.box(0.012, 0.004, 0.06, YEL, [0, 0.112, 0.24]);
  // top rail
  g.box(0.022, 0.008, 0.34, GREY, [0, 0.116, -0.16]); for (let i = 0; i < 13; i++) g.box(0.026, 0.006, 0.011, DARK, [0, 0.121, -0.02 - i * 0.025]);
  // handguard: angular shroud, vents, barrel
  g.taper(0.056, 0.062, 0.24, 0.78, 0.97, WHITE, [0, 0.082, -0.335]); g.box(0.048, 0.014, 0.23, DARK, [0, 0.047, -0.335]);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) g.box(0.004, 0.013, 0.032, 0x15171d, [s * 0.0258, 0.082, -0.26 - i * 0.047], [0, 0, s * 0.2]);
  g.box(0.058, 0.01, 0.05, NAVY, [0, 0.06, -0.432]);
  g.cyl(0.0115, 0.0115, 0.13, GREY, [0, 0.078, -0.49], [HP, 0, 0], 8); g.cyl(0.0185, 0.0185, 0.062, DARK, [0, 0.078, -0.55], [HP, 0, 0], 8);
  g.box(0.041, 0.006, 0.011, STEEL, [0, 0.078, -0.535]); g.box(0.041, 0.006, 0.011, STEEL, [0, 0.078, -0.56]); g.cyl(0.008, 0.008, 0.002, 0x050505, [0, 0.078, -0.582], [HP, 0, 0], 8);
  // laser box
  g.box(0.018, 0.02, 0.06, DARK, [0.034, 0.075, -0.41]); glow(g.box(0.007, 0.007, 0.002, 0xff3020, [0.034, 0.075, -0.441]), 3);
  // vertical foregrip
  g.taper(0.026, 0.085, 0.034, 1.1, 1.15, DARK, [0, -0.005, -0.315], [0.12, 0, 0]); g.box(0.034, 0.012, 0.052, NAVY, [0, 0.038, -0.318]); g.box(0.03, 0.008, 0.038, GREY, [0, -0.05, -0.31], [0.12, 0, 0]);
  // holo sight: hooded frame
  const [, sy, sz] = RIFLE.sight.toArray();
  g.box(0.034, 0.014, 0.075, DARK, [0, 0.128, sz + 0.006]); g.box(0.05, 0.006, 0.05, NAVY, [0, sy - 0.026, sz + 0.004]);
  for (const s of [-1, 1]) g.taper(0.0045, 0.05, 0.04, 1, 0.7, WHITE, [s * 0.0265, sy - 0.001, sz]);
  g.box(0.057, 0.005, 0.03, WHITE, [0, sy + 0.0255, sz]); g.box(0.03, 0.003, 0.018, RED, [0, sy + 0.029, sz]);
  // ammo display bezel
  const [, py, pz] = RIFLE.panel.toArray(); g.box(0.048, 0.029, 0.014, DARK, [0, py, pz - 0.008], [-0.5, 0, 0]);
  // glowing charge strips
  for (const s of [-1, 1]) glow(g.box(0.003, 0.0045, 0.1, CYAN, [s * 0.0295, 0.0735, -0.13]), 2.2);
  g.setBone(1);
  const [, my, mz] = RIFLE.mag.toArray(); g.taper(0.034, 0.105, 0.066, 1, 1, GREY, [0, my - 0.012, mz], [0.13, 0, 0]);
  g.box(0.037, 0.014, 0.07, NAVY, [0, my - 0.062, mz - 0.007], [0.13, 0, 0]); g.box(0.0355, 0.05, 0.008, YEL, [0, my - 0.02, mz + 0.012], [0.13, 0, 0]);
  g.setBone(2); g.box(0.03, 0.009, 0.013, STEEL, RIFLE.bolt.toArray() as any); g.sphere(0.0085, DARK, [0.055, 0.098, 0.005], [1, 1, 1], 7);
  g.setBone(3); g.box(0.007, 0.028, 0.008, YEL, [0, 0.024, -0.042], [0.25, 0, 0]);
  return g.build();
}
/** Bones: 0 body, 1 warhead, 2 (unused), 3 trigger */
export const LAUNCHER = {
  muzzle: new THREE.Vector3(0, 0.115, -0.58), sight: new THREE.Vector3(-0.115, 0.185, -0.1), fore: new THREE.Vector3(0, -0.012, -0.27), panel: new THREE.Vector3(-0.115, 0.135, -0.02),
  mag: new THREE.Vector3(0, 0.115, -0.44), bolt: new THREE.Vector3(), eject: new THREE.Vector3(),
};
export function launcherGeometry() {
  const g = new GB(), y = 0.115; g.setBone(0);
  g.taper(0.031, 0.105, 0.045, 1, 0.92, DARK, [0, -0.005, 0.008], [-0.2, 0, 0]); g.box(0.012, 0.005, 0.075, DARK, [0, 0.006, -0.05]); g.box(0.012, 0.04, 0.006, DARK, [0, 0.022, -0.087]);
  g.box(0.04, 0.03, 0.17, DARK, [0, 0.052, -0.02]);
  g.cyl(0.058, 0.058, 0.92, OLIVE, [0, y, -0.02], [HP, 0, 0], 12); g.cyl(0.066, 0.066, 0.12, NAVY, [0, y, -0.4], [HP, 0, 0], 12);
  g.cyl(0.069, 0.062, 0.03, DARK, [0, y, -0.47], [-HP, 0, 0], 12); g.cyl(0.068, 0.068, 0.02, YEL, [0, y, -0.325], [HP, 0, 0], 12);
  g.cyl(0.064, 0.064, 0.25, WHITE, [0, y, 0.02], [HP, 0, 0], 12); g.cyl(0.0655, 0.0655, 0.018, RED, [0, y, 0.1], [HP, 0, 0], 12);
  g.cyl(0.088, 0.06, 0.13, DARK, [0, y, 0.49], [HP, 0, 0], 12); g.cyl(0.07, 0.07, 0.002, 0x08080a, [0, y, 0.556], [HP, 0, 0], 12); g.cyl(0.066, 0.066, 0.04, NAVY, [0, y, 0.36], [HP, 0, 0], 12);
  g.taper(0.05, 0.05, 0.15, 1.1, 1, DARK, [0, 0.045, 0.24]); // shoulder pad
  g.taper(0.026, 0.085, 0.034, 1.1, 1.15, DARK, [0, -0.005, -0.27], [0.12, 0, 0]); g.box(0.034, 0.03, 0.052, NAVY, [0, 0.045, -0.272]);
  const [sx, sy, sz] = LAUNCHER.sight.toArray();
  g.box(0.05, 0.018, 0.08, DARK, [-0.075, y + 0.01, -0.05]); g.box(0.05, 0.075, 0.09, DARK, [sx, sy - 0.07, -0.06]); g.box(0.052, 0.02, 0.092, NAVY, [sx, sy - 0.075, -0.06]);
  for (const s of [-1, 1]) g.box(0.0045, 0.054, 0.05, WHITE, [sx + s * 0.0265, sy, sz]); g.box(0.057, 0.005, 0.05, WHITE, [sx, sy + 0.0265, sz]); g.box(0.057, 0.005, 0.05, DARK, [sx, sy - 0.0265, sz]);
  const [px, py, pz] = LAUNCHER.panel.toArray(); g.box(0.048, 0.029, 0.014, DARK, [px, py, pz - 0.008], [-0.5, 0, 0]);
  glow(g.box(0.012, 0.004, 0.1, 0xffa030, [0, y + 0.0645, 0.02]), 2.2);
  g.setBone(1); g.cyl(0.038, 0.047, 0.07, GREY, [0, y, -0.46], [-HP, 0, 0], 10); g.cyl(0.004, 0.038, 0.085, RED, [0, y, -0.535], [-HP, 0, 0], 10); g.cyl(0.0475, 0.0475, 0.012, YEL, [0, y, -0.475], [HP, 0, 0], 10);
  g.setBone(3); g.box(0.007, 0.028, 0.008, YEL, [0, 0.024, -0.042], [0.25, 0, 0]);
  return g.build();
}
export function grenadeGeometry() {
  const g = new GB(); g.cyl(0.03, 0.03, 0.05, OLIVE, [0, 0, 0], [0, 0, 0], 10); g.cyl(0.022, 0.03, 0.016, GREY, [0, 0.033, 0], [0, 0, 0], 10); g.cyl(0.03, 0.022, 0.014, GREY, [0, -0.032, 0], [0, 0, 0], 10);
  g.cyl(0.011, 0.014, 0.024, DARK, [0, 0.052, 0], [0, 0, 0], 8); g.box(0.012, 0.06, 0.006, STEEL, [0.03, 0.03, 0], [0, 0, 0.12]); g.torus(0.013, 0.0025, YEL, [-0.018, 0.058, 0], [0, HP, 0], 10);
  glow(g.cyl(0.0312, 0.0312, 0.008, 0x60ff70, [0, 0.004, 0], [0, 0, 0], 10), 2.5); return g.build();
}
export function crateGeometry() {
  const g = new GB(); g.box(1.1, 0.5, 0.65, OLIVE, [0, 0.29, 0]); g.taper(1.16, 0.16, 0.71, 0.92, 0.86, 0x6d7756, [0, 0.62, 0]);
  for (const x of [-0.42, 0.42]) { g.box(0.09, 0.66, 0.73, NAVY, [x, 0.36, 0]); g.box(0.16, 0.05, 0.7, DARK, [x, 0.025, 0]); }
  for (const s of [-1, 1]) { g.box(0.26, 0.06, 0.02, DARK, [0, 0.44, s * 0.335]); g.box(0.42, 0.18, 0.012, WHITE, [0, 0.26, s * 0.329]); g.box(0.3, 0.03, 0.016, RED, [0, 0.29, s * 0.331]); g.box(0.3, 0.03, 0.016, RED, [0, 0.23, s * 0.331]); }
  glow(g.box(0.5, 0.02, 0.06, 0x40ff90, [0, 0.703, 0]), 2.5); glow(g.box(0.06, 0.02, 0.36, 0x40ff90, [0, 0.703, 0]), 2.5);
  for (const x of [-0.42, 0.42]) glow(g.box(0.05, 0.05, 0.016, 0x40ff90, [x, 0.52, 0.366]), 2.5);
  return g.build();
}

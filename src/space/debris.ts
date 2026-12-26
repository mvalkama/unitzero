import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GB } from '../core/geo';
import { toonVC, glowVC } from '../core/materials';
import { rng } from '../core/rng';
import type { Solids } from './solids';
import { loft, greeble } from './parts';
const M4 = THREE.Matrix4, V = THREE.Vector3;
/** Broken habitat ring, dead ships, asteroids and drifting plates between the two capital ships. */
export class Debris {
  group = new THREE.Group(); private plates: THREE.InstancedMesh; private pl: { p: THREE.Vector3; q: THREE.Quaternion; ax: THREE.Vector3; w: number; s: THREE.Vector3 }[] = []; private i0 = 0;
  constructor(sol: Solids, avoid: (p: THREE.Vector3, r: number) => boolean) {
    const R = rng(77), parts: THREE.BufferGeometry[] = [], glow = new GB();
    const place = (g: GB, m: THREE.Matrix4) => { const q = g.build(); q.applyMatrix4(m); parts.push(q); };
    // ---- ring station
    const C = new V(120, 40, 90), RQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(.16, -.42, .1)), RM = new M4().compose(C, RQ, new V(1, 1, 1)), RAD = 225, N = 34, g = new GB(), v = new V();
    const W = 0xc9ccd2, G1 = 0x8d95a5, DK = 0x3c4356, RU = 0x8a4a36, YE = 0xd9a13a;
    for (let i = 0; i < 27; i++) {
      if (i === 19 || i === 24) continue; const a = -.55 + i / N * Math.PI * 2, hurt = i > 17 || i < 2, m = new M4().makeRotationZ(a).multiply(new M4().makeTranslation(RAD, 0, 0)), L = 2 * Math.PI * RAD / N - 2.5, k = new GB();
      const w = 17, off = hurt ? (R() - .5) * 5 : 0; // local: x radial, y tangential, z axial
      loft(k, [{ z: -26, w: w * .7, t: L / 2, b: -L / 2, c: 2 }, { z: -20, w, t: L / 2, b: -L / 2, c: 2 }, { z: 20, w, t: L / 2, b: -L / 2, c: 2 }, { z: 26, w: w * .7, t: L / 2, b: -L / 2, c: 2 }], [DK, DK, i % 4 === 0 ? 0xb8463a : i % 2 ? W : 0xb7bcc6, DK, DK, G1]);
      for (const y of [-L / 2 + 3, L / 2 - 3]) k.box(w * 2 + 3, 2.4, 43, G1, [0, y, 0]); k.box(1.2, L * .5, 30, 0x24344f, [-w - .4, 0, 0]); k.box(1.6, 1.5, 32, W, [-w - .6, 0, 0]);
      greeble(k, R, 5, 0, 1, w, [-L / 2 + 4, L / 2 - 8], [-17, 17], [2, 7], [.8, 3], [G1, W, DK, YE]); greeble(k, R, 3, 2, 1, 26, [-8, 8], [-L / 2 + 5, L / 2 - 5], [2, 6], [.8, 2.5], [G1, DK]);
      if (hurt) for (let j = 0; j < 7; j++) k.box(1, L * (.35 + R() * .8), 1, R() < .5 ? RU : DK, [(R() - .5) * 30, (R() < .5 ? -1 : 1) * L * .55, (R() - .5) * 44], [(R() - .5) * .9, 0, (R() - .5) * .9]);
      m.multiply(new M4().compose(new V(off, 0, off), new THREE.Quaternion().setFromEuler(new THREE.Euler(hurt ? (R() - .5) * .22 : 0, 0, hurt ? (R() - .5) * .16 : 0)), new V(1, 1, 1))); place(k, new M4().multiplyMatrices(RM, m));
      if (i % 3 === 0 && i > 2 && i < 17) for (const z of [-12, 0, 12]) { v.set(-w - 1.4, z * .4, z).applyMatrix4(m).applyMatrix4(RM); glow.box(1.6, 1.6, 1.6, 0xffd9a0, [v.x, v.y, v.z]); }
      for (const z of [-13, 13]) { v.set(0, 0, z).applyMatrix4(m).applyMatrix4(RM); sol.balls.push({ x: v.x, y: v.y, z: v.z, r: 21 }); }
    }
    // hub + spokes
    g.cyl(20, 20, 70, W, [0, 0, 0], [Math.PI / 2, 0, 0], 14).cyl(26, 26, 16, 0xb8463a, [0, 0, 8], [Math.PI / 2, 0, 0], 14).cyl(12, 18, 20, G1, [0, 0, 44], [Math.PI / 2, 0, 0], 12).cyl(16, 9, 26, DK, [0, 0, -46], [Math.PI / 2, 0, 0], 12); g.cyl(1, 1, 60, G1, [0, 0, 80], [Math.PI / 2, 0, 0], 6);
    for (const [a, l] of [[.55, 1], [1.9, 1], [3.1, .62], [4.0, .4]]) { const L = (RAD - 34) * l, m = 20 + L / 2; g.cyl(6, 6, L, G1, [Math.cos(a) * m, Math.sin(a) * m, 0], [0, 0, a - Math.PI / 2], 8); for (let j = 1; j < 5 * l; j++) g.cyl(8, 8, 4, j % 2 ? W : DK, [Math.cos(a) * (20 + j * 38), Math.sin(a) * (20 + j * 38), 0], [0, 0, a - Math.PI / 2], 8); for (let r = 26; r < 20 + L; r += 16) { v.set(Math.cos(a) * r, Math.sin(a) * r, 0).applyMatrix4(RM); sol.balls.push({ x: v.x, y: v.y, z: v.z, r: 8.5 }); } }
    for (let i = 0; i < 9; i++) g.box(26, .8, 15, i % 3 ? 0x2a4a86 : 0x1c2f5c, [-30 - i * 28 * .55, 20 + i * 9 + (i > 5 ? R() * 14 : 0), 62], [i > 5 ? R() : .3, i > 5 ? R() * .8 : 0, .55]);
    for (const z of [-25, 0, 25]) { v.set(0, 0, z).applyMatrix4(RM); sol.balls.push({ x: v.x, y: v.y, z: v.z, r: 25 }); } place(g, RM);
    // ---- dead frigates
    const wreck = (p: THREE.Vector3, e: THREE.Euler, half: 0 | 1, hull: number, acc: number) => {
      const k = new GB(), s = half ? 1 : -1; loft(k, half ? [{ z: 4, w: 11, t: 9, b: -9, c: 4 }, { z: 40, w: 13, t: 11, b: -10, c: 4 }, { z: 58, w: 9, t: 8, b: -7, c: 3 }] : [{ z: -66, w: 2, t: 1, b: -4, c: .8 }, { z: -44, w: 8, t: 6, b: -8, c: 3 }, { z: -4, w: 11, t: 9, b: -9, c: 4 }], [hull, hull, acc, DK, DK, 0x1c1a22]);
      for (let j = 0; j < 16; j++) k.box(.9, .9, 8 + R() * 14, R() < .5 ? RU : 0x2a2630, [(R() - .5) * 19, (R() - .5) * 15, s * -2], [(R() - .5) * .8, (R() - .5) * .8, 0]);
      greeble(k, R, 14, 1, 1, half ? 9 : 6, [-7, 7], half ? [8, 50] : [-40, -8], [1.5, 5], [1, 4], [hull, G1, DK]); if (half) { k.taper(8, 14, 16, .6, .6, hull, [0, 16, 26]).box(5, 2, 1, 0x141a28, [0, 20, 19]); for (const x of [-5, 5]) k.cyl(3.4, 4.4, 8, DK, [x, 0, 60], [-Math.PI / 2, 0, 0], 10); } else for (const y of [3, 7]) k.cyl(.6, .6, 16, DK, [0, y + 4, -30], [Math.PI / 2 - .2, 0, .1], 6);
      const m = new M4().compose(p, new THREE.Quaternion().setFromEuler(e), new V(1.5, 1.5, 1.5)); place(k, m); for (const z of half ? [12, 32, 52] : [-12, -32, -52]) { v.set(0, 0, z).applyMatrix4(m); sol.balls.push({ x: v.x, y: v.y, z: v.z, r: Math.abs(z) > 50 ? 10 : 17 }); }
    };
    wreck(new V(-210, -70, 260), new THREE.Euler(.25, .9, .5), 1, 0x9aa3b0, 0x7a8290); wreck(new V(-262, -20, 330), new THREE.Euler(-.5, .5, -.4), 0, 0x9aa3b0, 0x7a8290); wreck(new V(-170, 160, -330), new THREE.Euler(.3, -1, .8), 1, 0x5d6440, 0x6e2430); wreck(new V(330, -190, 330), new THREE.Euler(-.3, 2.2, .3), 0, 0x5d6440, 0x6e2430);
    const mg = mergeGeometries(parts)!; parts.forEach(p => p.dispose()); mg.computeBoundingSphere(); const st = new THREE.Mesh(mg, toonVC()); st.name = 'wrecks'; this.group.add(st); this.group.add(new THREE.Mesh(glow.build(), glowVC()));
    // ---- asteroids
    const rock = (detail: number, seed: number) => { const q = new THREE.IcosahedronGeometry(1, detail), p = q.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + .16 * Math.sin(v.x * 3.1 + seed) * Math.sin(v.y * 2.7 + 1) + .11 * Math.sin(v.z * 5.3 + v.x * 4 + seed) + .06 * Math.sin(v.y * 9 + v.z * 8); v.multiplyScalar(n * .95); p.setXYZ(i, v.x, v.y, v.z); } q.computeVertexNormals(); const b = new GB().add(q, 0xffffff).build(), c = b.attributes.color, pp = b.attributes.position; for (let i = 0; i < c.count; i += 3) { const y = (pp.getY(i) + pp.getY(i + 1) + pp.getY(i + 2)) / 3, l = .82 + .18 * Math.sin(y * 9 + seed) * Math.sin(pp.getX(i) * 6); for (let j = 0; j < 3; j++) c.setXYZ(i + j, l, l, l); } return b; };
    const nh = 6, nb = 34, ns = 56, huge = new THREE.InstancedMesh(rock(4, 2), toonVC(), nh), big = new THREE.InstancedMesh(rock(2, 1), toonVC(), nb - nh), sm = new THREE.InstancedMesh(rock(1, 4), toonVC(), ns), m = new M4(), q = new THREE.Quaternion(), s = new V(), p = new V(), c = new THREE.Color();
    const spot = (r: number, rMax: number) => { for (let i = 0; i < 60; i++) { const a = R() * 6.283, u = R() * 2 - 1, d = rMax * Math.cbrt(.06 + .94 * R()), h = Math.sqrt(1 - u * u); p.set(Math.cos(a) * h * d, u * d * .55, Math.sin(a) * h * d); if (p.distanceTo(C) > 262 + r && !avoid(p, r)) return; } };
    for (let i = 0; i < nb + ns; i++) {
      const isB = i < nb, r = isB ? (i < 6 ? 34 + R() * 26 : 9 + R() * 15) : 2 + R() * 5; spot(r, isB ? 1150 : 820); q.setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)); s.set(r * (.85 + R() * .3), r * (.8 + R() * .3), r * (.9 + R() * .3)); m.compose(p, q, s); const t = i < nh ? huge : isB ? big : sm, k = i < nh ? i : isB ? i - nh : i - nb; t.setMatrixAt(k, m); t.setColorAt(k, c.setHex([0x9a8f94, 0x85808f, 0xa3948a, 0x746e80][R() * 4 | 0]));
      if (r > 3) sol.balls.push({ x: p.x, y: p.y, z: p.z, r: r * .93 });
    }
    huge.computeBoundingSphere(); big.computeBoundingSphere(); sm.computeBoundingSphere(); this.group.add(huge, big, sm);
    // ---- drifting plates
    const pg = new GB().taper(1, .12, 1, .9, .85, 0xffffff).box(.12, .2, .96, 0x8a8f9c, [.3, .06, 0]).box(.12, .2, .96, 0x8a8f9c, [-.3, .06, 0]).box(.7, .1, .1, 0x5b6070, [0, -.08, .55], [0, .5, 0]).build();
    const np = 130; this.plates = new THREE.InstancedMesh(pg, toonVC(), np);
    for (let i = 0; i < np; i++) { if (i < 70) { const a = -.4 + R() * 5, d = RAD + (R() - .5) * 170; p.set(Math.cos(a) * d, Math.sin(a) * d, (R() - .5) * 170).applyMatrix4(RM); if (avoid(p, 8)) spot(6, 600); } else spot(6, 760); const z = 2 + R() * R() * 13; this.pl.push({ p: p.clone(), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)), ax: new V(R() - .5, R() - .5, R() - .5).normalize(), w: (.05 + R() * .35) * (z > 8 ? .4 : 1), s: new V(z, z * .8, z * (.6 + R())) }); this.plates.setColorAt(i, c.setHex([W, 0xb7bcc6, G1, 0xb8463a, 0x5d6440, 0x2a4a86][R() * 6 | 0])); }
    this.plates.frustumCulled = false; this.group.add(this.plates); for (let i = 0; i < 4; i++) this.update(0);
  }
  private m = new M4(); private q = new THREE.Quaternion();
  /** a quarter of the plates per frame */
  update(dt: number) { const n = this.pl.length; for (let i = this.i0; i < n; i += 4) { const o = this.pl[i]; if (dt) o.q.premultiply(this.q.setFromAxisAngle(o.ax, o.w * dt * 4)); this.plates.setMatrixAt(i, this.m.compose(o.p, o.q, o.s)); } this.i0 = (this.i0 + 1) % 4; this.plates.instanceMatrix.needsUpdate = true; }
}

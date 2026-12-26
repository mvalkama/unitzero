// FX bench. ?strip=explosion&size=14&times=0.05,0.2,... : same effect frozen at several ages side by side (one FX instance each)
// ?stress=1 : 40 homing-ish projectiles with trails + 5 explosions, looping.   default: gallery of everything on loop.   &q=0.5 quest quality
import * as THREE from 'three';
import { bench } from './bench';
import { G } from '../src/core/G';
import { GB } from '../src/core/geo'; import { toonVC } from '../src/core/materials';
import { createFX } from '../src/fx';
import type { FXAPI } from '../src/core/types';
const b = bench(), Q = new URLSearchParams(location.search), num = (k: string, d: number) => +(Q.get(k) ?? d), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
G.quality.particles = num('q', 1);
const gb = new GB(), man = (x: number, z: number) => gb.box(.5, 1.8, .35, 0x2255aa, [x, .9, z]), giant = (x: number, z: number) => gb.box(3, 7, 3, 0x26345e, [x, 3.5, z]).box(6, 7, 4, 0xe8e6e0, [x, 10.5, z]).box(2, 3, 2.4, 0xe8e6e0, [x, 16.5, z]);
const X = V(1, 0, 0), UP = V(0, 1, 0);
const kinds: Record<string, (f: FXAPI, p: THREE.Vector3, s: number, i: number) => void> = {
  explosion: (f, p, s, i) => { if (!i) f.explosion(p, s); },
  air: (f, p, s, i) => { if (!i) f.explosion(p.clone().setY(s * 1.6), s); },
  dust: (f, p, s, i) => { if (!i) f.dust(p, s); },
  debris: (f, p, s, i) => { if (!i) { f.debris(p, s, 26); f.dust(p, s * .6, 6); } },
  sparks: (f, p, s, i) => { if (!i) f.sparks(p.clone().setY(s), UP, 24, s); },
  muzzle: (f, p, s, i) => { if (!i) f.muzzle(p.clone().setY(s), X, s); },
  shockwave: (f, p, s, i) => { if (!i) f.shockwave(p, s); },
  column: (f, p, s, i) => { if (!i) f.smokeColumn(p, s, 99); },
  beam: (f, p, s, i) => { if (!i) f.beam(p.clone().setY(s * 3), p.clone().add(V(s * 14, s * 5, -s * 4)), s, 0xff6ad5, .5); },
  thruster: (f, p, s) => { f.thruster(p.clone().setY(s * 4), V(.3, -1, 0), s); },
  blade: (f, p, s) => { f.beam(p.clone().setY(s), p.clone().add(V(s * 3, s * 12, 0)), s, 0xff5a9a, 0); f.bolt(p.clone().add(V(-s * 2, s * 3, 0)), V(0, .5, -1), s * 9, s, 0x6affc8); },
  trail: (f, p, s, i) => { const t = i / 60, q = p.clone().add(V(t * 60, 5 + Math.sin(t * 5) * 3, Math.cos(t * 6) * 3)), d = V(60, Math.cos(t * 5) * 15, -Math.sin(t * 6) * 18).normalize(); f.bolt(q, d, s * 5, s, 0xd8dde4); f.trail(q, s * 1.6, 0xffa050); },
};
const sim = (f: FXAPI, k: string, p: THREE.Vector3, s: number, t: number) => { const n = Math.max(1, Math.round(t * 60)); for (let i = 0; i < n; i++) { kinds[k](f, p, s, i); f.update(1 / 60); } };
if (Q.has('strip')) {
  const k = Q.get('strip')!, s = num('size', 3), ts = (Q.get('times') ?? '0.03,0.1,0.25,0.5,0.9,1.5').split(',').map(Number), sp = num('gap', s * 3.2);
  ts.forEach((t, i) => { const x = (i - (ts.length - 1) / 2) * sp, f = createFX(b.scene); sim(f, k, V(x, 0, 0), s, t); man(x - s * .3, s * 1.6); if (s > 8) giant(x + s, -s * .8); });
} else if (Q.has('stress')) {
  const f = G.fx = createFX(b.scene), N = 40, P = Array.from({ length: N }, (_, i) => ({ p: V(0, 0, 0), d: V(0, 0, 0), i, t: i * .02 })); giant(0, 0); man(10, 20);
  let te = 0, k = 0; const cpu: number[] = []; const up = f.update.bind(f); f.update = dt => { const a = performance.now(); up(dt); cpu.push(performance.now() - a); if (cpu.length > 200) cpu.shift(); (window as any).cpu = cpu.reduce((a, b) => a + b, 0) / cpu.length; };
  const c = V(0, 0, 0); b.onUpdate = dt => {
    for (const o of P) { o.t -= dt; if (o.t <= 0) { o.p.set(-60, 6 + (o.i % 8), (o.i / N - .5) * 30); o.d.set(1, 1.2 + Math.random(), (Math.random() - .5) * 2).normalize(); o.t = 1.9; } const a = b.time * 6 + o.i; c.set(60 - o.p.x, 9 - o.p.y, -o.p.z).normalize(); o.d.lerp(c, dt * 2.4); o.d.y += Math.sin(a) * dt * 2.2; o.d.z += Math.cos(a) * dt * 2.2; o.d.normalize(); o.p.addScaledVector(o.d, 75 * dt); f.bolt(o.p, o.d, 2, .4, 0xd8dde4); f.trail(o.p, .64, 0xffa050); }
    te -= dt; if (te < 0) { te = .5; f.explosion(V(-30 + (k++ % 5) * 16, k % 2 ? 0 : 14, -12), 12); }
  };
} else {
  const f = G.fx = createFX(b.scene); giant(-6, -14); giant(40, -14); man(-10, 6); man(0, 6); man(10, 6);
  f.smokeColumn(V(-34, 0, -30), 6, 1e9); let t = 0, n = 0;
  b.onUpdate = dt => {
    const w = b.time; t -= dt; if (t < 0) { t = 3.2; n++; f.explosion(V(-10, 0, 2), 3); f.explosion(V(16, 0, -26), 14); f.debris(V(16, 0, -26), 14, 24); f.explosion(V(52, 26, -40), 20); f.dust(V(0, 0, 3), 2); f.beam(V(-4, 14, -12), V(38, 11, -13), 1.2, 0xff6ad5, .6); f.shockwave(V(30, 0, 0), 12); f.debris(V(10, 0, 2), 3, 18); }
    if (Math.floor(w * 9) !== Math.floor((w - dt) * 9)) { f.muzzle(V(6, 1.4, 6), X, .45); f.sparks(V(10, 1, 5), V(-1, 0, 0), 5, .3); }
    f.bolt(V(6 + (w * 90 % 60), 1.4, 6), X, 1.6, .06, 0xffd070); f.bolt(V(-30 + (w * 70 % 90), 9, -6), X, 7, .8, 0xff6ad5);
    f.thruster(V(-7.2, 9, -16.5), V(0, -1, .1), 1.2); f.thruster(V(-4.8, 9, -16.5), V(0, -1, .1), 1.2); f.beam(V(-2, 8, -11), V(3, 16, -9), .5, 0xff5a9a, 0);
    const a = w * 1.6, q = V(Math.cos(a) * 22, 14 + Math.sin(a * 2) * 4, -20 + Math.sin(a) * 16), d = V(-Math.sin(a) * 22, Math.cos(a * 2) * 8, Math.cos(a) * 16).normalize(); f.bolt(q, d, 2, .4, 0xd8dde4); f.trail(q, .64, 0xffa050);
  };
}
if (gb.parts.length) b.scene.add(new THREE.Mesh(gb.build(), toonVC()));

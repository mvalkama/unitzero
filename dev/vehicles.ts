// ?v=car|heli &view=ext|int|chase &fx=1 real fx &look=yaw,pitch (int view, degrees). window.V = vehicle, window.sim(seconds, dt, input, cb)
import * as THREE from 'three';
import { bench } from './bench';
import { G } from '../src/core/G';
import { GB } from '../src/core/geo'; import { toonVC } from '../src/core/materials'; import { makeBody, updateHead } from '../src/core/engine';
import { Car, Tiltrotor } from '../src/vehicles';
const q = new URLSearchParams(location.search), view = q.get('view') ?? 'ext', heli = q.get('v') === 'heli';
const b = bench(), gb = new GB(), V3 = THREE.Vector3;
const solid = (x: number, y0: number, z: number, w: number, h: number, d: number, c: number) => { G.world.addCollider(new V3(x - w / 2, y0, z - d / 2), new V3(x + w / 2, y0 + h, z + d / 2)); gb.box(w, h, d, c, [x, y0 + h / 2, z]); };
if (!q.has('empty')) {
  solid(0, 0, -150, 40, 24, 2, 0xb9b4ac); solid(-30, 0, -40, 20, 40, 20, 0x8aa6b0); solid(34, 0, -60, 20, 60, 20, 0xc0a890); solid(-40, 0, 40, 24, 18, 24, 0xa6a4b4);
  for (let i = 0; i < 12; i++) solid(12, 0, -40 - i * 0.6, 5, 0.18 * (i + 1), 0.6, 0x8d8478); // stepped rubble ramp
  for (let i = 0; i < 7; i++) solid(-8 + i * 0.9, 0, -20 - i * 1.7, 0.8, 0.15 + (i % 3) * 0.1, 0.8, 0x77706a);
  b.scene.add(new THREE.Mesh(gb.build(), toonVC()));
}
const car = new Car(), hel = new Tiltrotor(); (window as any).car = car; (window as any).heli = hel;
const V = heli ? hel : car; (window as any).V = V; b.scene.add(V.root); (heli ? hel : car).place(new V3(...((q.get('p')?.split(',').map(Number) ?? [0, 0, 0]) as [number, number, number])), 0);
const foe = makeBody('mech', 4, 18, 800, undefined, 'enemy'); foe.pos.set(10, 0, -110); if (q.has('foe')) { G.combat.add(foe); b.scene.add(new THREE.Mesh(new GB().box(6, 18, 4, 0x8a2a30, [10, 9, -110]).build(), toonVC())); }
if (q.has('occ') || view !== 'ext') V.enter();
const I = G.input as any, lk = (q.get('look') ?? '0,0').split(',').map(Number), cq = new THREE.Quaternion();
const cam = () => {
  const r = G.rig.root; if (view === 'int') { V.eye.updateWorldMatrix(true, false); V.eye.matrixWorld.decompose(r.position, r.quaternion, new V3()); b.camera.position.set(0, 0, 0); b.camera.rotation.set(lk[1] * Math.PI / 180, lk[0] * Math.PI / 180, 0, 'YXZ'); }
  else if (view === 'chase') { const p = new V3(0, V.chase.up, V.chase.back).applyAxisAngle(new V3(0, 1, 0), V.yaw).add(V.root.position); r.position.lerp(p, 0.15); if (r.position.distanceTo(p) > 25) r.position.copy(p); r.quaternion.identity(); b.camera.position.set(0, 0, 0); b.camera.lookAt(V.root.position.clone().add(new V3(0, 2, 0)).sub(r.position)); }
};
b.freeCam = view === 'ext'; let manual = false;
b.onUpdate = dt => { if (!manual) V.update(dt); cam(); };
(window as any).sim = (sec: number, dt: number, inp: any, cb?: (t: number) => void) => { I.sim = { val: {}, ...inp }; for (let t = 0; t < sec; t += dt) { I.update(dt); if (view === 'int') { cam(); updateHead(); } V.update(dt); G.combat.update(dt); cb?.(t + dt); } };
(window as any).manual = (m: boolean) => { manual = m; };
if (q.get('fx')) import('../src/fx' as any).then((m: any) => { const k = Object.keys(m).find(k => /fx/i.test(k)); if (k) G.fx = new m[k](b.scene); }).catch(() => {});

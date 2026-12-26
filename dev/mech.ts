// Mech bench. ?view=lineup | walk&speed=8&p=hero | hands[&saber=1] (first person) | hatch | slash&k=0 | boost | fall | fight | pose&p=..   &t0=seconds pre-simulated  &freeze=1
import * as THREE from 'three';
import { bench } from './bench';
import { G } from '../src/core/G';
import { createFX } from '../src/fx';
import { MechModel, type MechPalette } from '../src/mech/MechModel';
import { MechUnit } from '../src/mech/MechUnit';
const b = bench(), P = new URLSearchParams(location.search), view = P.get('view') ?? 'lineup', num = (k: string, d: number) => +(P.get(k) ?? d), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
G.fx = createFX(b.scene); const p = (P.get('p') ?? 'hero') as MechPalette, w = window as any; const S = { vel: V(0, 0, 0), yawRate: 0, grounded: true, boost: false };
const man = new THREE.Mesh(new THREE.CapsuleGeometry(.25, 1.3), new THREE.MeshLambertMaterial({ color: 0xff8800 })); man.position.set(3.4, .9, -4); b.scene.add(man);
let step = (_dt: number) => {};
const mk = (q: MechPalette, x = 0, yaw = 0) => { const m = new MechModel(q); m.root.position.x = x; m.root.rotation.y = yaw; b.scene.add(m.root); return m; };
if (view === 'lineup') { const all = (['hero', 'ally', 'grunt', 'heavy', 'ace'] as const).map((q, i) => mk(q, (i - 2) * 13, num('yaw', 0))); w.tris = all.map(m => [m.palette, ...m.tris]); step = dt => all.forEach(m => m.animate(dt, S)); }
else if (view === 'fight') {
  for (let i = 0; i < 9; i++) { const x = (i % 3 - 1) * 52, z = ((i / 3 | 0) - 1) * 52; if (i !== 4) { const h = 12 + i * 3; G.world.addCollider(V(x - 13, 0, z - 13), V(x + 13, h, z + 13)); const o = new THREE.Mesh(new THREE.BoxGeometry(26, h, 26), new THREE.MeshLambertMaterial({ color: 0x9a9488 })); o.position.set(x, h / 2, z); b.scene.add(o); } }
  G.combat.player.pos.set(400, 0, 400); const L: [MechPalette, 'ally' | 'enemy', number, number][] = P.has('ace') ? [['hero', 'ally', -30, 90], ['ally', 'ally', 26, 100], ['ace', 'enemy', 0, -90], ['heavy', 'enemy', 78, -60]] : [['ally', 'ally', -26, 90], ['ally', 'ally', 26, 100], ['grunt', 'enemy', 26, -90], ['grunt', 'enemy', -26, -100]];
  const U = L.map(([q, t, x, z]) => new MechUnit({ palette: q, team: t, pos: V(x, 0, z), yaw: t === 'ally' ? 0 : Math.PI, skill: .6 })); w.U = U; const log: string[] = w.log = []; let T = 0; const last = U.map(() => ''); w.nan = 0;
  step = dt => { T += dt; U.forEach((u, i) => { u.update(dt); if (!isFinite(u.pos.x + u.pos.y + u.pos.z)) w.nan++; if (u.state !== last[i]) { last[i] = u.state; log.push(`${T.toFixed(1)} ${i}${u.palette} ${u.state} hp${u.hp | 0} y${u.pos.y.toFixed(1)}`); } }); if (P.has('follow')) { const u = U.find(x => x.alive) ?? U[0], f = u['foe'] as any; const c = f ? f.pos.clone().sub(u.pos).setY(0).normalize() : V(0, 0, -1); b.freeCam = false; G.rig.root.position.copy(u.pos).addScaledVector(c, -26).add(V(c.z * 9, 15, -c.x * 9)); b.camera.lookAt(0, 0, 0); b.camera.quaternion.identity(); const o = new THREE.Object3D(); o.position.copy(G.rig.root.position); const at = u.pos.clone().addScaledVector(c, 22); at.y += 8; b.camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(o.position, at, V(0, 1, 0))); } };
  w.sim = (sec: number) => { for (let t = 0; t < sec; t += 1 / 60) { step(1 / 60); G.combat.update(1 / 60); G.fx.update(1 / 60); } return [log, U.map(u => [u.palette, u.hp | 0, u.gone]), w.nan]; };
} else {
  const m = w.m = mk(p); let slashT = 0; const L = P.get('w') as any; if (L) m.setWeapon(L);
  if (view === 'hatch') m.setHatch(1);
  if (view === 'slash') m.setWeapon('saber'); if (view === 'fall') setTimeout(() => 0);
  let T = 0, fell = false; const sp = num('speed', 8), dir = num('dir', 0);
  step = dt => { T += dt;
    if (view === 'walk') { S.vel.set(-Math.sin(dir) * sp, 0, -Math.cos(dir) * sp); m.root.position.addScaledVector(S.vel, dt); man.position.addScaledVector(S.vel, dt); G.rig.root.position.addScaledVector(S.vel, dt); }
    if (view === 'boost') { S.boost = true; S.vel.set(0, 0, -34); S.grounded = !P.has('air'); m.thrusters.forEach((o, i) => G.fx.thruster(o.getWorldPosition(V(0, 0, 0)), V(0, 0, -1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())), m.thrusterSize[i])); }
    if (view === 'slash') { slashT -= dt; if (slashT < 0) slashT = m.playSlash(num('k', 0) as 0) + .4; }
    if (view === 'aim') m.aimAt(V(num('ax', 40), num('ay', 10), num('az', -80)));
    if (view === 'fall' && T > .5 && !fell) { fell = true; m.fall(V(.3, 0, 1)); }
    if (view === 'hands') { m.setFirstPerson(true); if (P.has('saber')) m.setWeapon('saber'); const j = Math.sin(T) * .15; m.setHandTarget(0, V(-2.6, 11.2 + j, -5.2), new THREE.Quaternion().setFromEuler(new THREE.Euler(.1, -.5, num('roll', .3)))); m.setHandTarget(1, V(2.4, 11.0 + j, -4.8), new THREE.Quaternion().setFromEuler(new THREE.Euler(P.has('saber') ? .9 : .02, .05, 0))); }
    m.animate(dt, S);
    if (view === 'hands' && !P.has('cam')) { b.freeCam = false; m.root.updateMatrixWorld(true); m.cockpitAnchor.getWorldPosition(G.rig.root.position); if (P.has('titan')) G.rig.root.position.set(0, 16.1, -.5); b.camera.rotation.set(num('pitch', -.25), num('look', 0), 0, 'YXZ'); } };
}
const t0 = num('t0', 0); for (let t = 0; t < t0; t += 1 / 60) { step(1 / 60); if (view === 'fight') { G.combat.update(1 / 60); G.fx.update(1 / 60); } }
b.onUpdate = dt => { if (!P.has('freeze')) step(dt); };

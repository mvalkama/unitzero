import * as THREE from 'three';
import { bench } from './bench';
import { GB } from '../src/core/geo'; import { toonVC } from '../src/core/materials';
import { G } from '../src/core/G'; import { HERO_MECH } from '../src/core/layout';
import type { Target } from '../src/core/types';
// ?view=hangar|lift|cockpit &lift=0..1 &door=0..1 &gantry=0|1 &boot=1 &on=1 &hp=.2 &warn=1
const b = bench(), q = new URLSearchParams(location.search), view = q.get('view') ?? 'hangar', w = window as any;
b.scene.fog = new THREE.Fog(0xe8b48c, 120, 900);
const boxMech = () => new THREE.Mesh(new GB().box(2, 8, 2.4, 0xe8eaee, [-2.4, 4.6, 0]).box(2, 8, 2.4, 0xe8eaee, [2.4, 4.6, 0]).box(2.6, 1.4, 5, 0x2a3d6e, [-2.5, .7, .4]).box(2.6, 1.4, 5, 0x2a3d6e, [2.5, .7, .4]).box(5, 2.4, 3, 0x2a3d6e, [0, 9, 0]).taper(6.4, 5, 4, 1.05, .9, 0xe8eaee, [0, 12.4, .8]).box(1.6, 2.4, .5, 0xe0b030, [0, 12.8, 2.6]).box(2, 2, 2, 0xe8eaee, [0, 16.5, .4]).box(1.4, .3, .2, 0x40ffc0, [0, 16.7, 1.5]).box(2.2, 8, 2.4, 0xe8eaee, [-4.8, 10.5, 0]).box(2.2, 8, 2.4, 0xe8eaee, [4.8, 10.5, 0]).build(), toonVC());
let mech: THREE.Object3D = boxMech();
try { const path = '../src/mech/MechModel.ts', M = await import(/* @vite-ignore */ path); const m = M.makeHeroMech?.() ?? new M.MechModel(q.get('mv') ?? 'hero'); const o = m.root ?? m.group ?? m; const wrap = new THREE.Group(); o.rotation.y = Math.PI; wrap.add(o); mech = wrap; w.mm = m; } catch (e) { console.log('box mech', String(e)); }
if (view === 'cockpit') {
  const { Cockpit } = await import('../src/cockpit/Cockpit');
  const c = new Cockpit(); w.cp = c; const anchor = new THREE.Group(); anchor.position.set(0, 13.5, 0); b.scene.add(anchor); anchor.add(c.group);
  for (let i = 0; i < 40; i++) { const h = 20 + (i * 37 % 60), m = new THREE.Mesh(new THREE.BoxGeometry(24, h, 24), new THREE.MeshLambertMaterial({ color: [0x8a93a5, 0x5f8f98, 0xb5a08a][i % 3] })); m.position.set((i % 8 - 3.5) * 52, h / 2, -60 - (i >> 3) * 52); if (Math.abs(m.position.x) > 20) b.scene.add(m); }
  const targets: Target[] = [];
  const T = (x: number, z: number, kind: Target['kind'], team: Target['team'], hp = 1, y = 0) => { const t = { kind, team, pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), radius: kind === 'mech' ? 4 : 1, height: kind === 'mech' ? 18 : 2, hp, maxHp: 1, alive: true, takeDamage() {} }; targets.push(t); if (kind === 'mech') { const m = boxMech(); m.position.copy(t.pos); b.scene.add(m); } return t; };
  const t1 = T(14, -130, 'mech', 'enemy', .6); T(-16, -260, 'mech', 'enemy'); T(-30, -80, 'mech', 'ally'); T(6, -70, 'drone', 'enemy', 1, 30); T(120, 60, 'mech', 'enemy'); T(-40, 90, 'mech', 'enemy');
  const s = { hp: +(q.get('hp') ?? .82), boost: .6, heat: .35, speed: 42, altitude: 13, heading: 0, pos: new THREE.Vector3(), weapon: 'rifle' as const, missiles: 12, locks: [{ target: t1, progress: .5, locked: false }, { target: targets[1], progress: 1, locked: true }], targets, aimPoint: new THREE.Vector3(3, 12, -180), shield: false, warning: q.get('warn') ? '接近警報 ENEMY LOCK' : null, eyeWorld: G.rig.headPos }; w.st = s;
  b.freeCam = false; const root = G.rig.root; root.position.set(0, 13.5, 0); const at = (q.get('at')?.split(',').map(Number) ?? [0, 0, -1]); b.camera.lookAt(at[0], 13.5 + at[1], at[2]);
  const yaw = +(q.get('yaw') ?? 0) * Math.PI / 180; anchor.rotation.y = yaw; root.rotation.y = yaw;
  let T0 = 0; c.onSwitch = i => console.log('switch', i); c.onReady = () => { w.ready = true; console.log('ready'); }; c.reset(); c.setVisible(true); if (q.get('on')) c.forceOn();
  let sw = 0; const boot = q.get('boot');
  const hold = +(q.get('hold') ?? 0);
  const step = (dt: number) => {
    T0 += dt; w.T0 = T0; s.locks[0].progress = (T0 * .3) % 1;
    if (boot && sw < 3 && T0 > 2.6 + sw * 1.1) { const it = G.interactables.find(i => i.mode === 'touch' && i.enabled()); if (it) { it.onUse(1); sw++; } }
    (G.input as any).sim.val.a = boot && T0 > 7.2 ? 1 : 0;
    c.update(dt, s);
  };
  // ?hold=t: fast-forward to t seconds and freeze there
  b.onUpdate = dt => { if (!hold) step(dt); else for (let i = 0; i < 12 && T0 < hold; i++) step(1 / 30); };
} else {
  const { Hangar } = await import('../src/cockpit/Hangar');
  const h = new Hangar(); w.h = h; b.scene.add(h.group); mech.position.copy(HERO_MECH); b.scene.add(mech);
  h.doorOpen = +(q.get('door') ?? 0); if (q.get('door')) (h as any).doorY = 6 + 18 * h.doorOpen - .1; if (q.get('gantry')) h.setGantry(1);
  if (view === 'lift') { b.freeCam = false; const f = +(q.get('lift') ?? 0); (h as any).p = f; const at = new THREE.Vector3(...((q.get('at')?.split(',').map(Number) ?? [26, 0, -359]) as [number, number, number])); b.onUpdate = dt => { h.update(dt); const y = h.liftFloor.y; G.rig.root.position.set(h.liftFloor.x + .5, y + 1.65, h.liftFloor.z + .6); b.camera.lookAt(new THREE.Vector3(at.x, y + 1.65 + at.y, at.z)); }; }
  else { b.freeCam = false; const at = q.get('at')?.split(',').map(Number) ?? [26, 9, -360]; b.camera.lookAt(at[0], at[1], at[2]); b.onUpdate = dt => h.update(dt); }
}

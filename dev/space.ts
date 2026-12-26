// Space bench. ?view=arrive | ascent&h=.3 | carrier | bay | baywalk | cruiser | kill | fight[&ace=1]   &cam=x,y,z&look=x,y,z override the camera
import * as THREE from 'three';
import { bench } from './bench';
import { G } from '../src/core/G';
import { createFX } from '../src/fx';
import { makeBody } from '../src/core/engine';
import { FootMode } from '../src/game/FootMode';
import { createSpace, SpaceUnit } from '../src/space';
const b = bench({ stubWorld: false }), P = new URLSearchParams(location.search), view = P.get('view') ?? 'arrive', V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), w = window as any;
b.scene.fog = null; b.camera.far = 6000; b.camera.updateProjectionMatrix(); G.fx = createFX(b.scene); const S = createSpace(b.scene); G.world = S; S.setActive(true); w.S = S; b.freeCam = false;
const vec = (k: string) => { const a = P.get(k)?.split(',').map(Number); return a ? V(a[0], a[1], a[2]) : null; };
const cam = (p: THREE.Vector3, at: THREE.Vector3) => { p = vec('cam') ?? p; at = vec('look') ?? at; G.rig.root.position.copy(p); G.rig.root.quaternion.identity(); b.camera.position.set(0, 0, 0); b.camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(p, at, V(0, 1, 0))); };
const C = S.carrier.group.position; let units: SpaceUnit[] = [], step = (_dt: number) => {}; w.units = units; const pl = G.combat.player = makeBody('player', 6, 18, 1e6);
if (view === 'arrive') cam(S.start.pos, S.start.pos.clone().add(V(0, -.12, -1)));
if (view === 'ascent') { S.setAscent(+(P.get('h') ?? .3)); cam(V(0, 20, 820), V(0, 20 + (+(P.get('py') ?? -.1)), 819)); step = () => S.dust.setVel(V(0, 90, -60)); }
if (view === 'carrier') { S.carrier.setGuides(true); S.carrier.setDoor(1); cam(C.clone().add(V(-230, 90, -470)), C.clone().add(V(0, 0, -60))); }
if (view === 'bay') { S.carrier.setGuides(true); S.carrier.setDoor(1); cam(S.carrier.footSpawn.clone().add(V(0, 1.65, 4)), S.carrier.mouth.clone().add(V(0, -6, 0))); }
if (view === 'baywalk') { S.carrier.setDoor(1); const f = new FootMode(); G.mode = 'foot'; f.enter(); f.teleport(S.carrier.footSpawn, Math.PI); w.foot = f; step = dt => f.update(dt); }
if (view === 'cruiser' || view === 'kill') { S.cruiser.arrive(); cam(V(250, 90, -100), V(410, 10, -430)); pl.pos.set(200, 40, -150); if (view === 'kill') { S.cruiser.onDestroyed = () => { w.done = b.time; }; let k = false; step = () => { if (!k && b.time > 4) { k = true; w.t0 = b.time; for (const c of S.cruiser.cores) G.combat.splash(c.pos.clone().add(V(0, 9, 0)), 5, 5000, 'ally'); } }; } }
if (view === 'fight') {
  const pos = V(-60, 0, 420); cam(pos, pos.clone().add(V(.1, 0, -1))); pl.pos.copy(pos).y -= 9; G.combat.add(pl); let hits = 0, far = 0, n = 0, sp = 0; pl.takeDamage = () => { hits++; w.hits = hits; };
  for (let i = 0; i < 4; i++) units.push(new SpaceUnit({ kind: P.has('ace') && !i ? 'ace' : 'grunt', pos: V(-150 + i * 60, 10, 200) })); for (let i = 0; i < 6; i++) units.push(new SpaceUnit({ kind: 'pod', pos: V(-150 + i * 40, 40, 150) }));
  const F = P.get('follow'); step = dt => { if (F && units[+F].alive) { const u = units[+F]; cam(u.c.clone().add(V(16, 5, 30).applyAxisAngle(V(0, 1, 0), 0)), u.c); } for (const u of units) { u.update(dt); if (u.alive) { n++; sp += u.vel.length(); far = Math.max(far, u.c.distanceTo(pos)); } } w.stat = { avgSpeed: sp / n, far, hits, states: units.map(u => u.state).join() }; };
}
b.onUpdate = step;

import * as THREE from 'three';
import { bench } from './bench';
import { GB } from '../src/core/geo'; import { toonVC } from '../src/core/materials'; import { G } from '../src/core/G';
import { createFX } from '../src/fx';
import { FootEnemies, FootWeapons, HandsView } from '../src/foot';
// ?walk=1 (default) FPS controller | ?cam=..&at=.. free camera | ?scene=models|battle|none | ?vr=1 fake VR hands | &still=1 no AI
const q = new URLSearchParams(location.search), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const b = bench(), walk = !q.has('cam'), vr = q.has('vr'), scene = q.get('scene') ?? 'battle', still = q.has('still'); b.freeCam = !walk;
G.fx = createFX(b.scene);
// cover
const g = new GB(), box = (x: number, z: number, w: number, h: number, d: number, c: number) => { g.box(w, h, d, c, [x, h / 2, z]); G.world.addCollider(V(x - w / 2, 0, z - d / 2), V(x + w / 2, h, z + d / 2)); };
for (const [x, z, w, h, d] of [[-6, -6, 3, 1.1, 0.8], [5, -9, 3.4, 1.1, 0.8], [0, -16, 4, 1.2, 0.9], [-12, -18, 1, 2.4, 4], [12, -20, 2.4, 2.4, 2.4], [-5, -26, 3, 1.1, 0.8], [6, -28, 3.6, 1.1, 0.8], [15, -8, 0.8, 1.1, 3], [-15, -8, 0.8, 1.1, 3]]) box(x, z, w, h, d, 0xb9b3ab);
box(-32, -30, 16, 30, 16, 0xa9b6bf); box(34, -40, 18, 42, 18, 0xc4b7a6); b.scene.add(new THREE.Mesh(g.build(), toonVC()));
const pl = G.combat.player; G.combat.add(pl); pl.takeDamage = function (n) { this.hp -= n; (window as any).hits++; }; (window as any).hits = 0;
const hands = new HandsView(), weapons = new FootWeapons(), foes = new FootEnemies(); weapons.setActive(walk); if (!walk) hands.setGloveVisible(q.has('hands'));
Object.assign(window as any, { hands, weapons, foes, V });
if (scene === 'models') { const s = (p: any, y: number, st?: any) => { p.yaw = p.aimYaw = y; Object.assign(p, st); return p; };
  s(foes.spawnSoldier(V(-3, 0, 0), 'ally'), 0); s(foes.spawnSoldier(V(-2, 0, 0), 'ally'), 0.3, { aim: 1 }); s(foes.spawnSoldier(V(-1, 0, 0), 'ally'), 0.5, { run: 4.3, phase: 0.8 }); s(foes.spawnSoldier(V(-4, 0, 0), 'ally'), 0.2, { cheer: 1 });
  s(foes.spawnSoldier(V(0, 0, 0), 'enemy'), 0); s(foes.spawnSoldier(V(1, 0, 0), 'enemy'), 0.4, { aim: 1, kneel: 1 }); s(foes.spawnSoldier(V(2, 0, 0), 'enemy'), -0.8, { run: 4.3, phase: 2.3 });
  const d = s(foes.spawnDrone(V(3.6, 0, -0.5)), 0.4); d.pos.y = 1.6; const p = foes.spawnSpider(V(6.4, 0, -1)); if (p) { p.yaw = p.aimYaw = 0.5; p.feet!.forEach((f, i) => (foes as any).home(p, i, f.p)); } }
const wave = (n = 1) => { for (let i = 0; i < 3 + n; i++) foes.spawnSoldier(V((i - 2) * 6 + Math.random() * 3, 0, -42 - Math.random() * 6), 'enemy'); for (let i = 0; i < 2 + n; i++) foes.spawnDrone(V((i - 1) * 9, 0, -36)); foes.spawnSpider(V(n % 2 ? 10 : -10, 0, -38)); };
(window as any).wave = wave; let w = 1;
if (scene === 'battle') { for (let i = 0; i < 4; i++) foes.spawnSoldier(V(-7 + i * 4.5, 0, -3), 'ally'); wave(w); weapons.spawnCrate(V(3, 0, -2.5)); }
let yaw = 0, pitch = 0, vy = 0; const root = G.rig.root, vel = V(0, 0, 0); if (walk) { root.position.set(0, 0, 0); b.camera.position.set(0, 1.65, 0); b.camera.rotation.set(0, 0, 0); }
(window as any).look = (y: number, p: number) => { yaw = y; pitch = p; };
const vrp = { r: V(0.17, 1.38, -0.42), l: V(-0.2, 1.3, -0.45), rq: new THREE.Euler(0, 0, 0), lq: new THREE.Euler(0.2, -0.3, 0) }; (window as any).vrp = vrp;
let perfT = 0, perfN = 0;
b.onUpdate = dt => {
  const i = G.input; if (vr) { (i as any).vr = true; i.hands[0].localPos.copy(vrp.l); i.hands[1].localPos.copy(vrp.r); i.hands[0].localQuat.setFromEuler(vrp.lq); i.hands[1].localQuat.setFromEuler(vrp.rq); }
  if (walk) {
    yaw -= i.mouse.x + i.look.x * dt * 2; pitch = Math.max(-1.4, Math.min(1.4, pitch - i.mouse.y)); b.camera.rotation.set(pitch, yaw, 0, 'YXZ');
    vel.set(i.move.x, 0, -i.move.y).applyAxisAngle(V(0, 1, 0), yaw).multiplyScalar(i.held('stickL') ? 6.5 : 4); root.position.addScaledVector(vel, dt); G.world.resolve(root.position, 0.35, 1.8);
    const f = G.world.floorHeight(root.position.x, root.position.z, root.position.y + 0.5); if (i.key('Space') && root.position.y <= f + 0.01) vy = 4.5; vy -= 9.8 * dt; root.position.y += vy * dt; if (root.position.y < f) { root.position.y = f; vy = 0; }
    pl.pos.copy(root.position); pl.vel.copy(vel); if (i.pressed('a')) for (const it of G.interactables) if (it.enabled() && it.pos().distanceTo(root.position) < it.radius) it.onUse(1);
  } else pl.pos.set(0, 0, 400);
  const t = performance.now(); hands.update(dt); weapons.update(dt); if (still) (foes as any).draw(); else foes.update(dt); perfT += performance.now() - t; perfN++; (window as any).ms = perfT / perfN;
  if (scene === 'battle' && !foes.count('enemy')) { foes.cheerAll(4); wave(++w); }
};

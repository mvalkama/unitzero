import * as THREE from 'three';
import { G } from '../core/G';
import type { Collider, Target, WorldAPI } from '../core/types';
import { Carrier, SHIP } from './carrier';
import { Cruiser, FOE } from './cruiser';
import { Debris } from './debris';
import { SpaceSky } from './sky';
import { Solids, VOID } from './solids';
import { Dust, trails } from './trails';
export { SpaceUnit, type SpaceKind } from './SpaceUnit';
export { trails, type Trail } from './trails';

export interface SpaceWorld extends WorldAPI {
  setActive(on: boolean): void; setAscent(h: number): void;
  /** the ship rolls slowly until the planet fills the bay mouth */
  showPlanet(): void;
  start: { pos: THREE.Vector3; quat: THREE.Quaternion };
  carrier: { group: THREE.Group; corridor: THREE.Vector3[]; mouth: THREE.Vector3; approachDir: THREE.Vector3; cradle: { pos: THREE.Vector3; yaw: number }; footSpawn: THREE.Vector3; crew: import('../foot/Crew').Crew; /** where Hoshino's voice comes from */ officerHead: THREE.Vector3; setDoor(open01: number): void; setGuides(on: boolean): void };
  cruiser: { group: THREE.Group; arrive(): void; cores: Target[]; alive: boolean; onDestroyed: (() => void) | null };
  /** speed streaks around the head; setVel() overrides the measured head velocity for this frame */
  dust: { setVel(v: THREE.Vector3): void };
}
export function createSpace(scene: THREE.Scene): SpaceWorld {
  const group = new THREE.Group(); group.name = 'space'; group.visible = false; scene.add(group); const sol = new Solids(), sky = new SpaceSky(), far = new THREE.Group(), start = { pos: new THREE.Vector3(0, 20, 820), quat: new THREE.Quaternion() };
  const cx = SHIP.x, avoid = (p: THREE.Vector3, r: number) => {
    if (p.distanceTo(start.pos) < 130 + r) return true; const dz = Math.max(-240 - p.z, 0, p.z - 660); if (Math.hypot(p.x - cx, p.y - 30, dz) < 120 + r) return true; // corridor + carrier
    return Math.hypot(Math.max(0, Math.abs(p.x - FOE.x) - 150), p.y - FOE.y, p.z - FOE.z) < 105 + r || (p.x > FOE.x && Math.hypot(p.y - FOE.y, p.z - FOE.z) < 80 + r);
  };
  const carrier = new Carrier(sol), cruiser = new Cruiser(sol), debris = new Debris(sol, avoid), dust = new Dust(); sol.seal(); far.add(carrier.group, carrier.people, cruiser.group, debris.group); group.add(sky.mesh, far, dust.mesh);
  let h = 1, active = false; group.traverse(o => { o.castShadow = o.receiveShadow = false; });
  const W: SpaceWorld = {
    group, colliders: sol.colliders, ladders: carrier.ladders, buildings: [], start, carrier, cruiser, dust,
    addCollider(min, max, tag) { const c: Collider = { min: min.clone(), max: max.clone(), enabled: true, tag }; sol.colliders.push(c); return c; },
    groundHeight: () => VOID, floorHeight: (x, z, y) => sol.floor(x, z, y), raycast: (o, d, m) => sol.raycast(o, d, m), resolve: (p, r, ht, s) => sol.resolve(p, r, ht, s), damageAt: () => 0, knock: () => 0, wet: () => 0, crater: () => {}, showPlanet() { sky.lean = .9; }, collapseNear: () => false,
    setActive(on) { active = on; group.visible = on; trails().mesh.visible = on; }, 
    setAscent(k) { h = Math.max(0, Math.min(1, k)); sky.setAscent(h); const e = 1 - THREE.MathUtils.smoothstep(h, .72, 1); far.visible = h > .72; far.position.y = e * 2300; far.updateMatrixWorld(true); },
    update(dt) { trails().update(dt); if (!active) return; sky.update(dt); dust.fade = carrier.inside(G.rig.headPos) ? 0 : 1; dust.update(dt, h); if (!far.visible) return; debris.update(dt); carrier.update(dt); cruiser.update(dt); },
    reset() { cruiser.reset(); carrier.setDoor(0, true); carrier.setGuides(false); sky.resetLean(); W.setAscent(1); },
  };
  return W;
}

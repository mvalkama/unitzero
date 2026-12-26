import { createCamp } from './camp';
import * as THREE from 'three';
import type { WorldAPI } from '../core/types';
import { HELIPAD, RIVER } from '../core/layout';
import { G } from '../core/G';
import { makeFacadeArray } from './tex';
import { SunMap, U } from './mats';
import { createGround, groundHeight, slabHeight, PAD_R } from './ground';
import { createSky } from './sky';
import { createRiver } from './river';
import { Building, City, isPark } from './buildings';
import { Solids } from './solids';
import { Props } from './props';
import { Ambient } from './ambient';
import { Destruct, SPILL, mound } from './destruct';

export interface CityWorld extends WorldAPI {
  /** giant foot at pos: flattens / topples cars, lamps, poles, trees within radius */
  mechCrush(pos: THREE.Vector3, radius: number): void;
  /** something moving with vel (car) hits light props within radius */
  knock(pos: THREE.Vector3, vel: THREE.Vector3, radius: number): number;
  /** how deep a point is under water, 0 = dry */
  wet(pos: THREE.Vector3): number;
  /** scorch mark on the bridge deck, null removes it */
  crater(pos: THREE.Vector3 | null): void;
}

export function createWorld(scene: THREE.Scene): CityWorld {
  const group = new THREE.Group(); group.name = 'world'; scene.add(group);
  U.uFac.value = makeFacadeArray(); const sun = new SunMap(); U.uSh.value = sun.tex;
  createSky(group); const gr = createGround(group, isPark), city = new City(group, sun), solids = new Solids(); city.snapshot();
  for (const b of city.list) for (const p of b.parts) solids.add({ x0: p.x0, y0: 0, z0: p.z0, x1: p.x1, y1: p.h, z1: p.z1, kind: 'building', id: b.id, on: () => b.standing });
  const props = new Props(group, solids, city, sun, gr.pylonWires), des = new Destruct(group, city, props); const amb = new Ambient(group, props.fires, props.hazards); sun.full();
  const _d = new THREE.Vector3(), _c = new THREE.Vector3(), _r = new THREE.Vector3();
  const dist = (b: Building, x: number, y: number, z: number) => { let m = 1e9; for (const p of b.parts) m = Math.min(m, Math.hypot(Math.max(p.x0 - x, 0, x - p.x1), Math.max(y - p.h, 0), Math.max(p.z0 - z, 0, z - p.z1))); return m; };
  /** another building stands within a few metres of the falling side */
  const blocked = (b: Building, d: THREE.Vector3) => { const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, e = Math.abs(d.x) * (b.max.x - b.min.x) / 2 + Math.abs(d.z) * (b.max.z - b.min.z) / 2 + 5; return city.list.some(o => o !== b && o.standing && dist(o, cx + d.x * e, 2, cz + d.z * e) < 2); };
  const kill = (b: Building, dir?: THREE.Vector3) => des.start(b, dir, blocked);
  const api: CityWorld = {
    group, colliders: solids.colliders, ladders: [], buildings: city.list, groundHeight,
    addCollider(min, max, tag) { const c = { min: min.clone(), max: max.clone(), enabled: true, tag }; solids.colliders.push(c); return c; },
    floorHeight(x, z, maxY) {
      let h = groundHeight(x, z) + slabHeight(x, z); if (Math.hypot(x - HELIPAD.x, z - HELIPAD.z) < PAD_R && maxY >= HELIPAD.y) h = HELIPAD.y;
      if (Math.abs(x) < 236 && Math.abs(z) < 236) for (const b of city.list) if (b.rub > 0 && x > b.min.x - SPILL && x < b.max.x + SPILL && z > b.min.z - SPILL && z < b.max.z + SPILL) { const y = .1 + b.rub * mound((x - (b.min.x + b.max.x) / 2) / ((b.max.x - b.min.x) / 2 + SPILL), (z - (b.min.z + b.max.z) / 2) / ((b.max.z - b.min.z) / 2 + SPILL)); if (y > h && y <= maxY) h = y; }
      return solids.top(x, z, maxY, h);
    },
    raycast: (o, d, m, ig) => solids.raycast(o, d, m, ig),
    resolve: (p, r, h, s) => solids.resolve(p, r, h, s),
    damageAt(point, radius, amount, dir) {
      let n = 0; _c.copy(point); if (dir) _d.copy(dir); props.blast(_c, radius, amount);
      for (const b of city.list) {
        if (!b.standing || _c.x < b.min.x - radius || _c.x > b.max.x + radius || _c.z < b.min.z - radius || _c.z > b.max.z + radius) continue;
        const q = dist(b, _c.x, _c.y, _c.z); if (q >= radius) continue; b.hp -= amount * (1 - .6 * q / radius);
        if (amount >= 20) des.wound(b, _c, Math.max(.6, Math.min(3.6, Math.sqrt(amount / 24))));
        const k = b.hp / b.maxHp;
        if (b.hp <= 0) { if (dir) _r.copy(_d); else _r.set((b.min.x + b.max.x) / 2 - _c.x, 0, (b.min.z + b.max.z) / 2 - _c.z); kill(b, _r); n++; }
        else if (k < .62 && b.stage === 0) { b.stage = 1; city.scorch(b, .82); G.fx.smokeColumn(_r.copy(_c), 3, 6); G.audio.play('glass', { pos: _r.clone(), size: 30 }); }
        else if (k < .32 && b.stage < 2) { b.stage = 2; city.scorch(b, .74); G.fx.smokeColumn(_r.copy(_c), 4, 6); G.audio.play('metal_groan', { pos: _r.clone(), size: 40 }); }
      }
      return n;
    },
    collapseNear(x, z, maxDist, dir) { let m = maxDist, f: Building | null = null; for (const b of city.list) if (b.standing) { const q = dist(b, x, 0, z); if (q <= m) { m = q; f = b; } } if (!f) return false; kill(f, dir); return true; },
    mechCrush: (p, r) => props.crush(p, r), knock: (p, v, r) => props.knock(p, v, r),
    wet: p => p.z > RIVER.z0 && p.z < RIVER.z1 ? Math.max(0, RIVER.water - p.y) : 0, crater: p => river.crater(p),
    reset() { river.crater(null); city.reset(); props.reset(); des.reset(); sun.full(); },
    update(dt) { U.uTime.value = (U.uTime.value + dt) % 3600; amb.update(); city.lod(G.rig.headPos); props.update(dt); des.update(dt); sun.update(); },
  };
  const river = createRiver(group, api, sun); createCamp(group, api); sun.full();
  return api;
}

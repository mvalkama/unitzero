import * as THREE from 'three';
import type { AudioAPI, FXAPI, WorldAPI, Collider } from './types';
/** No-op/simple stand-ins so every module can be developed in isolation. */
export const stubFX = (): FXAPI => new Proxy({}, { get: () => () => {} }) as FXAPI;
export const stubAudio = (): AudioAPI => ({ resume: async () => {}, play() {}, loop: () => ({ set() {}, stop() {} }), music() {}, voice: () => 2, setMaster() {}, update() {} });
export function stubWorld(scene: THREE.Scene): WorldAPI {
  const group = new THREE.Group(); scene.add(group);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x59636b })); m.receiveShadow = true; group.add(m);
  const grid = new THREE.GridHelper(400, 40, 0x223344, 0x445566); grid.position.y = 0.02; group.add(grid);
  const colliders: Collider[] = [];
  const box = new THREE.Box3(), ray = new THREE.Ray(), out = new THREE.Vector3();
  return {
    group, colliders, ladders: [], buildings: [], knock: () => 0, wet: () => 0, crater: () => {},
    addCollider(min, max, tag) { const c = { min: min.clone(), max: max.clone(), enabled: true, tag }; colliders.push(c); return c; },
    groundHeight: () => 0,
    floorHeight(x, z, maxY) { let h = 0; for (const c of colliders) if (c.enabled && x >= c.min.x && x <= c.max.x && z >= c.min.z && z <= c.max.z && c.max.y <= maxY && c.max.y > h) h = c.max.y; return h; },
    raycast(o, d, max) {
      let t = max, nrm = new THREE.Vector3(0, 1, 0), kind: 'ground' | 'static' = 'ground', hit = false;
      if (d.y < 0 && o.y > 0) { const q = -o.y / d.y; if (q < t) { t = q; hit = true; } }
      ray.set(o, d); for (const c of colliders) if (c.enabled) { box.min.copy(c.min); box.max.copy(c.max); if (box.containsPoint(o)) continue; if (ray.intersectBox(box, out)) { const q = out.distanceTo(o); if (q < t) { t = q; hit = true; kind = 'static'; nrm.copy(d).negate(); } } }
      return hit ? { t, point: new THREE.Vector3().copy(o).addScaledVector(d, t), normal: nrm, kind } : null;
    },
    resolve(pos, r, h, step = 0.4) {
      let hit = false; for (const c of colliders) { if (!c.enabled || c.max.y < pos.y + step || c.min.y > pos.y + h) continue; const cx = THREE.MathUtils.clamp(pos.x, c.min.x, c.max.x), cz = THREE.MathUtils.clamp(pos.z, c.min.z, c.max.z); const dx = pos.x - cx, dz = pos.z - cz, q = Math.hypot(dx, dz); if (q < r) { hit = true; if (q > 1e-5) { pos.x = cx + dx / q * r; pos.z = cz + dz / q * r; } else { const a = pos.x - c.min.x, b = c.max.x - pos.x, e = pos.z - c.min.z, f = c.max.z - pos.z, m = Math.min(a, b, e, f); if (m === a) pos.x = c.min.x - r; else if (m === b) pos.x = c.max.x + r; else if (m === e) pos.z = c.min.z - r; else pos.z = c.max.z + r; } } } return hit;
    },
    damageAt: () => 0, collapseNear: () => false, reset() {}, update() {},
  };
}

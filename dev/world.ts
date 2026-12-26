import { bench } from './bench';
import { G } from '../src/core/G';
import { createWorld } from '../src/world';
const b = bench({ stubWorld: false });
const t0 = performance.now(); G.world = createWorld(b.scene); (window as any).loadMs = performance.now() - t0;
import('../src/fx').then((m: any) => { const f = m.createFX ?? m.default; if (f) G.fx = f(b.scene); }).catch(e => console.log(e));
/** ?hit: three mech beams into the building in front, logged */
(window as any).beams = () => { const V = (window as any).THREE.Vector3, o = new V(26, 13, 130), d = new V(-.42, .02, -1).normalize(), w = G.world; const r: any[] = []; for (let i = 0; i < 6; i++) { const h = w.raycast(o, d, 400); if (!h) break; const b = w.buildings[h.id!]; r.push([h.kind, h.id, b?.max.y, w.damageAt(h.point, 2.4, 220, d)]); if (r[i][3]) break; } return r; };
(window as any).suite = () => {
  const V = (window as any).THREE.Vector3, w: any = G.world, out: any = {}; G.quality.shadows = false; G.renderer.shadowMap.enabled = false; b.sun.castShadow = false;
  out.beams = (window as any).beams().length;
  let t = performance.now(), n = 0; for (let i = 0; i < 20000; i++) { const a = i * 2.4, o = new V(Math.sin(i) * 230, 1 + i % 40, Math.cos(i * 1.7) * 230); if (w.raycast(o, new V(Math.cos(a), -.05, Math.sin(a)).normalize(), 300)) n++; } out.rayUs = (performance.now() - t) / 20; out.rayHit = n;
  t = performance.now(); let bad = 0; const p = new V(); for (let i = 0; i < 20000; i++) { p.set(Math.sin(i) * 230, 0, Math.cos(i * 1.7) * 230); w.resolve(p, .35, 1.8); for (const q of w.buildings) if (q.standing && q.max.y > 0 && p.x > q.min.x + .01 && p.x < q.max.x - .01 && p.z > q.min.z + .01 && p.z < q.max.z - .01) { bad++; break; } } out.resolveBad = bad; out.resUs = (performance.now() - t) / 20;
  t = performance.now(); for (let i = 0; i < 20000; i++) w.floorHeight(Math.sin(i) * 230, Math.cos(i * 1.7) * 230, 2); out.floorUs = (performance.now() - t) / 20;
  const g = w.raycast(new V(400, 100, 200), new V(.3, -.8, .1).normalize(), 400); out.hillErr = g && g.point.y - w.groundHeight(g.point.x, g.point.z);
  // avenue + every street centre line must be free
  let block = 0; for (let i = 0; i < 10; i++) for (let k = -238; k < 238; k += 2) for (const s of [0, 1]) { const c = (i - 4.5) * 52; p.set(s ? k : c, 0, s ? c : k); if (w.resolve(p, 1.6, 2)) block++; } p.set(0, 0, 0); for (let z = -330; z < 240; z++) for (const x of [22.4, 26, 29.6]) { p.set(x, 0, z); if (w.resolve(p, 1.2, 2)) block++; } out.roadBlocked = block;
  const c = w.buildings.find((q: any) => q.standing && q.max.z < 104 && q.max.z > 90 && q.min.x > 30 && q.min.x < 50); if (c) w.damageAt(new V(c.min.x, 4, c.max.z - 6), 2.4, 220, new V(1, 0, 0));
  w.mechCrush(new V(20.5, 0, 104), 5); w.knock(new V(32, 0, 95), new V(4, 0, -18), 4); return out; };
(window as any).tris = () => { const o: any = {}; let T = 0; b.scene.traverse((m: any) => { if (!m.geometry || !m.visible) return; const g = m.geometry, n = Math.min(g.drawRange.count, g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3 * (m.isInstancedMesh ? m.count : 1); o[m.name || m.parent?.name || '?'] = (o[m.name || m.parent?.name || '?'] ?? 0) + Math.round(n); T += n; }); o.total = T; return o; };
(window as any).after = () => { const V = (window as any).THREE.Vector3, w: any = G.world; w.collapseNear(0, 90, 40, new V(1, 0, 0)); const c = w.buildings.find((q: any) => q.standing && q.min.x > 30 && q.min.x < 36 && q.max.z < 125 && q.max.z > 85); if (c) w.damageAt(new V(c.min.x, 6, c.max.z - 7), 2.4, 220, new V(1, 0, 0)); w.mechCrush(new V(31.6, 0, 104), 6); w.mechCrush(new V(48, 0, 130), 9); return c && [c.min, c.max]; };

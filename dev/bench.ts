import * as THREE from 'three';
import { initEngine, updateHead } from '../src/core/engine';
import { G } from '../src/core/G';
/** Isolated module bench: `const b = bench(); b.onUpdate = dt => ...`. Free-fly: WASD + click-drag lock + Space/Ctrl.
 *  URL params ?cam=x,y,z&at=x,y,z set the view. Sets window.G, window.bench. After each frame window.frames++ */
export function bench(o: { stubWorld?: boolean } = {}) {
  const e = initEngine(o), q = new URLSearchParams(location.search), num = (k: string, d: number[]) => (q.get(k)?.split(',').map(Number) ?? d) as [number, number, number];
  const root = G.rig.root, pos = new THREE.Vector3(...num('cam', [18, 10, 30])), at = new THREE.Vector3(...num('at', [0, 8, 0]));
  root.position.copy(pos); e.camera.position.set(0, 0, 0); e.camera.lookAt(at.clone().sub(pos)); 
  const eu = new THREE.Euler().setFromQuaternion(e.camera.quaternion, 'YXZ');
  const b = { ...e, onUpdate: (_dt: number) => {}, freeCam: true, time: 0 }; const w = window as any; w.G = G; w.bench = b; w.THREE = THREE; w.frames = 0;
  let last = performance.now();
  e.renderer.setAnimationLoop(() => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; G.dt = dt; G.time += dt; b.time += dt;
    G.input.update(dt); updateHead();
    if (b.freeCam) { eu.y -= G.input.mouse.x; eu.x -= G.input.mouse.y; e.camera.quaternion.setFromEuler(eu); const d = new THREE.Vector3(G.input.move.x, 0, -G.input.move.y).applyQuaternion(e.camera.quaternion); d.y += (G.input.key('Space') ? 1 : 0) - (G.input.key('ControlLeft') ? 1 : 0); root.position.addScaledVector(d, dt * 20); }
    b.onUpdate(dt); G.world?.update(dt); G.combat.update(dt); G.fx.update(dt); G.audio.update(dt);
    e.renderer.render(e.scene, e.camera); (G.input as any).endFrame(); w.frames++; w.info = { ...e.renderer.info.render };
  });
  return b;
}

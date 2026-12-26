import * as THREE from 'three';
import { G } from '../core/G';
import { clamp } from '../core/rng';

const V = THREE.Vector3, Q = THREE.Quaternion;
const h0 = new V(), hT = new V(), c = new V(), qT = new Q(), q = new Q(), pT = new V(), ci = new Q();
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
export interface GlideOpts { /** point the path bends towards, e.g. just outside a hatch */ via?: THREE.Vector3; /** eased progress 0..1 and current head position, once per frame */ step?: (k: number, head: THREE.Vector3) => void; done?: () => void }

/**
 * Carries the view from where the player was to wherever the current mode puts it. The mode keeps placing the rig every
 * frame as usual; the glide then moves it back along a curve, so a target that is itself moving is no problem.
 * Real head motion stays 1:1 throughout, and the rig scale is blended too (a giant's view shrinks to human size).
 */
export class Glide {
  active = false; private t = 0; private dur = 1; private first = false; private p0 = new V(); private q0 = new Q(); private s0 = 1; private head = new V(); private headQ = new Q(); private o: GlideOpts = {};
  /** remember the current view; call before switching mode */
  begin() { const r = G.rig.root; r.updateMatrixWorld(); this.s0 = r.scale.x; this.head.copy(G.camera.position).applyMatrix4(r.matrixWorld); this.headQ.copy(r.quaternion).multiply(G.camera.quaternion); }
  /** call after switching mode */
  start(o: GlideOpts) { this.o = o; this.active = this.first = true; this.t = 0; this.origin(); this.write(this.p0, this.q0, this.s0); }
  cancel() { this.active = false; this.o = {}; }
  /** rig pose that reproduces the remembered view with the camera as it is now */
  private origin() { this.q0.copy(this.headQ).multiply(ci.copy(G.camera.quaternion).invert()); this.p0.copy(this.head).sub(c.copy(G.camera.position).multiplyScalar(this.s0).applyQuaternion(this.q0)); }
  private write(p: THREE.Vector3, r: THREE.Quaternion, s: number) { const x = G.rig.root; x.position.copy(p); x.quaternion.copy(r); x.scale.setScalar(s); G.rig.scale = s; x.updateMatrixWorld(); }
  /** after the mode has placed the rig */
  update(dt: number) {
    if (!this.active) return; const r = G.rig.root, cam = G.camera.position; pT.copy(r.position); qT.copy(r.quaternion); const sT = r.scale.x; hT.copy(cam).multiplyScalar(sT).applyQuaternion(qT).add(pT);
    if (this.first) { this.first = false; this.origin(); const d = this.head.distanceTo(hT), a = this.q0.angleTo(qT); this.dur = clamp(Math.max(0.7 + d * 0.1, 0.5 + a * 0.5), 0.8, 2.4); } else this.t += dt;
    const k = smooth(this.t / this.dur); h0.copy(cam).multiplyScalar(this.s0).applyQuaternion(this.q0).add(this.p0);
    if (this.o.via) { const a = (1 - k) * (1 - k), b = 2 * k * (1 - k); c.copy(h0).multiplyScalar(a).addScaledVector(this.o.via, b).addScaledVector(hT, k * k); } else c.lerpVectors(h0, hT, k);
    const s = this.s0 ** (1 - k) * sT ** k; q.slerpQuaternions(this.q0, qT, k); this.o.step?.(k, c);
    if (this.t >= this.dur) { const f = this.o.done; this.cancel(); this.write(pT, qT, sT); f?.(); return; }
    this.write(pT.copy(c).sub(h0.copy(cam).multiplyScalar(s).applyQuaternion(q)), q, s);
  }
}

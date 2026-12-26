import * as THREE from 'three';
import { G } from '../core/G';
const e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
export const yawOf = (x: THREE.Quaternion) => e.setFromQuaternion(x, 'YXZ').y;

/** Places the XR/desktop rig so that the player's calibrated head position lands on a given world pose. */
export const Seat = {
  ref: new THREE.Vector3(0, 1.65, 0), refYaw: 0,
  /** slow averages of the head pose: where the BODY faces, even if the player is glancing sideways right now */
  body: { yaw: 0, pos: new THREE.Vector3(), n: 0 },
  track(dt: number) {
    if (!G.input.vr) { this.body.n = 0; return; } const b = this.body, y = yawOf(G.camera.quaternion), p = G.camera.position; if (!b.n) { b.yaw = y; b.pos.copy(p); } b.n++;
    b.yaw += Math.atan2(Math.sin(y - b.yaw), Math.cos(y - b.yaw)) * (1 - Math.exp(-dt / 5)); b.pos.lerp(p, 1 - Math.exp(-dt / 0.8));
  },
  get seated() { return G.input.vr && G.camera.position.y < 1.35; },
  /** current head pose becomes "sitting straight" */
  calibrate(exact = false) {
    if (G.input.vr) {
      this.ref.copy(G.camera.position); this.refYaw = yawOf(G.camera.quaternion);
      // in a chair the body cannot follow the head, so "forward" is the average facing, not the glance at the moment of boarding
      const b = this.body, d = Math.atan2(Math.sin(this.refYaw - b.yaw), Math.cos(this.refYaw - b.yaw)); if (!exact && this.seated && b.n > 120 && Math.abs(d) < 1.2) { this.refYaw = b.yaw; this.ref.copy(b.pos); }
    }
    else { this.ref.set(0, 1.65, 0); this.refYaw = 0; }
  },
  apply(pos: THREE.Vector3, quat: THREE.Quaternion, scale = 1) {
    const r = G.rig.root; G.rig.scale = scale; r.scale.setScalar(scale);
    r.quaternion.copy(quat).multiply(q.setFromAxisAngle(Y, -this.refYaw));
    r.position.copy(pos).sub(v.copy(this.ref).multiplyScalar(scale).applyQuaternion(r.quaternion));
    r.updateMatrixWorld();
  },
  /** hand/head rig-local -> seat frame (metres, origin = calibrated eye, -Z forward) */
  local(p: THREE.Vector3, out: THREE.Vector3) { return out.copy(p).sub(this.ref).applyQuaternion(q.setFromAxisAngle(Y, -this.refYaw)); },
  localQ(p: THREE.Quaternion, out: THREE.Quaternion) { return out.setFromAxisAngle(Y, -this.refYaw).multiply(p); },
  /** desktop mouse look; yaw/pitch relative to the seat */
  deskLook(maxYaw = Math.PI * 2) {
    if (G.input.vr) return; const r = G.rig;
    r.deskYaw = THREE.MathUtils.clamp(r.deskYaw - G.input.mouse.x, -maxYaw, maxYaw); r.deskPitch = THREE.MathUtils.clamp(r.deskPitch - G.input.mouse.y, -1.5, 1.5);
    G.camera.position.set(0, 1.65, 0); G.camera.quaternion.setFromEuler(e.set(r.deskPitch, r.deskYaw, 0, 'YXZ'));
  },
};

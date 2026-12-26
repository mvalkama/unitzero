import * as THREE from 'three';
import { G } from '../core/G';
import { damp } from '../core/rng';
import type { Mode } from '../core/types';
import { Seat } from './Seat';
import { settings } from './settings';
import type { Vehicle } from '../vehicles';

const p = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), t = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
export class VehicleMode implements Mode {
  chase = false; private cp = new THREE.Vector3(); private cy = 0; want = false; private hold = 0;
  constructor(public name: 'car' | 'heli', public v: Vehicle) {}
  enter() { Seat.calibrate(); G.rig.deskYaw = G.rig.deskPitch = 0; this.want = false; this.v.enter(); G.combat.player = this.v.body; this.snap(); }
  private snap() { this.cy = this.v.yaw; this.cp.copy(this.v.root.position); }
  exit() { this.v.exit(); }
  update(dt: number) {
    const v = this.v, I = G.input; Seat.deskLook(2.6); v.update(dt); v.root.updateMatrixWorld(true);
    if (I.held('stickR')) { this.hold += dt; if (this.hold > 0.7 && this.hold - dt <= 0.7) Seat.calibrate(true); } else { if (this.hold > 0 && this.hold < 0.7) { this.chase = !this.chase; this.snap(); G.audio.voice('os_view'); } this.hold = 0; }
    if (this.chase) {
      const d = Math.atan2(Math.sin(v.yaw - this.cy), Math.cos(v.yaw - this.cy)); this.cy += d * damp(3.5, dt); this.cp.lerp(v.root.position, damp(14, dt));
      p.set(Math.sin(this.cy) * v.chase.back, v.chase.up, Math.cos(this.cy) * v.chase.back).add(this.cp);
      t.copy(this.cp); t.y += v.chase.up * 0.45; const hit = G.world.raycast(t, q0(t, p), t.distanceTo(p)); if (hit) p.copy(hit.point).lerp(t, 0.08);
      p.y = Math.max(p.y, G.world.groundHeight(p.x, p.z) + 0.8); if (I.vr) q.setFromAxisAngle(up, this.cy); else q.setFromRotationMatrix(m.lookAt(p, t, up)); Seat.apply(p, q);
    } else { v.eye.matrixWorld.decompose(p, q, t); if (settings.levelHorizon) { e.setFromQuaternion(q, 'YXZ'); q.setFromEuler(e.set(0, e.y, 0, 'YXZ')); } Seat.apply(p, q); }
    if (I.pressed('a') && v.canExit()) this.want = true;
  }
}
const dd = new THREE.Vector3(); const q0 = (a: THREE.Vector3, b: THREE.Vector3) => dd.copy(b).sub(a).normalize();

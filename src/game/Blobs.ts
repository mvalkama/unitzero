import * as THREE from 'three';
import { G } from '../core/G';
import type { Target } from '../core/types';
const MAX = 40, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
/** Soft contact shadows, one draw call, for the headset profile where there are no realtime shadows. */
export class Blobs {
  private mesh: THREE.InstancedMesh; private n = 0;
  constructor() {
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: 'varying vec2 vP; void main(){ vP=position.xz*2.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 vP; void main(){ float d=1.-smoothstep(.25,1.,length(vP)); gl_FragColor=vec4(.05,.06,.16,d*.55); }' });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, MAX); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.count = 0; G.scene.add(this.mesh);
  }
  private put(t: Target) {
    if (this.n >= MAX || !t.alive) return; const h = G.world.floorHeight(t.pos.x, t.pos.z, t.pos.y + 1), up = t.pos.y - h; if (up > 45 || up < -2) return;
    const big = t.kind === 'mech' ? 2.1 : t.kind === 'vehicle' ? 1.7 : 1.5, k = t.radius * 2 * big * (1 + up * 0.03) * Math.max(0, 1 - up / 45), off = t.height * 0.12 + up * 0.4;
    p.set(t.pos.x - G.sunDir.x * off, h + 0.05, t.pos.z - G.sunDir.z * off); m.compose(p, q, s.set(k, 1, k)); this.mesh.setMatrixAt(this.n++, m);
  }
  update(on: boolean, extra: Target[]) { this.mesh.visible = on; if (!on) return; this.n = 0; for (const t of extra) this.put(t); for (const t of G.combat.targets) if (!extra.includes(t)) this.put(t); this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}

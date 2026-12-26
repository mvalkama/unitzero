import * as THREE from 'three';
import { GB } from '../core/geo';
import { toonRamp } from '../core/materials';

/** Overdrives the colour of the last `n` added parts: with the toon material they read as light sources (no extra draw call). */
export function glow(g: GB, k = 4, n = 1) {
  for (let i = g.parts.length - n; i < g.parts.length; i++) { const a = g.parts[i].attributes.color.array as Float32Array; for (let j = 0; j < a.length; j++) a[j] *= k; }
  return g;
}
/** mirror a non-indexed geometry across X in place */
export function mirrorX(g: THREE.BufferGeometry) {
  for (const key of ['position', 'normal']) { const a = g.attributes[key]; for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i)); }
  for (const key in g.attributes) {
    const at = g.attributes[key], s = at.itemSize, a = at.array as any;
    for (let t = 0; t + 2 < at.count; t += 3) for (let c = 0; c < s; c++) { const i = (t + 1) * s + c, j = (t + 2) * s + c, q = a[i]; a[i] = a[j]; a[j] = q; }
  }
  g.computeBoundingSphere(); return g;
}

const _d = new THREE.Vector3(), _p = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
/** Two-bone IK. Writes joint to `k` and the reachable end to `end`. */
export function ik2(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, k: THREE.Vector3, end: THREE.Vector3) {
  _d.copy(b).sub(a); const L = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 0.02, _d.length())); _d.normalize();
  const q = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - q * q));
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  k.copy(a).addScaledVector(_d, q).addScaledVector(_p, h); end.copy(a).addScaledVector(_d, L);
}
/** Matrix for a limb modelled from the origin along -Y with its front towards -Z */
export function limb(out: THREE.Matrix4, from: THREE.Vector3, to: THREE.Vector3, front: THREE.Vector3) {
  Y.copy(from).sub(to).normalize(); Z.copy(front).negate(); Z.addScaledVector(Y, -Z.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(Y.y, -Y.x, 0.01); Z.normalize(); X.crossVectors(Y, Z);
  return out.makeBasis(X, Y, Z).setPosition(from);
}

/** Toon material with two palettes (attributes color / colorB) chosen per instance: iState = (palette 0..1, white flash 0..1) */
let mat: THREE.MeshToonMaterial | null = null;
function unitMaterial() {
  if (mat) return mat;
  mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  mat.onBeforeCompile = s => {
    s.vertexShader = 'attribute vec3 colorB;\nattribute vec2 iState;\n' + s.vertexShader.replace('#include <color_vertex>',
      '#include <color_vertex>\nvColor.rgb = mix(mix(color.rgb, colorB, iState.x), vec3(3.0, 2.6, 2.2), iState.y);');
  };
  mat.customProgramCacheKey = () => 'foot-units'; return mat;
}
/** One instanced part type, refilled every frame. */
export class Batch {
  mesh: THREE.InstancedMesh; n = 0; private st: THREE.InstancedBufferAttribute;
  constructor(parent: THREE.Object3D, public max: number, make: (g: GB, palette: 0 | 1) => void) {
    const a = new GB(), b = new GB(); make(a, 0); make(b, 1); const g = a.build(), gb = b.build();
    g.setAttribute('colorB', gb.attributes.color); this.st = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); this.st.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iState', this.st);
    this.mesh = new THREE.InstancedMesh(g, unitMaterial(), max); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = false; this.mesh.visible = false; parent.add(this.mesh);
  }
  push(m: THREE.Matrix4, pal: number, flash: number) { if (this.n >= this.max) return; m.toArray(this.mesh.instanceMatrix.array, this.n * 16); this.st.setXY(this.n++, pal, flash); }
  flush() {
    const m = this.mesh; m.count = this.n; m.visible = this.n > 0;
    if (this.n) {
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, this.n * 16); m.instanceMatrix.needsUpdate = true;
      this.st.clearUpdateRanges(); this.st.addUpdateRange(0, this.n * 2); this.st.needsUpdate = true;
    }
    this.n = 0;
  }
}

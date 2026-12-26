import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
type V3 = [number, number, number];
/** Merges coloured primitives into ONE geometry (position, normal, color [, skinIndex/skinWeight]).
 *  Hard-surface kitbashing: `new GB().box(...).cyl(...).build()` + toonVC() = 1 draw call. */
export class GB {
  parts: THREE.BufferGeometry[] = [];
  bone = -1;
  private m = new THREE.Matrix4();
  /** following parts are rigidly bound to this bone index */
  setBone(i: number) { this.bone = i; return this; }
  add(g: THREE.BufferGeometry, color: number, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    let n = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    this.m.compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
    n.applyMatrix4(this.m);
    const c = new THREE.Color(color), cnt = n.attributes.position.count, a = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    n.setAttribute('color', new THREE.BufferAttribute(a, 3));
    if (this.bone >= 0) {
      const si = new Uint16Array(cnt * 4), sw = new Float32Array(cnt * 4);
      for (let i = 0; i < cnt; i++) { si[i * 4] = this.bone; sw[i * 4] = 1; }
      n.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      n.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    }
    this.parts.push(n); return this;
  }
  box(w: number, h: number, d: number, color: number, pos?: V3, rot?: V3) { return this.add(new THREE.BoxGeometry(w, h, d), color, pos, rot); }
  /** box whose top (+Y) face is scaled by (tx,tz) and shifted: armour plates, wedges */
  taper(w: number, h: number, d: number, tx: number, tz: number, color: number, pos?: V3, rot?: V3, shiftX = 0, shiftZ = 0) {
    const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * tx + shiftX); p.setZ(i, p.getZ(i) * tz + shiftZ); }
    const n = g.toNonIndexed(); n.computeVertexNormals(); return this.add(n, color, pos, rot);
  }
  cyl(rTop: number, rBot: number, h: number, color: number, pos?: V3, rot?: V3, seg = 10) { return this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg), color, pos, rot); }
  sphere(r: number, color: number, pos?: V3, scale?: V3, seg = 10) { return this.add(new THREE.SphereGeometry(r, seg, Math.max(5, seg * 0.6 | 0)), color, pos, [0, 0, 0], scale); }
  torus(r: number, tube: number, color: number, pos?: V3, rot?: V3, seg = 20) { return this.add(new THREE.TorusGeometry(r, tube, 6, seg), color, pos, rot); }
  build() { const g = mergeGeometries(this.parts, false)!; this.parts.forEach(p => p.dispose()); this.parts = []; g.computeBoundingSphere(); return g; }
}

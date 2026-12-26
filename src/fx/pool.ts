import * as THREE from 'three';
/** Fixed-size GPU instance pool. Slots are filled lowest-first so `instanceCount` stays tight; data is only uploaded for slots
 *  written since the last render. All animation happens in the vertex shader from birth data. */
export class Pool {
  data: Float32Array; death: Float32Array; count = 0; mesh: THREE.Mesh; dirty = false;
  private buf: THREE.InstancedInterleavedBuffer; private geo: THREE.InstancedBufferGeometry;
  private low = 0; private range = { start: 0, count: 0 };
  constructor(name: string, base: THREE.BufferGeometry, mat: THREE.Material, public cap: number, public stride: number, order = 0) {
    this.data = new Float32Array(cap * stride); this.death = new Float32Array(cap).fill(-1);
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setIndex(base.index); for (const k of ['position', 'normal']) if (base.attributes[k]) g.setAttribute(k, base.attributes[k]);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, stride, 1); this.buf.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < stride / 4; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = this.mesh = new THREE.Mesh(g, mat); m.name = 'fx-' + name; m.frustumCulled = false; m.renderOrder = order; m.visible = false;
    m.matrixAutoUpdate = false; m.raycast = () => {};
  }
  /** mark slots [a, a+n) for upload; merges with a not yet consumed range */
  touch(a: number, n: number) {
    const u = this.buf.updateRanges, r = this.range, s = a * this.stride, e = s + n * this.stride;
    if (u.length === 0) { r.start = s; r.count = e - s; u.push(r); }
    else { const x = Math.min(r.start, s), y = Math.max(r.start + r.count, e); r.start = x; r.count = y - x; }
    this.buf.needsUpdate = true;
  }
  /** reserve a slot living until `until`; returns the float offset into data */
  alloc(until: number): number {
    let i = this.low; const d = this.death;
    while (i < this.count && d[i] >= 0) i++;
    if (i >= this.cap) { // full: replace the one closest to dying out of a few samples
      i = (Math.random() * this.cap) | 0;
      for (let k = 0; k < 10; k++) { const j = (Math.random() * this.cap) | 0; if (d[j] < d[i]) i = j; }
      this.low = this.cap;
    } else this.low = i + 1;
    if (i >= this.count) this.count = i + 1;
    d[i] = until; this.touch(i, 1);
    return i * this.stride;
  }
  sweep(now: number) {
    const d = this.death;
    for (let i = 0; i < this.count; i++) if (d[i] >= 0 && d[i] <= now) { d[i] = -1; if (i < this.low) this.low = i; }
    while (this.count > 0 && d[this.count - 1] < 0) this.count--;
    if (this.low > this.count) this.low = this.count;
    this.show(this.count);
  }
  show(n: number) { this.geo.instanceCount = n; this.mesh.visible = n > 0; }
}

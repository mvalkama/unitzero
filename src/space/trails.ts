import * as THREE from 'three';
import { G } from '../core/G';
/** Long glowing ribbons behind fast flyers: every trail in one draw call. */
const NT = 20, NP = 30, STEP = .045;
export interface Trail { push(p: THREE.Vector3, k: number): void; free(): void }
class Slot { p = new Float32Array(NP * 4); n = 0; t = 0; used = false; dying = false; w = 1; c = new THREE.Color(); }
class Trails {
  mesh: THREE.Mesh; private s: Slot[] = []; private pos: THREE.BufferAttribute; private dir: THREE.BufferAttribute; private col: THREE.BufferAttribute; private g = new THREE.BufferGeometry(); private dt = .014;
  constructor() {
    const n = NT * NP * 2; const a = (k: number) => { const b = new THREE.BufferAttribute(new Float32Array(n * k), k); b.setUsage(THREE.DynamicDrawUsage); return b; };
    this.g.setAttribute('position', this.pos = a(3)); this.g.setAttribute('dir', this.dir = a(4)); this.g.setAttribute('col', this.col = a(4));
    const ix: number[] = []; for (let t = 0; t < NT; t++) for (let i = 0; i + 1 < NP; i++) { const o = (t * NP + i) * 2; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } this.g.setIndex(ix);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: `attribute vec4 dir,col; varying vec4 c; varying float s; void main(){ vec4 p=viewMatrix*vec4(position,1.); vec3 d=mat3(viewMatrix)*dir.xyz; vec3 n=cross(d,p.xyz); float l=length(n); n=l>1e-4?n/l:vec3(0.); s=dir.w; float w=max(col.a,-p.z*.0012); p.xyz+=n*w*sign(s); c=vec4(col.rgb,abs(s)-1.); gl_Position=projectionMatrix*p; s=sign(s); }`,
      fragmentShader: `varying vec4 c; varying float s; void main(){ float e=1.-abs(s); float k=smoothstep(0.,.9,e); gl_FragColor=vec4((c.rgb*k+vec3(1.)*smoothstep(.55,1.,e)*.7*c.a)*c.a,1.); }` });
    this.mesh = new THREE.Mesh(this.g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'trails'; for (let i = 0; i < NT; i++) this.s.push(new Slot());
  }
  alloc(color: number, width: number): Trail | null {
    const s = this.s.find(q => !q.used); if (!s) return null; s.used = true; s.dying = false; s.n = 0; s.t = 0; s.w = width; s.c.setHex(color);
    return {
      push: (p, k) => { // p.w = strength
        const a = s.p; if (!s.n) { s.n = 1; } s.t += this.dt; if (s.t > STEP || s.n < 2) { s.t = 0; a.copyWithin(4, 0, (NP - 1) * 4); if (s.n < NP) s.n++; } a[0] = p.x; a[1] = p.y; a[2] = p.z; a[3] = k; },
      free: () => { s.dying = true; },
    };
  }
  update(dt: number) {
    this.dt = dt; const P = this.pos.array as Float32Array, D = this.dir.array as Float32Array, C = this.col.array as Float32Array; let any = false;
    for (let t = 0; t < NT; t++) {
      const s = this.s[t], a = s.p; if (s.dying && s.used) { s.t += dt; if (s.t > STEP * .6) { s.t = 0; s.n--; } if (s.n < 2) s.used = s.dying = false; }
      if (s.used && s.n > 1) any = true;
      for (let i = 0; i < NP; i++) {
        const j = s.used ? Math.min(i, s.n - 1) : 0, k = Math.min(j + 1, Math.max(0, s.n - 1)), h = Math.max(0, j - 1), o = (t * NP + i) * 2, x = a[j * 4], y = a[j * 4 + 1], z = a[j * 4 + 2], f = s.used && s.n > 1 ? 1 - i / (s.n - 1) : 0, al = Math.max(0, f) * a[j * 4 + 3] * (s.dying ? .7 : 1), w = s.w * (.25 + .75 * Math.max(0, f)) * (f > 0 ? 1 : 0);
        let dx = a[h * 4] - a[k * 4], dy = a[h * 4 + 1] - a[k * 4 + 1], dz = a[h * 4 + 2] - a[k * 4 + 2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        for (let q = 0; q < 2; q++) { const v = o + q, v3 = v * 3, v4 = v * 4; P[v3] = x; P[v3 + 1] = y; P[v3 + 2] = z; D[v4] = dx; D[v4 + 1] = dy; D[v4 + 2] = dz; D[v4 + 3] = (q ? 1 : -1) * (1 + al); C[v4] = s.c.r; C[v4 + 1] = s.c.g; C[v4 + 2] = s.c.b; C[v4 + 3] = w; }
      }
    }
    this.mesh.visible = any; if (any) { this.pos.needsUpdate = this.dir.needsUpdate = this.col.needsUpdate = true; }
  }
}
let T: Trails | null = null;
export const trails = () => { if (!T) { T = new Trails(); G.scene.add(T.mesh); } return T; };

/** Speed dust: motes wrapping around the head, stretched by head velocity. Gives motion cues in empty space. 1 draw. */
export class Dust {
  mesh: THREE.Mesh; fade = 1; private u = { c: { value: new THREE.Vector3() }, v: { value: new THREE.Vector3() }, k: { value: 1 }, sz: { value: 1 }, col: { value: new THREE.Color(0xbfd8ff) } }; private last = new THREE.Vector3(); private d = new THREE.Vector3(); private a = 1;
  constructor() {
    const N = 420, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(N * 4); for (let i = 0; i < N; i++) { a[i * 4] = Math.random(); a[i * 4 + 1] = Math.random(); a[i * 4 + 2] = Math.random(); a[i * 4 + 3] = i < 260 ? 1 : 4.5; } g.setAttribute('o', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: `attribute vec4 o; uniform vec3 c,v; uniform float k,sz; varying vec3 q; void main(){ float L=90.*o.w; vec3 r=mod(o.xyz*L-c,L)-.5*L; float dist=length(r);
vec3 st=v*.022*min(o.w,2.2); float sl=length(st); vec4 A=viewMatrix*vec4(c+r,1.); vec3 dv=mat3(viewMatrix)*st; vec3 ax=sl>.001?dv/sl:vec3(1.,0.,0.); vec3 n=cross(ax,normalize(A.xyz)); float nl=length(n); n=nl>.02?n/nl:vec3(0.,1.,0.);
float w=max(.022*o.w*sz,-A.z*.0011); A.xyz+=ax*position.x*(w+sl)+n*position.y*w;
float f=smoothstep(.5,.36,dist/L)*smoothstep(1.5,7.,dist)*k; q=vec3(position.xy,f*(.35+.65*min(1.,sl*1.2))/(1.+sl*.12)); gl_Position=projectionMatrix*A; if(f<.01) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: `uniform vec3 col; varying vec3 q; void main(){ float a=(1.-abs(q.y))*(1.-q.x*q.x)*q.z; gl_FragColor=vec4(col*a,1.); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'dust';
  }
  update(dt: number, ascent: number) {
    const h = G.rig.headPos; this.d.copy(h).sub(this.last); this.last.copy(h); const u = this.u; u.c.value.copy(h);
    if (dt > 0) { this.d.divideScalar(dt); if (this.d.lengthSq() < 500 * 500) u.v.value.lerp(this.d, 1 - Math.exp(-14 * dt)); }
    this.a += (this.fade - this.a) * Math.min(1, dt * 3); u.k.value = this.a * (1 + (1 - ascent) * .8); u.sz.value = 1 + (1 - ascent) * 3; this.mesh.visible = this.a > .02;
  }
  /** override the measured velocity (e.g. scripted ascent where the head does not move) */
  setVel(v: THREE.Vector3) { this.u.v.value.copy(v); }
}

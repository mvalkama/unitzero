import * as THREE from 'three';
import { G } from '../core/G';
import { toonVC, glowVC, toonLook } from '../core/materials';
import { clamp, damp, lerp, wrapPi } from '../core/rng';
import { design, thrusterDef, DIMS, PAL, type Dims, type MechPalette } from './design';
export type { MechPalette } from './design';

const V = THREE.Vector3, Q = THREE.Quaternion;
const v = new V(), v2 = new V(), v3 = new V(), v4 = new V(), ax = new V(), ay = new V(), az = new V(), S = new V(), E = new V(), W = new V(), pole = new V();
const q = new Q(), q2 = new Q(), q3 = new Q(), e = new THREE.Euler(), m = new THREE.Matrix4();
const UP = new V(0, 1, 0), FWD = new V(0, 0, -1), GRIP = new V(0, -.05, -.75);
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** time at which the blade passes the target, from playSlash() */
export const SLASH_HIT = 0.84;
/** slash keys in chest space (x mirrored by nothing: right hand). t, palm pos, blade dir, torso yaw, torso pitch */
type Key = [number, number, number, number, number, number, number, number, number];
const SLASH: Key[][] = [
  [[0, 3.6, 0, -3.4, .2, .8, -.6, 0, 0], [.55, 4.6, 6.6, .4, .5, .8, .5, -.65, .1], [.7, 4.6, 6.7, .5, .5, .75, .6, -.7, .12], [.84, 1.2, 3.4, -5.2, -.15, .15, -1, .1, -.2], [.98, -3.2, -.8, -3.2, -.8, -.55, -.3, .75, -.32], [1.3, -3.0, -1.0, -3, -.8, -.5, -.3, .7, -.3], [1.7, 3.6, 0, -3.4, .2, .8, -.6, 0, 0]],
  [[0, 3.6, 0, -3.4, .2, .8, -.6, 0, 0], [.55, -3.4, 3.2, -2.2, -.9, .25, .5, .85, .05], [.7, -3.5, 3.2, -2, -.9, .22, .6, .9, .05], [.84, .6, 2.6, -5.4, -.1, .02, -1, .1, -.1], [.98, 5.6, 2.2, -1.6, 1, -.1, .1, -.8, -.12], [1.3, 5.5, 1.8, -1.4, 1, -.15, .1, -.75, -.1], [1.7, 3.6, 0, -3.4, .2, .8, -.6, 0, 0]],
  [[0, 3.6, 0, -3.4, .2, .8, -.6, 0, 0], [.55, 1.6, 7.6, -.8, 0, .75, .75, -.1, .22], [.7, 1.6, 7.8, -.6, 0, .6, .85, -.1, .26], [.84, 1.0, 3.6, -5.4, 0, .1, -1, 0, -.25], [.98, .8, -.6, -4.4, 0, -.75, -.7, .05, -.45], [1.3, .8, -.8, -4.2, 0, -.75, -.65, .05, -.42], [1.7, 3.6, 0, -3.4, .2, .8, -.6, 0, 0]],
];
interface Foot { pos: THREE.Vector3; yaw: number; from: THREE.Vector3; fromYaw: number; to: THREE.Vector3; toYaw: number; swing: boolean; t: number; dur: number; pitch: number; blend: number; cur: THREE.Vector3; curYaw: number; h: number }

let shellGeo: THREE.BufferGeometry | null = null;
/** skinning with a single bone fetch: 4x fewer texture reads on Quest */
function rigid<T extends THREE.Material>(mat: T, kind: 'toon' | 'glow' | 'ink'): T {
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <skinbase_vertex>', '#ifdef USE_SKINNING\n mat4 boneM = bindMatrixInverse * getBoneMatrix(skinIndex.x) * bindMatrix;\n#endif')
      .replace('#include <skinnormal_vertex>', '#ifdef USE_SKINNING\n objectNormal = mat3(boneM) * objectNormal;\n#endif').replace('#include <skinning_vertex>', '#ifdef USE_SKINNING\n transformed = (boneM * vec4(transformed, 1.0)).xyz;\n#endif');
    if (kind === 'toon') { // feet sit in dust and shade, shoulders catch the sky
      s.vertexShader = 'varying float vLift;\n' + s.vertexShader.replace('#include <project_vertex>', 'vLift = clamp(transformed.y / 17.0, 0.0, 1.0);\n#include <project_vertex>');
      s.fragmentShader = 'varying float vLift;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(vec3(0.74, 0.76, 0.86), vec3(1.05, 1.04, 1.02), smoothstep(0.0, 0.8, vLift));'); toonLook(s, true);
    }
    if (kind === 'ink') s.vertexShader = 'attribute vec3 aOut;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec3 inkN = aOut;
      #ifdef USE_SKINNING
        inkN = mat3(boneM) * inkN;
      #endif
      mvPosition.xyz += normalize(normalMatrix * inkN) * length(mvPosition.xyz) * 0.0013; gl_Position = projectionMatrix * mvPosition;`).replace('#include <begin_vertex>', '#include <begin_vertex>\n').replace('#include <skinning_vertex>', '#include <skinning_vertex>');
  }; mat.customProgramCacheKey = () => 'mechRigid-' + kind; return mat;
}
let inkMat: THREE.MeshBasicMaterial | null = null; const inkGeo = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** hull geometry with normals averaged per position and bone, so the ink line stays closed at hard edges */
function inkOf(g: THREE.BufferGeometry) {
  let o = inkGeo.get(g); if (o) return o; const P = g.attributes.position, N = g.attributes.normal, B = g.attributes.skinIndex, sum = new Map<string, THREE.Vector3>(), keys: string[] = [], out = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 200)},${Math.round(P.getY(i) * 200)},${Math.round(P.getZ(i) * 200)},${B.getX(i)}`; keys.push(k); let a = sum.get(k); if (!a) sum.set(k, a = new V()); v.fromBufferAttribute(N, i); if (a.lengthSq() === 0 || v.dot(a) < 0.999 * a.length()) a.add(v); }
  for (let i = 0; i < P.count; i++) { v.copy(sum.get(keys[i])!); if (v.lengthSq() < 1e-6) v.fromBufferAttribute(N, i); v.normalize().toArray(out, i * 3); }
  o = new THREE.BufferGeometry(); o.setIndex(g.index); for (const k of ['position', 'skinIndex', 'skinWeight']) if (g.attributes[k]) o.setAttribute(k, g.attributes[k]); o.setAttribute('aOut', new THREE.BufferAttribute(out, 3)); inkGeo.set(g, o); return o;
}

export class MechModel {
  root = new THREE.Group(); cockpitAnchor = new THREE.Object3D(); hatchPoint = new THREE.Object3D(); muzzle = new THREE.Object3D(); cannon: THREE.Object3D | null = null;
  saberTip = new THREE.Object3D(); saberBase = new THREE.Object3D(); missilePods: THREE.Object3D[] = []; thrusters: THREE.Object3D[] = []; footL: THREE.Object3D; footR: THREE.Object3D;
  /** relative flame size of thrusters[i] */ thrusterSize: number[] = [];
  onStep: ((side: 0 | 1, pos: THREE.Vector3) => void) | null = null;
  power = 1;
  /** 0..1 glowing ball at the rifle muzzle (attack telegraph) */ charge = 0;
  /** called once when a falling mech hits the ground */ onFallImpact: ((dir: THREE.Vector3) => void) | null = null;
  readonly dims: Dims; readonly tris: number[];
  private body = new THREE.Group(); private b: Record<string, THREE.Bone> = {}; private rest: Record<string, THREE.Vector3> = {};
  private toon: THREE.MeshToonMaterial; private glow: THREE.MeshBasicMaterial; private shellMat: THREE.MeshBasicMaterial; private detail: THREE.SkinnedMesh; private ink: THREE.SkinnedMesh; private shell: THREE.Mesh; private skel: THREE.Skeleton;
  private f: [Foot, Foot]; private init = false; private moving = false; private nextFoot = 0;
  private pv = new V(); private acc = new V(); private lv = new V(); private lean = new THREE.Vector2(); private leanV = new THREE.Vector2(); private twist = 0; private twistV = 0; private drop = 0; private dropV = 0; private hipY: number; private sway = 0; private hipTwist = 0; private air = 0; private boostK = 0; private wasGround = true; private t = Math.random() * 10; private stride = 0; private strideS = 0;
  private hand: ({ p: THREE.Vector3; q: THREE.Quaternion | null } | null)[] = [null, null]; private hStore = [new V(), new V()]; private hqStore = [new Q(), new Q()];
  private hp = [new V(-4.2, 7.2, -.6), new V(4.4, 8.6, -2.8)]; private hv = [new V(), new V()]; private hq = [new Q(), new Q()]; private chestM = new THREE.Matrix4(); private chestQ = new Q(); private hipM = new THREE.Matrix4(); private hipQ = new Q();
  private aim: THREE.Vector3 | null = null; private aimP = new V(); private aimK = 0; private aimYaw = 0; private aimPitch = 0; private headYaw = 0; private headPitch = 0;
  private weapon: 'rifle' | 'saber' | 'none' = 'rifle'; private blade = 0; private saberTilt = 0; private grip = [0, 0]; private fp = false; private flashT = 0; private pw = 1; private pflash = 0; private slash = -1; private slashKind = 0; private slashYaw = 0; private slashPitch = 0; private hatchO = 0; private fallT = -1; private fallDir = new V(0, 0, 1); private fallAxis = new V(1, 0, 0); private fallHit = false; 

  constructor(readonly palette: MechPalette) {
    const D = this.dims = DIMS[palette], d = design(palette), c = PAL[palette]; this.tris = d.tris; this.hipY = D.hipY;
    this.root.name = 'mech-' + palette; this.root.scale.setScalar(D.scale); this.root.add(this.body);
    const bones = d.def.map(([n, p, r]) => { const b = new THREE.Bone(); b.name = n; b.position.set(...r); this.b[n] = b; this.rest[n] = b.position.clone(); (p ? this.b[p] : this.body).add(b); return b; });
    this.skel = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    this.toon = rigid(toonVC().clone(), 'toon'); this.glow = rigid(glowVC().clone(), 'glow');
    const mk = (g: THREE.BufferGeometry, mat: THREE.Material, sh: boolean) => { const s = new THREE.SkinnedMesh(g, mat); s.bind(this.skel, new THREE.Matrix4()); s.boundingSphere = new THREE.Sphere(new V(0, 9, 0), 24); s.castShadow = sh; s.receiveShadow = mat === this.toon; this.root.add(s); return s; };
    mk(d.geos[0], this.toon, true); this.detail = mk(d.geos[1], this.toon, false); mk(d.geos[2], this.glow, false);
    inkMat ??= rigid(new THREE.MeshBasicMaterial({ color: 0x10131f, side: THREE.BackSide }), 'ink'); this.ink = mk(inkOf(d.geos[0]), inkMat, false);
    shellGeo ??= new THREE.CylinderGeometry(.1, .32, 13.3, 8, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -6.6);
    this.shellMat = new THREE.MeshBasicMaterial({ color: c.shell, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); this.shell = new THREE.Mesh(shellGeo, this.shellMat); this.b.blade.add(this.shell);
    const at = (o: THREE.Object3D, p: string, x: number, y: number, z: number) => { o.position.set(x, y, z); this.b[p].add(o); return o; };
    at(this.cockpitAnchor, 'chest', 0, 3.6, -.8); at(this.hatchPoint, 'chest', 0, 2.4, -2.7); at(this.muzzle, 'rifle', 0, .85, -5.6); at(this.saberBase, 'blade', 0, 0, 0); at(this.saberTip, 'blade', 0, 0, -13);
    for (const x of [1.35, -1.35]) this.missilePods.push(at(new THREE.Object3D(), 'chest', x + (palette === 'heavy' ? -2.4 - x * .5 : 0), 5.4, .8)); if (palette === 'heavy') this.cannon = at(new THREE.Object3D(), 'chest', 2.3, 5.55, -6.3);
    for (const [bn, p, dir, s] of thrusterDef(palette)) { const o = at(new THREE.Object3D(), bn, ...p); o.quaternion.setFromUnitVectors(FWD, v.set(...dir).normalize()); this.thrusters.push(o); this.thrusterSize.push(s); }
    this.footL = at(new THREE.Object3D(), 'ft0', 0, -D.ankle, 0); this.footR = at(new THREE.Object3D(), 'ft1', 0, -D.ankle, 0);
    const ft = (): Foot => ({ pos: new V(), yaw: 0, from: new V(), fromYaw: 0, to: new V(), toYaw: 0, swing: false, t: 0, dur: 1, pitch: 0, blend: 1, cur: new V(), curYaw: 0, h: 0 }); this.f = [ft(), ft()];
    this.setHatch(0); this.setWeapon('rifle'); this.blade = 0;
  }
  // ------------------------------------------------------------ public controls
  setHatch(o: number) { this.hatchO = clamp(o, 0, 1); const a = smooth(0, .7, this.hatchO), b = smooth(.3, 1, this.hatchO); this.b.hatchT.rotation.x = 1.75 * a; this.b.hatchB.rotation.x = -1.6 * b; }
  setWeapon(w: 'rifle' | 'saber' | 'none') {
    const r = this.b.rifle, held = w === 'rifle', par = held ? this.b.ha1 : this.b.hips; if (r.parent !== par) par.add(r);
    if (held) { r.position.copy(this.rest.rifle); r.quaternion.identity(); } else { r.position.set(-1.6, .1, 2.75); r.rotation.set(0, Math.PI / 2, -.18, 'YXZ'); } // racked across the back of the waist
    this.weapon = w;
  }
  setHandTarget(side: 0 | 1, pos: THREE.Vector3 | null, quat?: THREE.Quaternion | null) { if (!pos) { if (this.hand[side]) { this.hv[side].set(0, 0, 0); } this.hand[side] = null; return; } this.hand[side] = { p: this.hStore[side].copy(pos), q: quat ? this.hqStore[side].copy(quat) : null }; }
  aimAt(p: THREE.Vector3 | null) { this.aim = p ? this.aimP.copy(p) : null; }
  setFirstPerson(on: boolean) { this.fp = on; const s = on ? 0 : 1; for (const n of ['chestG', 'head', 'hatchT', 'hatchB', 'wing0', 'wing1']) this.b[n].scale.setScalar(s); }
  /** inner hatch leaves stay visible to the pilot while the cockpit opens */
  showHatch() { for (const n of ['hatchT', 'hatchB']) this.b[n].scale.setScalar(1); }
  /** chest-space point -> world */
  chestPoint(x: number, y: number, z: number, out: THREE.Vector3) { return this.b.chest.localToWorld(out.set(x, y, z)); }
  flash() { this.flashT = .12; }
  /** knock the upper body around (hit reaction). dir = world push direction */
  impulse(dir: THREE.Vector3, k: number) { q.copy(this.root.quaternion).invert(); v.copy(dir).setY(0).applyQuaternion(q); this.leanV.x += v.z * k; this.leanV.y -= v.x * k; this.twistV += (Math.random() - .5) * k; this.dropV += k * 1.2; }
  playSlash(kind: 0 | 1 | 2) { this.slash = 0; this.slashKind = kind; return SLASH[kind][SLASH[kind].length - 1][0]; }
  get slashing() { return this.slash >= 0; }
  fall(dir: THREE.Vector3) { if (this.fallT >= 0) return; this.root.updateWorldMatrix(true, false); q.copy(this.root.quaternion).invert(); this.fallDir.copy(dir).setY(0); if (this.fallDir.lengthSq() < 1e-4) this.fallDir.set(0, 0, 1); this.fallDir.normalize(); v.copy(this.fallDir).applyQuaternion(q); this.fallAxis.crossVectors(UP, v).normalize(); this.fallT = 0; this.fallHit = false; this.power = 0; this.aim = null; this.slash = -1; this.hand = [null, null]; }
  dispose() { this.root.removeFromParent(); this.toon.dispose(); this.glow.dispose(); this.shellMat.dispose(); this.skel.dispose(); }

  // ------------------------------------------------------------ animation
  animate(dt: number, s: { vel: THREE.Vector3; yawRate: number; grounded: boolean; boost: boolean; crouch?: number }) {
    dt = clamp(dt, 1e-4, .06); this.t += dt; const D = this.dims, r = this.root; r.updateWorldMatrix(true, false); const sc = D.scale, yaw = e.setFromQuaternion(r.quaternion, 'YXZ').y, falling = this.fallT >= 0;
    // --- power, flash
    if (this.power > .5 && this.pw < .2) this.pflash = 1; this.pw += (this.power - this.pw) * damp(this.power > this.pw ? 2.5 : 5, dt); this.pflash = Math.max(0, this.pflash - dt * 1.4); const gl = .05 + .95 * this.pw + this.pflash * 1.6 * Math.abs(Math.sin(this.pflash * 14)); this.glow.color.setScalar(gl); this.flashT -= dt; this.toon.emissive.setScalar(this.flashT > 0 ? .55 : 0);
    const camD = v.setFromMatrixPosition(r.matrixWorld).distanceToSquared(v2.setFromMatrixPosition(G.camera.matrixWorld)), inkD = G.quality.vr ? 70 : 220; this.detail.visible = camD < 80 * 80; this.ink.visible = camD < inkD * inkD;
    // --- motion state in local axes
    const c = Math.cos(yaw), sn = Math.sin(yaw), loc = (o: THREE.Vector3, a: THREE.Vector3) => o.set((a.x * c - a.z * sn) / sc, a.y / sc, (a.x * sn + a.z * c) / sc);
    loc(v, s.vel); if (!this.init) this.pv.copy(v); v2.copy(v).sub(this.pv).divideScalar(dt).clampLength(0, 60); this.pv.copy(v); this.acc.lerp(v2, damp(7, dt)); this.lv.copy(v); const sp = Math.hypot(v.x, v.z);
    this.boostK += ((s.boost ? 1 : 0) - this.boostK) * damp(5, dt); this.air += ((!s.grounded || s.boost ? 1 : 0) - this.air) * damp(s.grounded && !s.boost ? 16 : 7, dt);
    const back = this.lv.z > sp * .35 && sp > .1, dirA = sp > .8 ? Math.atan2(-this.lv.x * (back ? -1 : 1), -this.lv.z * (back ? -1 : 1)) : 0; this.hipTwist += (clamp(dirA, -.65, .65) * (1 - this.air) - this.hipTwist) * damp(3.5, dt);
    const land = s.grounded && !s.boost; if (land && !this.wasGround) { this.dropV += clamp(-this.minVy * .45 + 3, 3, 13); this.replant(yaw); this.minVy = 0; } this.wasGround = land; if (!s.grounded) this.minVy = Math.min(this.minVy, s.vel.y);
    if (!this.init) { this.replant(yaw); for (const f of this.f) { f.blend = 1; f.cur.copy(f.pos); } this.init = true; }
    if (land && !falling) this.gait(dt, s.vel, s.yawRate, yaw, sp * sc);
    // --- feet world -> local
    m.copy(r.matrixWorld).invert(); const fl = [_f0, _f1]; let minHip = D.hipY; const reach = (D.thigh + D.shin) * .985; const air = smooth(0, 1, this.air);
    for (let i = 0; i < 2; i++) { const f = this.f[i], o = fl[i], x = i ? 1 : -1; f.blend = Math.min(1, f.blend + dt / .28); if (f.swing || f.blend >= 1) v.copy(f.cur); else v.lerpVectors(f.from, f.cur, smooth(0, 1, f.blend)); o.copy(v).applyMatrix4(m); if (falling) o.set(x * D.stance, 0, i ? -.4 : .5); o.y += D.ankle;
      if (air > .001) { const b = this.boostK, k = i ? 1 : -1; v2.set(x * D.stance * lerp(.95, .85, b) + this.lv.x * -.02, lerp(D.ankle - .7 + (i ? .9 : 0), D.ankle + .25 + (i ? 1.5 : .5), b) + Math.sin(this.t * 2 + i * 2) * .08, lerp(i ? -.5 : 1.3, i ? .5 : 3.3, b) - clamp(this.lv.z, -25, 25) * -.045 * k * .3); o.lerp(v2, air); }
      if (f.pitch > 0 && air < .5) { const a = f.pitch, L = 1.9; o.y += (Math.sin(a) * L - (1 - Math.cos(a)) * D.ankle) * (1 - air); v2.set(0, 0, -(1 - Math.cos(a)) * L - Math.sin(a) * D.ankle).applyAxisAngle(UP, f.curYaw - yaw); o.add(v2); }
      const hx = x * D.hipX, d2 = Math.min(reach * .8, Math.hypot(o.x - hx, o.z)); minHip = Math.min(minHip, Math.sqrt(reach * reach - d2 * d2) + o.y + D.hipDrop); }
    // --- springs
    this.dropV += (-70 * this.drop - 10 * this.dropV) * dt; this.drop += this.dropV * dt; this.drop = clamp(this.drop, -.35, 2.6);
    const lx = clamp(this.acc.z * .011 + this.lv.z * .0065, -.34, .3) - this.boostK * .2, lz = clamp(-this.acc.x * .009 - this.lv.x * .005, -.22, .22); this.leanV.x += ((lx - this.lean.x) * 46 - this.leanV.x * 7) * dt; this.leanV.y += ((lz - this.lean.y) * 46 - this.leanV.y * 7) * dt; this.lean.x = clamp(this.lean.x + this.leanV.x * dt, -.6, .6); this.lean.y = clamp(this.lean.y + this.leanV.y * dt, -.45, .45);
    this.twistV += ((clamp(-s.yawRate * .22, -.3, .3) - this.twist) * 40 - this.twistV * 7) * dt; this.twist += this.twistV * dt;
    const slump = 1 - this.pw, breathe = Math.sin(this.t * 1.25) * this.pw * (1 - this.air); let kn = 0; if (falling) kn = smooth(0, .75, this.fallT) * 3.0;
    const L = Math.max(3, this.strideS), dz = clamp((fl[0].z - fl[1].z) / L, -1, 1) * (1 - air) * smooth(.3, 3, sp); this.stride += (dz - this.stride) * damp(16, dt);
    const st = this.f[0].swing ? 1 : this.f[1].swing ? -1 : 0; this.sway += (st * clamp(.55 - sp * .012, .2, .5) * (1 - air) - this.sway) * damp(5, dt);
    const target = Math.min(D.hipY, minHip) - this.drop - (s.crouch ?? 0) * 1.8 - slump * .12 - kn + breathe * .03; this.hipY += (target - this.hipY) * damp(20, dt);
    // --- hips, chest
    const B = this.b, hips = B.hips; hips.position.set(this.sway + this.lean.y * -1.6, this.hipY, -this.lean.x * -1.4 + kn * .25); hips.rotation.set(this.lean.x * .45 - this.boostK * .12, this.hipTwist + this.stride * .16, this.sway * -.09 + this.lean.y * .5, 'YXZ'); hips.updateMatrix(); this.hipM.copy(hips.matrix); this.hipQ.copy(hips.quaternion);
    // aim angles (root local)
    if (this.aim) { v.copy(this.aim).applyMatrix4(m); v.y -= D.hipY + 4.4; this.aimYaw += (clamp(Math.atan2(-v.x, -v.z), -1.25, 1.25) - this.aimYaw) * damp(4, dt); this.aimPitch += (clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)), -.7, .6) - this.aimPitch) * damp(4, dt); } else { this.aimYaw += -this.aimYaw * damp(3, dt); this.aimPitch += -this.aimPitch * damp(3, dt); }
    this.aimK += ((this.aim ? 1 : 0) - this.aimK) * damp(5, dt); if (this.slash >= 0) this.slashStep(dt); else { this.slashYaw *= 1 - damp(6, dt); this.slashPitch *= 1 - damp(6, dt); }
    const ch = B.chest; ch.rotation.set(D.hunch + this.lean.x * .8 + this.aimPitch * .35 + this.slashPitch - slump * .13 + breathe * .008 - kn * .05, -this.hipTwist - this.stride * .3 + this.twist + this.aimYaw * .8 + this.slashYaw, -this.sway * -.05 + this.lean.y * .6, 'YXZ'); ch.updateMatrix(); this.chestM.multiplyMatrices(this.hipM, ch.matrix); this.chestQ.copy(this.hipQ).multiply(ch.quaternion);
    this.headYaw += (clamp(this.aim ? this.aimYaw * .35 : s.yawRate * .5 - this.twist, -.8, .8) - this.headYaw) * damp(7, dt); this.headPitch += ((this.aim ? this.aimPitch * .6 : 0) - this.lean.x * .7 - D.hunch * .85 - this.slashPitch * .6 - slump * .32 - this.headPitch) * damp(7, dt); B.head.rotation.set(this.headPitch, this.headYaw, 0, 'YXZ');
    // --- legs
    for (let i = 0; i < 2; i++) this.leg(i, fl[i], yaw, air, dt);
    // skirts swing with thighs
    for (let i = 0; i < 2; i++) { const a = e.setFromQuaternion(B['th' + i].quaternion, 'YXZ').x; const sf = B['skF' + i]; sf.rotation.x += (clamp(a * .85, -.1, 1.5) - sf.rotation.x) * damp(14, dt); const ss = B['skS' + i]; ss.rotation.z += ((i ? 1 : -1) * (.1 + Math.abs(a) * .12 + this.boostK * .25) - ss.rotation.z) * damp(6, dt); ss.rotation.x += (clamp(a * .3 + this.boostK * -.35, -.5, .5) - ss.rotation.x) * damp(6, dt);
      const w = B['wing' + i], wk = this.palette === 'ace' ? .5 : .28; w.rotation.y += ((i ? 1 : -1) * (.12 - this.boostK * wk - .05 * breathe) - w.rotation.y) * damp(5, dt); w.rotation.z += ((i ? 1 : -1) * (this.boostK * .22 - .04 + this.lean.x * .3) - w.rotation.z) * damp(4, dt); }
    B.skB.rotation.x = this.lean.x * -.4 - Math.max(0, this.boostK) * .45 - .06;
    // --- arms & weapons
    this.saberTilt += ((this.weapon === 'saber' ? 1 : 0) - this.saberTilt) * damp(10, dt); for (let i = 0; i < 2; i++) this.arm(i, dt, falling); this.weapons(dt);
    if (falling) this.falling(dt);
  }
  private minVy = 0;
  private home(i: number, yaw: number, o: THREE.Vector3) { const D = this.dims; o.set((i ? 1 : -1) * D.stance, 0, i ? -.25 : .35).multiplyScalar(D.scale).applyAxisAngle(UP, yaw + this.hipTwist * .6).add(this.root.position); return o; }
  private ground(p: THREE.Vector3) { const y = G.world ? G.world.floorHeight(p.x, p.z, this.root.position.y + 2.2) : 0; return clamp(y, this.root.position.y - 1.6, this.root.position.y + 2.2); }
  private replant(yaw: number) { for (let i = 0; i < 2; i++) { const f = this.f[i]; if (this.init) { const b = this.b['ft' + i]; b.updateWorldMatrix(true, false); f.from.set(0, -this.dims.ankle, 0).applyMatrix4(b.matrixWorld); } this.home(i, yaw, f.pos); f.pos.y = this.ground(f.pos); f.cur.copy(f.pos); f.yaw = f.curYaw = yaw; f.swing = false; f.pitch = 0; f.blend = this.init ? 0 : 1; } this.moving = false; }
  private gait(dt: number, vel: THREE.Vector3, yr: number, yaw: number, sp: number) {
    const sc = this.dims.scale, eff = sp + Math.abs(yr) * 3.2, on = eff > .5, SW = .44, len = clamp(1.7 + .72 * eff, 2.6, 9.2) * sc, freq = clamp(eff / len, .5, 1.35), T = 2 / freq, stance = (1 - SW) * T; this.strideS = len / sc;
    const start = (i: number, dur: number) => { const f = this.f[i]; f.swing = true; f.t = 0; f.dur = dur; f.from.copy(f.cur); f.fromYaw = f.curYaw; f.h = 0; f.blend = 1; };
    if (on) {
      if (!this.moving) { this.moving = true; const d = (i: number) => { this.home(i, yaw, v); return (v.x - this.f[i].pos.x) * vel.x + (v.z - this.f[i].pos.z) * vel.z; }; this.nextFoot = d(0) >= d(1) ? 0 : 1; }
      const a = this.f[0].swing, b = this.f[1].swing; this.phaseT += dt; if (!a && !b && this.phaseT >= T / 2 - .02) { start(this.nextFoot, SW * T); this.nextFoot ^= 1; this.phaseT = 0; }
    } else { this.moving = false; this.phaseT = 9; if (!this.f[0].swing && !this.f[1].swing) { let w = -1, be = .75; for (let i = 0; i < 2; i++) { this.home(i, yaw, v); const er = Math.hypot(v.x - this.f[i].pos.x, v.z - this.f[i].pos.z) + Math.abs(wrapPi(yaw - this.f[i].yaw)) * 2; if (er > be) { be = er; w = i; } } if (w >= 0) start(w, .62); } }
    for (let i = 0; i < 2; i++) { const f = this.f[i];
      if (f.swing) {
        f.t += dt; const u = Math.min(1, f.t / f.dur), rem = f.dur - Math.min(f.t, f.dur), ahead = on ? rem + stance * .5 : rem; this.home(i, yaw + yr * ahead, f.to); f.to.addScaledVector(v.copy(vel).setY(0), ahead); f.toYaw = yaw + this.hipTwist + yr * ahead + (i ? -.09 : .09); f.to.y = this.ground(f.to);
        const k = u * u * u * (u * (u * 6 - 15) + 10), y0 = lerp(f.from.y, f.to.y, k), lift = (.7 + .13 * len) * sc; f.cur.lerpVectors(f.from, f.to, k); f.cur.y = y0 + lift * Math.pow(Math.sin(Math.PI * Math.pow(u, .82)), 1.25); f.curYaw = f.fromYaw + wrapPi(f.toYaw - f.fromYaw) * k;
        const tp = u < .55 ? lerp(f.pitch, .35, damp(5, dt)) : lerp(f.pitch, on ? -.3 : 0, damp(9, dt)); f.pitch = tp;
        if (u >= 1) { f.swing = false; f.pos.copy(f.to); f.cur.copy(f.pos); f.yaw = f.curYaw; this.dropV += 1.3 + len * .22; this.leanV.x -= .22; this.leanV.y += (i ? -1 : 1) * .12; this.onStep?.(i as 0 | 1, _st.copy(f.pos)); }
      } else { let tp = 0; if (on && sp > 1) { this.home(i, yaw, v); const behind = ((v.x - f.pos.x) * vel.x + (v.z - f.pos.z) * vel.z) / sp; tp = smooth(len * .12, len * .6, behind) * .62; const fw = -(vel.x * Math.sin(yaw) + vel.z * Math.cos(yaw)) / sp; tp *= clamp(fw + .2, 0, 1); } f.pitch += (tp - f.pitch) * damp(tp > f.pitch ? 12 : 14, dt); }
    }
  }
  private phaseT = 9;
  /** 2-bone solve in body space. root S, target W (clamped), pole; writes elbow into E. returns bend axis in ax */
  private solve(l1: number, l2: number) { v.copy(W).sub(S); let d = v.length(); const mx = (l1 + l2) * .992, mn = Math.abs(l1 - l2) + 1.1; if (d < 1e-3) { v.set(0, -1, 0); d = 1; } v.divideScalar(d); d = clamp(d, mn, mx); W.copy(S).addScaledVector(v, d); const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)); pole.addScaledVector(v, -pole.dot(v)); if (pole.lengthSq() < 1e-5) pole.set(0, 0, 1).addScaledVector(v, -v.z); pole.normalize(); E.copy(S).addScaledVector(v, a).addScaledVector(pole, h); }
  private basis(o: THREE.Quaternion, down: THREE.Vector3, x: THREE.Vector3) { ay.copy(down).negate(); ax.copy(x).addScaledVector(ay, -x.dot(ay)).normalize(); az.crossVectors(ax, ay); return o.setFromRotationMatrix(m2.makeBasis(ax, ay, az)); }
  private leg(i: number, foot: THREE.Vector3, yaw: number, air: number, dt: number) {
    const D = this.dims, B = this.b, x = i ? 1 : -1, f = this.f[i]; S.set(x * D.hipX, -D.hipDrop, 0).applyMatrix4(this.hipM); W.copy(foot); const fy = lerp(wrapPi(f.curYaw - yaw), x * -.1 + this.hipTwist, air) * (this.fallT >= 0 ? 0 : 1);
    pole.set(x * .16, 0, -1).applyAxisAngle(UP, fy * .5 + this.hipTwist * .5); const pz = v4.copy(pole); this.solve(D.thigh, D.shin);
    v.copy(E).sub(S).normalize(); v2.copy(W).sub(E).normalize(); v3.crossVectors(v2, v); if (v3.lengthSq() < 1e-6) v3.crossVectors(UP, pz).negate(); v3.normalize();
    this.basis(q, v, v3); B['th' + i].quaternion.copy(this.hipQ).invert().multiply(q); this.basis(q2, v2, v3); B['sn' + i].quaternion.copy(q).invert().multiply(q2);
    const pit = lerp(-f.pitch, -.55 - this.boostK * .35, air); e.set(this.fallT >= 0 ? 0 : pit, fy, 0, 'YXZ'); q3.setFromEuler(e); B['ft' + i].quaternion.copy(q2).invert().multiply(q3); B['toe' + i].rotation.x += ((air > .5 ? .25 : Math.max(0, f.pitch) * .85) - B['toe' + i].rotation.x) * damp(20, dt);
    // ankle pistons aim at each other (shin space)
    const pc = B['pc' + i], pr = B['pr' + i]; v.copy(this.rest['pr' + i]).applyQuaternion(B['ft' + i].quaternion); v.y -= D.shin; v2.copy(v).sub(pc.position).normalize(); pc.quaternion.setFromUnitVectors(DN, v2); q3.copy(B['ft' + i].quaternion).invert(); pr.quaternion.setFromUnitVectors(DN, v2.negate().applyQuaternion(q3));
  }
  private slashStep(dt: number) {
    const K = SLASH[this.slashKind]; this.slash += dt; const t = this.slash; let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1), k = i === 0 || i >= 4 ? u * u * (3 - 2 * u) : u;
    _sp.set(lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)); _sd.set(lerp(a[4], b[4], k), lerp(a[5], b[5], k), lerp(a[6], b[6], k)).normalize(); this.slashYaw = lerp(a[7], b[7], k); this.slashPitch = lerp(a[8], b[8], k); if (t >= K[K.length - 1][0]) this.slash = -1;
  }
  private arm(i: number, dt: number, falling: boolean) {
    const D = this.dims, B = this.b, x = i ? 1 : -1, H = this.hand[i], P = this.hp[i], shx = x * D.shX;
    S.set(shx, D.shY, .1).applyMatrix4(this.chestM); const spd = Math.hypot(this.lv.x, this.lv.z);
    if (H) { P.copy(H.p); if (H.q) this.hq[i].copy(H.q); else { v.copy(H.p).sub(S).normalize(); this.look(this.hq[i], v, UP); } }
    else { // automatic pose, chest space then spring
      const rifle = i === 1 && this.weapon === 'rifle', sab = i === 1 && this.weapon === 'saber'; const sw = this.stride * (i ? 1 : -1); let w = 9, stiff = false; const tgt = v3, dir = v4;
      if (sab && this.slash >= 0) { tgt.set(_sp.x + shx - 3.35, _sp.y + D.shY * .35, _sp.z).applyMatrix4(this.chestM); dir.copy(_sd).applyQuaternion(this.chestQ); w = 26; stiff = true; }
      else {
        if (rifle) { tgt.set(shx + .75, D.shY - 4.0, -2.5 + sw * .7); dir.set(-.12, -.28 - this.pw * -.06, -1); }
        else if (sab) { tgt.set(shx + .8, D.shY - 3.5, -2.9 + sw * .5); dir.set(.1, .75, -.7); }
        else if (i === 0 && this.pw > .5 && this.weapon !== 'none') { tgt.set(shx - .75, D.shY - 4.9, -2.0 + sw * 1.8); dir.set(.12, -.75, -.7); }
        else { tgt.set(shx + x * .95, D.shY - 6.25, -.35 + sw * 1.8 - Math.max(0, sw) * .6); dir.set(-x * .08, -1, -.16 - Math.abs(sw) * .3); }
        if (this.pw < .5 && rifle) { tgt.y -= 1.4; tgt.z += 1; dir.y -= 1.2; }
        const b = this.boostK * (1 - this.aimK * (i ? 1 : 0)); if (b > .01) { tgt.lerp(v2.set(shx + x * 1.3, D.shY - 5, 2.0), b * .75); dir.lerp(v2.set(0, -.8, -.5), b * .7); }
        tgt.applyMatrix4(this.chestM); dir.normalize().applyQuaternion(this.chestQ);
        if (rifle && this.aimK > .02 && this.aim) { m.copy(this.root.matrixWorld).invert(); v.copy(this.aim).applyMatrix4(m); v2.copy(v).sub(S).normalize(); v2.multiplyScalar(4.7).add(S); v2.y -= .75; v.sub(v2); v.y -= .85; v.normalize(); tgt.lerp(v2, this.aimK); dir.lerp(v, this.aimK).normalize(); w = 13; }
        if (falling) { const k = smooth(.3, 1.2, this.fallT); tgt.lerp(v2.set(shx + x * 3.6, D.shY + 1.5, 1.2).applyMatrix4(this.chestM), k); dir.lerp(v2.set(x, .4, .2), k).normalize(); w = 6; }
      }
      const V0 = this.hv[i]; if (!this.armInit) P.copy(tgt); v2.copy(tgt).sub(P).multiplyScalar(w * w).addScaledVector(V0, -2 * w * (stiff ? .95 : .72)); V0.addScaledVector(v2, Math.min(dt, 1 / w)); P.addScaledVector(V0, dt); if (stiff) { P.lerp(tgt, damp(8 + 50 * smooth(.2, .6, this.slash), dt)); w = 40; } this.look(q, dir, sab || rifle ? UP : v2.set(0, 0, -1).applyQuaternion(this.chestQ)); if (!this.armInit) this.hq[i].copy(q); else this.hq[i].slerp(q, damp(w * 1.4, dt)); if (i === 1) this.armInit = true;
    }
    // hand frame: fist rolls back a little when gripping a blade so the hilt exits the fist naturally
    const hQ = _hq.copy(this.hq[i]); if (i === 1 && this.saberTilt > .01) hQ.multiply(q3.setFromAxisAngle(X1, -.8 * this.saberTilt));
    W.copy(P).sub(v.copy(GRIP).applyQuaternion(hQ)); pole.set(x * .75, -1, .55).applyQuaternion(this.chestQ); this.solve(D.ua, D.fa);
    v.copy(E).sub(S).normalize(); v2.copy(W).sub(E).normalize(); v3.crossVectors(v, v2); if (v3.lengthSq() < 1e-6) v3.set(1, 0, 0); v3.normalize(); const fdir = _fd.copy(v2);
    this.basis(q, v, v3); B['ua' + i].quaternion.copy(_ci.copy(this.chestQ).invert()).multiply(q); this.basis(q2, fdir, v3); B['fa' + i].quaternion.copy(q).invert().multiply(q2);
    // forearm twist follows the thumb
    v.set(0, 0, -1).applyQuaternion(hQ); q3.setFromUnitVectors(v, fdir); v.set(0, 1, 0).applyQuaternion(hQ).applyQuaternion(q3).applyQuaternion(_t.copy(q2).invert()); const tw = Math.atan2(-v.x, -v.z), fw = B['fw' + i]; const cur = fw.rotation.y; fw.rotation.y = cur + wrapPi(tw - cur) * damp(H ? 25 : 14, dt);
    B['ha' + i].quaternion.copy(q2).invert().multiply(hQ);
    // shoulder armour follows part of the arm swing
    const sh = B['sh' + i]; v.copy(E).sub(S).applyQuaternion(_ci).normalize(); const out = clamp(Math.asin(clamp(v.x * x, -1, 1)), -.2, 1.3), fwd = clamp(Math.atan2(-v.z, Math.max(.25, -v.y)), -.9, 1.5); const kz = x * Math.max(0, out - .15) * .55 + x * Math.max(0, v.y) * .35, kx = fwd * .28; sh.rotation.z += (kz - sh.rotation.z) * damp(12, dt); sh.rotation.x += (kx - sh.rotation.x) * damp(12, dt); sh.position.x = shx + (this.fp ? x * .35 : 0);
    // fingers
    const closed = H ? 1 : i === 1 && this.weapon !== 'none' ? 1 : i === 0 && this.weapon !== 'none' && this.pw > .5 ? .8 : .32; this.grip[i] += (closed - this.grip[i]) * damp(8, dt); const g = this.grip[i]; B['fp' + i].rotation.y = x * g * 1.4; B['fd' + i].rotation.y = x * (.1 + g * 1.75);
  }
  private armInit = false;
  private look(o: THREE.Quaternion, dir: THREE.Vector3, up: THREE.Vector3) { az.copy(dir).negate().normalize(); ax.crossVectors(up, az); if (ax.lengthSq() < .003) ax.crossVectors(v2.set(0, 0, -1).applyQuaternion(this.chestQ), az); ax.normalize(); ay.crossVectors(az, ax); return o.setFromRotationMatrix(m2.makeBasis(ax, ay, az)); }
  private weapons(dt: number) {
    const B = this.b, on = this.weapon === 'saber'; this.blade = clamp(this.blade + (on ? dt / .3 : -dt / .15), 0, 1); const k = this.blade; B.saber.scale.setScalar(on ? 1 : 0); B.saber.rotation.x = .8 * this.saberTilt; const j = 1 + Math.sin(this.t * 70) * .05; B.blade.scale.set(j * Math.max(k, .001), j * Math.max(k, .001), Math.max(.001, smooth(0, 1, k))); this.shell.visible = k > .02 && on; this.shellMat.opacity = .6 + Math.sin(this.t * 53) * .08;
    B.charge.scale.setScalar(this.charge > .01 ? .15 + this.charge * .85 + Math.sin(this.t * 60) * .07 : 0);
  }
  private falling(dt: number) {
    this.fallT += dt; const t = Math.max(0, this.fallT - .45), a = Math.min(1.5, .5 * 1.9 * t * t + .12 * t); let k = a / 1.5; if (k >= 1 && !this.fallHit) { this.fallHit = true; this.dropV += 4; this.onFallImpact?.(this.fallDir); }
    this.body.quaternion.setFromAxisAngle(this.fallAxis, a); this.body.position.set(0, k * k * 1.7, 0);
  }
}
const m2 = new THREE.Matrix4(), _f0 = new V(), _f1 = new V(), _sp = new V(), _sd = new V(), _st = new V(), _hq = new Q(), _fd = new V(), _ci = new Q(), _t = new Q(), DN = new V(0, -1, 0), X1 = new V(1, 0, 0);

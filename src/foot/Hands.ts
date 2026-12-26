import * as THREE from 'three';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { toonVC } from '../core/materials';
import { clamp, damp } from '../core/rng';
import { glow, mirrorX } from './kit';

export type HandPose = 'free' | 'gun' | 'point' | 'grab';
const WHITE = 0xe9ecf2, NAVY = 0x27365f, DARK = 0x24272f, GREY = 0x596273, RED = 0xd8372f, YEL = 0xf2b632, CYAN = 0x49d8ff;

/** Handle centre relative to the target-ray origin (in ray space): the palm sits a little behind and below. */
export const GRIP_OFFSET = new THREE.Vector3(0, -0.02, 0.045);

/** Another system (a held weapon, a lever) can pin a glove to a world pose. `pos/quat` = centre of the gripped handle. */
export interface HandAnchor { on: boolean; pos: THREE.Vector3; quat: THREE.Quaternion }
export const handAnchors: [HandAnchor, HandAnchor] = [0, 1].map(() => ({ on: false, pos: new THREE.Vector3(), quat: new THREE.Quaternion() })) as any;

/** World pose of a hand recomputed from its rig-local pose: no one-frame lag after locomotion moved the rig. */
export function handWorld(i: 0 | 1, pos: THREE.Vector3, quat: THREE.Quaternion) {
  const h = G.input.hands[i], r = G.rig.root; r.updateWorldMatrix(true, false);
  pos.copy(h.localPos).applyMatrix4(r.matrixWorld); quat.copy(r.quaternion).multiply(h.localQuat);
}

// finger table: y on the palm, knuckle z, lengths, radius
const FINGERS: [number, number, [number, number, number], number][] = [
  [0.031, -0.016, [0.043, 0.027, 0.022], 0.0098], [0.0095, -0.02, [0.046, 0.03, 0.023], 0.0102],
  [-0.0125, -0.017, [0.043, 0.028, 0.022], 0.0098], [-0.033, -0.009, [0.035, 0.022, 0.019], 0.0088]];
const KX = 0.031, HP = Math.PI / 2;
// Bones: 0 palm, 1 forearm, 2-3 thumb, 4.. fingers x3
const THUMB_P = new THREE.Vector3(0.024, 0.036, 0.03), THUMB_L = [0.04, 0.032];

function handGeometry() {
  const g = new GB();
  g.setBone(0);
  // palm + back armour (handshake pose: fingers -Z, palm faces -X, thumb up)
  g.taper(0.088, 0.03, 0.09, 0.9, 0.86, DARK, [0.034, -0.002, 0.032], [0, 0, -HP]);
  g.taper(0.074, 0.013, 0.066, 0.78, 0.8, WHITE, [0.053, -0.001, 0.036], [0, 0, -HP]);
  g.box(0.004, 0.012, 0.05, NAVY, [0.0605, 0.014, 0.036]); g.box(0.004, 0.012, 0.05, NAVY, [0.0605, -0.017, 0.036]);
  glow(g.box(0.004, 0.006, 0.024, CYAN, [0.061, -0.001, 0.03]), 2.2);
  for (const [y, z] of FINGERS) g.box(0.014, 0.0185, 0.02, NAVY, [0.046, y, z + 0.006], [0, 0.25, 0]);
  // heel, thumb root
  g.sphere(0.021, DARK, [0.024, 0.026, 0.045], [0.9, 1, 1.35], 8); g.sphere(0.019, DARK, [0.024, -0.026, 0.055], [0.9, 0.9, 1.4], 8);
  // wrist + cuff
  g.cyl(0.03, 0.027, 0.04, DARK, [0.034, -0.002, 0.092], [HP, 0, 0], 10);
  g.cyl(0.043, 0.036, 0.016, YEL, [0.034, -0.002, 0.112], [HP, 0, 0], 10);
  g.cyl(0.047, 0.042, 0.055, WHITE, [0.034, -0.002, 0.147], [HP, 0, 0], 10);
  g.cyl(0.0485, 0.0485, 0.009, NAVY, [0.034, -0.002, 0.177], [HP, 0, 0], 10);
  g.taper(0.05, 0.012, 0.045, 0.75, 0.75, NAVY, [0.082, -0.002, 0.147], [0, 0, -HP]); glow(g.box(0.003, 0.022, 0.007, CYAN, [0.0885, -0.002, 0.14]), 2.2);
  g.setBone(1);
  g.cyl(0.05, 0.043, 0.24, NAVY, [0.034, -0.002, 0.3], [HP, 0, 0], 10);
  g.taper(0.06, 0.016, 0.15, 0.8, 0.85, WHITE, [0.08, 0.002, 0.27], [0, 0, -HP]); g.box(0.004, 0.06, 0.012, RED, [0.0885, 0.002, 0.31]);
  g.cyl(0.054, 0.054, 0.02, GREY, [0.034, -0.002, 0.38], [HP, 0, 0], 10);
  const seg = (b: number, x: number, y: number, z: number, l: number, r: number, plate: number, tip: boolean) => {
    g.setBone(b); g.sphere(r * 1.03, DARK, [x, y, z], [1, 1, 1], 7);
    g.cyl(r, r * 0.92, l * 0.96, tip ? GREY : DARK, [x, y, z - l / 2], [HP, 0, 0], 7);
    if (tip) g.sphere(r * 0.92, GREY, [x, y, z - l * 0.96], [1, 1, 0.9], 7);
    g.taper(r * 1.55, 0.005, l * 0.7, 0.75, 0.8, plate, [x + r * 0.98, y, z - l * 0.52], [0, 0, -HP]);
  };
  const [tx, ty, tz] = THUMB_P.toArray();
  seg(2, tx, ty, tz, THUMB_L[0], 0.0122, WHITE, false); seg(3, tx, ty, tz - THUMB_L[0], THUMB_L[1], 0.0108, WHITE, true);
  FINGERS.forEach(([y, z, l, r], f) => { let q = z; for (let s = 0; s < 3; s++) { seg(4 + f * 3 + s, KX, y, q, l[s], r * (1 - s * 0.06), s < 2 ? WHITE : NAVY, s === 2); q -= l[s]; } });
  return g.build();
}

class Glove {
  mesh: THREE.SkinnedMesh; bones: THREE.Bone[] = []; curl = [0.2, 0.2, 0.25, 0.3]; thumb = 0.3; pose: HandPose = 'free'; m: number;
  constructor(side: 0 | 1) {
    const g = handGeometry(); if (side === 0) mirrorX(g); this.m = side === 0 ? -1 : 1;
    for (let i = 0; i < 16; i++) this.bones.push(new THREE.Bone());
    const b = this.bones, m = this.m; b[0].add(b[1], b[2]); b[1].position.set(0.034 * m, 0, 0.18);
    b[2].position.set(THUMB_P.x * m, THUMB_P.y, THUMB_P.z); b[2].add(b[3]); b[3].position.z = -THUMB_L[0];
    FINGERS.forEach(([y, z, l], f) => { const k = 4 + f * 3; b[0].add(b[k]); b[k].position.set(KX * m, y, z); b[k].add(b[k + 1]); b[k + 1].position.z = -l[0]; b[k + 1].add(b[k + 2]); b[k + 2].position.z = -l[1]; });
    this.mesh = new THREE.SkinnedMesh(g, toonVC()); this.mesh.frustumCulled = false; this.mesh.add(b[0]); this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(b));
  }
  animate(dt: number, trig: number, grip: number) {
    const k = damp(22, dt), m = this.m, p = this.pose; let idx: number, rest: number, th: number;
    if (p === 'gun') { idx = 0.42 + 0.22 * trig; rest = 0.9; th = 0.75; }
    else if (p === 'point') { idx = 0.03; rest = 0.95; th = 0.85; }
    else if (p === 'grab') { idx = 0.88; rest = 0.9; th = 0.8; }
    else { idx = 0.14 + 0.8 * Math.max(trig, grip * 0.75); rest = 0.2 + 0.78 * grip; th = 0.25 + 0.6 * Math.max(grip, trig * 0.7); }
    for (let f = 0; f < 4; f++) {
      const c = (this.curl[f] += ((f ? clamp(rest + (p === 'free' ? f * 0.035 : 0), 0, 1) : idx) - this.curl[f]) * k), b = 4 + f * 3;
      this.bones[b].rotation.set((1.5 - f) * 0.05 * (1 - c), 1.35 * c * m, 0); this.bones[b + 1].rotation.y = 1.7 * c * m; this.bones[b + 2].rotation.y = 1.05 * c * m;
    }
    const t = (this.thumb += (th - this.thumb) * k);
    this.bones[2].rotation.set(0.5 - 0.42 * t, (0.05 + 0.75 * t) * m, 0); this.bones[3].rotation.set(0, 0.75 * t * m, 0);
  }
}

export class HandsView {
  static current: HandsView | null = null;
  group = new THREE.Group();
  /** desktop: show the glove although no weapon/lever holds it [left, right] */
  deskShow: [boolean, boolean] = [false, false];
  private gloves: [Glove, Glove]; private vis = true;
  constructor() {
    this.group.name = 'hands'; this.gloves = [new Glove(0), new Glove(1)]; this.group.add(this.gloves[0].mesh, this.gloves[1].mesh);
    G.scene.add(this.group); HandsView.current = this;
  }
  setGloveVisible(b: boolean) { this.vis = b; this.group.visible = b; }
  setPose(side: 0 | 1, p: HandPose) { this.gloves[side].pose = p; }
  update(dt: number) {
    const i = G.input; this.gloves[0].animate(dt, i.value('triggerL'), i.value('gripL')); this.gloves[1].animate(dt, i.value('triggerR'), i.value('gripR')); this.place();
  }
  /** re-snap to the controllers / anchors. Called by holders that move after update(). */
  place() {
    if (!this.vis) return;
    const vr = G.input.vr, sc = G.rig.scale;
    for (const s of [0, 1] as const) {
      const { mesh, bones } = this.gloves[s], a = handAnchors[s];
      mesh.visible = a.on || (vr ? G.input.hands[s].active : this.deskShow[s]); if (!mesh.visible) continue;
      if (a.on) { mesh.position.copy(a.pos); mesh.quaternion.copy(a.quat); }
      else { handWorld(s, mesh.position, mesh.quaternion); mesh.position.add(_o.copy(GRIP_OFFSET).multiplyScalar(sc).applyQuaternion(mesh.quaternion)); }
      mesh.scale.setScalar(sc); bones[1].scale.setScalar(vr ? 0.0001 : 1); // forearm only for the desktop viewmodel
    }
  }
}
const _o = new THREE.Vector3();

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GB } from '../core/geo';
import { clamp } from '../core/rng';

/** Deck crew and mechanics. Nobody shows a bare face: goggles, respirators, visors and gaiters keep them characterful and out of the uncanny valley. */
export interface CrewMember {
  x: number; y: number; z: number; /** yaw, 0 faces -Z */ r: number;
  a: 'walk' | 'work' | 'rail' | 'signal' | 'salute' | 'wave' | 'tablet' | 'stand' | 'weld' | 'officer';
  /** coverall, vest + helmet */ c: number; c2: number;
  /** 1 flight-deck cranial, 2 hard hat + respirator, 3 cap + headset, 4 welder, 5 officer: dress uniform, peaked cap */ hat: 1 | 2 | 3 | 4 | 5;
  /** walk length */ l?: number; s?: number; skin?: number;
}
/** something to repair in front of a crew member who stands at x, y, z with yaw r: an engine on a stand, or (low) an armour plate on trestles for somebody kneeling */
export function repairJob(b: GB, x: number, y: number, z: number, r: number, low = false) {
  const c = Math.cos(r), s = Math.sin(r), P = (lx: number, ly: number, lz: number): [number, number, number] => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c], R: [number, number, number] = [0, r, 0], X: [number, number, number] = [0, r, Math.PI / 2];
  if (low) {
    for (const q of [-.5, .5]) { b.box(.08, .07, .8, 0xe5aa22, P(q, .5, -.98), R); for (const e of [-.32, .32]) b.box(.07, .5, .07, 0xe5aa22, P(q, .25, -.98 + e), R); }
    b.box(1.5, .09, .84, 0xd6d8d8, P(0, .58, -.98), R).box(.7, .07, .5, 0x59616c, P(-.1, .65, -.98), R).box(.24, .08, .3, 0xc4362c, P(.5, .65, -.98), R).box(.4, .03, .3, 0x23262f, P(-.1, .69, -.9), R);
  } else {
    for (const q of [-.5, .5]) { for (const e of [-.26, .26]) b.box(.07, .82, .07, 0xe5aa22, P(q, .41, -1 + e), R); b.box(.09, .08, .66, 0xe5aa22, P(q, .84, -1), R); } b.box(1, .06, .06, 0xe5aa22, P(0, .25, -1.26), R).box(1, .06, .06, 0xe5aa22, P(0, .25, -.74), R);
    b.cyl(.31, .31, 1.1, 0xcfd2d6, P(0, 1.14, -1), X, 14).cyl(.18, .31, .2, 0x59616c, P(-.65, 1.14, -1), [0, r, -Math.PI / 2], 14).cyl(.22, .38, .4, 0x3b3f4a, P(.76, 1.14, -1), [0, r, Math.PI / 2], 14); for (const q of [-.42, .42]) b.cyl(.34, .34, .08, 0x59616c, P(q, 1.14, -1), X, 14);
    // open cover: the works inside
    b.box(.56, .3, .1, 0x23262f, P(0, 1.2, -.71), R); for (const [q, k] of [[-.18, 0xc8372c], [-.06, 0xe5aa22], [.07, 0x8b93a1], [.19, 0x3d9ad0]]) b.cyl(.025, .025, .28, k, P(q, 1.2, -.645), R, 6);
    b.box(.5, .24, .26, 0xc8372c, P(-1.02, .12, -.75), R).box(.3, .04, .04, 0x23262f, P(-1.02, .27, -.75), R);
  }
}
// marker colours replaced per person in the shader
const A = 0xff00ff, AD = 0x00ffff, B = 0x00ff00, SK = 0xff0000;
const DK = 0x23262f, BOOT = 0x1b1c22, MET = 0x8b93a1, REF = 0xf2f4e6, LEA = 0x6b4a30, GLOVE = 0x3b3f4a;
const NAVY = 0x24304f, GOLD = 0xe2b13c, HAIR = 0x3a2430, /** on everybody but the officer */ WORK = 20;
const HP = Math.PI / 2, UP_L = 0.28, TH = 0.43, SH = 0.42, SOLE = 0.07;

/** merge groups, tagging each with the variant it belongs to (0 = everybody) */
const variants = (list: [number, GB][]) => mergeGeometries(list.map(([v, b]) => { const g = b.build(); g.setAttribute('aV', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1)); return g; }), false)!;

function parts() {
  const body = new GB() // origin = hip centre
    .taper(.31, .2, .21, .96, 1, AD, [0, .04, 0]).taper(.33, .3, .2, 1.22, 1.08, A, [0, .27, 0]).taper(.41, .15, .22, .62, .78, A, [0, .475, 0]);
  const vest = new GB() // tool belt, and a vest with reflective tape
    .box(.335, .055, .235, LEA, [0, .125, 0]).box(.07, .06, .02, MET, [0, .125, -.12]).box(.1, .13, .07, LEA, [.19, .06, .02]).box(.09, .1, .08, LEA, [-.19, .07, -.03]).cyl(.014, .014, .2, MET, [.2, .12, .03], [.15, 0, 0], 5).box(.05, .03, .03, 0xc8372c, [.2, .22, .045]).cyl(.075, .095, .07, AD, [0, .555, .005], [.1, 0, 0], 9)
    .cyl(.03, .03, .05, 0xe5aa22, [-.12, .06, -.13], [HP, 0, 0], 7).taper(.365, .27, .235, 1.16, 1.03, B, [0, .315, 0]).taper(.405, .05, .245, .98, 1, REF, [0, .3, 0]).box(.045, .3, .012, REF, [-.105, .37, -.127], [.05, 0, 0]).box(.045, .3, .012, REF, [.105, .37, -.127], [.05, 0, 0]).box(.012, .3, .014, DK, [0, .33, -.13], [.04, 0, 0]).box(.09, .08, .035, B, [.115, .25, -.135]).box(.07, .1, .03, DK, [-.12, .4, -.138]).cyl(.006, .006, .12, DK, [-.145, .5, -.138], undefined, 4);
  // officer: long white tunic, navy front edge and collar, gold buttons, shoulder boards and cord
  const tunic = new GB().taper(.365, .26, .31, .88, .78, A, [0, -.01, 0]).taper(.345, .07, .245, .98, .98, NAVY, [0, .13, 0]).box(.06, .05, .02, GOLD, [0, .13, -.128]).taper(.352, .3, .222, 1.18, 1.04, A, [0, .31, 0]).box(.022, .46, .012, NAVY, [.052, .3, -.122], [.03, 0, 0]).cyl(.072, .1, .1, NAVY, [0, .56, .002], [.06, 0, 0], 12).cyl(.074, .074, .012, GOLD, [0, .612, -.001], [.06, 0, 0], 12)
    .box(.115, .022, .1, NAVY, [.165, .545, 0], [0, 0, -.2]).box(.115, .022, .1, NAVY, [-.165, .545, 0], [0, 0, .2]).box(.02, .026, .1, GOLD, [.2, .54, 0], [0, 0, -.2]).box(.02, .026, .1, GOLD, [-.2, .54, 0], [0, 0, .2]).box(.075, .02, .012, 0xc8372c, [-.1, .43, -.128]).box(.075, .02, .012, 0x3d9ad0, [-.1, .405, -.128]).cyl(.008, .008, .19, GOLD, [.115, .455, -.127], [-.12, 0, -.75], 5).cyl(.008, .008, .2, GOLD, [.125, .43, -.128], [-.1, 0, -.5], 5);
  for (const y of [.02, .22, .32, .42]) for (const x of [-.02, .125]) tunic.cyl(.012, .012, .014, GOLD, [x, y, -.13], [HP, 0, 0], 7);
  const pack = new GB().taper(.24, .3, .1, .9, .8, 0x4c5468, [0, .34, .165]).box(.1, .2, .05, 0xe5aa22, [0, .33, .22]).cyl(.045, .045, .24, 0xd9dde4, [.085, .34, .235], undefined, 8);
  const head = new GB().cyl(.05, .058, .1, SK, [0, .03, 0], undefined, 8).sphere(.108, SK, [0, .15, 0], [.9, 1.12, 1.02], 10);
  const deck = new GB().sphere(.133, B, [0, .175, .012], [.96, 1, 1.1], 12).box(.05, .02, .27, REF, [0, .302, .01]).cyl(.058, .058, .045, DK, [.125, .14, .01], [0, 0, HP], 10).cyl(.058, .058, .045, DK, [-.125, .14, .01], [0, 0, HP], 10).cyl(.04, .04, .05, B, [.13, .14, .01], [0, 0, HP], 8).cyl(.04, .04, .05, B, [-.13, .14, .01], [0, 0, HP], 8)
    .taper(.19, .085, .08, .94, .8, DK, [0, .163, -.098]).box(.165, .055, .02, 0x3fc3e8, [0, .168, -.137]).box(.05, .02, .022, 0xd8f8ff, [-.045, .182, -.138]).taper(.15, .1, .09, 1.12, 1.15, 0x39404f, [0, .068, -.07]).cyl(.008, .008, .12, DK, [.09, .085, -.1], [HP, .5, 0], 5);
  const hard = new GB().sphere(.14, B, [0, .2, .005], [.95, .92, 1.08], 12).cyl(.152, .158, .022, B, [0, .195, -.012], undefined, 14).box(.045, .035, .25, B, [0, .315, .01]).box(.16, .012, .08, B, [0, .19, -.15], [.12, 0, 0]).box(.05, .04, .03, 0xfff2c0, [0, .245, -.142])
    .taper(.18, .065, .06, .94, .85, DK, [0, .155, -.092]).box(.07, .042, .02, 0xffb23c, [-.042, .157, -.124]).box(.07, .042, .02, 0xffb23c, [.042, .157, -.124]).taper(.11, .09, .07, .8, .7, 0x4b5160, [0, .072, -.09], [-.1, 0, 0]).cyl(.034, .034, .035, 0xd56a8a, [.066, .06, -.1], [HP, 0, -.6], 9).cyl(.034, .034, .035, 0xd56a8a, [-.066, .06, -.1], [HP, 0, .6], 9);
  const cap = new GB().sphere(.122, B, [0, .185, .008], [.98, .82, 1.06], 12).box(.15, .014, .11, B, [0, .2, -.145], [.18, 0, 0]).box(.06, .035, .01, REF, [0, .232, -.122], [-.25, 0, 0]).sphere(.112, 0x2c2230, [0, .14, .028], [1.02, 1, .96], 9).sphere(.05, 0x2c2230, [0, .15, .135], [.8, .8, .8], 7).taper(.05, .18, .05, 1.5, 1.4, 0x2c2230, [0, .04, .165], [.18, 0, 0])
    .box(.19, .045, .05, DK, [0, .158, -.093]).box(.17, .034, .02, 0x7a5cff, [0, .158, -.115]).box(.04, .012, .021, 0xe8e0ff, [-.045, .166, -.116]).taper(.15, .11, .15, 1.2, 1.2, B, [0, .055, -.02]).cyl(.046, .046, .04, DK, [.112, .145, .01], [0, 0, HP], 9).cyl(.046, .046, .04, DK, [-.112, .145, .01], [0, 0, HP], 9).torus(.122, .009, DK, [0, .165, .01], [0, 0, 0], 14).cyl(.006, .006, .12, DK, [.085, .09, -.07], [HP, .5, 0], 5);
  const weld = new GB().sphere(.124, 0x7d2f36, [0, .185, .012], [.98, .9, 1.06], 11).taper(.215, .24, .1, .92, .8, B, [0, .305, -.12], [-1.15, 0, 0]).box(.12, .05, .02, 0x57e08a, [0, .335, -.175], [-1.15, 0, 0]).cyl(.028, .028, .27, DK, [0, .215, -.02], [0, 0, HP], 8).box(.18, .05, .05, DK, [0, .155, -.09]).cyl(.035, .035, .03, 0x57e08a, [.042, .156, -.115], [HP, 0, 0], 10).cyl(.035, .035, .03, 0x57e08a, [-.042, .156, -.115], [HP, 0, 0], 10).taper(.16, .11, .14, 1.12, 1.15, 0xd9d0b8, [0, .055, -.022]);
  const offi = new GB().sphere(.119, HAIR, [0, .175, .018], [1, .98, 1.02], 12).taper(.225, .15, .12, .98, .94, HAIR, [0, .1, .058]).taper(.045, .16, .1, .9, 1, HAIR, [.1, .115, -.022], [0, 0, .06]).taper(.045, .16, .1, .9, 1, HAIR, [-.1, .115, -.022], [0, 0, -.06]).taper(.09, .05, .03, 1.1, 1, HAIR, [-.045, .212, -.1], [0, .25, .25]).taper(.09, .05, .03, 1.1, 1, HAIR, [.05, .216, -.098], [0, -.25, -.2]) // bob
    .cyl(.128, .124, .045, NAVY, [0, .245, .004], undefined, 16).cyl(.158, .13, .045, 0xf2f1ec, [0, .288, .006], [.06, 0, 0], 16).cyl(.12, .158, .018, 0xf2f1ec, [0, .318, .008], [.06, 0, 0], 16).box(.19, .012, .085, DK, [0, .226, -.142], [.32, 0, 0]).cyl(.13, .13, .01, GOLD, [0, .229, .002], undefined, 16).box(.036, .042, .014, GOLD, [0, .264, -.128], [0, 0, Math.PI / 4])
    .taper(.03, .038, .03, .6, .5, SK, [0, .136, -.108]).box(.036, .008, .01, 0xa8433c, [0, .094, -.1]).box(.178, .036, .02, 0x59d8ff, [0, .167, -.104]).box(.05, .01, .021, 0xe4fbff, [-.04, .175, -.1045]).box(.186, .008, .022, DK, [0, .188, -.103]) // display glasses
    .cyl(.036, .036, .035, DK, [.118, .145, 0], [0, 0, HP], 10).cyl(.02, .02, .037, 0xe5aa22, [.121, .145, 0], [0, 0, HP], 8).box(.01, .01, .1, 0x8b93a1, [.112, .108, -.05], [0, .12, 0]).box(.05, .01, .01, 0x8b93a1, [.086, .106, -.101], [0, -.3, 0]).box(.022, .014, .014, 0x59616c, [.062, .104, -.11], [0, -.3, 0]);
  const upper = new GB().sphere(.068, A, [0, -.01, 0], [1, 1, 1], 8).taper(.095, .27, .1, 1.2, 1.18, A, [0, -.14, 0]), tape = new GB().box(.121, .03, .126, REF, [0, -.12, 0]);
  const fore = new GB().sphere(.05, AD, [0, 0, 0], [1, 1, 1], 7).taper(.075, .19, .08, 1.22, 1.2, A, [0, -.1, 0]).taper(.1, .06, .1, .85, .85, GLOVE, [0, -.2, 0]).taper(.07, .1, .085, 1, 1, GLOVE, [0, -.265, -.005]).box(.022, .06, .03, GLOVE, [.04, -.245, -.035], [.4, 0, 0]);
  const cuff = new GB().taper(.09, .05, .094, 1.08, 1.08, NAVY, [0, -.165, 0]).box(.1, .01, .105, GOLD, [0, -.14, 0]).taper(.102, .064, .102, .86, .86, 0xf4f3ef, [0, -.2, 0]).taper(.073, .102, .088, 1, 1, 0xf4f3ef, [0, -.266, -.005]).box(.026, .064, .034, 0xf4f3ef, [.04, -.245, -.035], [.4, 0, 0]);
  const wand = new GB().cyl(.016, .016, .1, DK, [0, -.28, -.07], [HP, 0, 0], 6).cyl(.026, .03, .4, 0xff6a20, [0, -.28, -.32], [-HP, 0, 0], 8);
  const tab = new GB().box(.24, .02, .17, DK, [-.05, -.29, -.1], [.5, 0, 0]).box(.21, .006, .14, 0x59d8ff, [-.05, -.277, -.095], [.5, 0, 0]);
  const tool = new GB().box(.025, .03, .3, MET, [0, -.28, -.12]).torus(.035, .012, MET, [0, -.28, -.29], [HP, 0, 0], 8);
  const thigh = new GB().taper(.125, .43, .13, 1.3, 1.22, A, [0, -.2, 0]), pocket = new GB().box(.1, .14, .03, AD, [.055, -.2, -.075]);
  const shin = new GB().taper(.112, .36, .118, 1.12, 1.12, A, [0, -.18, 0]).taper(.12, .15, .14, .92, .9, BOOT, [0, -.35, .005]).taper(.115, .085, .28, .86, .6, BOOT, [0, -.435, -.05], undefined, 0, .04).box(.12, .022, .285, 0x54483c, [0, -.48, -.05]), pad = new GB().taper(.11, .13, .05, .85, .7, DK, [0, .0, -.07]).box(.128, .035, .134, REF, [0, -.24, 0]);
  return { body: variants([[0, body], [WORK, vest], [2, pack], [5, tunic]]), head: variants([[0, head], [1, deck], [2, hard], [3, cap], [4, weld], [5, offi]]), upper: variants([[0, upper], [WORK, tape]]), fore: variants([[0, fore], [11, wand], [12, tab], [13, tool], [5, cuff]]), thigh: variants([[0, thigh], [WORK, pocket]]), shin: variants([[0, shin], [WORK, pad]]) };
}
let P: ReturnType<typeof parts> | null = null;
const VERT = `attribute float aV; attribute vec3 iA,iB; attribute vec2 iV; varying vec3 vC,vN,vE; varying float vG,vS;
#include <common>
void main(){ vec3 p=position; if(aV>19.5?abs(iV.x-5.)<.5:aV>.5&&abs(aV-iV.x)>.5) p=vec3(0.); vG=0.; vS=0.;
 vec3 c=color; if(c.r>.99&&c.b>.99&&c.g<.01) c=iA; else if(c.r<.01&&c.g>.99&&c.b>.99) c=iA*.62; else if(c.r<.01&&c.g>.99&&c.b<.01) c=iB; else if(c.r>.99&&c.g<.01&&c.b<.01) { c=mix(vec3(.90,.62,.47),vec3(.22,.11,.07),iV.y); vS=1.; }
 if(aV>10.5&&aV<12.5&&max(c.r,max(c.g,c.b))>.6) vG=1.;
 mat4 m=modelMatrix*instanceMatrix; vec4 w=m*vec4(p,1.); vC=c; vN=mat3(m)*normal; vE=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
// interior light: warm lamps overhead, cool bounce, two cel steps, thin rim. No scene lights needed
const FRAG = `varying vec3 vC,vN,vE; varying float vG,vS; uniform vec3 uKey; uniform float uLight;
void main(){ vec3 n=normalize(vN),e=normalize(vE); float d=dot(n,uKey), k=smoothstep(.02,.07,d)*.55+smoothstep(.52,.57,d)*.45;
 vec3 L=mix(vec3(.17,.20,.31),vec3(.30,.31,.38),n.y*.5+.5)+vec3(.86,.72,.54)*k; float r=1.-max(0.,dot(n,e)); L+=vec3(.30,.42,.60)*smoothstep(.66,.8,r)*(.35+.65*max(0.,n.y+.3));
 L=mix(L,vec3(1.,.95,.92)*(1.-.22*r*r),vS); // faces are lit flat: a cel shadow across the jaw reads as stubble
 gl_FragColor=vec4(mix(vC*L*uLight,vC*1.3,vG),1.);
 #include <colorspace_fragment>
}`;

const m = new THREE.Matrix4(), base = new THREE.Matrix4(), tor = new THREE.Matrix4(), up = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3(), _c = new THREE.Color();
const at = (o: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number) => o.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), one);
type K = 'body' | 'head' | 'upper' | 'fore' | 'thigh' | 'shin';

export class Crew {
  group = new THREE.Group(); private mesh = {} as Record<K, THREE.InstancedMesh>; private t = 0; private cheerT = 0; private cheerK = 0; private look = new THREE.Vector3(); private hasLook = false; private range = 0; /** per person, how much the head follows */ private follow: number[] = [];
  constructor(parent: THREE.Object3D, private list: CrewMember[], light = 1) {
    P ??= parts(); const n = list.length, mat = new THREE.ShaderMaterial({ vertexColors: true, vertexShader: VERT, fragmentShader: FRAG, uniforms: { uKey: { value: new THREE.Vector3(.35, .85, -.4).normalize() }, uLight: { value: light } } });
    const box = new THREE.Box3(); for (const f of list) { box.expandByPoint(p.set(f.x - 1.5, f.y - .5, f.z - 1.5)); box.expandByPoint(p.set(f.x + 1.5, f.y + 3, f.z + 1.5 + (f.a === 'walk' ? f.l ?? 8 : 0))); } const ball = box.getBoundingSphere(new THREE.Sphere());
    for (const k of Object.keys(P) as K[]) {
      const per = k === 'body' || k === 'head' ? 1 : 2, g = new THREE.BufferGeometry(); for (const a in P[k].attributes) g.setAttribute(a, P[k].attributes[a]);
      const iA = new Float32Array(n * per * 3), iB = new Float32Array(n * per * 3), iV = new Float32Array(n * per * 2);
      list.forEach((f, i) => { for (let s = 0; s < per; s++) { const j = i * per + s; _c.set(f.hat === 5 && (k === 'thigh' || k === 'shin') ? f.c2 : f.c).toArray(iA, j * 3); _c.set(f.c2).toArray(iB, j * 3); const prop = f.a === 'signal' ? 11 : f.a === 'tablet' && s === 0 ? 12 : (f.a === 'work' || f.a === 'weld') && s === 1 ? 13 : f.hat === 5 ? 5 : 0; iV[j * 2] = k === 'head' ? f.hat : k === 'body' ? f.hat : k === 'fore' ? prop : f.hat === 5 ? 5 : 0; iV[j * 2 + 1] = f.skin ?? (i * .37) % 1; } });
      g.setAttribute('iA', new THREE.InstancedBufferAttribute(iA, 3)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(iB, 3)); g.setAttribute('iV', new THREE.InstancedBufferAttribute(iV, 2));
      const I = this.mesh[k] = new THREE.InstancedMesh(g, mat, n * per); I.boundingSphere = ball; I.name = 'crew-' + k; this.group.add(I);
    }
    parent.add(this.group); this.update(0);
  }
  visible(on: boolean) { this.group.visible = on; }
  /** everybody throws their arms up for a while */
  cheer(sec: number) { this.cheerT = Math.max(this.cheerT, sec); }
  /** the heads of those who have this point (same space as the positions) roughly in front of them, within `range` metres, follow it; bodies stay put. null = back to work */
  watch(pt: THREE.Vector3 | null, range = 8) { this.hasLook = !!pt; this.range = range; if (pt) this.look.copy(pt); }
  /** the officer: `salute` holds the hand at the cap, `talk` adds small gestures. She turns to whoever she watches, or to `face` (yaw) */
  officer = { salute: false, talk: false, face: null as number | null }; private oS = 0; private oT = 0; private oY: number | null = null;
  update(dt: number) {
    const t = this.t += dt; this.cheerT -= dt; this.cheerK += ((this.cheerT > 0 ? 1 : 0) - this.cheerK) * Math.min(1, dt * 4); const M = this.mesh;
    this.list.forEach((f, i) => {
      const ph = t + i * 1.7, S = (i * 7) % 3; let z = f.z, yaw = f.r, lean = -.02, twist = 0, hy = Math.sin(ph * .45) * .25, hp = Math.sin(ph * .31 + 1) * .08; const br = Math.sin(ph * 1.5) * .012;
      let aLx = .08, aLz = .14, eL = .22, aRx = .06, aRz = .14, eR = .25, lL = .03, lR = -.02, kL = .03, kR = .05, sp = .07;
      if (f.a === 'walk') { const L = f.l ?? 8, v = 1.15, u = (ph * v) % (2 * L), a = ph * 5.2, s = Math.sin(a); z += u < L ? u : 2 * L - u; yaw = u < L ? Math.PI : 0; lL = s * .5; lR = -s * .5; kL = Math.max(0, Math.cos(a)) * .85 + .08; kR = Math.max(0, -Math.cos(a)) * .85 + .08; aLx = -s * .45; aRx = s * .45; eL = eR = .45; lean = -.05; twist = s * .08; sp = .02; hy *= .4; }
      else if (f.a === 'work') { const w = Math.sin(ph * 4.2); lean = -.32; aLx = 1.05; eL = .75; aRx = 1.0 + w * .16; eR = .7 + w * .25; aLz = -.05; aRz = .02; hp = -.18; hy *= .3; lL = .42; kL = .5; lR = -.18; kR = .22; }
      else if (f.a === 'weld') { lean = -.42; lL = 1.45; kL = 1.75; lR = -.1; kR = 1.45; aLx = 1.2; aRx = 1.25 + Math.sin(ph * 2.2) * .06; eL = .6; eR = .55; hp = -.15; hy *= .2; }
      else if (f.a === 'rail') { lean = -.26; aLx = aRx = .75; eL = eR = .85; aLz = aRz = .22; lL = .2; kL = .1; lR = -.12; hp = -.12; yaw += Math.sin(ph * .3) * .12; }
      else if (f.a === 'signal') { const k = Math.sin(t * 3); aLx = aRx = 1.75; aLz = aRz = .55 - k * .35; eL = eR = .9 + k * .45; }
      else if (f.a === 'salute') { aRx = 1.05; aRz = .72; eR = 2.15; hp = .06; hy *= .15; aLx = 0; aLz = .06; eL = .05; }
      else if (f.a === 'wave') { aRx = 2.75; aRz = .35 + Math.sin(ph * 6) * .28; eR = .35 + Math.sin(ph * 6) * .3; hp = .12; }
      else if (f.a === 'tablet') { aLx = .55; eL = 1.25; aLz = -.1; aRx = .6 + Math.sin(ph * 2) * .05; eR = 1.35 + Math.sin(ph * 5) * .08; aRz = -.12; hp = -.32; hy *= .4; }
      else if (f.a === 'officer') { const O = this.officer, mixk = (a: number, b: number, k: number) => a + (b - a) * k; this.oS += ((O.salute ? 1 : 0) - this.oS) * Math.min(1, dt * 7); this.oT += ((O.talk ? 1 : 0) - this.oT) * Math.min(1, dt * 4);
        this.oY ??= f.r; const dx = this.look.x - f.x, dz = this.look.z - f.z, seen = this.hasLook && Math.hypot(dx, dz) < 14, want = O.face ?? (seen ? Math.atan2(-dx, -dz) : f.r), er = Math.atan2(Math.sin(want - this.oY), Math.cos(want - this.oY)), st = clamp(er * 2.5, -1.7, 1.7); if (Math.abs(er) > .04) this.oY += st * dt; yaw = this.oY;
        const mv = clamp((Math.abs(st) - .25) * 1.2, 0, 1), sw = Math.sin(t * 9); kL += Math.max(0, sw) * .5 * mv; lL += Math.max(0, sw) * .25 * mv; kR += Math.max(0, -sw) * .5 * mv; lR += Math.max(0, -sw) * .25 * mv; sp = .025; // small steps while turning
        const g = this.oT * (1 - this.oS); aRx = mixk(.02, .55 + Math.sin(t * 2.3) * .14, g); eR = mixk(.14, 1.25 + Math.sin(t * 3.1) * .22, g); aRz = mixk(.1, .16, g); aLx = .02; aLz = .1; eL = .14; hp = .02 + g * Math.sin(t * 5.2) * .05; hy *= .25;
        aRx = mixk(aRx, 1.60, this.oS); aRz = mixk(aRz, 0.00, this.oS); eR = mixk(eR, 2.10, this.oS); }
      else if (S === 1) { aLx = aRx = -.05; aLz = aRz = .62; eL = eR = 1.5; } // hands on hips
      const ck = f.a === 'officer' ? 0 : this.cheerK, idle = f.a !== 'walk' && f.a !== 'weld' && f.a !== 'rail';
      { const dx = this.look.x - f.x, dz = this.look.z - z, dy = this.look.y - f.y - 1.6, flat = Math.hypot(dx, dz), a = Math.atan2(-dx, -dz) - yaw, d = Math.atan2(Math.sin(a), Math.cos(a)); let wk = this.follow[i] ?? 0;
        const on = this.hasLook && flat < this.range * (wk > .5 ? 1.15 : 1) && Math.abs(d) < (wk > .5 ? 1.4 : 1.2); wk = this.follow[i] = wk + ((on ? 1 : 0) - wk) * Math.min(1, dt * 3);
        if (wk > .01) { hy += (clamp(d, -1.1, 1.1) - hy) * wk; hp += (clamp(Math.atan2(dy, flat), -.4, .85) - hp) * wk; } }
      let hop = 0; if (ck > .01 && f.a !== 'rail') { const j = Math.sin(ph * 7.5), b = (x: number, y: number) => x + (y - x) * ck; if (S === 2) hop = Math.max(0, j) * .13 * ck; aRx = b(aRx, 2.85 + j * .2); eR = b(eR, .3 - j * .25); aRz = b(aRz, .22); if (S) { aLx = b(aLx, 2.8 - j * .2); eL = b(eL, .3 + j * .25); aLz = b(aLz, .22); } if (idle) { lL = b(lL, .06); lR = b(lR, -.04); kL = b(kL, .1); kR = b(kR, .1); } lean = b(lean, .04); }
      // the lower foot carries the weight, so the hips never float
      const reach = (l: number, k: number) => Math.cos(l) * TH + Math.cos(l - k) * (SH + SOLE), hip = Math.max(reach(lL, kL), reach(lR, kR));
      base.compose(p.set(f.x, f.y + (hip + hop) * (f.s ?? 1), z), q.setFromEuler(e.set(0, yaw, 0)), sc.setScalar(f.s ?? 1));
      tor.multiplyMatrices(base, at(m, 0, 0, 0, lean, twist, 0)); M.body.setMatrixAt(i, tor);
      M.head.setMatrixAt(i, up.multiplyMatrices(tor, at(m, 0, .57 + br, -.005, hp - lean * .6, hy, 0)));
      for (let s = 0; s < 2; s++) {
        const g = s ? 1 : -1, ax = s ? aRx : aLx, az = s ? aRz : aLz, el = s ? eR : eL;
        up.multiplyMatrices(tor, m.compose(p.set(g * .215, .485 + br, 0), q.setFromEuler(e.set(ax, 0, g * az, 'XYZ')), one)); M.upper.setMatrixAt(i * 2 + s, up); up.multiply(at(m, 0, -UP_L, 0, el, 0, 0)); M.fore.setMatrixAt(i * 2 + s, up);
        up.multiplyMatrices(base, m.compose(p.set(g * .088, 0, 0), q.setFromEuler(e.set(s ? lR : lL, 0, g * sp, 'XYZ')), one)); M.thigh.setMatrixAt(i * 2 + s, up); up.multiply(at(m, 0, -TH, 0, -(s ? kR : kL), 0, -g * sp)); M.shin.setMatrixAt(i * 2 + s, up);
      }
    });
    for (const k in M) M[k as K].instanceMatrix.needsUpdate = true;
  }
}

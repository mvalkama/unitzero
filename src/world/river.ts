import * as THREE from 'three';
import { AVENUE_X, BLOCKS, BRIDGE_X, RIVER } from '../core/layout';
import { GB } from '../core/geo';
import { rng } from '../core/rng';
import type { WorldAPI } from '../core/types';
import { HAZE, HASH, U, worldMat, type SunMap } from './mats';

const RED = 0xc8402f, RED2 = 0x94302a, CON = 0xb9b3a6, CON2 = 0x8d887e, DK = 0x3a3c44, WH = 0xeeeae0, YE = 0xf0b832;
const R = RIVER, MID = (R.z0 + R.z1) / 2, SPAN = R.z1 - R.z0, HW = 7.3, AH = 8.5;
type V3 = [number, number, number];
/** box from a to b in a plane x = const */
const strut = (g: GB, x: number, y0: number, z0: number, y1: number, z1: number, w: number, h: number, c: number) => { const dy = y1 - y0, dz = z1 - z0; g.box(w, h, Math.hypot(dy, dz) + .1, c, [x, (y0 + y1) / 2, (z0 + z1) / 2], [Math.atan2(-dy, dz), 0, 0]); };

/** red tied-arch bridge along Z; `down` = the middle has been shot out */
function bridge(g: GB, x: number, down: boolean) {
  const N = 12, zAt = (i: number) => R.z1 - SPAN * i / N, yAt = (i: number) => .4 + AH * (1 - (2 * i / N - 1) ** 2), keep = (i: number) => !down || i < 3 || i >= N - 3;
  const deck = (z0: number, z1: number) => { const l = z1 - z0, m = (z0 + z1) / 2; g.box(14.8, .5, l, CON, [x, -.29, m]).box(13, .6, l, CON2, [x, -.8, m]); for (const s of [-1, 1]) { g.box(.5, 1.1, l, RED, [x + s * HW, -.35, m]); for (const y of [.62, 1.12]) g.box(.09, .09, l, WH, [x + s * 6.95, y, m]); for (let z = z0 + .3; z < z1; z += 2.4) g.box(.12, 1.15, .12, WH, [x + s * 6.95, .58, z]); } };
  if (down) { deck(R.z1 - 8, R.z1); deck(R.z0, R.z0 + 8); } else deck(R.z0, R.z1);
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
    if (!keep(i)) continue; strut(g, x + s * HW, yAt(i), zAt(i), yAt(i + 1), zAt(i + 1), .75, .85, RED); if (i && keep(i - 1)) strut(g, x + s * HW, 0, zAt(i), yAt(i), zAt(i), .16, .16, RED2);
  }
  if (!down) for (const i of [4, 5, 6, 7, 8]) g.box(HW * 2, .45, .45, RED, [x, yAt(i) + .1, zAt(i)]); // wind bracing, well above a car
  for (const s of [-1, 1]) for (const z of [R.z0 - .6, R.z1 + .6]) g.box(1.7, 3.2, 1.7, CON, [x + s * (HW + .2), .2, z]).taper(2, .5, 2, .7, .7, CON2, [x + s * (HW + .2), 2.05, z]).box(.5, .7, .5, 0xffe2a0, [x + s * (HW + .2), 2.6, z]);
  for (const z of down ? [R.b1 - 3] : [R.b1 - 5, R.b0 + 5]) for (const s of [-1, 1]) g.cyl(.9, 1.1, 3.4, CON2, [x + s * 4.5, R.bed + 1.4, z], undefined, 10);
  if (down) { // slabs in the water, torn steel, bent rebar
    g.box(13.6, .7, 7.6, CON, [x + .6, -2.2, -258.4], [.42, .06, .09]).box(12.2, .7, 6, CON2, [x - .9, -2.5, -265.6], [-.36, -.12, -.14]).box(4, 1.2, 3, CON2, [x + 5.5, -2.3, -262], [.3, .7, .2]);
    strut(g, x + HW + .4, -2.6, -255, 3.6, -258.5, .75, .85, RED2); strut(g, x - HW + 1.4, -2.8, -268, 1.4, -261, .75, .85, RED2); g.box(9, .8, .75, RED2, [x - 1, -1.7, -261.4], [.1, .4, .22]);
    for (let i = 0; i < 9; i++) for (const [z, d] of [[R.z1 - 8, -1], [R.z0 + 8, 1]]) g.box(.07, .07, 1.5 + (i % 3) * .6, 0x7a4a36, [x - 6 + i * 1.5, -.35 - (i % 2) * .3, z + d * .7], [d * (.2 + (i % 4) * .13), (i % 3 - 1) * .25, 0]);
  }
}
/** road block about 12.6 m wide, across the X axis, 2.8 m high */
function block(g: GB, k: number, x: number, z: number, ns: boolean) {
  const q = rng(50 + k), o = new GB(), burnt = 0x3b3432, body = [0x4a7f86, 0xb9b0a0, 0x8a4a3a][k % 3];
  // a bus slewed across the lanes, concrete barriers in front and behind, signs
  o.box(10.4, 2.1, 2.4, body, [-.6, 1.65, 0]).box(10.45, .75, 2.46, 0x20262e, [-.6, 1.95, 0]).box(10.2, .16, 2.3, WH, [-.6, 2.76, 0]).box(10.5, .25, 2.5, burnt, [-.6, .62, 0]).box(10.46, .16, 2.48, YE, [-.6, 1.25, 0]); for (let i = 0; i < 8; i++) o.box(.14, .8, 2.5, body, [-5.2 + i * 1.32, 1.95, 0]);
  for (const a of [-4.4, 2.6]) for (const s of [-1, 1]) o.cyl(.5, .5, .32, 0x18191d, [a, .5, s * 1.05], [Math.PI / 2, 0, 0], 10);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const a = -5 + i * 2.5 + (q() - .5) * .3, r = (q() - .5) * .16; o.taper(2.35, .95, .75, 1, .38, i % 2 ? CON : 0xd8d2c4, [a, .47, s * 2.2], [0, r, 0]); if ((i + k) % 2) o.box(2.2, .16, .04, RED, [a, .6, s * 2.52], [s * -.24, r, 0]); }
  o.box(1.6, 2.2, 1.5, CON2, [5.4, .9, .2], [.2, .4, .3]).box(1.3, 1.2, 1.6, CON, [5.5, .5, -1.3], [.4, .2, .1]);
  for (const s of [-1, 1]) { o.box(3.4, .85, .08, WH, [0, 1.75, s * 2.72]); for (let i = 0; i < 4; i++) o.box(.42, .84, .1, RED, [-1.25 + i * .84, 1.75, s * 2.72], [0, 0, s * .5]); for (const a of [-1.4, 1.4]) o.box(.09, 1.4, .09, DK, [a, .7, s * 2.68]).sphere(.17, 0xffa020, [a, 2.32, s * 2.72], undefined, 8); }
  const b = o.build(); g.add(b, 0, [0, 0, 0]); const src = b.attributes.color.array, t = g.parts[g.parts.length - 1]; (t.attributes.color.array as Float32Array).set(src as Float32Array); t.applyMatrix4(new THREE.Matrix4().makeRotationY(ns ? 0 : Math.PI / 2).setPosition(x, 0, z)); b.dispose();
}

export function createRiver(group: THREE.Group, api: WorldAPI, sun: SunMap) {
  const g = new GB(); bridge(g, BRIDGE_X, false); bridge(g, AVENUE_X, true);
  // embankment: parapet on the city side, ribs and stairs on the revetment
  const col = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => api.addCollider(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1), 'river');
  for (const [a, b] of [[-241, BRIDGE_X - 8], [BRIDGE_X + 8, AVENUE_X - 8], [AVENUE_X + 8, 241]]) { g.box(b - a, .8, .4, CON, [(a + b) / 2, .4, -242.6]).box(b - a, .14, .6, WH, [(a + b) / 2, .86, -242.6]); for (let x = a + 2; x < b; x += 6) g.box(.5, 1.05, .62, CON2, [x, .5, -242.6]); col(a, -1, -242.9, b, .95, -242.3); }
  const sl = Math.atan2(-R.bed, R.b1 - R.z1), L = Math.hypot(R.bed, 5); for (let x = -240; x <= 240; x += 13) for (const s of [-1, 1]) g.box(.5, .24, L, CON2, [x, R.bed / 2, MID + s * (SPAN / 2 - 2.5)], [s * sl + (s > 0 ? Math.PI : 0), 0, 0]);
  // a few abandoned boats and stones break the waterline
  for (const [x, z, r] of [[-60, -266, .3], [58, -254, -.5], [112, -264, .9]]) g.taper(2, 1, 6, .8, .9, 0x3f6f8a, [x, R.water + .2, z], [Math.PI, r, 0]).box(1.5, .1, 4.8, WH, [x, R.water + .72, z], [0, -r, 0]);
  const q = rng(8); for (let i = 0; i < 46; i++) { const x = -235 + q() * 470, s = .5 + q() * 1.3; if (Math.abs(x - BRIDGE_X) < 9) continue; g.taper(s * 1.7, s, s * 1.3, .7, .6, CON2, [x, R.water - .15, q() < .5 ? R.b0 - .6 - q() : R.b1 + .6 + q()], [0, q() * 3, 0]); }
  const m = new THREE.Mesh(g.build(), worldMat('plain')); m.name = 'river-works'; m.receiveShadow = m.castShadow = true; group.add(m);
  const bg = new GB(); BLOCKS.forEach((b, k) => { block(bg, k, b.x, b.z, b.ns); const h = b.ns ? [6.3, 1.4] : [1.4, 6.3]; col(b.x - h[0], 0, b.z - h[1], b.x + h[0], 2.8, b.z + h[1]); const w = b.ns ? [6.3, 2.6] : [2.6, 6.3]; col(b.x - w[0], 0, b.z - w[1], b.x + w[0], .95, b.z + w[1]); sun.boxes.push({ x0: b.x - h[0], z0: b.z - h[1], x1: b.x + h[0], z1: b.z + h[1], h: 2.6, on: () => true }); });
  const bm = new THREE.Mesh(bg.build(), worldMat('plain')); bm.name = 'road-blocks'; bm.receiveShadow = bm.castShadow = true; group.add(bm);
  // bridge decks and rails
  const deck = (x: number, z0: number, z1: number) => { col(x - 7.5, -1.2, z0, x + 7.5, 0, z1); for (const s of [-1, 1]) col(x + s * 7.1 - .2, 0, z0, x + s * 7.1 + .2, 1.25, z1); };
  deck(BRIDGE_X, R.z0 - .5, R.z1 + .5); deck(AVENUE_X, R.z1 - 8, R.z1 + .5); deck(AVENUE_X, R.z0 - .5, R.z0 + 8);
  for (const x of [BRIDGE_X, AVENUE_X]) for (const s of [-1, 1]) for (const z of [R.z0 - .6, R.z1 + .6]) col(x + s * 7.5 - .85, 0, z - .85, x + s * 7.5 + .85, 2.2, z + .85);
  // crater left by the mine
  const cr = new THREE.Mesh(new THREE.CircleGeometry(3.4, 22).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'varying vec2 u; void main(){ u=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; void main(){ float a=atan(u.y,u.x),r=length(u)/3.4; float e=.78+.12*sin(a*7.)+.09*sin(a*13.+1.); float k=1.-smoothstep(e-.35,e,r); gl_FragColor=vec4(mix(vec3(.02,.018,.02),vec3(.09,.075,.07),smoothstep(.2,.5,r)),k*.93); }' })); cr.visible = false; cr.name = 'crater'; group.add(cr);
  // water: one opaque quad, sky mirrored on two scrolling noise layers, cel-stepped glints and foam along the banks
  const wm = new THREE.ShaderMaterial({ fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: U.uTime, uGrain: U.uGrain, uHor: U.uHor, uZen: U.uZen, uSun: U.uSun },
    vertexShader: `varying vec3 vWP; varying float vFogDepth; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; vec4 v=viewMatrix*w; vFogDepth=-v.z; gl_Position=projectionMatrix*v; }`,
    fragmentShader: `uniform sampler2D uGrain; uniform float uTime; uniform vec3 uHor,uZen,uSun,fogColor; uniform float fogNear,fogFar; varying vec3 vWP; varying float vFogDepth; ${HASH}
void main(){ vec2 P=vWP.xz; vec3 a=texture2D(uGrain,P*vec2(.012,.045)+vec2(uTime*.011,0.)).rgb, b=texture2D(uGrain,P*vec2(.04,.13)+vec2(uTime*.03,.4)).rgb; vec3 V=normalize(vWP-cameraPosition); float n=a.g*.6+b.g*.4; vec3 N=normalize(vec3((a.b-.5)*.22,1.,(b.b-.5)*.3)), Q=reflect(V,N); float fr=.12+.88*pow(1.-max(0.,-V.y),3.);
 vec3 deep=mix(vec3(.035,.13,.17),vec3(.06,.24,.27),smoothstep(.47,.53,n)); vec3 sky=mix(uHor*vec3(1.,.94,.92),uZen,smoothstep(.02,.45,Q.y)); vec3 c=mix(deep,sky,fr*.8); c+=vec3(1.,.72,.4)*smoothstep(.93,.97,dot(Q,uSun)+(b.r-.5)*.12)*.7; c+=vec3(.35,.4,.4)*smoothstep(.60,.63,n)*(1.-fr)*.35;
 float e=min(vWP.z+272.6,-249.4-vWP.z); c=mix(c,vec3(.80,.86,.84),step(e,.35+.7*b.g+.25*sin(uTime*.8+P.x*.4))*.75);
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
${HAZE}
}` });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2300, 24.4, 40, 1).rotateX(-Math.PI / 2).translate(0, R.water, MID), wm); water.name = 'water'; group.add(water);
  return { crater(p: THREE.Vector3 | null) { cr.visible = !!p; if (p) cr.position.set(p.x, .03, p.z); } };
}

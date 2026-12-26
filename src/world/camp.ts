import * as THREE from 'three';
import { GB } from '../core/geo';
import { toonLook, toonRamp, toonVC } from '../core/materials';
import type { WorldAPI } from '../core/types';
const PI = Math.PI, F = (px: number, w = 900) => `${w} ${px}px "Hiragino Sans","Noto Sans JP","Noto Sans CJK JP","Yu Gothic",Arial,sans-serif`;
const RED = '#c8322c', INK = '#1d2433', PAPER = '#f3eee0';
/** The pilot recruitment stand where the story starts: the player was signing up when the attack began. Everyone else has fled. */
export function createCamp(group: THREE.Group, W: WorldAPI) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d')!; c.textAlign = 'center'; c.textBaseline = 'middle';
  const text = (s: string, x: number, y: number, px: number, col: string, max = 999) => { c.font = F(px); c.fillStyle = col; c.fillText(s, x, y, max); };
  // 0,0 640x96: canopy front   0,96 128x416 flag   128,96 288x416 poster   416,96 160x208 form   576,96.. badge sheet
  c.fillStyle = RED; c.fillRect(0, 0, 640, 96); text('パイロット志願受付', 215, 50, 44, '#fff', 390); text('PILOT RECRUITMENT', 520, 50, 26, '#fff', 210);
  c.fillStyle = RED; c.fillRect(0, 96, 128, 416); c.fillStyle = '#fff'; c.fillRect(8, 104, 112, 6); [...'志願兵募集'].forEach((s, i) => text(s, 64, 160 + i * 74, 66, '#fff'));
  c.fillStyle = '#f0b64a'; c.fillRect(128, 96, 288, 416); c.fillStyle = '#e0702f'; c.beginPath(); c.arc(272, 290, 118, 0, 7); c.fill();
  c.fillStyle = INK; for (const [x, y, w, h] of [[252, 180, 40, 36], [222, 214, 100, 76], [186, 206, 40, 44], [318, 206, 40, 44], [190, 250, 28, 90], [326, 250, 28, 90], [236, 290, 72, 34], [230, 322, 34, 100], [280, 322, 34, 100], [220, 414, 48, 18], [276, 414, 48, 18]]) c.fillRect(x, y, w, h); c.fillStyle = '#ffe9a0'; c.fillRect(260, 192, 24, 8);
  text('君が乗る', 272, 136, 58, INK, 270); text('YOU ARE THE PILOT', 272, 470, 27, INK, 270);
  c.fillStyle = PAPER; c.fillRect(416, 96, 160, 208); text('志願書', 496, 122, 28, INK); c.fillStyle = '#8b8f98'; for (let i = 0; i < 8; i++) c.fillRect(432, 150 + i * 17, i % 3 === 2 ? 80 : 128, 4); c.strokeStyle = RED; c.lineWidth = 5; c.beginPath(); c.arc(540, 272, 20, 0, 7); c.stroke();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const P: THREE.BufferGeometry[] = [], sign = (u: number, v: number, w: number, h: number, W0: number, H0: number, p: [number, number, number], r: [number, number, number]) => { const g = new THREE.PlaneGeometry(W0, H0), a = g.attributes.uv; for (let i = 0; i < 4; i++) a.setXY(i, (u + 2 + a.getX(i) * (w - 4)) / 1024, 1 - (v + 2 + (1 - a.getY(i)) * (h - 4)) / 512); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), new THREE.Vector3(1, 1, 1))); P.push(g); };
  const b = new GB(), WH = 0xf0ece2, RD = 0xc8322c, DK = 0x3a4050, WD = 0xb58a5a, GR = 0x8a92a3, GN = 0x5d6b4a, BL = 0x3b5470;
  // canopy: x 23.2..29.6, z 194.4..199.4, open to the north
  const x0 = 23.2, x1 = 29.6, z0 = 194.4, z1 = 199.4, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, sl = Math.hypot(d / 2 + .15, .8), an = Math.atan2(.8, d / 2 + .15);
  for (const x of [x0, x1]) for (const z of [z0, z1]) { b.box(.07, 2.5, .07, GR, [x, 1.25, z]).box(.34, .05, .34, DK, [x, .03, z]).box(.24, .26, .3, 0xc9b88c, [x, .18, z]); }
  for (const z of [z0, z1]) b.box(w, .06, .06, GR, [xm, 2.48, z]); for (const x of [x0, x1]) b.box(.06, .06, d, GR, [x, 2.48, zm]);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.box(w / 6 + .06, .035, sl, i % 2 ? RD : WH, [x0 + (i + .5) * w / 6, 2.93, zm + s * (d / 4 + .04)], [s * an, 0, 0]);
  b.box(w + .1, 1.9, .03, WH, [xm, 1.5, z1 + .03]).box(w + .1, .3, .03, RD, [xm, .42, z1 + .04]); b.box(w + .1, .34, .03, RD, [xm, 2.36, z1 + .045]);
  sign(0, 0, 640, 96, w, .62, [xm, 2.26, z0 - .06], [0, PI, 0]); sign(0, 0, 640, 96, w, .62, [xm, 2.26, z0 - .02], [0, 0, 0]);
  // sign-up desk on the left, with everything dropped where it was
  const tx = 24.45, tz = 195.5; b.box(1.9, .05, .8, WH, [tx, .76, tz]).box(1.94, .5, .02, RD, [tx, .5, tz - .4]); for (const x of [-.85, .85]) for (const z of [-.3, .3]) b.box(.05, .74, .05, GR, [tx + x, .37, tz + z]);
  b.box(.38, .02, .27, DK, [tx - .5, .795, tz + .05], [0, .2, 0]).box(.38, .26, .02, DK, [tx - .53, .92, tz - .1], [-.25, .2, 0]).box(.34, .22, .01, 0x8fd8ff, [tx - .53, .925, tz - .086], [-.25, .2, 0]); // laptop, still on
  b.cyl(.045, .035, .1, WH, [tx + .82, .835, tz - .18], [0, 0, 0], 9).cyl(.04, .04, .01, 0x5a3a24, [tx + .82, .882, tz - .18], [0, 0, 0], 9).box(.14, .02, .02, 0x20304a, [tx + .3, .8, tz + .1], [0, .7, 0]).box(.05, .09, .05, RD, [tx + .62, .83, tz + .16]);
  for (const [x, z, r] of [[.1, .08, .1], [.42, -.02, -.25], [.13, .1, .35]]) sign(416, 96, 160, 208, .21, .29, [tx + x, .792 + r * .01, tz + z], [-PI / 2, r, 0]);
  const chair = (x: number, z: number, r: number, fallen = false) => { const g = new GB(); g.box(.42, .04, .42, BL, [0, .45, 0]).box(.42, .34, .03, BL, [0, .74, .22], [.12, 0, 0]); for (const s of [-1, 1]) for (const k of [-1, 1]) g.box(.03, k > 0 ? .8 : .45, .03, GR, [s * .2, k > 0 ? .4 : .22, k * .2]); const n = g.build(); n.rotateX(fallen ? PI / 2 : 0); n.rotateY(r); n.translate(x, fallen ? .24 : 0, z); b.parts.push(n); };
  chair(24.1, 196.5, 0); chair(25, 196.7, .5, true); chair(24.1, 198.3, PI); chair(24.9, 198.3, PI); chair(28.6, 198.4, PI - .2);
  // kit issue on the right: crates, folded suits, three helmets, one is missing
  b.box(.8, .5, .6, GN, [28.7, .25, 195.7]).box(.84, .07, .64, DK, [28.7, .3, 195.7]).box(.8, .5, .6, GN, [28.75, .25, 196.5], [0, .08, 0]).box(.7, .45, .55, GN, [28.72, .73, 196.1], [0, -.12, 0]);
  for (const [x, y, z, r, k] of [[28.6, .64, 195.55, .4, WH], [28.75, 1.09, 196.1, -.5, WH], [28.55, .13, 194.95, 1.1, RD]] as const) { const cs = Math.cos(r), sn = Math.sin(r); b.sphere(.145, k, [x, y, z], [1, 1, 1.1], 12).box(.21, .1, .1, 0x18202e, [x - sn * .11, y + .01, z - cs * .11], [0, r, 0]).box(.05, .05, .24, RD, [x, y + .135, z], [0, r, 0]); }
  for (let i = 0; i < 3; i++) b.box(.36, .07, .28, i === 1 ? BL : 0xd8842e, [28.85, .54 + i * .072, 196.72], [0, i * .1, 0]);
  b.cyl(.17, .17, .62, 0x4a5a3c, [27.7, .17, 198.6], [0, .5, PI / 2], 10).box(.04, .1, .3, DK, [27.7, .36, 198.6], [0, .5, 0]); // someone's bag
  // poster on an easel, facing whoever stands under the canopy
  for (const s of [-1, 1]) b.box(.05, 1.75, .05, WD, [28.95 + s * .36, .87, 193.5 + s * .16], [-.1, -.42, 0]); b.box(.05, 1.6, .05, WD, [29.1, .8, 193.1], [.22, -.42, 0]).box(.86, 1.22, .03, WD, [28.95, 1.12, 193.48], [-.1, -.42, 0]); sign(128, 96, 288, 416, .8, 1.155, [28.944, 1.122, 193.5], [-.1, -.42, 0]);
  // flags along the kerb
  for (const [x, z, r] of [[21.4, 192.6, .25], [21.4, 188.9, .12], [31, 191.8, -.2]]) { b.cyl(.025, .025, 3.1, GR, [x, 1.55, z], [0, 0, 0], 6).cyl(.2, .24, .12, DK, [x, .06, z], [0, 0, 0], 10).box(.72, .03, .03, GR, [x + .34 * Math.cos(r), 3, z - .34 * Math.sin(r)], [0, r, 0]); for (const f of [0, PI]) sign(0, 96, 128, 416, .66, 2.145, [x + .37 * Math.cos(r) + (f ? -1 : 1) * .006 * Math.sin(r), 1.9, z - .37 * Math.sin(r) + (f ? -1 : 1) * .006 * Math.cos(r)], [0, r + f, 0]); }
  // papers blown over the street
  for (const [x, z, r] of [[26.7, 194, .4], [25.4, 193.1, 1.2], [27.6, 192.6, -.5], [24.3, 191.5, 2], [26.2, 190.6, .1], [29.3, 190.2, 1.6], [25.6, 197.5, -.9]]) sign(416, 96, 160, 208, .21, .29, [x, .035, z], [-PI / 2, r, 0]);
  const root = new THREE.Group(); root.name = 'camp'; const m = new THREE.Mesh(b.build(), toonVC()); m.castShadow = m.receiveShadow = true; const mat = new THREE.MeshToonMaterial({ map: tex, gradientMap: toonRamp() }); mat.onBeforeCompile = s => toonLook(s);
  const pos: number[] = [], nor: number[] = [], uv: number[] = []; for (const g of P) { const n = g.toNonIndexed(); pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); uv.push(...n.attributes.uv.array); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); const s = new THREE.Mesh(sg, mat); s.receiveShadow = true; root.add(m, s); group.add(root);
  const col = (a: number, h: number, e: number, f: number, g: number) => W.addCollider(new THREE.Vector3(a, 0, e), new THREE.Vector3(f, h, g), 'camp'); col(tx - .97, .8, tz - .42, tx + .97, tz + .42); col(28.3, 1, 195.4, 29.2, 196.85); col(x0 - .05, 2.5, z1 - .05, x1 + .05, z1 + .1); for (const x of [x0, x1]) col(x - .06, 2.5, z0 - .06, x + .06, z0 + .06);
  return root;
}

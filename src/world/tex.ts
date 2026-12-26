import * as THREE from 'three';
import { rng } from '../core/rng';

/** Facade texture array: layers are 12.8 x 12.8 m (4 bays x 4 floors of 3.2 m), v=0 at a floor line. Alpha = glass mask. */
export const L = { plain: 0, office: 1, ribbon: 2, curtain: 3, balcony: 4, tile: 5, shop: 6, sign: 7 } as const;
const S = 1024, M = 12.8, PX = S / M;
const FONT = '"Hiragino Sans","Noto Sans CJK JP","Noto Sans JP","Yu Gothic",sans-serif';

function ctx2d(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true })!; }
let cjk: boolean | null = null;
/** true if the device really has Japanese glyphs (not tofu boxes) */
function hasCJK() {
  if (cjk !== null) return cjk;
  const draw = (s: string) => { const c = ctx2d(40, 40); c.font = '32px ' + FONT; c.fillText(s, 2, 34); return c.getImageData(0, 0, 40, 40).data.join(); };
  return (cjk = draw('電') !== draw('薬') && draw('電') !== draw('\u{10FFFE}'));
}
const T = (jp: string, en: string) => (hasCJK() ? jp : en);

type Paint = (x: number, y: number, w: number, h: number, col: string, mask?: number) => void;

export function makeFacadeArray(): THREE.DataArrayTexture {
  const N = 8, data = new Uint8Array(S * S * 4 * N), R = rng(77);
  const c = ctx2d(S, S), g = ctx2d(S, S);
  const r: Paint = (x, y, w, h, col, mask = 0) => {
    const X = Math.round(x * PX), Y = Math.round(y * PX), W = Math.max(1, Math.round((x + w) * PX) - X), H = Math.max(1, Math.round((y + h) * PX) - Y);
    c.fillStyle = col; c.fillRect(X, Y, W, H); const m = Math.round(mask * 255); g.fillStyle = `rgb(${m},${m},${m})`; g.fillRect(X, Y, W, H);
  };
  const stains = (n: number, a: number) => { for (let i = 0; i < n; i++) { const x = R() * S, y = R() * S, h = 40 + R() * 160, gr = c.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgba(70,60,70,${a * R()})`); gr.addColorStop(1, 'rgba(70,60,70,0)'); c.fillStyle = gr; c.fillRect(x, y, 3 + R() * 14, h); } };
  const text = (s: string, x: number, y: number, size: number, col: string, max?: number) => { c.fillStyle = col; c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y, max); };
  /** window with frame, sill and drop shadow under the lintel */
  const win = (x: number, y: number, w: number, h: number, frame: string, panes = 2, curtain = true) => {
    r(x - .08, y - .08, w + .16, h + .16, frame); r(x, y, w, h, '#33505e', 1);
    const gr = c.createLinearGradient(0, y * PX, 0, (y + h) * PX); gr.addColorStop(0, 'rgba(18,28,48,.75)'); gr.addColorStop(.35, 'rgba(40,70,90,.1)'); gr.addColorStop(1, 'rgba(120,170,180,.35)'); c.fillStyle = gr; c.fillRect(x * PX, y * PX, w * PX, h * PX);
    if (curtain && R() < .55) { const k = .25 + R() * .3; r(x, y + .02, w * k * .8, h - .04, '#cfc4ae', .35); r(x + w * (1 - k * .5), y + .02, w * k * .5, h - .04, '#c4b8a4', .35); }
    for (let i = 1; i < panes; i++) r(x + w * i / panes - .03, y, .06, h, frame);
    r(x - .12, y + h + .06, w + .24, .1, '#8d8a90');
  };
  for (let l = 0; l < N; l++) {
    c.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    if (l === L.plain) {
      r(0, 0, M, M, '#e9e6e2'); for (let i = 0; i < 8; i++) { r(0, i * 1.6, M, .03, '#bdb8b8'); r(i * 1.6, 0, .03, M, '#cfcac8'); }
      for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { r(x * 1.6 + .3, y * 1.6 + .35, .05, .05, '#b5b0b0'); r(x * 1.6 + 1.25, y * 1.6 + .35, .05, .05, '#b5b0b0'); } stains(50, .28);
    } else if (l === L.office) {
      r(0, 0, M, M, '#efece6'); for (let f = 0; f < 4; f++) { const y = f * 3.2; r(0, y, M, .05, '#c2bcb8'); r(0, y + 3.0, M, .2, '#dcd7d0'); for (let b = 0; b < 4; b++) { win(b * 3.2 + .5, y + .55, 2.2, 1.65, '#6b6f7a', 2); r(b * 3.2, y, .04, 3.2, '#cfc9c4'); } } stains(30, .25);
    } else if (l === L.ribbon) {
      r(0, 0, M, M, '#f1efea'); for (let f = 0; f < 4; f++) { const y = f * 3.2; r(0, y + .45, M, .1, '#7d8088'); win(0, y + .55, M, 1.6, '#5c626e', 8, true); for (let b = 0; b < 4; b++) r(b * 3.2, y + .5, .18, 1.7, '#777b85'); r(0, y + 2.25, M, .06, '#b0acac'); r(0, y + 3.1, M, .04, '#c5c0bf'); }
    } else if (l === L.curtain) {
      r(0, 0, M, M, '#2f6470', 1); for (let f = 0; f < 4; f++) { const y = f * 3.2; r(0, y + 2.45, M, .75, '#27505c', .7); r(0, y + 2.4, M, .07, '#a9bcc2'); r(0, y + 3.13, M, .07, '#a9bcc2'); for (let b = 0; b < 8; b++) { const k = R() * .25; c.fillStyle = `rgba(${R() < .5 ? '20,40,60' : '140,200,200'},${k})`; c.fillRect(b * 1.6 * PX, y * PX, 1.6 * PX, 2.4 * PX); if (R() < .3) r(b * 1.6, y, 1.6, .5 + R() * .9, '#b9bdb6', .45); } } for (let b = 0; b < 8; b++) r(b * 1.6, 0, .07, M, '#c6d4d8');
    } else if (l === L.balcony) {
      r(0, 0, M, M, '#e6dfd3'); for (let f = 0; f < 4; f++) for (let b = 0; b < 2; b++) {
        const x = b * 6.4, y = f * 3.2; r(x, y, 6.4, .3, '#a59c98'); win(x + .5, y + .75, 2.5, 2.15, '#8b8f96', 2); win(x + 3.6, y + .75, 1.6, 2.15, '#8b8f96', 2);
        r(x + 5.45, y + 2.2, .8, .7, '#d9d9d6'); c.strokeStyle = '#777'; c.lineWidth = 3; c.beginPath(); c.arc((x + 5.75) * PX, (y + 2.55) * PX, .25 * PX, 0, 7); c.stroke();
        if (R() < .6) for (let i = 0; i < 4; i++) r(x + .6 + i * .55, y + .95, .42, .7 + R() * .4, ['#e8f0f4', '#d96b5e', '#6d8fc0', '#efe3b0', '#8fb58a'][R() * 5 | 0]); r(x, y, .14, 3.2, '#cfc6bb');
      }
    } else if (l === L.tile) {
      r(0, 0, M, M, '#d9cfc8'); for (let y = 0; y < 128; y++) for (let x = 0; x < 48; x++) { const k = 200 + R() * 40 | 0; r(x * .2667 + (y & 1 ? .133 : 0), y * .1, .25, .085, `rgb(${k},${k - 6},${k - 12})`); }
      for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) { const y = f * 3.2, x = b * 3.2; if ((b + f * 0) % 4 === 3) win(x + 1.1, y + .7, .9, .9, '#5d5a5e', 1, false); else win(x + .75, y + .6, 1.7, 1.45, '#4d4a50', 2); } stains(24, .2);
    } else if (l === L.shop) {
      for (let row = 0; row < 2; row++) { // each row 12.8 m wide x 4.2 m, stored in half a layer
        c.save(); g.save(); c.translate(0, row * S / 2); g.translate(0, row * S / 2); c.scale(1, 6.4 / 4.2); g.scale(1, 6.4 / 4.2);
        r(0, 0, M, 4.2, '#8f8b90'); r(0, 0, M, .5, '#b9b4b4'); r(0, 3.95, M, .25, '#5b5860');
        const sign = (x: number, w: number, bg: string, fg: string, s: string) => { r(x + .1, .5, w - .2, .85, bg); c.save(); c.translate((x + w / 2) * PX, .94 * PX); text(s, 0, 0, 50, fg, (w - .5) * PX); c.restore(); };
        const door = (x: number, w: number, col = '#bfc6c8') => { r(x - .07, 1.75, w + .14, 2.3, col); r(x, 1.82, w / 2 - .03, 2.2, '#4d6f78', 1); r(x + w / 2 + .03, 1.82, w / 2 - .03, 2.2, '#4d6f78', 1); r(x + w / 2 - .14, 2.75, .05, .5, '#eee'); r(x + w / 2 + .09, 2.75, .05, .5, '#eee'); };
        const shelf = (x: number, w: number, warm: string) => { r(x, 1.55, w, 2.35, '#6b6f74'); r(x + .06, 1.61, w - .12, 2.23, warm, .75); for (let s = 0; s < 3; s++) { r(x + .06, 2.4 + s * .48, w - .12, .04, '#777', .3); for (let i = 0; i < w * 5; i++) r(x + .12 + i * .19, 2.13 + s * .48, .13, .26, ['#d8604f', '#e8c35a', '#5c8fb8', '#77a86a', '#f0ece0'][R() * 5 | 0], .5); } };
        const shutter = (x: number, w: number) => { r(x, 1.4, w, 2.6, '#9aa0a0'); for (let i = 0; i < 24; i++) r(x, 1.42 + i * .107, w, .035, '#7b8284'); r(x, 1.4, w, .18, '#6e7476'); };
        const poster = (x: number, y: number) => { r(x, y, .5, .7, ['#e7dcc6', '#d8574c', '#3f6f9f'][R() * 3 | 0]); r(x + .08, y + .1, .34, .3, '#fff'); };
        if (row === 0) {
          sign(0, 6.4, '#f4f4f0', '#1c7a55', T('ミカサマート 24', 'MIKASA MART 24')); r(.1, 1.22, 6.2, .07, '#1c9a66'); r(.1, 1.29, 6.2, .06, '#e8833a'); shelf(.25, 1.9, '#d9e6d8'); door(2.45, 1.7); shelf(4.45, 1.75, '#d9e6d8'); r(6.3, 0, .2, 4.2, '#77737a');
          sign(6.4, 3.2, '#b3282a', '#fff3d0', T('ラーメン', 'RAMEN')); r(6.6, 1.55, 2.8, 2.45, '#5d3d2c'); for (let i = 0; i < 4; i++) r(6.75 + i * .42, 1.62, .39, .75, '#a92b2b'); r(6.75, 2.4, 1.7, 1.55, '#e9c98a', .6); for (let i = 0; i < 9; i++) r(6.75 + i * .2, 2.4, .04, 1.55, '#5d3d2c'); r(8.65, 1.9, .65, 1.3, '#efe5cc'); r(9.5, 0, .2, 4.2, '#77737a');
          sign(9.6, 3.2, '#355a8c', '#ffffff', T('山田書店', 'BOOKS')); shutter(9.8, 2.8); poster(10.3, 2.2);
        } else {
          r(0, 0, M, 4.2, '#c9c3bd'); for (let i = 0; i < 9; i++) r(0, i * .5, M, .025, '#a59f9b'); for (let i = 0; i < 16; i++) r(i * .8, 0, .025, 4.2, '#a59f9b');
          r(.7, 1.1, 4.4, 2.95, '#3c4148'); r(.8, 1.2, 1.1, 2.8, '#47727c', 1); r(3.9, 1.2, 1.1, 2.8, '#47727c', 1); door(2.05, 1.7, '#70757c'); r(2.0, 1.2, 1.8, .5, '#47727c', 1); r(5.35, 1.9, .55, .75, '#c9a24a');
          sign(6.4, 3.2, '#4a2f25', '#f2dfc0', T('喫茶 アオバ', 'CAFE AOBA')); shelf(6.65, 1.5, '#e8c88f'); r(8.35, 1.85, 1.0, 2.2, '#6a3f2a'); r(8.5, 2.05, .7, 1.1, '#d9b980', .6); r(9.2, 2.95, .06, .3, '#d8c070');
          shutter(9.9, 2.7); r(9.8, .55, 2.9, .6, '#e6b93a'); for (let i = 0; i < 8; i++) r(9.8 + i * .4, .55, .18, .6, '#37353a'); r(9.75, 1.3, .1, 2.7, '#d9b23a');
        }
        c.restore(); g.restore();
      }
    } else {
      const v: [string, string, string, string][] = [['ラーメン', 'NOODLE', '#c62f2b', '#ffe9b8'], ['カラオケ', 'KARAOKE', '#6b3fa0', '#ffe74d'], ['薬', 'DRUGS', '#f5f5f0', '#1f8a4c'], ['居酒屋', 'IZAKAYA', '#24242c', '#ffb14a'], ['ホテル', 'HOTEL', '#1d3f77', '#ffffff'], ['書店', 'BOOKS', '#f0c93a', '#20242c'], ['歯科', 'DENTAL', '#e9f2f6', '#2a6fa8'], ['避難所', 'SHELTER', '#12834a', '#ffffff']];
      v.forEach(([jp, en, bg, fg], i) => {
        const x = i * 128; r(x / PX, 0, 1.6, 6.4, bg); c.strokeStyle = fg; c.lineWidth = 6; c.strokeRect(x + 9, 9, 110, 494); const s = [...T(jp, en)], n = s.length, z = Math.min(96, 440 / n);
        s.forEach((ch, k) => { c.save(); c.translate(x + 64, 256 + (k - (n - 1) / 2) * Math.min(120, 470 / n)); if (ch === 'ー') c.rotate(Math.PI / 2); text(ch, 0, 0, z, fg); c.restore(); });
      });
      const b: [string, string, string, string][] = [[T('月光ビール', 'GEKKO BEER'), T('のどごし、満月。', 'FULL MOON TASTE'), '#f0c040', '#7a1f18'], [T('星野重工業', 'HOSHINO H.I.'), 'BUILDING GIANTS SINCE 1968', '#1d2c50', '#f4f1e6'], [T('アオバ電機', 'AOBA DENKI'), 'SOUND & VISION', '#e9e9e4', '#d3322c'], [T('避難指示', 'EVACUATE'), T('発令中  最寄りの避難所へ', 'GO TO THE NEAREST SHELTER'), '#c8281e', '#fff4d8']];
      b.forEach(([a, d, bg, fg], i) => { const x = (i % 2) * 512, y = 512 + (i >> 1) * 256; r(x / PX, y / PX, 6.4, 3.2, bg); c.fillStyle = fg; c.globalAlpha = .18; c.beginPath(); c.arc(x + 420, y + 90, 110, 0, 7); c.fill(); c.globalAlpha = 1; text(a, x + 256, y + 105, 88, fg, 470); text(d, x + 256, y + 200, 38, fg, 460); });
    }
    const A = c.getImageData(0, 0, S, S).data, B = g.getImageData(0, 0, S, S).data, o0 = l * S * S * 4;
    for (let y = 0; y < S; y++) { let o = o0 + y * S * 4, s = (S - 1 - y) * S * 4; for (let x = 0; x < S; x++, o += 4, s += 4) { data[o] = A[s]; data[o + 1] = A[s + 1]; data[o + 2] = A[s + 2]; data[o + 3] = B[s]; } }
  }
  const t = new THREE.DataArrayTexture(data, S, S, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const finish = (c: CanvasRenderingContext2D, aniso: number) => { const t = new THREE.CanvasTexture(c.canvas); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; };

/** One 52x52 m city tile, block centred, road on the edges. canvas x = local x + 26, y = local z + 26. */
export function makeRoadTile() {
  const N = 2048, k = N / 52, c = ctx2d(N, N), R = rng(5);
  const r = (x0: number, z0: number, x1: number, z1: number, col: string) => { c.fillStyle = col; c.fillRect((x0 + 26) * k, (z0 + 26) * k, (x1 - x0) * k, (z1 - z0) * k); };
  r(-26, -26, 26, 26, '#77757a');
  // tyre tracks, patches, cracks, oil
  for (const s of [-1, 1]) for (const o of [1.4, 3.2]) for (const [a, b] of [[0, 1], [1, 0]]) { const p = s * (26 - o); c.globalAlpha = .25; if (a) r(-26, p - .35, 26, p + .35, '#605e65'); if (b) r(p - .35, -26, p + .35, 26, '#605e65'); c.globalAlpha = 1; }
  for (let i = 0; i < 44; i++) { const along = R() * 52 - 26, p = (R() < .5 ? -1 : 1) * (21.6 + R() * 3), w = .8 + R() * 2.4, l = 1 + R() * 5; c.globalAlpha = .35; if (R() < .5) r(along, p - w / 2, along + l, p + w / 2, R() < .55 ? '#55545c' : '#918d8c'); else r(p - w / 2, along, p + w / 2, along + l, R() < .55 ? '#55545c' : '#918d8c'); }
  c.globalAlpha = .5; c.strokeStyle = '#3c3e49'; c.lineWidth = 2; for (let i = 0; i < 34; i++) { let x = R() * N, y = (R() < .5 ? 0 : N - 5 * k) + R() * 5 * k; if (R() < .5) [x, y] = [y, x]; c.beginPath(); c.moveTo(x, y); for (let j = 0; j < 7; j++) { x += (R() - .5) * 60; y += (R() - .5) * 60; c.lineTo(x, y); } c.stroke(); } c.globalAlpha = 1;
  // markings (right-hand traffic)
  const W = '#e9e6dc', Y = '#e8b440';
  for (let i = -4; i <= 3; i++) { const a = i * 4 + .8; r(-26, a, -25.92, a + 2.4, Y); r(25.92, a, 26, a + 2.4, Y); r(a, -26, a + 2.4, -25.92, Y); r(a, 25.92, a + 2.4, 26, Y); }
  for (const s of [-1, 1]) { const e = s * 21.35; r(e - .06, -15.4, e + .06, 15.4, W); r(-15.4, e - .06, 15.4, e + .06, W); }
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const p = 21.45 + i * .98; for (const q of [-1, 1]) { const a = Math.min(q * p, q * (p + .5)), z = s > 0 ? 17.2 : -20.2; r(a, z, a + .5, z + 3, W); r(z, a, z + 3, a + .5, W); } }
  r(-25.8, -16, -21.3, -15.6, W); r(21.3, 15.6, 25.8, 16, W); r(15.6, -25.8, 16, -21.3, W); r(-16, 21.3, -15.6, 25.8, W);
  const arrow = (x: number, z: number, a: number) => { c.save(); c.translate((x + 26) * k, (z + 26) * k); c.rotate(a); c.fillStyle = W; c.fillRect(-.09 * k, -.6 * k, .18 * k, 2.6 * k); c.beginPath(); c.moveTo(0, -2 * k); c.lineTo(.45 * k, -.5 * k); c.lineTo(-.45 * k, -.5 * k); c.fill(); c.restore(); };
  arrow(-23.6, -11, 0); arrow(23.6, 11, Math.PI); arrow(11, -23.6, Math.PI / 2); arrow(-11, 23.6, -Math.PI / 2);
  const manhole = (x: number, z: number) => { c.save(); c.translate((x + 26) * k, (z + 26) * k); c.fillStyle = '#3f414b'; c.beginPath(); c.arc(0, 0, .36 * k, 0, 7); c.fill(); c.strokeStyle = '#7b7d86'; c.lineWidth = 2; for (let i = 1; i < 4; i++) { c.beginPath(); c.arc(0, 0, i * .1 * k, 0, 7); c.stroke(); } c.restore(); };
  manhole(-24, 5); manhole(23, -7); manhole(4, 24.2); manhole(-8, -23);
  // sidewalks: paving slabs, tactile strip, kerb stone
  r(-21, -21, 21, 21, '#b3aca9');
  for (let i = 0; i < 105; i++) for (let j = 0; j < 5; j++) { const a = -21 + i * .4, b = 19 + j * .4, warm = ((i >> 1) + j) % 6 < 2, v = (warm ? 158 : 178) + R() * 24 | 0, col = `rgb(${v + (warm ? 10 : 0)},${v - 6},${v - (warm ? 20 : 6)})`; for (const s of [-1, 1]) { const q = s > 0 ? b : -b - .4; r(a + .015, q + .015, a + .385, q + .385, col); r(q + .015, a + .015, q + .385, a + .385, col); } }
  for (const s of [-1, 1]) { const p = s * 20.1; r(p - .15, -19.5, p + .15, 19.5, '#d7a93c'); r(-19.5, p - .15, 19.5, p + .15, '#d7a93c'); const e = s > 0 ? 20.82 : -21; r(e, -21, e + .18, 21, '#d6d2cc'); r(-21, e, 21, e + .18, '#d6d2cc'); }
  // block interior concrete
  r(-19, -19, 19, 19, '#98949a'); for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const v = 144 + R() * 14 | 0; r(-19 + i * 2.375 + .02, -19 + j * 2.375 + .02, -19 + (i + 1) * 2.375 - .02, -19 + (j + 1) * 2.375 - .02, `rgb(${v},${v - 3},${v + 2})`); }
  for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(60,55,70,${R() * .12})`; c.beginPath(); c.ellipse(N * (.14 + R() * .72), N * (.14 + R() * .72), 20 + R() * 90, 10 + R() * 60, R() * 3, 0, 7); c.fill(); }
  return finish(c, 8);
}

/** tiling noise. R: white grain, G/B: two independent soft fbm fields stretched to roughly 0.2..0.8 */
export function makeGrain() {
  const N = 256, c = ctx2d(N, N), im = c.createImageData(N, N), R = rng(9), F = [0, 1].map(() => {
    const out = new Float32Array(N * N); for (let o = 0, n = 4, a = 1; o < 5; o++, n *= 2, a *= .5) { const g = Float32Array.from({ length: n * n }, () => R() - .5); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * n, v = y / N * n, i = u | 0, j = v | 0; let p = u - i, q = v - j; p = p * p * (3 - 2 * p); q = q * q * (3 - 2 * q); const G2 = (I: number, J: number) => g[(J % n) * n + I % n]; out[y * N + x] += a * ((G2(i, j) * (1 - p) + G2(i + 1, j) * p) * (1 - q) + (G2(i, j + 1) * (1 - p) + G2(i + 1, j + 1) * p) * q); } }
    let m = 0; for (const v of out) m += v; m /= N * N; let sd = 0; for (const v of out) sd += (v - m) ** 2; sd = Math.sqrt(sd / N / N); return out.map(v => 128 + (v - m) / sd * 34); });
  for (let i = 0; i < N * N; i++) { const v = 128 + (R() - .5) * 90 + (R() < .03 ? 50 : 0); im.data.set([v, F[0][i], F[1][i], 255], i * 4); }
  c.putImageData(im, 0, 0); const t = finish(c, 4); t.colorSpace = THREE.NoColorSpace; return t;
}
export function makeGrass() {
  const N = 512, c = ctx2d(N, N), R = rng(12); c.fillStyle = '#c4c8a8'; c.fillRect(0, 0, N, N);
  const wrap = (f: (x: number, y: number) => void, x: number, y: number) => { for (const a of [0, -N, N]) for (const b of [0, -N, N]) if (x + a > -60 && x + a < N + 60 && y + b > -60 && y + b < N + 60) f(x + a, y + b); };
  for (let i = 0; i < 90; i++) { const q = R(), z = 15 + R() * 40, col = q < .5 ? 'rgba(150,165,115,.25)' : 'rgba(225,220,175,.22)'; wrap((x, y) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, z, z * .6, 0, 0, 7); c.fill(); }, R() * N, R() * N); }
  for (let i = 0; i < 2600; i++) { const h = 6 + R() * 10, d = (R() - .5) * 8, col = ['#8f9f68', '#dcdca8', '#a9b27c', '#7e9060'][R() * 4 | 0]; wrap((x, y) => { c.strokeStyle = col; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + d, y - h); c.stroke(); }, R() * N, R() * N); }
  return finish(c, 4);
}
/** soft scorch sprite with ragged edge */
export function makeScorch() {
  const N = 256, c = ctx2d(N, N), R = rng(31);
  for (let i = 0; i < 70; i++) { const a = R() * 6.28, d = R() * R() * 90, z = 14 + R() * 38, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, g = c.createRadialGradient(x, y, 0, x, y, z); g.addColorStop(0, 'rgba(22,17,24,.5)'); g.addColorStop(1, 'rgba(22,17,24,0)'); c.fillStyle = g; c.fillRect(0, 0, N, N); }
  c.strokeStyle = 'rgba(20,15,22,.6)'; for (let i = 0; i < 16; i++) { const a = R() * 6.28, l = 60 + R() * 60; c.lineWidth = 1 + R() * 3; c.beginPath(); c.moveTo(128 + Math.cos(a) * 20, 128 + Math.sin(a) * 20); c.lineTo(128 + Math.cos(a + .1) * l * .6, 128 + Math.sin(a + .1) * l * .6); c.lineTo(128 + Math.cos(a - .05) * l, 128 + Math.sin(a - .05) * l); c.stroke(); }
  const t = new THREE.CanvasTexture(c.canvas); t.colorSpace = THREE.SRGBColorSpace; return t;
}

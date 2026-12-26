import * as THREE from 'three';

/** One static glyph atlas (R = fill, G = dilated halo) + instanced quads: every bit of HUD text, gauge and marker
 *  is written into instance buffers, so nothing is ever re-uploaded as a texture. */
const F = '"Roboto Mono","SF Mono",Menlo,"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",monospace';
const KANA = '主動力油圧感覚器起動完了接続良好警告危険敵照準武装装甲推進熱機体制御姿勢視界全周囲開放零型式操縦者認証確待続手握近報被弾無限始衝撃高度速光学複合炉心出右左腕脚同調正常点検系統神経伝達映像';
const N = 1024, CELL = 56, COLS = 18, BIG = 170;
export type Icon = 'solid' | 'corner' | 'tri' | 'dia' | 'dot' | 'missile' | 'ring' | 'reticle' | 'radar' | 'lock' | 'round';
interface Glyph { u0: number; v0: number; u1: number; v1: number; adv: number; w: number }
let tex: THREE.CanvasTexture | null = null; const glyphs = new Map<string, Glyph>();

function atlas() {
  if (tex) return tex;
  const cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, N, N);
  x.globalCompositeOperation = 'lighten'; x.lineJoin = 'round';
  const bigY = N - BIG - 2, cell = (i: number) => [(i % COLS) * CELL, Math.floor(i / COLS) * CELL];
  const reg = (k: string, X: number, Y: number, w: number, h: number, adv = 1, gw = 1) => glyphs.set(k, { u0: X / N, v0: 1 - (Y + h) / N, u1: (X + w) / N, v1: 1 - Y / N, adv, w: gw });
  let i = 0; const chars = new Set<string>(); for (let c = 33; c < 127; c++) chars.add(String.fromCharCode(c)); for (const c of KANA + '°▲▼▶◀■●―') chars.add(c);
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  for (const c of chars) {
    const [X, Y] = cell(i++), wide = c.charCodeAt(0) > 255; x.save(); x.beginPath(); x.rect(X + 1, Y + 1, CELL - 2, CELL - 2); x.clip();
    x.font = `${wide ? 700 : 700} ${wide ? 40 : 46}px ${F}`; x.strokeStyle = '#0f0'; x.lineWidth = 9; x.strokeText(c, X + CELL / 2, Y + 43); x.fillStyle = '#ff0'; x.fillText(c, X + CELL / 2, Y + 43); x.restore();
    reg(c, X, Y, CELL, CELL, wide ? 1.2 : .79);
  }
  const small = (k: string, f: (X: number, Y: number) => void) => { const [X, Y] = cell(i++); x.save(); x.translate(X, Y); f(X, Y); x.restore(); reg(k, X + 2, Y + 2, CELL - 4, CELL - 4); };
  const both = (p: () => void, lw = 8) => { x.beginPath(); p(); x.closePath(); x.strokeStyle = '#0f0'; x.lineWidth = lw; x.stroke(); x.fillStyle = '#ff0'; x.fill(); };
  { const [X, Y] = cell(i++); x.fillStyle = '#ff0'; x.fillRect(X, Y, CELL, CELL); reg('#solid', X + 16, Y + 16, 24, 24); }
  small('#corner', () => { x.fillStyle = '#0f0'; x.fillRect(4, 4, 46, 14); x.fillRect(4, 4, 14, 46); x.fillStyle = '#ff0'; x.fillRect(7, 7, 40, 8); x.fillRect(7, 7, 8, 40); });
  small('#tri', () => both(() => { x.moveTo(28, 9); x.lineTo(46, 45); x.lineTo(28, 37); x.lineTo(10, 45); }));
  small('#dia', () => both(() => { x.moveTo(28, 9); x.lineTo(46, 28); x.lineTo(28, 47); x.lineTo(10, 28); }));
  small('#dot', () => both(() => x.arc(28, 28, 14, 0, 7)));
  small('#missile', () => both(() => { x.moveTo(28, 6); x.lineTo(36, 18); x.lineTo(36, 40); x.lineTo(44, 50); x.lineTo(12, 50); x.lineTo(20, 40); x.lineTo(20, 18); }, 5));
  small('#round', () => both(() => { x.arc(28, 28, 19, 0, 7); }, 4));
  let bx = 2; const big = (k: string, f: () => void) => { x.save(); x.translate(bx + BIG / 2, bigY + BIG / 2); f(); x.restore(); reg(k, bx, bigY, BIG, BIG); bx += BIG + 4; };
  const two = (p: () => void, lw: number) => { for (const [c, w] of [['#0f0', lw + 7], ['#ff0', lw]] as [string, number][]) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); p(); x.stroke(); } };
  const T = Math.PI * 2;
  big('#ring', () => { for (let k = 0; k < 4; k++) two(() => x.arc(0, 0, 68, k * T / 4 + .18, (k + 1) * T / 4 - .18), 6); for (let k = 0; k < 4; k++) { const a = k * T / 4; two(() => { x.moveTo(Math.cos(a) * 58, Math.sin(a) * 58); x.lineTo(Math.cos(a) * 78, Math.sin(a) * 78); }, 6); } });
  big('#reticle', () => { two(() => x.arc(0, 0, 40, 0, T), 4); for (let k = 0; k < 4; k++) { const a = k * T / 4; two(() => { x.moveTo(Math.cos(a) * 40, Math.sin(a) * 40); x.lineTo(Math.cos(a) * 74, Math.sin(a) * 74); }, 5); } both(() => x.arc(0, 0, 4, 0, 7), 6); });
  big('#radar', () => { x.strokeStyle = '#b00000'; for (const [r, w] of [[80, 4], [54, 2], [28, 2]]) { x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, T); x.stroke(); } x.lineWidth = 2; x.beginPath(); for (let k = 0; k < 4; k++) { const a = k * T / 4 + T / 8; x.moveTo(Math.cos(a) * 10, Math.sin(a) * 10); x.lineTo(Math.cos(a) * 80, Math.sin(a) * 80); } x.stroke(); });
  big('#lock', () => { two(() => { x.moveTo(0, -70); x.lineTo(70, 0); x.lineTo(0, 70); x.lineTo(-70, 0); x.closePath(); }, 9); two(() => { x.moveTo(0, -46); x.lineTo(46, 0); x.lineTo(0, 46); x.lineTo(-46, 0); x.closePath(); }, 4); });
  tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4; return tex;
}
let mat: THREE.ShaderMaterial | null = null;
const material = () => (mat ??= new THREE.ShaderMaterial({
  uniforms: { map: { value: atlas() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `attribute vec3 iP,iR,iU; attribute vec4 iUV,iC; varying vec2 vUv; varying vec4 vC;
   void main(){ vUv=mix(iUV.xy,iUV.zw,position.xy+.5); vC=iC; gl_Position=projectionMatrix*modelViewMatrix*vec4(iP+iR*position.x+iU*position.y,1.); }`,
  fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec4 vC;
   void main(){ vec4 t=texture2D(map,vUv); float a=max(t.r,t.g*.55)*vC.a; if(a<.02) discard; gl_FragColor=vec4(vC.rgb*smoothstep(.0,.6,t.r),a);
   #include <colorspace_fragment>
   }`,
}));

export interface Frame { o: THREE.Vector3; r: THREE.Vector3; u: THREE.Vector3 }
const FL = 17;
export class HudBatch {
  mesh: THREE.Mesh; n = 0; private buf: THREE.InstancedInterleavedBuffer; private a: Float32Array; private geo: THREE.InstancedBufferGeometry;
  /** global multiplier for alpha (fade ins) */
  alpha = 1;
  constructor(private max: number, order = 20) {
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new Float32Array(max * FL); const b = this.buf = new THREE.InstancedInterleavedBuffer(this.a, FL); b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iP', new THREE.InterleavedBufferAttribute(b, 3, 0)); g.setAttribute('iR', new THREE.InterleavedBufferAttribute(b, 3, 3)); g.setAttribute('iU', new THREE.InterleavedBufferAttribute(b, 3, 6)); g.setAttribute('iUV', new THREE.InterleavedBufferAttribute(b, 4, 9)); g.setAttribute('iC', new THREE.InterleavedBufferAttribute(b, 4, 13));
    g.instanceCount = 0; this.mesh = new THREE.Mesh(g, material()); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
  }
  begin() { this.n = 0; }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * FL); this.buf.needsUpdate = true; } }
  /** quad in a frame. (x,y) centre, w/h size in metres, rot in radians (ccw) */
  quad(k: string, f: Frame, x: number, y: number, w: number, h: number, c: THREE.Color, al = 1, rot = 0) {
    if (this.n >= this.max) return; const g = glyphs.get(k); if (!g) return; const a = this.a, i = this.n++ * FL, { o, r, u } = f, cs = Math.cos(rot), sn = Math.sin(rot);
    a[i] = o.x + r.x * x + u.x * y; a[i + 1] = o.y + r.y * x + u.y * y; a[i + 2] = o.z + r.z * x + u.z * y;
    a[i + 3] = (r.x * cs + u.x * sn) * w; a[i + 4] = (r.y * cs + u.y * sn) * w; a[i + 5] = (r.z * cs + u.z * sn) * w;
    a[i + 6] = (u.x * cs - r.x * sn) * h; a[i + 7] = (u.y * cs - r.y * sn) * h; a[i + 8] = (u.z * cs - r.z * sn) * h;
    a[i + 9] = g.u0; a[i + 10] = g.v0; a[i + 11] = g.u1; a[i + 12] = g.v1; a[i + 13] = c.r; a[i + 14] = c.g; a[i + 15] = c.b; a[i + 16] = al * this.alpha;
  }
  icon(k: Icon, f: Frame, x: number, y: number, s: number, c: THREE.Color, al = 1, rot = 0) { this.quad('#' + k, f, x, y, s, s, c, al, rot); }
  bar(f: Frame, x: number, y: number, w: number, h: number, c: THREE.Color, al = 1, rot = 0) { this.quad('#solid', f, x, y, w, h, c, al, rot); }
  width(s: string, h: number) { let w = 0; for (let i = 0; i < s.length; i++) w += s[i] === ' ' ? .5 : glyphs.get(s[i])?.adv ?? .6; return w * h * 1.22 * .82; }
  /** text; h = cap height-ish in metres, y = baseline middle. align -1 left, 0 centre, 1 right */
  text(s: string, f: Frame, x: number, y: number, h: number, c: THREE.Color, align = -1, al = 1) {
    const e = h * 1.22 * 1.35, k = e / 1.35 * .82; let p = x - (align + 1) / 2 * this.width(s, h);
    for (let i = 0; i < s.length; i++) { const ch = s[i]; if (ch === ' ') { p += .5 * k; continue; } const g = glyphs.get(ch); if (!g) continue; this.quad(ch, f, p + g.adv * k / 2, y, e, e, c, al); p += g.adv * k; }
  }
}

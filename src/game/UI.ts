import * as THREE from 'three';
import { G } from '../core/G';
import { damp, wrapPi } from '../core/rng';
import type { Interactable } from '../core/types';
import { yawOf } from './Seat';
import { settings } from './settings';
import { HEAD, KEY_ROWS, VR_ROWS } from './controls';

const FONT = '"Avenir Next Condensed","Roboto Condensed",Roboto,"Noto Sans JP",sans-serif';
export class Panel {
  cv = document.createElement('canvas'); c = this.cv.getContext('2d')!; tex = new THREE.CanvasTexture(this.cv); mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  constructor(public w: number, public h: number, metres: number, overlay = true) {
    this.cv.width = w; this.cv.height = h; this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(metres, metres * h / w), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: !overlay, depthWrite: false, fog: false }));
    this.mesh.renderOrder = 900; this.mesh.frustumCulled = false;
  }
  draw(f: (c: CanvasRenderingContext2D) => void) { this.c.clearRect(0, 0, this.w, this.h); f(this.c); this.tex.needsUpdate = true; }
}
function plate(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, k = 14) { c.fillStyle = fill; c.beginPath(); c.moveTo(x + k, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - k); c.lineTo(x + w - k, y + h); c.lineTo(x, y + h); c.lineTo(x, y + k); c.fill(); }

const v = new THREE.Vector3(), v2 = new THREE.Vector3();
export interface MenuItem { label: () => string; act: () => void; /** column */ col?: 1 }
const MW = 1160, MH = 740, MM = 1.24, ROW = 66, TOP = 116;
/** In-world UI, identical in VR and on desktop. Lives inside the rig so it scales with the player. */
export class UI {
  private hold = new THREE.Group(); private yaw = 0; private chasing = true;
  private sub = new Panel(1024, 200, 1.5); private obj = new Panel(1024, 96, 1.3); private stat = new Panel(512, 128, 0.42);
  private prompt = new Panel(512, 96, 0.5); private mark = new Panel(256, 160, 1); private ret = new Panel(128, 128, 1);
  private menu = new Panel(MW, MH, MM); private dot: THREE.Mesh;
  private sheet = new Panel(1500, 900, 1.72); cardOpen = false; private objWas = false; private cardT = 0;
  private subT = 0; private statKey = ''; private promptKey = ''; private markKey = ''; private objT = 0;
  waypoint: THREE.Vector3 | null = null; reticle: THREE.Vector3 | null = null; reticleHot = false;
  menuOpen = false; items: MenuItem[] = []; private hover = -1;
  private veil: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; fade = 1; fadeTarget = 0; fadeSpeed = 2; hurt = 0; vignette = 0; white = 0; health = 1;
  active: Interactable | null = null;

  constructor() {
    const root = G.rig.root; root.add(this.hold);
    this.sub.mesh.position.set(0, -0.62, -2); this.obj.mesh.position.set(0, 0.78, -2.1); this.stat.mesh.position.set(-0.62, -0.62, -1.1); this.stat.mesh.rotation.set(-0.35, 0.45, 0);
    this.hold.add(this.sub.mesh, this.obj.mesh, this.stat.mesh, this.menu.mesh); this.menu.mesh.position.set(0, -0.06, -1.3); this.menu.mesh.renderOrder = 950; this.menu.mesh.visible = false; this.hold.add(this.sheet.mesh); this.sheet.mesh.position.set(0, 0, -1.5); this.sheet.mesh.renderOrder = 950; this.sheet.mesh.visible = false;
    G.scene.add(this.prompt.mesh, this.mark.mesh, this.ret.mesh); this.sub.mesh.visible = this.obj.mesh.visible = false;
    this.ret.draw(c => { c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.arc(64, 64, 40, 0, 7); c.stroke(); c.fillStyle = '#fff'; c.fillRect(60, 60, 8, 8); for (const [a, b, w, h] of [[61, 4, 6, 22], [61, 102, 6, 22], [4, 61, 22, 6], [102, 61, 22, 6]]) c.fillRect(a, b, w, h); });
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe060, depthTest: false, transparent: true })); this.dot.renderOrder = 960; this.dot.visible = false; this.hold.add(this.dot);
    this.veil = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: { white: { value: 0 }, fade: { value: 1 }, hurt: { value: 0 }, vig: { value: 0 } },
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: 'varying vec2 p; uniform float fade,hurt,vig,white; void main(){ float r=length(p); float h=hurt*smoothstep(.45,1.3,r); float g=vig*smoothstep(.45,.95,r); float a=max(max(fade,g),h); gl_FragColor=mix(vec4(vec3(.75,.05,.03)*h*(1.-max(fade,g)),a),vec4(1.,.97,.93,1.),white*(1.-fade)); }' }));
    this.veil.frustumCulled = false; this.veil.renderOrder = 1000; G.scene.add(this.veil);
    G.subtitle = (t, s, who) => { this.subT = s + 0.4; this.sub.mesh.visible = !!t; this.sub.draw(c => this.wrap(c, t, who)); };
  }
  private wrap(c: CanvasRenderingContext2D, t: string, who?: string) {
    c.font = `600 44px ${FONT}`; const lines: string[] = []; let l = ''; for (const w of t.split(' ')) { if (c.measureText(l + w).width > 900) { lines.push(l); l = ''; } l += w + ' '; } lines.push(l);
    const h = 40 + lines.length * 52 + (who ? 32 : 0); plate(c, 20, 0, 984, h, 'rgba(8,14,28,.72)'); let y = 54; c.textAlign = 'center';
    if (who) { c.fillStyle = '#ffcf5a'; c.font = `700 30px ${FONT}`; c.fillText(who.toUpperCase(), 512, 38); y = 82; c.font = `600 44px ${FONT}`; }
    c.fillStyle = '#f2f6ff'; for (const x of lines) { c.fillText(x.trim(), 512, y); y += 52; }
  }
  objective(t: string) { this.objT = 9; this.obj.mesh.visible = !!t; this.obj.draw(c => { plate(c, 60, 6, 904, 78, 'rgba(8,14,28,.7)'); c.fillStyle = '#ff4a3d'; c.fillRect(60, 20, 10, 64); c.fillStyle = '#fff'; c.font = `700 42px ${FONT}`; c.textAlign = 'center'; c.fillText(t.toUpperCase(), 512, 60); }); }
  /** bars: [label, 0..1, colour] */
  status(line: string, bars: [string, number, string][]) {
    const key = line + bars.map(b => (b[1] * 40 | 0)).join(); if (key === this.statKey) return; this.statKey = key;
    this.stat.draw(c => { plate(c, 0, 0, 512, 128, 'rgba(8,14,28,.6)'); c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = `700 32px ${FONT}`; c.fillText(line, 20, 38); bars.forEach((b, i) => { const y = 52 + i * 24; c.fillStyle = '#9fb4d8'; c.font = `700 20px ${FONT}`; c.fillText(b[0], 20, y + 16); c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(110, y, 380, 16); c.fillStyle = b[2]; c.fillRect(110, y, 380 * THREE.MathUtils.clamp(b[1], 0, 1), 16); }); });
  }
  showStatus(b: boolean) { this.stat.mesh.visible = b; }
  toggleMenu(b = !this.menuOpen) { this.menuOpen = b; this.menu.mesh.visible = this.dot.visible = b; if (b) { this.yaw = yawOf(G.camera.quaternion); this.hover = -1; this.drawMenu(); } }
  /** all controls on one board */
  card(b: boolean) {
    if (b && !this.cardOpen) { this.objWas = this.obj.mesh.visible; this.obj.mesh.visible = false; } else if (!b && this.cardOpen) this.obj.mesh.visible = this.objWas; this.cardOpen = this.sheet.mesh.visible = b; this.cardT = 0; if (!b) return; this.yaw = yawOf(G.camera.quaternion); const rows = G.input.vr || G.renderer.xr.isPresenting ? VR_ROWS : KEY_ROWS, vr = rows === VR_ROWS, X = [40, 300, 570, 830, 1110], W = [250, 260, 250, 270, 370];
    this.sheet.draw(c => {
      plate(c, 0, 0, 1500, 900, 'rgba(8,14,28,.94)', 30); c.textAlign = 'left'; c.fillStyle = '#ffcf5a'; c.font = `800 50px ${FONT}`; c.fillText('CONTROLS', 40, 72); c.textAlign = 'right'; c.fillStyle = '#fff'; c.font = `700 34px ${FONT}`; c.fillText(vr ? 'Pull the trigger to start' : 'Click to start', 1460, 68); c.textAlign = 'left';
      c.font = `700 27px ${FONT}`; c.fillStyle = '#ff6a5c'; HEAD.forEach((h, i) => c.fillText(h.toUpperCase(), X[i + 1], 118)); const h = 756 / rows.length;
      rows.forEach((r, k) => { const y = 132 + k * h; if (k % 2 === 0) { c.fillStyle = 'rgba(80,110,170,.22)'; c.fillRect(24, y, 1452, h); } r.forEach((t, i) => { c.fillStyle = i ? '#f2f6ff' : '#ffcf5a'; c.font = `${i ? 600 : 700} 25px ${FONT}`; const L: string[] = []; let l = ''; for (const w of t.split(' ')) { if (l && c.measureText(l + w).width > W[i]) { L.push(l); l = ''; } l += w + ' '; } L.push(l); L.forEach((s, n) => c.fillText(s.trim(), X[i], y + h / 2 + 9 + (n - (L.length - 1) / 2) * 27)); }); });
    });
  }
  /** x, y, w, h of an item: chapters left, options right, all in view at once */
  private row(i: number): [number, number, number, number] { const c = this.items[i].col ?? 0; let n = 0; for (let k = 0; k < i; k++) if ((this.items[k].col ?? 0) === c) n++; return c ? [660, TOP + n * ROW, 460, ROW - 10] : [40, TOP + n * ROW, 590, ROW - 10]; }
  private drawMenu() {
    this.menu.draw(c => { plate(c, 0, 0, MW, MH, 'rgba(8,14,28,.92)', 30); c.fillStyle = '#ffcf5a'; c.font = `800 52px ${FONT}`; c.textAlign = 'left'; c.fillText('UNIT ZERO', 44, 78); c.fillStyle = '#7f93b8'; c.font = `600 28px ${FONT}`; c.fillText('OPTIONS', 664, 76); c.textAlign = 'right'; c.fillText(G.input.vr ? 'point + trigger' : 'look + click', MW - 40, 76); c.textAlign = 'left';
      this.items.forEach((it, i) => { const [x, y, w, h] = this.row(i); plate(c, x, y, w, h, i === this.hover ? '#ff4a3d' : 'rgba(80,110,170,.28)', 10); c.fillStyle = '#fff'; c.font = `700 34px ${FONT}`; c.fillText(it.label(), x + 22, y + 40); }); });
  }
  private billboard(m: THREE.Object3D, p: THREE.Vector3, ang: number) { m.position.copy(p); m.quaternion.copy(G.rig.headQuat); m.scale.setScalar(ang * p.distanceTo(G.rig.headPos)); }
  update(dt: number) {
    const cam = G.camera, inp = G.input;
    // lazy-follow holder
    const hy = yawOf(cam.quaternion), d = wrapPi(hy - this.yaw); if (Math.abs(d) > 0.4 || !inp.vr) this.chasing = true; else if (Math.abs(d) < 0.02) this.chasing = false; if (!this.menuOpen && !this.cardOpen && this.chasing) this.yaw += d * damp(inp.vr ? 4 : 30, dt);
    this.hold.position.copy(cam.position); this.hold.rotation.set(!inp.vr && !this.menuOpen && !this.cardOpen ? G.rig.deskPitch : 0, this.yaw, 0, 'YXZ');
    if ((this.subT -= dt) < 0) this.sub.mesh.visible = false; if ((this.objT -= dt) < 0) this.obj.mesh.visible = false;
    // menu
    if (this.cardOpen) { this.fade = Math.max(0, this.fade - dt * 2.5); this.veil.material.uniforms.fade.value = this.fade; this.veil.visible = this.fade > .004; this.cardT += dt; if (this.cardT > .6 && (['triggerR', 'triggerL', 'a', 'y'] as const).some(b => inp.pressed(b))) { this.card(false); G.audio.play('ui_ok'); } return; }
    if (inp.pressed('y')) this.toggleMenu();
    if (this.menuOpen) {
      this.hold.updateMatrixWorld(); const m = this.menu.mesh, h = inp.hands[1];
      const o = inp.vr ? v.copy(h.localPos) : v.copy(cam.position), dir = v2.set(0, 0, -1).applyQuaternion(inp.vr ? h.localQuat : cam.quaternion);
      const a = new THREE.Matrix4().compose(this.hold.position, this.hold.quaternion, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().compose(m.position, m.quaternion, m.scale)).invert();
      o.applyMatrix4(a); dir.transformDirection(a); const t = -o.z / dir.z, x = o.x + dir.x * t, y = o.y + dir.y * t; let hv = -1;
      if (t > 0 && Math.abs(x) < MM / 2 && Math.abs(y) < MM * MH / MW / 2) { const px = (x / MM + 0.5) * MW, py = (0.5 - y / (MM * MH / MW)) * MH; hv = this.items.findIndex((_, i) => { const r = this.row(i); return px >= r[0] && px < r[0] + r[2] && py >= r[1] - 4 && py < r[1] + ROW - 4; }); this.dot.position.set(x, y, 0).add(m.position); }
      if (hv !== this.hover) { this.hover = hv; this.drawMenu(); if (hv >= 0) inp.haptic(1, 0.2, 12); }
      if (hv >= 0 && inp.pressed('triggerR')) { G.audio.play('ui_ok'); this.items[hv].act(); this.drawMenu(); }
    }
    // waypoint
    const wp = this.waypoint; this.mark.mesh.visible = !!wp && !this.menuOpen;
    if (wp) { const m = Math.round(wp.distanceTo(G.rig.headPos)), k = String(m > 20 ? m - m % 5 : m); if (k !== this.markKey) { this.markKey = k; this.mark.draw(c => { c.fillStyle = '#ffcf5a'; c.beginPath(); c.moveTo(128, 8); c.lineTo(170, 50); c.lineTo(128, 92); c.lineTo(86, 50); c.fill(); c.fillStyle = 'rgba(8,14,28,.9)'; c.beginPath(); c.moveTo(128, 30); c.lineTo(148, 50); c.lineTo(128, 70); c.lineTo(108, 50); c.fill(); c.fillStyle = '#fff'; c.font = `800 44px ${FONT}`; c.textAlign = 'center'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 8; c.strokeText(k + ' m', 128, 140); c.fillText(k + ' m', 128, 140); }); } this.billboard(this.mark.mesh, wp, 0.11); }
    this.ret.mesh.visible = !!this.reticle; if (this.reticle) { this.billboard(this.ret.mesh, this.reticle, this.reticleHot ? 0.05 : 0.038); this.ret.mesh.material.color.set(this.reticleHot ? 0xff4030 : 0x80ffd0); }
    this.interact();
    // veil
    const s = Math.sign(this.fadeTarget - this.fade); this.fade += s * Math.min(Math.abs(this.fadeTarget - this.fade), dt * this.fadeSpeed); this.hurt = Math.max(0, this.hurt - dt * 1.2);
    const u = this.veil.material.uniforms; u.fade.value = this.fade; u.white.value = this.white; u.hurt.value = Math.min(0.85, this.hurt + Math.max(0, 0.4 - this.health) * (1.1 + 0.3 * Math.sin(G.time * 5))); u.vig.value = settings.comfortVignette ? this.vignette : 0;
    this.veil.visible = u.white.value + u.fade.value + u.hurt.value + u.vig.value > 0.004;
  }
  private interact() {
    const inp = G.input, r = G.rig; let best: Interactable | null = null, bs = 1e9; let touchHand: 0 | 1 = 1;
    for (const it of G.interactables) {
      if (!it.enabled()) continue; const p = it.pos();
      if (it.mode === 'touch') {
        if (inp.vr) { for (const h of [0, 1] as const) { const q = v.copy(inp.hands[h].pos); const dd = Math.min(q.distanceTo(p), q.addScaledVector(v2.set(0, 0, -1).applyQuaternion(inp.hands[h].quat), 0.07).distanceTo(p)); if (dd < it.radius + 0.05) { best = it; touchHand = h; bs = -1; } } if (!best && p.distanceTo(r.headPos) < 2.5 && bs > 5) { best = it; bs = 5; } }
        else { const a = v.copy(p).sub(r.headPos); const len = a.length(); if (len < 3) { const c = a.normalize().dot(r.headFwd); if (c > 0.86 && 1 - c < bs) { bs = 1 - c; best = it; } } }
      } else { const dd = Math.hypot(p.x - r.headPos.x, p.z - r.headPos.z); if (dd < it.radius && Math.abs(p.y - r.headPos.y) < 2.6 && dd < bs) { bs = dd; best = it; } }
    }
    this.active = best && !this.menuOpen ? best : null; const m = this.prompt.mesh; m.visible = !!this.active; if (!this.active) return;
    const it = this.active, touch = it.mode === 'touch', k = it.label + inp.vr;
    if (k !== this.promptKey) { this.promptKey = k; this.prompt.draw(c => { plate(c, 0, 0, 512, 90, 'rgba(8,14,28,.8)'); c.fillStyle = '#ff4a3d'; plate(c, 12, 12, 100, 66, '#ff4a3d', 10); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = `800 ${touch && inp.vr ? 24 : 40}px ${FONT}`; c.fillText(inp.vr ? (touch ? 'TOUCH' : 'A') : 'E', 62, touch && inp.vr ? 54 : 60); c.textAlign = 'left'; c.font = `700 42px ${FONT}`; c.fillText(it.label, 130, 60); }); }
    const p = it.pos(); v2.copy(p); v2.y += touch ? 0.09 : 0.25; if (!touch) { v2.sub(r.headPos); const l = v2.length(); v2.multiplyScalar(Math.min(1, 1.6 / l)).add(r.headPos); } this.billboard(m, v2, touch ? 0.36 : 0.75);
    if (touch && inp.vr) { const near = Math.min(inp.hands[0].pos.distanceTo(p), inp.hands[1].pos.distanceTo(p)) < 0.35; if (bs === -1 || (near && (inp.pressed('a') || inp.pressed('triggerR') || inp.pressed('triggerL')))) { inp.haptic(touchHand, 0.8, 60); it.onUse(touchHand); } }
    else if (inp.pressed('a') || (touch && inp.pressed('triggerR'))) { inp.haptic(1, 0.5, 40); it.onUse(1); }
  }
}

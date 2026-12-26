import * as THREE from 'three';
import { G } from './G';
import type { Btn, Hand, InputAPI } from './types';

const mkHand = (): Hand => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), localPos: new THREE.Vector3(), localQuat: new THREE.Quaternion(), active: false });
const BTNS: Btn[] = ['triggerR', 'triggerL', 'gripR', 'gripL', 'a', 'b', 'x', 'y', 'stickL', 'stickR'];
/** Desktop mapping: LMB=triggerR RMB=triggerL E=a(use) Q=b F=x G=gripL R=gripR V=stickR(view) Shift=stickL Tab=y Space=(key) */
const KEYMAP: Partial<Record<Btn, string>> = { a: 'KeyE', b: 'KeyQ', x: 'KeyF', y: 'Tab', gripL: 'KeyG', gripR: 'KeyR', stickR: 'KeyV', stickL: 'ShiftLeft' };
const DESK_POS = [new THREE.Vector3(-0.24, -0.24, -0.5), new THREE.Vector3(0.22, -0.2, -0.48)];
const dead = (v: number) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);

/** gentle near the centre for precise turning, full rate at the rim */
const fine = (v: number) => Math.sign(v) * Math.abs(v) ** 1.6;

export class Input implements InputAPI {
  vr = false; move = new THREE.Vector2(); look = new THREE.Vector2(); mouse = new THREE.Vector2();
  hands: [Hand, Hand] = [mkHand(), mkHand()];
  /** tests can inject buttons/axes */
  sim: { val: Partial<Record<Btn, number>>; move?: [number, number]; look?: [number, number] } = { val: {} };
  private val: Record<string, number> = {}; private prev: Record<string, number> = {};
  private keys = new Set<string>(); private keysNew = new Set<string>(); private mb = [0, 0, 0]; private acc = new THREE.Vector2();
  /** no steering, buttons or mouse look while the camera travels between seats; a button still held afterwards must be let go first */
  mute = false; private latch = new Set<string>();
  private pads: (Gamepad | null)[] = [null, null];
  /** grip-space objects living inside the rig: index 0 = left, 1 = right */
  spaces: THREE.Object3D[] = [new THREE.Object3D(), new THREE.Object3D()];
  private last = [new THREE.Vector3(), new THREE.Vector3()];

  constructor(dom: HTMLElement) {
    BTNS.forEach(b => { this.val[b] = this.prev[b] = 0; });
    addEventListener('keydown', e => { if (e.code === 'Tab' || e.code === 'Space') e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); this.keysNew.add(e.code); } });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mb = [0, 0, 0]; });
    dom.addEventListener('mousedown', e => { if (document.pointerLockElement !== dom && !G.renderer.xr.isPresenting) { try { (dom.requestPointerLock() as any)?.catch?.(() => {}); } catch { /* */ } return; } this.mb[e.button] = 1; });
    addEventListener('mouseup', e => { this.mb[e.button] = 0; });
    dom.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (document.pointerLockElement === dom) { this.acc.x += e.movementX * 0.0022; this.acc.y += e.movementY * 0.0022; } });
  }
  held(b: Btn) { return this.val[b] > 0.5; }
  pressed(b: Btn) { return this.val[b] > 0.5 && this.prev[b] <= 0.5; }
  released(b: Btn) { return this.val[b] <= 0.5 && this.prev[b] > 0.5; }
  value(b: Btn) { return this.val[b]; }
  key(c: string) { return !this.mute && this.keys.has(c); }
  keyPressed(c: string) { return !this.mute && this.keysNew.has(c); }
  haptic(hand: 0 | 1 | 2, s: number, ms: number) {
    for (let i = 0; i < 2; i++) if (hand === 2 || hand === i) { const a = (this.pads[i] as any)?.hapticActuators?.[0]; try { a?.pulse?.(Math.min(1, s), ms); } catch { /* */ } }
  }
  /** call at start of frame, after rig matrices are valid */
  update(dt: number) {
    for (const b of BTNS) { this.prev[b] = this.val[b]; this.val[b] = 0; }
    this.vr = G.renderer.xr.isPresenting;
    this.move.set(0, 0); this.look.set(0, 0);
    this.mouse.copy(this.acc); this.acc.set(0, 0);
    if (this.vr) {
      this.pads = [null, null];
      const ses = G.renderer.xr.getSession();
      for (const src of ses?.inputSources ?? []) {
        const i = src.handedness === 'left' ? 0 : src.handedness === 'right' ? 1 : -1; if (i < 0 || !src.gamepad) continue;
        const g = src.gamepad; this.pads[i] = g; const bv = (k: number) => g.buttons[k]?.value ?? 0;
        const s = i ? 'R' : 'L';
        this.val['trigger' + s] = bv(0); this.val['grip' + s] = bv(1); this.val['stick' + s] = bv(3);
        if (i) { this.val.a = bv(4); this.val.b = bv(5); } else { this.val.x = bv(4); this.val.y = bv(5); }
        const ax = dead(g.axes[2] ?? 0), ay = dead(g.axes[3] ?? 0);
        (i ? this.look : this.move).set(i ? fine(ax) : ax, i ? -fine(ay) : -ay);
      }
    } else {
      const k = (c: string) => (this.keys.has(c) ? 1 : 0);
      this.move.set(k('KeyD') - k('KeyA'), k('KeyW') - k('KeyS')); if (this.move.lengthSq() > 1) this.move.normalize();
      this.look.set(k('ArrowRight') - k('ArrowLeft'), k('ArrowUp') - k('ArrowDown'));
      this.val.triggerR = this.mb[0]; this.val.triggerL = this.mb[2];
      for (const b in KEYMAP) this.val[b] = this.keys.has(KEYMAP[b as Btn]!) || this.keysNew.has(KEYMAP[b as Btn]!) ? 1 : 0;
    }
    for (const b in this.sim.val) this.val[b] = Math.max(this.val[b], this.sim.val[b as Btn] ?? 0);
    if (this.sim.move) this.move.set(...this.sim.move); if (this.sim.look) this.look.set(...this.sim.look);
    if (this.mute) { this.move.set(0, 0); this.look.set(0, 0); this.mouse.set(0, 0); for (const b of BTNS) if (b !== 'y') { if (this.val[b] > 0.5 && b[0] !== 't' && b[0] !== 'g') this.latch.add(b); this.val[b] = 0; } }
    else for (const b of this.latch) if (this.val[b] > 0.5) this.val[b] = 0; else this.latch.delete(b);
    const root = G.rig.root, idt = 1 / Math.max(dt, 1e-3);
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i], sp = this.spaces[i];
      if (this.vr) { h.active = !!this.pads[i]; h.localPos.copy(sp.position); h.localQuat.copy(sp.quaternion); }
      else { h.active = true; const c = G.camera; h.localQuat.copy(c.quaternion); h.localPos.copy(DESK_POS[i]).applyQuaternion(c.quaternion).add(c.position); }
      h.pos.copy(h.localPos).applyMatrix4(root.matrixWorld);
      h.quat.copy(root.quaternion).multiply(h.localQuat);
      h.vel.copy(h.localPos).sub(this.last[i]).multiplyScalar(idt).applyQuaternion(root.quaternion); // physical m/s, world oriented
      this.last[i].copy(h.localPos);
    }
  }
  /** recompute world hand poses after the rig has moved this frame */
  refresh() {
    const root = G.rig.root; root.updateMatrixWorld();
    for (let i = 0; i < 2; i++) { const h = this.hands[i]; if (!this.vr) { const c = G.camera; h.localQuat.copy(c.quaternion); h.localPos.copy(DESK_POS[i]).applyQuaternion(c.quaternion).add(c.position); } h.pos.copy(h.localPos).applyMatrix4(root.matrixWorld); h.quat.copy(root.quaternion).multiply(h.localQuat); }
  }
  endFrame() { this.keysNew.clear(); }
}

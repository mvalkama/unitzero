import { VOICE } from '../audio/manifest';
import * as THREE from 'three';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { glowVC, toonVC } from '../core/materials';
import { clamp, damp } from '../core/rng';
import type { WorldAPI } from '../core/types';
import { createSpace, type SpaceWorld } from '../space';
import { SpaceUnit } from '../space/SpaceUnit';
import type { Game } from './Game';

export type OrbitPhase = 'call' | 'space' | 'dock';
export const isOrbit = (s: string): s is OrbitPhase => s === 'call' || s === 'space' || s === 'dock';
type State = 'off' | 'call' | 'count' | 'lift' | 'ascent' | 'arrive' | 'fight1' | 'fight2' | 'wreck' | 'dock' | 'auto' | 'docked' | 'open' | 'lip' | 'winch' | 'bay';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Y = V(0, 1, 0);
const MARK = V(26, 0, -292), v = V(), v2 = V(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
const DOWN = V(0, -1, 0);
/** chest space: where the pilot stands on the open hatch, and where the winch line hangs from */
const LIP = [0, 1.7, -2.75], HANG = [0.55, 5.1, -2.9];
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** heading for a body whose front is -Z */
const look = (dir: THREE.Vector3, out: THREE.Quaternion) => out.setFromRotationMatrix(m.lookAt(V(), dir, Y));

/** Chapter 2: rocket ascent, zero-g battle, docking in the carrier, and standing small beside your mech again. */
export class Orbit {
  state: State = 'off'; space: SpaceWorld | null = null; inSpace = false; units: SpaceUnit[] = [];
  private city!: WorldAPI; private t = 0; private booster: THREE.Group; private nozzles: THREE.Object3D[] = []; private mark: THREE.Mesh; private loop: any; private amb: any; private ring = 0; private drift = V(); private from = V(); private fromQ = new THREE.Quaternion(); private said = new Set<string>(); private wp = V(); private hemi = 0; private bg: THREE.Color | THREE.Texture | null = null; private sep = false;
  constructor(private g: Game) {
    // strap-on launch booster: sits on the mech's back
    const b = new GB(), W = 0xe9e6de, N = 0x23376e, D = 0x30343c, R = 0xc8372c, YL = 0xe5aa22; this.booster = new THREE.Group();
    for (const s of [-1, 1]) {
      b.cyl(1.35, 1.35, 12, W, [s * 2.1, 9, 4.6], undefined, 16).cyl(0.15, 1.35, 3, N, [s * 2.1, 16.5, 4.6], undefined, 16).cyl(1.42, 1.42, 0.8, R, [s * 2.1, 12.8, 4.6], undefined, 16).cyl(1.42, 1.42, 0.5, YL, [s * 2.1, 5.2, 4.6], undefined, 16).cyl(0.8, 1.3, 1.6, D, [s * 2.1, 2.3, 4.6], undefined, 16);
      b.taper(0.25, 4, 3, 1, 0.35, N, [s * 3.7, 5, 5], [0, 0, s * -0.2]); for (let i = 0; i < 5; i++) b.box(0.12, 1.4, 0.12, D, [s * 2.1 + Math.cos(i * 1.25) * 1.38, 8.2, 4.6 + Math.sin(i * 1.25) * 1.38]);
      const n = new THREE.Object3D(); n.position.set(s * 2.1, 1.4, 4.6); this.booster.add(n); this.nozzles.push(n);
    }
    b.box(3.4, 1, 1.2, D, [0, 11.5, 3.6]).box(3.4, 1, 1.2, D, [0, 7.5, 3.6]).box(1.6, 5, 0.9, N, [0, 9.5, 4.2]); const M = new THREE.Mesh(b.build(), toonVC()); M.castShadow = true; this.booster.add(M); this.booster.visible = false; this.g.mech.model.root.add(this.booster);
    const k = new GB(); for (let i = 0; i < 3; i++) k.torus(5 + i * 2.2, 0.16, i === 1 ? 0xffc040 : 0x40e0ff, [0, 0.15, 0], [Math.PI / 2, 0, 0], 40); for (let i = 0; i < 8; i++) k.box(0.4, 0.12, 3, 0xffc040, [Math.sin(i * Math.PI / 4) * 12, 0.15, Math.cos(i * Math.PI / 4) * 12], [0, i * Math.PI / 4, 0]);
    this.mark = new THREE.Mesh(k.build(), glowVC()); this.mark.position.copy(MARK); this.mark.visible = false; G.scene.add(this.mark); this.buildLine(); this.g.mech.cockpit.onOff = () => this.powerOff(); this.g.mech.cockpit.onHatch = () => this.openHatch();
  }
  /** build the orbit scene up front, so the switch behind the clouds does not stutter */
  preload() { this.space ??= createSpace(G.scene); }
  private once(k: string) { if (this.said.has(k)) return false; this.said.add(k); return true; }
  private set(s: State) { this.state = s; this.t = 0; }
  private clearUnits() { for (const u of this.units) u.dispose(); this.units = []; }
  /** undo everything; called on every chapter restart */
  reset() {
    this.clearUnits(); this.said.clear(); this.g.foot.ride = null; this.winch?.stop(0.1); this.winch = null; this.cable.visible = this.grip.visible = false; this.talkT = 0; this.showT = 1e9; if (this.space) { const c = this.space.carrier.crew; c.watch(null); Object.assign(c.officer, { salute: false, talk: false, face: null }); } this.set('off'); this.booster.visible = this.mark.visible = false; if (this.booster.parent !== this.g.mech.model.root) { this.g.mech.model.root.add(this.booster); } this.booster.position.set(0, 0, 0); this.booster.quaternion.identity(); this.sep = false; this.ring = 0; this.loop?.stop(0.3); this.loop = null; this.amb?.stop(0.3); this.amb = null; this.g.ui.white = 0; if (this.inSpace) this.leave();
  }
  private enter() {
    this.space ??= createSpace(G.scene); this.space.reset(); if (!this.inSpace) this.city = G.world; this.inSpace = true; this.city.group.visible = false; this.g.hangar.group.visible = this.g.car.root.visible = this.g.heli.root.visible = this.mark.visible = false; this.g.enemies.clear(); (G.combat as any).clear(); for (const u of this.g.mission.units) u.dispose(); this.g.mission.units = [];
    G.world = this.space; this.space.setActive(true); G.camera.near = .12; /* finer depth: distant hull plates stop flickering */ G.camera.far = 9000; G.camera.updateProjectionMatrix(); this.bg = G.scene.background as THREE.Color; G.scene.background = new THREE.Color(0x02040c); this.hemi = this.g.e.hemi.intensity; this.g.e.hemi.intensity = this.hemi * 0.62;
  }
  private leave() { this.inSpace = false; this.space?.setActive(false); G.world = this.city; this.city.group.visible = this.g.hangar.group.visible = true; G.camera.near = .05; G.camera.far = 2500; G.camera.updateProjectionMatrix(); G.scene.background = this.bg; this.g.e.hemi.intensity = this.hemi; this.g.audio.setSpace(false); }
  private spawn(kind: 'grunt' | 'ace' | 'pod', x: number, y: number, z: number) { v.set(x, y, z).multiplyScalar(3.6).applyQuaternion(this.g.mech.q).add(this.g.mech.pos); this.units.push(new SpaceUnit({ kind, pos: v.clone(), team: 'enemy', inbound: true })); }

  start(p: OrbitPhase) {
    const g = this.g, M = g.mech; this.said.clear();
    M.altKm = 408;
    if (p === 'call') { if (G.mode !== 'mech' && g.mission.step !== 'free') { g.boardMech(true); M.pos.set(26, 0, -324); M.yaw = 0; } g.mission.step = 'orbit'; g.hangar.setGantry(1); this.set('call'); this.mark.visible = true; G.audio.music('tension'); G.audio.voice('orbit_call'); G.audio.voice('booster'); g.ui.objective('Step onto the launch mark'); return; }
    g.mission.step = 'orbit'; g.boardMech(true); M.body.hp = M.body.maxHp; this.enter(); const S = this.space!; S.setAscent(1); g.audio.setSpace(true); this.amb = G.audio.loop('space_ambience', { volume: 0.5 });
    if (p === 'space') { M.setSpace(true, S.start.pos, S.start.quat); this.fight1(); }
    else { v.copy(S.carrier.corridor[0]).addScaledVector(S.carrier.approachDir, -260); M.setSpace(true, v, look(S.carrier.approachDir, q)); this.dock(); }
  }
  private fight1() { this.set('fight1'); G.audio.music('space'); G.audio.voice('space_fight'); this.g.ui.objective('Destroy the raiders'); this.g.mission.after(9.5, () => { if (this.state === 'fight1') this.g.ui.objective(G.input.vr ? 'Left side button + left stick: up / down' : 'Space / C: up / down'); }); this.spawn('grunt', -120, 40, -420); this.spawn('grunt', 60, -30, -520); this.spawn('grunt', 200, 60, -460); for (let i = 0; i < 4; i++) this.spawn('pod', -90 + i * 60, 20 - i * 12, -340); }
  private fight2() { this.set('fight2'); G.audio.voice('cruiser'); G.audio.play('warp_in'); this.space!.cruiser.arrive(); this.space!.cruiser.onDestroyed = () => { if (this.state === 'fight2' || this.state === 'wreck') this.dock(); }; this.g.ui.objective('Destroy the three reactors'); G.shake(0.2); this.g.mission.after(6, () => { if (this.state === 'fight2') { this.spawn('ace', 0, 60, -360); for (let i = 0; i < 3; i++) this.spawn('pod', -60 + i * 60, -20, -300); } }); }
  private dock() { this.set('dock'); this.ring = 0; for (const u of this.units) if (u.alive) (G.combat as any).hurt(u, 1e5, u.pos.clone(), Y, null); const c = this.space!.carrier; c.setGuides(true); c.setDoor(1); G.audio.play('bay_door', { pos: c.mouth, size: 200 }); G.audio.music('finale', 4); G.audio.voice('dock_call'); this.g.ui.objective('Follow the rings into the Kaguya'); }

  update(dt: number) {
    if (this.state === 'off') return; this.t += dt; const g = this.g, M = g.mech, S = this.space, t = this.t, ui = g.ui;
    for (let i = this.units.length - 1; i >= 0; i--) { const u = this.units[i]; u.update(dt); if (u.gone) { u.dispose(); this.units.splice(i, 1); } }
    const alive = this.units.reduce((a, u) => a + (u.alive ? 1 : 0), 0);
    switch (this.state) {
      case 'call': {
        this.mark.rotation.y += dt * 0.4; this.mark.scale.setScalar(1 + 0.05 * Math.sin(t * 4)); const d = Math.hypot(M.pos.x - MARK.x, M.pos.z - MARK.z), on = G.mode === 'mech' && d < 13;
        ui.waypoint = G.mode === 'mech' ? this.wp.copy(MARK).setY(16) : this.wp.copy(M.pos).setY(4); if (on && this.once('mark')) { this.booster.visible = true; G.audio.play('dock_catch'); G.input.haptic(2, 1, 300); ui.objective(G.input.vr ? 'Hold A: launch' : 'Hold Space: launch'); }
        if (on && this.said.has('mark') && (G.input.vr ? G.input.held('a') || G.input.look.y > 0.75 : G.input.key('Space'))) this.launch(); break;
      }
      case 'count': case 'lift': case 'ascent': break; // driven by the mech script
      case 'arrive': if (t > 5.5) this.fight1(); break;
      case 'fight1':
        if (alive <= 1 && t > 4 && this.once('second')) { ui.objective('Second squad inbound'); G.audio.play('alarm_short'); this.spawn('grunt', -160, -40, -480); this.spawn('grunt', 160, 30, -480); this.spawn('grunt', 0, 90, -540); this.spawn('grunt', 40, -80, -560); for (let i = 0; i < 5; i++) this.spawn('pod', -100 + i * 50, 30 - i * 14, -380); }
        else if (alive === 0 && this.said.has('second')) this.fight2(); break;
      case 'fight2': if (S!.cruiser.cores.length && S!.cruiser.cores.every(c => !c.alive)) { this.set('wreck'); G.audio.voice('cruiser_down'); ui.objective('Get clear!'); } break;
      case 'wreck': if (t > 14) this.dock(); break;
      case 'dock': this.guide(); break;
      case 'docked': ui.waypoint = null; if (t > 1.5 && this.once('hatch')) { G.audio.voice('hatch'); M.cockpit.beginShutdown(); ui.objective('Shut down: flip the three lit switches'); } break;
      case 'open': { // hatch leaves swing away and the bay floods in
        const k = smooth(t / 2.6); M.model.setHatch(k); if (t > 2.4 && this.once('cheer1')) { G.audio.play('crowd_cheer', { volume: 0.8 }); S!.carrier.crew.cheer(5); g.enemies.cheerAll(5); S!.carrier.crew.watch(this.lip, 30); ui.objective(`Press ${G.input.vr ? 'A' : 'E'} to climb out`); }
        if (t > 2.6 && G.input.pressed('a')) this.stepOut(); break; }
      case 'lip': ui.waypoint = null; if (t > 1 && this.once('winchv')) { G.audio.voice('winch'); ui.objective(G.input.vr ? 'Grab the winch line: grip it, or press A' : 'Press E to grab the winch line'); } S!.carrier.crew.watch(G.rig.headPos, 30); this.drawLine(); break;
      case 'winch': S!.carrier.crew.watch(G.rig.headPos, 30); this.drawLine(); break;
      case 'bay': { this.drawLine(); const crew = S!.carrier.crew, O = crew.officer, from = S!.carrier.officerHead, line = (id: string, then?: () => void) => G.audio.voice(id, { when: () => true, max: 60, from, start: () => { this.talkT = G.time + VOICE[id][2]; then?.(); } });
        crew.watch(G.rig.headPos); O.salute = t < 2.6; O.talk = G.time < this.talkT; if (t > 2 && this.once('meet')) line('meet'); if (t > 9 && this.once('fin')) line('finale', () => { this.showT = G.time + 1.6; }); O.face = G.time > this.showT && G.time < this.showT + 5 ? 0 : null; } // she turns to the open bay at "look out there"
        if (t > 20 && this.once('end')) ui.objective('The end. Thank you for playing'); if (t > 28 && this.once('menu')) ui.objective(G.input.vr ? 'Press Y to replay any chapter' : 'Press Tab to replay any chapter'); break;
    }
    if (this.state === 'fight1' || this.state === 'fight2') { const c = this.state === 'fight2' ? S!.cruiser.cores.find(c => c.alive) : null; ui.waypoint = c ? this.wp.copy(c.pos).setY(c.pos.y + c.height / 2) : null; }
  }

  // ---------------------------------------------------------------- launch
  private launch() {
    const g = this.g, M = g.mech; this.set('count'); this.mark.visible = false; g.ui.waypoint = null; g.ui.objective(''); G.audio.voice('ignition'); G.audio.music('ascent', 1); M.vel.set(0, 0, 0); if (M.view !== 'cockpit') M.setView('cockpit'); this.loop = G.audio.loop('booster', { volume: 0 }); M.control = false;
    const p0 = M.pos.clone(), yaw0 = M.yaw; let vy = 0, puff = 0; const turn = Math.atan2(Math.sin(Math.PI - yaw0), Math.cos(Math.PI - yaw0)); // slowly face the city, to watch it fall away
    M.script = dt => {
      const t = this.t, ui = g.ui; M.grounded = this.state === 'count'; M.yawRate = 0;
      if (this.state === 'count') { // clamps, rumble, ignition
        const k = clamp(t / 3.6, 0, 1); M.pos.lerpVectors(p0, v.set(MARK.x, 0, MARK.z), smooth(t / 1.5)); M.yaw = yaw0 + turn * smooth(t / 3.8); this.loop.set({ volume: 0.15 + k * 0.7, rate: 0.7 + k * 0.3 }); G.shake(0.02 + k * 0.1); G.input.haptic(2, 0.1 + k * 0.5, 40); if (t > 2.2) this.flame(1 + k * 2); if (t > 2.4 && (puff -= dt) < 0) { puff = 0.16; for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28; G.fx.dust(v.set(M.pos.x + Math.cos(a) * 9, 0.5, M.pos.z + Math.sin(a) * 9), 9, 5); } }
        if (t > 4) { this.set('lift'); G.audio.play('explosion_huge', { volume: 0.8 }); G.fx.shockwave(M.pos.clone(), 40, 0xffe0a0); M.pos.set(MARK.x, 0, MARK.z); } return true;
      }
      if (this.state === 'lift') { // the city falls away beneath you
        vy += (9 + t * 7) * dt; M.vel.set(0, vy, 0); M.pos.y += vy * dt; this.flame(3.4); G.shake(0.1); G.input.haptic(2, 0.5, 40); M.fog[0] = 120 + M.pos.y * 2.5; M.fog[1] = 900 + M.pos.y * 4; if ((puff -= dt) < 0 && M.pos.y < 500) { puff = 0.09; G.fx.dust(v.copy(M.pos).setY(M.pos.y - 6), 8, 3); }
        ui.white = smooth((M.pos.y - 280) / 300); if (M.pos.y > 640) { this.enter(); this.space!.setAscent(0); M.setSpace(true, v.copy(this.space!.start.pos).addScaledVector(Y, -900), this.space!.start.quat); G.audio.voice('through_clouds'); this.set('ascent'); vy = 90; } return true;
      }
      if (this.state === 'ascent') { // blue -> black, then silence
        const k = clamp(t / 17, 0, 1); ui.white = 1 - smooth(t / 1.6); this.space!.setAscent(smooth(k)); M.pos.lerpVectors(v2.copy(this.space!.start.pos).addScaledVector(Y, -900), this.space!.start.pos, 1 - (1 - k) ** 1.7); M.q.copy(this.space!.start.quat); M.altKm = Math.round(1 + 407 * smooth(k)); M.vel.set(0, 250 + 7400 * k, 0); const air = clamp(1 - k * 1.25, 0, 1);
        if (!this.sep) { this.flame(3.4 - k); G.shake(0.03 + air * 0.08); G.input.haptic(2, 0.12 + air * 0.35, 40); this.loop.set({ volume: 0.25 + air * 0.6, rate: 1 - k * 0.15 }); if (k > 0.5 && this.once('fade')) G.audio.play('space_wind_out'); }
        if (k > 0.8 && !this.sep) { this.sep = true; this.loop.stop(0.12); this.loop = null; G.audio.play('booster_sep'); g.audio.setSpace(true); G.audio.voice('booster_sep'); this.amb = G.audio.loop('space_ambience', { volume: 0.5 }); G.scene.attach(this.booster); this.drift.set((Math.random() - 0.5) * 2, -7, 0).add(v.set(0, 0, 9).applyQuaternion(M.q)); G.input.haptic(2, 1, 300); G.shake(0.25); this.booster.getWorldPosition(v); G.fx.sparks(v, Y, 30, 3); }
        if (this.sep) { this.booster.position.addScaledVector(this.drift, dt); this.booster.rotateX(dt * 0.25); this.booster.rotateZ(dt * 0.1); }
        if (k >= 1) { M.vel.set(0, 4, 0); M.arm(); this.set('arrive'); return false; } return true;
      }
      return false;
    };
  }
  private flame(size: number) { for (const n of this.nozzles) { n.getWorldPosition(v); v2.set(0, -1, 0).applyQuaternion(this.g.mech.space ? this.g.mech.q : q.identity()); G.fx.thruster(v, v2, size * (0.9 + Math.random() * 0.2), 0xffb050); } }

  // ---------------------------------------------------------------- docking
  private guide() {
    const c = this.space!.carrier, M = this.g.mech, R = c.corridor; if (this.booster.parent === G.scene) this.booster.visible = false;
    if (this.ring < R.length) { const p = R[this.ring]; this.g.ui.waypoint = this.wp.copy(p); v.copy(M.pos).sub(p); const past = v.dot(c.approachDir); v.addScaledVector(c.approachDir, -past); if (past > -4 && past < 60 && v.length() < 38) { G.audio.play('dock_ring', { rate: 1 + this.ring * 0.1 }); G.input.haptic(2, 0.5, 80); this.ring++; } } else this.g.ui.waypoint = this.wp.copy(c.mouth);
    // anywhere in front of the mouth is good enough: guidance catches you
    v.copy(M.pos).sub(c.mouth); const ahead = -v.dot(c.approachDir); v.addScaledVector(c.approachDir, ahead); const off = v.length(), sp = M.vel.length(); if (ahead < 260 && ahead > 0 && off < 60 && sp > 95 && this.once('slow')) G.audio.voice('dock_slow');
    if (ahead < 110 && ahead > -40 && off < 34) this.catchMech();
  }
  private catchMech() {
    const c = this.space!.carrier, M = this.g.mech; this.set('auto'); this.space!.showPlanet(); G.audio.voice('dock_auto'); G.audio.play('lock_on'); this.g.ui.waypoint = null; this.g.ui.objective('Docking guidance engaged'); M.control = false; this.from.copy(M.pos); this.fromQ.copy(M.q); this.g.ui.reticle = null;
    const hover = c.cradle.pos.clone().setY(c.cradle.pos.y + 14), end = c.cradle.pos.clone().setY(c.cradle.pos.y + 9), qIn = look(c.approachDir, new THREE.Quaternion()), qEnd = new THREE.Quaternion().setFromAxisAngle(Y, c.cradle.yaw), mid = c.mouth.clone(), T1 = Math.max(2.5, this.from.distanceTo(mid) / 34), last = this.from.clone(); let puff = 0;
    M.script = dt => {
      const t = this.t; M.boost = Math.min(1, M.boost + dt * 0.2);
      if (t < T1) { const k = t / T1; M.pos.lerpVectors(this.from, mid, k * (2 - k) * 0.35 + k * 0.65); M.q.slerpQuaternions(this.fromQ, qIn, smooth(k * 1.6)); }
      else if (t < T1 + 5) { const k = smooth((t - T1) / 5); M.pos.lerpVectors(mid, hover, k); M.q.slerpQuaternions(qIn, qEnd, smooth((t - T1 - 1) / 4)); if (t > T1 + 1 && this.once('field')) { c.setGuides(false); G.audio.play('bay_door', { volume: 0.5 }); } /* the door stays open: the force field holds the air, and the planet fills the mouth */ }
      else if (t < T1 + 8) { const k = smooth((t - T1 - 5) / 3); M.pos.lerpVectors(hover, end, k); M.q.copy(qEnd); }
      else { M.space = false; M.pos.copy(c.cradle.pos); M.yaw = c.cradle.yaw; M.yawRate = 0; M.grounded = true; M.vel.set(0, 0, 0); G.audio.play('dock_catch'); G.audio.play('mech_land'); G.shake(0.3); G.input.haptic(2, 1, 400); G.audio.voice('docked'); G.fx.sparks(c.cradle.pos, Y, 30, 2); this.set('docked'); M.script = () => true; this.amb?.stop(1); this.amb = G.audio.loop('bay_ambience', { volume: 0.5 }); this.g.ui.objective('Aboard the Kaguya'); return true; }
      if ((puff -= dt) < 0) { puff = 0.55 + Math.random() * 0.5; G.audio.play('rcs', { volume: 0.6 }); G.input.haptic(2, 0.3, 60); for (const th of M.model.thrusters) { th.getWorldPosition(v); v2.set(0, 0, -1).applyQuaternion(th.getWorldQuaternion(q)); G.fx.thruster(v, v2, 0.9, 0xbfe8ff); } }
      M.vel.copy(M.pos).sub(last).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 60); last.copy(M.pos); return true;
    };
  }
  /** all three switches are off: reactor dead, only the red lamp is left */
  private powerOff() { const M = this.g.mech; M.booted = false; M.model.power = 0; this.amb?.set({ volume: 0.25 }); this.g.mission.after(1.2, () => { if (this.state === 'docked') { G.audio.voice('os_shutdown'); this.g.ui.objective('Pull the hatch handle above the console'); } }); }
  private openHatch() {
    const M = this.g.mech, c = this.space!.carrier; this.set('open'); this.g.ui.objective(''); M.model.showHatch(); G.audio.play('clamp_release'); G.audio.play('airlock', { delay: 0.15 }); G.audio.play('hatch_open', { delay: 0.5 }); this.g.audio.setSpace(false); this.amb?.set({ volume: 0.6 }); G.shake(0.04);
    M.model.chestPoint(0, LIP[1], LIP[2], this.lip); this.fwd.copy(M.model.chestPoint(0, LIP[1], LIP[2] - 1, v)).sub(this.lip).setY(0).normalize(); this.side.set(-this.fwd.z, 0, this.fwd.x);
    // honour guard: two short rows either side of where the pilot will land
    const f = c.cradle.pos.y; for (let i = 0; i < 6; i++) { v.copy(this.lip).addScaledVector(this.fwd, 3.4 + (i >> 1) * 2.1).addScaledVector(this.side, i & 1 ? 4.7 : -4.7).setY(f); this.g.enemies.spawnSoldier(v.clone(), 'ally'); }
  }
  // ---------------------------------------------------------------- winch line
  private talkT = 0; private showT = 1e9; private lip = V(); private fwd = V(0, 0, -1); private side = V(1, 0, 0); private line = V(); private grab: 0 | 1 = 1; private winch: any = null; private cable!: THREE.Mesh; private grip!: THREE.Group;
  private buildLine() {
    const c = new THREE.CylinderGeometry(0.011, 0.011, 1, 6).translate(0, -0.5, 0), a = new GB().add(c, 0x9aa2b0); this.cable = new THREE.Mesh(a.build(), toonVC()); this.cable.frustumCulled = false;
    const b = new GB(); b.cyl(0.02, 0.02, 0.34, 0xe5aa22, [0, 0, 0], [0, 0, Math.PI / 2], 9).cyl(0.026, 0.026, 0.09, 0x23262e, [-0.11, 0, 0], [0, 0, Math.PI / 2], 9).cyl(0.026, 0.026, 0.09, 0x23262e, [0.11, 0, 0], [0, 0, Math.PI / 2], 9).box(0.07, 0.09, 0.06, 0x4a5160, [0, 0.05, 0]).cyl(0.009, 0.009, 1.2, 0x9aa2b0, [0, -0.62, 0], undefined, 6)
      .box(0.34, 0.025, 0.13, 0xe5aa22, [0, -1.33, 0]).box(0.3, 0.012, 0.1, 0x23262e, [0, -1.314, 0]).box(0.02, 0.13, 0.05, 0x8b93a1, [-0.16, -1.27, 0]).box(0.02, 0.13, 0.05, 0x8b93a1, [0.16, -1.27, 0]).box(0.32, 0.02, 0.04, 0x8b93a1, [0, -1.21, 0]);
    this.grip = new THREE.Group(); this.grip.add(new THREE.Mesh(b.build(), toonVC())); this.cable.visible = this.grip.visible = false; G.scene.add(this.cable, this.grip);
  }
  /** `line` = handle position; the cable runs up to the hatch */
  private drawLine() {
    this.cable.visible = this.grip.visible = true; const top = this.g.mech.model.chestPoint(HANG[0], HANG[1], HANG[2], v2); this.cable.position.copy(top); v.copy(this.line).sub(top); const l = v.length(); this.cable.quaternion.setFromUnitVectors(DOWN, v.divideScalar(l || 1)); this.cable.scale.set(1, l, 1); this.grip.position.copy(this.line); this.grip.quaternion.setFromAxisAngle(Y, Math.atan2(-this.fwd.x, -this.fwd.z));
  }
  private stepOut() {
    const c = this.space!.carrier, g = this.g, F = g.foot; g.ui.objective(''); G.audio.play('footstep');
    g.to(F, () => {
      this.set('lip'); g.weapons.setActive(false); g.hands.setPose(0, 'free'); g.hands.setPose(1, 'free'); g.mech.model.setHatch(1); g.mech.model.power = 0; F.teleport(this.lip, g.glide.active ? g.viewYaw : Math.atan2(-this.fwd.x, -this.fwd.z)); const deck = c.cradle.pos.y, p = F.pos; this.line.copy(this.lip).addScaledVector(this.fwd, 0.62).addScaledVector(this.side, 0.34); this.line.y += 1.45;
      let vy = 0, t = 0, tick = 0; const home = this.line.clone(); const hand = (h: 0 | 1) => G.input.hands[h].pos;
      F.ride = dt => {
        const I = G.input; t += dt;
        if (this.state === 'lip') { // free to look around on the open hatch, but not to walk off it
          v.set(I.move.x, 0, -I.move.y).applyAxisAngle(Y, Math.atan2(-G.rig.headFwd.x, -G.rig.headFwd.z)).multiplyScalar(1.1 * dt); p.add(v); v.copy(p).sub(this.lip); const a = clamp(v.dot(this.fwd), -0.35, 0.32), b = clamp(v.dot(this.side), -0.6, 0.6); p.copy(this.lip).addScaledVector(this.fwd, a).addScaledVector(this.side, b);
          this.line.copy(home).addScaledVector(this.side, Math.sin(t * 1.3) * 0.03); let got = -1; if (I.vr) for (const h of [0, 1] as const) { v.copy(hand(h)).sub(this.line); const dy = v.y; v.y = 0; if (I.pressed(h ? 'gripR' : 'gripL') && v.length() < 0.45 && Math.abs(dy) < 1) got = h; } if (t > 0.6 && I.pressed('a')) got = 1;
          if (got >= 0) { this.grab = got as 0 | 1; this.set('winch'); g.hands.setPose(this.grab, 'grab'); G.audio.play('winch_stop'); I.haptic(this.grab, 0.9, 120); this.winch = G.audio.loop('winch', { volume: 0.05 }); g.ui.objective(''); t = 0; } return true;
        }
        // hanging on the line: swing clear of the hatch, then down past the giant
        const k = smooth(t / 1.1), left = p.y - deck, out = smooth((t - 0.2) / 2.2) * 0.55; if (t > 0.9) vy += (Math.min(2.3, 0.35 + left * 0.9) - vy) * Math.min(1, dt * 1.8);
        v.copy(home).addScaledVector(this.fwd, out - 0.3).addScaledVector(this.side, -0.12 + Math.sin(t * 1.15) * 0.05 * Math.min(1, left)); p.x += (v.x - p.x) * Math.min(1, dt * 5 * k + 0.02); p.z += (v.z - p.z) * Math.min(1, dt * 5 * k + 0.02); p.y = Math.max(deck, p.y - vy * dt);
        this.line.copy(p).addScaledVector(this.fwd, 0.3).addScaledVector(this.side, 0.12); this.line.y = p.y + 1.45; if (I.vr) { const H = hand(this.grab); v.copy(H).sub(this.line); if (Math.hypot(v.x, v.z) < 0.6) this.line.copy(H); this.line.y = clamp(H.y - 0.08, p.y + 0.9, p.y + 2.1); }
        this.winch?.set({ volume: 0.15 + vy * 0.2, rate: 0.75 + vy * 0.16 }); if ((tick -= dt) < 0) { tick = 0.09; I.haptic(this.grab, 0.06 + vy * 0.06, 30); }
        if (left < 4 && this.once('cheer2')) { G.audio.play('crowd_cheer'); c.crew.cheer(9); g.enemies.cheerAll(9); }
        if (p.y <= deck + 0.001) { this.winch?.stop(0.15); this.winch = null; G.audio.play('winch_stop'); G.audio.play('land', { volume: 0.6 }); I.haptic(2, 0.6, 90); g.hands.setPose(this.grab, 'free'); this.line.copy(p).addScaledVector(this.fwd, 0.15).addScaledVector(this.side, 0.5); this.line.y = deck + 1.5; this.set('bay'); return false; }
        return true;
      };
    });
  }
  /** in the bay the pilot is unarmed */
  get peaceful() { return this.state === 'bay' || this.state === 'lip' || this.state === 'winch'; }
}
void damp;

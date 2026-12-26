import * as THREE from 'three';
import { G } from '../core/G';
import { initEngine, updateHead } from '../core/engine';
import type { Input } from '../core/input';
import type { Combat } from '../core/combat';
import { CAR_START, HELIPAD, HERO_MECH } from '../core/layout';
import type { Mode, ModeName } from '../core/types';
import { createWorld } from '../world';
import { createFX } from '../fx';
import { createAudio } from '../audio';
import { Car, Tiltrotor } from '../vehicles';
import { Hangar } from '../cockpit/Hangar';
import { HandsView } from '../foot/Hands';
import { FootWeapons } from '../foot/FootWeapons';
import { FootEnemies } from '../foot/Infantry';
import { FootMode } from './FootMode';
import { VehicleMode } from './VehicleMode';
import { MechMode } from './MechMode';
import { Mission } from './Mission';
import { Traps } from './Traps';
import { Blobs } from './Blobs';
import { Orbit, isOrbit, type OrbitPhase } from './Orbit';
import { Glide, type GlideOpts } from './Glide';
import { Seat, yawOf } from './Seat';
import { UI } from './UI';
import { saveSettings, settings } from './settings';

export type Chapter = 'foot' | 'car' | 'run' | 'hangar' | 'battle' | OrbitPhase;
export class Game {
  e = initEngine({ stubWorld: false }); ui!: UI; foot!: FootMode; car!: Car; heli!: Tiltrotor; carM!: VehicleMode; heliM!: VehicleMode; mech!: MechMode; hangar!: Hangar; hands!: HandsView; weapons!: FootWeapons; enemies!: FootEnemies; mission!: Mission; traps!: Traps; orbit!: Orbit; private blobs!: Blobs; audio!: ReturnType<typeof createAudio>;
  glide = new Glide(); /** heading of the player's view when the last glide began */ viewYaw = 0;
  mode!: Mode; running = false; private shake = 0; private busy = false; private recal = 0; private last = performance.now(); private dead = false; timeScale = 1; fps = 72; private slow = 0; /** headset taken off, or its system menu is open */ private away = false;

  async load(p: (f: number, s: string) => void) {
    const tick = () => new Promise(r => setTimeout(r, 0)); const s = this.e.scene;
    p(0.05, 'City grid'); await tick(); G.world = createWorld(s); p(0.35, 'Particle systems'); await tick(); G.fx = createFX(s);
    this.audio = createAudio(); G.audio = this.audio; p(0.4, 'Hangar'); await tick(); this.hangar = new Hangar(); if (!this.hangar.group.parent) s.add(this.hangar.group);
    p(0.5, 'Unit Zero'); await tick(); this.ui = new UI(); this.mech = new MechMode(); this.mech.ui = this.ui; this.foot = new FootMode();
    p(0.6, 'Vehicles'); await tick(); this.car = new Car(); this.heli = new Tiltrotor(); for (const v of [this.car, this.heli]) if (!v.root.parent) s.add(v.root); this.carM = new VehicleMode('car', this.car); this.heliM = new VehicleMode('heli', this.heli);
    this.hands = new HandsView(); if (!this.hands.group.parent) s.add(this.hands.group); this.weapons = new FootWeapons(); this.weapons.onResupply.push(() => { this.foot.body.hp = 100; }); this.enemies = new FootEnemies(); this.mission = new Mission(this); this.orbit = new Orbit(this); this.traps = new Traps(this); this.blobs = new Blobs();
    p(0.7, 'Audio'); await this.audio.load(f => p(0.7 + f * 0.25, 'Audio')); p(0.96, 'Shaders'); await tick();
    this.wire(); { const t = performance.now(); this.orbit.preload(); console.log('orbit built in', Math.round(performance.now() - t), 'ms'); } this.placeVehicles(); this.goFoot(new THREE.Vector3(26, 0, 196), 0); this.e.renderer.compile(s, this.e.camera); this.e.renderer.setAnimationLoop(() => this.frame()); p(1, 'Ready');
  }
  private placeVehicles() { this.car.reset(); this.heli.reset(); this.car.place(CAR_START, 0); this.heli.place(HELIPAD, 0); }
  private wire() {
    const near = (o: THREE.Object3D, h: number) => { const p = new THREE.Vector3(); return () => { p.copy(o.position); p.y += h; return p; }; }; const foot = () => G.mode === 'foot' && !this.busy && this.foot.body.alive; const dead = (v: any) => !v.destroyed && !v.flooded;
    G.interactables.push(
      { mode: 'use', label: 'DRIVE', radius: 4.2, pos: near(this.car.root, 1), enabled: () => foot() && dead(this.car), onUse: () => { G.audio.play('car_door'); this.to(this.carM); } },
      { mode: 'use', label: 'FLY', radius: 5, pos: near(this.heli.root, 1.4), enabled: () => foot() && dead(this.heli), onUse: () => this.to(this.heliM) },
      { mode: 'use', label: 'CLIMB LADDER', radius: 2.6, pos: () => new THREE.Vector3(this.hangar.ladder.x + 0.1, this.hangar.ladder.yBottom + 1.5, this.hangar.ladder.z), enabled: () => foot() && this.hangar.ladder.enabled && !this.foot.climbing && Math.abs(this.foot.pos.y - this.hangar.ladder.yBottom) < 0.8, onUse: () => this.foot.startClimb(this.hangar.ladder) },
      { mode: 'use', label: 'ENTER COCKPIT', radius: 3, pos: () => this.mech.model.hatchPoint.getWorldPosition(new THREE.Vector3()), enabled: () => foot() && !this.orbit.inSpace && !this.mech.booted && this.foot.pos.y > 10, onUse: () => this.boardMech(false) },
      { mode: 'use', label: 'BOARD UNIT ZERO', radius: 9, pos: () => new THREE.Vector3(0, 1.4, 0).add(this.mech.pos), enabled: () => foot() && !this.orbit.inSpace && this.mech.booted && !this.mech.dead, onUse: () => this.boardMech(true, true) },
    );
    this.foot.onHurt = n => { this.ui.hurt = Math.min(0.8, 0.25 + n / 40); }; this.foot.onDeath = () => this.die();
    this.mech.onDeath = () => { G.fx.explosion(this.mech.pos.clone().setY(this.mech.pos.y + 12), 12); G.audio.play('explosion_huge'); this.die(); }; this.mech.onReady = () => this.mission.ready();
    for (const [v, m] of [[this.car, this.carM], [this.heli, this.heliM]] as const) (v as any).onDestroyed = () => { if (this.mode === m) this.die(); };
    G.shake = (a, p) => { const d = p ? p.distanceTo(G.rig.headPos) : 0, k = a * (p ? Math.min(1, 30 / Math.max(30, d) * (d > 200 ? 0.3 : 1)) : 1); this.shake = Math.min(0.5, Math.max(this.shake, k)); if (p && k > 0.03) G.input.haptic(2, Math.min(0.8, k * 2.5), 90); };
    for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, () => this.audio.wake());
    const it = this.ui.items; const jump = (s: Chapter) => () => { this.ui.toggleMenu(false); this.restart(s); };
    it.push({ label: () => 'Resume', act: () => this.ui.toggleMenu(false) }, { label: () => '1  Human - start of mission', act: jump('foot') }, { label: () => '2  Car - drive to hangar', act: jump('car') }, { label: () => '3  Tiltrotor - fly now', act: () => { this.ui.toggleMenu(false); this.heli.reset(); this.heli.place(HELIPAD, 0); this.cut(this.heliM); } }, { label: () => '4  Hangar - climb and boot', act: jump('hangar') }, { label: () => '5  Mech - straight to battle', act: jump('battle') }, { label: () => '6  Launch - rocket to orbit', act: jump('call') }, { label: () => '7  Orbit - zero-g battle', act: jump('space') }, { label: () => '8  Docking - land on the Kaguya', act: jump('dock') },
      { col: 1, label: () => 'Turning: ' + (settings.smoothTurn ? 'smooth' : 'snap 30'), act: () => { settings.smoothTurn = !settings.smoothTurn; saveSettings(); } }, { col: 1, label: () => 'Speed vignette: ' + (settings.comfortVignette ? 'on' : 'off'), act: () => { settings.comfortVignette = !settings.comfortVignette; saveSettings(); } }, { col: 1, label: () => 'Changing seats: ' + (settings.glide ? 'camera moves' : 'fade'), act: () => { settings.glide = !settings.glide; saveSettings(); } }, { col: 1, label: () => 'Horizon lock: ' + (settings.levelHorizon ? 'on' : 'off'), act: () => { settings.levelHorizon = !settings.levelHorizon; saveSettings(); } }, { col: 1, label: () => 'Invulnerable: ' + (settings.god ? 'on' : 'off'), act: () => { settings.god = !settings.god; saveSettings(); } }, { col: 1, label: () => 'Show controls', act: () => this.showControls() }, { col: 1, label: () => 'Recentre view', act: () => { Seat.calibrate(); this.ui.toggleMenu(false); } });
    const s = this.e.renderer.xr; s.addEventListener('sessionstart', () => { this.recal = 12; try { (s.getSession() as any)?.updateTargetFrameRate?.(72)?.catch?.(() => {}); } catch { /* */ } }); s.addEventListener('sessionend', () => { this.recal = 2; this.away = false; });
    s.addEventListener('sessionstart', () => { const x = s.getSession()!; this.away = false; for (const e of ['select', 'squeeze'] as const) x.addEventListener(e, () => this.audio.wake()); x.addEventListener('visibilitychange', () => this.setAway(x.visibilityState !== 'visible')); });
    document.addEventListener('visibilitychange', () => { if (!s.isPresenting) this.setAway(document.hidden); });
  }
  private setAway(on: boolean) { if (on === this.away) return; this.away = on; if (!this.running) return; if (on) this.audio.pause(); else void this.audio.resume(); }
  /** the chapter to continue from after dying or leaving */
  get here(): Chapter { const s = this.mission.step, o = this.orbit; return s === 'orbit' ? (o.inSpace ? (o.state === 'fight1' || o.state === 'fight2' || o.state === 'wreck' || o.state === 'arrive' || o.state === 'ascent' ? 'space' : 'dock') : 'call') : G.mode === 'mech' && s !== 'boot' && s !== 'launch' || s === 'battle' || s === 'free' ? 'battle' : s === 'foot' ? 'foot' : s === 'car' ? 'car' : s === 'run' ? 'run' : 'hangar'; }
  /** back to the start page: quiet, city in view */
  stop() { this.restart('foot'); this.ui.card(false); this.audio.hush(); this.audio.pause(); this.ui.objective(''); G.subtitle('', 0); this.ui.waypoint = null; this.ui.fade = this.ui.fadeTarget = 0; this.ui.showStatus(false); this.running = false; }
  playerPos() { return G.mode === 'foot' ? this.foot.pos : G.mode === 'car' ? this.car.root.position : G.mode === 'heli' ? this.heli.root.position : this.mech.pos; }
  /** mid fade between modes */
  get locked() { return this.busy || this.dead; }
  set(m: Mode) { this.mode?.exit(); this.mode = m; G.mode = m.name; m.enter(); const f = m === this.foot; this.weapons.setActive(f); this.ui.showStatus(f); this.ui.reticle = null; this.ui.vignette = 0; for (const h of [0, 1] as const) this.hands.setPose(h, f ? (h ? 'gun' : 'free') : 'grab'); }
  goFoot(p: THREE.Vector3, yaw: number) { this.set(this.foot); this.foot.teleport(p, yaw); }
  /** switch mode and let the view travel to its new place */
  to(m: Mode, mid?: () => void, done?: () => void) {
    if (this.busy) return; if (!settings.glide) return this.cut(m, () => { mid?.(); done?.(); });
    this.busy = true; const from = this.mode, M = this.mech, inside = from === M && M.view === 'cockpit'; this.glide.begin(); this.viewYaw = yawOf(new THREE.Quaternion().copy(G.rig.root.quaternion).multiply(G.camera.quaternion)); this.glide.active = true;
    this.set(m); mid?.(); this.mission.modeChanged(G.mode);
    const o: GlideOpts = {}, h = G.rig.headPos;
    if (from === M || m === M) { // through the chest hatch; the inside and outside of the unit swap in a blink on the way
      const eye = M.model.cockpitAnchor.getWorldPosition(new THREE.Vector3()), out = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), M.yaw), enter = m === M, end = enter ? h : this.foot.pos, far = Math.hypot(end.x - eye.x, end.z - eye.z) > 4.5 || Math.abs(end.y - eye.y) > 5, open0 = enter && !M.booted ? 1 : 0; let was = enter ? false : inside, last = -1;
      o.via = far ? eye.clone().addScaledVector(out, 7).setY(eye.y + 1) : undefined; M.shell(was, open0);
      o.step = (k, p) => { const d = p.distanceTo(eye), now = (enter || inside) && d < 1.5; if (last < 0) last = d; if (enter || inside) this.ui.fade = Math.max(0, 1 - Math.abs(d - 1.5) / 0.4); last = d; if (now !== was) { was = now; M.shell(now, 1); } else if (!now) M.model.setHatch(enter ? Math.max(open0, Math.min(1, k * 4)) : this.orbit.peaceful ? 1 : Math.min(1, (1 - k) * 4)); if (!enter) M.setFog(G.input.vr ? G.rig.scale : 1); };
    } else { const v = (m instanceof VehicleMode ? m : from as VehicleMode).v, side = new THREE.Vector3(1, 0, 0).applyQuaternion(v.root.quaternion), eye = v.eye.getWorldPosition(new THREE.Vector3()), p = m === this.foot ? this.foot.pos : h; o.via = eye.clone().addScaledVector(side, Math.sign(side.dot(p.clone().sub(eye)) || 1) * 1.3).setY(eye.y + 0.45); } // over the door sill, not through the bonnet
    o.done = () => { this.busy = false; this.ui.fade = this.ui.vignette = 0; if (m === M) M.shell(true); else if (from === M) { M.model.setHatch(this.orbit.peaceful || !M.booted ? 1 : 0); M.setFog(1); } done?.(); };
    this.ui.fadeTarget = 0; this.ui.fadeSpeed = 8; this.glide.start(o);
  }
  /** cut to black, switch, fade in */
  cut(m: Mode, mid?: () => void) { if (this.busy) return; this.busy = true; this.ui.fadeTarget = 1; this.ui.fadeSpeed = 5; this.mission.after(0.28, () => { this.set(m); mid?.(); this.mission.modeChanged(G.mode); this.ui.fadeTarget = 0; this.ui.fadeSpeed = 2.5; this.busy = false; }); }
  /** `walk`: the player is standing there and climbs in, instead of a chapter start */
  boardMech(hot: boolean, walk = false) { this.mission.boarded(); if (hot) { this.mech.booted = true; this.mech.body.hp = Math.max(this.mech.body.hp, 1400); this.mech.dead = false; if (walk) return this.to(this.mech, undefined, () => this.mech.arm()); this.set(this.mech); this.mech.arm(); this.mission.modeChanged('mech'); this.ui.fade = 1; } else this.to(this.mech); }
  leaveVehicle() { const v = (this.mode as VehicleMode).v, p = v.exitPoint(new THREE.Vector3()), y = v.yaw; G.audio.play('car_door'); this.to(this.foot, () => this.foot.teleport(p, this.glide.active ? this.viewYaw : y)); }
  restart(s: Chapter) {
    this.glide.cancel(); this.busy = false; this.dead = false; this.ui.fade = 1; this.ui.fadeTarget = 0; this.ui.fadeSpeed = 1.2; (G.combat as Combat).clear(); if (this.mode !== this.foot) this.set(this.foot);
    this.audio.hush(); this.traps.reset(); this.mech.script = null; this.orbit.reset(); this.weapons.clearCrates(); G.world.reset(); this.hangar.reset(); for (const [x, z] of [[20, 178], [32.4, 122], [20, 100], [12, -318]]) this.weapons.spawnCrate(new THREE.Vector3(x, 0, z)); this.placeVehicles(); this.mech.park(HERO_MECH, Math.PI, true); this.weapons.reset(); this.mission.start(s);
  }
  private die() { if (this.dead) return; this.dead = true; this.mission.onDeath(); this.ui.fadeTarget = 1; this.ui.fadeSpeed = 0.5; const to = this.here; this.mission.after(3.6, () => this.restart(to)); }
  /** controls overview, held up in front of the player; the game waits until it is dismissed. The audio engine keeps running: a headset may not wake it again */
  showControls() { this.ui.toggleMenu(false); this.ui.card(true); }
  begin(s: Chapter = 'foot') { document.body.classList.add('play'); this.audio.resume(); this.running = true; this.restart(s); }

  /** start screen: a slow circle around the city, above every roof on the way, looking in at the skyline */
  titleCam(a: number) { G.camera.position.set(0, 0, 0); G.rig.root.position.set(Math.sin(a) * 215, 48, Math.cos(a) * 215); G.rig.root.updateMatrixWorld(); G.camera.quaternion.setFromEuler(new THREE.Euler(-0.1, a + 0.2, 0, 'YXZ')); }
  /** tests: hold the circle at this angle */ titleAt: number | null = null;
  frame(fixed?: number) {
    const now = performance.now(), raw = (now - this.last) / 1000; this.last = now; let dt = fixed ?? Math.min(raw, 0.05); this.fps += (1 / Math.max(raw, 0.001) - this.fps) * 0.05; const I = G.input as Input, paused = this.ui.menuOpen || this.ui.cardOpen || this.away || !this.running; const udt = dt; dt *= this.timeScale; G.dt = dt; if (!paused) G.time += dt;
    I.mute = this.glide.active && !paused; I.update(dt); Seat.track(udt); updateHead(); if (this.recal > 0 && --this.recal === 0) { Seat.calibrate(); if (this.mode === this.foot) { const p = this.foot.pos.clone(); this.foot.enter(); this.foot.teleport(p, G.rig.deskYaw); } }
    if (paused) { if (!this.running) this.titleCam(this.titleAt ?? now * 0.00003 + 0.6); this.ui.update(udt); }
    else {
      this.foot.aiming = this.weapons.busy; this.weapons.run = this.foot.vel.lengthSq() > 9 ? this.foot.run : 0; this.foot.indoors = this.mission.step === 'lift' || this.mission.step === 'hangar' && this.foot.pos.z < -331 || this.orbit.peaceful;
      this.foot.blockJump = !!this.ui.active; this.mode.update(dt); if (this.glide.active) { this.ui.vignette = 0.85; this.glide.update(dt); }
      if (this.shake > 0.002) { const k = this.shake * (I.vr ? 0.12 : 0.5) * G.rig.scale; G.rig.root.position.x += (Math.random() - 0.5) * k; G.rig.root.position.y += (Math.random() - 0.5) * k; G.rig.root.updateMatrixWorld(); this.shake *= Math.exp(-7 * dt); }
      I.refresh(); updateHead();
      if (this.mode !== this.mech) this.mech.idle(dt); const sp = this.orbit.inSpace; if (!sp) { if (this.mode !== this.carM) this.car.update(dt); if (this.mode !== this.heliM) this.heli.update(dt); }
      const foot = this.mode === this.foot; this.weapons.setActive(foot && !this.glide.active && !this.orbit.peaceful && !this.foot.climbing && this.foot.body.alive); this.weapons.update(dt); this.ui.showStatus(foot ? !this.orbit.peaceful && !this.glide.active : this.mode === this.mech && this.mech.view !== 'cockpit' && this.mech.control); if (foot) this.ui.status(`${this.weapons.current === 'rifle' ? 'RIFLE' : 'LAUNCHER'}  ${this.weapons.ammo}   GREN ${this.weapons.grenades}`, [['HEALTH', this.foot.body.hp / 100, '#5affa0']]); this.ui.health = foot ? this.foot.body.hp / 100 : 1;
      this.car.root.visible = !sp && (this.mode === this.carM || this.car.root.position.distanceTo(G.rig.headPos) < 240); this.heli.root.visible = !sp && (this.mode === this.heliM || this.heli.root.position.distanceTo(G.rig.headPos) < 260);
      this.enemies.attend = this.orbit.peaceful; this.enemies.update(dt); this.mission.update(dt); this.traps.update(dt, this.mission.step === 'foot' || this.mission.step === 'car'); if (!sp) this.hangar.update(dt);
      if (!this.busy && this.mode instanceof VehicleMode && this.mode.want) { this.mode.want = false; this.leaveVehicle(); }
      if (!this.busy && this.mode === this.mech && this.mech.wantExit) { this.mech.wantExit = false; G.audio.play('eject'); G.audio.voice('eject'); const p = new THREE.Vector3(0, 0, -8).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.mech.yaw).add(this.mech.pos); G.world.resolve(p, 0.6, 1.8); p.y = G.world.floorHeight(p.x, p.z, this.mech.pos.y + 6); const y = this.mech.yaw; this.to(this.foot, () => this.foot.teleport(p, this.glide.active ? this.viewYaw : y + Math.PI)); }
      G.world.update(dt); G.combat.update(dt); this.ui.update(dt);
      this.blobs.update(!sp && (I.vr || !this.e.renderer.shadowMap.enabled), [this.mech.body, this.car.body, this.heli.body]);
    }
    this.hands.group.visible = this.running && !(this.mode === this.mech && this.mech.view !== 'cockpit') && (I.vr || this.mode === this.foot) && !(this.glide.active && G.rig.scale > 1.05); this.hands.update(dt); G.audio.update(dt); G.fx.update(paused ? 0 : dt);
    const sun = this.e.sun, h = G.rig.headPos; sun.target.position.set(Math.round(h.x / 4) * 4, this.orbit?.inSpace ? Math.round(h.y / 4) * 4 : 0, Math.round(h.z / 4) * 4); sun.position.copy(sun.target.position).addScaledVector(G.sunDir, 260); if (this.e.renderer.shadowMap.enabled) sun.castShadow = !I.vr;
    this.e.renderer.render(this.e.scene, this.e.camera); I.endFrame(); const w = window as any; w.frameNo = (w.frameNo ?? 0) + 1; w.info = { ...this.e.renderer.info.render, fps: Math.round(this.fps), mode: G.mode, step: this.mission.step };
    // adaptive foveation/res is fixed in WebXR; drop particles if we cannot hold frame rate
    if (I.vr && raw > 1 / 55) { if (++this.slow > 240) { G.quality.particles = Math.max(0.3, G.quality.particles * 0.8); this.slow = 0; } } else this.slow = Math.max(0, this.slow - 1);
  }
}
export type { ModeName };

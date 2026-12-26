import * as THREE from 'three';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { toonVC } from '../core/materials';
import { clamp, damp, lerp } from '../core/rng';
import type { Collider, Interactable } from '../core/types';
import { GRIP_OFFSET, HandsView, handAnchors, handWorld } from './Hands';
import { LAUNCHER, RIFLE, crateGeometry, grenadeGeometry, launcherGeometry, rifleGeometry } from './gunModels';

const MAG = 40, ROCKETS = 4, NADES = 3, RELOAD = 1.4, ROCKET_RELOAD = 1.5, MAXC = 12, NCASE = 14;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const a = V(), b = V(), c = V(), d = V(), q = Q(), q2 = Q(), m4 = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), FWD = new THREE.Vector3(0, 0, -1);
const smooth = (x: number, e0: number, e1: number) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

interface Gun { root: THREE.Group; bones: THREE.Bone[]; at: typeof RIFLE }
interface Crate { pos: THREE.Vector3; ready: number; it: Interactable; col: Collider; yaw: number }

export class FootWeapons {
  group = new THREE.Group();
  active = false;
  current: 'rifle' | 'launcher' = 'rifle';
  /** rounds in the rifle magazine (reserve is unlimited) */
  ammo = MAG; rockets = ROCKETS; grenades = NADES;
  reloading = false; shotsFired = 0;
  /** desktop 3D crosshair; turn off if the HUD draws one */
  crosshair = true;
  /** set true while the left hand is busy (climbing, ladders): no grenades */
  suppressGrab = false;
  /** 0..1 aim-down-sight amount (desktop) */
  ads = 0; steady = false;
  /** shooting, aiming down the sight or holding the rifle with both hands: too busy to run */
  get busy() { return this.active && (this.ads > 0.25 || this.steady || this.dryT > 0 || G.input.held('triggerR') || this.armed); }
  /** 0..1 running with the gun lowered (desktop pose) */ run = 0;
  onResupply: (() => void)[] = [];

  private guns: Record<'rifle' | 'launcher', Gun>;
  private lens: THREE.Mesh; private panel: THREE.Mesh; private cv = document.createElement('canvas'); private tex: THREE.CanvasTexture; private shown = '';
  private laser: THREE.Mesh; private dot: THREE.Mesh; private cross: THREE.Mesh; private nade: THREE.Mesh;
  private casings: THREE.InstancedMesh; private cs = Array.from({ length: NCASE }, () => ({ p: V(), v: V(), r: Math.random() * 6, t: 0 })); private ci = 0;
  private crateMesh: THREE.InstancedMesh; private crates: Crate[] = [];
  private cool = 0; private relT = 0; private relLen = RELOAD; private kick = 0; private heat = 0; private dryT = 0; private equip = 0;
  private gp = V(); private gq = Q(); private aimO = V(); private aimD = V(); private aimPt = V(); private dist = 30; private distT = 30; private tick = 0;
  private sway = new THREE.Vector2(); private lastRoot = V(); private walk = 0; private walkPh = 0; private fov = 0;
  private hold = 0; private armed = false; private throwT = -1; private hv = Array.from({ length: 5 }, V); private hi = 0; private magOut = false;

  constructor() {
    this.group.name = 'footweapons'; G.scene.add(this.group);
    const gun = (geo: THREE.BufferGeometry, at: any): Gun => {
      const bones = [0, 1, 2, 3].map(() => new THREE.Bone()); bones[0].add(bones[1], bones[2], bones[3]);
      const mesh = new THREE.SkinnedMesh(geo, toonVC()); mesh.frustumCulled = false; mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones));
      const root = new THREE.Group(); root.add(mesh); this.group.add(root); return { root, bones, at };
    };
    this.guns = { rifle: gun(rifleGeometry(), RIFLE), launcher: gun(launcherGeometry(), LAUNCHER) };
    // collimated reticle: drawn where the eye ray is parallel to the bore, so it stays on target when the head moves
    this.lens = new THREE.Mesh(new THREE.PlaneGeometry(0.049, 0.047), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vD; varying vec2 vU; void main(){ vec3 e=(inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz; vD=position-e; vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vD; varying vec2 vU; void main(){ vec2 p=vD.xy/max(1e-4,-vD.z); float r=length(p), w=fwidth(r)*0.9;
        float dotA=1.-smoothstep(.0028-w,.0028+w,r); float ring=1.-smoothstep(.0011,.0011+w*1.4,abs(r-.021));
        float gap=step(.35,abs(fract(atan(p.y,p.x)/1.5707963+.5)-.5)*2.); ring*=gap; float halo=exp(-r*r*9000.)*.35;
        float k=clamp(dotA+ring*.85+halo,0.,1.); vec2 e=abs(vU-.5)*2.; float edge=smoothstep(.8,1.,max(e.x,e.y));
        vec3 glass=mix(vec3(.25,.75,.8),vec3(.6,.9,1.),vU.y); gl_FragColor=vec4(mix(glass,vec3(1.,.16+.5*dotA*step(r,.0012),.1),k), max(k,.07+.16*edge)); }`,
    }));
    this.lens.renderOrder = 5;
    this.cv.width = 128; this.cv.height = 64; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter;
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.024), new THREE.MeshBasicMaterial({ map: this.tex, fog: false }));
    const lg = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5), n = lg.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col[i * 3] = lg.attributes.position.getZ(i) < -0.5 ? 0.06 : 0.55; lg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const add = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false };
    this.laser = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ ...add, vertexColors: true, opacity: 0.5 }));
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ ...add, color: 0xff3a28 }));
    const cg = new GB(); for (const [x, y, w, h] of [[-0.014, 0, 0.012, 0.0018], [0.014, 0, 0.012, 0.0018], [0, -0.014, 0.0018, 0.012], [0, 0.014, 0.0018, 0.012]]) { cg.box(w + 0.0016, h + 0.0016, 0.0001, 0x10202c, [x, y, -0.0005]); cg.box(w, h, 0.0001, 0xffffff, [x, y, 0]); }
    cg.box(0.0022, 0.0022, 0.0001, 0xff5040);
    this.cross = new THREE.Mesh(cg.build(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, fog: false })); this.cross.renderOrder = 999;
    this.nade = new THREE.Mesh(grenadeGeometry(), toonVC());
    this.casings = new THREE.InstancedMesh(new GB().cyl(0.0055, 0.006, 0.034, 0xe0a53a, [0, 0, 0], [Math.PI / 2, 0, 0], 6).build(), toonVC(), NCASE); this.casings.count = 0;
    this.group.add(this.lens, this.panel, this.laser, this.dot, this.cross, this.nade, this.casings);
    this.group.traverse(o => { o.frustumCulled = false; }); this.group.visible = false;
    this.crateMesh = new THREE.InstancedMesh(crateGeometry(), toonVC(), MAXC); this.crateMesh.count = 0; this.crateMesh.frustumCulled = false; this.crateMesh.castShadow = true; G.scene.add(this.crateMesh);
    this.nade.visible = false;
  }

  setActive(on: boolean) {
    if (on === this.active) return; this.active = on; this.group.visible = on; this.equip = 0; this.hold = 0; this.armed = false; this.throwT = -1; this.nade.visible = false;
    if (on) this.lastRoot.copy(G.rig.root.position); else { this.ads = 0; this.zoom(); for (const h of handAnchors) h.on = false; this.pose('free', 'free'); HandsView.current?.place(); }
  }
  reset() { this.ammo = MAG; this.rockets = ROCKETS; this.grenades = NADES; this.current = 'rifle'; this.reloading = false; this.relT = 0; this.cool = this.heat = this.kick = 0; this.shotsFired = 0; for (const k of this.crates) k.ready = 0; this.syncCrates(); }
  /** remove all resupply crates */
  clearCrates() { for (const k of this.crates) { const i = G.interactables.indexOf(k.it); if (i >= 0) G.interactables.splice(i, 1); const j = G.world.colliders.indexOf(k.col); if (j >= 0) G.world.colliders.splice(j, 1); } this.crates.length = 0; this.syncCrates(); }
  resupply() { this.rockets = ROCKETS; this.grenades = NADES; this.ammo = MAG; this.reloading = false; this.relT = 0; G.audio.play('pickup'); G.input.haptic(2, 0.5, 80); for (const f of this.onResupply) f(); }
  spawnCrate(pos: THREE.Vector3): Interactable {
    if (this.crates.length >= MAXC) return this.crates[0].it;
    const p = pos.clone(), k = { pos: p, ready: 0, yaw: (this.crates.length * 1.7) % 0.8 - 0.4 } as Crate;
    k.it = { pos: () => p, radius: 2.2, label: 'RESUPPLY', mode: 'use', enabled: () => this.active && G.time >= k.ready, onUse: () => { this.resupply(); k.ready = G.time + 25; this.syncCrates(); } };
    k.col = G.world.addCollider(a.set(p.x - 0.55, p.y, p.z - 0.4), b.set(p.x + 0.55, p.y + 0.7, p.z + 0.4), 'crate');
    this.crates.push(k); G.interactables.push(k.it); this.syncCrates(); return k.it;
  }
  private syncCrates() {
    const m = this.crateMesh; m.count = this.crates.length; m.visible = m.count > 0;
    this.crates.forEach((k, i) => { m.setMatrixAt(i, m4.compose(k.pos, q.setFromAxisAngle(a.set(0, 1, 0), k.yaw), ONE)); const e = G.time >= k.ready ? 1 : 0.4; m.setColorAt(i, _c.setRGB(e, e, e)); });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  private pose(l: 'free' | 'gun' | 'grab', r: 'free' | 'gun' | 'grab') { HandsView.current?.setPose(0, l); HandsView.current?.setPose(1, r); }
  private zoom() {
    if (G.input.vr) return; const cam = G.camera; if (this.ads < 0.001) { if (this.fov) { cam.fov = this.fov; cam.updateProjectionMatrix(); this.fov = 0; } return; }
    if (!this.fov) this.fov = cam.fov; const f = lerp(this.fov, 50, this.ads); if (Math.abs(f - cam.fov) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
  }

  update(dt: number) {
    if (++this.tick % 30 === 0 && this.crates.length) this.syncCrates();
    if (!this.active) return;
    const inp = G.input, vr = inp.vr, sc = G.rig.scale;
    this.cool -= dt; this.dryT -= dt; this.heat = Math.max(0, this.heat - dt * 3.2); this.kick *= Math.exp(-14 * dt); this.equip = Math.min(1, this.equip + dt * 3.4);
    if (inp.pressed('b') && !this.armed) this.select(this.current === 'rifle' ? 'launcher' : 'rifle');
    const rifle = this.current === 'rifle', gun = this.guns[this.current], at = gun.at;
    if (rifle && inp.pressed('x') && this.ammo < MAG) this.startReload();

    if (vr) this.poseVR(at); else this.poseDesk(dt, at);
    // ---- aim ray: along the sight axis (VR) or the camera (desktop)
    if (vr) { this.aimD.copy(FWD).applyQuaternion(this.gq); this.aimO.copy(at.sight).multiplyScalar(sc).applyQuaternion(this.gq).add(this.gp); }
    if (this.tick % 3 === 0) { const h = G.combat.rayTarget(this.aimO, this.aimD, 300, 'ally', 0.02), w = G.world.raycast(this.aimO, this.aimD, h ? h.t : 300); this.distT = w ? w.t : h ? h.t : 300; }
    this.dist += (this.distT - this.dist) * (vr ? 1 : damp(25, dt));
    this.aimPt.copy(this.aimO).addScaledVector(this.aimD, Math.max(1.5, this.dist));

    // ---- trigger
    const busy = this.reloading || this.equip < 0.8 || (!vr && this.throwT >= 0);
    if (rifle) {
      if (inp.held('triggerR') && !busy) {
        if (this.ammo > 0) { let guard = 3; while (this.cool <= 0 && this.ammo > 0 && guard--) { this.shoot(at); this.cool = Math.max(this.cool, -0.05) + 0.1; } }
        else if (inp.pressed('triggerR')) { G.audio.play('rifle_empty', { pos: this.gp }); this.startReload(); }
        else if (this.dryT <= 0 && this.cool <= 0) this.startReload();
      }
    } else if (inp.pressed('triggerR') && !busy && this.cool <= 0) { if (this.rockets > 0) this.shootRocket(at); else G.audio.play('rifle_empty', { pos: this.gp }); }
    if (this.reloading) this.stepReload(dt);

    // ---- place model
    const o = gun.root; for (const k of ['rifle', 'launcher'] as const) this.guns[k].root.visible = k === this.current;
    const kz = this.kick * (rifle ? 0.026 : 0.09), kp = this.kick * (rifle ? 0.035 : 0.12) * (this.steady || this.ads > 0.5 ? 0.55 : 1), R = this.reloading && rifle ? smooth(this.relT, 0, 0.18) * (1 - smooth(this.relT, 1.15, 1.4)) : 0;
    o.quaternion.copy(this.gq).multiply(q.setFromEuler(_e.set(kp + (vr ? 0 : R * 0.3), 0, vr ? 0 : R * -0.42)));
    o.position.copy(this.gp).add(a.set(0, 0, kz).multiplyScalar(sc).applyQuaternion(this.gq)); o.scale.setScalar(sc); o.updateMatrixWorld(true);
    gun.bones[3].position.z = inp.value('triggerR') * 0.008;
    this.attach(this.lens, at.sight, 0, o); this.attach(this.panel, at.panel, -0.5, o); this.drawPanel();
    this.placeHands(dt, at, o, vr); this.doGrenade(dt, vr);
    // ---- laser + crosshair
    a.copy(rifle ? _las : at.sight).applyMatrix4(o.matrixWorld);
    this.laser.visible = vr && !this.reloading; this.dot.visible = !this.reloading && this.dist < 299 && (vr || this.ads < 0.5);
    if (this.laser.visible) { this.laser.position.copy(a); this.laser.quaternion.setFromUnitVectors(FWD, b.copy(this.aimPt).sub(a).normalize()); this.laser.scale.set(0.0011 * sc, 0.0011 * sc, Math.min(this.dist, 14)); }
    this.dot.position.copy(this.aimPt).addScaledVector(this.aimD, -0.03); this.dot.scale.setScalar(clamp(this.dist * 0.0018, 0.006, 0.12) * (vr ? 1 : 0.7));
    this.cross.visible = !vr && this.crosshair && this.ads < 0.6 && !this.reloading;
    if (this.cross.visible) { this.cross.position.copy(this.aimO).addScaledVector(this.aimD, 0.8); this.cross.quaternion.copy(q2.copy(_cq)); this.cross.scale.setScalar(1 + this.heat * 0.5 + this.walk * 0.25); }
    this.stepCasings(dt);
    HandsView.current?.place();
  }

  private select(w: 'rifle' | 'launcher') { this.current = w; this.reloading = false; this.relT = 0; this.equip = 0; this.guns.rifle.bones[1].position.set(0, 0, 0); this.guns.rifle.bones[1].scale.setScalar(1); if (w === 'launcher' && this.rockets > 0) { this.guns.launcher.bones[1].position.set(0, 0, 0); this.guns.launcher.bones[1].scale.setScalar(1); } G.audio.play('switch', { pos: this.gp }); G.input.haptic(1, 0.3, 40); }

  private poseVR(at: typeof RIFLE) {
    const sc = G.rig.scale; this.ads = 0; handWorld(1, this.gp, this.gq); this.gp.add(a.copy(GRIP_OFFSET).multiplyScalar(sc).applyQuaternion(this.gq));
    // two-hand steady: once the left grip closes near the foregrip the bore follows the line between both hands
    handWorld(0, b, q2); b.add(c.copy(GRIP_OFFSET).multiplyScalar(sc).applyQuaternion(q2));
    a.copy(at.fore).multiplyScalar(sc).applyQuaternion(this.gq).add(this.gp);
    const near = a.distanceTo(b) / sc, g = G.input.held('gripL');
    if (g && G.input.pressed('gripL') && near < 0.2 && G.input.hands[0].active) { this.steady = true; G.input.haptic(0, 0.4, 40); G.audio.play('switch', { pos: b, volume: 0.4 }); }
    if (!g || near > 0.45) this.steady = false;
    if (this.steady) { d.copy(at.fore).applyQuaternion(this.gq).normalize(); c.copy(b).sub(this.gp).normalize(); this.gq.premultiply(q.setFromUnitVectors(d, c)); }
    // draw from below when switching
    if (this.equip < 1) this.gq.multiply(q.setFromEuler(_e.set(-0.9 * (1 - smooth(this.equip, 0, 1)), 0, 0)));
  }

  private poseDesk(dt: number, at: typeof RIFLE) {
    const cam = G.camera, inp = G.input; cam.updateWorldMatrix(true, false); cam.matrixWorld.decompose(this.aimO, _cq, a); this.aimD.copy(FWD).applyQuaternion(_cq); this.steady = false;
    const want = inp.held('triggerL') && !this.reloading && this.throwT < 0 ? 1 : 0; this.ads += (want - this.ads) * damp(16, dt); if (!want && this.ads < 0.002) this.ads = 0; this.zoom();
    // sway + bob
    const root = G.rig.root.position, sp = Math.min(8, Math.hypot(root.x - this.lastRoot.x, root.z - this.lastRoot.z) / Math.max(dt, 1e-3)); this.lastRoot.copy(root);
    this.walk += (clamp(sp / 5, 0, 1.3) - this.walk) * damp(8, dt); this.walkPh += dt * (3 + sp * 1.7);
    this.sway.x += (clamp(-inp.mouse.x / Math.max(dt, 1e-3) * 0.012, -0.05, 0.05) - this.sway.x) * damp(10, dt); this.sway.y += (clamp(inp.mouse.y / Math.max(dt, 1e-3) * 0.012, -0.05, 0.05) - this.sway.y) * damp(10, dt);
    const L = this.current === 'launcher', A = smooth(this.ads, 0, 1), H = 1 - A, eq = 1 - smooth(this.equip, 0, 1), th = this.throwT >= 0 ? 1 : 0, br = Math.sin(G.time * 1.6) * 0.0016;
    const w = this.walk * H;
    a.set(L ? 0.17 : 0.155, L ? -0.255 : -0.215, L ? -0.42 : -0.36).lerp(b.copy(at.sight).negate().add(_adsOff), A);
    a.x += Math.cos(this.walkPh) * 0.011 * w + this.sway.x * (0.35 * H + 0.06); a.y += -Math.abs(Math.sin(this.walkPh)) * 0.013 * w + br * H + this.sway.y * (0.35 * H + 0.06) - eq * 0.3 - th * 0.05;
    // hug the body when standing against a wall
    a.z += clamp(0.95 - this.dist, 0, 0.35) * H;
    this.gp.copy(a).applyQuaternion(_cq).add(this.aimO);
    // converge the bore on the point under the crosshair
    a.copy(this.aimO).addScaledVector(this.aimD, Math.max(5, this.dist)); b.copy(at.sight).applyQuaternion(_cq).add(this.gp);
    m4.lookAt(b, a, c.set(0, 1, 0).applyQuaternion(_cq)); this.gq.setFromRotationMatrix(m4);
    const rn = this.run * H * (1 - th); if (rn > 0.01) { this.gp.add(c.set(-0.03, -0.055, 0.05).multiplyScalar(rn).applyQuaternion(_cq)); } this.gq.multiply(q.setFromEuler(_e.set(-rn * 0.3 - eq * 1.0 + this.sway.y * H - th * 0.25, this.sway.x * H + rn * 0.55, (0.05 + rn * 0.22 + this.sway.x * 0.8) * H)));
  }

  private muzzle(at: typeof RIFLE) { return a.copy(at.muzzle).multiplyScalar(G.rig.scale).applyQuaternion(this.gq).add(this.gp); }
  /** origin + direction towards the aimed point; falls back to the eye line when the barrel pokes through a wall */
  private shotLine(at: typeof RIFLE, spread: number) {
    this.muzzle(at); b.copy(a).sub(G.rig.headPos); const l = b.length(); if (l > 0.05 && G.world.raycast(G.rig.headPos, b.divideScalar(l), l)) a.copy(this.aimO);
    b.copy(this.aimPt).sub(a); if (b.dot(this.aimD) < 0.3) b.copy(this.aimD); b.normalize();
    const r = Math.sqrt(Math.random()) * spread, t = Math.random() * 6.283; c.set(Math.cos(t) * r, Math.sin(t) * r, 0).applyQuaternion(this.gq); b.add(c).normalize();
  }
  private shoot(at: typeof RIFLE) {
    this.ammo--; this.shotsFired++; const vr = G.input.vr;
    this.shotLine(at, vr ? (this.steady ? 0.002 : 0.005) + this.heat * (this.steady ? 0.002 : 0.006) : lerp(0.009 + this.heat * 0.012 + this.walk * 0.008, 0.0015 + this.heat * 0.002, this.ads));
    G.combat.fire({ origin: a, dir: b, speed: 220, damage: 10, team: 'ally', kind: 'bullet', size: 0.05, source: G.combat.player, life: 2.5 });
    G.fx.muzzle(this.muzzle(at), this.aimD, 0.2, 0xffc060); G.audio.play('rifle', { pos: a, size: 14, rate: 0.96 + Math.random() * 0.08 });
    this.heat = Math.min(1, this.heat + 0.2); this.kick = Math.min(1.5, this.kick + 0.75); this.dryT = 0.25; G.input.haptic(1, 0.55, 35); if (this.steady) G.input.haptic(0, 0.3, 30);
    const k = this.cs[this.ci = (this.ci + 1) % NCASE]; k.t = 1.6; k.p.copy(at.eject).applyQuaternion(this.gq).add(this.gp); k.v.set(1.7 + Math.random() * 0.7, 1.5 + Math.random() * 0.6, 0.3 + Math.random() * 0.5).applyQuaternion(this.gq);
    this.guns.rifle.bones[2].position.z = 0.045; if (this.ammo === 0) G.audio.play('beep', { pos: this.gp, volume: 0.4 });
  }
  private shootRocket(at: typeof RIFLE) {
    this.rockets--; this.shotLine(at, 0.001);
    G.combat.fire({ origin: a, dir: b, speed: 60, damage: 150, splash: 6, team: 'ally', kind: 'rocket', size: 0.12, source: G.combat.player, life: 8 });
    this.muzzle(at); G.fx.muzzle(a, this.aimD, 0.6, 0xffa050); d.set(0, 0.115, 0.6).applyQuaternion(this.gq).add(this.gp); c.copy(this.aimD).negate();
    G.fx.muzzle(d, c, 0.9, 0xffb070); G.fx.dust(d.addScaledVector(c, 0.8), 0.8, 5); G.audio.play('missile_launch', { pos: a, size: 20 }); G.shake(0.05); G.input.haptic(2, 1, 160);
    this.kick = 1.6; this.cool = 0.4; this.guns.launcher.bones[1].scale.setScalar(0.0001);
    if (this.rockets > 0) { this.reloading = true; this.relT = 0; this.relLen = ROCKET_RELOAD; }
  }
  private startReload() { if (this.reloading) return; this.reloading = true; this.relT = 0; this.relLen = RELOAD; this.magOut = false; G.audio.play('reload', { pos: this.gp }); G.input.haptic(1, 0.3, 40); }
  private stepReload(dt: number) {
    const t = (this.relT += dt), g = this.guns[this.current].bones;
    if (this.current === 'rifle') {
      const m = g[1], out = smooth(t, 0.14, 0.42), inn = smooth(t, 0.6, 0.9), gone = t > 0.42 && t < 0.58;
      m.position.set(0, -0.34 * (t < 0.5 ? out * out : 1 - inn), t < 0.5 ? 0.02 * out : 0.05 * (1 - inn)); m.rotation.x = t < 0.5 ? 0.5 * out : -0.3 * (1 - inn); m.scale.setScalar(gone ? 0.0001 : 1);
      if (!this.magOut && t > 0.9) { this.magOut = true; G.input.haptic(1, 0.7, 40); this.kick = 0.4; }
      g[2].position.z = 0.055 * smooth(t, 1.0, 1.14) * (1 - smooth(t, 1.17, 1.24));
      if (t >= RELOAD) { this.ammo = MAG; this.reloading = false; m.position.set(0, 0, 0); m.rotation.x = 0; m.scale.setScalar(1); }
    } else {
      const k = smooth(t, 0.6, 1.2); g[1].scale.setScalar(t > 0.55 ? 1 : 0.0001); g[1].position.set(0.02 * (1 - k), -0.05 * (1 - k), -0.26 * (1 - k));
      if (!this.magOut && t > 1.2) { this.magOut = true; G.audio.play('clamp_release', { pos: this.gp, volume: 0.5 }); G.input.haptic(1, 0.6, 50); }
      if (t >= this.relLen) { this.reloading = false; this.magOut = false; g[1].position.set(0, 0, 0); }
    }
  }

  private attach(m: THREE.Object3D, at: THREE.Vector3, rx: number, gun: THREE.Object3D) { m.position.copy(at).applyMatrix4(gun.matrixWorld); m.quaternion.copy(gun.quaternion).multiply(q.setFromAxisAngle(_x, rx)); m.scale.copy(gun.scale); }
  private drawPanel() {
    const rifle = this.current === 'rifle', n = rifle ? this.ammo : this.rockets, max = rifle ? MAG : ROCKETS, blink = this.reloading ? (G.time * 6 | 0) % 2 : 0, key = `${this.current}${n}${this.reloading}${blink}${this.grenades}`; if (key === this.shown) return; this.shown = key;
    const x = this.cv.getContext('2d')!, low = n <= max * 0.25, col = low ? '#ff5a3c' : rifle ? '#6ff0ff' : '#ffc05a'; x.fillStyle = '#04121a'; x.fillRect(0, 0, 128, 64); x.fillStyle = col; x.textBaseline = 'middle'; x.textAlign = 'left';
    if (this.reloading) { if (blink) { x.font = 'bold 27px monospace'; x.fillText('RELOAD', 14, 28); } } else { x.font = 'bold 52px monospace'; x.fillText(rifle ? String(n).padStart(2, '0') : 'R' + n, 8, 28); }
    x.fillStyle = '#7dff8a'; if (!this.reloading) for (let i = 0; i < this.grenades; i++) x.fillRect(86 + i * 12, 10, 8, 14);
    x.fillStyle = col; const N = rifle ? 10 : 4, w = 112 / N; for (let i = 0; i < N; i++) { x.globalAlpha = i < Math.ceil(n / max * N) ? 1 : 0.2; x.fillRect(8 + i * w, 54, w - 3, 6); } x.globalAlpha = 1; this.tex.needsUpdate = true;
  }

  private placeHands(dt: number, at: typeof RIFLE, gun: THREE.Object3D, vr: boolean) {
    const R = handAnchors[1], L = handAnchors[0]; R.on = true; R.pos.set(0, -0.002, 0.004).applyMatrix4(gun.matrixWorld); R.quat.copy(gun.quaternion).multiply(q.setFromEuler(_e.set(0.28, vr ? 0 : 0.12, 0)));
    if (!this.reloading) this.guns.rifle.bones[2].position.z *= Math.exp(-40 * dt);
    let left: 'free' | 'gun' | 'grab' = 'free';
    if (vr) { L.on = this.steady; if (this.steady) { L.pos.copy(at.fore).applyMatrix4(gun.matrixWorld); L.quat.copy(gun.quaternion).multiply(q.setFromEuler(_e.set(0.25, -0.25, 0))); left = 'grab'; } }
    else if (this.throwT < 0) {
      L.on = true; left = 'grab'; b.copy(at.fore); let yaw = -0.62, pit = 0.5;
      if (this.reloading && this.current === 'rifle') {
        const t = this.relT, toMag = smooth(t, 0.02, 0.14) * (1 - smooth(t, 0.92, 1.02)), toBolt = smooth(t, 0.92, 1.02) * (1 - smooth(t, 1.24, 1.38));
        c.copy(at.mag).add(this.guns.rifle.bones[1].position); c.y -= 0.03; b.lerp(c, toMag); c.set(-0.05, 0.03, -0.17 + this.guns.rifle.bones[2].position.z); b.lerp(c, toBolt);
      } else if (this.reloading) { const t = this.relT, k = smooth(t, 0.05, 0.4) * (1 - smooth(t, 1.2, 1.45)); c.set(-0.12, -0.42, -0.15); b.lerp(c, k); }
      L.pos.copy(b).applyMatrix4(gun.matrixWorld); L.quat.copy(gun.quaternion).multiply(q.setFromEuler(_e.set(pit, yaw, 0, 'YXZ')));
    }
    this.pose(this.armed || this.throwT >= 0 ? (this.throwT > 0.26 ? 'free' : 'grab') : left, 'gun'); _e.order = 'XYZ';
  }

  private doGrenade(dt: number, vr: boolean) {
    const inp = G.input, n = this.nade;
    if (vr) {
      const h = inp.hands[0]; this.hv[this.hi = (this.hi + 1) % 5].copy(h.vel);
      if (inp.pressed('gripL') && !this.steady && !this.suppressGrab && !this.nearLadder() && this.grenades > 0 && h.active) { this.armed = true; this.hold = 0; inp.haptic(0, 0.3, 30); G.audio.play('switch', { pos: h.pos, volume: 0.5 }); }
      if (!this.armed) { n.visible = false; return; }
      this.hold += dt; handWorld(0, a, q2); a.add(b.copy(GRIP_OFFSET).multiplyScalar(G.rig.scale).applyQuaternion(q2)); n.visible = true; n.position.copy(a); n.quaternion.copy(q2); n.scale.setScalar(G.rig.scale * smooth(this.hold, 0, 0.18));
      if (!inp.held('gripL')) {
        this.armed = false; n.visible = false; b.copy(this.hv[0]); for (const v of this.hv) if (v.lengthSq() > b.lengthSq()) b.copy(v); const s = b.length() * 1.6;
        if (s > 1.4 && this.hold > 0.12) { this.launch(a, b.normalize(), Math.min(26, s)); inp.haptic(0, 0.5, 50); } // a still hand just puts it back
      }
    } else {
      if (inp.pressed('gripL') && this.throwT < 0 && this.grenades > 0 && !this.reloading && !this.suppressGrab) { this.throwT = 0; }
      if (this.throwT < 0) { n.visible = false; return; }
      const t0 = this.throwT, t = (this.throwT += dt), up = smooth(t, 0, 0.14), fw = smooth(t, 0.16, 0.3), dn = smooth(t, 0.36, 0.55);
      a.set(-0.26 + fw * 0.12, -0.42 + up * 0.32 + fw * 0.05 - dn * 0.4, -0.32 + up * 0.04 - fw * 0.38 + dn * 0.15).applyQuaternion(_cq).add(this.aimO);
      const L = handAnchors[0]; L.on = true; L.pos.copy(a); L.quat.copy(_cq).multiply(q.setFromEuler(_e.set(0.7 - fw * 0.9, -0.2, 0)));
      n.visible = t < 0.26; n.position.copy(a); n.quaternion.copy(L.quat); n.scale.setScalar(1);
      if (t0 < 0.26 && t >= 0.26) { b.copy(this.aimD); b.y += 0.2; this.launch(a, b.normalize(), 17); }
      if (t > 0.58) this.throwT = -1;
    }
  }
  private launch(p: THREE.Vector3, dir: THREE.Vector3, speed: number) { this.grenades--; G.combat.fire({ origin: p, dir, speed, damage: 60, splash: 5, gravity: 9.8, team: 'ally', kind: 'grenade', size: 0.06, source: G.combat.player, life: 5 }); G.audio.play('grenade_throw', { pos: p }); }
  private nearLadder() { handWorld(0, a, q2); for (const l of G.world.ladders) if (l.enabled && Math.hypot(a.x - l.x, a.z - l.z) < 0.8 && a.y > l.yBottom - 0.5 && a.y < l.yTop + 1.5) return true; return false; }

  private stepCasings(dt: number) {
    let n = 0; for (const k of this.cs) {
      if (k.t <= 0) continue; k.t -= dt; k.v.y -= 9.8 * dt; k.p.addScaledVector(k.v, dt); k.r += dt * 17;
      const f = G.rig.root.position.y + 0.01; if (k.p.y < f && k.v.y < 0) { k.p.y = f; k.v.y *= -0.35; k.v.x *= 0.5; k.v.z *= 0.5; }
      this.casings.setMatrixAt(n++, m4.compose(k.p, q.setFromEuler(_e.set(k.r, k.r * 0.6, 0)), ONE));
    }
    this.casings.count = n; this.casings.visible = n > 0; if (n) this.casings.instanceMatrix.needsUpdate = true;
  }
}
const _e = new THREE.Euler(), _x = new THREE.Vector3(1, 0, 0), _c = new THREE.Color(), _cq = new THREE.Quaternion(), _las = new THREE.Vector3(0.034, 0.075, -0.445), _adsOff = new THREE.Vector3(0, 0, -0.33);

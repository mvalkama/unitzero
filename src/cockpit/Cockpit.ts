import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { clamp, damp, lerp, rng, wrapPi } from '../core/rng';
import type { Hand, LoopHandle, Target } from '../core/types';
import { HudBatch, type Frame } from './HudBatch';

export interface CockpitState {
  hp: number; boost: number; heat: number; speed: number; altitude: number; km?: boolean; heading: number; pos: THREE.Vector3; weapon: 'rifle' | 'saber'; missiles: number;
  locks: { target: Target; progress: number; locked: boolean }[]; targets: Target[]; aimPoint: THREE.Vector3 | null; shield: boolean; warning: string | null; eyeWorld: THREE.Vector3;
}
type V3 = [number, number, number];
const R = 1.9, RH = 1.7, D = Math.PI / 180, TAU = Math.PI * 2;
/** boot timeline, seconds after both sticks are grabbed */
const T_TEXT = 3.3, SPREAD = 4.0, PANEL = .8, T_PULSE = T_TEXT + SPREAD + PANEL + .1, T_READY = T_PULSE + .85;
const SW: V3[] = [[-.42, -.34, -.5], [0, -.5, -.5], [.42, -.34, -.5]];
const HANDLE: V3 = [0, .27, -.56];
const STICK: V3[] = [[-.3, -.43, -.36], [.3, -.43, -.36]];
const col = (h: number, k = 1) => new THREE.Color(h).multiplyScalar(k);
const CY = col(0x7fe9ff), WH = col(0xffffff), RD = col(0xff4030), AM = col(0xffb02e), GR = col(0x6dffa0), DIM = col(0x3a6f86), BLK = col(0x02060a);
const LINES = ['TYPE-00 BOOT ROM 3.71 ― 起動', '主動力炉心 ........ 接続完了', '油圧系統 L/R ...... 正常', '神経伝達 LINK ..... 同調 98.6%', '姿勢制御 BALANCER .. 正常', '武装点検 WEAPONS .. 完了', '操縦者認証 PILOT ... 確認', '全周囲視界 PANORAMA . 開放'];

/** frame on a surface facing the eye */
const facing = (o: THREE.Vector3, lift = 0): Frame => { const n = o.clone().negate().normalize(), r = new THREE.Vector3(0, 1, 0).cross(n).normalize(), u = n.clone().cross(r); return { o: o.clone().addScaledVector(n, lift), r, u }; };
const eulerOf = (f: Frame): V3 => { const m = new THREE.Matrix4().makeBasis(f.r, f.u, f.r.clone().cross(f.u)), e = new THREE.Euler().setFromRotationMatrix(m); return [e.x, e.y, e.z]; };
const dirAE = (az: number, el: number, out: THREE.Vector3) => out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
const _f: Frame = { o: new THREE.Vector3(), r: new THREE.Vector3(), u: new THREE.Vector3() };
/** frame tangent to the HUD sphere (reused temp) */
function fAE(az: number, el: number, r = RH): Frame { dirAE(az, el, _f.o); return fDir(_f.o, r); }
function fDir(d: THREE.Vector3, r = RH): Frame { const { o, r: rr, u } = _f, x = d.x, y = d.y, z = d.z; rr.set(-z, 0, x); if (rr.lengthSq() < 1e-6) rr.set(1, 0, 0); rr.normalize(); u.set(-y * rr.z, z * rr.x * -1 + x * rr.z, y * rr.x); u.set(rr.y * z - rr.z * y, rr.z * x - rr.x * z, rr.x * y - rr.y * x).normalize(); if (u.y < 0) u.negate(); o.set(x, y, z).multiplyScalar(r); return _f; }

const LIGHT = /* glsl */`
uniform vec2 uHatch; uniform vec3 uStage,uSun,uSw,uSwOk; uniform float uDay,uRed,uAlarm,uPulse,uTime,uGrab,uOpen;
/** front hatch: signed distance (tangent units) to the opening in the dome, <0 = open */
float frontGap(vec3 p){ if(uOpen<=0.||p.z>-.3) return 9.; vec2 d=p.xy/-p.z; d.y-=.12; float hh=.62*uOpen; vec2 q=abs(d)-vec2(.56,hh)+.12*min(1.,uOpen*3.); return length(max(q,0.))+min(max(q.x,q.y),0.)-.12*min(1.,uOpen*3.); }
vec3 bayLight(vec3 p,vec3 n){ vec3 l=vec3(0.,.35,-1.9)-p; float d=length(l); return vec3(1.,.86,.66)*uOpen*(max(0.,dot(n,l/d))*.75+.12)/(1.+d*d*.25); }
vec3 hatchLight(vec3 p){ float z=1.95-p.z, s=abs(p.x)/z, w=uHatch.x; return vec3(1.,.72,.42)*uHatch.y*smoothstep(w+.012+.05*w,w-.004,s)*smoothstep(-1.35,-.7,p.y)*smoothstep(1.7,1.2,p.y)*step(.0015,w); }
`;
const uniforms = () => ({ uHatch: { value: new THREE.Vector2(.2, 1) }, uStage: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSw: { value: new THREE.Vector3() }, uSwOk: { value: new THREE.Vector3() }, uDay: { value: 0 }, uRed: { value: 1 }, uAlarm: { value: 0 }, uPulse: { value: 0 }, uTime: { value: 0 }, uGrab: { value: 0 }, uT: { value: -1 }, uGlitch: { value: 0 }, uHurt: { value: 0 }, uOpen: { value: 0 } });

const HULL_V = /* glsl */`
attribute float aG; varying vec3 vC,vP,vN; varying float vG;
#include <common>
void main(){ vec3 p=position,n=normal; float id=0.;
#ifdef USE_INSTANCING
 p=(instanceMatrix*vec4(p,1.)).xyz; n=normalize(mat3(instanceMatrix)*n); id=float(gl_InstanceID);
#endif
 vC=color; vP=p; vN=n; vG=aG>6.5?aG+id:aG; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const HULL_F = /* glsl */`
varying vec3 vC,vP,vN; varying float vG;
${LIGHT}
vec3 pt(vec3 l,vec3 c,float r){ vec3 d=l-vP; float q=dot(d,d); return c*max(0.,dot(vN,d)/sqrt(q)*.8+.2)/(1.+q/(r*r)); }
void main(){
 vec3 L=vec3(.010,.012,.018)*(1.+vN.y*.5);
 L+=hatchLight(vP)*max(0.,dot(vN,normalize(vec3(0.,.4,1.95)-vP)))*1.5+vec3(1.,.7,.4)*.05*uHatch.y*min(1.,uHatch.x*6.);
 L+=pt(vec3(0.,-.25,-.75),vec3(1.,.08,.04),.3)*uRed*.6;
 L+=pt(vec3(-.75,-.1,-.6),vec3(.35,.75,1.),.42)*uStage.x*.85+pt(vec3(0.,-.2,-.55),vec3(.45,.9,.95),.38)*uStage.y*.8+pt(vec3(.75,-.1,-.6),vec3(.35,.75,1.),.42)*uStage.z*.85;
 L+=pt(vec3(0.,.9,-.3),vec3(.7,.85,1.),.9)*(uStage.x+uStage.y+uStage.z)*.09;
 float s=dot(vN,uSun); L+=uDay*(vec3(.17,.22,.36)*(vN.y*.5+.75)+vec3(1.,.8,.56)*(smoothstep(.02,.08,s)*.35+smoothstep(.5,.56,s)*.4));
 L+=pt(vec3(0.,.7,-.2),vec3(1.,.1,.05),1.)*uAlarm*.9+vec3(.6,.9,1.)*uPulse*.9;
 L+=bayLight(vP,vN); vec3 c=vC*L; int g=int(vG+.5);
 if(g==1) c+=vC*uStage.x; else if(g==2) c+=vC*uStage.y; else if(g==3) c+=vC*uStage.z;
 else if(g==4) c+=vC*(.55+.45*sin(uTime*2.4));
 else if(g==5) c+=mix(vec3(.1,.6,.8)*uDay*.6,vec3(1.,.62,.12)*(1.1+.7*sin(uTime*7.)),uGrab);
 else if(g==6) c+=vec3(1.,.08,.03)*uAlarm*1.4;
 else if(g>=7){ int i=g-7; float on=i==0?uSw.x:i==1?uSw.y:uSw.z, ok=i==0?uSwOk.x:i==1?uSwOk.y:uSwOk.z; c+=mix(vec3(1.,.42,.04)*on*(1.+.6*sin(uTime*6.)),vec3(.12,1.,.45)*.8,ok)+vec3(.05,.004,.002); }
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`;
const DOME_V = /* glsl */`
attribute vec2 aUv; attribute vec4 aPan; uniform float uT,uGlitch,uHurt,uTime; varying vec2 vU; varying vec4 vPan; varying vec3 vP; varying float vL,vGl;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.54); }
void main(){ vU=aUv; vPan=aPan; vP=position; vL=uT-aPan.y*${SPREAD.toFixed(1)};
 vGl=step(h(vec2(aPan.x,floor(uTime*13.))),uGlitch); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 if(vL>${PANEL.toFixed(2)}&&vGl<.5) gl_Position=vec4(2.,2.,2.,1.); }`;
const DOME_F = /* glsl */`
varying vec2 vU; varying vec4 vPan; varying vec3 vP; varying float vL,vGl; uniform float uHurt;
${LIGHT}
float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.54); }
void main(){
 float fg=frontGap(vP); if(fg<0.) discard;
 vec2 m=vU*vPan.zw, e2=min(m,vPan.zw-m); float e=min(e2.x,e2.y);            // metres to the panel edge
 float edge=smoothstep(.012,.006,e), bev=smoothstep(.05,.01,e);
 vec3 c=vec3(.0035,.0045,.007)+vec3(.012,.018,.026)*bev*(.4+uStage.x+uStage.y+uStage.z)*.5;
 c+=hatchLight(vP)*.16*(1.-edge)+vec3(.9,.05,.02)*uRed*.035*smoothstep(1.5,.2,length(vP-vec3(0.,-.5,-1.7)));
 c+=vec3(.25,.7,1.)*bev*uGrab*.02; c+=vec3(1.,.78,.5)*uOpen*(.05+.5*smoothstep(.05,.0,fg)); c=mix(c,vec3(.10,.11,.13),step(fg,.075)*step(.0001,uOpen)*step(.045,fg));
 if(vL>${PANEL.toFixed(2)}){ // damage glitch on a live panel
   float n=h(floor(m*70.)+floor(uTime*24.)); if(fract(m.y*34.+uTime*3.)<.5||n<.35) discard; c=mix(vec3(.5,.75,.8),vec3(1.,.09,.04),uHurt)*n*.9;
 } else if(vL>0.){
   float n=h(floor(m*90.)+floor(uTime*30.)+vPan.x*9.), st=smoothstep(.0,.03,vL)*smoothstep(.2,.1,vL);
   vec2 q=abs(fract(m/.075-.5)-.5)*.075; float g=smoothstep(.004,.0015,min(q.x,q.y))*smoothstep(.1,.2,vL), scan=smoothstep(.05,.0,abs(vU.y-(1.-(vL-.15)*2.4)));
   c+=vec3(.7,.95,1.)*n*st*1.1+vec3(.08,.65,.95)*(g*.9+scan*.9+.05*step(.12,vL))+vec3(.3,.8,1.)*edge*.7;
   float dis=(vL-.42)/.36; if(dis>0.&&h(floor(m*26.)+vPan.x)<dis) discard;
 }
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`;
const SEAM_V = /* glsl */`
attribute float aO; attribute vec3 aK; uniform float uT,uPulse,uDay,uHurt,uTime; varying vec3 vC,vQ;
void main(){ vQ=position; float l=uT-aO*${SPREAD.toFixed(1)}-.3; float gl=l>0.?exp(-l*1.7):0.; float w=uDay*exp(-abs(fract(uTime*.09)*2.6-.6-aO)*26.);
 vC=aK*(.25+.75*uDay)+vec3(.12,.75,1.)*(gl*1.1+w*.18)+vec3(.7,.95,1.)*uPulse*1.2; vC=mix(vC,vec3(.7,.04,.02),uHurt*.7);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const SEAM_F = `varying vec3 vC,vQ;
${LIGHT}
void main(){ if(frontGap(vQ)<.01) discard; gl_FragColor=vec4(vC,1.);
 #include <colorspace_fragment>
}`;

const v = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), eye = new THREE.Vector3(), qI = new THREE.Quaternion(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(), m4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);

export class Cockpit {
  group = new THREE.Group();
  state: 'dark' | 'booting' | 'on' | 'down' = 'dark';
  /** shutdown: `onOff` when the third switch is off, `onHatch` when the pilot pulls the hatch handle */
  onOff: () => void = () => {}; onHatch: () => void = () => {}; private pulled = false; private pull = 0; private open = 0; private handle!: THREE.Mesh;
  onReady: () => void = () => {};
  onSwitch: (i: number) => void = () => {};
  /** how many of the three start switches are on */
  switches = 0;
  /** boot progress 0..1 after the sticks (for music / light sync) */
  get bootProgress() { return this.state === 'on' ? 1 : this.state === 'dark' ? 0 : clamp(this.bt / T_READY, 0, 1); }
  /** HUD brightness 0..1 */
  hudAlpha = 1;
  private U = uniforms(); private live = new HudBatch(520, 21); private inst = new HudBatch(620, 20);
  private sticks!: THREE.InstancedMesh; private links!: THREE.InstancedMesh; private levers!: THREE.InstancedMesh; private leaves!: THREE.InstancedMesh; private day!: THREE.Mesh;
  private hatch = 1; private hatchSnd = false; private stage = [0, 0, 0]; private lever = [0, 0, 0]; private t = 0; private bt = -1; private wait = 0; private grabT = 0; private holdBoth = 0; private prevHp = 1; private glitch = 0; private hurt = 0; private instT = 0; private lines = 0; private ticks = 0; private alarmT = 0;
  private hum: LoopHandle | null = null; private hands: (Hand | null)[] = [null, null]; private got = [false, false]; private sp = [new THREE.Vector3(...STICK[0]), new THREE.Vector3(...STICK[1])]; private sq = [new THREE.Quaternion(), new THREE.Quaternion()];
  private fc = facing(new THREE.Vector3(0, -.45, -.8), .012); private fl = facing(new THREE.Vector3(-.33, -.42, -.76), .012); private fr = facing(new THREE.Vector3(.33, -.42, -.76), .012); private fh = facing(new THREE.Vector3(...HANDLE), .03); private fsw = SW.map(p => facing(new THREE.Vector3(p[0], p[1] + .02, p[2]), .055));

  constructor() {
    const g = this.group; g.name = 'cockpit'; g.visible = false;
    const hull = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: HULL_V, fragmentShader: HULL_F, vertexColors: true });
    const mk = (geo: THREE.BufferGeometry, n: number) => { const m = new THREE.InstancedMesh(geo, hull, n); m.frustumCulled = false; g.add(m); return m; };
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, order = 0) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; g.add(m); return m; };
    add(this.buildHull(), hull); this.buildDome(add);
    // control sticks: grip leans forward, origin = palm centre
    const s = new Parts(); s.p(0).cyl(.019, .023, .13, 0x23262e, [0, 0, 0], [-.25, 0, 0], 10).box(.05, .03, .06, 0x3b414e, [0, .072, -.022], [-.25, 0, 0]).cyl(.03, .036, .03, 0x4a5160, [0, -.075, .018], [-.25, 0, 0], 10).box(.014, .05, .02, 0xb8352c, [0, .02, -.034], [-.35, 0, 0]);
    for (let i = 0; i < 4; i++) s.p(0).torus(.0225, .0035, 0x11131a, [0, -.035 + i * .02, .009 - i * .005], [Math.PI / 2 - .25, 0, 0], 10);
    s.p(5).torus(.034, .005, 0x30506a, [0, -.055, .014], [Math.PI / 2 - .25, 0, 0], 16).box(.012, .01, .012, 0x30506a, [0, .09, -.03]).torus(.024, .004, 0x30506a, [0, .05, -.012], [Math.PI / 2 - .25, 0, 0], 14);
    this.sticks = mk(s.build(), 2);
    this.links = mk(new Parts().p(0, b => b.box(.045, .05, 1, 0x3a4152, [0, 0, 0]).box(.056, .03, .82, 0x9aa2b0, [0, 0, 0])).build(), 4);
    this.levers = mk(new Parts().p(0, b => b.box(.05, .05, .03, 0x9aa2b0, [0, 0, .01]).box(.09, .035, .035, 0x2a2e38, [0, 0, .045])).p(7, b => b.box(.082, .012, .012, 0x402008, [0, 0, .066]).torus(.062, .006, 0x402008, [0, 0, -.004], [0, 0, 0], 20)).build(), 3);
    // hatch release: striped T-handle on a cable, hanging from the overhead unit
    const hd = new Parts(); hd.p(0).cyl(.004, .004, .2, 0x9aa2b0, [0, .12, 0], undefined, 5).box(.035, .035, .035, 0x3b414e, [0, .02, 0]); hd.p(4, b => { for (let i = 0; i < 6; i++) b.cyl(.016, .016, .026, i & 1 ? 0x15161c : 0x8a6410, [-.065 + i * .026, 0, 0], [0, 0, Math.PI / 2], 9); }); this.handle = add(hd.build(), hull); this.handle.visible = false;
    { const w = new THREE.Vector3(); G.interactables.push({ mode: 'touch', radius: .1, label: 'OPEN HATCH', pos: () => g.localToWorld(w.set(...HANDLE)), enabled: () => g.visible && this.state === 'down' && this.switches === 0 && !this.pulled && this.wait <= 0, onUse: h => { this.pulled = true; G.audio.play('lever'); G.input.haptic(h, 1, 150); this.onHatch(); } }); }
    SW.forEach((p, i) => { const w = new THREE.Vector3(); G.interactables.push({ mode: 'touch', radius: .09, label: ['REACTOR OFF', 'HYDRAULICS OFF', 'SENSORS OFF'][i], pos: () => g.localToWorld(w.set(...p)), enabled: () => g.visible && this.state === 'down' && this.switches === i + 1 && this.wait <= 0, onUse: h => this.unflip(i, h) }); });
    g.add(this.live.mesh, this.inst.mesh);
    SW.forEach((p, i) => { const w = new THREE.Vector3(); G.interactables.push({ mode: 'touch', radius: .09, label: ['REACTOR', 'HYDRAULICS', 'SENSORS'][i], pos: () => g.localToWorld(w.set(...p)), enabled: () => g.visible && this.state === 'dark' && this.switches === i && this.hatch <= .02 && this.wait <= 0, onUse: h => this.flip(i, h) }); });
    this.reset();
  }

  // ------------------------------------------------------------------ control
  /** hand the pilot the three switches again, to be turned off in reverse order */
  beginShutdown() { if (this.state !== 'on') return; this.state = 'down'; this.wait = .4; this.bt = Math.min(this.bt, T_READY); }
  private unflip(i: number, hand: 0 | 1) {
    if (this.switches !== i + 1) return; this.switches = i; this.wait = i === 2 ? 2.2 : 1; G.input.haptic(hand, .9, 90); const p = this.group.localToWorld(v.set(...SW[i])).clone(); G.audio.play('switch', { pos: p, size: 3, rate: .85 });
    if (i === 2) { G.audio.play('screens_off', { delay: .1 }); } else if (i === 1) { G.audio.play('steam', { delay: .1 }); G.audio.play('servo', { delay: .2, rate: .45 }); G.shake(.05); } else { G.audio.play('power_down', { delay: .1 }); G.shake(.05); this.wait = 2.6; this.onOff(); }
  }
  reset() {
    this.pulled = false; this.pull = this.open = 0; this.U.uOpen.value = 0; this.state = 'dark'; this.switches = 0; this.hatch = 1; this.hatchSnd = false; this.stage.fill(0); this.lever.fill(0); this.bt = -1; this.wait = 0; this.grabT = this.holdBoth = 0; this.got[0] = this.got[1] = false; this.glitch = this.hurt = 0; this.prevHp = 1; this.lines = this.ticks = 0;
    this.hum?.stop(.2); this.hum = null; const u = this.U; u.uT.value = -1; u.uDay.value = u.uPulse.value = u.uAlarm.value = u.uGrab.value = 0; u.uRed.value = 1; for (let i = 0; i < 2; i++) { this.sp[i].set(...STICK[i]); this.sq[i].identity(); } this.live.begin(); this.live.end(); this.inst.begin(); this.inst.end(); this.pose(0);
  }
  forceOn() { this.pulled = false; this.pull = this.open = 0; this.U.uOpen.value = 0; this.state = 'on'; this.switches = 3; this.hatch = 0; this.hatchSnd = true; this.stage.fill(1); this.lever.fill(1); this.bt = T_READY + 5; this.hum?.stop(.3); this.hum = null; this.U.uT.value = this.bt; this.U.uDay.value = 1; this.U.uRed.value = this.U.uGrab.value = this.U.uPulse.value = 0; this.prevHp = 1; this.pose(0); }
  setVisible(b: boolean) { this.group.visible = b; if (!b) { this.hum?.stop(.4); this.hum = null; } }
  setHands(l: Hand, r: Hand) { this.hands[0] = l; this.hands[1] = r; }
  /** both sticks are held (only meaningful once the switches are done) */
  sticksGrabbed() { return this.got[0] && this.got[1]; }
  private flip(i: number, hand: 0 | 1) {
    if (this.switches !== i) return; this.switches = i + 1; this.wait = .55; G.input.haptic(hand, .9, 90); const p = this.group.localToWorld(v.set(...SW[i])).clone();
    G.audio.play('switch', { pos: p, size: 3 }); G.audio.play(['boot_reactor', 'steam', 'boot_sweep'][i], { delay: .12, volume: [1, .6, .8][i] }); G.audio.voice(['os_reactor', 'os_hydraulics', 'os_sensors'][i]);
    if (i === 0) { this.hum = G.audio.loop('reactor_hum', { volume: .1, rate: .4 }); G.shake(.04); } else if (i === 1) { G.audio.play('servo', { delay: .4, rate: .6 }); G.shake(.02); } else G.audio.play('panel_on', { delay: .3 });
    this.onSwitch(i);
  }

  update(dt: number, s: CockpitState) {
    if (!this.group.visible) return;
    const U = this.U, I = G.input; this.t += dt; U.uTime.value = this.t % 600; this.wait = Math.max(0, this.wait - dt);
    // hatch closes behind the pilot
    if (this.hatch > 0) {
      if (!this.hatchSnd) { this.hatchSnd = true; G.audio.play('hatch_close'); }
      this.hatch = Math.max(0, this.hatch - dt / 2.4); if (this.hatch === 0) { G.audio.play('clamp_release', { volume: .5, rate: .8 }); G.input.haptic(2, .4, 80); G.shake(.02); this.wait = .5; }
    }
    for (let i = 0; i < 3; i++) { const on = this.switches > i ? 1 : 0; this.lever[i] += (on - this.lever[i]) * damp(18, dt); this.stage[i] = Math.min(on, this.stage[i] + dt * (on ? .75 : 0)); }
    // sticks
    if (this.state === 'dark' && this.switches === 3 && this.wait <= 0) {
      this.grabT += dt; const vr = I.vr, L = I.held('gripL'), Rr = I.held('gripR');
      if (vr) {
        this.holdBoth = L && Rr ? this.holdBoth + dt : 0;
        for (let i = 0; i < 2; i++) { const h = this.hands[i], near = !!h && this.group.worldToLocal(v.copy(h.pos)).distanceTo(v2.set(...STICK[i])) < .26, ok = (i ? Rr : L) && (near || this.holdBoth > .7); if (ok && !this.got[i]) { I.haptic(i as 0 | 1, .8, 70); G.audio.play('lever', { volume: .7 }); } this.got[i] = ok; }
      } else if (I.held('a') && this.grabT > .25 || I.pressed('triggerR') || (L && Rr)) { this.got[0] = this.got[1] = true; G.audio.play('lever'); }
      if (this.sticksGrabbed()) { this.state = 'booting'; this.bt = 0; I.haptic(2, 1, 160); G.audio.play('boot_sweep'); G.audio.voice('os_boot'); }
    } else if (this.state !== 'dark') { this.got[0] = I.vr ? I.held('gripL') : true; this.got[1] = I.vr ? I.held('gripR') : true; }
    U.uGrab.value = lerp(U.uGrab.value, this.state === 'dark' && this.switches === 3 && this.wait <= .2 ? 1 : 0, damp(6, dt));
    // boot choreography
    if (this.state === 'down') { // the panorama dies panel by panel, in the reverse order it came alive
      if (this.switches < 3 && this.bt >= 0) this.bt = Math.max(-1, this.bt - dt * 3); U.uT.value = this.bt - T_TEXT; U.uGrab.value = 0; if (this.bt < 0) this.bt = -.01;
      this.pull += ((this.pulled ? 1 : 0) - this.pull) * damp(14, dt); if (this.pulled) this.open = Math.min(1, this.open + dt / 2.6); const o = this.open; U.uOpen.value = o * o * (3 - 2 * o);
    } else if (this.bt >= 0 && this.bt < T_READY + 4) {
      const a = this.bt; this.bt += dt; const b = this.bt; U.uT.value = b - T_TEXT;
      const ln = Math.min(LINES.length, Math.floor(b / .34)); if (ln > this.lines && b < T_TEXT) { this.lines = ln; G.audio.play('beep', { volume: .25, rate: 1 + ln * .04 }); }
      const tk = Math.floor((b - T_TEXT) / .21); if (tk > this.ticks - 1 && b > T_TEXT && b < T_PULSE - .4) { this.ticks = tk + 1; G.audio.play('panel_on', { volume: tk ? .4 : 1, rate: .85 + tk * .035 }); I.haptic(2, .15, 25); }
      if (a < T_PULSE && b >= T_PULSE) { U.uPulse.value = 1; G.audio.play('boot_online'); G.audio.voice('os_welcome'); G.shake(.05); I.haptic(2, 1, 260); }
      if (a < T_READY && b >= T_READY) { this.state = 'on'; this.prevHp = s.hp; this.hum?.stop(2.5); this.hum = null; this.onReady(); }
      this.hum?.set({ volume: .15 + .2 * clamp(b / T_READY, 0, 1), rate: .55 + .45 * clamp(b / T_READY, 0, 1) });
    } else if (this.hum) this.hum.set({ volume: .08 + .04 * this.switches, rate: .4 + .05 * this.switches * this.stage[0] });
    U.uPulse.value *= Math.exp(-dt * 2.6);
    U.uDay.value = this.bt < 0 ? 0 : clamp((this.bt - T_TEXT - .3) / 2.6, 0, 1); U.uRed.value = lerp(U.uRed.value, this.switches === 0 ? 1 : this.switches === 3 ? 0 : .5, damp(2, dt));
    // damage
    if (this.state === 'on') {
      const d = this.prevHp - s.hp; if (d > .001) { this.glitch = Math.min(.4, this.glitch + .05 + d * 2.5); this.hurt = Math.min(1, this.hurt + .45 + d * 5); } this.prevHp = s.hp;
      const low = s.hp < .3; if (low) { this.alarmT -= dt; if (this.alarmT <= 0) { this.alarmT = 2.4; G.audio.play('alarm_short', { volume: .35 }); } } U.uAlarm.value = low ? .5 + .5 * Math.sin(this.t * 6) : s.warning ? .25 + .25 * Math.sin(this.t * 9) : 0;
      this.glitch = Math.max(low ? .018 : 0, this.glitch - dt * .9); this.hurt = Math.max(0, this.hurt - dt * 1.6);
    }
    U.uGlitch.value = this.state === 'on' && this.glitch > .001 ? this.glitch : -1; U.uHurt.value = this.hurt;
    this.group.getWorldQuaternion(qI).invert(); U.uSun.value.copy(G.sunDir).applyQuaternion(qI);
    U.uStage.value.set(flick(this.stage[0]), flick(this.stage[1]), flick(this.stage[2]));
    U.uSw.value.set(0, 0, 0); if (this.state === 'dark' && this.hatch <= .02 && this.wait <= .1 && this.switches < 3) U.uSw.value.setComponent(this.switches, 1); if (this.state === 'down' && this.wait <= .1 && this.switches > 0) U.uSw.value.setComponent(this.switches - 1, .8); U.uSwOk.value.set(+(this.switches > 0), +(this.switches > 1), +(this.switches > 2));
    this.pose(dt); this.drawLive(s);
    this.instT -= dt; if (this.instT <= 0) { this.instT = this.state === 'on' ? .08 : .033; this.drawInstruments(s); }
  }

  /** hatch leaves, levers, sticks + their linkages */
  private pose(dt: number) {
    const k = this.hatch, open = k * k * (3 - 2 * k), U = this.U; U.uHatch.value.set(open * .19, k > 0 ? 1.15 : 0); this.day.visible = k > 0;
    for (let i = 0; i < 2; i++) this.leaves.setMatrixAt(i, m4.makeRotationY((i ? -11.25 : 0) * D + (i ? -1 : 1) * open * 11.4 * D)); this.leaves.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 3; i++) { const f = this.fsw[i]; m4.makeBasis(f.r, f.u, v.crossVectors(f.r, f.u)); q.setFromRotationMatrix(m4).multiply(q2.setFromAxisAngle(X, lerp(-.55, .55, this.lever[i]))); this.levers.setMatrixAt(i, m4.compose(v.set(...SW[i]), q, s1.set(1, 1, 1))); } this.levers.instanceMatrix.needsUpdate = true;
    this.handle.visible = this.state === 'down' && this.switches === 0; this.handle.position.set(HANDLE[0], HANDLE[1] - this.pull * .1 + smooth01((this.open - .15) / .4) * .5, HANDLE[2]); // reels itself out of the way
    const I = G.input, follow = I?.vr && this.state !== 'dark' && this.state !== 'down';
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i]; v.set(...STICK[i]); q.identity();
      if (follow && h?.active) { this.group.worldToLocal(v2.copy(h.pos)); if (v2.distanceTo(v) < .75) { v.copy(v2); q.copy(qI).multiply(h.quat).multiply(q2.setFromAxisAngle(X, -.35)); } }
      else if (this.state === 'on' && I) { q.setFromEuler(_e.set(-I.move.y * .22, 0, -I.move.x * .22)); v.x += I.move.x * .02; v.z -= I.move.y * .025; }
      const a = dt ? damp(follow ? 30 : 10, dt) : 1; this.sp[i].lerp(v, a); this.sq[i].slerp(q, a);
      this.sticks.setMatrixAt(i, m4.compose(this.sp[i], this.sq[i], s1.set(1, 1, 1)));
      // two-bone linkage from the armrest socket to the grip foot
      const sx = i ? 1 : -1; v.set(0, -.085, .02).applyQuaternion(this.sq[i]).add(this.sp[i]); v2.set(sx * .37, -.6, -.12); const L = .24, d = v3.copy(v).sub(v2).length(), hh = Math.sqrt(Math.max(.0004, L * L - d * d / 4)); v3.addVectors(v, v2).multiplyScalar(.5); v3.y -= hh * .55; v3.x += sx * hh * .8;
      this.link(i * 2, v2, v3); this.link(i * 2 + 1, v3, v);
    }
    this.sticks.instanceMatrix.needsUpdate = this.links.instanceMatrix.needsUpdate = true;
  }
  private link(i: number, a: THREE.Vector3, b: THREE.Vector3) { const l = a.distanceTo(b); m4.lookAt(a, b, UP); q.setFromRotationMatrix(m4); this.links.setMatrixAt(i, m4.compose(s2.addVectors(a, b).multiplyScalar(.5), q, s1.set(1, 1, l))); }

  // ------------------------------------------------------------------ HUD
  /** world point -> direction on the HUD sphere as seen from the real eye */
  private project(p: THREE.Vector3, out: THREE.Vector3) {
    out.copy(p); this.group.worldToLocal(out).sub(eye); const len = out.length(); out.divideScalar(len || 1);
    const b = eye.dot(out), c = eye.lengthSq() - RH * RH, t = -b + Math.sqrt(Math.max(0, b * b - c)); out.multiplyScalar(t).add(eye).divideScalar(RH); return len;
  }
  private drawLive(s: CockpitState) {
    const h = this.live, t = this.t; h.begin(); h.alpha = 1;
    if (this.state === 'down') {
      if (this.wait <= 0) {
        const k = .75 + .25 * Math.sin(t * 6); if (this.switches > 0) { const i = this.switches - 1, f = this.fsw[i]; h.text(['3 主動力', '2 油圧', '1 感覚器'][i], f, 0, .125, .026, AM, 0, k); h.text(['REACTOR OFF', 'HYDRAULICS OFF', 'SENSORS OFF'][i], f, 0, .09, .018, WH, 0, k); h.icon('tri', f, 0, -.09 - .008 * Math.sin(t * 6), .035, AM, k); }
        else if (!this.pulled) { const f = this.fh; h.text('開放', f, 0, -.04, .02, AM, 0, k); }
      }
      h.end(); return;
    }
    if (this.state === 'dark') {
      if (this.hatch <= .02 && this.wait <= 0) {
        if (this.switches < 3) { const i = this.switches, f = this.fsw[i], k = .75 + .25 * Math.sin(t * 6); h.text(['1 主動力', '2 油圧', '3 感覚器'][i], f, 0, .125, .026, AM, 0, k); h.text(['REACTOR', 'HYDRAULICS', 'SENSORS'][i], f, 0, .09, .018, WH, 0, k); h.icon('tri', f, 0, -.09 - .008 * Math.sin(t * 6), .035, AM, k); }
        else for (let i = 0; i < 2; i++) { const f = facing2(this.sp[i]); const k = this.got[i] ? 1 : .7 + .3 * Math.sin(t * 7), c = this.got[i] ? GR : AM; h.text('握', f, 0, .165, .034, c, 0, k); h.text(this.got[i] ? 'OK' : 'GRAB', f, 0, .125, .024, c, 0, k); h.icon('ring', f, 0, .01, .19 + .012 * Math.sin(t * 7), c, k * .8, t); }
      }
      h.end(); return;
    }
    const b = this.bt;
    if (b < T_TEXT + .5) { // boot log on the still dark front screen
      const f = fAE(0, 3 * D, 1.62), a = clamp((T_TEXT + .45 - b) / .35, 0, 1); h.alpha = a;
      h.text('起動', f, -.62, .43, .1, CY); h.text('SYSTEM BOOT', f, -.28, .44, .05, WH); h.bar(f, 0, .355, 1.26, .004, CY);
      const n = Math.min(LINES.length - 1, Math.floor(b / .34)); for (let i = 0; i <= n; i++) { const full = LINES[i], c = i === n ? Math.floor((b / .34 - i) * full.length * 1.4) : full.length; h.text(full.slice(0, c), f, -.62, .29 - i * .076, .042, i === n ? WH : CY, -1, i === n ? 1 : .8); }
      const p = clamp(b / T_TEXT, 0, 1), N = 32; for (let i = 0; i < N; i++) h.bar(f, -.62 + (i + .5) * 1.24 / N, -.37, 1.24 / N * .7, .045, i / N < p ? CY : DIM, i / N < p ? 1 : .35); h.text(`${Math.floor(p * 100)}%`, f, .62, .44, .06, AM, 1);
      if (b < T_TEXT) { h.end(); return; }
    }
    const fade = clamp((b - T_TEXT - 1.2) / 1.2, 0, 1) * this.hudAlpha; h.alpha = fade; if (fade <= 0) { h.end(); return; }
    const hp = G.rig.headPos; eye.copy(hp.distanceToSquared(s.eyeWorld) < 4 ? hp : s.eyeWorld); this.group.worldToLocal(eye); if (eye.lengthSq() > 1) eye.setLength(1);
    if (this.state === 'booting') { // welcome title
      const f = fAE(0, 9 * D), a = clamp((b - T_PULSE + .5) * 3, 0, 1); if (a > 0) { h.text('全系統正常', f, 0, .06, .1, WH, 0, a); h.text('ALL SYSTEMS ONLINE', f, 0, -.05, .05, CY, 0, a); }
    }
    // heading tape, 1:1 with the world
    const deg = ((-s.heading / D) % 360 + 360) % 360, first = Math.ceil((deg - 24) / 5) * 5;
    for (let a = first; a <= deg + 24; a += 5) { const r = a - deg, w = ((a % 360) + 360) % 360, f = fAE(r * D, 15 * D), maj = w % 15 === 0, k = clamp((25 - Math.abs(r)) / 7, 0, 1); h.bar(f, 0, 0, maj ? .006 : .004, maj ? .045 : .024, CY, k); if (w % 30 === 0) h.text(w === 0 ? 'N' : w === 90 ? 'E' : w === 180 ? 'S' : w === 270 ? 'W' : pad3(w), f, 0, .062, w % 90 ? .034 : .046, w % 90 ? CY : WH, 0, k); }
    { const f = fAE(0, 15 * D); h.icon('tri', f, 0, -.05, .04, AM); }
    // speed / altitude ladders
    { const f = fAE(-21 * D, -12 * D); h.text('SPD km/h', f, 0, .065, .032, CY, 1); h.text(String(Math.round(s.speed * 3.6)), f, 0, 0, .07, WH, 1); h.bar(f, .025, .01, .005, .17, CY, .8); const y = clamp(s.speed / 60, 0, 1) * .16; h.bar(f, .04, -.07 + y / 2, .014, y + .002, AM); }
    { const f = fAE(21 * D, -12 * D); h.text(s.km ? 'ALT km' : 'ALT m', f, 0, .065, .032, CY); h.text(String(Math.round(s.altitude)), f, 0, 0, .07, WH); h.bar(f, -.025, .01, .005, .17, CY, .8); const y = clamp(s.altitude / 80, 0, 1) * .16; h.bar(f, -.04, -.07 + y / 2, .014, y + .002, AM); }
    // targets
    let shown = 0, labels = 0, arrows = 0;
    for (const T of s.targets) {
      if (!T.alive || T.kind === 'player' || T.kind === 'vehicle' && T.team !== 'enemy' || shown > 30) continue;
      v.copy(T.pos); v.y += T.height * .5; const dist = this.project(v, v2); if (T.kind === 'infantry' && dist > 140 || dist > 1100) continue;
      const en = T.team === 'enemy', c = en ? RD : T.team === 'ally' ? GR : CY, fwd = -v2.z, off = Math.acos(clamp(fwd, -1, 1));
      if (off > 48 * D) { if (en && T.kind !== 'infantry' && arrows < 5) { arrows++; const l = Math.hypot(v2.x, v2.y) || 1, ax = v2.x / l, ay = v2.y / l * .55, a2 = 32 * D; dirAE(ax * a2, ay * a2, v3); const f = fDir(v3), pul = .7 + .3 * Math.sin(t * 5); h.icon('tri', f, 0, 0, .085, c, pul, Math.atan2(ay, ax) - Math.PI / 2); h.text(`${Math.round(dist)}`, f, -ax * .08, -ay * .09, .032, c, 0); } if (off > 95 * D) continue; }
      shown++; const f = fDir(v2), sz = clamp(T.height / dist * RH * 1.12, .045, 1.3), hw = Math.max(sz * .5, T.radius * 2.4 / dist * RH) * .5 + .008, hh = sz * .5 + .008;
      if (T.kind === 'infantry') { h.icon('dia', f, 0, hh + .02, .03, c, .8); continue; }
      const cs = clamp(sz * .22, .028, .1), al = T.kind === 'mech' ? 1 : .8;
      h.icon('corner', f, -hw, hh, cs, c, al); h.icon('corner', f, hw, hh, cs, c, al, -Math.PI / 2); h.icon('corner', f, hw, -hh, cs, c, al, Math.PI); h.icon('corner', f, -hw, -hh, cs, c, al, Math.PI / 2);
      if (T.kind === 'mech' && labels < 7) { labels++; h.text(`${Math.round(dist)}m`, f, -hw, -hh - .034, .032, WH, -1, .95); if (en) { const w = Math.max(.1, hw * 2), k = clamp(T.hp / T.maxHp, 0, 1); h.bar(f, 0, hh + .022, w, .011, BLK, .6); h.bar(f, -w / 2 * (1 - k), hh + .022, w * k, .008, k < .35 ? AM : c); } else h.text('ALLY', f, -hw, hh + .042, .028, c); }
    }
    for (const L of s.locks) { if (!L.target.alive) continue; v.copy(L.target.pos); v.y += L.target.height * .58; this.project(v, v2); if (v2.z > -.1) continue; const f = fDir(v2); if (L.locked) { h.icon('lock', f, 0, 0, .15 + .012 * Math.sin(t * 16), RD); h.text('LOCK', f, 0, .1, .036, RD, 0); } else { const p = clamp(L.progress, 0, 1); h.icon('ring', f, 0, 0, lerp(.52, .15, p), AM, .35 + .65 * p, t * 2.4 + p * 3); } }
    if (s.aimPoint) { this.project(s.aimPoint, v2); const f = fDir(v2); h.icon(s.weapon === 'saber' ? 'ring' : 'reticle', f, 0, 0, .11, WH); }
    if (s.warning) { const f = fAE(0, 8.5 * D), k = Math.sin(t * 10) > -.3 ? 1 : .25, w = h.width(s.warning, .062) + .12; h.bar(f, 0, .062, w, .007, RD, k); h.bar(f, 0, -.062, w, .007, RD, k); h.text(s.warning, f, 0, 0, .062, RD, 0, k); }
    if (s.shield) { const f = fAE(0, -13 * D); h.text('装甲 SHIELD', f, 0, 0, .042, GR, 0, .75 + .25 * Math.sin(t * 8)); }
    if (this.hurt > .15) { const f = fAE(0, -8 * D); h.text('被弾 IMPACT', f, 0, 0, .05, RD, 0, this.hurt); }
    h.end();
  }

  /** console displays: needles sweep up as each switch powers its section */
  private drawInstruments(s: CockpitState) {
    const h = this.inst, on = this.state === 'on', t = this.t, [a, b, c] = this.stage; h.begin(); h.alpha = 1;
    const val = (st: number, x: number) => st < .5 ? st * 2 : lerp(1, x, clamp((st - .5) * 2, 0, 1));
    // standby lamp + tiny text
    if (this.switches === 0) h.text('待機 STANDBY', this.fc, 0, 0, .02, RD, 0, .35 + .25 * Math.sin(t * 2.4));
    if (a > 0) { // left: armour / boost / heat
      h.alpha = flick(a); const f = this.fl; this.gauge(f, .058, '装甲', 'ARMOR', val(a, s.hp), s.hp < .3 ? RD : GR); this.gauge(f, .002, '推進', 'BOOST', val(a, s.boost), CY); this.gauge(f, -.054, '熱', 'HEAT', val(a, s.heat), s.heat > .75 ? RD : AM);
    }
    if (b > 0) { // right in reading order: weapons
      h.alpha = flick(b); const f = this.fr, sb = s.weapon === 'saber'; h.text(sb ? 'SABER' : 'RIFLE', f, -.092, .056, .026, WH); h.text('武装', f, .092, .058, .017, CY, 1); h.bar(f, 0, .032, .185, .0015, CY, .6);
      h.text('MSL', f, -.092, .01, .018, CY); h.text(String(s.missiles).padStart(2, '0'), f, -.092, -.026, .034, s.missiles ? AM : RD); for (let i = 0; i < 24; i++) h.icon('missile', f, -.024 + (i % 8) * .0158, .012 - (i >> 3) * .024, .022, i < s.missiles * val(b, 1) ? AM : DIM, i < s.missiles ? 1 : .35);
      h.text(s.shield ? 'SHIELD ON' : 'SHIELD RDY', f, -.092, -.066, .016, s.shield ? GR : DIM);
    }
    if (c > 0) { // centre: radar with gauge arcs
      h.alpha = flick(c); const f = this.fc, r0 = .1; h.icon('radar', f, 0, 0, r0 * 2.12, GR, .85); const sw = -t * 2.2; for (let i = 0; i < 6; i++) { const q0 = sw + i * .07; h.bar(f, Math.cos(q0) * r0 * .5, Math.sin(q0) * r0 * .5, r0, .002, GR, .7 - i * .11, q0); }
      const arc = (x: number, a0: number, a1: number, r: number, n: number, k: THREE.Color) => { for (let i = 0; i < n; i++) { const q0 = lerp(a0, a1, (i + .5) / n), lit = (i + .5) / n < x; h.bar(f, Math.cos(q0) * r, Math.sin(q0) * r, .02, .0085, lit ? k : DIM, lit ? 1 : .3, q0); } };
      arc(val(c, s.hp), 245 * D, 115 * D, .13, 24, s.hp < .3 ? RD : GR); arc(val(c, s.boost), -65 * D, 65 * D, .13, 24, CY); arc(val(c, s.heat), 112 * D, 68 * D, .13, 9, s.heat > .75 ? RD : AM);
      if (on || c >= 1) { const cs = Math.cos(-s.heading), sn = Math.sin(-s.heading); let n = 0; h.icon('tri', f, 0, 0, .02, WH); for (const T of s.targets) { if (!T.alive || T.kind === 'player' || n > 40) continue; const dx = T.pos.x - s.pos.x, dz = T.pos.z - s.pos.z, d = Math.hypot(dx, dz), k = Math.min(1, d / 420) * r0 / (d || 1), x = (dx * cs + dz * sn) * k, y = -(-dx * sn + dz * cs) * k; if (d < 6) continue; n++; h.icon(T.kind === 'mech' ? 'dia' : 'dot', f, x, y, T.kind === 'mech' ? .02 : .009, T.team === 'enemy' ? RD : GR, d > 420 ? .5 : 1); } h.text(pad3((((-s.heading / D) % 360) + 360) % 360), f, 0, -.128, .016, WH, 0); }
    }
    h.end();
  }
  private gauge(f: Frame, y: number, jp: string, en: string, x: number, c: THREE.Color) { const h = this.inst; h.text(jp, f, -.092, y + .014, .015, CY); h.text(en, f, -.054, y + .014, .013, WH, -1, .8); h.text(String(Math.round(x * 100)), f, .094, y + .008, .024, c, 1); for (let i = 0; i < 14; i++) h.bar(f, -.087 + i * .0095, y - .011, .0072, .014, i / 14 < x ? c : DIM, i / 14 < x ? 1 : .3); }

  // ------------------------------------------------------------------ geometry
  private buildDome(add: (g: THREE.BufferGeometry, m: THREE.Material, o?: number) => THREE.Mesh) {
    const E = [-75, -43, -26, -9, 9, 26, 44, 64, 90], pos: number[] = [], uv: number[] = [], pan: number[] = [], sp: number[] = [], sO: number[] = [], sK: number[] = [], r = rng(5), P = (az: number, el: number, rad = R) => dirAE(az * D, el * D, new THREE.Vector3()).multiplyScalar(rad);
    const solid = new GB(), leaf = new Parts(), dayP: number[] = [], dayC: number[] = [];
    const strip = (a: THREE.Vector3, b: THREE.Vector3, w: number, o: number, k: THREE.Color) => { const mid = a.clone().add(b).multiplyScalar(.5).normalize(), side = b.clone().sub(a).cross(mid).normalize().multiplyScalar(w / 2), q4 = [a.clone().sub(side), b.clone().sub(side), b.clone().add(side), a.clone().add(side)]; for (const i of [0, 1, 2, 0, 2, 3]) { const p = q4[i].multiplyScalar(1); sp.push(p.x * .998, p.y * .998, p.z * .998); sO.push(o); sK.push(k.r, k.g, k.b); } };
    const quadG = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap(p => [p.x, p.y, p.z]), 3)); g.computeVertexNormals(); return g; };
    const kD = col(0x2a3444), kRib = col(0x3d4a60), kSill = col(0x8a93a3);
    for (let row = 0; row < E.length - 1; row++) {
      const n = 16, da = 360 / n;
      for (let i = 0; i < n; i++) {
        const c = i * da, a0 = c - da / 2, a1 = c + da / 2, e0 = E[row], e1 = E[row + 1], A = P(a0, e0), B = P(a1, e0), C1 = P(a1, e1), D1 = P(a0, e1), back = Math.abs(wrapPi(c * D)) / D;
        if (row >= 1 && row <= 5 && back > 155) { // rear bulkhead with the hatch as its centre column
          if (back > 179 && row >= 1 && row <= 5) {
            for (const [x0, x1] of [[a0, c]]) { const et = row === 5 ? e1 + 4 : e1, g = quadG(P(x0, e0, 2.03), P(x1, e0, 2.03), P(x1, et, 2.03), P(x0, et, 2.03)); leaf.p(0).add(g, row & 1 ? 0x6b7484 : 0x5a6374); const g2 = quadG(P(x1 - 1.1, e0 + 1, 2.015), P(x1 - .1, e0 + 1, 2.015), P(x1 - .1, e1 - 1, 2.015), P(x1 - 1.1, e1 - 1, 2.015)); leaf.p(0).add(g2, 0xe0a52e); }
            const q4 = [P(a0 - 4, e0 - 2, 2.2), P(a1 + 4, e0 - 2, 2.2), P(a1 + 4, e1 + 2, 2.2), P(a0 - 4, e1 + 2, 2.2)]; for (const k of [0, 1, 2, 0, 2, 3]) { const p = q4[k], u = clamp((p.y + 1.2) / 2.4, 0, 1); dayP.push(p.x, p.y, p.z); dayC.push(1.0, .62 + .3 * u, .32 + .5 * u); }
            continue;
          }
          solid.add(quadG(A, B, C1, D1), row & 1 ? 0x555e6e : 0x4a5362); const ins = (x: number, y: number) => P(lerp(a0, a1, x), lerp(e0, e1, y), R - .02); solid.add(quadG(ins(.12, .12), ins(.88, .12), ins(.88, .88), ins(.12, .88)), 0x5f697b);
          continue;
        }
        // spiral order: rings around the forward axis, sweeping clockwise inside a ring
        const mid = P(c, (e0 + e1) / 2, 1), ang = Math.acos(clamp(-mid.z, -1, 1)), ring = Math.min(6, Math.floor(ang / (26 * D) + .5)), th = (Math.atan2(mid.x, mid.y) + TAU) % TAU, ord = ring === 0 ? 0 : clamp((ring - 1 + th / TAU) / 6 * .94 + .06, 0, 1), rn = r(), w = (A.distanceTo(B) + D1.distanceTo(C1)) / 2, hgt = A.distanceTo(D1);
        const pts = [A, B, C1, D1], us = [[0, 0], [1, 0], [1, 1], [0, 1]]; for (const k of [0, 1, 2, 0, 2, 3]) { const p = pts[k]; pos.push(p.x, p.y, p.z); uv.push(...us[k]); pan.push(rn, ord, w, hgt); }
        const rib = row < 6 && (i === 3 || i === 13); strip(A, D1, rib ? .022 : .0055, ord, rib ? kRib : kD); strip(A, B, row === 0 ? .05 : .0055, ord, row === 0 ? kSill : kD);
        // little registration crosses in the glass corners
        const u1 = P(a0 + 1.2, e0 + 1.2), u2 = P(a0 + 2.6, e0 + 1.2), u3 = P(a0 + 1.2, e0 + 2.6); strip(u1, u2, .003, ord, kSill); strip(u1, u3, .003, ord, kSill);
      }
    }
    for (const a of [-168.75, 168.75]) for (let row = 1; row < 6; row++) strip(P(a, E[row], 1.88), P(a, E[row + 1], 1.88), .05, 1, kSill);
    for (const a of [146.25, -146.25]) for (let row = 1; row < 6; row++) strip(P(a, E[row], 1.89), P(a, E[row + 1], 1.89), .04, 1, kRib);
    const attr = (g: THREE.BufferGeometry, k: string, a: number[], n: number) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    const dg = new THREE.BufferGeometry(); attr(dg, 'position', pos, 3); attr(dg, 'aUv', uv, 2); attr(dg, 'aPan', pan, 4);
    add(dg, new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: DOME_V, fragmentShader: DOME_F, side: THREE.DoubleSide }), 1);
    const sg = new THREE.BufferGeometry(); attr(sg, 'position', sp, 3); attr(sg, 'aO', sO, 1); attr(sg, 'aK', sK, 3);
    add(sg, new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: SEAM_V, fragmentShader: SEAM_F, side: THREE.DoubleSide }), 2);
    const yg = new THREE.BufferGeometry(); attr(yg, 'position', dayP, 3); attr(yg, 'color', dayC, 3); this.day = add(yg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    const hm = (this.group.children[0] as THREE.Mesh).material as THREE.Material, bg = solid.build(); attr(bg, 'aG', new Array(bg.attributes.position.count).fill(0), 1);
    const hullMesh = this.group.children[0] as THREE.Mesh; hullMesh.geometry = mergeGeometries([hullMesh.geometry, bg], false)!;
    this.leaves = new THREE.InstancedMesh(leaf.build(), hm, 2); this.leaves.frustumCulled = false; this.group.add(this.leaves);
  }

  private buildHull() {
    const P = new Parts(), r = rng(21), b = P.p(0), HP = Math.PI / 2, dk = 0x2b303b, md = 0x59626f, lt = 0x9aa2ae, pad = 0x3c3a42, or = 0xd9772b, ye = 0xe0a52e;
    // floor pan + pylon down through the glass
    b.cyl(.62, .56, .07, md, [0, -1.27, -.2], undefined, 16).cyl(.5, .5, .02, dk, [0, -1.225, -.2], undefined, 16).cyl(.2, .3, .5, md, [0, -1.5, .05], undefined, 10).box(.5, .06, .5, md, [0, -1.28, -.72]);
    for (let i = 0; i < 6; i++) b.box(.44, .012, .02, lt, [0, -1.245, -.56 - i * .06]);
    // seat
    b.box(.5, .13, .5, pad, [0, -.83, .02]).box(.4, .03, .4, 0x55515c, [0, -.755, .01]).box(.09, .14, .5, dk, [-.27, -.8, .02]).box(.09, .14, .5, dk, [.27, -.8, .02]).cyl(.12, .16, .4, md, [0, -1.05, .05], undefined, 10);
    b.box(.5, .78, .13, pad, [0, -.4, .34], [.14, 0, 0]).box(.1, .74, .2, dk, [-.28, -.4, .31], [.14, 0, 0]).box(.1, .74, .2, dk, [.28, -.4, .31], [.14, 0, 0]).box(.26, .17, .1, pad, [0, .02, .4], [.14, 0, 0]).box(.28, .03, .1, or, [0, .115, .415], [.14, 0, 0]).box(.24, .7, .3, md, [0, -.4, .55]);
    for (let i = 0; i < 5; i++) b.box(.38, .015, .02, 0x24232a, [0, -.65 + i * .13, .305 + i * .018 - .02], [.14, 0, 0]);
    for (const s of [-1, 1]) b.box(.055, .62, .015, or, [s * .13, -.4, .262], [.14, 0, s * .05]).box(.055, .02, .3, or, [s * .12, -.735, .1]).box(.07, .05, .03, lt, [s * .13, -.55, .235], [.14, 0, 0]);
    for (const s of [-1, 1]) {
      // armrests + side consoles
      b.box(.11, .07, .46, dk, [s * .37, -.6, .02]).box(.1, .025, .4, pad, [s * .37, -.555, .04]).box(.07, .3, .08, md, [s * .4, -.75, .1]).cyl(.05, .05, .05, lt, [s * .37, -.585, -.14], [0, 0, HP], 10);
      b.box(.3, .34, .95, dk, [s * .66, -.74, -.2]).taper(.34, .1, .98, .9, .96, md, [s * .66, -.54, -.2]).box(.02, .02, .94, ye, [s * .515, -.5, -.2]);
      for (let i = 0; i < 26; i++) { const x = s * (.56 + (i % 4) * .063), z = .16 - (i >> 2) * .09, k = r(); if (k < .3) b.cyl(.004, .005, .03, lt, [x, -.475, z], [.4, 0, 0], 5).cyl(.011, .011, .006, md, [x, -.488, z], undefined, 8); else if (k < .5) b.cyl(.014, .016, .016, 0x14161c, [x, -.482, z], undefined, 10).box(.003, .003, .012, 0xffffff, [x, -.473, z - .006]); else P.p(s < 0 ? 1 : 3).box(.026, .012, .02, [0x2fb8e8, 0xf0a020, 0x38e070, 0xe04028, 0xd8e8f0][r() * 5 | 0], [x, -.484, z]); }
      // switch housings
      const f = this.fsw[s < 0 ? 0 : 2], e = eulerOf(f), p = SW[s < 0 ? 0 : 2]; b.box(.18, .15, .05, md, [p[0] * 1.05, p[1] * 1.05, p[2] * 1.05], e).box(.15, .012, .06, ye, [p[0] * 1.04 , p[1] * 1.04 + .066, p[2] * 1.04], e).box(.07, .3, .07, dk, [p[0] * 1.15, p[1] - .2, p[2] * 1.12]);
      // dashboard wings with displays
      const f2 = s < 0 ? this.fl : this.fr, e2 = eulerOf(f2), o = f2.o, n = o.clone().normalize(); b.box(.235, .195, .05, md, [o.x + n.x * .042, o.y + n.y * .042, o.z + n.z * .042], e2).box(.215, .175, .02, 0x05080c, [o.x + n.x * .014, o.y + n.y * .014, o.z + n.z * .014], e2).box(.24, .012, .05, lt, [o.x + n.x * .02 + f2.u.x * .1, o.y + n.y * .02 + f2.u.y * .1, o.z + n.z * .02 + f2.u.z * .1], e2);
      b.box(.12, .5, .12, dk, [s * .34, -.76, -.86], [.2, 0, 0]).box(.26, .12, .2, dk, [s * .36, -.6, -.86]);
      // pedals
      b.box(.13, .22, .025, lt, [s * .17, -1.12, -.86], [-.7, 0, 0]).box(.04, .04, .22, md, [s * .17, -1.17, -.95]); for (let i = 0; i < 4; i++) b.box(.12, .012, .012, dk, [s * .17, -1.185 + i * .045, -.8 - i * .038], [-.7, 0, 0]);
      // struts from consoles to the dome frame
      b.cyl(.022, .022, 1.02, md, [s * 1.15, -.86, -.55], [0, 0, s * 1.25], 8).box(.1, .08, .1, lt, [s * 1.58, -.98, -.55]);
      // status lamps along the wings
      for (let i = 0; i < 5; i++) P.p(i < 2 ? 1 : i < 4 ? 2 : 3).box(.022, .008, .01, [0x38e070, 0x2fb8e8, 0xf0a020, 0x38e070, 0xe8f4ff][i], [s * (.24 + i * .038), -.305 - i * .003, -.8 + i * .012]);
    }
    // centre pedestal, radar bezel, centre switch
    { const f = this.fc, e = eulerOf(f), o = f.o, n = o.clone().normalize(); b.cyl(.163, .175, .06, md, [o.x, o.y + n.y * .045, o.z + n.z * .045], [e[0] + HP, 0, 0], 28).cyl(.152, .152, .02, 0x05080c, [o.x, o.y + n.y * .014, o.z + n.z * .014], [e[0] + HP, 0, 0], 28).torus(.157, .007, lt, [o.x, o.y, o.z], e, 32).box(.2, .5, .16, dk, [0, -.83, -.88]).box(.24, .06, .2, md, [0, -.64, -.86]); }
    { const p = SW[1], e = eulerOf(this.fsw[1]); b.box(.18, .15, .05, md, [0, p[1] * 1.045, p[2] * 1.045], e).box(.15, .012, .06, ye, [0, p[1] * 1.04 + .06, p[2] * 1.04 - .03], e).box(.09, .42, .08, dk, [0, -.78, -.6], [.25, 0, 0]); }
    P.p(4).box(.02, .008, .02, 0xff2010, [-.02, -.296, -.86]).box(.02, .008, .02, 0xff2010, [.02, -.296, -.86]); b.box(.09, .012, .035, dk, [0, -.303, -.86]);
    // overhead unit hanging from the crown
    b.box(.56, .07, .26, dk, [0, .66, -.42], [.5, 0, 0]).box(.6, .02, .3, md, [0, .705, -.44], [.5, 0, 0]).cyl(.03, .03, 1.15, md, [0, 1.22, -.42], undefined, 8).box(.62, .03, .03, ye, [0, .585, -.53], [.5, 0, 0]);
    for (let i = 0; i < 14; i++) { const x = -.23 + (i % 7) * .077, y = .625 + (i > 6 ? .05 : 0), z = -.42 + (i > 6 ? .07 : -.04); (i % 3 ? P.p(1 + i % 3) : b).box(.03, .02, .02, i % 3 ? [0x2fb8e8, 0xf0a020, 0x38e070][i % 3] : lt, [x, y - .02, z], [.5, 0, 0]); }
    P.p(6).cyl(.05, .055, .05, 0x5a1510, [-.34, .62, -.5], undefined, 12).cyl(.05, .055, .05, 0x5a1510, [.34, .62, -.5], undefined, 12);
    // cable looms
    for (const s of [-1, 1]) b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[s * .5, -.9, .3], [s * .75, -1.1, .55], [s * .7, -.6, 1.1], [s * .72, .1, 1.45]].map(p => new THREE.Vector3(...p))), 16, .022, 6), s < 0 ? or : 0x1c1f27).add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[s * .25, .68, -.4], [s * .5, 1.0, .1], [s * .55, 1.0, .9], [s * .6, .7, 1.45]].map(p => new THREE.Vector3(...p))), 16, .016, 5), dk);
    return P.build();
  }
}

/** GB per glow channel, merged with an `aG` attribute (0 plain, 1-3 power stage, 4 standby, 5 sticks, 6 alarm, 7+ switch) */
class Parts {
  private m = new Map<number, GB>();
  p(id: number): GB; p(id: number, f: (b: GB) => unknown): this;
  p(id: number, f?: (b: GB) => unknown): GB | this { let b = this.m.get(id); if (!b) this.m.set(id, b = new GB()); if (f) { f(b); return this; } return b; }
  build() { const gs = [...this.m].map(([id, b]) => { const g = b.build(); g.setAttribute('aG', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(id), 1)); return g; }); return gs.length > 1 ? mergeGeometries(gs, false)! : gs[0]; }
}
const smooth01 = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const q2 = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), _e = new THREE.Euler(), s2 = new THREE.Vector3();
const _g: Frame = { o: new THREE.Vector3(), r: new THREE.Vector3(), u: new THREE.Vector3() };
function facing2(o: THREE.Vector3) { _g.o.copy(o); s2.copy(o).negate().normalize(); _g.r.crossVectors(UP, s2).normalize(); _g.u.crossVectors(s2, _g.r); _g.o.addScaledVector(s2, .04); return _g; }
const pad3 = (n: number) => String(Math.round(n) % 360).padStart(3, '0');
/** fluorescent style strike-up */
const flick = (x: number) => x <= 0 ? 0 : x >= .45 ? 1 : (Math.sin(x * 95) > .1 ? .9 : .15) * (.4 + x);

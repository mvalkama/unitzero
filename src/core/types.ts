import type { Vector3, Quaternion, Vector2, Object3D, Scene, PerspectiveCamera, WebGLRenderer, Color, Group } from 'three';

export type Team = 'ally' | 'enemy' | 'neutral';
export type ModeName = 'foot' | 'car' | 'heli' | 'mech';

/** Anything that can be shot. Vertical capsule: `pos` is the BOTTOM centre (feet). */
export interface Target {
  team: Team;
  kind: 'infantry' | 'drone' | 'mech' | 'vehicle' | 'player';
  pos: Vector3; vel: Vector3;
  radius: number; height: number;
  hp: number; maxHp: number; alive: boolean;
  takeDamage(amount: number, point: Vector3, dir: Vector3, source?: Target | null): void;
}

export interface RayHit { t: number; point: Vector3; normal: Vector3; kind: 'ground' | 'building' | 'static'; id?: number }

/** Axis aligned solid. Mutate min/max for moving platforms. Top surface is walkable. */
export interface Collider { min: Vector3; max: Vector3; enabled: boolean; tag?: string }

export interface Ladder { x: number; z: number; yBottom: number; yTop: number; /** unit dir from ladder out to climber */ normal: Vector3; /** where climber is put at the top (feet) */ topExit: Vector3; enabled: boolean }

export interface WorldAPI {
  group: Group;
  colliders: Collider[];             // dynamic / extra colliders. push to add.
  ladders: Ladder[];
  addCollider(min: Vector3, max: Vector3, tag?: string): Collider;
  /** bare terrain height */
  groundHeight(x: number, z: number): number;
  /** highest walkable surface (terrain, collider top, building roof, rubble) at x,z whose top is <= maxY */
  floorHeight(x: number, z: number, maxY: number): number;
  raycast(o: Vector3, d: Vector3, maxDist: number, ignoreBuildings?: boolean): RayHit | null;
  /** push a vertical capsule (pos = feet) out of solids horizontally. stepUp: solids whose top is < pos.y+stepUp are ignored. returns true if it touched something */
  resolve(pos: Vector3, radius: number, height: number, stepUp?: number): boolean;
  /** damage buildings in a sphere. Big weapons bring them down. returns number of buildings that started collapsing */
  damageAt(point: Vector3, radius: number, amount: number, dir?: Vector3): number;
  /** force the building nearest to (x,z) within maxDist to collapse, toppling towards dir if given. */
  collapseNear(x: number, z: number, maxDist: number, dir?: Vector3): boolean;
  /** remaining (standing) buildings */
  buildings: { id: number; min: Vector3; max: Vector3; standing: boolean }[];
  /** street furniture hit by a vehicle; returns the fraction of its speed the hit costs */
  knock(pos: Vector3, vel: Vector3, radius: number): number;
  /** how deep a point is under water, 0 = dry */
  wet(pos: Vector3): number;
  /** scorch mark on the bridge deck, null removes it */
  crater(pos: Vector3 | null): void;
  reset(): void;
  update(dt: number): void;
}

export interface FXAPI {
  /** size = visual fireball radius in metres. grenade 3, car 5, building/mech 14, reactor 40 */
  explosion(pos: Vector3, size: number): void;
  muzzle(pos: Vector3, dir: Vector3, size: number, color?: number): void;
  sparks(pos: Vector3, normal: Vector3, count: number, size: number, color?: number): void;
  dust(pos: Vector3, size: number, count?: number): void;
  smokeColumn(pos: Vector3, size: number, seconds: number): void;
  /** bouncing chunks */
  debris(pos: Vector3, size: number, count: number, color?: number): void;
  /** a persistent glowing beam/flash line for `life` seconds */
  beam(a: Vector3, b: Vector3, width: number, color: number, life: number): void;
  shockwave(pos: Vector3, radius: number, color?: number): void;
  /** call every frame for things that leave smoke/fire trails (missiles, thrusters) */
  trail(pos: Vector3, size: number, color: number, life?: number): void;
  thruster(pos: Vector3, dir: Vector3, size: number, color?: number): void;
  /** instanced tracer bolts, call every frame per live projectile (immediate mode) */
  bolt(pos: Vector3, dir: Vector3, length: number, width: number, color: number): void;
  update(dt: number): void;
}

export interface LoopHandle { set(p: { volume?: number; rate?: number; pos?: Vector3 }): void; stop(fade?: number): void }
export type MusicState = 'none' | 'tension' | 'foot' | 'drive' | 'hangar' | 'boot' | 'mech' | 'boss' | 'victory' | 'ascent' | 'space' | 'finale';
export interface VoiceCue { when(): boolean; max: number; start?(): void; /** spoken by somebody standing here, not over the radio */ from?: Vector3 }
export interface AudioAPI {
  resume(): Promise<void>;
  /** one shot. with pos = spatialised with distance falloff (`size` metres = distance at which it's still full volume). */
  play(name: string, o?: { pos?: Vector3; volume?: number; rate?: number; size?: number; delay?: number }): void;
  loop(name: string, o?: { pos?: Vector3; volume?: number; rate?: number; size?: number }): LoopHandle;
  music(state: MusicState, fade?: number): void;
  /** prerecorded voice line, queued. returns estimated duration seconds; shows subtitle through G.subtitle */
  /** with a cue the line waits its turn AND until `when` holds, is dropped after `max` seconds, and `start` runs as it begins, so words and events stay together */
  voice(id: string, cue?: VoiceCue): number;
  setMaster(v: number): void;
  update(dt: number): void;
}

export interface FireOpts {
  origin: Vector3; dir: Vector3; speed: number; damage: number; team: Team;
  kind: 'bullet' | 'beam' | 'missile' | 'rocket' | 'grenade';
  /** collision radius + visual size in metres. rifle 0.05, mech beam 0.8, missile 0.4 */
  size: number;
  color?: number; splash?: number; life?: number; homing?: Target | null; turnRate?: number;
  source?: Target | null; gravity?: number;
}
export interface CombatAPI {
  targets: Target[];
  add(t: Target): void; remove(t: Target): void;
  fire(o: FireOpts): void;
  /** radial damage to targets + buildings. */
  splash(pos: Vector3, radius: number, damage: number, team: Team, source?: Target | null): void;
  /** closest target hit along ray, ignoring `team` */
  rayTarget(o: Vector3, d: Vector3, max: number, ignoreTeam: Team, pad?: number): { target: Target; t: number } | null;
  nearest(pos: Vector3, team: Team, max: number, kind?: Target['kind']): Target | null;
  onKill: ((t: Target, source?: Target | null) => void)[];
  /** current player body as a Target (changes with mode) */
  player: Target;
  update(dt: number): void;
}

export type Btn = 'triggerR' | 'triggerL' | 'gripR' | 'gripL' | 'a' | 'b' | 'x' | 'y' | 'stickL' | 'stickR';
export interface Hand {
  /** world-space pose. -Z of quat is pointing direction. In desktop mode emulated relative to camera. */
  pos: Vector3; quat: Quaternion; vel: Vector3;
  /** pose in rig-local metres (unaffected by rig scale) */
  localPos: Vector3; localQuat: Quaternion;
  active: boolean;
}
export interface InputAPI {
  vr: boolean;
  /** left stick / WASD. x right, y forward */
  move: Vector2;
  /** right stick. (mouse-look on desktop is applied by the rig, not reported here) */
  look: Vector2;
  /** desktop mouse delta this frame in radians */
  mouse: Vector2;
  hands: [Hand, Hand]; // [left, right]
  held(b: Btn): boolean; pressed(b: Btn): boolean; released(b: Btn): boolean;
  value(b: Btn): number; // analog 0..1 for triggers/grips
  key(code: string): boolean; keyPressed(code: string): boolean;
  haptic(hand: 0 | 1 | 2, strength: number, ms: number): void; // 2 = both
  update(dt: number): void;
}

export interface Interactable {
  /** world position getter */
  pos: () => Vector3;
  radius: number;            // metres: reach distance (use) or touch radius (touch)
  label: string;             // e.g. 'DRIVE'
  /** 'use': walk near + press A / E.  'touch': a VR hand must physically touch it (or look at it + trigger/E on desktop) */
  mode: 'use' | 'touch';
  enabled: () => boolean;
  onUse: (hand: 0 | 1) => void;
}

export interface RigAPI {
  /** Object3D holding camera + controllers. Scene child. */
  root: Group;
  camera: PerspectiveCamera;
  /** world head pose, refreshed each frame */
  headPos: Vector3; headQuat: Quaternion; headFwd: Vector3;
  /** desktop mouse yaw/pitch accumulators for free look */
  deskYaw: number; deskPitch: number;
  scale: number;
}

export interface Mode {
  name: ModeName;
  enter(): void; exit(): void;
  update(dt: number): void;
}

export interface Quality { vr: boolean; shadows: boolean; particles: number /*0..1 multiplier*/; drawDistance: number }

export interface GameGlobals {
  scene: Scene; camera: PerspectiveCamera; renderer: WebGLRenderer;
  rig: RigAPI; input: InputAPI; world: WorldAPI; fx: FXAPI; audio: AudioAPI; combat: CombatAPI;
  interactables: Interactable[];
  mode: ModeName; time: number; dt: number; quality: Quality;
  /** shake: metres of positional shake (desktop) + haptics. attenuated by distance from pos if given */
  shake(amount: number, pos?: Vector3): void;
  subtitle(text: string, seconds: number, speaker?: string): void;
  sunDir: Vector3; // direction TOWARDS the sun
}
export type { Vector3, Quaternion, Object3D, Color };

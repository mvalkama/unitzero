# MECHTEST – shared contract for all modules
Browser WebXR tech demo (Quest 2 standalone and up, plus desktop keyboard/mouse). Japanese real-robot anime feel (original designs, no
existing franchise names/logos). Core experience: SCALE. You are a slow small human on a battlefield of 18 m giants, you drive a car
under their legs, ride a gantry up a mech, climb into its dark cockpit, boot it, and *become* the giant.
Flow: foot -> car -> hangar -> gantry lift -> ladder -> cockpit boot -> launch -> mech battle. A tiltrotor is flyable too.

## Rules
- TypeScript + three r188 `WebGLRenderer` (WebGL2). Read `src/core/*.ts` first (types, layout, geo, materials, G, rng, combat, engine).
- Only create/edit files in the folder you own + `dev/<yourmodule>.html/.ts` (bench). NEVER edit `src/core` or others' folders, package.json, or git.
  If a contract is truly broken, work around it and report it. No new npm deps.
- Everything procedural: no downloaded assets, no network.
- Access other systems via `G.world, G.fx, G.audio, G.combat, G.input, G.rig, G.quality` at runtime (never at module top level). They may be stubs in your bench.
- 1 unit = 1 m, Y up, yaw 0 faces **-Z**. All models are built facing -Z.
- Quest 2 budget, WHOLE scene, 72 fps, scene drawn twice (per eye): <= ~120 draw calls and ~250k triangles per eye. Merge static geometry (GB),
  use InstancedMesh, rigid SkinnedMesh. Shared `toonVC()` / `glowVC()` materials. No post-processing, no transparent overdraw monsters,
  no per-frame allocations in hot paths (reuse temp vectors), no real-time point lights (fake glow with unlit colours / additive sprites).
- castShadow/receiveShadow may be set; shadows only exist when `G.quality.shadows` (desktop).
- Look: late-afternoon cel-shaded anime. Warm sun, blue-violet shade, off-white/navy/red/yellow accents on hero mech, olive/crimson on enemies,
  concrete/teal-glass city. Strong silhouettes, panel lines through colour changes, chunky detail. Make it look GOOD; iterate on screenshots.
- Audio names you may use (audio agent implements all): one-shots: rifle, rifle_empty, reload, grenade_throw, bullet_ricochet, explosion, explosion_big,
  explosion_huge, beam_rifle, beam_hit, saber_on, saber_off, saber_swing, saber_hit, vulcan, missile_launch, lock_tick, lock_on, mech_step, mech_step_far,
  mech_land, thruster_burst, servo, metal_hit, metal_groan, building_collapse, glass, car_door, car_start, car_horn, crash, switch, lever, button, beep,
  boot_reactor, boot_sweep, boot_online, panel_on, hatch_close, hatch_open, steam, clamp_release, alarm_short, ui_ok, footstep, jump, land, hurt, drone_fire, drone_die,
  infantry_fire, pickup, catapult, eject. Loops: car_engine, tire_skid, rotor, jet, thruster, reactor_hum, saber_hum, alarm, wind, lift_motor, hangar_ambience, city_war_ambience, fire, servo_loop.
  (unknown names must be silently ignored)

## Dev loop
- A vite dev server is ALREADY running on http://localhost:5173 (do not start/kill it). Copy dev/template.html/.ts for your bench.
- Screenshot: `node tools/shot.mjs "dev/x.html?cam=20,12,30&at=0,8,0" shots/x.png --wait 3000 --eval "js expr"` then Read the png. Own headless Chrome,
  safe in parallel. Do not use the browser-pane MCP tools. One 404 (favicon) is expected.
- Typecheck: `npx tsc --noEmit` (ignore errors in folders you do not own). Finish with zero errors in yours.
- Final reply (short): exported API as built, deviations, draw calls/tris, known issues.

# Chapter 2: orbit (src/space)
After the ground battle the mech gets a booster, launches through the clouds to orbit, fights a very fast zero-g battle and docks inside the
allied carrier KAGUYA, where the player climbs out as a small human again. Space uses its own coordinates (city is hidden, not moved).
`G.world` is swapped to a `SpaceWorld` while in space, so combat, projectiles and FX work unchanged. No gravity, no fog (engine sets it).
```ts
// src/space/index.ts
export function createSpace(scene: THREE.Scene): SpaceWorld      // built lazily, group.visible=false until setActive(true)
export interface SpaceWorld extends WorldAPI {
  setActive(on: boolean): void;                 // show/hide everything; also resets nothing
  setAscent(h: number): void;                   // 0 = just above the cloud deck, blue sky; 1 = orbit: black sky, stars, curved Earth with thin atmosphere line
  start: { pos: Vector3; quat: Quaternion };    // where the player arrives, facing the debris field
  carrier: {                                    // KAGUYA, ~420 m, allied
    group: THREE.Group;
    corridor: Vector3[];                        // world points of the approach rings, outside -> bay mouth
    mouth: Vector3; approachDir: Vector3;       // bay mouth centre, unit direction to fly INTO the bay
    cradle: { pos: Vector3; yaw: number };      // mech feet position on the deck and its yaw when docked
    footSpawn: Vector3;                         // where the pilot stands afterwards (deck, near the mech's feet)
    setDoor(open01: number): void; setGuides(on: boolean): void; // animated bay door; holographic approach rings + landing lights
  };
  cruiser: {                                    // enemy capital ship ~300 m, hidden until arrive()
    group: THREE.Group; arrive(): void;         // warps/boosts in dramatically within ~3 s
    cores: Target[];                            // 3 exposed reactor cores (kind 'vehicle', team 'enemy', hp ~900) registered in G.combat by arrive()
    alive: boolean; onDestroyed: (() => void) | null; // big chained multi-stage explosion ~7 s when all cores are dead
  };
  update(dt: number): void; reset(): void;
}
// src/space/SpaceUnit.ts : fast flying enemies
export class SpaceUnit implements Target { constructor(o: { kind: 'grunt'|'ace'|'pod'; pos: Vector3; team?: Team }); update(dt): void; dispose(): void; gone: boolean; alive ... }
```
Target convention: `pos` is the BOTTOM of a world-vertical capsule even in space (centre minus height/2), so use radius/height ~ body size (mech r 6, h 18).

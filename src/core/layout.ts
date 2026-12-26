import { Vector3 } from 'three';
/** World layout. 1 unit = 1 metre. Y up. Yaw 0 faces -Z. */
export const PITCH = 52;            // block + road
export const ROAD_W = 14;           // full width between building lots incl. 2x2m sidewalks
export const BLOCK = PITCH - ROAD_W; // 38
export const N_BLOCKS = 9;          // 9x9 blocks
export const CITY_HALF = (N_BLOCKS * PITCH) / 2; // 234
/** centre line coordinate of road i (0..9): -234,-182,-130,-78,-26,26,78,130,182,234 */
export const roadLine = (i: number) => (i - N_BLOCKS / 2) * PITCH;
/** centre coordinate of block i (0..8) : -208..208, block 4 = 0 */
export const blockCenter = (i: number) => (i - (N_BLOCKS - 1) / 2) * PITCH;

export const MECH_HEIGHT = 18;
export const PLAYER_EYE = 1.65;

/** Foot start: middle of the x=26 avenue, facing -Z (north) towards the hangar. */
export const PLAYER_START = new Vector3(26, 0, 196);
export const CAR_START = new Vector3(30, 0, 104);        // parked on right lane, facing -Z
/** Park block (block centre 52,156) is kept building-free and holds a helipad. */
export const HELIPAD = new Vector3(52, 0.3, 156);
/** Straight avenue x=26 leaves the city at z=-234 and reaches the hangar. */
export const AVENUE_X = 26;
/** Hangar building centre. Opening (bay door) faces +Z. Footprint 44 (x) by 50 (z), height 30. Door plane at z=-331. */
export const HANGAR = new Vector3(26, 0, -356);
export const HANGAR_SIZE = new Vector3(44, 30, 50);
/** Hero mech stands here (feet), facing +Z (yaw = PI). */
export const HERO_MECH = new Vector3(26, 0, -360);
/** World usable radius (open plains beyond the city). */
export const WORLD_R = 900;

/** River between the city and the hangar, running along X. b0..b1 = flat bed, z0/z1 = bank tops. */
export const RIVER = { z0: -276, b0: -271, b1: -251, z1: -246, bed: -3.4, water: -2.3 };
/** The avenue's own bridge is down; this is the one that still stands. */
export const BRIDGE_X = -26;
/** Road blocks, each in the middle of a street section. ns: the street runs north-south. */
export const BLOCKS: { x: number; z: number; ns: boolean }[] = [
  { x: 26, z: 0, ns: true }, { x: 78, z: 0, ns: true }, { x: 130, z: 0, ns: true },
  { x: 26, z: -208, ns: true }, { x: -26, z: -208, ns: true }, { x: -52, z: -234, ns: false },
];

import * as THREE from 'three';
import { AVENUE_X, BLOCKS, BRIDGE_X, HANGAR, N_BLOCKS, PITCH, RIVER, roadLine } from '../core/layout';
import { G } from '../core/G';
import { GB } from '../core/geo';
import { glowVC } from '../core/materials';

/** Finds the way through the street grid round the road blocks and shows the next turn, wherever the player strays. */
const N = N_BLOCKS + 1, id = (i: number, j: number) => j * N + i, DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const near = (v: number) => Math.max(0, Math.min(N - 1, Math.round(v / PITCH + N_BLOCKS / 2)));
const cut = (i: number, j: number, a: number, b: number) => { const x = (roadLine(i) + roadLine(a)) / 2, z = (roadLine(j) + roadLine(b)) / 2; return BLOCKS.some(k => Math.abs(k.x - x) < 2 && Math.abs(k.z - z) < 2); };
/** the intended drive; these streets count as shorter so the arrows never waver between equal ways */
const PLAN = [[26, 104], [26, 26], [-26, 26], [-26, -26], [78, -26], [78, -234], [-26, -234]];
const planned = (x0: number, z0: number, x1: number, z1: number) => { const x = (x0 + x1) / 2, z = (z0 + z1) / 2; for (let i = 1; i < PLAN.length; i++) { const [a, b] = PLAN[i - 1], [c, d] = PLAN[i]; if (x > Math.min(a, c) - 1 && x < Math.max(a, c) + 1 && z > Math.min(b, d) - 1 && z < Math.max(b, d) + 1) return true; } return false; };
export class Route {
  /** street corner to aim for next */ corner = new THREE.Vector3(); private dist = new Float32Array(N * N).fill(1e9); private next = new Int8Array(N * N).fill(-1);
  private sign: THREE.Mesh; private t = 0; private shown = -1; private wait = 0;
  constructor() {
    const gi = near(BRIDGE_X), gj = 0, open = [id(gi, gj)]; this.dist[id(gi, gj)] = 0;
    while (open.length) { open.sort((a, b) => this.dist[a] - this.dist[b]); const n = open.shift()!, i = n % N, j = (n / N) | 0; DIR.forEach(([dx, dz], k) => { const a = i + dx, b = j + dz; if (a < 0 || b < 0 || a >= N || b >= N || cut(i, j, a, b)) return; const m = id(a, b), d = this.dist[n] + PITCH * (planned(roadLine(i), roadLine(j), roadLine(a), roadLine(b)) ? .75 : 1) + (this.next[n] >= 0 && this.next[n] !== (k ^ 1) ? 6 : 0); if (d < this.dist[m]) { this.dist[m] = d; this.next[m] = k ^ 1; open.push(m); } }); }
    const g = new GB(); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) g.box(2.3, .62, .16, i === 2 ? 0xffe9a0 : 0xffb42e, [i * 1.9 - 1.9, s * .74, 0], [0, 0, -s * .72]); // three chevrons pointing +X
    this.sign = new THREE.Mesh(g.build(), glowVC()); this.sign.visible = false; this.sign.name = 'route-sign'; G.scene.add(this.sign);
  }
  hide() { this.sign.visible = false; this.shown = -1; }
  /** returns the point to mark, or null once across the river */
  update(p: THREE.Vector3, dt: number): THREE.Vector3 | null {
    this.t += dt; if (p.z < RIVER.z0 - 3) { this.hide(); return null; }
    if (p.z < RIVER.z1 + 26 && Math.abs(p.x - BRIDGE_X) < 13) { this.hide(); return this.corner.set(BRIDGE_X, 4, p.z > RIVER.z1 + 3 ? RIVER.z1 : RIVER.z0 - 4); }
    // best junction to drive to from here: the ends of the street section we are on
    const fi = p.x / PITCH + N_BLOCKS / 2, fj = p.z / PITCH + N_BLOCKS / 2, onX = Math.abs(fi - Math.round(fi)) < Math.abs(fj - Math.round(fj)); let best = -1, bd = 1e9;
    for (const s of [0, 1]) { const i = onX ? near(p.x) : Math.max(0, Math.min(N - 1, Math.floor(fi) + s)), j = onX ? Math.max(0, Math.min(N - 1, Math.floor(fj) + s)) : near(p.z), x = roadLine(i), z = roadLine(j);
      const behind = BLOCKS.some(b => b.ns === onX && (onX ? Math.abs(b.x - x) < 2 && (b.z - p.z) * (b.z - z) < 0 : Math.abs(b.z - z) < 2 && (b.x - p.x) * (b.x - x) < 0)); const d = Math.abs(p.x - x) + Math.abs(p.z - z) + this.dist[id(i, j)] + (behind ? 1e4 : 0); if (d < bd) { bd = d; best = id(i, j); } }
    // look through straight junctions to the next real turn
    let i = best % N, j = (best / N) | 0; const cx = roadLine(i), cz = roadLine(j); let inX = Math.sign(Math.round((cx - p.x) / 9)), inZ = Math.sign(Math.round((cz - p.z) / 9)); if (onX) inX = 0; else inZ = 0;
    if (!inX && !inZ && this.next[best] >= 0) [inX, inZ] = DIR[this.next[best]]; let k = this.next[id(i, j)]; while (k >= 0 && DIR[k][0] === inX && DIR[k][1] === inZ) { i += inX; j += inZ; k = this.next[id(i, j)]; }
    const now = id(i, j) * 4 + Math.max(0, k); if (now !== this.shown && this.shown >= 0 && (this.wait += dt) < .15) return this.corner; this.shown = now; this.wait = 0; // no flicker while crossing a junction
    const outX = k < 0 ? 0 : DIR[k][0], outZ = k < 0 ? -1 : DIR[k][1]; this.corner.set(roadLine(i), 5.5, roadLine(j)); 
    const s = this.sign; s.visible = true; s.position.set(roadLine(i) + inX * 8.5, 4.2, roadLine(j) + inZ * 8.5); s.rotation.y = Math.atan2(-outZ, outX); s.scale.setScalar(1 + .07 * Math.sin(this.t * 7)); return this.corner;
  }
}
export { AVENUE_X, HANGAR };

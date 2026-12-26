import * as THREE from 'three';
import { G } from '../core/G';
import type { FXAPI } from '../core/types';
import { Pool } from './pool';
import * as S from './shaders';

type V3 = THREE.Vector3;
const R = Math.random, rr = (a: number, b: number) => a + (b - a) * R();
const SMOKE = 0x8c7a80, DUST = 0xe6d5bd, TRAIL = 0xf1ebe6, MAX_DEBRIS_LIFE = 7;
interface Emitter { pos: V3; vel: V3; seen: number; carry: number; on: boolean }
interface Column { pos: V3; size: number; left: number; next: number }

/** size -> time multiplier (1 for a 3 m grenade, ~2.3 for a 14 m mech, ~4.2 for a 40 m reactor): big things move slower. */
const timeScale = (size: number) => Math.pow(Math.max(size, 0.3) / 3, 0.55);

class FX implements FXAPI {
  private now = 0; private frame = 0; private nEm = 0; private dt = 1 / 72;
  private uTime = { value: 0 }; private uSun = { value: new THREE.Vector3(-0.55, 0.55, 0.45).normalize() };
  private puffs: Pool; private spark: Pool; private glow: Pool; private bolts: Pool; private beams: Pool; private rings: Pool; private chunks: Pool;
  private boltW: Float32Array; private nb = 0;
  private col = new THREE.Color(); private d = new THREE.Vector3(); private e = new THREE.Vector3(); private t1 = new THREE.Vector3(); private t2 = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);
  private em: Emitter[] = []; private cols: Column[] = [];

  constructor(scene: THREE.Scene) {
    const hi = this.q() > 0.6, u = { uTime: this.uTime, uSun: this.uSun }, lobe = { ...u, uLobe: { value: S.lobeCube() } };
    this.puffs = new Pool('puffs', dome(hi ? 26 : 18), S.fxMaterial('puffs', S.puffVS, S.puffFS, lobe), hi ? 1500 : 750, 20);
    const kite = new THREE.BufferGeometry(); kite.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, .18, 0, -1, .18, 0, 0, 1, 0], 3)); kite.setIndex([0, 2, 1, 1, 2, 3]);
    const sm = S.fxMaterial('sparks', S.sparkVS, S.sparkFS, u); sm.side = THREE.DoubleSide;
    this.spark = new Pool('sparks', kite, sm, hi ? 700 : 350, 16);
    this.chunks = new Pool('debris', new THREE.IcosahedronGeometry(0.5, 0), S.fxMaterial('debris', S.debrisVS, S.debrisFS, u), hi ? 360 : 180, 16);
    const quad = new THREE.PlaneGeometry(2, 2);
    this.rings = new Pool('rings', annulus(56), S.fxMaterial('rings', S.ringVS, S.ringFS, u, true), 32, 16, 5);
    this.beams = new Pool('beams', ribbon(10), S.fxMaterial('beams', S.beamVS, S.beamFS, u, true), 48, 12, 6);
    this.bolts = new Pool('bolts', quad, S.fxMaterial('bolts', S.boltVS, S.boltFS, u, true), 512, 12, 7);
    this.glow = new Pool('glow', quad, S.fxMaterial('glow', S.glowVS, S.glowFS, u, true), 128, 16, 8);
    this.boltW = new Float32Array(512 * 12);
    for (const p of [this.puffs, this.spark, this.chunks, this.rings, this.beams, this.bolts, this.glow]) scene.add(p.mesh);
    for (let i = 0; i < 96; i++) this.em.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), seen: -99, carry: 0, on: false });
    for (let i = 0; i < 24; i++) this.cols.push({ pos: new THREE.Vector3(), size: 1, left: 0, next: 0 });
  }
  private q() { return G.quality?.particles ?? 1; }
  private n(k: number) { return Math.max(1, Math.round(k * (0.25 + 0.75 * this.q()))); }
  private ground(p: V3) { return G.world?.groundHeight(p.x, p.z) ?? 0; }
  /** random unit vector into d; up = 0 sphere, 1 upper hemisphere */
  private rdir(up: number, o = this.d) { const y = up ? R() : R() * 2 - 1, a = R() * 6.2832, s = Math.sqrt(1 - y * y); return o.set(Math.cos(a) * s, y, Math.sin(a) * s); }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, delay: number, life: number, r0: number, r1: number, drag: number, rise: number, color: number, heat: number, grow: number, shrink: number, wind: number) {
    const b = this.now + delay, o = this.puffs.alloc(b + life), a = this.puffs.data, c = this.col.setHex(color);
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = b; a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vz; a[o + 7] = life;
    a[o + 8] = r0; a[o + 9] = r1; a[o + 10] = R(); a[o + 11] = Math.max(drag, 0.01); a[o + 12] = c.r; a[o + 13] = c.g; a[o + 14] = c.b; a[o + 15] = rise;
    a[o + 16] = heat; a[o + 17] = grow; a[o + 18] = shrink; a[o + 19] = wind;
  }
  private flash(p: V3, shape: number, delay: number, life: number, s0: number, s1: number, color: number, pull: number, axis?: V3, len = 0) {
    const b = this.now + delay, o = this.glow.alloc(b + life), a = this.glow.data, c = this.col.setHex(color);
    a[o] = p.x; a[o + 1] = p.y; a[o + 2] = p.z; a[o + 3] = b; a[o + 4] = axis ? axis.x * len : this.ground(p); a[o + 5] = axis ? axis.y * len : 0; a[o + 6] = axis ? axis.z * len : 0; a[o + 7] = life;
    a[o + 8] = s0; a[o + 9] = s1; a[o + 10] = shape; a[o + 11] = R(); a[o + 12] = c.r; a[o + 13] = c.g; a[o + 14] = c.b; a[o + 15] = pull;
  }
  private ring(p: V3, nx: number, ny: number, nz: number, delay: number, life: number, radius: number, th: number, face: number, lift: number, color: number) {
    const b = this.now + delay, o = this.rings.alloc(b + life), a = this.rings.data, c = this.col.setHex(color);
    a[o] = p.x; a[o + 1] = p.y; a[o + 2] = p.z; a[o + 3] = b; a[o + 4] = nx; a[o + 5] = ny; a[o + 6] = nz; a[o + 7] = life;
    a[o + 8] = c.r; a[o + 9] = c.g; a[o + 10] = c.b; a[o + 11] = radius; a[o + 12] = th; a[o + 13] = face; a[o + 14] = lift; a[o + 15] = 0;
  }
  private streak(p: V3, vx: number, vy: number, vz: number, life: number, w: number, color: number, grav: number, drag: number, len: number, gy: number) {
    const o = this.spark.alloc(this.now + life), a = this.spark.data, c = this.col.setHex(color);
    a[o] = p.x; a[o + 1] = p.y; a[o + 2] = p.z; a[o + 3] = this.now; a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vz; a[o + 7] = life;
    a[o + 8] = c.r; a[o + 9] = c.g; a[o + 10] = c.b; a[o + 11] = w; a[o + 12] = grav; a[o + 13] = Math.max(drag, 0.01); a[o + 14] = len; a[o + 15] = gy;
  }
  private pushBolt(shape: number, x: number, y: number, z: number, d: V3, len: number, w: number, color: number) {
    if (this.nb >= 512) return; const o = this.nb++ * 12, a = this.boltW, c = this.col.setHex(color), l = 1 / (Math.hypot(d.x, d.y, d.z) || 1);
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = shape; a[o + 4] = d.x * l; a[o + 5] = d.y * l; a[o + 6] = d.z * l; a[o + 7] = len;
    a[o + 8] = c.r; a[o + 9] = c.g; a[o + 10] = c.b; a[o + 11] = w;
  }

  /** one ball of fire: a cluster of puffs popping outward. */
  private ball(x: number, y: number, z: number, s: number, T: number, delay: number, count: number, low: number, smoke: number) {
    const k = 5 / T;
    for (let i = 0; i < count; i++) {
      const core = i < count * 0.3, d = this.rdir(low), dist = s * (core ? rr(0.05, 0.3) : rr(0.5, 0.82)), r = s * (core ? rr(0.48, 0.6) : rr(0.28, 0.48));
      const v = dist * k, dl = delay + (core ? 0 : rr(0, 0.07) * T);
      this.puff(x, y + (low ? r * 0.35 : 0), z, d.x * v, d.y * v, d.z * v, dl, T * (core ? rr(1.5, 2.0) : rr(1.3, 2.3)), r * 0.42, r, k, s * (core ? rr(0.3, 0.5) : rr(0.16, 0.42)) / T, smoke, T * (core ? rr(0.75, 1) : rr(0.4, 0.75)), 13 / T, 0.4, s * 0.04 / T);
    }
  }
  explosion(pos: V3, size: number) {
    const s = Math.max(0.15, size), T = timeScale(s), gy = this.ground(pos), low = pos.y - gy < s * 0.45 ? 1 : 0, big = s > 8;
    const head = G.rig?.headPos, lod = head && head.distanceTo(pos) > s * 30 ? 0.5 : 1, m = (k: number) => this.n(k * lod);
    // flash: star + orb, then the orb of light lingers a moment
    this.t2.copy(pos); if (low) this.t2.y = Math.max(pos.y, gy + s * 0.35);
    this.flash(this.t2, 1, 0, 0.13 * T + 0.03, s * 1.7, s * 2.9, 0xffc23c, s * 1.6);
    this.flash(this.t2, -1, 0, 0.45 * T, s * 1.9, s * 2.6, 0xff8a30, s * 2.2);
    // fireball
    if (big) {
      this.ball(pos.x, pos.y, pos.z, s, T, 0, m(20), low, SMOKE);
      const sub = m(Math.min(7, 2 + s * 0.12)); // secondary detonations rolling through the volume
      for (let i = 0; i < sub; i++) {
        const d = this.rdir(low, this.e), q = s * rr(0.45, 0.8), dl = T * (0.1 + 0.42 * (i + R()) / sub), z = s * rr(0.24, 0.4);
        this.t1.copy(pos).addScaledVector(d, q); this.ball(this.t1.x, this.t1.y, this.t1.z, z, T * 0.8, dl, m(6), 0, SMOKE);
        this.flash(this.t1, 1, dl, 0.12 * T, z * 1.1, z * 1.8, 0xffb030, z);
      }
    } else this.ball(pos.x, pos.y, pos.z, s, T, 0, m(s < 1 ? 6 : 8 + s * 1.3), low, SMOKE);
    // smoking tendrils flung out ahead of the ball
    const ten = s < 1 ? 0 : m(big ? 7 : 5), seg = big ? 7 : 5;
    for (let j = 0; j < ten; j++) {
      const d = this.rdir(low, this.e); if (low) { d.y = 0.25 + d.y * 0.75; d.normalize(); } const reach = s * rr(1.0, 1.5);
      for (let i = 0; i < seg; i++) {
        const f = (i + 1) / seg, dd = reach * (0.35 + 0.65 * f), r = s * 0.17 * (1.15 - 0.75 * f), dl = T * 0.2 * f * f;
        this.puff(pos.x + d.x * dd * 0.8, pos.y + d.y * dd * 0.8 - s * 0.1 * f * f, pos.z + d.z * dd * 0.8, d.x * dd * 0.2 * 5 / T, d.y * dd * 0.2 * 5 / T, d.z * dd * 0.2 * 5 / T, dl, T * rr(0.9, 1.3) * (1.1 - 0.3 * f), r * 0.35, r, 5 / T, -s * 0.05 / T, 0xb3a09c, T * 0.3 * (0.6 + f * 0.6), 10 / T, 0.25, 0);
      }
    }
    // shock ring(s)
    this.ring(pos, 0, 1, 0, 0, 0.36 * T, s * 2.1, 0.13, 1, 0, 0xffd9a0);
    if (low && s > 1) { this.t1.set(pos.x, gy + 0.05 + s * 0.02, pos.z); this.ring(this.t1, 0, 1, 0, 0.03 * T, 0.6 * T, s * 2.7, 0.22, 0, 0.5, 0xffe3bd); this.surge(this.t1, s * 1.15, m(big ? 18 : 12), T * 0.85, 0.12 * T); }
    else if (big) { const d = this.rdir(1, this.e); d.y += 1.2; d.normalize(); this.ring(pos, d.x, d.y, d.z, 0.04 * T, 0.7 * T, s * 2.5, 0.22, 0, 0.1, 0xffd0a0); }
    // sparks
    const ns = m(Math.min(46, 12 + s * 1.6)), vs = s * 5.2 / T;
    for (let i = 0; i < ns; i++) { const d = this.rdir(low), v = vs * rr(0.6, 1.6); this.streak(pos, d.x * v, d.y * v, d.z * v, T * rr(0.45, 1.15), s * rr(0.012, 0.026), R() < 0.4 ? 0xffe070 : 0xff8c28, 2.2 * s / (T * T), 1.6 / T, 0.09 * T, gy); }
  }
  /** ground-hugging ring of rolling dust */
  private surge(p: V3, s: number, count: number, T: number, delay: number) {
    const a0 = R() * 6.28, k = 3 / T;
    for (let i = 0; i < count; i++) {
      const a = a0 + (i + rr(-0.3, 0.3)) / count * 6.2832, dist = s * rr(0.85, 1.25), r = s * rr(0.17, 0.31), v = dist * k, c = Math.cos(a), z = Math.sin(a);
      this.puff(p.x + c * s * 0.3, p.y + r * 0.3, p.z + z * s * 0.3, c * v, 0, z * v, delay + R() * 0.06 * T, T * rr(1.5, 2.4), r * 0.25, r, k, s * 0.05 / T, DUST, 0, 4 / T, 0.35, s * 0.03 / T);
    }
  }
  muzzle(pos: V3, dir: V3, size: number, color = 0xffb040) {
    const T = Math.pow(size, 0.3), d = this.e.copy(dir).normalize();
    this.flash(pos, 2, 0, 0.065 * T, size * 0.6, size * 0.75, color, 0, d, size * rr(1.2, 1.6));
    this.flash(pos, 1, 0, 0.05 * T, size * 0.5, size * 0.7, color, size * 0.1);
    if (size > 0.8) for (let i = this.n(4); i > 0; i--) { const v = size * rr(0.6, 2.6), r = size * rr(0.12, 0.2); this.puff(pos.x, pos.y, pos.z, d.x * v + rr(-.4, .4) * size, d.y * v + rr(-.2, .4) * size, d.z * v + rr(-.4, .4) * size, 0.03, rr(0.5, 0.8) * T, r * 0.3, r, 3.5, size * 0.12, TRAIL, 0.07, 10, 0.3, 0); }
  }
  sparks(pos: V3, normal: V3, count: number, size: number, color = 0xffc050) {
    const v0 = 9 * Math.sqrt(size), T = 0.55 * Math.pow(size, 0.35), gy = this.ground(pos);
    this.t1.copy(pos).addScaledVector(normal, size * 0.05); this.flash(this.t1, 1, 0, 0.07 * Math.max(0.7, T * 2), size * 0.5, size * 1.1, color, size * 0.4);
    for (let i = this.n(count); i > 0; i--) { const d = this.rdir(0), v = v0 * rr(0.35, 1.3); d.addScaledVector(normal, 1.05).normalize(); this.streak(this.t1, d.x * v, d.y * v, d.z * v, T * rr(0.5, 1.2), 0.055 * size * rr(0.6, 1.2), color, 9.8, 1.2, 0.07, gy); }
  }
  dust(pos: V3, size: number, count = 14) {
    const T = timeScale(size) * 1.25; this.surge(pos, size, this.n(count), T, 0);
    for (let i = this.n(count * 0.4); i > 0; i--) { const r = size * rr(0.2, 0.36), a = R() * 6.28, q = size * R() * 0.4, k = 2.5 / T; this.puff(pos.x + Math.cos(a) * q, pos.y + r * 0.3, pos.z + Math.sin(a) * q, Math.cos(a) * q * k, size * 0.5 * R() * k, Math.sin(a) * q * k, R() * 0.1 * T, T * rr(1.3, 2.1), r * 0.3, r, k, size * 0.08 / T, DUST, 0, 4 / T, 0.35, size * 0.05 / T); }
  }
  smokeColumn(pos: V3, size: number, seconds: number) {
    let c = this.cols[0]; for (const k of this.cols) if (k.left < c.left) c = k;
    c.pos.copy(pos); c.size = size; c.left = seconds; c.next = 0;
  }
  private columnPuff(c: Column) {
    const s = c.size, T = timeScale(s), life = 8 * T * rr(0.85, 1.15), r = s * rr(0.5, 0.72), rise = s * 1.4 / T, a = R() * 6.28, q = s * 0.22 * R();
    this.puff(c.pos.x + Math.cos(a) * q, c.pos.y + r * 0.2, c.pos.z + Math.sin(a) * q, Math.cos(a) * q * 0.4, rise * 0.6, Math.sin(a) * q * 0.4, 0, life, s * 0.3, r * 2.1, 0.7, rise, 0x7d6e74, 0.75 * T * rr(0.6, 1.3), 0.32 / T, 0.6, rise * 0.4);
    return life / this.n(30);
  }
  debris(pos: V3, size: number, count: number, color = 0x9a958c) {
    const gy = this.ground(pos), v0 = Math.sqrt(9.8 * size * 1.6), a = this.chunks.data;
    for (let i = this.n(count); i > 0; i--) {
      const life = Math.min(MAX_DEBRIS_LIFE, rr(2.4, 3.6) * Math.pow(size, 0.3)), o = this.chunks.alloc(this.now + life), d = this.rdir(1), v = v0 * rr(0.45, 1.15), c = this.col.setHex(color), z = size * (R() < 0.2 ? rr(0.13, 0.2) : rr(0.04, 0.11));
      a[o] = pos.x + d.x * size * 0.15; a[o + 1] = Math.max(gy + z * 0.4, pos.y + d.y * size * 0.15); a[o + 2] = pos.z + d.z * size * 0.15; a[o + 3] = this.now; a[o + 4] = d.x * v; a[o + 5] = (0.35 + 0.65 * d.y) * v; a[o + 6] = d.z * v; a[o + 7] = life;
      a[o + 8] = c.r; a[o + 9] = c.g; a[o + 10] = c.b; a[o + 11] = z; a[o + 12] = gy; a[o + 13] = rr(3, 9) / Math.pow(size, 0.35); a[o + 14] = R(); a[o + 15] = 0;
    }
  }
  beam(a: V3, b: V3, width: number, color: number, life: number) {
    if (life <= 0.03) { this.d.copy(b).sub(a); this.pushBolt(4, b.x, b.y, b.z, this.d, this.d.length(), width, color); return; } // blade / per-frame use
    const o = this.beams.alloc(this.now + life), z = this.beams.data, c = this.col.setHex(color);
    z[o] = a.x; z[o + 1] = a.y; z[o + 2] = a.z; z[o + 3] = this.now; z[o + 4] = b.x; z[o + 5] = b.y; z[o + 6] = b.z; z[o + 7] = life; z[o + 8] = c.r; z[o + 9] = c.g; z[o + 10] = c.b; z[o + 11] = width;
    this.flash(a, 0, 0, life * 0.8, width * 2.6, width * 1.6, color, width); this.flash(b, 1, 0, life * 0.7, width * 2.4, width * 3.4, color, width);
  }
  shockwave(pos: V3, radius: number, color = 0xffe3bd) {
    const T = timeScale(radius * 0.5), gy = this.ground(pos), low = pos.y - gy < radius * 0.3; this.t2.copy(pos); if (low) this.t2.y = Math.max(pos.y, gy + 0.05 + radius * 0.01);
    this.ring(this.t2, 0, 1, 0, 0, 0.6 * T, radius, 0.32, 0, 0.5, color); this.ring(this.t2, 0, 1, 0, 0.1 * T, 0.6 * T, radius * 0.7, 0.2, 0, 0.5, color);
    if (!low) this.ring(this.t2, 0, 1, 0, 0, 0.45 * T, radius, 0.16, 1, 0, color);
  }
  trail(pos: V3, size: number, color: number, life = 0.9) {
    // no emitter id in the API: associate by predicted position so puffs are spaced by DISTANCE (a neat row), not by frame
    let best: Emitter | null = null, bd = 1e9, free: Emitter | null = null;
    for (const e of this.em) {
      if (!e.on) { free ??= e; continue; } if (e.seen === this.frame) continue;
      const p = this.t1.copy(e.pos).addScaledVector(e.vel, this.dt), q = p.distanceToSquared(pos), sp = e.vel.length(), lim = size * 4 + (sp > 0 ? 0.5 + sp * this.dt * 1.2 : 6);
      if (q < bd && q < lim * lim) { bd = q; best = e; }
    }
    this.up.set(0, 1, 0);
    if (!best) { if (!free) return; best = free; best.on = true; best.pos.copy(pos); best.vel.set(0, 0, 0); best.carry = 0; best.seen = this.frame; return; }
    const step = this.t1.copy(pos).sub(best.pos), len = step.length(), sp = len / Math.max(this.dt, 1e-3), n = Math.min(this.n(36), Math.max(8, 0.6 * this.puffs.cap / Math.max(1, this.nEm))), L = Math.min(life * 1.5, Math.max(life * 0.6, n * size * 6 / Math.max(sp, 1)));
    const gap = Math.max(size * 0.85, sp * L / n), r = Math.min(size * 3.4, Math.max(size * 0.95, gap * 0.66));
    if (len > 1e-4) {
      const ux = step.x / len, uy = step.y / len, uz = step.z / len; let c = best.carry + len, k = 0;
      while (c >= gap && k++ < 5) {
        c -= gap; const b = c + size * 3.2, w = R() < 0.5 ? 1 : 0.78; // spawn behind the body
        this.puff(pos.x - ux * b, pos.y - uy * b, pos.z - uz * b, ux * sp * 0.05 + rr(-.5, .5) * size, uy * sp * 0.05 + rr(-.3, .6) * size, uz * sp * 0.05 + rr(-.5, .5) * size, 0, L * rr(0.85, 1.1), size * 0.3, r * w, 2.5, size * 0.15, TRAIL, L * 0.13, 5 / L, 0.3, size * 0.1);
      }
      best.carry = Math.min(c, gap); const b = size * 3.1; this.pushBolt(3, pos.x - ux * b, pos.y - uy * b, pos.z - uz * b, this.up, 0, size * 5, color);
    }
    best.vel.copy(step).divideScalar(Math.max(this.dt, 1e-3)); best.pos.copy(pos); best.seen = this.frame;
  }
  thruster(pos: V3, dir: V3, size: number, color = 0x4fb4ff) {
    const L = size * rr(3.1, 3.9), l = L / (dir.length() || 1);
    this.pushBolt(2, pos.x + dir.x * l, pos.y + dir.y * l, pos.z + dir.z * l, dir, L, size, color); this.pushBolt(3, pos.x, pos.y, pos.z, dir, 0, size * 1.9, color);
  }
  bolt(pos: V3, dir: V3, length: number, width: number, color: number) {
    const r = color >> 16 & 255, g = color >> 8 & 255, b = color & 255, grey = Math.max(r, g, b) - Math.min(r, g, b) < 24 && length < width * 8; // unsaturated + stubby = missile hull
    this.pushBolt(grey ? 1 : 0, pos.x, pos.y, pos.z, dir, length, width, color);
  }
  update(dt: number) {
    this.now += dt; if (dt > 0) this.dt = dt; this.frame++;
    this.nEm = 0; for (const e of this.em) if (e.on) { if (this.frame - e.seen > 3) e.on = false; else this.nEm++; }
    for (const c of this.cols) if (c.left > 0) { c.left -= dt; c.next -= dt; if (c.next <= 0) c.next += this.columnPuff(c); }
    this.puffs.sweep(this.now); this.spark.sweep(this.now); this.glow.sweep(this.now); this.beams.sweep(this.now); this.rings.sweep(this.now); this.chunks.sweep(this.now);
    if (this.nb) { const a = this.bolts.data, w = this.boltW; for (let i = 0, n = this.nb * 12; i < n; i++) a[i] = w[i]; this.bolts.touch(0, this.nb); }
    this.bolts.show(this.nb); this.nb = 0;
    if (this.now > 1800 && !(this.puffs.count + this.spark.count + this.glow.count + this.beams.count + this.rings.count + this.chunks.count)) this.now = 0; // keep float precision
    this.uTime.value = this.now; if (G.sunDir) this.uSun.value.copy(G.sunDir);
  }
}
/** Eye-facing half ball: 3 tris per segment, round silhouette. z = towards the viewer. */
function dome(seg: number) {
  const p = [0, 0, 1], ix: number[] = [], A = [0.85, 1.6];
  A.forEach(a => { for (let i = 0; i < seg; i++) { const b = i / seg * Math.PI * 2; p.push(Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)); } });
  for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, a = 1 + i, b = 1 + j, c = a + seg, d = b + seg; ix.push(0, a, b, a, c, d, a, d, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
function annulus(seg: number) {
  const p: number[] = [], ix: number[] = [];
  for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; p.push(Math.cos(a), Math.sin(a), 0, Math.cos(a), Math.sin(a), 1); if (i < seg) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
function ribbon(seg: number) {
  const p: number[] = [], ix: number[] = [];
  for (let i = 0; i <= seg; i++) { p.push(-1, i / seg, 0, 1, i / seg, 0); if (i < seg) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
export function createFX(scene: THREE.Scene): FXAPI { return new FX(scene); }

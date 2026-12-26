// Tiny offline DSP toolkit used by every render script. Mono signals are Float32Array, stereo is [L, R].
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
export const SR = 48000, TAU = Math.PI * 2, FF = '/opt/homebrew/bin/ffmpeg';
export const OUT = new URL('../../node_modules/.cache/mechaudio/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
let S = 1;
export const seed = s => { S = (typeof s === 'string' ? [...s].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619), 2166136261) : s) >>> 0; };
export const rnd = () => { S = (S + 0x6D2B79F5) | 0; let t = Math.imul(S ^ (S >>> 15), 1 | S); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const R = (a, b) => a + (b - a) * rnd();
export const rs = () => rnd() * 2 - 1;
export const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.87;
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const len = s => Math.max(1, Math.round(s * SR));
export const buf = s => new Float32Array(len(s));
export const midi = m => 440 * 2 ** ((m - 69) / 12);
export const cents = c => 2 ** (c / 1200);
export const db = d => 10 ** (d / 20);
/** fill by function of time */
export const gen = (s, f) => { const o = buf(s); for (let i = 0; i < o.length; i++) o[i] = f(i / SR, i); return o; };
export const mul = (x, f) => { const o = new Float32Array(x.length); if (typeof f === 'number') for (let i = 0; i < x.length; i++) o[i] = x[i] * f; else for (let i = 0; i < x.length; i++) o[i] = x[i] * f(i / SR); return o; };
/** dst += src at time t */
export const add = (d, s, t = 0, g = 1) => { const o = Math.round(t * SR); const n = Math.min(s.length, d.length - o); for (let i = Math.max(0, -o); i < n; i++) d[o + i] += s[i] * g; return d; };
export const mix = (sec, ...layers) => { const d = buf(sec); for (const [s, t = 0, g = 1] of layers) add(d, s, t, g); return d; };
export const peakOf = x => { let p = 0; for (const v of x) { const a = v < 0 ? -v : v; if (a > p) p = a; } return p; };
export const norm = (x, p = 0.89) => mul(x, p / (peakOf(x) || 1));
let PER = 0; // when set, white() repeats with this period so that noise driven loops stay seamless
export const periodic = (n, f) => { PER = n; const r = f(); PER = 0; return r; };
export const white = s => { const o = gen(s, () => rs()); if (PER) for (let i = PER; i < o.length; i++) o[i] = o[i - PER]; return o; };
export const pink = s => { let a = 0, b = 0, c = 0; return gen(s, () => { const w = rs(); a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; return (a + b + c + w * .1848) * .3; }); };
/** exponential envelope: attack a (s), then decay with time-constant tau */
export const env = (a, tau, hold = 0) => t => t < a ? t / a : t < a + hold ? 1 : Math.exp(-(t - a - hold) / tau);
export const lerpPts = pts => t => { if (t <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i]; return x + (y - x) * (t - a) / (b - a); } return pts[pts.length - 1][1]; };
export const fade = (x, i = 0.001, o = 0.02) => { const a = len(i), b = len(o), n = x.length; for (let k = 0; k < a && k < n; k++) x[k] *= k / a; for (let k = 0; k < b && k < n; k++) x[n - 1 - k] *= k / b; return x; };

/** TPT state variable filter. fc may be a function of time. type lp hp bp peak(g=dB) */
export function filt(x, type, fc, q = 0.707, gdb = 0) {
  const o = new Float32Array(x.length), fn = typeof fc === 'function', k = 1 / q, A = db(gdb) - 1;
  let a = 0, b = 0, g = 0, a1 = 0, a2 = 0, a3 = 0;
  const set = f => { g = Math.tan(Math.PI * clamp(f, 8, SR * 0.47) / SR); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; };
  if (!fn) set(fc);
  const m = type === 'lp' ? 0 : type === 'hp' ? 1 : type === 'bp' ? 2 : 3;
  for (let i = 0; i < x.length; i++) {
    if (fn && (i & 15) === 0) set(fc(i / SR));
    const v3 = x[i] - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b;
    o[i] = m === 0 ? v2 : m === 1 ? x[i] - k * v1 - v2 : m === 2 ? k * v1 : x[i] + A * k * v1;
  }
  return o;
}
export const lp = (x, f, q) => filt(x, 'lp', f, q), hp = (x, f, q) => filt(x, 'hp', f, q), bp = (x, f, q = 1) => filt(x, 'bp', f, q), pk = (x, f, q, g) => filt(x, 'peak', f, q, g);
export const lp4 = (x, f) => lp(lp(x, f, 0.54), f, 1.31), hp4 = (x, f) => hp(hp(x, f, 0.54), f, 1.31);
/** apply a causal process to periodic signal so that the result is periodic too */
export const circ = (x, fn) => { const n = x.length, d = new Float32Array(2 * n); d.set(x); d.set(x, n); return periodic(n, () => fn(d)).slice(n, 2 * n); };
export const sat = (x, d = 2) => { const o = new Float32Array(x.length), n = Math.tanh(d); for (let i = 0; i < x.length; i++) o[i] = Math.tanh(x[i] * d) / n; return o; };

const FIR = (() => { const n = 64, h = new Float32Array(n); let s = 0; for (let i = 0; i < n; i++) { const t = i - (n - 1) / 2, w = .42 - .5 * Math.cos(TAU * i / (n - 1)) + .08 * Math.cos(2 * TAU * i / (n - 1)); h[i] = Math.sin(Math.PI * t * .23) / (Math.PI * t) * w; s += h[i]; } return h.map(v => v / s); })();
/** 4x oversampled waveshaper */
export function shape(x, fn) {
  const n = x.length, up = new Float32Array(n * 4 + 64), o = new Float32Array(n);
  for (let i = 0; i < n; i++) for (let p = 0; p < 4; p++) { let s = 0; for (let j = p, k = i; j < 64 && k >= 0; j += 4, k--) s += FIR[j] * x[k]; up[i * 4 + p] = fn(s * 4); }
  for (let i = 0; i < n; i++) { let s = 0; const c = i * 4; for (let j = 0; j < 64 && c - j >= 0; j++) s += FIR[j] * up[c - j]; o[i] = s; }
  return o;
}
// ---------- FFT convolution
const tw = new Map();
function fft(re, im, inv) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  let T = tw.get(n); if (!T) { T = [new Float64Array(n / 2), new Float64Array(n / 2)]; for (let i = 0; i < n / 2; i++) { T[0][i] = Math.cos(TAU * i / n); T[1][i] = -Math.sin(TAU * i / n); } tw.set(n, T); }
  const [C, D] = T, sg = inv ? -1 : 1;
  for (let l = 2; l <= n; l <<= 1) { const h = l >> 1, st = n / l; for (let i = 0; i < n; i += l) for (let k = 0, w = 0; k < h; k++, w += st) { const c = C[w], d = D[w] * sg, a = i + k, b = a + h, x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** full linear convolution (length x+h-1) */
export function conv(x, h) {
  let N = 1024; while (N < h.length * 2) N <<= 1; const B = N - h.length + 1, o = new Float32Array(x.length + h.length - 1);
  const hr = new Float64Array(N), hi = new Float64Array(N); hr.set(h); fft(hr, hi);
  for (let p = 0; p < x.length; p += 2 * B) { // two real blocks per complex FFT
    const re = new Float64Array(N), im = new Float64Array(N); re.set(x.subarray(p, Math.min(x.length, p + B))); if (p + B < x.length) im.set(x.subarray(p + B, Math.min(x.length, p + 2 * B)));
    fft(re, im); for (let i = 0; i < N; i++) { const a = re[i], b = im[i]; re[i] = a * hr[i] - b * hi[i]; im[i] = a * hi[i] + b * hr[i]; } fft(re, im, true);
    for (let i = 0; i < N; i++) { if (p + i < o.length) o[p + i] += re[i]; if (p + B + i < o.length) o[p + B + i] += im[i]; }
  }
  return o;
}
/** synthetic impulse response: diffuse noise with band dependent decay, plus discrete echoes [[t, gain, lpHz]] */
export function ir({ t60 = 2, pre = 0.01, lo = 1.15, hi = 0.4, cut = 9000, build = 0.01, echoes = [], hpf = 60 }) {
  const n = t60 * 1.2 + pre + 0.05, w = white(n), d = k => t => t < pre ? 0 : Math.min(1, (t - pre) / build) * Math.exp(-6.9 * (t - pre) / (t60 * k));
  const l = mul(lp(w, 350), d(lo)), m = mul(hp(lp(w, 3500), 350), d(1)), h = mul(lp(hp(w, 3500), cut), d(hi)); const o = mix(n, [l, 0, 1.2], [m], [h]);
  for (const [t, g, f] of echoes) add(o, lp(mul(white(0.03), env(.001, .007)), f), t, g * 3);
  const r = fade(hp(o, hpf), 0, 0.05); let e = 0; for (const v of r) e += v * v; return mul(r, 1 / Math.sqrt(e));
}
export const wet = (x, h, w = 0.3, d = 1, tail = 1) => { const c = conv(x, h), o = new Float32Array(Math.min(c.length, x.length + len(tail))); for (let i = 0; i < o.length; i++) o[i] = (i < x.length ? x[i] * d : 0) + c[i] * w; return o; };
// ---------- sound building blocks
/** pitched thump: sine sweeping f0 -> f1, saturated so small speakers still hear it */
export const thump = (s, f0, f1, tp, ta, drive = 2) => { let p = 0; return sat(gen(s, t => { p += (f1 + (f0 - f1) * Math.exp(-t / tp)) / SR; return Math.sin(TAU * p) * Math.min(1, t / .002) * Math.exp(-t / ta); }), drive); };
/** filtered noise burst with cutoff sweep f0->f1 */
export const burst = (s, type, f0, f1, tf, att, tau, q = .8) => mul(filt(white(s), type, t => f1 + (f0 - f1) * Math.exp(-t / tf), q), env(att, tau));
/** struck metal: inharmonic modes with beating pairs */
export const metal = (s, f, n, tau, bright = .7, spread = 1) => { const o = buf(s); for (let k = 0; k < n; k++) { const fr = f * (k ? (1 + k * R(.55, .95) * spread + k * k * .07) : 1); if (fr > 16000) continue; const a = bright ** k * R(.5, 1), tt = tau / (1 + k * .35) * R(.6, 1.3), p = rnd() * TAU, w = TAU * fr, w2 = w * (1 + R(.001, .006)); for (let i = 0; i < o.length; i++) { const t = i / SR, e = Math.exp(-t / tt); if (e < 1e-4) break; o[i] += a * e * (Math.sin(w * t + p) + .5 * Math.sin(w2 * t)) * Math.min(1, t / .0008); } } return norm(o, 1); };
/** falling grit: many random grains, density decays with tau */
export const debris = (s, count, tau, fLo, fHi, start = 0) => { const o = buf(s); for (let i = 0; i < count; i++) { const t = start - Math.log(1 - rnd() * .98) * tau; if (t > s - .06) continue; const f = fLo * (fHi / fLo) ** rnd(), a = rnd() ** 2.5 * Math.exp(-(t - start) / (tau * 2.5)), d = R(.004, .03) * (600 / f + .5); const g = rnd() < .6 ? mul(bp(white(d * 5), f, 2.5), env(.0005, d)) : metal(d * 6, f, 3, d, .6); add(o, g, t, a); } return norm(o, 1); };
export const sawAt = (p, d) => { let s = 2 * p - 1; if (p < d) { const t = p / d; s -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; s -= t * t + t + t + 1; } return s; };
export const saw = (s, f, ph = 0) => { let p = ph; return gen(s, t => { const d = (typeof f === 'function' ? f(t) : f) / SR; p += d; p -= Math.floor(p); return sawAt(p, d); }); };
export const sqr = (s, f, w = .5, ph = 0) => { let p = ph; return gen(s, t => { const d = (typeof f === 'function' ? f(t) : f) / SR; p += d; p -= Math.floor(p); let q = p + w; q -= Math.floor(q); return (sawAt(p, d) - sawAt(q, d)) * .5; }); };
export const sine = (s, f, ph = 0) => { let p = ph; return gen(s, t => { p += (typeof f === 'function' ? f(t) : f) / SR; return Math.sin(TAU * p); }); };
/** lookahead limiter (linked over channels). loop=true treats signal as periodic */
export function limit(chs, ceil = .89, rel = .12, loop = false) {
  const n = chs[0].length, g = new Float32Array(n), r = 1 - Math.exp(-1 / (rel * SR)), at = 1 / (0.003 * SR);
  for (let i = 0; i < n; i++) { let m = 0; for (const c of chs) m = Math.max(m, Math.abs(c[i])); g[i] = m > ceil ? ceil / m : 1; }
  const tgt = g.slice(); let p = 1; for (let k = loop ? -n : 0; k < n; k++) { const i = k < 0 ? k + n : k; p = Math.min(tgt[i], p + (1 - p) * r); g[i] = p; }
  p = 1; for (let k = loop ? 2 * n - 1 : n - 1; k >= 0; k--) { const i = k % n; p = Math.min(g[i], p + at); g[i] = p; }
  return chs.map(c => c.map((v, i) => v * g[i]));
}
/** RMS-ish compressor linked over channels */
export function comp(chs, thr = .3, ratio = 3, att = .01, rel = .15, loop = false) {
  const n = chs[0].length, a = 1 - Math.exp(-1 / (att * SR)), r = 1 - Math.exp(-1 / (rel * SR)), g = new Float32Array(n); let e = 0;
  for (let k = loop ? -n : 0; k < n; k++) { const i = k < 0 ? k + n : k; let m = 0; for (const c of chs) m = Math.max(m, Math.abs(c[i])); e += (m - e) * (m > e ? a : r); g[i] = e > thr ? (e / thr) ** (1 / ratio - 1) : 1; }
  return chs.map(c => c.map((v, i) => v * g[i]));
}
/** gated loudness, BS.1770-like approximation. LUFS */
export function lufs(chs) { const k = chs.map(c => pk(hp(c, 38, .5), 4500, .4, 3.5)), w = len(.4), v = []; for (let i = 0; i + w <= k[0].length; i += w >> 1) { let s = 0; for (const c of k) for (let j = i; j < i + w; j++) s += c[j] * c[j]; v.push(s / w); } if (!v.length) { let s = 0; for (const c of k) for (const y of c) s += y * y; v.push(s / k[0].length); } const L = p => -0.691 + 10 * Math.log10(p + 1e-12), mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1); const a = v.filter(p => L(p) > -70), rel = L(mean(a)) - 10; return L(mean(a.filter(p => L(p) > rel))); }
// ---------- files
export function wav(path, chs) { const n = chs[0].length, c = chs.length, b = Buffer.alloc(44 + n * c * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(c, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * c * 4, 28); b.writeUInt16LE(c * 4, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(n * c * 4, 40); let o = 44; for (let i = 0; i < n; i++) for (const s of chs) { b.writeFloatLE(s[i], o); o += 4; } writeFileSync(path, b); }
export const readAudio = p => { const r = spawnSync(FF, ['-v', 'error', '-i', p, '-ac', '1', '-ar', '' + SR, '-f', 'f32le', '-'], { maxBuffer: 1 << 29 }); if (r.status) throw new Error(r.stderr + ''); return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.length & ~3))); };
/** loops are stored as [last PAD][loop][first PAD]; runtime loops anywhere inside with exact period, so codec delay cannot create a seam */
export const PAD = 0.12;
export const padLoop = x => { const p = len(PAD), n = x.length, o = new Float32Array(n + 2 * p); for (let i = 0; i < o.length; i++) o[i] = x[(((i - p) % n) + n) % n]; return o; };
export function encode(name, chs, kbps, loop) { const w = OUT + name + '.wav', o = OUT + name + '.ogg'; const c = loop ? chs.map(padLoop) : chs; wav(w, c); const r = spawnSync(FF, ['-v', 'error', '-y', '-i', w, '-c:a', 'libopus', '-b:a', kbps + 'k', '-vbr', 'on', '-compression_level', '10', '-application', 'audio', o]); if (r.status) throw new Error(r.stderr + ''); const info = { name, dur: chs[0].length / SR, ch: chs.length, loop: !!loop, peak: +Math.max(...chs.map(peakOf)).toFixed(3), lufs: +lufs(chs).toFixed(1), bytes: readFileSync(o).length }; writeFileSync(OUT + name + '.json', JSON.stringify(info)); return info; }
/** static zero-phase EQ that pulls the band balance of the first T seconds towards `target` (dB per band rel. total). strength 0..1 */
const BANDS = [20, 60, 150, 400, 1000, 2500, 6000, 20000];
export function balance(chs, target, { T = 1, strength = .8, max = 12, loop = false } = {}) {
  const n = chs[0].length, P = 8192; let N = 1024; while (N < n + 2 * P) N <<= 1; const M = Math.min(n, loop ? n : len(T)); let N2 = 1024; while (N2 < M) N2 <<= 1;
  const e = new Float64Array(7); for (const c of chs) { const re = new Float64Array(N2), im = new Float64Array(N2); re.set(c.subarray(0, M)); fft(re, im); for (let i = 1; i < N2 / 2; i++) { const f = i * SR / N2, b = BANDS.findIndex(x => x > f) - 1; if (b >= 0) e[b] += re[i] ** 2 + im[i] ** 2; } }
  const tot = e.reduce((a, b) => a + b, 0), g = target.map((t, i) => clamp((t - 10 * Math.log10(e[i] / tot + 1e-9)) * strength, -max, max)), cx = target.map((_, i) => Math.log2(Math.sqrt(BANDS[i] * BANDS[i + 1])));
  const G = f => { const x = Math.log2(Math.max(f, 1)); if (x <= cx[0]) return db(g[0]); for (let i = 1; i < 7; i++) if (x < cx[i]) { const u = (x - cx[i - 1]) / (cx[i] - cx[i - 1]), k = u * u * (3 - 2 * u); return db(g[i - 1] * (1 - k) + g[i] * k); } return db(g[6]); };
  return chs.map(c => { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < n + 2 * P; i++) { const j = i - P; re[i] = loop ? c[((j % n) + n) % n] : j >= 0 && j < n ? c[j] : 0; } fft(re, im); for (let i = 0; i <= N / 2; i++) { const k = G(i * SR / N); re[i] *= k; im[i] *= k; if (i && i < N / 2) { re[N - i] *= k; im[N - i] *= k; } } fft(re, im, true); return Float32Array.from(re.subarray(P, P + n)); });
}

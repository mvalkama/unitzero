// Radio voices from a Kokoro server (Apache 2.0 weights) that speaks the Wyoming protocol, optionally proof-heard by a Wyoming speech-to-text server.
// The cockpit computer speaks Japanese, which needs a server that can read it: see kokoro-ja/ for an add-on to nullableeth/kokoro-wyoming.
// KOKORO=host:port [PARAKEET=host:port] node tools/audio/voice.mjs [id...]
import { spawnSync } from 'node:child_process'; import { writeFileSync } from 'node:fs';
import { VOICES } from '../../src/audio/voices.ts';
import { speak, hear } from './wyoming.mjs';
import { OUT, SR, TAU, seed, rs, len, buf, gen, mul, add, mix, hp, lp, bp, pk, sat, norm, white, burst, env, readAudio, encode, comp, limit, lufs, db, ir, wet, fade, peakOf } from './lib.mjs';
const { KOKORO, PARAKEET } = process.env; if (!KOKORO) throw new Error('set KOKORO=host:port');
const VO = { HOSHINO: 'af_heart', CAPTAIN: 'bm_fable', OS: 'jf_tebukuro' };
/** spoken differently from the subtitle: '|' is a pause, for timing against the picture */
const SPOKEN = { chute: "You're hit!|Good chute. Steer for the hangar!", cockpit: 'Hatch sealed.|Cold start. Flip the three switches, then grab the sticks.' };
/** seconds of silence for a '|', where the picture needs it shorter */
const GAP = { ignition: .15 };
const run = (args, input) => { const r = spawnSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 1 << 28 }); if (r.status) throw new Error(r.stderr + ''); return r.stdout; };
const plain = t => t.toLowerCase().replace(/<[^>]*>/g, ' ').replace(/[^a-z0-9 \u3040-\u30ff\u4e00-\u9fff]/g, '').split(/\s+/).filter(Boolean).join(' ');
/** one line, trimmed, with real silences where the text has '...' or '|' ; urgent shouts a little faster */
async function say(id, l) {
  const parts = []; for (const t of (l.ja ?? SPOKEN[id] ?? l.text).split(/\.\.\.|\|/)) { const a = await speak(KOKORO, t.trim(), { name: VO[l.speaker] }); parts.push(a.pcm, Buffer.alloc(Math.round(a.rate * (GAP[id] ?? .4)) * 2)); parts.rate = a.rate; } parts.pop();
  return run(['-f', 's16le', '-ar', '' + parts.rate, '-ac', '1', '-i', '-', '-af', 'atempo=' + (/!/.test(l.text) ? 1.1 : 1.03), '-f', 'wav', '-'], Buffer.concat(parts));
}
for (const [id, l] of Object.entries(VOICES)) { if (process.argv.length > 2 && !process.argv.includes(id) && !process.argv.includes(l.speaker)) continue; seed(id);
  const f = OUT + 'say_' + id + '.wav'; writeFileSync(f, await say(id, l));
  let x = readAudio(f), a = 0, b = x.length - 1; const th = peakOf(x) * .01; while (a < b && Math.abs(x[a]) < th) a++; while (b > a && Math.abs(x[b]) < th) b--; if (b - a < SR * .2) throw new Error('empty speech: ' + id); x = norm(x.slice(Math.max(0, a - 400), b + 1200), .9);
  if (l.speaker === 'OS') { // clean cabin speaker: one faint fixed reflection and a little small room. No ring modulation or chorus, they made it raspy
    const d = Math.round(.0066 * SR), c = x.map((v, i) => v + (i > d ? x[i - d] * .1 : 0));
    x = wet(pk(hp(c, 150), 3000, .8, 1.5), ir({ t60: .35, pre: .006, build: .004, hi: .5, hpf: 300 }), .05, 1, .3);
    const o = buf(x.length / SR + .16); [1175, 1760].forEach((f0, i) => add(o, mul(gen(.12, t => Math.sin(TAU * f0 * t)), env(.002, .03)), i * .05, .16)); add(o, x, .13); x = o;
  } else if (l.live) { // face to face in the Kaguya's bay: the plain voice in a big steel room
    x = wet(hp(x, 110), ir({ t60: 1.5, pre: .03, build: .02, hi: .35, hpf: 220 }), .06, 1, 1);
  } else { // radio: band limited, compressed, driven, static bed, squelch
    const cap = l.speaker === 'CAPTAIN'; let y = lp(lp(hp(hp(x, cap ? 260 : 330), cap ? 260 : 330), 3700), 3900); y = pk(y, cap ? 1500 : 2100, .8, 5); [y] = comp([norm(y, .9)], .12, 4, .004, .08); y = sat(norm(y, .9), 2.1); y = lp(hp(y, 280), 4300);
    const D = y.length / SR, T = D + .3, bed = mul(bp(white(T), 1900, .6), t => (.035 + .02 * Math.sin(t * 13) * Math.sin(t * 5.1)) * Math.min(1, t / .01, (T - t) / .01)); x = mix(T, [bed], [y, .1], [burst(.06, 'bp', 2600, 1500, .02, .0005, .012), 0, .5], [burst(.14, 'bp', 2100, 1700, .05, .003, .035), D + .13, .42]);
  }
  let g = db(-17 - lufs([x])); let m = limit([mul(x, g)], .9, .06); m = m.map(c => fade(c, .002, .02)); const i = encode('v_' + id, m, 40, false); console.log(id.padEnd(14), i.dur.toFixed(2), 'lufs', i.lufs, 'pk', i.peak, (i.bytes / 1024).toFixed(1) + 'k'); 
  // proof-hear the finished clip, effects included
  if (PARAKEET) { const h = await hear(PARAKEET, run(['-i', OUT + 'v_' + id + '.ogg', '-ar', '16000', '-ac', '1', '-f', 's16le', '-']), 16000, l.ja ? 'ja' : 'en'), want = l.ja ?? l.text; console.log(plain(h) === plain(want) ? '   heard ok' : `   CHECK  want: ${plain(want)}\n          heard: ${plain(h)}`); }
}

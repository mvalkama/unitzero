import { Vector3, Quaternion } from 'three';
import { G } from '../src/core/G';
import type { LoopHandle, MusicState } from '../src/core/types';
import { createAudio } from '../src/audio/index';
import { MUSIC, PAD, SFX, VOICE } from '../src/audio/manifest';
import { VOICES } from '../src/audio/voices';
const audio = createAudio(), w = window as any, ui = document.getElementById('ui')!, sub = document.getElementById('sub')!;
Object.assign(G, { audio, rig: { headPos: new Vector3(0, 1.7, 0), headQuat: new Quaternion(), scale: 1 }, subtitle: (t: string, s: number, who?: string) => { sub.textContent = `${who}: ${t}`; w.lastSub = t; setTimeout(() => { if (sub.textContent?.endsWith(t)) sub.textContent = ''; }, s * 1000); } });
Object.assign(w, { G, audio, frames: 0, info: {} });
const h = (t: string) => { const e = document.createElement('h3'); e.textContent = t; ui.append(e); }, btn = (t: string, f: (b: HTMLButtonElement) => void) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { void audio.resume(); f(b); }; ui.append(b); return b; };
h('distance for one-shots (m, to the right; 0 = 2D)'); const dist = document.createElement('input'); dist.type = 'number'; dist.value = '0'; ui.append(dist);
h('music'); (['none', ...Object.keys(MUSIC)] as MusicState[]).forEach(s => btn(s, () => audio.music(s)));
h('one shots'); Object.entries(SFX).filter(([, d]) => !d.loop).forEach(([n]) => btn(n, () => audio.play(n, +dist.value ? { pos: new Vector3(+dist.value, 1, 0) } : {})));
h('loops'); Object.entries(SFX).filter(([, d]) => d.loop).forEach(([n]) => { let l: LoopHandle | null = null; btn(n, b => { if (l) { l.stop(.3); l = null; } else l = audio.loop(n); b.classList.toggle('on', !!l); }); });
h('voices'); Object.keys(VOICES).forEach(v => btn(v, () => audio.voice(v)));
h('space'); btn('setSpace', b => { audio.setSpace(b.classList.toggle('on')); });
const st = document.createElement('p'); ui.append(st);
void audio.load(f => { st.textContent = `loading ${(f * 100) | 0}%`; w.loaded = f; });
const tick = () => { audio.update(1 / 60); w.frames++; requestAnimationFrame(tick); }; tick();
/** headless self test: decode, durations, loop periodicity across the seam, runtime behaviour */
w.selfTest = async () => {
  const early = audio.loop('wind'); audio.play('rifle'); await audio.load(); await audio.resume(); const bad: string[] = [], seams: Record<string, number> = {}; let secs = 0, clips = 0;
  const seam = (n: string, b: AudioBuffer, dur: number, start?: number) => { const sr = b.sampleRate, L = Math.round((dur - (start ?? 0)) * sr), s = Math.round((start ?? PAD) * sr); let worst = -99; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); let e = 0, p = 0; for (let i = -960; i < 960; i++) { e += (d[s + i] - d[s + L + i]) ** 2; } for (let i = 0; i < d.length; i++) p += d[i] * d[i]; worst = Math.max(worst, 10 * Math.log10(e / 1920 / (p / d.length) + 1e-12)); } seams[n] = +worst.toFixed(1); if (b.length < s + L + 960) bad.push(n + ' short'); };
  for (const [n, d] of Object.entries(SFX)) { const bs = audio.debug.buffers.get(n) ?? []; if (bs.length !== d.v.length) bad.push(n + ' missing'); for (const b of bs) { clips++; secs += b.duration; const want = d.v.map(v => v[2] + (d.loop ? 2 * PAD : 0)); if (!want.some(x => Math.abs(x - b.duration) < .06)) bad.push(`${n} dur ${b.duration}`); } if (d.loop && bs[0]) seam(n, bs[0], d.v[0][2]); }
  for (const [n, v] of Object.entries(VOICE)) { const b = audio.debug.voiceBuffers.get(n); if (!b || Math.abs(b.duration - v[2]) > .06) bad.push('voice ' + n); }
  for (const s of Object.keys(MUSIC) as MusicState[]) { const b = await audio.debug.decodeMusic(s), m = MUSIC[s]!; if (!b || Math.abs(b.duration - m.dur - (m.start ? PAD : m.loop ? 2 * PAD : 0)) > .06) bad.push('music ' + s); else if (m.loop) seam('mus_' + s, b, m.dur, m.start); }
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms)), log: any = {};
  await wait(100); log.earlyLoopLive = audio.debug.loops; early.stop(); audio.play('no_such_sound'); audio.loop('nope').set({ volume: 1 });
  const names = Object.keys(SFX).filter(n => !SFX[n].loop); for (const n of names) audio.play(n, { pos: new Vector3(20, 0, -10) }); log.capped = audio.debug.shots; const c0 = audio.debug.shots; audio.play('ui_ok'); audio.play('ui_ok'); log.rate = audio.debug.shots - c0;
  audio.music('foot', .2); await wait(500); log.m1 = audio.debug.music; audio.music('mech', .2); await wait(900); log.m2 = audio.debug.music;
  log.v = [audio.voice('os_reactor'), audio.voice('car'), audio.voice('look_up')]; await wait(300); log.s1 = w.lastSub; await wait(2100); log.s2 = w.lastSub; await wait(2400); log.s3 = w.lastSub; await wait(3500); log.shotsAfter = audio.debug.shots;
  const far = audio.loop('fire', { pos: new Vector3(5000, 0, 0) }); await wait(100); log.farLoop = audio.debug.loops; far.set({ pos: new Vector3(3, 0, 0) }); await wait(100); log.nearLoop = audio.debug.loops; far.stop(); audio.music('none', .1);
  return { bad, clips, secs: +secs.toFixed(0), seams, log, state: audio.debug.ctx?.state };
};

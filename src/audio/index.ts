import { Vector3 } from 'three';
import type { VoiceCue, AudioAPI, LoopHandle, MusicState } from '../core/types';
import { G } from '../core/G';
import { MUSIC, PAD, SFX, VOICE, type Clip, type SfxDef } from './manifest';
import { VOICES } from './voices';

const MAX_VOICES = 28, MUSIC_VOL = 0.5, MUSIC_KEEP = 3;
/** decoded ahead of time so that state changes are instant */
const NEXT: Partial<Record<MusicState, MusicState>> = { tension: 'foot', foot: 'drive', drive: 'hangar', hangar: 'boot', boot: 'mech', mech: 'boss', boss: 'victory', victory: 'ascent', ascent: 'space', space: 'finale' };
const URL_BASE = (import.meta.env.BASE_URL ?? './') + 'audio/';

interface Shot { src: AudioBufferSourceNode; gain: GainNode; score: number; end: number; hrtf: boolean }
interface Track { state: MusicState; src: AudioBufferSourceNode; gain: GainNode }

/** full volume inside `size` metres, inverse falloff beyond it */
const falloff = (d: number, size: number) => (d <= size ? 1 : size / d);
/** air absorption: far things lose their highs */
const airCutoff = (d: number, size: number) => Math.max(380, 19000 / (1 + Math.max(0, d - size) / 55));

export interface GameAudio extends AudioAPI {
  /** fetch + decode everything (music decodes lazily). Safe before a user gesture. */
  load(onProgress?: (f: number) => void): Promise<void>;
  /** in vacuum: positional world sounds are only felt through the hull (muffled, quieter, no travel delay). Cockpit sounds, voice and music stay clear */
  setSpace(on: boolean): void;
  /** call on button presses: restarts the sound if the browser left it asleep */
  wake(): void;
  /** everything stops where it is; `resume` carries on from there */
  pause(): void;
  /** drop queued and playing voice lines (chapter restart) */
  hush(): void;
  readonly debug: { ctx: AudioContext | null; ready: boolean; shots: number; loops: number; music: MusicState; buffers: Map<string, AudioBuffer[]>; decodeMusic(s: MusicState): Promise<AudioBuffer | null>; voiceBuffers: Map<string, AudioBuffer> };
}

export function createAudio(): GameAudio {
  let ctx: AudioContext | null = null, ready = false, masterVol = 1, loading: Promise<void> | null = null;
  let master!: GainNode, sfxBus!: GainNode, worldBus!: GainNode, worldLp!: BiquadFilterNode, space = false, musicBus!: GainNode, voiceBus!: GainNode;
  const buffers = new Map<string, AudioBuffer[]>(), voiceBufs = new Map<string, AudioBuffer>();
  const shots: Shot[] = [], loops: Loop[] = [], lastPlay = new Map<string, number>(), lastVar = new Map<string, number>();
  const tmp = new Vector3(), fwd = new Vector3(), up = new Vector3(), head = new Vector3();

  function ensure(): AudioContext {
    if (ctx) return ctx;
    const c = ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 });
    master = c.createGain(); master.gain.value = masterVol;
    const glue = c.createDynamicsCompressor(); glue.threshold.value = -16; glue.knee.value = 12; glue.ratio.value = 3; glue.attack.value = 0.006; glue.release.value = 0.22;
    const trim = c.createGain(); trim.gain.value = 0.8;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.09;
    sfxBus = c.createGain(); musicBus = c.createGain(); voiceBus = c.createGain(); musicBus.gain.value = MUSIC_VOL; voiceBus.gain.value = 1.1;
    worldBus = c.createGain(); worldLp = c.createBiquadFilter(); worldLp.type = 'lowpass'; worldLp.Q.value = 0.5; applySpace(0); worldBus.connect(worldLp).connect(sfxBus);
    sfxBus.connect(master); musicBus.connect(master); voiceBus.connect(master); master.connect(glue).connect(trim).connect(lim).connect(c.destination);
    return c;
  }
  function applySpace(tc: number) { const f = space ? 900 : 22000, g = space ? 0.63 : 1; if (!tc) { worldLp.frequency.value = f; worldBus.gain.value = g; return; } const t = ctx!.currentTime; worldLp.frequency.setTargetAtTime(f, t, tc); worldBus.gain.setTargetAtTime(g, t, tc); }
  const running = () => ready && ctx !== null && ctx.state === 'running';

  // ---------------------------------------------------------------- loading
  const musicBytes = new Map<string, Promise<ArrayBuffer | null>>(), musicBufs = new Map<string, Promise<AudioBuffer | null>>();
  /** one dropped connection must not mean a silent game */
  const fetchBuf = async (file: string, got?: (f: number) => void) => { for (let k = 0; ; k++) try { return await fetchOnce(file, got); } catch (e) { if (k === 2) throw e; await new Promise(r => setTimeout(r, 500 * (k + 1))); } };
  const fetchOnce = async (file: string, got?: (f: number) => void) => {
    const r = await fetch(URL_BASE + file); if (!r.ok) throw new Error(`audio ${file}: ${r.status}`); const size = +(r.headers.get('content-length') ?? 0); if (!got || !size || !r.body) return r.arrayBuffer();
    const parts: Uint8Array<ArrayBuffer>[] = [], rd = r.body.getReader(); let n = 0; for (let c = await rd.read(); !c.done; c = await rd.read()) { parts.push(c.value); n += c.value.length; got(Math.min(1, n / size)); } return new Blob(parts).arrayBuffer();
  };
  const bytesOf = (s: MusicState) => { let p = musicBytes.get(s); if (!p) { p = fetchBuf(MUSIC[s]!.file).catch(e => { console.warn(e); musicBytes.delete(s); return null; }); musicBytes.set(s, p); } return p; };
  function decodeMusic(s: MusicState): Promise<AudioBuffer | null> {
    if (!MUSIC[s]) return Promise.resolve(null);
    let p = musicBufs.get(s);
    if (p) musicBufs.delete(s); // re-insert = most recently used
    else p = bytesOf(s).then(b => b && ensure().decodeAudioData(b.slice(0))).catch(e => { console.warn('music decode', s, e); musicBufs.delete(s); return null; });
    musicBufs.set(s, p);
    for (const k of musicBufs.keys()) { if (musicBufs.size <= MUSIC_KEEP) break; if (k !== s && k !== want) musicBufs.delete(k); }
    return p;
  }
  function load(onProgress?: (f: number) => void): Promise<void> {
    return loading ??= (async () => {
      const c = ensure(), jobs: (() => Promise<void>)[] = []; let done = 0;
      const [sb, vb] = await Promise.all([fetchBuf('sfx.bin', f => onProgress?.(f * 0.6)).catch(e => (console.warn(e), null)), fetchBuf('voice.bin').catch(e => (console.warn(e), null))]);
      onProgress?.(0.6);
      const dec = async (bin: ArrayBuffer, [off, n]: Clip, put: (b: AudioBuffer) => void) => { try { put(await c.decodeAudioData(bin.slice(off, off + n))); } catch (e) { console.warn('audio decode', e); } };
      if (sb) for (const [name, d] of Object.entries(SFX)) { const arr: AudioBuffer[] = []; buffers.set(name, arr); for (const clip of d.v) jobs.push(() => dec(sb, clip, b => { arr.push(b); })); }
      if (vb) for (const [id, clip] of Object.entries(VOICE)) jobs.push(() => dec(vb, clip, b => { voiceBufs.set(id, b); }));
      const total = jobs.length + 1, run = async () => { for (let j = jobs.shift(); j; j = jobs.shift()) { await j(); onProgress?.(0.6 + 0.4 * (++done / total)); } };
      await Promise.all([run(), run(), run(), run(), run(), run()]);
      await decodeMusic(want === 'none' ? 'tension' : want);
      ready = true; onProgress?.(1);
      for (const s of Object.keys(MUSIC) as MusicState[]) void bytesOf(s); // small compressed files, fetched in the background
    })();
  }

  // ---------------------------------------------------------------- one shots
  function pick(name: string, list: AudioBuffer[]) { let i = Math.floor(Math.random() * list.length); if (list.length > 1 && i === lastVar.get(name)) i = (i + 1) % list.length; lastVar.set(name, i); return list[i]; }
  function makePanner(c: AudioContext, pos: Vector3, hrtf: boolean) { const p = c.createPanner(); p.panningModel = hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'linear'; p.rolloffFactor = 0; p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; return p; }
  function removeShot(s: Shot) { const i = shots.indexOf(s); if (i >= 0) { shots[i] = shots[shots.length - 1]; shots.pop(); } }

  function play(name: string, o: { pos?: Vector3; volume?: number; rate?: number; size?: number; delay?: number } = {}) {
    const def: SfxDef | undefined = SFX[name]; if (!def || !running()) return;
    const c = ctx!, list = buffers.get(name); if (!list?.length) return;
    const now = c.currentTime + (o.delay ?? 0), last = lastPlay.get(name); if (last !== undefined && Math.abs(now - last) < 0.04) return;
    const size = o.size ?? def.size, d = o.pos ? tmp.copy(o.pos).sub(head).length() : 0, vol = (o.volume ?? 1) * def.vol * (o.pos ? falloff(d, size) : 1);
    if (!(vol > 0.004)) return;
    const score = def.pr + Math.min(1, vol) * 2;
    if (shots.length >= MAX_VOICES) { let w = shots[0]; for (const s of shots) if (s.score < w.score) w = s; if (w.score > score) return; w.gain.gain.setTargetAtTime(0, c.currentTime, 0.008); w.src.stop(c.currentTime + 0.05); removeShot(w); }
    lastPlay.set(name, now);
    const src = c.createBufferSource(), gain = c.createGain(); src.buffer = pick(name, list);
    const rate = src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * def.rv); gain.gain.value = vol;
    let tail: AudioNode = src, hrtf = false;
    if (o.pos) {
      const cut = airCutoff(d, size); if (cut < 15000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.5; tail = tail.connect(f); }
      hrtf = !def.big && d < 30 && G.mode === 'foot' && shots.reduce((n, s) => n + +s.hrtf, 0) < 4;
      tail.connect(gain).connect(makePanner(c, o.pos, hrtf)).connect(worldBus);
    } else tail.connect(gain).connect(sfxBus);
    const at = now + (def.big && o.pos && !space ? Math.min(0.6, d / 343) : 0); src.start(at);
    const s: Shot = { src, gain, score, end: at + src.buffer!.duration / rate, hrtf }; shots.push(s); src.onended = () => removeShot(s);
    if (def.pr >= 5 && vol > 0.5) duckUntil = Math.max(duckUntil, performance.now() + 1100); // let the really big moments breathe
  }

  // ---------------------------------------------------------------- loops: virtual, only consume nodes while audible
  class Loop implements LoopHandle {
    vol: number; rate: number; size: number; pos: Vector3 | null = null; dead = false; fade = 0.15;
    src: AudioBufferSourceNode | null = null; gain!: GainNode; lpf: BiquadFilterNode | null = null; pan: PannerNode | null = null; g = -1; r = -1; f = -1;
    constructor(readonly name: string, readonly def: SfxDef, o: { pos?: Vector3; volume?: number; rate?: number; size?: number }) { this.vol = o.volume ?? 1; this.rate = o.rate ?? 1; this.size = o.size ?? def.size; if (o.pos) this.pos = o.pos.clone(); }
    set(p: { volume?: number; rate?: number; pos?: Vector3 }) { if (p.volume !== undefined) this.vol = p.volume; if (p.rate !== undefined) this.rate = p.rate; if (p.pos) (this.pos ??= new Vector3()).copy(p.pos); }
    stop(fade = 0.15) { this.dead = true; this.fade = fade; this.kill(fade); const i = loops.indexOf(this); if (i >= 0) loops.splice(i, 1); }
    kill(fade: number) { const s = this.src; if (!s || !ctx) return; this.src = null; const t = ctx.currentTime; this.gain.gain.cancelScheduledValues(t); this.gain.gain.setTargetAtTime(0, t, Math.max(0.005, fade / 4)); s.stop(t + fade + 0.05); }
    tick(c: AudioContext) {
      const d = this.pos ? tmp.copy(this.pos).sub(head).length() : 0, g = Math.max(0, this.vol) * this.def.vol * (this.pos ? falloff(d, this.size) : 1), t = c.currentTime;
      if (g < 0.003) { if (this.src) this.kill(0.1); return; }
      if (!this.src) {
        const b = buffers.get(this.name)?.[0]; if (!b) return;
        const s = this.src = c.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + this.def.v[0][2]; // buffer is padded with its own wrap-around, so this is sample exact
        this.gain = c.createGain(); this.gain.gain.value = 0; this.g = this.r = this.f = -1; this.lpf = null; this.pan = null; s.connect(this.gain);
        if (this.pos) { this.lpf = c.createBiquadFilter(); this.lpf.type = 'lowpass'; this.lpf.Q.value = 0.5; this.pan = makePanner(c, this.pos, false); this.gain.connect(this.lpf).connect(this.pan).connect(worldBus); } else this.gain.connect(sfxBus);
        s.start(0, PAD + Math.random() * this.def.v[0][2]);
      }
      if (Math.abs(g - this.g) > 0.01 * g) { this.gain.gain.setTargetAtTime(g, t, 0.04); this.g = g; }
      if (Math.abs(this.rate - this.r) > 0.002) { this.src.playbackRate.setTargetAtTime(Math.max(0.05, this.rate), t, 0.04); this.r = this.rate; }
      if (this.pan && this.pos) { this.pan.positionX.value = this.pos.x; this.pan.positionY.value = this.pos.y; this.pan.positionZ.value = this.pos.z; const f = airCutoff(d, this.size); if (Math.abs(f - this.f) > 0.03 * f) { this.lpf!.frequency.setTargetAtTime(f, t, 0.05); this.f = f; } }
    }
  }
  const NOOP: LoopHandle = { set() {}, stop() {} };
  function loop(name: string, o: { pos?: Vector3; volume?: number; rate?: number; size?: number } = {}): LoopHandle { const def = SFX[name]; if (!def?.loop) return NOOP; const l = new Loop(name, def, o); loops.push(l); return l; }

  // ---------------------------------------------------------------- music
  let want: MusicState = 'none', cur: Track | null = null, token = 0;
  function fadeOut(tr: Track, fade: number) { const c = ctx!, t = c.currentTime, g = tr.gain.gain, v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.linearRampToValueAtTime(0, t + fade); tr.src.stop(t + fade + 0.05); }
  function music(state: MusicState, fade = 1.5) {
    if (state === want) return; want = state; const my = ++token; fade = Math.max(0.02, fade);
    if (state === 'none' || !MUSIC[state]) { if (cur) { fadeOut(cur, fade); cur = null; } return; }
    void decodeMusic(state).then(b => {
      if (my !== token || !b) return; const c = ensure(), m = MUSIC[state]!, t = c.currentTime;
      if (cur) fadeOut(cur, fade);
      const src = c.createBufferSource(), gain = c.createGain(); src.buffer = b; if (m.loop) { src.loop = true; const pre = m.start ? 0 : PAD; src.loopStart = pre + (m.start ?? 0); src.loopEnd = pre + m.dur; }
      const punchy = state === 'mech' || state === 'boss' || state === 'victory' || state === 'boot' || state === 'space'; // these start on a downbeat hit: come in fast
      gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(1, t + (punchy ? Math.min(0.06, fade) : fade)); src.connect(gain).connect(musicBus); src.start(0, m.loop && !m.start ? PAD : 0); cur = { state, src, gain };
      const n = NEXT[state]; if (n) void decodeMusic(n);
    });
  }

  // ---------------------------------------------------------------- voices (wall clock driven, so subtitles also work without audio)
  const queue: { id: string; t: number; cue?: VoiceCue }[] = []; let voiceEnd = 0, nowPlaying: string | null = null, voiceSrc: AudioBufferSourceNode | null = null, duckUntil = 0, duck = 1;
  const durOf = (id: string) => VOICE[id]?.[2] ?? 1 + VOICES[id].text.length * 0.06;
  function voice(id: string, cue?: VoiceCue): number {
    const l = VOICES[id]; if (!l) return 0; const d = durOf(id);
    if ((nowPlaying === id && performance.now() < voiceEnd) || queue.some(q => q.id === id)) return d;
    if (id === 'dead' || id === 'ignition') { queue.length = 0; if (voiceSrc) { try { voiceSrc.stop(); } catch { /* already over */ } voiceSrc = null; } voiceEnd = 0; }
    const e = { id, t: performance.now(), cue }; if (l.urgent) { let i = 0; while (i < queue.length && VOICES[queue[i].id].urgent) i++; queue.splice(i, 0, e); } else queue.push(e);
    return d;
  }
  function pumpVoice(now: number) {
    if (now < voiceEnd) return; nowPlaying = null;
    for (let i = 0; i < queue.length;) {
      const q = queue[i], l = VOICES[q.id], max = q.cue?.max ?? l.stale; if (max && now - q.t > max * 1000) { queue.splice(i, 1); continue; }
      if (q.cue && !q.cue.when()) { i++; continue; } // not to be seen yet: let the others talk
      queue.splice(i, 1); q.cue?.start?.();
      const d = durOf(q.id); nowPlaying = q.id; voiceEnd = now + d * 1000 + 180; G.subtitle?.(l.text, d + 0.5, l.speaker);
      const b = voiceBufs.get(q.id); if (b && running()) { const s = voiceSrc = ctx!.createBufferSource(); s.buffer = b; if (q.cue?.from) s.connect(makePanner(ctx!, q.cue.from, true)).connect(voiceBus); else s.connect(voiceBus); s.start(); }
      return;
    }
  }

  let pausedAt = 0, wakeT = 0;
  /** the browser may ignore or lose a resume (it can overlap a suspend, or need a button press): keep asking whenever sound should be on */
  function wake() { if (!pausedAt && ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {}); }
  function update(_dt: number) {
    if (pausedAt) return; const now = performance.now(); pumpVoice(now);
    if (!ctx) return; const c = ctx, rig = G.rig; if (c.state !== 'running' && now > wakeT) { wakeT = now + 1000; wake(); }
    if (rig?.headPos) {
      head.copy(rig.headPos); fwd.set(0, 0, -1).applyQuaternion(rig.headQuat); up.set(0, 1, 0).applyQuaternion(rig.headQuat); const l = c.listener;
      if (l.positionX) { l.positionX.value = head.x; l.positionY.value = head.y; l.positionZ.value = head.z; l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z; l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z; }
      else { l.setPosition(head.x, head.y, head.z); l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
    }
    if (!running()) return;
    for (let i = 0; i < loops.length; i++) loops[i].tick(c);
    const talking = nowPlaying !== null && now < voiceEnd - 180, k = talking ? 0.42 : now < duckUntil ? 0.55 : 1;
    if (k !== duck) { duck = k; musicBus.gain.setTargetAtTime(MUSIC_VOL * k, c.currentTime, k < 1 ? 0.07 : 0.35); sfxBus.gain.setTargetAtTime(talking ? 0.72 : 1, c.currentTime, talking ? 0.07 : 0.3); }
  }

  return {
    pause() { if (pausedAt) return; pausedAt = performance.now(); void ctx?.suspend().catch(() => {}); },
    async resume() { if (pausedAt) { const gap = performance.now() - pausedAt; pausedAt = 0; voiceEnd += gap; duckUntil += gap; for (const q of queue) q.t += gap; } await ensure().resume().catch(() => {}); },
    hush() { queue.length = 0; if (voiceSrc) { try { voiceSrc.stop(); } catch { /* already over */ } voiceSrc = null; } voiceEnd = 0; },
    load, play, loop, music, voice, update, wake,
    setSpace(on) { if (on === space) return; space = on; if (ctx) applySpace(0.25); },
    setMaster(v) { masterVol = v; if (ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.03); },
    debug: { get ctx() { return ctx; }, get ready() { return ready; }, get shots() { return shots.length; }, get loops() { return loops.filter(l => l.src).length; }, get music() { return cur?.state ?? 'none'; }, buffers, decodeMusic, voiceBuffers: voiceBufs },
  };
}

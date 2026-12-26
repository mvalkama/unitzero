// Minimal client for the Wyoming protocol (Home Assistant's local speech services): one JSON line, then optional data and payload bytes.
import { connect } from 'node:net';
/** `at` = "host:port". Sends `events` ([type, data?, payload?]) and resolves with everything received up to and including an event of type `until`. */
export function talk(at, events, until, ms = 60000) {
  const [host, port] = at.split(':'); return new Promise((ok, bad) => {
    const s = connect(+port, host), got = []; let b = Buffer.alloc(0); const end = e => { clearTimeout(t); s.destroy(); e ? bad(e) : ok(got); }, t = setTimeout(() => end(new Error(at + ': no answer in ' + ms + ' ms')), ms);
    s.on('error', end); s.on('close', () => end(new Error(at + ': closed early')));
    s.on('connect', () => { for (const [type, data = {}, payload] of events) { s.write(JSON.stringify({ type, data, payload_length: payload?.length ?? 0 }) + '\n'); if (payload) s.write(payload); } });
    s.on('data', d => { b = Buffer.concat([b, d]); for (;;) { const n = b.indexOf(10); if (n < 0) return; const h = JSON.parse(b.subarray(0, n)), dl = h.data_length ?? 0, pl = h.payload_length ?? 0, e = n + 1 + dl + pl; if (b.length < e) return;
      const data = { ...h.data, ...(dl ? JSON.parse(b.subarray(n + 1, n + 1 + dl)) : {}) }; got.push({ type: h.type, data, payload: b.subarray(n + 1 + dl, e) }); b = b.subarray(e); if (h.type === 'error') return end(new Error(at + ': ' + JSON.stringify(data))); if (h.type === until) return end(); } });
  });
}
/** text -> { rate, pcm: 16 bit mono Buffer } */
export async function speak(at, text, voice) { const r = await talk(at, [['synthesize', { text, voice }]], 'audio-stop'), a = r.find(e => e.type === 'audio-start').data; if (a.width !== 2 || a.channels !== 1) throw new Error('unexpected audio format ' + JSON.stringify(a)); return { rate: a.rate, pcm: Buffer.concat(r.filter(e => e.type === 'audio-chunk').map(e => e.payload)) }; }
/** 16 bit mono PCM -> text */
export async function hear(at, pcm, rate, language) { const f = { rate, width: 2, channels: 1 }, ev = [['transcribe', { language }], ['audio-start', f]]; for (let i = 0; i < pcm.length; i += 8192) ev.push(['audio-chunk', f, pcm.subarray(i, i + 8192)]); ev.push(['audio-stop', {}]); return (await talk(at, ev, 'transcript')).at(-1).data.text.trim(); }

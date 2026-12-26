// Scripted playthrough: node tools/play.mjs <scenario> [query]. BASE=http://localhost:5180/ to use a static build.
import { chromium } from 'playwright-core';
import * as S from './scenarios.mjs';
const [name, query = ''] = process.argv.slice(2);
const br = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const pg = await br.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 720 } }); const seen = new Map();
const log = m => { const n = (seen.get(m) ?? 0) + 1; seen.set(m, n); if (n < 3) console.log(m); };
pg.on('console', m => { if (['error', 'warning'].includes(m.type())) log(`[${m.type()}] ` + m.text().slice(0, 500)); }); pg.on('pageerror', e => log('[pageerror] ' + e.message + (e.stack ?? '').split('\n').slice(1, 4).join('|')));
await pg.goto((process.env.BASE ?? 'http://localhost:5180/') + '?' + query);
await pg.waitForFunction('document.body.classList.contains("ready")', null, { timeout: 25000 });
pg.setDefaultTimeout(6000); const h = { pg, ev: (f, a) => pg.evaluate(f, a), wait: ms => pg.waitForTimeout(ms), shot: async n => { await pg.screenshot({ path: `shots/p_${name}_${n}.png` }); console.log('shot', n, JSON.stringify(await h.st())); },
  st: () => pg.evaluate(() => { const g = game, p = g.playerPos(), i = window.info; return { mode: G.mode, step: g.mission.step, p: [p.x, p.y, p.z].map(v => +v.toFixed(1)), hp: Math.round(g.mode.body?.hp ?? g.mode.v?.body.hp), calls: i?.calls, tri: i?.triangles, fps: i?.fps, units: g.mission.units.filter(u => u.alive).map(u => u.team[0] + Math.round(u.hp)).join() }; }),
  sim: o => pg.evaluate(o => { G.input.sim = { val: {}, ...o }; }, o), until: async (f, ms = 12000) => { try { await pg.waitForFunction(f, null, { timeout: ms, polling: 100 }); return true; } catch { console.log('TIMEOUT', f); return false; } },
  tap: async b => { await pg.evaluate(b => { G.input.sim.val[b] = 1; }, b); await pg.waitForTimeout(120); await pg.evaluate(b => { G.input.sim.val[b] = 0; }, b); } };
try { await S[name](h); } catch (e) { console.log("FAILED", e.message); } await br.close();

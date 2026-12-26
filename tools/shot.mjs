// node tools/shot.mjs <path?query> <out.png> [--wait ms] [--eval "js"] [--w 1280 --h 720] [--shots n --every ms]
// Own headless Chrome (GPU). Prints console errors, eval result and renderer info. Needs `npx vite --port 5173` running.
import { chromium } from 'playwright-core';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const [path, out] = a; const W = +opt('w', 1280), H = +opt('h', 720);
const br = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const pg = await br.newPage({ viewport: { width: W, height: H } });
pg.on('console', m => { if (['error', 'warning'].includes(m.type()) || opt('log')) console.log(`[${m.type()}]`, m.text().slice(0, 600)); });
pg.on('pageerror', e => console.log('[pageerror]', e.message, e.stack?.split('\n')[1]));
await pg.goto((process.env.BASE ?? 'http://localhost:5173/') + path);
await pg.waitForTimeout(+opt('wait', 2500));
if (opt('eval')) console.log('eval:', JSON.stringify(await pg.evaluate(opt('eval'))));
const n = +opt('shots', 1); for (let i = 0; i < n; i++) { if (i || opt('eval')) await pg.waitForTimeout(+opt('every', 400)); await pg.screenshot({ path: n > 1 ? out.replace('.png', `_${i}.png`) : out }); }
console.log('frames', await pg.evaluate('window.frameNo ?? window.frames'), 'info', JSON.stringify(await pg.evaluate('window.info')));
await br.close();

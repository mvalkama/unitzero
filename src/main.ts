import { Game } from './game/Game';
import { G } from './core/G';
import { HEAD, KEY_ROWS, VR_ROWS } from './game/controls';
const q = new URLSearchParams(location.search), $ = (s: string) => document.querySelector(s) as HTMLElement;
async function boot() {
  if (q.has('emulate')) { const { XRDevice, metaQuest3 } = await import('iwer'); const d = new XRDevice(metaQuest3); d.installRuntime({ forceInstall: true }); (window as any).xrDevice = d; }
  const g = new Game(); (window as any).game = g; (window as any).G = G;
  await g.load((f, s) => { $('#bar i').style.width = f * 100 + '%'; $('#st').textContent = s; });
  for (const [id, head, rows] of [['#kvr', HEAD, VR_ROWS], ['#kkeys', HEAD, KEY_ROWS]] as const) $(id).innerHTML = `<tr><th></th>${head.map(h => `<th>${h}</th>`).join('')}</tr>` + rows.map(r => `<tr>${r.map((c, i) => i ? `<td>${c}</td>` : `<th>${c}</th>`).join('')}</tr>`).join('');
  document.body.classList.add('ready'); const chap = () => (($('input[name=ch]:checked') as HTMLInputElement)?.value ?? 'foot') as any;
  const go = (card = false) => { document.body.classList.add('play'); g.begin(chap()); if (card) g.showControls(); };
  $('#desk').onclick = () => { go(); try { (g.e.renderer.domElement.requestPointerLock() as any)?.catch?.(() => {}); } catch { /* */ } };
  const vr = $('#vr') as HTMLButtonElement, xr = navigator.xr; const ok = xr && await xr.isSessionSupported('immersive-vr').catch(() => false);
  if (ok) vr.onclick = async () => { vr.disabled = true; try { const s = await xr!.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['bounded-floor'] }); g.e.renderer.xr.setReferenceSpaceType('local-floor'); await g.e.renderer.xr.setSession(s); go(!q.has('nocard')); s.addEventListener('end', () => { const c = g.here; ($(`input[value=${c === 'run' ? 'car' : c}]`) as HTMLInputElement).checked = true; g.stop(); g.ui.toggleMenu(false); document.body.classList.remove('play'); }); }
    catch (e) { console.error(e); $('#err').textContent = 'VR did not start: ' + (e as Error).message; } finally { vr.disabled = false; } };
  else { ($('#rkeys') as HTMLInputElement).checked = true; vr.disabled = true; vr.textContent = isSecureContext ? 'No VR headset found' : 'VR needs https'; }
  if (q.has('auto')) { ($(`input[value=${q.get('auto') || 'foot'}]`) as HTMLInputElement).checked = true; go(); }
}
boot().catch(e => { console.error(e); $('#st').textContent = 'Failed to start: ' + e.message; });

export async function foot({ ev, wait, shot, sim, until, tap }) {
  await ev(() => { game.begin('foot'); }); await wait(2500); await sim({ move: [0, 1], val: { triggerR: 1 } });
  await until('game.playerPos().z<171'); await sim({}); await wait(1200); await shot('drones'); for (let i = 0; i < 4; i++) { await wait(1500); await shot('stomp' + i); }
  await sim({ move: [0, 1] }); await until('game.playerPos().z<137', 40000); await wait(1200); await ev(() => { G.rig.deskYaw = 2.7; G.rig.deskPitch = .15; }); await sim({}); await wait(700); await shot('col0'); await wait(1300); await shot('col1'); await wait(2200); await shot('col2');
  await ev(() => { G.rig.deskYaw = 0; G.rig.deskPitch = 0; game.foot.pos.set(28, 0, 106); }); await wait(500); await shot('car'); await tap('a'); await until('G.mode=="car"'); await wait(900); await shot('incar');
  await sim({ val: { triggerR: 1 } }); for (let i = 0; i < 8; i++) { await wait(1500); await ev(() => { game.car.place(game.car.root.position.clone().setX(29), 0); }).catch(() => {}); await shot('drive' + i); }
}
export async function hangar({ ev, wait, shot, sim, until, tap }) {
  await ev(() => { game.begin('hangar'); }); await wait(1500); await shot('arrive'); await ev(() => { const h = game.hangar.liftFloor; window.T = h.clone(); game.foot.pos.copy(h); G.rig.deskYaw = 0; }); await wait(600);
  await ev(() => { const m = game.mech.pos, p = game.foot.pos; G.rig.deskYaw = Math.atan2(-(m.x - p.x), -(m.z - p.z)); G.rig.deskPitch = 0.5; }); await wait(300); await shot('liftbottom'); await ev(() => game.hangar.callLift(true)); await wait(4000); await shot('liftmid'); await until('game.hangar.liftY>8.1', 15000); await shot('lifttop');
  await ev(() => { const l = game.hangar.ladder, p = game.foot.pos; p.set(l.x + l.normal.x * .55, l.yBottom + .1, l.z + l.normal.z * .55); G.rig.deskYaw = Math.atan2(l.normal.x, l.normal.z); G.rig.deskPitch = .2; }); await wait(200); await shot('ladder'); await sim({ move: [0, 1] }); await until('game.foot.pos.y>10.9', 8000); await wait(900); await sim({}); await shot('hatchfloor');
  await ev(() => { const h = game.mech.model.hatchPoint.getWorldPosition(game.foot.pos.clone()), p = game.foot.pos; G.rig.deskYaw = Math.atan2(-(h.x - p.x), -(h.z - p.z)); }); await wait(300); await shot('hatch'); await tap('a'); await until('G.mode=="mech"'); await wait(1500); await shot('dark');
  for (let k = 0; k < 3; k++) { await until('G.interactables.some(i=>i.mode=="touch"&&i.enabled())', 8000); await wait(300); await ev(() => { const it = G.interactables.filter(i => i.mode == 'touch' && i.enabled()); window.nI = it.length; it[0]?.onUse(1); }); } await wait(1500); await shot('switched'); await sim({ val: { gripL: 1, gripR: 1 } }); await wait(1200); for (let i = 0; i < 5; i++) { await wait(1500); await shot('boot' + i); } await until('game.mech.booted', 15000); await sim({}); await until('game.mech.control', 9000); await wait(300); await shot('ready');
  await sim({ move: [0, 1] }); await until('game.mission.step=="battle"', 20000); await shot('out');
}
export async function battle({ ev, wait, shot, sim, until, tap }) {
  await ev(() => { game.begin('battle'); game.hangar.doorOpen = 1; }); await wait(1500); await sim({ move: [0, 1] }); await until('game.mech.pos.z>-300', 20000); await shot('walk');
  const aim = () => ev(() => { const t = G.combat.nearest(game.mech.pos, 'enemy', 900, 'mech'); if (!t) return; const h = G.rig.headPos, dx = t.pos.x - h.x, dz = t.pos.z - h.z, w = Math.atan2(-dx, -dz); let d = w - game.mech.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); G.rig.deskYaw = d; G.rig.deskPitch = Math.atan2(t.pos.y + 10 - h.y, Math.hypot(dx, dz)); });
  await sim({ val: { triggerL: 1 } }); for (let i = 0; i < 12; i++) { await aim(); await wait(120); } await shot('locks'); await sim({}); await wait(900); await shot('swarm'); await sim({ val: { triggerR: 1 } }); for (let i = 0; i < 60; i++) { await aim(); await wait(150); if (i % 20 == 5) await shot('rifle' + i); }
  await sim({}); await tap('stickR'); await wait(700); await aim(); await wait(300); await shot('titan'); await tap('b'); await wait(600); await tap('triggerR'); await wait(200); await shot('titansaber'); await tap('stickR'); await wait(800); await shot('chase'); await tap('stickR');
  await ev(() => { game.mission.units.filter(u => u.team == 'enemy').forEach(u => G.combat.hurt(u, 9999, u.pos.clone(), u.pos.clone().set(0, 0, 1))); }); await wait(1200); await shot('kill'); await wait(6000); await shot('wave2'); console.log(await ev(() => game.mission.wave));
}
export async function heli({ ev, wait, shot, sim, tap }) {
  await ev(() => { game.begin('foot'); game.to(game.heliM); }); await wait(1500); await shot('pad'); await sim({ look: [0, 1] }); await wait(4000); await shot('up'); await sim({ move: [0, 1] }); await wait(1500); await tap('b'); await wait(3500); await shot('plane'); await tap('stickR'); await wait(700); await shot('chase');
}
/** Emulated Quest: run with query "emulate&quest" */
async function vrSetup({ pg, ev, wait, until }) {
  await pg.click('#vr'); await until('G.input.vr', 8000); await wait(1000); await ev(() => { if (game.ui.cardOpen) { game.ui.card(false); } });
  await ev(() => { const d = xrDevice, R = d.controllers.right, L = d.controllers.left; d.position.set(0.3, 1.7, 0.2);
    window.hand = (c, x, y, z, p = 0, yw = 0) => { const h = d.position; c.position.set(h.x + x, h.y + y, h.z + z); const cy = Math.cos(yw / 2), sy = Math.sin(yw / 2), cp = Math.cos(p / 2), sp = Math.sin(p / 2); c.quaternion.set(sp * cy, cp * sy, -sp * sy, cp * cy); };
    window.R = R; window.L = L; hand(R, .2, -.3, -.4); hand(L, -.2, -.35, -.35);
    // put a hand at a world position
    window.handAt = (c, w, off = 0) => { const p = w.clone(); G.rig.root.worldToLocal(p); c.position.set(p.x, p.y, p.z + off); }; });
}
export async function vrfoot(h) {
  const { pg, ev, wait, shot, until } = h; await vrSetup(h);
  await wait(600); await shot('foot'); await ev(() => { R.updateButtonValue('trigger', 1); L.updateAxes('thumbstick', 0, -1); }); await wait(2500); await shot('footfire'); await ev(() => { R.updateButtonValue('trigger', 0); L.updateAxes('thumbstick', 0, 0); console.log(1); });
}
export async function vrcar(h) {
  const { pg, ev, wait, shot, until } = h; await vrSetup(h);
  await ev(() => { game.restart('car'); }); await wait(600); await ev(() => { game.foot.pos.set(28, 0, 106); }); await wait(300); await ev(() => R.updateButtonValue('a-button', 1)); await wait(150); await ev(() => R.updateButtonValue('a-button', 0)); await until('G.mode=="car"', 4000); await wait(800); await shot('car'); await ev(() => R.updateButtonValue('trigger', 1)); await wait(3000); await shot('cardrive'); await ev(() => R.updateButtonValue('trigger', 0));
}
export async function vrclimb(h) {
  const { pg, ev, wait, shot, until } = h; await vrSetup(h);
  await ev(() => { game.restart('hangar'); }); await wait(500); await ev(() => { game.hangar.callLift(true); game.hangar.liftY; game.mission.step = 'lift'; const l = game.hangar.ladder; game.foot.teleport(game.foot.pos.clone().set(l.x + l.normal.x * .5, 8.3, l.z + l.normal.z * .5), Math.atan2(l.normal.x, l.normal.z)); });
  await until('game.hangar.liftY>8', 16000); await ev(() => { const l = game.hangar.ladder; game.foot.teleport(game.foot.pos.clone().set(l.x + l.normal.x * .5, 8.3, l.z + l.normal.z * .5), Math.atan2(l.normal.x, l.normal.z)); }); await wait(200); await shot('ladder');
  for (let i = 0; i < 9; i++) { const c = i % 2 ? 'L' : 'R'; const y0 = await ev(() => game.foot.pos.y); if (y0 > 10.9) break;
    await ev(c => { const l = game.hangar.ladder, h = window[c]; const p = game.foot.pos.clone(); p.set(l.x, Math.min(l.yTop + .3, game.foot.pos.y + 1.75), l.z); handAt(h, p); }, c).catch(() => {}); await pg.evaluate(c => { const l = game.hangar.ladder, p = game.foot.pos.clone(); p.set(l.x, Math.min(l.yTop + .3, game.foot.pos.y + 1.75), l.z); handAt(window[c], p); }, c); await wait(80);
    await pg.evaluate(c => { window[c].updateButtonValue('squeeze', 1); window[c === 'R' ? 'L' : 'R'].updateButtonValue('squeeze', 0); }, c); await wait(80); for (let k = 0; k < 8; k++) { await pg.evaluate(c => { window[c].position.y -= .08; }, c); await wait(30); } console.log('climb', i, (await ev(() => game.foot.pos.y)).toFixed(2), await ev(() => !!game.foot.climbing)); }
  await ev(() => { R.updateButtonValue('squeeze', 0); L.updateButtonValue('squeeze', 0); }); await wait(1000); await shot('climbed');
  await ev(() => R.updateButtonValue('a-button', 1)); await wait(150); await ev(() => R.updateButtonValue('a-button', 0)); await until('G.mode=="mech"', 4000); await wait(3000); await shot('dark');
  for (let k = 0; k < 3; k++) { await until('G.interactables.some(i=>i.mode=="touch"&&i.enabled())', 8000); await ev(() => { const it = G.interactables.find(i => i.mode == 'touch' && i.enabled()); handAt(R, it.pos()); }); await wait(500); console.log('switches', await ev(() => game.mech.cockpit.switches)); await ev(() => hand(R, .2, -.3, -.4)); await wait(1500); }
  await ev(() => { R.updateButtonValue('squeeze', 1); L.updateButtonValue('squeeze', 1); }); await wait(6500); await shot('boot'); await until('game.mech.control', 20000); await ev(() => { R.updateButtonValue('squeeze', 0); L.updateButtonValue('squeeze', 0); hand(R, .3, -.15, -.5); hand(L, -.2, -.1, -.5); }); await wait(900); await shot('arms'); console.log('shield', await ev(() => game.mech.shieldUp));
}
export async function vrmech(h) {
  const { pg, ev, wait, shot, until } = h; await vrSetup(h);
  await ev(() => { game.restart('battle'); }); await wait(500); await ev(() => { hand(R, .3, -.15, -.5); hand(L, -.2, -.1, -.5); game.mech.pos.z = -300; }); await wait(1200); await shot('arms'); console.log('shield', await ev(() => game.mech.shieldUp));
  await ev(() => { L.updateAxes('thumbstick', 0, 0); R.updateButtonValue('thumbstick', 1); }); await wait(200); await ev(() => R.updateButtonValue('thumbstick', 0)); await wait(1200); await shot('titan');
  await ev(() => { R.updateButtonValue('b-button', 1); }); await wait(200); await ev(() => { R.updateButtonValue('b-button', 0); hand(R, .4, .2, -.3, .6); }); await wait(700); await ev(() => { const u = game.mission.units.find(u => u.team == 'enemy'), m = game.mech; u.pos.set(m.pos.x + Math.sin(m.yaw) * -11, 0, m.pos.z - Math.cos(m.yaw) * 11); window.U = u; window.hp0 = u.hp; }); await shot('saber0'); for (let k = 0; k <= 10; k++) { await pg.evaluate(t => hand(R, .4 - .8 * t, .2 - .5 * t, -.5, .6 - 1.4 * t, .5 * t), k / 10); await wait(22); if (k == 6) await shot('saber1'); } await wait(300); console.log('saber dmg', await ev(() => hp0 - U.hp));
  await ev(() => { R.updateButtonValue('thumbstick', 1); }); await wait(200); await ev(() => R.updateButtonValue('thumbstick', 0)); await wait(900); await shot('chase'); await ev(() => L.updateButtonValue('y-button', 1)); await wait(150); await ev(() => L.updateButtonValue('y-button', 0)); await wait(300); await shot('menu');
}

export async function drive({ ev, wait, shot, sim, until, tap }) {
  await ev(() => { game.begin('car'); game.foot.pos.set(28, 0, 106); }); await wait(500); await tap('a'); await until('G.mode=="car"', 4000); await wait(700); await sim({ val: { triggerR: 1 } });
  for (let i = 0; i < 9; i++) { await wait(1300); await shot(i); } await until('game.car.root.position.z<-300', 9000); await sim({ val: { triggerL: 1 } }); await wait(2500); await shot('end');
}
export async function fly({ ev, wait, shot, sim, tap }) {
  await ev(() => { game.begin('foot'); game.to(game.heliM); }); await wait(900); await sim({ look: [0, 1] }); await wait(7000); await sim({ move: [0, .2] }); await wait(800); await tap('b'); await wait(3500); await shot('plane'); await tap('stickR'); await wait(700); await shot('chase'); await sim({ move: [.7, 0] }); await wait(1500); await shot('bank');
}
/** triangle/draw breakdown with the headset profile: query "quest" */
export async function perf({ pg, wait }) {
  for (const c of ['foot', 'battle']) { await pg.evaluate(c => { game.begin(c); if (c === 'battle') game.mech.pos.z = -300; }, c); await wait(3500);
    console.log(c, JSON.stringify(await pg.evaluate(() => { game.ui.menuOpen = true; const r = game.e.renderer, s = game.e.scene, t = () => { r.render(s, game.e.camera); return [r.info.render.calls, r.info.render.triangles]; }; const base = t(), out = { base }; for (const o of s.children) if (o.visible) { o.visible = false; const n = t(); o.visible = true; if (base[1] - n[1] > 2000 || base[0] - n[0] > 1) out[o.name || o.type + o.id] = [base[0] - n[0], base[1] - n[1]]; }
      const w = G.world.group; for (const o of w.children) if (o.visible) { o.visible = false; const n = t(); o.visible = true; if (base[1] - n[1] > 4000) out['world/' + (o.name || o.type + o.id)] = [base[0] - n[0], base[1] - n[1]]; } game.ui.menuOpen = false; return out; }))); }
}

export async function legs({ ev, wait, shot, sim, until, tap }) {
  await ev(() => { game.begin('car'); game.foot.pos.set(28, 0, 106); }); await wait(500); await tap('a'); await until('G.mode=="car"', 4000); await wait(700); await sim({ val: { triggerR: 1 } });
  await until('game.car.root.position.z<25', 12000); for (let i = 0; i < 6; i++) { console.log(await ev(() => { const u = game.mission.units.find(u => u.team == 'enemy'); return [game.car.root.position.z, u?.pos.z, u?.pos.x].map(v => v?.toFixed(1)).join(); })); await shot(i); await wait(120); }
}
export async function cockpit({ ev, wait, shot, sim, tap }) {
  await ev(() => { game.begin('battle'); game.mech.pos.z = -290; }); await wait(1500); await shot('rifle'); await sim({ val: { gripL: 1 } }); await wait(900); await shot('shield'); await sim({}); await tap('b'); await wait(900); await shot('saber'); await tap('triggerR'); await wait(230); await shot('slash');
}
export async function under({ ev, wait, shot, sim, until, tap }) {
  await ev(() => { game.begin('car'); game.foot.pos.set(28, 0, 106); }); await wait(500); await tap('a'); await until('G.mode=="car"', 4000); await wait(700); await ev(() => { G.rig.deskPitch = .35; }); await sim({ val: { triggerR: 1 } });
  await until('game.mission.units.some(u=>u.team=="enemy"&&game.car.root.position.z-u.pos.z<34)', 14000); for (let i = 0; i < 5; i++) { await shot(i); await wait(60); }
}
export async function vrseat(h) {
  const { ev, wait } = h; await vrSetup(h); await wait(400);
  const m = () => ev(() => { const s = game.mech.seat, p = s.worldToLocal(G.rig.headPos.clone()), f = G.rig.headFwd.clone().applyQuaternion(s.quaternion.clone().invert()); return JSON.stringify({ headInSeat: p.toArray().map(v => +v.toFixed(3)), fwd: f.toArray().map(v => +v.toFixed(3)), cam: G.camera.position.toArray().map(v => +v.toFixed(3)) }); });
  await ev(() => game.restart('battle')); await wait(1200); console.log('restart', await m()); await ev(() => { xrDevice.position.set(0.5, 1.3, 0.2); }); await wait(300); console.log('leaned .2 right .4 down', await m());
  await ev(() => R.updateButtonValue('thumbstick', 1)); await wait(900); await ev(() => R.updateButtonValue('thumbstick', 0)); await wait(300); console.log('recentred', await m(), await ev(() => game.mech.view));
}
export async function death({ ev, wait, until, shot, st }) {
  await ev(() => game.begin('foot')); await wait(800); await ev(() => { game.foot.pos.z = 150; for (let i = 0; i < 4; i++) game.foot.body.takeDamage(40, game.foot.pos, G.sunDir); }); await wait(500); console.log('foot dead', await ev(() => !game.foot.body.alive)); console.log('respawned', await until('game.foot.body.alive&&game.foot.pos.z>190', 7000));
  await ev(() => game.restart('battle')); await wait(500); await ev(() => game.mech.body.takeDamage(9999, game.mech.pos.clone(), G.sunDir)); await wait(400); console.log('mech dead', await ev(() => game.mech.dead)); console.log('respawned', await until('!game.mech.dead&&game.mech.control&&game.mech.body.hp>1000', 7000)); await wait(1500); await shot('re');
  await ev(() => game.restart('car')); await wait(300); await ev(() => game.to(game.carM)); await wait(900); await ev(() => game.car.body.takeDamage(999, game.car.root.position.clone(), G.sunDir)); console.log('car death->foot', await until('G.mode=="foot"&&!game.car.destroyed', 8000));
  const mem = []; for (let i = 0; i < 5; i++) { await ev(i => game.restart(['foot', 'car', 'hangar', 'battle', 'foot'][i]), i); await wait(1200); mem.push(await ev(() => { const m = game.e.renderer.info.memory; return [m.geometries, m.textures, game.e.scene.children.length, G.combat.targets.length, G.interactables.length, G.world.colliders.length].join('/'); })); } console.log('geo/tex/children/targets/interact/colliders', mem.join('  '));
}
export async function win({ ev, wait, until, shot, sim, tap }) {
  await ev(() => { game.begin('battle'); game.mech.pos.z = -290; }); await wait(1000);
  await sim({ val: { x: 1 } }); console.log('ejected', await until('G.mode=="foot"', 5000)); await sim({}); await until('!game.glide.active', 4000); await wait(300); await shot('eject'); console.log(await ev(() => [game.foot.pos.distanceTo(game.mech.pos).toFixed(1), game.ui.active?.label])); await tap('a'); console.log('reboarded', await until('G.mode=="mech"&&game.mech.control', 4000));
  for (let w = 0; w < 3; w++) { await wait(700); await until('game.mission.units.every(u=>!u.arriving)', 9000); await ev(() => { for (const u of [...game.mission.units]) if (u.team == 'enemy') G.combat.hurt(u, 99999, u.pos.clone(), G.sunDir); }); if (w == 2) { await wait(1500); await shot('bosskill'); } await until(`game.mission.wave>=${w + 2}`, 9000); } console.log('state', await ev(() => game.mission.step + ' ' + game.mission.wave)); await wait(1500); await shot('win');
}

/** the REAL walk: lift button -> ride -> walk over the bridge -> ladder -> hatch, only with player inputs. h.mode: 'prompt' | 'stick' */
async function walkUp(h, how) {
  const { ev, wait, shot, sim, tap } = h, until = async (f, ms) => { if (!await h.until(f, ms)) { await shot('fail'); throw new Error('stopped at ' + f); } return true; }; await wait(400);
  await ev(() => { const l = game.hangar.liftFloor; game.foot.teleport(l.clone(), Math.PI / 2); }); await wait(300); console.log('prompt on lift:', await ev(() => game.ui.active?.label)); await tap('a'); await until('game.hangar.liftY>8.1', 14000); await wait(300);
  await sim({ move: [0, 1] }); if (how === 'stick') { console.log('climbed by stick', await until('game.foot.pos.y>10.9', 9000)); await sim({}); }
  else { await until('game.ui.active?.label=="CLIMB LADDER"', 6000); await sim({}); await wait(300); await shot('prompt'); await tap('a'); console.log('climbed by A', await until('game.foot.pos.y>10.9', 6000)); }
  await wait(900); console.log('prompt at top:', await ev(() => [game.ui.active?.label, game.foot.pos.toArray().map(v => v.toFixed(1)).join()])); await shot('top'); await tap('a'); console.log('in cockpit', await until('G.mode=="mech"', 3000));
}
export async function ladderA(h) { await h.ev(() => { game.begin('hangar'); }); await walkUp(h, 'prompt'); }
export async function ladderW(h) { await h.ev(() => { game.begin('hangar'); }); await walkUp(h, 'stick'); }
export async function vrladder(h) { await vrSetup(h); await h.ev(() => game.restart('hangar')); await walkUp(h, 'stick'); }
export async function liftdbg({ ev, wait }) {
  await ev(() => { game.begin('hangar'); }); await wait(400); await ev(() => { game.foot.teleport(game.hangar.liftFloor.clone(), 0); }); await wait(300);
  console.log(await ev(() => JSON.stringify({ foot: game.foot.pos, head: G.rig.headPos, menu: game.ui.menuOpen, act: G.interactables.map(i => { const p = i.pos(); return [i.label, i.enabled(), i.radius, +Math.hypot(p.x - G.rig.headPos.x, p.z - G.rig.headPos.z).toFixed(2), +(p.y - G.rig.headPos.y).toFixed(2)].join(); }) })));
}
/** rocket: stand on the mark, hold thrust, ride up, separate, arrive */
export async function launch({ ev, wait, until, shot }) {
  await ev(() => { game.begin('call'); }); await wait(2500); await shot('call');
  await ev(() => { game.mech.pos.set(26, 0, -288); }); await wait(500); await shot('mark'); await ev(() => { dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); });
  console.log('count', await until('game.orbit.state!="call"', 3000)); await wait(3000); await ev(() => { dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); }); await shot('ignite');
  await until('game.orbit.state=="lift"', 4000); await wait(3000); await shot('lift1'); await wait(3500); await shot('lift2');
  console.log('ascent', await until('game.orbit.state=="ascent"', 15000)); for (let i = 0; i < 6; i++) { await wait(2600); await shot('asc' + i); }
  console.log('arrive', await until('game.orbit.state=="arrive"', 8000)); await wait(1500); await shot('arrive'); console.log('fight', await until('game.orbit.state=="fight1"', 8000), await ev(() => [G.mode, game.mech.space, game.mech.control, game.mech.script === null]));
}
export async function orbit({ ev, wait, until, shot, sim }) {
  await ev(() => { game.begin('space'); }); await wait(1500); await shot('start'); await sim({ move: [0, 1] }); await wait(2500); await shot('fly'); console.log('speed', await ev(() => game.mech.vel.length().toFixed(0))); await sim({});
  await wait(1500); await shot('f1'); await ev(() => game.mech.setView('chase')); await wait(1200); await shot('chase'); await ev(() => game.mech.setView('titan')); await wait(1200); await shot('titan'); await ev(() => game.mech.setView('cockpit'));
  const kill0 = () => ev(() => { for (const u of game.orbit.units) if (u.alive) G.combat.hurt(u, 1e5, u.pos.clone(), G.sunDir, game.mech.body); }); await kill0(); await wait(400); await shot("kill"); await wait(4500); await kill0(); await wait(600); await kill0();
  console.log('cruiser', await until('game.orbit.state=="fight2"', 6000)); await wait(4500); await ev(() => { const c = game.orbit.space.cruiser.cores[0].pos.clone(); game.mech.pos.copy(c).addScaledVector(c.clone().normalize(), -170); const q = game.mech.q.clone(); G.camera.matrix; game.mech.q.setFromRotationMatrix(new (G.camera.matrix.constructor)().lookAt(game.mech.pos, c, { x: 0, y: 1, z: 0 })); }); await wait(500); await shot('cruiser');
  await ev(() => { for (const c of game.orbit.space.cruiser.cores) G.combat.hurt(c, 1e5, c.pos.clone(), G.sunDir, game.mech.body); }); await wait(1200); await shot('boom1'); await wait(3500); await shot('boom2'); console.log('dock phase', await until('game.orbit.state=="dock"', 16000), await ev(() => game.orbit.units.filter(u => u.alive).length));
}
export async function dock(h) {
  const { ev, wait, until, shot, sim, tap } = h, must = async (f, ms) => { if (!await until(f, ms)) { await shot('fail'); throw new Error('stopped at ' + f); } return true; };
  await ev(() => { game.begin('dock'); }); await wait(1200); await sim({ move: [0, 1] }); await must('game.orbit.state=="auto"', 25000); await sim({}); console.log('docked', await must('game.orbit.state=="docked"', 16000));
  await ev(() => { game.restart('foot'); }); await wait(1200); console.log('back in city', await ev(() => [G.mode, G.world.group.visible, game.orbit.inSpace, G.camera.far, game.mech.cockpit.state])); await shot('city');
}
async function finale({ ev, wait, until, shot, sim, tap }, must, touch) {
  await wait(1800); await must('game.mech.cockpit.state=="down"', 4000); const sw = [[.42, -.34, -.5], [0, -.5, -.5], [-.42, -.34, -.5], [0, .27, -.56]];
  const act = async i => { if (touch) await touch(sw[i]); else { await ev(p => { G.rig.deskYaw = Math.atan2(-p[0], -p[2]); G.rig.deskPitch = Math.atan2(p[1], Math.hypot(p[0], p[2])); }, sw[i]); await wait(150); console.log('prompt', await ev(() => game.ui.active?.label)); await tap('a'); } };
  await wait(400); for (let i = 0; i < 3; i++) { await act(i); await must(`game.mech.cockpit.switches==${2 - i}`, 3000); if (i == 0) { await wait(1300); await ev(() => { G.rig.deskPitch = 0; G.rig.deskYaw = 0; }); await shot('dying'); await wait(1200); } else await wait(1300); }
  await ev(() => { G.rig.deskPitch = 0; G.rig.deskYaw = 0; }); await wait(1600); await shot('off'); await act(3); await must('game.orbit.state=="open"', 3000); await ev(() => { G.rig.deskPitch = 0; G.rig.deskYaw = 0; }); await wait(1300); await shot('opening'); await wait(1900); await shot('opened');
  await tap('a'); await must('G.mode=="foot"', 3000); await wait(1500); await shot('lip'); await ev(() => { G.rig.deskPitch = -0.7; }); await wait(200); await shot('lipdown'); console.log('lip above deck', await ev(() => (game.foot.pos.y - game.orbit.space.carrier.cradle.pos.y).toFixed(1)));
  await ev(() => { G.rig.deskPitch = -0.2; }); if (touch) { await ev(() => { handAt(R, game.orbit.line); R.updateButtonValue('squeeze', 1); }); } else await tap('a'); await must('game.orbit.state=="winch"', 2000); await wait(2600); await shot('winch1'); await ev(() => { G.rig.deskYaw += 2.6; G.rig.deskPitch = 0.3; }); await wait(1200); await shot('winch2'); await ev(() => { G.rig.deskYaw -= 2.6; G.rig.deskPitch = -0.05; }); console.log('landed', await must('game.orbit.state=="bay"', 9000)); if (touch) await ev(() => { R.updateButtonValue('squeeze', 0); hand(R, .2, -.3, -.4); }); await wait(900); await shot('bay1');
  const p0 = await ev(() => game.foot.pos.toArray()); await sim({ move: [0, 1] }); await wait(1300); await sim({}); const p1 = await ev(() => game.foot.pos.toArray()); console.log('walked', Math.hypot(p1[0] - p0[0], p1[2] - p0[2]).toFixed(1)); await shot('bay2'); await ev(() => { G.rig.deskYaw += 3.14; G.rig.deskPitch = 0.45; }); await wait(300); await shot('bay3'); console.log('prompt in bay:', await ev(() => game.ui.active?.label ?? 'none'));
}
/** from the bay mouth to the deck: shutdown, hatch, winch */
export async function ending(h) {
  const { ev, wait, until, shot } = h, must = async (f, ms) => { if (!await until(f, ms)) { await shot('fail'); throw new Error('stopped at ' + f); } return true; };
  await ev(() => { game.begin('dock'); }); await wait(900); await ev(() => { const c = game.orbit.space.carrier; game.mech.pos.copy(c.mouth).addScaledVector(c.approachDir, -80); }); await must('game.orbit.state=="docked"', 20000); await finale(h, must);
}
/** close-ups of the crew in both hangars */
export async function crew({ ev, wait, shot }) {
  await ev(() => { game.begin('hangar'); }); await wait(600); const c = async (n, x, y, z, yaw, p = -0.05) => { await ev(a => { const v = game.foot.pos.clone().set(a[0], a[1], a[2]); game.foot.teleport(v, a[3]); G.rig.deskPitch = a[4]; game.weapons.setActive(false); Object.defineProperty(game.orbit, 'peaceful', { get: () => true, configurable: true }); }, [x, y, z, yaw, p]); await wait(350); await shot(n); };
  // stand 2 m in front of each person
  const spots = await ev(() => game.hangar.crew.list.map(f => [f.x, f.y, f.z, f.r])); let n = 0; for (const k of [0, 1, 2, 4, 5]) { const [x, y, z, r] = spots[k], a = r + .45; await ev(() => { game.foot.ride = null; }); await c('c' + n++, x - Math.sin(a) * 1.9, y, z - Math.cos(a) * 1.9, a + Math.PI, -.28); }
}
export async function vrorbit(h) { await vrSetup(h); await h.ev(() => game.restart('space')); await h.wait(1500); await h.shot('start'); await h.sim({ move: [0, 1] }); await h.wait(2000); await h.shot('fly'); await h.sim({}); await h.ev(() => game.restart('dock')); await h.wait(1500); await h.shot('dock'); console.log(await h.ev(() => JSON.stringify([game.orbit.state, game.mech.space, game.mech.pos]))); }
export async function vrlaunch(h) { await vrSetup(h); await h.ev(() => { game.restart('call'); }); await h.wait(1200); await h.ev(() => { game.mech.pos.set(26, 0, -291); game.orbit.launch(); }); await h.wait(8000); await h.shot('lift'); console.log('ascent', await h.until('game.orbit.state=="ascent"', 15000)); await h.wait(9000); await h.shot('asc'); console.log('fight', await h.until('game.orbit.state=="fight1"', 25000)); }
/** imperfect autopilot plays the orbit battle: is it winnable, and how hard does it hit back? */
export async function orbitbot({ ev, wait, shot }) {
  await ev(() => { game.begin('space'); }); await wait(800);
  await ev(() => { const Q = G.camera.quaternion.constructor, V = G.sunDir.constructor, M = G.camera.matrix.constructor; let k = 0, minHp = 1; window.log = []; const T0 = performance.now(); window.bot = setInterval(() => { const M0 = game.mech, st = game.orbit.state; if (!M0.space || M0.script) return; const hp = M0.body.hp / M0.body.maxHp; if (hp < minHp) minHp = hp; window.sum = { t: ((performance.now() - T0) / 1000).toFixed(0), st, hp: hp.toFixed(2), minHp: minHp.toFixed(2), left: G.combat.targets.filter(t => t.team == 'enemy' && t.alive).length, dead: game.dead };
    let best = null, bd = 1e9; const f = new V(0, 0, -1).applyQuaternion(M0.q); for (const t of G.combat.targets) if (t.alive && t.team == 'enemy') { const d = t.pos.clone().sub(M0.pos), s = d.length() * (1.4 - f.dot(d.normalize())); if (s < bd) { bd = s; best = t; } }
    if (!best) { G.input.sim = { val: {} }; return; } const c = best.pos.clone(); c.y += best.height / 2; const dist = c.distanceTo(M0.pos); c.addScaledVector(best.vel, dist / 700); const hd = M0.model.root.localToWorld(new V(0, 16.1, -.5)); const q = new Q().setFromRotationMatrix(new M().lookAt(hd, c, new V(0, 1, 0))); const err = Math.sin(k * .13) * .03; q.multiply(new Q().setFromAxisAngle(new V(0, 1, 0), err)); M0.q.rotateTowards(q, 1.35 * .033); k++;
    const val = { triggerR: 1 }; if (k % 90 < 45) val.triggerL = 1; G.input.sim = { val, move: [Math.sin(k * .02), dist > 200 ? 1 : 0.2] }; }, 33); });
  for (let i = 0; i < 9; i++) { await wait(6000); console.log(JSON.stringify(await ev(() => window.sum))); if (i == 0 || i == 5) await shot('b' + i); if (await ev(() => game.orbit.state == 'dock')) break; }
}
/** win on the ground and let the story carry on by itself; then restart repeatedly and look for leaks */
export async function story({ ev, wait, until }) {
  await ev(() => { game.begin('battle'); }); await wait(500);
  for (let w = 0; w < 3; w++) { await wait(700); await until('game.mission.units.every(u=>!u.arriving)', 9000); await ev(() => { for (const u of [...game.mission.units]) if (u.team == 'enemy') G.combat.hurt(u, 99999, u.pos.clone(), G.sunDir); }); await until(`game.mission.wave>=${w + 2}`, 9000); }
  console.log('call by itself', await until('game.orbit.state=="call"', 16000));
  await ev(() => { game.restart('space'); }); await wait(1200); await ev(() => { game.mech.body.takeDamage(1e6, game.mech.pos.clone(), G.sunDir); }); await wait(500); console.log('after death', await ev(() => game.dead), await until('!game.dead && game.orbit.state=="fight1"', 9000));
  const mem = () => ev(() => JSON.stringify([game.e.renderer.info.memory, G.combat.targets.length])); for (const s of ['space', 'battle', 'dock', 'space', 'foot', 'dock', 'call', 'space']) { await ev(s => game.restart(s), s); await wait(1300); if (s == 'space') console.log(s, await mem()); }
}

/** finale in VR with real hand positions */
export async function vrdock(h) {
  await vrSetup(h); const { ev, wait, until, shot } = h, must = async (f, ms) => { if (!await until(f, ms)) { await shot('fail'); throw new Error('stopped at ' + f); } return true; };
  await ev(() => { game.restart('dock'); }); await wait(1200); await ev(() => { const c = game.orbit.space.carrier; game.mech.pos.copy(c.mouth).addScaledVector(c.approachDir, -80); }); await must('game.orbit.state=="docked"', 20000);
  await finale(h, must, async p => { await ev(p => { const w = game.mech.cockpit.group.localToWorld(game.foot.pos.clone().set(...p)); handAt(R, w); }, p); await wait(250); await ev(() => hand(R, .2, -.3, -.4)); });
}
/** does the shot go where the CONTROLLER points? seated player, looking 25 degrees aside while boarding */
export async function vraim(h) {
  await vrSetup(h); const { ev, wait } = h; await ev(() => { const d = xrDevice; d.position.set(0.1, 1.15, 0); d.quaternion.set(0, 0, 0, 1); }); await wait(4000);
  await ev(() => { const a = 25 * Math.PI / 360; xrDevice.quaternion.set(0, Math.sin(a), 0, Math.cos(a)); }); await wait(150); await ev(() => { game.restart('battle'); }); await wait(900); await ev(() => { xrDevice.quaternion.set(0, 0, 0, 1); }); await wait(300);
  console.log('seated', await ev(() => { const y = q => Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)); return 'cockpit vs body yaw error deg: ' + ((y(G.rig.headQuat) - game.mech.yaw) * 57.3).toFixed(1); }));
  for (const [x, y] of [[0, 0], [-0.25, 0.02], [0.3, 0.05], [0, 0.12]]) { await ev(([x, y]) => { for (const u of [...game.mission.units]) if (u.team == 'enemy') { u.pos.y = -500; u.body && (u.body.pos.y = -500); } hand(R, .22, -.42, -.32, y, x); }, [x, y]); await wait(700);
    console.log('aim', x, y, await ev(() => { const M = game.mech, h = G.input.hands[1], V = h.pos.constructor, d = new V(0, 0, -1).applyQuaternion(h.quat), t = M.aimP.clone().sub(h.pos), mz = M.model.muzzle, md = new V(0, 0, -1).applyQuaternion(mz.getWorldQuaternion(h.quat.clone())), fd = M.aimP.clone().sub(mz.getWorldPosition(new V())); return `controller->hit ${(d.angleTo(t) * 57.3).toFixed(2)} deg, barrel->hit ${(md.angleTo(fd) * 57.3).toFixed(1)} deg, dist ${t.length().toFixed(0)} hot ${M.hot}`; })); }
}
/** six identical VR saber swings at an enemy 11 m ahead */
export async function vrsaber(h) {
  const { pg, ev, wait } = h; await vrSetup(h); await ev(() => { game.restart('battle'); }); await wait(500); await ev(() => { hand(R, .3, -.15, -.5); hand(L, -.2, -.1, -.5); game.mech.pos.z = -300; }); await wait(900);
  await ev(() => R.updateButtonValue('b-button', 1)); await wait(200); await ev(() => R.updateButtonValue('b-button', 0)); await wait(400); const out = [];
  for (let n = 0; n < 6; n++) { await ev(() => { hand(R, .4, .2, -.3, .6); }); await wait(700); await ev(() => { const u = game.mission.units.find(u => u.team == 'enemy' && u.alive), m = game.mech; u.pos.set(m.pos.x + Math.sin(m.yaw) * -11, 0, m.pos.z - Math.cos(m.yaw) * 11); window.U = u; u.hp = 700; });
    await ev(() => new Promise(r => { const t0 = performance.now(), f = () => { const t = Math.min(1, (performance.now() - t0) / 300); hand(R, .4 - .8 * t, .2 - .5 * t, -.5, .6 - 1.4 * t, .5 * t); t < 1 ? requestAnimationFrame(f) : setTimeout(r, 300); }; f(); })); out.push(await ev(() => Math.round(700 - U.hp))); }
  console.log('swings', out.join(' '), await ev(() => game.mech.weapon));
}
/** geometry/texture counts over repeated full visits to orbit, bay and city: must level off */
export async function leak({ ev, wait }) {
  const out = []; for (let i = 0; i < 5; i++) { for (const c of ['battle', 'dock', 'hangar']) { await ev(c => { game.restart(c); }, c); await wait(1500); if (c == 'dock') { await ev(() => { const k = game.orbit.space.carrier; game.mech.pos.copy(k.cradle.pos); game.mech.pos.y += 9; }); await wait(1200); } } out.push(await ev(() => { const m = game.e.renderer.info.memory; return m.geometries + '/' + m.textures; })); } console.log('geo/tex per round', out.join('  '));
}
/** the new district: river, bridges, road blocks from fixed cameras */
export async function river({ ev, wait, shot }) {
  await ev(() => { game.begin('car'); }); await wait(1500);
  const cams = { air: [-120, 60, -190, -.55, -.5], over: [26, 90, -180, 0, -.9], bridge: [-26, 1.7, -225, 0, 0], broken: [20, 1.7, -238, -.25, 0], north: [26, 1.7, -300, Math.PI, 0], block: [26, 1.7, 24, 0, 0], bank: [-5, 1.7, -240, -.9, -.12], apron: [-10, 25, -330, 2.7, -.2] };
  for (const [k, c] of Object.entries(cams)) { await ev(c => { game.foot.ride = () => true; const p = game.foot.pos; p.set(c[0], c[1] > 2 ? c[1] : 0, c[2]); game.foot.body.hp = 100; G.rig.deskYaw = c[3]; G.rig.deskPitch = c[4]; }, c); await wait(500); await shot(k); }
}
export async function menu({ ev, wait, shot }) {
  await ev(() => { game.begin('foot'); }); await wait(900); await ev(() => game.ui.toggleMenu(true)); await wait(400); await shot('open');
  // every row must be reachable by looking at it
  console.log(await ev(async () => { const ui = game.ui, n = ui.items.length, seen = new Set(); for (let y = -.4; y < .4; y += .02) for (const x of [-.4, .4]) { G.rig.deskYaw = -Math.atan2(x, 1.3); G.rig.deskPitch = Math.atan2(y - .06, Math.hypot(1.3, x)); G.camera.quaternion.setFromEuler(new G.camera.rotation.constructor(G.rig.deskPitch, G.rig.deskYaw, 0, 'YXZ')); G.camera.updateMatrixWorld(true); ui.update(.016); if (ui.hover >= 0) seen.add(ui.hover); } return `rows ${n}, reachable ${seen.size}`; }));
}
/** drives the car by following the arrows only; logs every corner */
const pilot = () => { window.log2 = []; const c = game.car; let last = ''; window.bot = setInterval(() => { if (G.mode !== 'car') { G.input.sim = { val: {} }; clearInterval(window.bot); return; } const w = game.ui.waypoint; if (!w) return; const dx = w.x - c.pos.x, dz = w.z - c.pos.z, k = `${w.x},${w.z}`; if (k !== last) { last = k; window.log2.push(k); }
  let d = Math.atan2(-dx, -dz) - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const D = Math.hypot(dx, dz), want = Math.abs(d) > .5 ? 7 : Math.min(24, 8 + D * .28), go = c.speed < want; window.stk = c.speed < 1 ? (window.stk ?? 0) + 1 : (window.stk ?? 0) > 100 ? window.stk : 0; if (window.stk > 30) { window.stk = window.stk > 100 ? window.stk + 1 : 101; if (window.stk > 125) window.stk = 0; G.input.sim = { move: [Math.sign(d), 0], val: { triggerL: 1 } }; return; } G.input.sim = { move: [Math.max(-1, Math.min(1, -d * 1.6)), 0], val: { triggerR: go ? 1 : 0, triggerL: c.speed > want + 3 ? .7 : 0 } }; }, 50); };
export async function route({ ev, wait, shot, until }) {
  await ev(() => { game.begin('car'); game.to(game.carM); }); await wait(1300); await ev(pilot); let t = Date.now(); for (let i = 0; i < 8 && await ev(() => G.mode === 'car'); i++) { await wait(4500); await shot(i); }
  await until('G.mode!="car"', 50000); console.log('drive', ((Date.now() - t) / 1000).toFixed(0) + 's', 'car hp', await ev(() => game.car.body.hp), 'corners', await ev(() => window.log2.join(' | ')));
  await wait(250); await shot('fling'); await until('!game.foot.ride', 9000); await wait(400); await shot('landed'); await ev(() => { G.rig.deskYaw = Math.atan2(-(26 - game.foot.pos.x), -(-331 - game.foot.pos.z)); G.input.sim = { val: {}, move: [0, 1] }; }); t = Date.now(); await wait(2500); await shot('run'); await until('game.mission.step=="hangar"', 20000); console.log('run', (Date.now() - t) / 1000, 's hp', await ev(() => game.foot.body.hp)); await shot('hangar');
}
/** straight at the hangar in the tiltrotor */
export async function sam({ ev, wait, shot, until }) {
  await ev(() => { game.begin('foot'); game.to(game.heliM); }); await wait(900); await ev(() => { const h = game.heli; h.pos.set(60, 60, 0); h.vel.set(0, 0, -30); h.yaw = .1; G.input.sim = { val: {}, move: [0, 1], look: [0, .1] }; });
  await until('game.traps.lockT>.5', 15000); await shot('lock'); await until('game.traps.lockT>1.2||G.mode=="foot"', 6000); await shot('inbound'); await until('G.mode=="foot"', 9000); await wait(350); await shot('hit'); await ev(() => { G.input.sim = { val: {}, move: [.3, 1] }; G.rig.deskPitch = .7; }); await until('game.traps.chute.visible', 5000); await wait(900); await shot('chute'); await ev(() => { G.rig.deskPitch = -.35; G.rig.deskYaw = Math.atan2(-(26 - game.foot.pos.x), 331 + game.foot.pos.z); }); await wait(1800); await shot('glide'); await until('!game.foot.ride', 14000); await ev(() => { G.rig.deskPitch = 0; }); await wait(300); await shot('down'); console.log(await ev(() => { const p = game.foot.pos, h = game.heli.pos; return `from hangar door ${Math.hypot(p.x - 26, p.z + 331).toFixed(0)} m, step ${game.mission.step}, wreck at ${h.x.toFixed(0)},${h.y.toFixed(0)},${h.z.toFixed(0)}`; }));
}
export async function sprint({ ev, wait, shot, sim, tap }) {
  await ev(() => { game.begin('car'); game.foot.teleport(new G.scene.position.constructor(26, 0, 90), 0); G.rig.deskYaw = 0; }); await wait(500); const sp = () => ev(() => +Math.hypot(game.foot.vel.x, game.foot.vel.z).toFixed(1));
  await sim({ move: [0, 1] }); await wait(2200); console.log('run', await sp()); await shot('run'); await sim({ move: [0, 1], val: { triggerR: 1 } }); await wait(900); console.log('firing', await sp()); await sim({ move: [0, 1], val: { triggerL: 1 } }); await wait(900); console.log('aiming', await sp()); await sim({ move: [0, 1], val: { stickL: 1 } }); await wait(1200); console.log('stick-click sprint', await sp()); await sim({ move: [0, -1] }); await wait(1200); console.log('backwards', await sp());
  // squeeze past a road block, then wade the river and climb out
  await sim({ move: [0, 1] }); await ev(() => { game.foot.pos.set(26 + 6.75, 0, 9); }); await wait(4000); console.log('past block z', await ev(() => +game.foot.pos.z.toFixed(1)));
  await ev(() => { game.foot.pos.set(10, 0, -243.6); }); await wait(2500); await shot('wade'); console.log('in water', await ev(() => [game.foot.pos.y.toFixed(1), game.foot.wet.toFixed(1)].join()), await sp()); await wait(9000); console.log('climbed out', await ev(() => [game.foot.pos.y.toFixed(1), game.foot.pos.z.toFixed(0), game.mission.step].join()));
}
/** car against things: broken bridge, tree, lamp, giant's leg */
export async function bumps({ ev, wait, shot, until }) {
  await ev(() => { game.begin('car'); game.to(game.carM); }); await wait(1200); const V3 = 'new G.scene.position.constructor';
  const run = async (n, x, z, yaw, v, ms) => { await ev(([x, z, yaw, v]) => { const c = game.car; c.reset(); c.place(new G.scene.position.constructor(x, 0, z), yaw); c.vel.set(-Math.sin(yaw) * v, 0, -Math.cos(yaw) * v); window.mn = 99; clearInterval(window.iv); window.iv = setInterval(() => { window.mn = Math.min(window.mn, c.speed); }, 30); }, [x, z, yaw, v]); await wait(ms); console.log(n, await ev(() => { const c = game.car; return `min speed ${window.mn.toFixed(1)} hp ${c.body.hp.toFixed(0)} at ${c.pos.x.toFixed(1)},${c.pos.y.toFixed(1)},${c.pos.z.toFixed(1)} flooded ${c.flooded}`; })); };
  await run('road block', 26, 30, 0, 18, 1600); await shot('block'); await run('pavement furniture', 32.2, 70, 0, 16, 1700);
  await ev(() => { const u = game.mission.spawn('heavy', 'enemy', new G.scene.position.constructor(78, 0, -100), Math.PI, 9000); u.order = { goto: u.pos.clone() }; window.leg = u; }); await wait(1500); const L = await ev(() => { const p = window.leg.model.footL.getWorldPosition(new G.scene.position.constructor()); return [p.x, p.z]; }); await run("giant's leg", L[0], L[1] + 14, 0, 15, 900); await shot('leg'); await ev(() => { game.mission.units.forEach(u => u.dispose()); game.mission.units = []; });
  await run('broken bridge', 26, -225, 0, 22, 3500); await shot('river'); await ev(() => { G.input.sim = { val: { a: 1 } }; }); await wait(200); await ev(() => { G.input.sim = { val: {} }; }); await wait(1500); await shot('out');
}
export async function legdbg({ ev, wait }) { await ev(() => { game.begin('car'); game.to(game.carM); }); await wait(1200); await ev(() => { const V = G.scene.position.constructor; game.car.place(new V(78, 0, -70), 0); game.mission.done.add('legs'); const u = game.mission.spawn('heavy', 'enemy', new V(78, 0, -100), Math.PI, 9000); u.order = { goto: u.pos.clone() }; window.leg = u; }); await wait(1500);
  console.log(await ev(() => JSON.stringify(game.car.obstacles().map(o => [o.p.x, o.p.y, o.p.z, o.r].map(v => +v.toFixed(1)))) + JSON.stringify([game.car.pos, window.leg.pos])));
  await ev(() => { const o = game.car.obstacles()[0], c = game.car; c.place(new G.scene.position.constructor(o.p.x, 0, o.p.z + 9), 0); c.vel.set(0, 0, -15); window.mn = 99; window.iv = setInterval(() => { window.mn = Math.min(window.mn, c.speed); }, 20); }); await wait(700); console.log('min speed', await ev(() => window.mn), await ev(() => JSON.stringify([game.car.pos, game.car.obstacles().map(o => o.p)]))); }
/** headset: menu fits, mine and missile throw the pilot out without turning the view */
export async function vrmenu(h) { const { ev, wait, shot, tap } = h; await vrSetup(h); await ev(() => game.begin('foot')); await wait(1200); await tap('y'); await wait(500); await shot('open');
  console.log(await ev(async () => { const ui = game.ui, seen = new Set(), hits = {}; for (let y = -.4; y < .36; y += .022) for (const x of [-.35, .35]) { hand(R, .2, -.3, -.4, Math.atan2(y + .24, .9), -Math.atan2(x - .2, .9)); await new Promise(r => setTimeout(r, 45)); if (ui.hover >= 0) seen.add(ui.hover); } return `rows ${ui.items.length}, reachable with the controller ${seen.size}`; })); }
export async function vrmine(h) { const { ev, wait, shot, until } = h; await vrSetup(h); const yaw = () => ev(() => +(Math.atan2(-G.rig.headFwd.x, -G.rig.headFwd.z) * 57.3).toFixed(1)); await ev(() => { game.begin('car'); game.to(game.carM); }); await wait(1200);
  await ev(() => { game.car.place(new G.scene.position.constructor(-26, 0, -232), 0); game.car.vel.set(0, 0, -20); }); await wait(300); await shot('mines'); const a = await yaw(); await until('G.mode=="foot"', 4000); await wait(60); console.log('view before/after blast', a, await yaw()); await wait(500); await shot('air'); await until('!game.foot.ride', 6000); await wait(300); await shot('down'); console.log(await ev(() => [game.foot.pos.x.toFixed(1), game.foot.pos.y.toFixed(1), game.foot.pos.z.toFixed(1), 'head', G.rig.headPos.y.toFixed(2), 'timeScale', game.timeScale, 'vignette', game.ui.vignette].join()));
  await h.sim({ move: [0, 1] }); await wait(2000); console.log('run speed', await ev(() => Math.hypot(game.foot.vel.x, game.foot.vel.z).toFixed(1))); await ev(() => { hand(L, .12, -.25, -.7); }); }
export async function vrsam(h) { const { ev, wait, shot, until } = h; await vrSetup(h); await ev(() => { game.begin('foot'); game.to(game.heliM); }); await wait(1000); await ev(() => { const h = game.heli; h.pos.set(-20, 70, -110); h.vel.set(0, 0, -20); h.yaw = -.2; G.input.sim = { val: {}, move: [0, 1] }; }); await until('G.mode=="foot"', 14000); await until('game.traps.chute.visible', 6000); await wait(1500); await shot('chute'); await until('!game.foot.ride', 14000); await wait(300); await shot('down'); console.log(await ev(() => [game.mission.step, game.foot.pos.x.toFixed(0), game.foot.pos.z.toFixed(0)].join())); }
export async function routedbg({ ev, wait }) { await ev(() => { game.begin('car'); game.to(game.carM); }); await wait(1200);
  for (const [x, z] of [[77.6, -238.2], [78, -229], [74, -236], [60, -234], [26, -30], [-26, 20], [130, -100], [-180, -180]]) { await ev(([x, z]) => game.car.place(new G.scene.position.constructor(x, 0, z), 0), [x, z]); const o = []; for (let i = 0; i < 4; i++) { await wait(200); o.push(await ev(() => { const r = game.mission.route, c = r.corner; return `${c.x},${c.z}${r.sign.visible ? '*' : ''} rot ${(r.sign.rotation.y * 57.3).toFixed(0)}`; })); } console.log(x, z, '->', o.join(' | ')); } }
/** faster repeat of the drive, reports every spot where the car hangs; name the run with a different port of call */
export async function route2({ ev, wait, pg, until }) {
  await ev(() => { game.begin('car'); game.to(game.carM); }); await wait(1300); await ev(pilot); await ev(() => { window.hang = []; window.iv2 = setInterval(() => { const c = game.car, n = window.hang.length; if (window.stk > 60 && window.stk < 110) { const near = window.hang.some(h => Math.hypot(h[0] - c.pos.x, h[2] - c.pos.z) < 4); if (!near) window.hang.push([+c.pos.x.toFixed(1), +c.pos.y.toFixed(1), +c.pos.z.toFixed(1)]); } }, 100); });
  const t = Date.now(); const ok = await until('G.mode!="car"', 78000); console.log(ok ? 'through' : 'STUCK', ((Date.now() - t) / 1000).toFixed(0) + 's', JSON.stringify(await ev(() => [window.hang, game.car.pos, +game.car.yaw.toFixed(2), game.ui.waypoint, game.car.speed]))); if (!ok) { await ev(() => { clearInterval(window.bot); game.carM.chase = true; const c = game.car.chase; c.back = 16; c.up = 22; }); await wait(900); await pg.screenshot({ path: `shots/p_stuck_${Date.now() % 1000}.png` }); }
}
/** dying on the last stretch restarts there, not at the car */
export async function rundeath({ ev, wait, until, shot }) { await ev(() => { game.begin('run'); }); await wait(1500); await shot('start'); await ev(() => { game.foot.sinceHit = 0; for (let i = 0; i < 4; i++) game.foot.body.takeDamage(45, game.foot.pos.clone(), G.sunDir); }); console.log('died', await ev(() => game.dead)); await until('!game.dead', 7000); await wait(300); console.log(await ev(() => [game.mission.step, game.foot.body.hp, game.foot.pos.x.toFixed(0), game.foot.pos.z.toFixed(0), game.car.destroyed].join())); }
/** the bay mouth from several places: look for surfaces fighting. Reports pixels that flip when the eye moves 2 mm */
export async function mouth({ pg, ev, wait, shot }) {
  await ev(() => { game.begin('dock'); }); await wait(900); await ev(() => { const o = game.orbit, c = o.space.carrier; c.setDoor(1, true); o.space.showPlanet(); const F = game.foot; game.goFoot(c.footSpawn, 0); game.ui.fade = 0; o.set('bay'); game.ui.objective(''); });
  const P = [[0, 0, 40], [0, 12.5, 46], [15, 0, 14], [-20.6, 12, 20], [0, 0, 9]]; let n = 0;
  for (const [x, y, z] of P) { await ev(([x, y, z]) => { const c = game.orbit.space.carrier.cradle.pos, p = c.clone(); p.x += x; p.y += y; p.z += z - 48; game.foot.teleport(p, Math.atan2(x, z)); game.foot.ride = () => true; game.foot.pos.copy(p); }, [x, y, z]); await wait(500); await shot('m' + n++);
    console.log('flips', await ev(() => { const r = game.e.renderer, g = r.getContext(), w = g.drawingBufferWidth, h = g.drawingBufferHeight, R = G.rig.root, S = game.orbit.space, vis = [S.carrier.field, S.carrier.people]; const V = vis.map(o => o.visible); vis.forEach(o => { o.visible = false; }); const grab = () => { r.render(game.e.scene, game.e.camera); const a = new Uint8Array(w * h * 4); g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, a); return a; };
      const cnt = new Uint8Array(w * h); let prev = grab(); for (let i = 0; i < 12; i++) { R.position.y += .002; R.updateMatrixWorld(); const c = grab(); for (let p = 0; p < w * h; p++) if (Math.abs(c[p * 4] - prev[p * 4]) + Math.abs(c[p * 4 + 2] - prev[p * 4 + 2]) > 60) cnt[p]++; prev = c; } vis.forEach((o, i) => { o.visible = V[i]; }); let k = 0; for (const c of cnt) if (c >= 4) k++; return k; })); }
}
/** every seat change by camera move: samples the head path and checks for jumps */
export async function glide(h) {
  const { ev, wait, shot, until, tap, sim } = h;
  const rec = () => ev(() => { window.J = []; if (window.recOn) return; window.recOn = 1; const u = game.ui.update.bind(game.ui); game.ui.update = dt => { u(dt); const p = G.rig.headPos, q = G.rig.headQuat; J.push([p.x, p.y, p.z, q.x, q.y, q.z, q.w, G.dt, G.rig.scale, game.ui.fade, +game.glide.active]); }; });
  const rep = async n => console.log(n, await ev(() => { let v = 0, w = 0, d = 0, a = 0, t = 0; for (let i = 1; i < J.length; i++) { const A = J[i - 1], B = J[i], l = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), an = 2 * Math.acos(Math.min(1, Math.abs(A[3] * B[3] + A[4] * B[4] + A[5] * B[5] + A[6] * B[6]))); d += l; a += an; if (B[10]) t += B[7]; v = Math.max(v, l / Math.max(B[7], .008)); w = Math.max(w, an / Math.max(B[7], .008)); } return `travel ${d.toFixed(1)}m turn ${(a * 57.3).toFixed(0)}deg time ${t.toFixed(2)}s max ${v.toFixed(1)}m/s ${(w * 57.3).toFixed(0)}deg/s mode ${G.mode} busy ${game.busy} fade ${game.ui.fade.toFixed(2)} scale ${G.rig.scale}`; }));
  const go = async (n, act, ks = [250, 350, 350, 350]) => { await rec(); await act(); let i = 0; for (const k of ks) { await wait(k); await shot(n + i++); } await until('!game.glide.active', 5000); await wait(250); await rep(n); await shot(n + 'end'); };
  await ev(() => { game.begin('car'); }); await wait(900); await ev(() => { game.foot.teleport(game.car.exitPoint(game.foot.pos.clone()), 0); }); await wait(300);
  await go('car', () => tap('a')); await wait(500); await go('carout', () => tap('a')); await wait(400); console.log('still outside', await ev(() => G.mode));
  await ev(() => { const p = game.heli.exitPoint(game.foot.pos.clone()); game.foot.teleport(p, 1); }); await wait(400); await go('heli', () => tap('a')); await wait(300); await go('heliout', () => tap('a'));
  await ev(() => { game.restart('hangar'); const t = game.mech.model.hatchPoint.getWorldPosition(game.foot.pos.clone()); }); await wait(700); await ev(() => { const M = game.mech, t = M.model.hatchPoint.getWorldPosition(game.foot.pos.clone()); t.z -= Math.cos(M.yaw) * 1.6; game.foot.teleport(t, M.yaw + Math.PI); game.foot.ride = () => true; }); await wait(300);
  await go('mech', () => ev(() => game.boardMech(false))); console.log('boot', await until('game.mech.cockpit.hatch===0', 6000));
  await ev(() => game.restart('battle')); await wait(900); await go('eject', () => ev(() => { game.mech.wantExit = true; })); await wait(300); await go('board', () => tap('a')); console.log('control', await ev(() => [game.mech.control, game.mech.view, game.mech.model.b?.hatchT?.scale.x]));
  await ev(() => game.mech.setView('titan')); await wait(500); await go('titan', () => ev(() => { game.mech.wantExit = true; })); console.log('human size', await ev(() => G.rig.scale === 1 && G.rig.headPos.y - game.foot.pos.y < 2));
  // A kept down through the whole move must not throw the driver straight out again
  await ev(() => { game.restart('car'); game.foot.teleport(game.car.exitPoint(game.foot.pos.clone()), 0); }); await wait(400); await sim({ val: { a: 1 } }); await wait(2200); console.log('A held: still driving', await ev(() => G.mode)); await sim({}); await wait(200); await tap('a'); await until('!game.glide.active&&G.mode=="foot"', 3000);
  // restart in the middle of a move, and the fade option
  await ev(() => { game.to(game.carM); }); await wait(300); await ev(() => game.restart('foot')); await wait(500); console.log('restart mid-move', await ev(() => [G.mode, game.busy, game.glide.active, G.input.mute]));
  await ev(() => { game.ui.items.find(i => i.label().startsWith('Changing')).act(); game.to(game.carM); }); await wait(900); console.log('fade option', await ev(() => [G.mode, game.busy, game.glide.active, game.ui.fade.toFixed(2), game.ui.items.length])); await ev(() => game.ui.items.find(i => i.label().startsWith('Changing')).act());
}
/** the same seat changes in the emulated headset */
export async function vrglide(h) { await vrSetup(h); await glide(h); }
/** the carrier's crew up close: heads follow only from near and in front, bodies never turn; the mechanics have something to repair */
export async function baycrew({ ev, wait, until, shot }) {
  await ev(() => { game.begin('dock'); }); await wait(900); await ev(() => { const c = game.orbit.space.carrier; game.mech.pos.copy(c.mouth).addScaledVector(c.approachDir, -80); }); if (!await until('game.orbit.state=="docked"', 20000)) throw new Error('not docked');
  await ev(() => { game.mech.model.setHatch(1); game.orbit.set('open'); game.orbit.stepOut(); }); await wait(600); await ev(() => { game.foot.ride = null; game.orbit.set('bay'); });
  // stand `dist` from person k, `off` radians away from straight ahead of them, looking at them
  const at = async (k, dist, off, pitch = -.12) => { await ev(([k, dist, off, pitch]) => { const f = game.orbit.space.carrier.crew.list[k], a = f.r + off, v = game.foot.pos.clone().set(f.x - Math.sin(a) * dist, f.y, f.z - Math.cos(a) * dist); game.foot.teleport(v, a + Math.PI); G.rig.deskPitch = pitch; game.weapons.setActive(false); }, [k, dist, off, pitch]); await wait(1500);
    return ev(k => { const c = game.orbit.space.carrier.crew, y = n => { const m = game.foot.pos.clone(), q = G.camera.quaternion.clone(), M = G.camera.matrixWorld.clone(); c.mesh[n].getMatrixAt(k, M); M.decompose(m, q, m.clone()); return new (G.camera.rotation.constructor)().setFromQuaternion(q, 'YXZ').y; }, w = a => Math.atan2(Math.sin(a), Math.cos(a)); return { body: +w(y('body') - c.list[k].r).toFixed(2), head: +w(y('head') - c.list[k].r).toFixed(2) }; }, k); };
  for (const [k, d, o] of [[2, 3, 0], [2, 3, .8], [2, 3, -.8], [2, 3, 2.4], [2, 16, .5], [0, 3, .6], [3, 3, -.6]]) console.log(`person ${k} at ${d} m, ${o} rad:`, JSON.stringify(await at(k, d, o)));
  await at(2, 3.2, .8); await shot('front'); await at(5, 3, 1.15, -.2); await shot('mechanic'); await at(5, 3, -1.9, -.2); await shot('mechanic2'); await at(6, 3, 1.2, -.3); await shot('welder'); await at(6, 3, -1.5, -.3); await shot('welder2');
}

/** where the subject of each spoken hint is, seen from the player, at the moment the line starts */
const hintLog = ev => ev(() => {
  window.H = []; const rel = q => { const p = game.playerPos(), f = G.rig.headFwd, x = q.x - p.x, z = q.z - p.z; return Math.round(Math.hypot(x, z)) + 'm@' + Math.round(Math.atan2(f.x * z - f.z * x, f.x * x + f.z * z) * 57.3); }, add = s => window.H.push((performance.now() / 1000).toFixed(1) + ` ${G.mode} z${game.playerPos().z.toFixed(0)} ` + s);
  const s0 = G.subtitle, k = G.world.collapseNear; G.subtitle = (t, d, w) => { s0?.(t, d, w); if (t) add(t.slice(0, 34) + ' | foes ' + game.mission.units.filter(u => u.team == 'enemy' && u.alive).map(u => rel(u.pos)).join(' ')); };
  G.world.collapseNear = (x, z, m, d) => { const r = k(x, z, m, d); add(`COLLAPSE ${r} ${rel({ x, z })}`); return r; }; setInterval(() => { if (G.mode == 'foot') game.foot.body.hp = 100; }, 200);
});
async function hintFoot({ ev, wait, sim, until, shot }, name, stops) {
  await ev(() => game.begin('foot')); await hintLog(ev); await sim({ move: [0, 1] });
  for (const [z, ms] of stops) { await until(`game.playerPos().z<${z}`, 20000); await sim({}); await wait(ms); await sim({ move: [0, 1] }); }
  if (await until('window.H.some(l=>/COLLAPSE/.test(l))', 25000)) { await wait(1500); await shot(name + 1); await wait(1500); await shot(name + 2); } await until('game.playerPos().z<108', 9000); await sim({}); console.log((await ev(() => window.H.join('\n'))));
}
export async function hintrun(h) { await hintFoot(h, 'run', []); }
export async function hintwalk(h) { await hintFoot(h, 'walk', [[180, 4000], [160, 6000], [140, 4000]]); }
export async function hintcar({ ev, wait, sim, until, shot }) {
  await ev(() => { game.begin('car'); game.to(game.carM); }); await hintLog(ev); await wait(9000); await ev(() => { const V = G.scene.position.constructor; game.car.place(new V(78, 0, -28), 0); }); await sim({ val: { triggerR: 1 } });
  if (await until('window.H.some(l=>/legs/.test(l))', 12000)) for (let i = 0; i < 4; i++) { await shot(i); await wait(350); } await wait(1500); console.log((await ev(() => window.H.join('\n'))));
}

export async function camp({ ev, wait, shot, sim, until }) {
  await ev(() => game.begin('foot')); await wait(1600); await shot('start'); await ev(() => { G.rig.deskYaw = .75; G.rig.deskPitch = -.2; }); await wait(250); await shot('left'); await ev(() => { G.rig.deskYaw = -.75; }); await wait(250); await shot('right');
  await ev(() => { game.foot.teleport(new (G.scene.position.constructor)(25, 0, 184), Math.PI); G.rig.deskPitch = 0; }); await wait(400); await shot('back'); await ev(() => { G.rig.deskYaw = 0; }); const x = await ev(() => game.foot.pos.x); await ev(() => game.restart('foot')); await wait(400); await sim({ move: [0, 1] }); console.log('walks out', await until('game.playerPos().z<188', 6000));
}
export async function drops({ ev, wait, shot, until }) {
  await ev(() => { game.begin('battle'); game.hangar.doorOpen = 1; game.mech.pos.z = -300; game.mech.yaw = Math.PI; }); const s = () => ev(() => game.mission.units.map(u => `${u.palette}:${u.arriving ? 'air' : 'ground'}:${u.model.root.visible ? u.model.root.position.y.toFixed(0) : 'hidden'}`).join(' '));
  for (let i = 0; i < 7; i++) { await wait(700); console.log(await s()); if (i > 0 && i < 6) await shot(i); } console.log('all landed', await until('game.mission.units.every(u=>!u.arriving)', 9000)); await ev(() => { for (const u of game.mission.units) if (u.team == 'enemy') u.takeDamage(9999, u.pos, G.sunDir); }); console.log('wave 2', await until('game.mission.wave==2', 9000)); await wait(1200); await shot('w2'); console.log(await s(), await ev(() => game.enemies.units.filter(u => u.type == 'drone').map(u => u.pos.y.toFixed(0)).join())); await wait(6000); console.log('drones', await ev(() => game.enemies.units.filter(u => u.type == 'drone').map(u => u.pos.y.toFixed(0)).join()));
}
export async function swoop({ ev, wait, shot, until }) {
  await ev(() => { game.begin('foot'); game.foot.teleport(new (G.scene.position.constructor)(26, 0, 186), 0); G.rig.deskPitch = .35; setInterval(() => { game.foot.body.hp = 100; }, 100); }); for (let i = 0; i < 6; i++) { await wait(700); console.log(await ev(() => game.enemies.units.filter(u => u.team == 'enemy').map(u => u.type + u.pos.y.toFixed(0)).join())); if (i == 1) await shot('dive'); }
  await ev(() => { game.foot.teleport(new (G.scene.position.constructor)(26, 0, 171), 0); G.rig.deskYaw = -.8; }); await wait(1300); await shot('mech'); await ev(() => { game.foot.teleport(new (G.scene.position.constructor)(26, 0, 151), 0); G.rig.deskYaw = 0; }); await wait(900); await shot('crab'); await wait(2500); await shot('crab2'); console.log(await ev(() => game.enemies.units.filter(u => u.team == 'enemy').map(u => `${u.type} ${u.pos.x.toFixed(0)},${u.pos.z.toFixed(0)} drop ${u.drop}`).join(' | ')));
}
export async function streak({ ev, wait, shot, sim, until }) {
  await ev(() => { game.begin('space'); game.mech.body.takeDamage = () => {}; }); const s = () => ev(() => game.orbit.units.map(u => (u.inbound ? 'in' : 'on') + Math.round(u.c.distanceTo(game.mech.pos))).join(' ')); for (let i = 0; i < 5; i++) { await wait(600); console.log(await s()); if (i < 4) await shot(i); } console.log('engaged', await until('game.orbit.units.every(u=>!u.inbound)', 8000));
}
/** left side button + left stick = up / down along the pilot's own up, no forward motion; without it the stick goes forward */
export async function vrupdown(h) {
  const { ev, wait } = h; await vrSetup(h); await ev(() => { game.restart('space'); setInterval(() => { game.mech.body.hp = 2600; }, 100); }); await wait(1500);
  const run = async (grip, y) => { await ev(() => game.mech.vel.set(0, 0, 0)); await ev(([g, y]) => { L.updateButtonValue('squeeze', g); L.updateAxes('thumbstick', 0, -y); }, [grip, y]); await wait(900); return ev(() => { const v = game.mech.vel.clone().applyQuaternion(game.mech.q.clone().invert()); return ['right', v.x.toFixed(0), 'up', v.y.toFixed(0), 'fwd', (-v.z).toFixed(0)].join(' '); }); };
  console.log('stick up       ', await run(0, 1)); console.log('grip+stick up  ', await run(1, 1)); console.log('grip+stick down', await run(1, -1)); await ev(() => { L.updateButtonValue('squeeze', 0); L.updateAxes('thumbstick', 0, 0); });
}
/** the board after Enter VR: game and sound wait for a trigger pull */
export async function vrcard({ pg, ev, wait, until, shot }) {
  await pg.click('#vr'); await until('G.input.vr', 8000); await wait(1500); await shot('card'); const a = await ev(() => [game.ui.cardOpen, game.mission.t, G.audio.debug.ctx?.state]); await wait(800); console.log('waiting', a, await ev(() => game.mission.t)); await ev(() => { window.R = xrDevice.controllers.right; R.updateButtonValue('trigger', 1); }); await wait(200); await ev(() => R.updateButtonValue('trigger', 0)); await wait(1200); console.log('started', await ev(() => [game.ui.cardOpen, game.mission.t.toFixed(1), G.audio.debug.ctx?.state, game.weapons.ammo])); await shot('after');
}
export async function page({ pg, wait }) { for (const [n, w, h] of [['wide', 1440, 900], ['laptop', 1280, 720], ['quest', 1000, 640], ['phone', 390, 844]]) { await pg.setViewportSize({ width: w, height: h }); await wait(300); await pg.screenshot({ path: `shots/p_page_${n}.png` }); } await pg.setViewportSize({ width: 1440, height: 900 }); await pg.click('label:has(#rvr)'); await wait(200); await pg.screenshot({ path: 'shots/p_page_vr.png' }); }

/** Hoshino meets the pilot at the foot of the winch line: the real ride down, then her two lines */
export async function hoshino({ ev, wait, until, shot, tap }) {
  await ev(() => { game.begin('dock'); }); await wait(900); await ev(() => { const c = game.orbit.space.carrier; game.mech.pos.copy(c.mouth).addScaledVector(c.approachDir, -80); }); if (!await until('game.orbit.state=="docked"', 20000)) throw new Error('not docked');
  await ev(() => { window.T = []; const s = G.subtitle; G.subtitle = (t, d, w) => { s?.(t, d, w); if (t) T.push([game.orbit.state, (game.orbit.t ?? 0).toFixed?.(1), w, t]); }; game.mech.booted = false; game.orbit.openHatch(); game.mech.model.setHatch(1); game.orbit.stepOut(); }); await until('game.orbit.state=="lip"&&!game.glide.active', 9000); await wait(900); await ev(() => { G.rig.deskPitch = -.9; }); await wait(200); await shot('above'); await ev(() => { G.rig.deskPitch = 0; }); await tap('a'); await until('game.foot.pos.y-game.orbit.space.carrier.cradle.pos.y<4.5', 15000); await wait(900); await shot('ride'); // 0 deg = facing the pilot
  console.log('facing off by, deg:', await ev(() => { const p = G.rig.headPos, off = (x, z, r) => Math.round(Math.abs(Math.atan2(Math.sin(Math.atan2(x - p.x, z - p.z) - r), Math.cos(Math.atan2(x - p.x, z - p.z) - r))) * 57.3); return 'crew ' + game.orbit.space.carrier.crew.list.filter(f => !['walk', 'work', 'weld', 'signal'].includes(f.a)).map(f => off(f.x, f.z, f.r)).join(' ') + ' | soldiers ' + game.enemies.units.filter(u => u.alive && Math.hypot(u.vel.x, u.vel.z) < .6).map(u => off(u.pos.x, u.pos.z, u.yaw)).join(' '); }));
  if (!await until('game.orbit.state=="bay"', 20000)) throw new Error('not down');
  const see = () => ev(() => { const f = game.orbit.space.carrier.officerHead, p = G.rig.headPos; G.rig.deskPitch = -.06; return [Math.hypot(f.x - p.x, f.z - p.z).toFixed(1) + ' m ahead', (Math.atan2(f.x - p.x, -(f.z - p.z)) * 57.3).toFixed(0) + ' deg right']; });
  console.log(await see()); await ev(() => { G.camera.fov = 16; G.camera.updateProjectionMatrix(); G.rig.deskYaw = -.232; G.rig.deskPitch = -.02; }); await wait(700); await shot('salute'); await wait(500); await ev(() => { G.camera.fov = 70; G.camera.updateProjectionMatrix(); G.rig.deskYaw = 0; }); await wait(2600); await shot('meet');
  await ev(() => { const f = game.orbit.space.carrier.officerHead; game.foot.teleport(game.foot.pos.clone().set(f.x - .5, game.foot.pos.y, f.z + 1.7), -.28); }); await wait(900); await shot('close'); await ev(() => { game.foot.teleport(game.foot.pos.clone().add({ x: 2, y: 0, z: -.6 }), .75); }); await wait(1200); await shot('side'); await until('T.some(x=>/saved/.test(x[3]))', 9000); await wait(3600); await shot('look'); await wait(4500); await shot('back'); console.log(JSON.stringify(await ev(() => T.slice(-4)))); }

/** sound must survive a headset that loses wake-ups: listens to the finished mix */
export async function vrsound({ pg, ev, wait, until }) {
  await ev(() => { const A = G.audio.debug, c = A.ctx; window.lvl = () => new Promise(done => { let m = 0, n = 0; const b = new Float32Array(2048), i = setInterval(() => { an.getFloatTimeDomainData(b); for (const v of b) m = Math.max(m, Math.abs(v)); if (++n > 20) { clearInterval(i); done(`${c.state}, peak ${m.toFixed(3)}`); } }, 50); });
    window.an = c.createAnalyser(); an.fftSize = 2048; const con = AudioNode.prototype.connect, play = c.createBufferSource.bind(c); c.createBufferSource = () => { const s = play(); con.call(s, an); return s; }; });
  await pg.click('#vr'); await until('G.input.vr', 8000); await wait(1200); console.log('board up  ', await ev(() => [game.ui.cardOpen, game.mission.t])); console.log('          ', await ev(() => lvl()));
  // the worst case: the engine is asleep and the first three wake-ups are ignored
  await ev(async () => { const c = G.audio.debug.ctx, r = c.resume.bind(c); let n = 0; await c.suspend(); c.resume = () => ++n <= 3 ? Promise.reject(new Error('ignored')) : r(); }); console.log('asleep    ', await ev(() => G.audio.debug.ctx.state)); await ev(() => { window.R = xrDevice.controllers.right; R.updateButtonValue('trigger', 1); }); await wait(200); await ev(() => R.updateButtonValue('trigger', 0)); console.log('woke up   ', await until('G.audio.debug.ctx.state=="running"', 8000)); await wait(1500); console.log('playing   ', await ev(() => lvl()), await ev(() => game.ui.cardOpen));
  // headset taken off and put back on, quickly
  await ev(() => { game.setAway(true); game.setAway(false); }); await wait(1500); console.log('off and on', await ev(() => lvl())); await ev(() => game.setAway(true)); await wait(1500); console.log('off       ', await ev(() => G.audio.debug.ctx.state)); await ev(() => game.setAway(false)); await wait(1200); console.log('on again  ', await ev(() => lvl()));
}
/** start screen: the camera's whole loop. "roof" = highest city or prop model point within 15 m sideways of the path */
export async function title({ ev, wait, shot }) {
  console.log(await ev(() => { const cell = 5, H = new Map(), v = G.camera.position.clone(); for (const m of G.scene.children.flatMap(o => { const l = []; o.traverse(c => { if (c.isMesh && !c.isInstancedMesh && (c.name === 'city' || c.name === 'props' || c.name === 'billboards')) l.push(c); }); return l; })) { m.updateWorldMatrix(true, false); const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const k = Math.round(v.x / cell) + ',' + Math.round(v.z / cell); if (v.y > (H.get(k) ?? 0)) H.set(k, v.y); } }
    for (const b of G.world.buildings) for (let x = b.min.x; x <= b.max.x + 4; x += 4) for (let z = b.min.z; z <= b.max.z + 4; z += 4) { const k = Math.round(x / cell) + ',' + Math.round(z / cell); if (b.max.y > (H.get(k) ?? 0)) H.set(k, b.max.y); }
    const roof = (x, z) => { let m = 0; const a = Math.round(x / cell), b = Math.round(z / cell); for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) m = Math.max(m, H.get((a + i) + ',' + (b + j)) ?? 0); return m; }, out = ['cells ' + H.size + ', highest ' + Math.max(...H.values()).toFixed(0)];
    for (const cz of [0, 40]) for (const r of [120, 150, 180, 210, 240]) { let m = 0; for (let a = 0; a < 6.28; a += .02) m = Math.max(m, roof(Math.sin(a) * r, cz + Math.cos(a) * r)); out.push(`circle z${cz} r${r}: roof ${m.toFixed(0)}`); }
    if (game.titleCam) { let m = 1e9, at = 0; for (let a = 0; a < 6.284; a += .01) { game.titleCam(a); const p = G.rig.root.position, d = p.y - roof(p.x, p.z); if (d < m) { m = d; at = a; } } out.push(`used path: at least ${m.toFixed(1)} m above everything near it (at ${at.toFixed(2)})`); } return out.join('\n'); }));
  for (let i = 0; i < 6; i++) { await ev(i => { game.titleAt = i / 6 * 6.2832; }, i); await wait(450); await shot(i); }
}
/** the link preview picture, public/share.jpg: the player's mech in front of the city. SHARE=<angle index> saves that one, otherwise all angles go to shots/ */
export async function share({ pg, ev, wait, until }) {
  await pg.setViewportSize({ width: 1200, height: 630 });
  await ev(() => { game.begin('battle'); game.hangar.doorOpen = 1; const m = game.mech; m.setView('chase'); m.pos.set(2, 0, -288); m.yaw = 0; m.body.takeDamage = () => {}; });
  await until('game.mission.units.length>2&&game.mission.units.every(u=>!u.arriving)', 14000); await wait(500);
  await ev(() => { const m = game.mech; m.yaw = .25; }); await wait(700);
  await ev(() => {
    const u = game.ui; game.running = false; for (const k of ['sub', 'obj', 'stat', 'prompt', 'mark', 'ret']) u[k].mesh.scale.setScalar(0); u.fade = u.fadeTarget = 0;
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:9;display:flex;flex-direction:column;justify-content:flex-end;padding:0 0 52px 60px;background:linear-gradient(90deg,rgba(11,20,36,.82),rgba(11,20,36,.35) 45%,transparent 65%)';
    d.innerHTML = '<h1 style="font-size:150px;margin:0 0 22px">Unit<br>Zero</h1><p style="font-size:32px;margin:0;font-weight:600">Pilot a giant robot in your browser.<br>VR headset or desktop.</p>'; document.body.append(d);
  });
  const A = [[-6, 6, -18, 5.5], [-9, 3, -26, 5], [9, 3, -26, -5], [-13, 2.5, -20, 6]];
  for (let i = 0; i < A.length; i++) {
    if (process.env.SHARE && +process.env.SHARE !== i) continue;
    await ev(([x, y, z, side]) => { const p = game.mech.pos; game.titleCam = () => { const c = G.camera, r = G.rig.root; r.position.set(p.x + x, p.y + y, p.z + z); r.quaternion.identity(); r.scale.setScalar(1); r.updateMatrixWorld(); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.up.set(0, 1, 0); const t = p.clone(); t.x += side; t.y += 10; c.lookAt(t); }; }, A[i]);
    await wait(500); await pg.screenshot(process.env.SHARE ? { path: 'public/share.jpg', type: 'jpeg', quality: 84 } : { path: `shots/share_${i}.png` });
  }
}

import * as THREE from 'three';
import { G } from '../core/G';
import { SKY } from '../core/engine';
import { rng } from '../core/rng';
import { U } from './mats';

/** Painted panorama (azimuth x elevation 0..90deg): premultiplied-free RGBA clouds + mountains, composited over an analytic gradient. 1 draw. */
function paint() {
  const W = 4096, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!, R = rng(2024), D = W / 360;
  const sunAz = (Math.atan2(G.sunDir.z, G.sunDir.x) / (Math.PI * 2) + 1) % 1 * W;
  const puff = (x: number, y: number, r: number, col: string, hard = .8, sq = 1) => { for (const o of [0, -W, W]) { if (x + o < -r || x + o > W + r) continue; c.save(); c.translate(x + o, y); c.scale(1, sq); const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, col); g.addColorStop(hard, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.restore(); } };
  /** cumulus made of a few unequal domes. Every puff is toned by where it sits in its dome (sunny crown -> violet belly), so the mass reads as one volume */
  const cloud = (cx: number, base: number, w: number, h: number, haze: number) => {
    let d = cx - sunAz; if (d > W / 2) d -= W; if (d < -W / 2) d += W; const lx = -Math.sign(d) * Math.min(1, Math.abs(d) / 400), back = Math.max(0, 1 - Math.abs(d) / 750);
    const mix = (a: number[], b: number[], k: number) => a.map((q, i) => Math.round(q + (b[i] - q) * k)), rg = (a: number[], o: number) => `rgba(${a.join(',')},${o})`, hz = [236, 190, 164];
    const tones = [[138, 134, 184], [172, 158, 196], [222, 192, 200], [252, 226, 206], [255, 247, 230]].map((t, i) => mix(mix(t, [216, 150, 140], back * (i < 3 ? .45 : .1)), hz, haze));
    const nd = 2 + (R() * 4 | 0), P: { x: number; y: number; r: number; l: number }[] = [];
    for (let k = 0; k < nd; k++) { const u = nd > 1 ? k / (nd - 1) - .5 : 0, dw = w * (.2 + R() * .22), dh = h * (.35 + .65 * R()) * (1 - Math.abs(u) * .9), dx = cx + (u + (R() - .5) * .16) * w * .72; const n = 34 + Math.min(150, dw * dh / 170 | 0), m = Math.min(dw, dh);
      for (let i = 0; i < n; i++) { const a = R() * Math.PI, q = Math.sqrt(R()), px = Math.cos(a) * q, py = Math.sin(a) * q, r = (Math.min(38, m * .36) + 7) * (1.3 - .72 * q) * (.55 + R() * .75); P.push({ x: dx + px * dw, y: base - py * dh, r, l: .18 + py * .62 + px * lx * .3 + (R() - .5) * .3 }); } }
    if (back > .1) for (const p of P) puff(p.x, p.y, p.r * 1.13 + 4, `rgba(255,232,176,${.5 * back})`, .7);       // silver lining when back-lit
    for (const p of P) puff(p.x, p.y, p.r * 1.3, rg(tones[1], .16), .1);                                             // soft fringe
    P.sort((a, b) => a.l - b.l); for (const p of P) { const t = Math.max(0, Math.min(3.99, p.l * 4.4)) | 0; puff(p.x, p.y, p.r, rg(tones[t], .95), .8); puff(p.x + lx * p.r * .25, p.y - p.r * .26, p.r * .62, rg(tones[t + 1], .75), .55); }
    for (let i = 0; i < 7 + w / 60; i++) { const s = R() < .5 ? -1 : 1; puff(cx + s * w * (.3 + R() * .38), base - R() * h * .22, 14 + w * .09 * R(), rg(tones[2], .28), .05, .22); } // torn wisps
    c.save(); c.globalCompositeOperation = 'destination-out'; const g = c.createLinearGradient(0, base - h * .06, 0, base + h * .12 + 12); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.6, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,1)'); c.fillStyle = g; for (const o of [0, -W, W]) c.fillRect(cx + o - w, base - h * .06, w * 2, h * .5 + 40); c.restore();
  };
  const el = (deg: number) => H - deg * (H / 90);
  // high cirrus streaks
  for (let i = 0; i < 46; i++) { const x = R() * W, y = el(34 + R() * 34), w = 200 + R() * 500; c.save(); c.translate(x, y); c.rotate(-.1 + R() * .12); const g = c.createRadialGradient(0, 0, 0, 0, 0, w / 2); g.addColorStop(0, 'rgba(255,236,220,.34)'); g.addColorStop(1, 'rgba(255,236,220,0)'); c.scale(1, .035 + R() * .04); c.fillStyle = g; c.fillRect(-w, -w, w * 2, w * 2); c.restore(); }
  for (let i = 0; i < 9; i++) { const s = R(); cloud(R() * W, el(23 + R() * 17), 90 + s * s * 480, 20 + R() * 55, .04); }
  for (let i = 0; i < 9; i++) { const s = R(); cloud((i + R()) / 9 * W, el(9 + R() * 8), 120 + s * 520, 34 + R() * 110, .2); }
  for (const a of [.1, .47, .69]) cloud(a * W, el(4), 420 + R() * 420, 190 + R() * 190, .14); // towering cumulonimbus
  for (let i = 0; i < 20; i++) cloud((i + R()) / 20 * W, el(3.5), 120 + R() * 330, 18 + R() * 48, .5);
  // mountain ranges, hazier with distance
  const range = (amp: number, off: number, col: string, f: number, sd: number) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 4) { const t = x / W * Math.PI * 2; let y = 0; for (let k = 1; k < 7; k++) y += Math.abs(Math.sin(t * Math.round(f * k * 1.7) + sd * k)) / k; c.lineTo(x, el(off + amp * (y / 2.4 - .35))); } c.lineTo(W, H); c.fill(); };
  range(6.4, 2.2, 'rgb(186,158,176)', 2, 1.7); range(4.2, 1.3, 'rgb(160,134,158)', 3, 4.1);
  { const x = .295 * W, h = el(12.5), b = el(0), w = 15 * D; const g = c.createLinearGradient(0, h, 0, b); g.addColorStop(0, 'rgb(150,138,176)'); g.addColorStop(1, 'rgb(190,156,170)'); c.globalCompositeOperation = 'source-over'; c.fillStyle = g; c.beginPath(); c.moveTo(x - w, b); c.quadraticCurveTo(x - w * .32, el(4.5), x - 26, h); c.lineTo(x - 8, h + 5); c.lineTo(x + 6, h - 2); c.lineTo(x + 28, h + 3); c.quadraticCurveTo(x + w * .34, el(4.5), x + w, b); c.fill(); c.fillStyle = 'rgb(250,238,232)'; c.beginPath(); c.moveTo(x - 26, h); c.lineTo(x - 8, h + 5); c.lineTo(x + 6, h - 2); c.lineTo(x + 28, h + 3); c.lineTo(x + 56, h + 38); c.lineTo(x + 34, h + 28); c.lineTo(x + 20, h + 50); c.lineTo(x + 2, h + 30); c.lineTo(x - 18, h + 54); c.lineTo(x - 30, h + 28); c.lineTo(x - 54, h + 40); c.fill(); }
  range(2.6, .5, 'rgb(143,118,138)', 5, 2.2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 2; return t;
}
export function createSky(group: THREE.Group) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    uniforms: { uGrain: U.uGrain, uTime: U.uTime, t: { value: paint() }, sun: { value: G.sunDir }, zen: { value: new THREE.Color(SKY.zenith) }, hor: { value: new THREE.Color(SKY.horizon) }, fog: { value: new THREE.Color(SKY.fog) } },
    vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; gl_Position.z*=.99999; }',
    fragmentShader: `varying vec3 d; uniform sampler2D t,uGrain; uniform float uTime; uniform vec3 sun,zen,hor,fog;
void main(){ vec3 n=normalize(d); float e=asin(clamp(n.y,-1.,1.))/1.5707963; float a=atan(n.z,n.x)/6.2831853;
vec3 mid=vec3(.36,.56,.72); float q=max(e,0.); vec3 c=mix(hor,mid,smoothstep(0.,.27,q)); c=mix(c,zen,smoothstep(.16,.8,q));
float s=max(dot(n,sun),0.); c+=vec3(1.,.72,.42)*(pow(s,6.)*.22+pow(s,48.)*.35);
vec2 uv=vec2(a,q); { float am=smoothstep(.1,.2,q); vec2 w1=texture2D(uGrain,n.xz*.9+vec2(uTime*.0006,0.)).gb-.5, w2=texture2D(uGrain,vec2(n.x-n.z,n.y*2.)*2.6-uTime*.0009).gb-.5; uv+=(w1*vec2(.022,.05)+w2*vec2(.007,.018))*(.12+.88*am)*step(.0,q); }
// slow light shafts fanning out of the sun
vec3 sx=normalize(cross(sun,vec3(0.,1.,0.))), sy=cross(sx,sun); vec2 sp=vec2(dot(n,sx),dot(n,sy)); vec2 sd=sp/max(length(sp),1e-3); float ry=texture2D(uGrain,sd*.17+vec2(uTime*.0011,.4)).g*texture2D(uGrain,sd*.31-uTime*.0016).b;
float rays=smoothstep(.2,.42,ry)*smoothstep(.35,.95,s)*(1.-smoothstep(.985,1.,s)); vec4 k=textureGrad(t,uv,vec2(dFdx(n.x)+dFdx(n.z),0.)*.0+vec2(length(dFdx(n))*.16,0.),vec2(0.,length(dFdy(n))*.6));
vec3 kc=k.rgb+vec3(1.,.7,.4)*pow(s,10.)*.18; c=mix(c,kc,k.a);
c+=vec3(1.,.93,.75)*smoothstep(.9988,.9992,s)*2.*(1.-k.a*.6)+vec3(1.,.74,.42)*(rays*.2+pow(s,220.)*.6);
vec3 fc=mix(fog,fog*vec3(1.23,1.,.7),pow(s,3.)); c=mix(c,fc,(1.-smoothstep(-.002,.035,e))+.38*exp(-q*16.)*(1.-(1.-smoothstep(-.002,.035,e)))); gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m); s.frustumCulled = false; s.renderOrder = 1000; s.name = 'sky'; group.add(s); return s;
}

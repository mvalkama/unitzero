import * as THREE from 'three';
import { G } from '../core/G';
import { SKY } from '../core/engine';
import { toonRamp } from '../core/materials';

/** Heightfield sun-shadow map. R = height (m*4) up to which the column at (x,z) is in building shade, G = contact AO.
 *  Works for ground, walls and props alike, for free on Quest. */
export const SH = { N: 1024, X: -250, Z: -326, SIZE: 576 };
interface Box { x0: number; z0: number; x1: number; z1: number; h: number; on: () => boolean; soft?: number }
export class SunMap {
  data = new Uint8Array(SH.N * SH.N * 2);
  tex: THREE.DataTexture; boxes: Box[] = []; private jobs: { a: number; b: number; r: number; r1: number; list: Box[] }[] = [];
  private sx: number; private sz: number; private tan: number;
  constructor() {
    const s = G.sunDir, l = Math.hypot(s.x, s.z); this.sx = s.x / l; this.sz = s.z / l; this.tan = s.y / l;
    const t = this.tex = new THREE.DataTexture(this.data, SH.N, SH.N, THREE.RGFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1;
  }
  private bounds(b: Box) { const len = b.h / this.tan, ex = -this.sx * len, ez = -this.sz * len; return [Math.min(b.x0, b.x0 + ex) - 4, Math.min(b.z0, b.z0 + ez) - 4, Math.max(b.x1, b.x1 + ex) + 4, Math.max(b.z1, b.z1 + ez) + 4]; }
  private px(v: number, o: number) { return Math.max(0, Math.min(SH.N - 1, Math.floor((v - o) / SH.SIZE * SH.N))); }
  private raster(b: Box, a0: number, a1: number, r0: number, r1: number) {
    if (!b.on()) return; const B = this.bounds(b), k = SH.SIZE / SH.N, d = this.data, soft = b.soft ?? 4;
    const c0 = Math.max(a0, this.px(B[0], SH.X)), c1 = Math.min(a1, this.px(B[2], SH.X)), y0 = Math.max(r0, this.px(B[1], SH.Z)), y1 = Math.min(r1, this.px(B[3], SH.Z));
    const ix = 1 / (this.sx || 1e-6), iz = 1 / (this.sz || 1e-6);
    for (let j = y0; j <= y1; j++) {
      const z = SH.Z + (j + .5) * k; let ta = (b.z0 - z) * iz, tb = (b.z1 - z) * iz; if (ta > tb) { const q = ta; ta = tb; tb = q; }
      const dz = Math.max(b.z0 - z, 0, z - b.z1);
      for (let i = c0; i <= c1; i++) {
        const x = SH.X + (i + .5) * k, o = (j * SH.N + i) * 2; let ua = (b.x0 - x) * ix, ub = (b.x1 - x) * ix; if (ua > ub) { const q = ua; ua = ub; ub = q; }
        const e = Math.max(ua, ta, 0), f = Math.min(ub, tb);
        if (e <= f) { const h = Math.min(255, (b.h - e * this.tan) * 4) | 0; if (h > d[o]) d[o] = h; }
        const dx = Math.max(b.x0 - x, 0, x - b.x1), q = 1 - Math.sqrt(dx * dx + dz * dz) / soft; if (q > 0) { const v = q * q * 255 | 0; if (v > d[o + 1]) d[o + 1] = v; }
      }
    }
  }
  full() { this.jobs.length = 0; this.data.fill(0); for (const b of this.boxes) this.raster(b, 0, SH.N - 1, 0, SH.N - 1); this.tex.needsUpdate = true; }
  /** re-bake the area shaded by a removed box, spread over frames */
  dirty(b: Box) {
    const B = this.bounds(b), list = this.boxes.filter(o => { const q = this.bounds(o); return q[0] <= B[2] && q[2] >= B[0] && q[1] <= B[3] && q[3] >= B[1]; });
    this.jobs.push({ a: this.px(B[0], SH.X), b: this.px(B[2], SH.X), r: this.px(B[1], SH.Z), r1: this.px(B[3], SH.Z), list });
  }
  update() {
    const j = this.jobs[0]; if (!j) return; const e = Math.min(j.r1, j.r + 15);
    for (let r = j.r; r <= e; r++) this.data.fill(0, (r * SH.N + j.a) * 2, (r * SH.N + j.b + 1) * 2);
    for (const b of j.list) this.raster(b, j.a, j.b, j.r, e);
    j.r = e + 1; if (j.r > j.r1) { this.jobs.shift(); this.tex.needsUpdate = true; }
  }
}

export const U = {
  uSh: { value: null as THREE.Texture | null }, uFac: { value: null as THREE.Texture | null }, uGrain: { value: null as THREE.Texture | null },
  uTime: { value: 0 }, uSun: { value: new THREE.Vector3() },
  uHor: { value: new THREE.Color(SKY.horizon) }, uZen: { value: new THREE.Color(0x6fa6c8) },
};
type Kind = 'plain' | 'tree' | 'facade' | 'ground' | 'terrain' | 'collapse';
export const HASH = `float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float h31(vec3 p){ return h21(p.xy+p.z*17.17); }\n`;
/** aerial perspective: cool violet veil close by, warm towards the sun, thinner with height. fogColor-relative so it is output-space agnostic */
export const HAZE = `#ifdef USE_FOG
{ vec3 hv=vWP-cameraPosition; float hd=length(hv); float sa=pow(max(dot(hv/hd,uSun),0.),3.);
  float fr=smoothstep(fogNear,fogFar,vFogDepth), air=(1.-exp(-max(hd-30.,0.)*2./fogFar))*(.4+.6*exp(-max(vWP.y,0.)*.016))*.66;
  vec3 hc=mix(fogColor*vec3(.70,.74,.98),fogColor,smoothstep(.15,.8,fr)); hc=mix(hc,fogColor*vec3(1.1,1.,.85),sa);
  gl_FragColor.rgb=mix(gl_FragColor.rgb,hc,max(fr,air)); }
#endif`;
export function worldMat(kind: Kind, o: THREE.MeshToonMaterialParameters = {}, extra: Record<string, THREE.IUniform> = {}) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp(), ...o });
  const fac = kind === 'facade' || kind === 'collapse';
  m.customProgramCacheKey = () => 'world-' + kind;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, extra); U.uSun.value.copy(G.sunDir);
    let v = s.vertexShader, f = s.fragmentShader;
    v = v.replace('#include <common>', `#include <common>
uniform float uTime; varying vec3 vWP; varying vec3 vWN; ${fac ? 'attribute vec3 fac; varying vec3 vFac;' : ''}
${kind === 'collapse' ? 'uniform mat4 uSeg[4]; uniform vec4 uCut[5]; uniform vec4 uEr; varying vec3 vL; flat varying vec4 vC0; flat varying vec4 vC1; flat varying float vEr;' : ''}`);
    if (kind === 'collapse') v = v.replace('#include <beginnormal_vertex>', 'int sid=gl_InstanceID; vL=position; vC0=uCut[sid]; vC1=uCut[sid+1]; vEr=uEr[sid]; vec3 objectNormal = mat3(uSeg[sid])*normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = (uSeg[sid]*vec4(position,1.)).xyz;');
    v = v.replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 w4=vec4(transformed,1.);
#ifdef USE_INSTANCING
w4=instanceMatrix*w4;
#endif
vWP=(modelMatrix*w4).xyz;
${kind === 'tree' ? `float sw=smoothstep(1.5,5.,position.y); vec3 sd=vec3(sin(uTime*1.3+vWP.x*.35+vWP.z*.2),sin(uTime*2.1+vWP.z*.6+position.y),cos(uTime*1.1+vWP.z*.35))*vec3(.09,.03,.07)*sw; vWP+=sd; mvPosition=viewMatrix*vec4(vWP,1.); gl_Position=projectionMatrix*mvPosition;` : ''} vWN=${fac ? 'objectNormal' : 'vec3(0.)'}; ${fac ? 'vFac=fac;' : ''} }`);
    f = f.replace('#include <common>', `#include <common>
uniform sampler2D uSh; uniform vec3 uSun; varying vec3 vWP; varying vec3 vWN;
${fac ? 'uniform sampler2DArray uFac; uniform sampler2D uGrain; uniform vec3 uHor, uZen; varying vec3 vFac;' : ''}
${kind === 'ground' || kind === 'terrain' || kind === 'tree' ? 'uniform sampler2D uGrain; uniform vec3 uHor, uZen;' : ''}
${kind === 'collapse' ? 'varying vec3 vL; flat varying vec4 vC0; flat varying vec4 vC1; flat varying float vEr;' : ''}
${HASH}`);
    if (kind === 'collapse') f = f.replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4( diffuse, opacity );
float jg=(h21(floor(vL.xz*.55+.31))-.5)*2.2+(h21(floor(vL.xz*1.7+.17))-.5)*.9; float yl=vL.y+jg;
float d0=yl-(vC0.x+dot(vC0.yz,vL.xz)), d1=(vC1.x+dot(vC1.yz,vL.xz))-yl; if(d0<0.||d1<0.) discard;
vec3 cel=floor(vL/vec3(2.3,1.6,2.3)+.21); float hh=h31(cel)*.75+h31(floor(vL*1.1+.4))*.25; if(hh<vEr) discard;
float edge=min(min(d0,d1), (hh-vEr)*3.+.12);`);
    if (fac) f = f.replace('#include <color_fragment>', `
vec4 ft=texture(uFac,vFac); float ly=vFac.z; float gm=ft.a;
vec3 bc=mix(ft.rgb*vColor.rgb, ft.rgb, gm);
if(ly<5.5){ vec3 gn=texture2D(uGrain,vWN.y>.5?vWP.xz*.021:vec2((vWP.x+vWP.z)*.028,vWP.y*.013)).rgb; bc*=mix(1.+(gn.g-.5)*.62+(gn.b-.5)*.3,1.,gm); if(vWN.y>.5) bc*=mix(vec3(.72,.78,.86),vec3(1.05,.98,.9),smoothstep(.4,.6,gn.b)); }
{ vec3 V=normalize(vWP-cameraPosition), R=reflect(V,vWN); float fr=pow(1.-abs(dot(V,vWN)),3.);
  vec2 cell=floor(vFac.xy*vec2(ly>2.5&&ly<3.5?8.:4.,4.)); float r1=h21(cell+ly*7.);
  vec3 sky=mix(uHor,uZen,smoothstep(.0,.55,R.y+(r1-.5)*.12)); if(R.y<0.) sky=mix(uHor*.6,vec3(.16,.17,.26),smoothstep(0.,-.25,R.y));
  if(ly>5.5&&ly<6.5){ totalEmissiveRadiance+=ft.rgb*(gm*.35+.06); gm*=.25; }
  else if(ly>6.5){ totalEmissiveRadiance+=ft.rgb*.32; gm=0.; }
  // late sun caught by the glass (patchy per pane) and broad diagonal anime streaks sliding with the view
  float az=max(dot(normalize(R.xz+1e-4),normalize(uSun.xz)),0.); az*=az; az*=az; float gl=az*smoothstep(-.12,.2,R.y)*(.35+.65*step(.45,r1));
  float df=1.-smoothstep(90.,220.,distance(vWP,cameraPosition)); float dg=fract(vFac.x*1.55+vFac.y*1.1+dot(cameraPosition.xz,vec2(.011,.009)));
  float st=(smoothstep(.30,.32,dg)-smoothstep(.46,.48,dg)+.7*(smoothstep(.52,.54,dg)-smoothstep(.57,.59,dg)))*df;
  float k=gm*(.24+.55*fr+.13*st); bc=mix(bc*(1.-.25*gm*r1),vec3(0.),k); totalEmissiveRadiance+=sky*k*(1.+.35*st)+vec3(1.,.58,.22)*gl*gm*.85;
  // occlusion under balconies, canopies and ledges, and soot-dark undersides
  float fl0=fract(vFac.y*4.); if(ly>3.5&&ly<4.5) bc*=1.-.42*smoothstep(.45,1.,fl0); if(ly>5.5&&ly<6.5) bc*=1.-.5*smoothstep(2.4,4.1,vWP.y);
  if(ly>.5&&ly<3.5) bc*=1.-.13*smoothstep(.75,1.,fl0); bc*=vWN.y<-.5?.62:mix(.8,1.,smoothstep(0.,16.,vWP.y));
  float lit=step(.9,r1)*gm; totalEmissiveRadiance+=vec3(1.,.66,.3)*lit*.55; }
diffuseColor.rgb*=bc;
${kind === 'collapse' ? `if(edge<.22&&gl_FrontFacing){ diffuseColor.rgb=vec3(.62,.57,.55); totalEmissiveRadiance*=0.; }
if(!gl_FrontFacing&&abs(vWN.y)<2.){ float fl=fract((vL.y-1.)/3.2); diffuseColor.rgb=mix(vec3(.13,.1,.12),vec3(.42,.38,.38),step(.9,fl)); totalEmissiveRadiance*=0.; }` : ''}`);
    if (kind === 'ground') f = f.replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 P=vWP.xz; vec3 nA=texture2D(uGrain,P*.0085).rgb, nB=texture2D(uGrain,P*.047+.3).rgb; float gr=texture2D(uGrain,P*.37).r; float road=1.-smoothstep(.02,.08,vWP.y);
  float tone=(nA.g-.5)*.62+(nB.b-.5)*.34; diffuseColor.rgb*=(.74+.52*gr)*(1.+tone); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.13,1.,.86),smoothstep(.45,.65,nA.b));
  // damp patches: sky mirrored in thin water, only on the carriageway
  float wet=smoothstep(.55,.59,nA.g*.6+nB.g*.4)*road; vec3 V=normalize(vWP-cameraPosition); float fr=pow(1.-abs(V.y),4.); vec3 R=normalize(vec3(V.x+(nB.b-.5)*.12,-V.y,V.z+(nB.g-.5)*.12));
  vec3 sk=mix(uHor*vec3(.95,.9,.95),uZen,smoothstep(.02,.4,R.y)); float sg=pow(max(dot(R,uSun),0.),24.);
  diffuseColor.rgb*=1.-.42*wet; totalEmissiveRadiance+=sk*wet*(.05+.6*fr)+vec3(1.,.66,.35)*sg*(.18+wet*1.2);
}`);
    if (kind === 'terrain') f = f.replace('#include <color_fragment>', `
if(vMapUv.x<-400.){ diffuseColor.rgb=vColor.rgb; } else { diffuseColor.rgb*=mix(vec3(1.),vColor.rgb,.55); vec2 P=vWP.xz; vec3 nA=texture2D(uGrain,P*.0016).rgb, nB=texture2D(uGrain,P*.011).rgb; float cd=distance(vWP,cameraPosition);
  if(max(abs(P.x),abs(P.y))>241.){
  // patchwork of paddies and crops with raised paths, woods, a river and a motorway
  vec2 F=mat2(.94,.34,-.34,.94)*P/vec2(64.,38.)+(nA.gb-.5)*.5; float w=fwidth(F.x)+fwidth(F.y); F.x+=.5*floor(mod(F.y,2.)); vec2 c=floor(F), e=abs(fract(F)-.5); float r=h21(c);
  vec3 fc=r<.26?vec3(.86,.66,.26):r<.48?vec3(.42,.56,.2):r<.66?vec3(.62,.68,.3):r<.8?vec3(.5,.36,.24):vec3(.3,.47,.24);
  float rows=.5+.5*sin(fract(F).y*85.); fc*=1.-.16*rows*(1.-smoothstep(40.,120.,cd));
  float inF=smoothstep(.1,.35,1.-abs(nA.b-.5)*2.)*step(P.y,1e4); fc=mix(fc,vec3(.74,.67,.5),smoothstep(.455-w,.475+w*.5,max(e.x,e.y+.0))*(1.-smoothstep(.1,.5,w)));
  diffuseColor.rgb=mix(diffuseColor.rgb*1.5,diffuseColor.rgb*fc*3.1,inF*.85);
  float wood=smoothstep(.53,.56,nA.g+(nB.g-.5)*.16); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.05,.12,.07),vec3(.17,.27,.09),smoothstep(.42,.58,nB.b)),wood*.9);
  float rv=abs(P.x+345.-34.*sin(P.y*.0085)-13.*sin(P.y*.021+1.)); vec3 V=(vWP-cameraPosition)/cd; float rf=pow(1.-abs(V.y),2.);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.6,.52,.38),1.-smoothstep(25.,29.,rv)); float wa=1.-smoothstep(20.,21.5,rv); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.13,.17),wa);
  totalEmissiveRadiance+=mix(vec3(.09,.3,.42),uHor*vec3(.8,.8,.95),rf*.55)*wa*(.5+.4*rf)*(.9+.35*step(.56,nB.b));
  float hw=abs(P.y-318.-26.*sin(P.x*.0052)); float ww=fwidth(hw); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.19,.21),1.-smoothstep(9.,9.6+ww,hw)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.59,.54),(1.-smoothstep(.5,.7+ww,abs(hw-9.3))+1.-smoothstep(.35,.5+ww,hw))*(1.-smoothstep(.6,2.,ww)));
  } else diffuseColor.rgb*=(.9+.7*(nB.g-.35));
}`);
    if (kind === 'tree') f = f.replace('#include <color_fragment>', `#include <color_fragment>
if(vColor.g>vColor.r*1.12){ float cd=distance(vWP,cameraPosition); vec3 a=texture2D(uGrain,(vWP.xy+vWP.zz*.6)*.33).rgb, b=texture2D(uGrain,vWP.zx*.29+vWP.y*.21).rgb; float n=(a.g+b.b)*.5+(texture2D(uGrain,(vWP.xz+vWP.y)*1.1).g-.5)*.3;
  float s=smoothstep(.0,.03+cd*.0012,n-.53), d=smoothstep(.0,.03+cd*.0012,.46-n); diffuseColor.rgb*=1.+s*vec3(.62,.42,.1)-d*vec3(.5,.42,.3); }`);
    f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{ vec2 su=(vWP.xz+vWN.xz*1.1-vec2(${SH.X.toFixed(1)},${SH.Z.toFixed(1)}))/${SH.SIZE.toFixed(1)}; vec2 sh=texture2D(uSh,su).rg;
  float lit=smoothstep(0.,.6,max(vWP.y,0.)+.75-sh.r*63.75); ${kind === 'collapse' ? '' : 'reflectedLight.directDiffuse*=lit;'}
  float ao=1.-.55*sh.g*step(-.5,vWP.y)*(1.-smoothstep(0.,5.,vWP.y)); reflectedLight.indirectDiffuse*=ao; reflectedLight.directDiffuse*=mix(1.,ao,.5);
  // crisp cool shade, plus warm light bounced up from the sunlit street
  ${kind === 'terrain' ? '' : `float shd=1.-clamp(dot(reflectedLight.directDiffuse,vec3(1.))*3.,0.,1.); reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.93,.98,1.12),shd)*${kind === 'ground' ? '1.18' : '1.04'};
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.52,.26)*(${kind === 'ground' ? '.05' : '.17*(1.-smoothstep(1.,17.,vWP.y))'})*ao;`} }`);
    f = f.replace('#include <fog_fragment>', HAZE);
    s.vertexShader = v; s.fragmentShader = f;
  };
  return m;
}

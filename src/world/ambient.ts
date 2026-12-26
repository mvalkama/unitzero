import * as THREE from 'three';
import { G } from '../core/G';
import { SKY } from '../core/engine';
import { HANGAR } from '../core/layout';
import { rng } from '../core/rng';
import { U } from './mats';
import { groundHeight } from './ground';

/** War atmosphere in ONE premultiplied draw: skyline smoke pillars, wreck fires, hazard blinkers, embers/leaves/paper round the camera. All motion on the GPU. */
export interface Spot { x: number; y: number; z: number; alive: () => boolean }
export class Ambient {
  private spots: { i: number; h: number; s: Spot }[] = []; private S: THREE.InstancedBufferAttribute; private air = { value: 1 }; private tick = 0;
  constructor(group: THREE.Group, fires: Spot[], hazards: Spot[]) {
    const P: number[] = [], S: number[] = [], R = rng(606), add = (x: number, y: number, z: number, t: number, w: number, h: number) => { P.push(x, y, z, t); S.push(w, h, R(), R()); return P.length / 4 - 1; };
    for (const [x, z, w, h] of [[-420, -330, 125, 330], [-150, -620, 170, 420], [330, -520, 120, 300], [520, -60, 140, 360], [420, 430, 110, 280], [-560, 160, 170, 440], [-300, 520, 115, 300]]) add(x, groundHeight(x, z) - 4, z, 0, w, h);
    for (const s of fires) this.spots.push({ i: add(s.x, s.y, s.z, 3, 2.3, 2.5), h: 2.5, s });
    for (const s of hazards) this.spots.push({ i: add(s.x, s.y, s.z, 2, .9, .9), h: .9, s });
    const n = G.quality.vr ? 70 : 130; for (let i = 0; i < n; i++) { const k = i % 7; add(R() * 28, R() * 12, R() * 28, 1, k < 3 ? .022 : k < 6 ? .075 : .16, k < 3 ? 0 : k < 6 ? 1 : 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('aS', this.S = new THREE.InstancedBufferAttribute(new Float32Array(S), 4)); g.instanceCount = P.length / 4;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: U.uTime, uGrain: U.uGrain, uAir: this.air, uFog: { value: new THREE.Color(SKY.fog) } },
      vertexShader: `attribute vec4 aP,aS; uniform float uTime,uAir; varying vec2 q; varying vec3 k; varying float fade;
void main(){ q=position.xy+vec2(.5,0.); float T=aP.w; vec3 c=aP.xyz, r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); fade=1.; k=vec3(T,aS.zw);
if(T>.5&&T<1.5){ vec3 B=vec3(28.,12.,28.); float e=aS.y<.5?1.:-1.; vec3 d=vec3(.7+aS.z,.35*e*(.5+aS.w),-.35)*uTime; d.x+=sin(uTime*.9+aS.z*40.)*.5; d.z+=cos(uTime*.7+aS.w*40.)*.6;
 vec3 o=mod(aP.xyz+d-cameraPosition,B)-B*.5; c=cameraPosition+o; float l=length(o); fade=smoothstep(1.3,2.6,l)*(1.-smoothstep(9.,13.,l))*uAir*step(.1,c.y); k=vec3(1.,aS.y,aS.z);
 float a=uTime*(1.5+aS.w*3.)+aS.z*20.; vec2 p=vec2(position.x,position.y-.5)*aS.x; if(aS.y>.5) p.x*=.25+.75*abs(cos(a)); p=mat2(cos(a*.6),sin(a*.6),-sin(a*.6),cos(a*.6))*p; c+=(r*p.x+u*p.y)*step(.001,fade); }
else if(T>1.5&&T<2.5) c+=(r*position.x+u*(position.y-.5))*aS.x*step(.01,aS.y);
else { vec3 h=normalize(vec3(r.x,0.,r.z)); float w=T<.5?.4+.6*pow(position.y,.6):1.; c+=h*position.x*aS.x*w; c.y+=position.y*aS.y; if(T<.5) c.x+=pow(position.y,1.6)*aS.y*.42; }
gl_Position=projectionMatrix*viewMatrix*vec4(c,1.); }`,
      fragmentShader: `uniform sampler2D uGrain; uniform float uTime; uniform vec3 uFog; varying vec2 q; varying vec3 k; varying float fade;
vec3 E(vec3 c){ return linearToOutputTexel(vec4(c,1.)).rgb; }
void main(){ vec4 o=vec4(0.); vec2 c=q-.5;
if(k.x<.5){ float n=texture2D(uGrain,vec2(q.x*.2+k.y,q.y*.9-uTime*.006)).g, n2=texture2D(uGrain,vec2(q.x*.45-k.y,q.y*2.2-uTime*.014)).b; float e=1.-abs(c.x)*2.; float a=smoothstep(.12,.5,e*1.2+(n-.5)*1.7+(n2-.5)*.9-.12)*(1.-smoothstep(.5,1.,q.y))*smoothstep(0.,.03,q.y);
 float l=smoothstep(.42,.6,n2+(.5-q.x)*.35); vec3 s=mix(vec3(.17,.13,.2),vec3(.5,.36,.36),l); s=mix(s,uFog,.1+.3*q.y); float f=exp(-q.y*26.)*smoothstep(.4,.6,n2+.12); o=vec4(E(mix(s,vec3(1.,.36,.08),clamp(f*1.4,0.,1.)))*a*.9,a*.9); }
else if(k.x<1.5){ if(k.y<.5){ float g=max(0.,1.-length(c)*2.); o=vec4(vec3(1.,.6,.25)*g*2.*(.6+.4*sin(uTime*9.+k.z*50.)),0.); } else { float a=k.y>1.5?1.:step(length(c*vec2(1.7,1.)),.5); vec3 s=k.y>1.5?vec3(.78,.7,.62):mix(vec3(.55,.2,.06),vec3(.62,.42,.09),k.z); o=vec4(E(s)*a,a); } }
else if(k.x<2.5){ float b=step(.5,fract(uTime*1.25+k.y)); float g=max(0.,1.-length(c)*2.); o=vec4(vec3(1.,.6,.15)*(g*g*.7+smoothstep(.72,.9,g)*1.4)*b,0.); }
else { float t=uTime*1.3+k.y*9.; float n=texture2D(uGrain,vec2(q.x*.42+k.y,q.y*.36-t*.26)).g; float e=1.-abs(c.x+(n-.5)*.5*q.y)*2.; float v=e*1.25-q.y*1.05+(n-.5)*2.1; float a=smoothstep(.18,.26,v); vec3 s=mix(vec3(.85,.16,.03),vec3(1.,.5,.06),smoothstep(.38,.46,v)); s=mix(s,vec3(1.,.88,.45),smoothstep(.66,.74,v)); o=vec4(E(s)*a,a*.9); }
gl_FragColor=o*fade; if(gl_FragColor.a+gl_FragColor.r<.004) discard;
}`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.name = 'ambient'; mesh.renderOrder = -5; group.add(mesh);
  }
  update() {
    const h = G.rig.headPos, inH = Math.abs(h.x - HANGAR.x) < 23 && Math.abs(h.z - HANGAR.z) < 26; this.air.value = inH || G.mode === 'mech' || h.y > 70 ? 0 : 1;
    if (this.tick++ % 20) return; const a = this.S.array as Float32Array; let ch = false; for (const o of this.spots) { const v = o.s.alive() ? o.h : 0; if (a[o.i * 4 + 1] !== v) { a[o.i * 4 + 1] = v; ch = true; } } if (ch) this.S.needsUpdate = true;
  }
}

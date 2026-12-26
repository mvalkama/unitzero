import * as THREE from 'three';
import { G } from '../core/G';
const NOISE = `
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p,float per){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); vec2 a=mod(i,per),b=mod(i+1.,per); return mix(mix(h1(a),h1(vec2(b.x,a.y)),f.x),mix(h1(vec2(a.x,b.y)),h1(b),f.x),f.y); }
float fbm(vec2 p,float per){ float s=0.,a=.5; for(int i=0;i<7;i++){ s+=a*vn(p,per); p=p*2.+17.; per*=2.; a*=.52; } return s; }
float worley(vec2 p,float per){ vec2 i=floor(p),f=fract(p); float d=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec2 r=o+h2(mod(i+o,per))-f; d=min(d,dot(r,r)); } return sqrt(d); }`;
const MAP = NOISE + `varying vec2 u; const float B=1024.; 
vec2 swirl(vec2 q,vec2 c,float s,float k){ vec2 d=q-c; float r=length(d); float a=k*exp(-r*r/(s*s)); float cs=cos(a),sn=sin(a); return c+mat2(cs,sn,-sn,cs)*d; }
float clouds(vec2 q){ vec2 w=q; w=swirl(w,vec2(-.07,-.17),.06,5.5); w=swirl(w,vec2(.16,-.27),.05,-5.); w=swirl(w,vec2(-.24,-.1),.045,5.); w=swirl(w,vec2(.05,.08),.07,-4.); w=swirl(w,vec2(-.2,-.3),.05,4.5);
 w+=.035*(vec2(fbm(w*9.+40.,B),fbm(w*9.+71.,B))-.5); float a=fbm(w*vec2(11.,19.)+60.,B), b=fbm(w*vec2(34.,60.)+20.,B), big=fbm(q*5.+90.,B); float puff=1.-worley(w*46.+100.,B);
 float c=a*.62+b*.24+puff*.12+(big-.5)*.75; vec2 e=q-vec2(-.07,-.17); c+=.22*exp(-dot(e,e)/.0022); c-=.45*exp(-dot(e,e)/.000035); return c; }
void main(){ vec2 q=(u-.5)*.86; vec2 w=q+.06*(vec2(fbm(q*8.+5.,B),fbm(q*8.+33.,B))-.5); float land=fbm(w*7.+111.7,B)*1.02+.10*(fbm(w*50.+7.,B)-.5); float c=clouds(q);
 float l=clamp(.5+(c-clouds(q+vec2(-.0035,.0016)))*3.6,0.,1.);
 float dens=smoothstep(.45,.68,fbm(q*22.+7.,B))+.25; float city=0.; for(int i=0;i<3;i++){ float f=150.*pow(1.9,float(i)); vec2 g=q*f+200.*float(i+1); float d=worley(g,B*4.); float r=h1(floor(g*.5)+3.); city+=smoothstep(.34,.0,d)*step(.35,r)*(1.-.22*float(i)); }
 float net=smoothstep(.035,.0,abs(fbm(q*60.+9.,B)-.5)); city=(city*.75+net*.35)*dens;
 gl_FragColor=vec4(clamp((c-.2)*1.25,0.,1.),land,clamp(city,0.,1.),l); }`;
const DET = NOISE + `varying vec2 u; float H(vec2 p){ float a=1.-worley(p*5.,5.),b=1.-worley(p*11.+.3,11.),c=1.-worley(p*23.+.7,23.),d=1.-worley(p*47.,47.); return a*.52+b*.27+c*.14+d*.07+(fbm(p*4.,4.)-.5)*.45; }
void main(){ float h=H(u); float l=clamp(.5+(h-H(u+vec2(-.016,.009)))*2.6,0.,1.); gl_FragColor=vec4(clamp(h,0.,1.),l,fbm(u*8.,8.),1.); }`;
const MW = NOISE + `varying vec2 u; void main(){ vec2 p=vec2(u.x*16.,u.y*8.); float y=(u.y-.5)*2.; float w=.16+.09*vn(vec2(u.x*6.,3.),6.); float core=exp(-pow(abs(fract(u.x+.12)-.5)/.16,2.));
 float n=fbm(p*vec2(1.,2.)+vec2(0.,8.),16.),m=fbm(p*vec2(2.,4.)+vec2(0.,40.),32.); float band=exp(-pow((y+.05*(n-.5))/w,2.)); float rift=smoothstep(.5,.62,fbm(p*vec2(1.,3.)+vec2(0.,70.),16.))*exp(-pow((y-.01)/(w*.45),2.));
 float b=band*(.35+1.1*n*n+.5*m)*(.55+.9*core); b*=1.-.8*rift; vec3 c=mix(vec3(.20,.26,.55),vec3(.62,.50,.66),clamp(b*1.1,0.,1.)); c=mix(c,vec3(1.,.80,.62),core*band*.55); vec3 o=c*b*.62;
 float neb=smoothstep(.52,.8,fbm(p*vec2(1.,1.6)+vec2(0.,22.),16.)); o+=vec3(.38,.10,.34)*neb*.22*exp(-pow((y-.18)/.3,2.)); o+=vec3(.05,.20,.34)*smoothstep(.5,.8,m)*.2*exp(-pow((y+.3)/.35,2.)); gl_FragColor=vec4(o,1.); }`;
function bake(fs: string, w: number, h: number, mip: boolean) {
  const r = G.renderer, rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: mip, minFilter: mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: mip ? 4 : 1 });
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'precision highp float;\n' + fs }), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false;
  const s = new THREE.Scene(); s.add(q); const xr = r.xr.enabled, old = r.getRenderTarget(), sh = r.shadowMap.autoUpdate; r.xr.enabled = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(rt); r.render(s, new THREE.Camera()); r.setRenderTarget(old); r.xr.enabled = xr; r.shadowMap.autoUpdate = sh;
  m.dispose(); q.geometry.dispose(); return rt.texture;
}
export const MOON = new THREE.Vector3(.56, .3, -.8).normalize();
/** Whole backdrop in one draw: planet, clouds, atmosphere, sun, moon, stars, galaxy. Baked noise textures keep the per-pixel cost at 4 fetches. */
export class SpaceSky {
  mesh: THREE.Mesh; private u; private h = 1;
  constructor() {
    const up = new THREE.Vector3(0, 1, 0), ux = new THREE.Vector3(1, 0, 0), uz = new THREE.Vector3(0, 0, 1), s = G.sunDir, sx = new THREE.Vector3().crossVectors(s, new THREE.Vector3(0, 1, 0)).normalize(), sy = new THREE.Vector3().crossVectors(sx, s);
    const big = G.quality.vr ? 1536 : 2048;
    this.u = { map: { value: bake(MAP, big, big, true) }, det: { value: bake(DET, 512, 512, true) }, mw: { value: bake(MW, 1024, 512, false) }, sun: { value: s }, sx: { value: sx }, sy: { value: sy }, up: { value: up }, ux: { value: ux }, uz: { value: uz }, moon: { value: MOON }, sunE: { value: new THREE.Vector3(-.74, .2, .16).normalize() }, alt: { value: .078 }, h: { value: 1 }, fr: { value: new THREE.Vector3(1, 1, 0) }, off: { value: new THREE.Vector2() } };
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.u,
      vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; gl_Position.z*=.999995; }',
      fragmentShader: `precision highp float; varying vec3 d; uniform sampler2D map,det,mw; uniform vec3 sun,sx,sy,up,ux,uz,moon,sunE,fr; uniform vec2 off; uniform float alt,h;
vec3 h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
vec3 star(vec2 u,float f,float N,float dn,float r){ vec2 g=(u+1.)*N,i=floor(g); vec3 k=h3(i+f*91.+N); if(k.z>dn) return vec3(0.); float e=length(fract(g)-.25-.5*k.xy)/N, m=k.z/dn; float b=.25+.75*m*m*m; r*=.7+.8*m*m; vec3 c=mix(vec3(1.,.82,.66),vec3(.72,.85,1.),fract(k.x*7.3)); return c*b*(smoothstep(r,r*.15,e)); }
void main(){ vec3 n=normalize(d); float D=1.+alt,c0=alt*(2.+alt),mu=dot(n,up),b=mu*D,disc=b*b-c0; float t=max(0.,-b-sqrt(max(disc,0.)));
 vec3 p=vec3(dot(n,ux)*t,D+mu*t,dot(n,uz)*t); float el=asin(clamp(mu,-1.,1.))+asin(min(1.,sqrt(c0)/D)); float fw=fwidth(el)+1e-5; float grd=smoothstep(fw,-fw,el);
 vec2 q=p.xz+off; vec4 M=texture2D(map,q/.86+.5), a1=texture2D(det,q*fr.x), a2=texture2D(det,q*fr.y+.37), A=mix(a1,a2,fr.z);
 vec3 az=n-up*mu; az/=max(length(az),1e-4); float sH=sqrt(c0)/D; vec3 NH=az*sH+up/D; float dayH=dot(NH,sunE);
 float low=1.-smoothstep(.12,.8,h), dH=mix(smoothstep(-.10,.10,dayH),1.,low), sa=max(dot(n,sun),0.);
 // --- air
 float th=mix(.55,.019,pow(h,.5)),e=max(el,0.),g=exp(-e/th); vec3 zen=h<.5?mix(vec3(.13,.40,.80),vec3(.045,.075,.30),h*2.):mix(vec3(.045,.075,.30),vec3(.006,.008,.024),h*2.-1.);
 vec3 hot=mix(vec3(.99,.62,.36),vec3(.80,.95,1.),smoothstep(-.02,.2,dayH+low*.4)); vec3 lim=mix(vec3(.14,.42,1.),hot,smoothstep(.35,.95,g)); float dusk=exp(-pow(dayH/.08,2.))*(1.-low);
 vec3 air=lim*g*(dH*.97+.10*(1.-dH))+vec3(1.,.45,.2)*dusk*g*.35; vec3 c=zen*(1.-g*.9*dH)+air; c+=vec3(1.,.75,.5)*pow(sa,5.)*.22*low;
 // --- deep sky
 float vis=smoothstep(.38,.9,h)*(1.-min(1.,g*1.6*(.3+.7*dH)))*(1.-grd);
 if(vis>.01){ vec3 a=abs(n); vec2 u; float f; if(a.x>a.y&&a.x>a.z){u=n.yz/a.x;f=n.x>0.?0.:1.;}else if(a.y>a.z){u=n.xz/a.y;f=n.y>0.?2.:3.;}else{u=n.xy/a.z;f=n.z>0.?4.:5.;}
  vec3 gn=vec3(dot(n,vec3(.80,.36,-.48)),dot(n,vec3(-.42,.905,0.02)),dot(n,vec3(.44,.19,.877))); vec3 mk=textureLod(mw,vec2(atan(gn.z,gn.x)/6.2831853,asin(clamp(gn.y,-1.,1.))/3.1415927+.5),0.).rgb;
  float dm=max(max(mk.r,mk.g),mk.b); vec3 s=star(u,f,17.,.35,.0021)*1.3+star(u,f,46.,.42,.00135)*.95+star(u,f,104.,.12+dm*.9,.00095)*.6;
  float md=dot(n,moon); float disk=0.; vec3 mc=vec3(0.); if(md>.997){ vec3 mx=normalize(cross(moon,vec3(0.,1.,0.))),my=cross(mx,moon); vec2 l=vec2(dot(n,mx),dot(n,my))/.036; float r=dot(l,l); disk=smoothstep(1.02,.97,r); vec3 mn=mx*l.x+my*l.y-moon*sqrt(max(0.,1.-r)); float ml=dot(mn,sun); vec4 cr=textureLod(det,l*.21+.4,2.); vec3 al=mix(vec3(.62,.64,.74),vec3(.98,.96,.90),smoothstep(.40,.52,cr.r))*(.86+.3*cr.g); mc=al*mix(.16,1.,smoothstep(-.25,-.10,ml)*(.72+.28*smoothstep(.15,.3,ml))); }
  c+=(mk/(1.+dm*.9)*.72+s)*vis*(1.-disk); c=mix(c,mc,disk*vis); c+=vec3(.5,.6,.9)*pow(max(md,0.),900.)*.22*vis*(1.-disk); }
 // --- sun
 if(sa>.3){ vec2 s=vec2(dot(n,sx),dot(n,sy)); vec2 k=abs(s),r=abs(vec2(s.x+s.y,s.x-s.y))*.707; float fl=exp(-k.y*220.)*exp(-k.x*5.)*.65+exp(-k.x*220.)*exp(-k.y*9.)*.4+(exp(-r.x*260.)*exp(-r.y*16.)+exp(-r.y*260.)*exp(-r.x*16.))*.3;
  float ln=length(s); c+=(vec3(1.,.93,.80)*(smoothstep(.030,.024,ln)*1.5+exp(-ln*26.)*.85)+vec3(1.,.72,.45)*exp(-ln*6.5)*.30+vec3(1.,.88,.74)*fl+vec3(.5,.7,1.)*smoothstep(.012,.0,abs(ln-.21))*.05)*(1.-grd); }
 // --- planet
 if(grd>0.){ vec3 N=normalize(p.x*ux+p.y*up+p.z*uz); float day=dot(N,sunE),K=mix(smoothstep(-.07,.13,day),1.,low),dk=smoothstep(.15,.72,h),cz=max(dot(N,-n),0.);
  float land=M.g+(A.b-.5)*.10,L=smoothstep(.545,.553,land); vec3 sea=mix(vec3(.012,.085,.27),vec3(.02,.24,.47),smoothstep(.30,.50,land+(A.b-.5)*.12)); sea=mix(sea,vec3(.10,.55,.62),smoothstep(.50,.545,land)*.85);
  vec3 ld=mix(vec3(.19,.36,.17),vec3(.44,.45,.22),smoothstep(.57,.64,land)); ld=mix(ld,vec3(.62,.47,.30),smoothstep(.64,.72,land)); ld=mix(ld,vec3(.36,.42,.25),.3)*(.93+.12*smoothstep(.45,.55,A.g)); vec3 sf=mix(sea,ld,L);
  vec3 R=reflect(n,N); float sp=pow(max(dot(R,sun),0.),26.); sf+=vec3(1.,.80,.52)*(smoothstep(.25,.7,sp)*.30+sp*.45)*(1.-L);
  float cv=mix(.60,M.r,dk),dn=cv+(A.r-.5)*mix(1.05,.34,dk),sf2=fwidth(dn)*.8+.018; float ca=smoothstep(.47-sf2,.47+sf2,dn),thin=smoothstep(.30,.47,dn)*.34; float lt=mix(A.g,mix(M.a,A.g,.35),dk);
  float l1=smoothstep(.40,.47,lt),l2=smoothstep(.54,.62,lt)*.6+smoothstep(.6,.9,dn)*.5; vec3 cl=mix(vec3(.45,.56,.82),vec3(.83,.89,.98),l1); cl=mix(cl,vec3(1.,.99,.95),clamp(l2,0.,1.)); vec3 ws=mix(vec3(1.),vec3(1.05,.72,.50),(1.-smoothstep(.0,.2,day))*(1.-low));
  sf*=1.-.35*smoothstep(.40,.52,dn+.04); vec3 o=mix(sf,cl*ws,max(ca,thin)); float dark=1.-K; o*=K*mix(1.,.8,dusk*0.); vec3 nite=mix(vec3(.010,.018,.055),vec3(.035,.05,.12),ca); nite+=vec3(1.,.66,.28)*M.b*L*1.5*(1.-ca*.8)+vec3(1.,.55,.2)*pow(M.b,3.)*L; o+=nite*dark;
  float hz=pow(1.-cz,mix(3.,4.2,h)); vec3 hc=mix(vec3(.30,.60,1.),hot,smoothstep(.55,1.,hz)); o=mix(o,hc*(dH*.97+.10*(1.-dH))+vec3(1.,.42,.18)*dusk*.4,clamp(hz*.92+.05*K,0.,1.)); o+=vec3(1.,.75,.5)*pow(sa,5.)*.2*low; c=mix(c,o,grd); }
 c=min(c,vec3(1.)); c+=(h3(gl_FragCoord.xy).x-.5)/255.; gl_FragColor=vec4(pow(max(c,0.),vec3(2.2)),1.);
#include <colorspace_fragment>
}` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1000; this.mesh.name = 'space-sky'; this.setAscent(1);
  }
  /** how far the planet leans up in front of the bay mouth; eased towards `lean` in update */
  lean = .6; private tilt = .6;
  setAscent(h: number) {
    this.h = h = Math.max(0, Math.min(1, h)); const w = THREE.MathUtils.smoothstep(h, .25, 1), up = this.u.up.value as THREE.Vector3, ux = this.u.ux.value as THREE.Vector3; up.set(.07 * w, 1, this.tilt * w).normalize(); ux.set(1, 0, 0).addScaledVector(up, -up.x).normalize(); (this.u.uz.value as THREE.Vector3).crossVectors(ux, up); // level horizon at the clouds, pitched over in orbit so the planet shows through the bay mouth
    const A0 = .0003, alt = A0 * Math.pow(260, h), s = Math.log(alt / A0) / Math.log(4) + 1e-4, k = Math.floor(s), f = 1 / (7 * A0) * Math.pow(4, -k); this.u.alt.value = alt; this.u.h.value = h; (this.u.fr.value as THREE.Vector3).set(f, f / 4, s - k);
  }
  resetLean() { this.lean = this.tilt = .6; }
  update(dt: number) { if (this.tilt !== this.lean) { const s = dt * .022, d = this.lean - this.tilt; this.tilt = Math.abs(d) <= s ? this.lean : this.tilt + Math.sign(d) * s; this.setAscent(this.h); } const o = this.u.off.value as THREE.Vector2; o.y -= dt * (.00002 + .00003 * this.h * 2); }
}

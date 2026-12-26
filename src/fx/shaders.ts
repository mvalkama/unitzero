import * as THREE from 'three';
/** World-space billboard basis from the (per-eye) camera POSITION, never from its orientation: head roll does not spin sprites. */
const COMMON = /* glsl */`
uniform float uTime; uniform vec3 uSun;
#ifdef USE_FOG
varying float vFogDepth;
#define FOGV(mv) vFogDepth = -(mv).z;
#else
#define FOGV(mv)
#endif
#define KILL { gl_Position = vec4(2.,2.,2.,1.); return; }
void frame(vec3 V, out vec3 X, out vec3 Y){ vec3 u = abs(V.y) > .995 ? vec3(0.,0.,1.) : vec3(0.,1.,0.); X = normalize(cross(u, V)); Y = cross(V, X); }
`;
const FOGF = /* glsl */`
#ifdef USE_FOG
uniform vec3 fogColor; varying float vFogDepth;
#ifdef FOG_EXP2
uniform float fogDensity; float fogK(){ return 1. - exp(-fogDensity*fogDensity*vFogDepth*vFogDepth); }
#else
uniform float fogNear; uniform float fogFar; float fogK(){ return smoothstep(fogNear, fogFar, vFogDepth); }
#endif
#define FOG_SOLID(c) c = mix(c, fogColor, fogK());
#define FOG_GLOW(c) c *= 1. - .8*fogK();
#else
#define FOG_SOLID(c)
#define FOG_GLOW(c)
#endif
`;
const OUT = `\n#include <colorspace_fragment>\n`;

// ------------------------------------------------------------------ PUFFS
// i0 pos,birth  i1 vel,life  i2 r0,r1,seed,drag  i3 smoke rgb,rise  i4 heatDur,growRate,shrinkStart,wind
export const puffVS = COMMON + /* glsl */`
attribute vec4 i0,i1,i2,i3,i4; uniform samplerCube uLobe;
varying vec3 vDir; varying vec3 vEye; varying vec3 vL; varying vec3 vTint; varying float vHeat;
void main(){
  float t = uTime - i0.w, age = t / i1.w; if (t < 0. || age >= 1.) KILL
  vec3 c = i0.xyz + i1.xyz * (1. - exp(-i2.w*t)) / i2.w; c.y += i3.w * t; c += vec3(.8,0.,-.45) * i4.w * t;
  float r = mix(i2.x, i2.y, 1. - exp(-i4.y*t)) * (1. + .22*age);
  float s = max(0., (age - i4.z) / (1. - i4.z)); r *= 1. - s*s;
  vec3 V = cameraPosition - c; float d = length(V); V /= d;
  r *= smoothstep(r + .15, 2.3*r + .9, d);          // never engulf the viewer
  if (r < .001) KILL
  vec3 X, Y; frame(V, X, Y);
  vec3 n = X*position.x + Y*position.y + V*position.z;
  // pattern space: random yaw + slow roll so the billows churn
  float a = i2.z * 6.2832, b = i2.z * 17. + (i2.z - .5) * 5. * (1. - exp(-1.2*age)) ;
  float ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b);
  mat3 R = mat3(cb,sb,0., -sb,cb,0., 0.,0.,1.) * mat3(ca,0.,-sa, 0.,1.,0., sa,0.,ca);
  vDir = R * n; vL = R * uSun; vEye = R * V;
  float h = texture(uLobe, vDir).a;
  vec3 w = c + n * r * (.62 - .3*s*s + (.46 + .3*s*s)*h);
  vTint = i3.rgb; vHeat = i4.x > 0. ? max(-1., 1. - t / i4.x) : -1.;
  vec4 mv = viewMatrix * vec4(w, 1.); FOGV(mv) gl_Position = projectionMatrix * mv;
}`;
export const puffFS = FOGF + /* glsl */`
uniform samplerCube uLobe; varying vec3 vDir; varying vec3 vEye; varying vec3 vL; varying vec3 vTint; varying float vHeat;
float st(float e, float x, float w){ return clamp((x - e) / w + .5, 0., 1.); }
void main(){
  float so = smoothstep(.3, .6, vTint.g); // pale dust and vapour: gentler shading than burnt smoke
  vec4 s = texture(uLobe, vDir); vec3 d = normalize(vDir), n = normalize(mix(d, s.xyz*2. - 1., mix(.62, .8, so)));
  float l = dot(n, vL) + (s.a - .6) * mix(.5, 1.1, so), f = dot(n, vEye);
  l -= mix(.55, .3, so) * smoothstep(.5, .12, dot(d, vEye)); // rim falls into shade: separates overlapping billows
  float wl = fwidth(l) + .015;
  // smoke / dust: lit, mid, violet shade
  float warm = clamp(vHeat + .55, 0., 1.);
  vec3 lit = vTint * vec3(1.06,1.,.92), mid = vTint * mix(vec3(.62,.56,.66), vec3(.86,.8,.82), so), sh = vTint * mix(vec3(.33,.29,.45), vec3(.68,.6,.7), so) + vec3(.16,.035,.0) * warm;
  vec3 c = mix(sh, mid, st(-.12, l, wl)); c = mix(c, lit, st(.42, l, wl));
  // fire: hottest where the billow faces you and bulges, cooling from the creases inwards
  if (vHeat > -.6) {
    float q = vHeat*1.3 + (f - .62)*.55 + (s.a - .62)*.7, w = fwidth(q) + .02;
    c = mix(c, vec3(.42,.035,.02), st(.05, q, w));
    c = mix(c, vec3(.95,.17,.012), st(.22, q, w));
    c = mix(c, vec3(1.,.47,.03), st(.46, q, w));
    c = mix(c, vec3(1.,.82,.22), st(.74, q, w));
    c = mix(c, vec3(1.,1.,.9), st(1.02, q, w));
  }
  FOG_SOLID(c) gl_FragColor = vec4(c, 1.);
  ${OUT}}`;

// ------------------------------------------------------------------ SPARKS (opaque kite streaks)
// i0 pos,birth  i1 vel,life  i2 rgb,width  i3 gravity,drag,streakSeconds,groundY
export const sparkVS = COMMON + /* glsl */`
attribute vec4 i0,i1,i2,i3; varying vec3 vC;
void main(){
  float t = uTime - i0.w, age = t / i1.w; if (t < 0. || age >= 1.) KILL
  float e = exp(-i3.y*t); vec3 p = i0.xyz + i1.xyz*(1. - e)/i3.y; p.y -= .5*i3.x*t*t;
  vec3 v = i1.xyz*e; v.y -= i3.x*t;
  if (p.y < i3.w) { p.y = i3.w + (i3.w - p.y)*.35; v.y *= -.35; }
  float sp = length(v); vec3 A = v / max(sp, 1e-4), V = cameraPosition - p; float d = length(V);
  vec3 S = cross(A, V); S /= max(length(S), 1e-4);
  float w = max(i2.w, d*.0011) * (1. - age*age) * smoothstep(.1, .7, d);
  float L = min(sp * i3.z, sp * t + i2.w) + w*2.;
  p += S * position.x * w - A * position.y * L;
  vC = mix(mix(vec3(1.,1.,.85), i2.rgb, smoothstep(.0,.45,age + position.y*.35)), i2.rgb*vec3(.8,.3,.25), smoothstep(.6,1.,age));
  vec4 mv = viewMatrix * vec4(p, 1.); FOGV(mv) gl_Position = projectionMatrix * mv;
}`;
export const sparkFS = FOGF + `varying vec3 vC; void main(){ vec3 c = vC; FOG_SOLID(c) gl_FragColor = vec4(c, 1.); ${OUT}}`;

// ------------------------------------------------------------------ GLOWS (premultiplied: hard white/colour shapes + additive halo)
// i0 pos,birth  i1 axis(metres),life  i2 size0,size1,shape,seed  i3 rgb,depthPull     shape 0 orb, 1 star, 2 cone along axis
export const glowVS = COMMON + /* glsl */`
attribute vec4 i0,i1,i2,i3; varying vec2 vP; varying vec4 vC; varying float vAge; varying float vGnd;
void main(){
  vGnd = 1.; float t = uTime - i0.w, age = t / i1.w; if (t < 0. || age >= 1.) KILL
  float sz = mix(i2.x, i2.y, 1. - (1.-age)*(1.-age)); vec3 c = i0.xyz, V, X, Y;
  if (i2.z > 1.5) {
    float L = length(i1.xyz); vec3 A = i1.xyz / L; c += A * L * .5; V = normalize(cameraPosition - c);
    X = cross(A, V); float q = length(X); if (q < .02) frame(V, X, Y); else { X /= q; Y = cross(V, X); }
    float hl = max(L * .5 * abs(dot(A, Y)), sz*.5); Y *= (dot(A,Y) < 0. ? -1. : 1.) * hl; X *= sz * .5; sz = 1.;
  } else {
    V = cameraPosition - c; float d = length(V); V /= d; frame(V, X, Y);
    float a = (i2.w - .5) * .9, ca = cos(a), sa = sin(a); vec3 x2 = X*ca + Y*sa; Y = Y*ca - X*sa; X = x2;
    sz *= smoothstep(.0, .6*sz + .3, d);
    // pull towards this eye without changing the image: wins the depth test against its own fireball, stereo stays right
    float o = min(i3.w, d*.6); c += V*o; sz *= (d - o) / d;
  }
  vec3 w = c + (X*position.x + Y*position.y)*sz; if (i2.z < 1.5) vGnd = (w.y - i1.x) / (.35*sz);
  vP = position.xy; vAge = age; vC = vec4(i3.rgb, i2.z);
  vec4 mv = viewMatrix * vec4(w, 1.); FOGV(mv) gl_Position = projectionMatrix * mv;
}`;
export const glowFS = FOGF + /* glsl */`
varying vec2 vP; varying vec4 vC; varying float vAge; varying float vGnd;
void main(){
  float gd = clamp(vGnd, 0., 1.); // halo melts into the ground instead of being cut by it
  float r = length(vP), k = 1. - vAge; vec4 o; vec3 col = vC.rgb;
  if (vC.w < .5) {
    float h = max(0., 1. - r); o = vec4(col*h*h*.5*k*gd, 0.);
    float w = fwidth(r)*1.5; float a = vC.w < -.5 ? 0. : 1. - smoothstep(.34*k - w, .34*k + w, r); o = mix(o, vec4(mix(col, vec3(1.), .75), 1.), a);
  } else if (vC.w < 1.5) {
    vec2 p = abs(vP), q = abs(vec2(vP.x + vP.y, vP.x - vP.y)) * .7071 / .58;
    float s = min(sqrt(p.x) + sqrt(p.y), sqrt(q.x) + sqrt(q.y)) / mix(1., .55, vAge), w = fwidth(s);
    float h = max(0., 1. - r); o = vec4(col*h*h*.55*k*gd, 0.);
    o = mix(o, vec4(col, 1.), 1. - smoothstep(1. - w, 1. + w, s)); o = mix(o, vec4(1.,1.,.94,1.), 1. - smoothstep(.86 - w, .86 + w, s));
  } else {
    float y = vP.y*.5 + .5, wd = sqrt(max(0., y*6.)) * pow(max(0., 1. - y), .9) * .62 * (.35 + .65*k);
    if (y > .97) discard; float x = abs(vP.x) / max(wd, .01), w = fwidth(x);
    float h = max(0., 1. - r); o = vec4(col*h*.35*k, 0.);
    o = mix(o, vec4(col, 1.), 1. - smoothstep(1. - w, 1. + w, x)); o = mix(o, vec4(1.,1.,.9,1.), 1. - smoothstep(.55 - w, .55 + w, x + y*.35));
  }
  FOG_GLOW(o) if (o.r + o.g + o.b < .004) discard; gl_FragColor = o;
  ${OUT}}`;

// ------------------------------------------------------------------ BOLTS (immediate mode)
// i0 tip pos,shape  i1 dir,len  i2 rgb,width    shape 0 bolt, 1 missile body, 2 flame, 3 flare, 4 straight blade
export const boltVS = COMMON + /* glsl */`
attribute vec4 i0,i1,i2; varying vec2 vP; varying vec3 vC; varying vec4 vS; varying vec2 vLit;
void main(){
  float sh = i0.w, L = i1.w; vec3 A = i1.xyz, c = i0.xyz - A*L*.5, V = cameraPosition - c; float d = length(V); V /= d;
  float W = max(i2.w*.5, d*.0011), ext = sh > .5 && sh < 1.5 ? W*1.1 : W*2.8; if (sh > 2.5 && sh < 3.5) ext = W;
  vec3 X = cross(A, V), Y; float q = length(X); if (q < .001) frame(V, X, Y); else { X /= q; Y = cross(V, X); }
  float a = dot(A, Y); if (a < 0.) { Y = -Y; a = -a; X = -X; } float hl = a*L*.5;
  vP = position.xy * vec2(ext, hl + ext); vS = vec4(sh, hl, W, fract(dot(i0.xyz, vec3(.71,.37,.93)) + uTime*13.));
  vLit = vec2(dot(X, uSun), dot(V, uSun)); vC = i2.rgb;
  vec4 mv = viewMatrix * vec4(c + X*vP.x + Y*vP.y, 1.); FOGV(mv) gl_Position = projectionMatrix * mv;
}`;
export const boltFS = FOGF + /* glsl */`
varying vec2 vP; varying vec3 vC; varying vec4 vS; varying vec2 vLit;
void main(){
  float hl = vS.y, W = vS.z, y = vP.y; vec4 o; float s = clamp((y + hl + W) / (2.*(hl + W)), 0., 1.); // 0 tail 1 tip
  if (vS.x > 2.5 && vS.x < 3.5) {
    float r = length(vP) / W, h = max(0., 1. - r), w = fwidth(r); float cr = .3 + .08*vS.w; o = vec4(vC*h*h*.8, 0.);
    o = mix(o, vec4(mix(vC, vec3(1.), .4), 1.), 1. - smoothstep(cr + .06 - w, cr + .06 + w, r)); o = mix(o, vec4(1.,1.,.88,1.), 1. - smoothstep(cr - w, cr + w, r));
  } else if (vS.x > 1.5 && vS.x < 2.5) {  // flame: nozzle is the tail end of the axis
    s = (y + hl) / max(2.*hl, .001); if (s < 0. || s > .985) discard;
    float p = sqrt(s*3.2 + .08) * pow(1. - s, .75) * 1.15, x = abs(vP.x) / (W * max(p, .02)), w = fwidth(x), e = s*(1.1 + .25*vS.w);
    float h = max(0., 1. - abs(vP.x)/(W*2.8)); o = vec4(vC*h*h*.45*(1. - s)*smoothstep(0.,.12,s), 0.);
    float dm = .5 + .5*cos(s*26. - vS.w*3.);
    o = mix(o, vec4(vC, 1.), (1. - smoothstep(1. - w, 1. + w, x)) * step(e, 1.05));
    o = mix(o, vec4(mix(vC, vec3(1.), .6), 1.), 1. - smoothstep(.72 - w, .72 + w, x + e*.45));
    o = mix(o, vec4(1.), 1. - smoothstep(.45 - w, .45 + w, x + e*.6 - dm*.12));
  } else if (vS.x > .5 && vS.x < 1.5) {   // solid missile body with cel shading, red nose + band
    float nose = smoothstep(1., .72, s), x = vP.x / (W * max(.02, sqrt(nose))), w = fwidth(x); if (abs(x) > 1. || s <= .02) discard;
    float l = x*vLit.x + sqrt(max(0., 1. - x*x))*vLit.y; vec3 c = s > .78 || (s > .3 && s < .38) ? vec3(.7,.05,.03) : vC;
    if (abs(x) < .16 && s < .28) c *= .35; o = vec4(c * (l > .25 ? 1. : l > -.25 ? .6 : .36), 1.);
  } else {
    float tp = vS.x < .5 ? mix(.3, 1., smoothstep(0., .8, s)) : 1.; vec2 q = vec2(vP.x, max(0., abs(y) - hl)); float r = length(q) / W, w = fwidth(r) + .01;
    float h = max(0., 1. - (r - .6)/2.2); o = vec4(vC*h*h*.6*tp, 0.);
    o = mix(o, vec4(vC, 1.), 1. - smoothstep(tp - w, tp + w, r)); o = mix(o, vec4(mix(vC, vec3(1.), .55), 1.), 1. - smoothstep(.8*tp - w, .8*tp + w, r));
    o = mix(o, vec4(1.), 1. - smoothstep(.58*tp - w, .58*tp + w, r));
  }
  FOG_GLOW(o) if (o.r + o.g + o.b < .004) discard; gl_FragColor = o;
  ${OUT}}`;

// ------------------------------------------------------------------ BEAMS
// i0 a,birth  i1 b,life  i2 rgb,width
export const beamVS = COMMON + /* glsl */`
attribute vec4 i0,i1,i2; varying vec3 vP; varying vec3 vC; varying vec2 vS;
void main(){
  float t = uTime - i0.w, age = t / i1.w; if (t < 0. || age >= 1.) KILL
  vec3 A = i1.xyz - i0.xyz; float L = max(length(A), .001); A /= L;
  float wd = i2.w*.5*(1. + .5*exp(-age*14.))*(1. - pow(age, 2.5)), y0 = position.y*L;
  vec3 p = i0.xyz + A*y0, V = cameraPosition - p; float d = length(V), W = max(wd, d*.0011), ext = W*2.8;
  float y = position.y <= 0. ? -ext : position.y >= 1. ? L + ext : y0; p = i0.xyz + A*y;
  vec3 X = cross(A, cameraPosition - p); X /= max(length(X), 1e-4);
  vP = vec3(position.x*2.8, y, L); vS = vec2(W, t); vC = i2.rgb;
  vec4 mv = viewMatrix * vec4(p + X*position.x*ext, 1.); FOGV(mv) gl_Position = projectionMatrix * mv;
}`;
export const beamFS = FOGF + /* glsl */`
varying vec3 vP; varying vec3 vC; varying vec2 vS;
void main(){
  float W = vS.x, e = max(0., max(-vP.y, vP.y - vP.z)) / W, r = length(vec2(vP.x, e)), w = fwidth(r) + .01;
  float k = vP.y / W, rip = .1*sin(k*.9 - vS.y*70.) + .06*sin(k*2.3 - vS.y*110. + sign(vP.x)*1.3);
  float h = max(0., 1. - (r - .6)/2.2); vec4 o = vec4(vC*h*h*.65, 0.);
  o = mix(o, vec4(vC, 1.), 1. - smoothstep(.95 + rip - w, .95 + rip + w, r)); o = mix(o, vec4(mix(vC, vec3(1.), .55), 1.), 1. - smoothstep(.74 + rip*.6 - w, .74 + rip*.6 + w, r));
  o = mix(o, vec4(1.), 1. - smoothstep(.55 - w, .55 + w, r));
  FOG_GLOW(o) if (o.r + o.g + o.b < .004) discard; gl_FragColor = o;
  ${OUT}}`;

// ------------------------------------------------------------------ RINGS
// i0 pos,birth  i1 normal,life  i2 rgb,radius  i3 thickness(0..1),faceEye,lift,-
export const ringVS = COMMON + /* glsl */`
attribute vec4 i0,i1,i2,i3; varying vec3 vP; varying vec3 vC;
void main(){
  float t = uTime - i0.w, age = t / i1.w; if (t < 0. || age >= 1.) KILL
  float R = i2.w * (1. - exp(-4.*age)) / .9817, th = i3.x * pow(1. - age, 1.4);
  vec3 N = i3.y > .5 ? normalize(cameraPosition - i0.xyz) : i1.xyz, X, Y; frame(N, X, Y);
  float k = position.z, r = R * (1. - th*(1. - k)); // k: 0 inner, 1 outer
  vec3 p = i0.xyz + (X*position.x + Y*position.y)*r + N * R * th * i3.z * (1. - k);
  vP = vec3(k, atan(position.y, position.x), age); vC = i2.rgb;
  vec4 mv = viewMatrix * vec4(p, 1.); FOGV(mv) gl_Position = projectionMatrix * mv;
}`;
export const ringFS = FOGF + /* glsl */`
varying vec3 vP; varying vec3 vC;
void main(){
  float k = vP.x, w = fwidth(k); vec4 o = vec4(vC*k*.55, k*.12);
  o = mix(o, vec4(mix(vC, vec3(1.), .35), 1.)*.9, smoothstep(.55 - w, .55 + w, k)); o = mix(o, vec4(1.), smoothstep(.8 - w, .8 + w, k));
  FOG_GLOW(o) gl_FragColor = o * (1. - smoothstep(.75, 1., vP.z));
  ${OUT}}`;

// ------------------------------------------------------------------ DEBRIS (analytic bounces)
// i0 pos,birth  i1 vel,life  i2 rgb,size  i3 groundY,spin,seed,-
export const debrisVS = COMMON + /* glsl */`
attribute vec4 i0,i1,i2,i3; varying vec3 vN; varying vec3 vC;
void main(){
  float t = uTime - i0.w, age = t / i1.w; if (t < 0. || age >= 1.) KILL
  const float g = 9.8; float gy = i3.x + i2.w*.32, h = max(0., i0.y - gy), vy = i1.y, f = sqrt(vy*vy + 2.*g*h), T = (vy + f)/g, y, hd = 0., hv = 1., roll = 0.;
  if (t < T) { y = i0.y + vy*t - .5*g*t*t; hd = t; roll = t; }
  else {
    float u = t - T; hd = T; roll = T; y = gy;
    for (int i = 0; i < 3; i++) { f *= .36; hv *= .55; float D = 2.*f/g; if (u < D) { y = gy + f*u - .5*g*u*u; hd += hv*u; roll += hv*u; break; } hd += hv*D; roll += hv*D; u -= D; }
  }
  vec3 c = vec3(i0.x + i1.x*hd, y, i0.z + i1.z*hd);
  float a = roll*i3.y + i3.z*6.28, s = sin(a), o = 1. - cos(a); vec3 q = normalize(vec3(sin(i3.z*41.), cos(i3.z*23.), sin(i3.z*71.)));
  vec3 k = vec3(.55) + .5*fract(i3.z*vec3(7.3,13.7,29.1)), p = position*k; vec3 n = normalize(normal/k);
  #define ROT(v) (v + s*cross(q, v) + o*cross(q, cross(q, v)))
  float r = i2.w * (1. - smoothstep(.85, 1., age)), d = distance(cameraPosition, c); r *= smoothstep(.3*r, .3*r + .5, d);
  vN = ROT(n); vC = i2.rgb * (.8 + .4*fract(i3.z*97.));
  vec4 mv = viewMatrix * vec4(c + ROT(p)*r, 1.); FOGV(mv) gl_Position = projectionMatrix * mv;
}`;
export const debrisFS = `uniform vec3 uSun;` + FOGF + /* glsl */`
varying vec3 vN; varying vec3 vC;
void main(){ float l = dot(normalize(vN), uSun)*.5 + .5; l = l > .5 ? .95 : l > .3 ? .6 : .27;
  vec3 c = vC * (l*.83*vec3(1.,.76,.43)*1.15 + mix(vec3(.25,.15,.1), vec3(.34,.48,1.), vN.y*.5 + .5)*.48);
  FOG_SOLID(c) gl_FragColor = vec4(c, 1.); ${OUT}}`;

export function fxMaterial(name: string, vs: string, fs: string, shared: Record<string, THREE.IUniform>, glow = false) {
  const m = new THREE.ShaderMaterial({ name: 'fx-' + name, vertexShader: vs, fragmentShader: fs, fog: true, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog) });
  Object.assign(m.uniforms, shared); // same objects on purpose: one write updates all
  if (glow) { m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.forceSinglePass = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendEquation = THREE.AddEquation; }
  return m;
}

/** Cauliflower ball baked to a cube map: rgb = normal, a = radius. Union of a core sphere and lobes, so creases are crisp. */
export function lobeCube(size = 128) {
  const N = 26, c: number[][] = []; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + .5) / N, a = i * 2.39996 + rnd() * .5, q = Math.sqrt(1 - y * y), l = .56 + rnd() * .1; c.push([Math.cos(a) * q * l, y * l, Math.sin(a) * q * l, .3 + rnd() * .14]); }
  const faces: THREE.DataTexture[] = [], v = new THREE.Vector3();
  for (let f = 0; f < 6; f++) {
    const d = new Uint8Array(size * size * 4);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const a = (i + .5) / size * 2 - 1, b = (j + .5) / size * 2 - 1;
      if (f === 0) v.set(1, -b, -a); else if (f === 1) v.set(-1, -b, a); else if (f === 2) v.set(a, 1, b); else if (f === 3) v.set(a, -1, -b); else if (f === 4) v.set(a, -b, 1); else v.set(-a, -b, -1);
      v.normalize(); let t = .7, nx = v.x, ny = v.y, nz = v.z;
      for (const [x, y, z, r] of c) { const e = v.x * x + v.y * y + v.z * z, q = r * r - (x * x + y * y + z * z) + e * e; if (q <= 0 || e < 0) continue; const u = e + Math.sqrt(q); if (u > t) { t = u; nx = (v.x * u - x) / r; ny = (v.y * u - y) / r; nz = (v.z * u - z) / r; } }
      const o = (j * size + i) * 4; d[o] = (nx * .5 + .5) * 255; d[o + 1] = (ny * .5 + .5) * 255; d[o + 2] = (nz * .5 + .5) * 255; d[o + 3] = Math.max(0, Math.min(1, (t - .65) / .4)) * 255;
    }
    const x = new THREE.DataTexture(d, size, size); x.needsUpdate = true; faces.push(x);
  }
  const t = new THREE.CubeTexture(faces as any); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.NoColorSpace; t.flipY = false;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

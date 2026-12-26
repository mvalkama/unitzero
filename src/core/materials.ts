import * as THREE from 'three';
/** Anime look: 4-step toon ramp, cool shadows from the hemisphere light, vertex colours. */
let ramp: THREE.DataTexture | null = null;
export function toonRamp() {
  if (ramp) return ramp;
  const steps = [70, 70, 150, 225, 255, 255, 255, 255];
  const d = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => d.set([v, v, v, 255], i * 4));
  ramp = new THREE.DataTexture(d, steps.length, 1);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  return ramp;
}
type Shader = { vertexShader: string; fragmentShader: string };
/** Anime key details for any MeshToonMaterial: warm rim on the sun side, cool rim in shadow; armour also gets a hard specular glint. */
export function toonLook(s: Shader, armour = false) {
  s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
  { vec3 tV = normalize(vViewPosition); float tR = 1.0 - clamp(dot(tV, normal), 0.0, 1.0);
  #if NUM_DIR_LIGHTS > 0
    vec3 tL = directionalLights[0].direction; float tS = dot(normal, tL);
    float tK = smoothstep(0.58, 0.74, tR); outgoingLight += diffuseColor.rgb * tK * mix(vec3(0.10, 0.17, 0.34), vec3(0.62, 0.46, 0.28), smoothstep(-0.1, 0.35, tS)) * ${armour ? '1.0' : '0.6'};
    ${armour ? 'float tH = max(dot(normal, normalize(tL + tV)), 0.0); outgoingLight += vec3(1.0, 0.93, 0.8) * (smoothstep(0.955, 0.965, tH) * 0.10 + smoothstep(0.988, 0.992, tH) * 0.22) * step(0.0, tS) * (0.35 + 0.65 * diffuseColor.g);' : ''}
  #endif
  }
  #include <opaque_fragment>`);
}
let vc: THREE.MeshToonMaterial | null = null;
/** Shared vertex-coloured toon material. Use this for almost everything (one program, batches state). */
export const toonVC = () => { if (!vc) { vc = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() }); vc.onBeforeCompile = s => toonLook(s); vc.customProgramCacheKey = () => 'toonLook'; } return vc; };
let gl: THREE.MeshBasicMaterial | null = null;
/** Shared unlit vertex-coloured material for glowing parts (eyes, screens, lamps). */
export const glowVC = () => (gl ??= new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));

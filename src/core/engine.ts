import * as THREE from 'three';
import { G } from './G';
import { Input } from './input';
import { Combat } from './combat';
import { stubAudio, stubFX, stubWorld } from './stubs';
import type { Target } from './types';

export const SKY = { zenith: 0x2f5f9e, horizon: 0xffc48a, fog: 0xe8b48c, sun: 0xffe2b0, shade: 0x5a6ea8 };

export function makeBody(kind: Target['kind'], radius: number, height: number, hp: number, onHit?: (n: number, p: THREE.Vector3, d: THREE.Vector3) => void, team: Target['team'] = 'ally'): Target {
  return { team, kind, pos: new THREE.Vector3(), vel: new THREE.Vector3(), radius, height, hp, maxHp: hp, alive: true, takeDamage(n, p, d) { if (onHit) onHit(n, p, d); else this.hp -= n; } };
}

/** Creates renderer, scene, lights, rig, input, combat. World/FX/audio start as stubs; replace G.world / G.fx / G.audio afterwards. */
export function initEngine(o: { stubWorld?: boolean } = {}) {
  const ua = navigator.userAgent, quest = /OculusBrowser|Quest/.test(ua) || new URLSearchParams(location.search).has('quest'); // ?quest = run the headset quality profile on desktop
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, quest ? 1 : 1.5)); renderer.setSize(innerWidth, innerHeight);
  renderer.xr.enabled = true; const q3 = /Quest 3/.test(ua); renderer.xr.setFoveation(q3 ? 0.5 : 1); renderer.xr.setFramebufferScaleFactor(quest ? (q3 ? 1.2 : 0.95) : 1); // Quest 3 has the headroom for a sharper image
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(SKY.horizon); scene.fog = new THREE.Fog(SKY.fog, 120, 900);
  const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 2500);
  camera.position.set(0, 1.65, 0);
  addEventListener('resize', () => { if (renderer.xr.isPresenting) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  const root = new THREE.Group(); root.name = 'rig'; root.add(camera); scene.add(root);
  const sunDir = new THREE.Vector3(-0.55, 0.55, 0.45).normalize();
  const sun = new THREE.DirectionalLight(SKY.sun, 2.6); sun.position.copy(sunDir).multiplyScalar(100); scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0x9db8ff, 0x8a6a5a, 1.5); scene.add(hemi);
  Object.assign(G, {
    scene, camera, renderer, sunDir, time: 0, dt: 0,
    quality: { vr: quest, shadows: !quest, particles: quest ? 0.5 : 1, drawDistance: 900 },
    rig: { root, camera, headPos: new THREE.Vector3(), headQuat: new THREE.Quaternion(), headFwd: new THREE.Vector3(0, 0, -1), deskYaw: 0, deskPitch: 0, scale: 1 },
    shake() {}, subtitle(t: string) { console.log('[sub]', t); },
  });
  const input = new Input(renderer.domElement); G.input = input;
  for (let i = 0; i < 2; i++) { // map controllers by handedness, not index
    const c = renderer.xr.getController(i); root.add(c);
    c.addEventListener('connected', (e: any) => { const k = e.data.handedness === 'left' ? 0 : 1; input.spaces[k] = c; });
  }
  const combat = new Combat(); G.combat = combat; combat.player = makeBody('player', 0.35, 1.8, 100); 
  G.fx = stubFX(); G.audio = stubAudio(); if (o.stubWorld !== false) G.world = stubWorld(scene);
  if (G.quality.shadows) {
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera; s.left = s.bottom = -110; s.right = s.top = 110; s.near = 1; s.far = 500; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.25;
  }
  return { renderer, scene, camera, input, combat, sun, hemi };
}
/** refresh cached head pose */
export function updateHead() {
  const r = G.rig; r.root.updateMatrixWorld(); const cam = G.renderer.xr.isPresenting ? G.renderer.xr.getCamera() : r.camera;
  cam.matrixWorld.decompose(r.headPos, r.headQuat, _s); r.headFwd.set(0, 0, -1).applyQuaternion(r.headQuat);
}
const _s = new THREE.Vector3();

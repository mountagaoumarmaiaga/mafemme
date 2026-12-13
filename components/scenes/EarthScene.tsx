'use client';
/**
 * Scène 2 — « Le monde célèbre ta naissance »
 * Orbite lente autour de la Terre (côté jour → terminateur et lever de soleil),
 * approche, traversée des nuages, puis révélation de sa photographie dans un
 * ciel doré et de son prénom en lettres d'or tridimensionnelles.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus, fitDistance } from '@/components/canvas/sceneUtils';
import { clamp01, easeInOutCubic, remap } from '@/lib/timeline';
import { Earth, Sun } from '@/components/three/Earth';
import { Starfield } from '@/components/three/Starfield';
import { Nebula, Clouds, GoldDust, Glow, Petals } from '@/components/three/Particles';
import { GoldText3D } from '@/components/three/GoldText3D';
import { getPhoto } from '@/lib/assets';
import { experienceConfig as cfg } from '@/config/experience.config';
import { keepUniforms } from '@/lib/three/uniforms';

const SUN_DIR = new THREE.Vector3(0.75, 0.15, -0.65).normalize();
const ORBIT_R = 7.5;
const THETA_A = 1.5;
const THETA_B = -0.15;
const SPLIT = 0.6;

/* Ciel de l'heure dorée (au-dessus des nuages) */
const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const skyFrag = /* glsl */ `
  uniform vec3 uSun;
  uniform float uTime;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 top = vec3(0.03, 0.05, 0.2);
    vec3 mid = vec3(0.48, 0.25, 0.36);
    vec3 horizon = vec3(0.95, 0.52, 0.27);
    vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.22, h));
    col = mix(col, top, smoothstep(0.18, 0.75, h));
    col = mix(col, vec3(0.95, 0.55, 0.45), smoothstep(0.0, -0.25, h));
    float s = max(dot(d, normalize(uSun)), 0.0);
    col += vec3(1.0, 0.75, 0.45) * pow(s, 6.0) * 0.9 + vec3(1.0, 0.9, 0.7) * pow(s, 90.0) * 2.5;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* Photographie flottante (coins arrondis, apparition par la lumière) */
const photoVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const photoFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uAspect;
  uniform float uReveal;
  varying vec2 vUv;
  float roundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  void main() {
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
    float d = roundedBox(p, vec2(uAspect, 1.0) * 0.5, 0.035);
    float mask = smoothstep(0.004, -0.002, d);
    vec4 tex = texture2D(uMap, vUv);
    // révélation : la lumière se retire du centre vers les bords
    float r = length(vUv - 0.5) * 1.6;
    float light = smoothstep(uReveal - 0.25, uReveal, r) * (1.0 - step(1.2, uReveal));
    vec3 col = mix(tex.rgb, vec3(1.0, 0.92, 0.8) * 1.6, light);
    gl_FragColor = vec4(col, mask * uOpacity);
  }
`;

export function EarthScene() {
  const group = useRef<THREE.Group>(null);
  const space = useRef<THREE.Group>(null);
  const sky = useRef<THREE.Group>(null);
  const photoRef = useRef<THREE.Group>(null);
  const cloudOpacity = useRef(0);
  const glowBehind = useRef(0);
  const nameProgress = useRef(0);
  const petalOpacity = useRef(0);

  const photo = getPhoto(cfg.photos.reveal, 'Portrait', 'Révélée au-delà des nuages');
  // proportions d'origine toujours respectées (jamais d'étirement)
  const photoW = Math.min(2.7 * photo.aspect, 3.8);
  const photoH = photoW / photo.aspect;

  const tmp = useMemo(
    () => ({
      pos: new THREE.Vector3(),
      look: new THREE.Vector3(),
      p0: new THREE.Vector3(),
      nt: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      cloudQuat: new THREE.Quaternion(),
    }),
    [],
  );

  // point de plongée : près du terminateur, côté éclairé
  const dive = useMemo(() => {
    const p0 = new THREE.Vector3(Math.sin(THETA_B) * ORBIT_R, 0.6, Math.cos(THETA_B) * ORBIT_R);
    const nt = p0.clone().normalize().multiplyScalar(0.5).add(SUN_DIR.clone().multiplyScalar(0.5)).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nt);
    const tangent = SUN_DIR.clone().sub(nt.clone().multiplyScalar(SUN_DIR.dot(nt))).normalize();
    return { p0, nt, quat, tangent };
  }, []);

  const skyU = useMemo(() => ({ uSun: { value: new THREE.Vector3(0, 0.05, -1) }, uTime: { value: 0 } }), []);
  const farClouds = useRef(0.6);
  const photoU = useMemo(
    () => ({ uMap: { value: photo.texture }, uOpacity: { value: 0 }, uAspect: { value: photoW / photoH }, uReveal: { value: 0 } }),
    [photo.texture, photoW],
  );

  useSceneFrame('earth', group, (t, { camera, clock, scene }) => {
    const inSpace = t < SPLIT;
    if (space.current) space.current.visible = inSpace;
    if (sky.current) sky.current.visible = !inSpace;

    if (inSpace) {
      applyAtmosphere(scene, '#010208', 0);
      ambience.bloom = 1.1;
      const orbitK = easeInOutCubic(clamp01(t / 0.38));
      const theta = THREE.MathUtils.lerp(THETA_A, THETA_B, orbitK);
      // la planète entière reste visible, même sur un écran vertical étroit
      const orbitR = Math.max(ORBIT_R, fitDistance(camera, 4.9, 4.9, 38));
      tmp.pos.set(Math.sin(theta) * orbitR, 1.0 - 0.4 * orbitK, Math.cos(theta) * orbitR);
      tmp.look.set(0, 0, 0);
      let fov = 38;
      if (t > 0.38) {
        const k = easeInOutCubic(remap(t, 0.38, SPLIT));
        const kk = Math.pow(k, 1.6);
        tmp.p0.copy(tmp.pos);
        tmp.nt.copy(dive.nt).multiplyScalar(2.07);
        tmp.pos.lerpVectors(tmp.p0, tmp.nt, kk);
        tmp.look.copy(dive.nt).multiplyScalar(2.0).addScaledVector(dive.tangent, 1.2 * k);
        tmp.look.lerpVectors(new THREE.Vector3(0, 0, 0), tmp.look, Math.min(1, k * 1.4));
        fov = 38 + kk * 22;
      }
      cloudOpacity.current = remap(t, 0.5, 0.57);
      setCamera(camera, tmp.pos, tmp.look, fov, t < 0.38 ? 0.25 : 0.02);
      focus.target.set(0, 0, 0);
      focus.bokeh = 0;
    } else {
      // au-dessus des nuages, à l'heure dorée
      applyAtmosphere(scene, '#2a1a2e', 0);
      // halo modéré : la photo doit rester nette et contrastée sur le ciel
      ambience.bloom = 0.6;
      const u = remap(t, SPLIT, 1);
      const e = easeInOutCubic(u);
      skyU.uTime.value = clock.elapsedTime;
      const reveal = remap(u, 0.08, 0.38);
      photoU.uOpacity.value = Math.min(1, reveal * 3);
      photoU.uReveal.value = reveal * 1.25;
      glowBehind.current = 0.25 + reveal * 0.35;
      petalOpacity.current = remap(u, 0.25, 0.5);
      nameProgress.current = remap(u, 0.5, 0.85);
      if (photoRef.current) {
        photoRef.current.position.y = 1.15 + Math.sin(clock.elapsedTime * 0.6) * 0.04;
        photoRef.current.rotation.y = Math.sin(clock.elapsedTime * 0.3) * 0.05;
        const s = 0.9 + 0.1 * easeInOutCubic(reveal);
        photoRef.current.scale.setScalar(s);
      }
      // cadrage : la photo et le prénom (≈ 4,1 m de haut) remplissent l'écran,
      // y compris en vertical où la photo, elle aussi verticale, peut grandir
      const fit = fitDistance(camera, Math.max(photoW * 1.25, 2.35), 4.3, 42);
      const z = THREE.MathUtils.lerp(fit * 1.6, fit, e);
      const y = THREE.MathUtils.lerp(0.2, 0.45, e);
      setCamera(camera, [Math.sin(u * 1.2) * 0.4, y, z], [0, 0.6, 0], 42, 0.35);
      focus.target.set(0, 1.0, 0);
      focus.bokeh = 2.5;
    }
  });

  return (
    <group ref={group}>
      {/* ═════════ Espace ═════════ */}
      <group ref={space}>
        <Starfield count={9000} radius={160} depth={120} size={1.2} />
        <Nebula position={[-60, 30, -140]} scale={180} colors={['#14215c', '#5a1f55', '#c98a5a']} opacity={0.5} />
        <Nebula position={[90, -40, 110]} scale={160} colors={['#0f1d4f', '#3a1550', '#7d6bd1']} opacity={0.35} rotation={1.2} />
        <Earth radius={2} sunDir={SUN_DIR} spin={0.025} />
        <Sun position={[SUN_DIR.x * 120, SUN_DIR.y * 120, SUN_DIR.z * 120]} />
        <ambientLight intensity={0.05} />
        <group position={dive.nt.clone().multiplyScalar(2.05).toArray()} quaternion={dive.quat}>
          <Clouds
            count={90}
            area={[0.9, 0.06, 0.9]}
            scale={[0.12, 0.32]}
            color="#ffffff"
            shadow="#c9b8c8"
            opacityRef={cloudOpacity}
            fadeNear={[0.0, 0.06]}
          />
        </group>
      </group>

      {/* ═════════ Au-delà des nuages ═════════ */}
      <group ref={sky} visible={false}>
        <mesh scale={300}>
          <sphereGeometry args={[1, 48, 24]} />
          <shaderMaterial vertexShader={skyVert} fragmentShader={skyFrag} uniforms={skyU} onUpdate={keepUniforms(skyU)} side={THREE.BackSide} depthWrite={false} />
        </mesh>
        {/* mer de nuages sous la photo, jamais devant elle */}
        <Clouds count={160} area={[70, 3, 36]} position={[0, -5.5, -28]} scale={[5, 12]} color="#ffe3c6" shadow="#b0706f" />
        {/* quelques cumulus lointains, dorés par le soleil couchant (pas un voile) */}
        <Clouds count={14} area={[46, 5, 8]} position={[0, 3, -44]} scale={[7, 13]} color="#ffd2a8" shadow="#b8767a" opacityRef={farClouds} />
        {/* auréole derrière la photo (contenue, pour ne pas voiler le ciel) */}
        <Glow position={[0, 1.3, -6]} scale={[9, 8, 1]} color="#ffc08a" opacityRef={glowBehind} />
        <Glow position={[0, 0.2, -80]} scale={34} color="#ffd2a0" opacity={0.55} />
        <GoldDust count={700} box={[16, 8, 14]} position={[0, 1, -1]} size={2.6} />
        <Petals count={120} box={[14, 8, 12]} position={[0, 1, -1]} fall={0.12} opacityRef={petalOpacity} />
        <hemisphereLight args={['#ffd9b8', '#5a3a5a', 0.8]} />
        <directionalLight position={[0, 2, -10]} intensity={2.4} color="#ffc995" />
        <directionalLight position={[3, 3, 6]} intensity={1.2} color="#ffe8d6" />
        <group ref={photoRef} position={[0, 1.15, 0]}>
          <mesh>
            <planeGeometry args={[photoW, photoH]} />
            <shaderMaterial vertexShader={photoVert} fragmentShader={photoFrag} uniforms={photoU} onUpdate={keepUniforms(photoU)} transparent />
          </mesh>
        </group>
        <GoldText3D
          text={cfg.wife.firstName}
          size={0.62}
          depth={0.16}
          maxWidth={5.2}
          narrowScale={0.44}
          position={[0, -0.75, 0.6]}
          progress={() => nameProgress.current}
        />
      </group>
    </group>
  );
}

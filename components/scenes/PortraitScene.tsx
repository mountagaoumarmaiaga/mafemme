'use client';
/**
 * Scène 3 — « La reine de mon univers »
 * Portrait dans un cadre flottant 3D, halo doré, couronne lumineuse,
 * pétales de roses en suspension, particules scintillantes, orbite lente.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus, fitDistance } from '@/components/canvas/sceneUtils';
import { easeInOutCubic, remap } from '@/lib/timeline';
import { Starfield } from '@/components/three/Starfield';
import { Nebula, GoldDust, Petals, Glow } from '@/components/three/Particles';
import { PhotoFrame, frameSize } from '@/components/three/PhotoFrame';
import { getPhoto } from '@/lib/assets';
import { goldMaterial } from '@/lib/three/materials';
import { experienceConfig as cfg } from '@/config/experience.config';
import { keepUniforms } from '@/lib/three/uniforms';

const haloVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const haloFrag = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    float a = atan(p.y, p.x);
    float glow = exp(-r * 2.6) * 1.2;
    float ring = smoothstep(0.03, 0.0, abs(r - 0.78)) * 0.5 + smoothstep(0.012, 0.0, abs(r - 0.86)) * 0.35;
    float rays = pow(0.5 + 0.5 * sin(a * 18.0 + uTime * 0.25), 6.0) * smoothstep(1.0, 0.25, r) * 0.35;
    rays += pow(0.5 + 0.5 * sin(a * 7.0 - uTime * 0.18), 10.0) * smoothstep(1.0, 0.3, r) * 0.3;
    float v = (glow + ring + rays) * uIntensity * smoothstep(1.0, 0.85, r);
    gl_FragColor = vec4(vec3(1.0, 0.78, 0.45) * v, v);
  }
`;

function Crown() {
  const ref = useRef<THREE.Group>(null);
  const parts = useMemo(() => {
    // perle : nacre claire avec une lueur interne (sinon grise sur fond sombre)
    const pearl = new THREE.MeshPhysicalMaterial({
      color: '#fff8f0',
      roughness: 0.18,
      iridescence: 1,
      iridescenceIOR: 1.6,
      clearcoat: 1,
      sheen: 0.7,
      sheenColor: new THREE.Color('#ffd6e0'),
      emissive: new THREE.Color('#f3dccb'),
      emissiveIntensity: 0.45,
      envMapIntensity: 1.8,
    });
    const gem = new THREE.MeshPhysicalMaterial({ color: '#ff3a6a', emissive: new THREE.Color('#b0103a'), emissiveIntensity: 1.6, roughness: 0.05, metalness: 0.1, clearcoat: 1 });
    const spikes = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      const tall = i % 2 === 0;
      return { a, tall };
    });
    return { pearl, gem, spikes };
  }, []);
  const gold = goldMaterial();
  return (
    <group ref={ref}>
      <mesh material={gold}>
        <cylinderGeometry args={[0.58, 0.52, 0.18, 64, 1, true]} />
      </mesh>
      <mesh material={gold} position={[0, 0.09, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.58, 0.028, 12, 64]} />
      </mesh>
      <mesh material={gold} position={[0, -0.09, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.52, 0.034, 12, 64]} />
      </mesh>
      {parts.spikes.map(({ a, tall }, i) => {
        const r = 0.58;
        const h = tall ? 0.5 : 0.3;
        return (
          <group key={i} position={[Math.cos(a) * r, 0.09, Math.sin(a) * r]} rotation={[0, -a, 0]}>
            <mesh material={gold} position={[0, h / 2, 0]} rotation={[0, 0, 0]}>
              <coneGeometry args={[0.07, h, 4]} />
            </mesh>
            <mesh material={parts.pearl} position={[0, h + 0.04, 0]}>
              <sphereGeometry args={[tall ? 0.05 : 0.038, 20, 16]} />
            </mesh>
            <mesh material={parts.gem} position={[0.02, -0.01, 0]} rotation={[0, Math.PI / 2, 0]} scale={[1, 1.4, 1]}>
              <octahedronGeometry args={[tall ? 0.055 : 0.04, 0]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export function PortraitScene() {
  const group = useRef<THREE.Group>(null);
  const composition = useRef<THREE.Group>(null);
  const crown = useRef<THREE.Group>(null);
  const crownGlow = useRef(0);
  const petalOpacity = useRef(1);
  const photo = getPhoto(cfg.photos.portrait, 'Portrait', 'La reine de mon univers');
  const size = frameSize(photo, 2.6, 3.4);
  const haloU = useMemo(() => ({ uTime: { value: 0 }, uIntensity: { value: 0 } }), []);

  useSceneFrame('portrait', group, (t, { camera, clock, scene }) => {
    applyAtmosphere(scene, '#05030c', 0);
    ambience.bloom = 1.15;
    const time = clock.elapsedTime;
    const appear = easeInOutCubic(remap(t, 0.02, 0.3));
    haloU.uTime.value = time;
    haloU.uIntensity.value = appear;
    crownGlow.current = remap(t, 0.25, 0.5) * 0.9;
    if (composition.current) {
      composition.current.position.y = Math.sin(time * 0.7) * 0.06;
      composition.current.rotation.z = Math.sin(time * 0.4) * 0.01;
      const s = 0.82 + 0.18 * appear;
      composition.current.scale.setScalar(s);
    }
    if (crown.current) {
      const ca = easeInOutCubic(remap(t, 0.2, 0.5));
      crown.current.position.y = size.h / 2 + 0.55 + (1 - ca) * 1.4 + Math.sin(time * 1.1) * 0.05;
      crown.current.rotation.y = time * 0.35;
      crown.current.scale.setScalar(0.001 + ca * 0.999);
    }
    // orbite cinématographique lente
    const e = easeInOutCubic(t);
    const ang = THREE.MathUtils.lerp(-0.55, 0.55, e);
    // cadre + couronne toujours entiers et grands, y compris sur téléphone
    const fit = fitDistance(camera, size.w * 1.45, (size.h + 1.5) * 1.16, 40);
    const radius = THREE.MathUtils.lerp(fit * 1.24, fit, e);
    setCamera(camera, [Math.sin(ang) * radius, 0.35 + Math.sin(e * Math.PI) * 0.4, Math.cos(ang) * radius], [0, 0.35, 0], 40, 0.3);
    focus.target.set(0, 0, 0);
    focus.bokeh = 3;
  });

  return (
    <group ref={group}>
      <Starfield count={5000} radius={80} depth={60} size={1} />
      <Nebula position={[0, 6, -60]} scale={110} colors={['#2a0f3d', '#7a1f45', '#d9925f']} opacity={0.55} />
      <Nebula position={[-40, -20, -50]} scale={80} colors={['#0d1a4a', '#3d1a5c', '#6a8cff']} opacity={0.35} rotation={2} />
      <GoldDust count={1600} box={[14, 10, 10]} size={2.4} />
      <Petals count={260} box={[12, 9, 9]} fall={0.1} opacityRef={petalOpacity} />

      <ambientLight intensity={0.2} color="#ffe2cf" />
      <spotLight position={[-4, 5, 6]} angle={0.5} penumbra={0.8} intensity={60} color="#ffe6c8" distance={20} />
      <pointLight position={[3, 1, -2]} intensity={14} color="#ff7aa0" distance={10} />
      <pointLight position={[-3, -2, -1.5]} intensity={10} color="#7aa0ff" distance={10} />

      <group ref={composition}>
        <mesh position={[0, 0, -0.6]} scale={9}>
          <planeGeometry args={[1, 1]} />
          <shaderMaterial
            vertexShader={haloVert}
            fragmentShader={haloFrag}
            uniforms={haloU} onUpdate={keepUniforms(haloU)}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        <PhotoFrame photo={photo} height={2.6} maxWidth={3.4} border={0.2} mat={0.14} />
        <group ref={crown} position={[0, size.h / 2 + 0.55, 0.1]} rotation={[0.18, 0, 0]}>
          <Crown />
          <Glow position={[0, 0.2, -0.2]} scale={2.4} color="#ffd08a" opacityRef={crownGlow} />
        </group>
      </group>
    </group>
  );
}

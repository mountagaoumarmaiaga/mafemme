'use client';
/**
 * Transition — Le tunnel de particules lumineuses.
 * Des milliers de traînées de lumière (or → rose → bleu nuit) défilent autour
 * de la caméra ; leur longueur réagit à la vitesse du défilement.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus } from '@/components/canvas/sceneUtils';
import { film, easeInOutCubic } from '@/lib/timeline';
import { pcount } from '@/lib/quality';
import { Glow } from '@/components/three/Particles';
import { keepUniforms } from '@/lib/three/uniforms';

const LENGTH = 220;

const vert = /* glsl */ `
  attribute vec4 aData; // angle, radius, z, speed
  attribute vec3 aColor;
  uniform float uCamZ;
  uniform float uStretch;
  uniform float uTime;
  varying vec3 vColor;
  varying vec2 vUv;
  varying float vFade;
  void main() {
    float ang = aData.x + uTime * 0.05 * (aData.w - 0.5);
    float r = aData.y;
    // les particules restent toujours devant la caméra (tunnel infini)
    float z = uCamZ - mod(uCamZ - aData.z + uTime * aData.w * 6.0, ${LENGTH.toFixed(1)});
    vec3 center = vec3(cos(ang) * r, sin(ang) * r, z);
    vec3 radial = normalize(vec3(center.xy, 0.0));
    vec3 tangent = vec3(-radial.y, radial.x, 0.0);
    float len = 0.6 + uStretch * (1.0 + aData.w * 2.0);
    vec3 p = center + tangent * position.x * 0.05 + vec3(0.0, 0.0, position.y * len);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
    vUv = uv;
    float d = uCamZ - z;
    vFade = smoothstep(${LENGTH.toFixed(1)}, ${(LENGTH * 0.6).toFixed(1)}, d) * smoothstep(0.0, 6.0, d);
  }
`;
const frag = /* glsl */ `
  uniform float uIntensity;
  varying vec3 vColor;
  varying vec2 vUv;
  varying float vFade;
  void main() {
    float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
    float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
    float a = pow(across, 2.0) * along * vFade * uIntensity;
    gl_FragColor = vec4(vColor * a * 2.2, a);
  }
`;

const ringVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const ringFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float ring = smoothstep(0.06, 0.0, abs(r - 0.92));
    float inner = smoothstep(1.0, 0.0, r) * 0.04;
    float a = (ring + inner) * uOpacity;
    gl_FragColor = vec4(uColor * a * 1.5, a);
  }
`;

const RINGS = 14;

export function TunnelScene() {
  const group = useRef<THREE.Group>(null);
  const rings = useRef<THREE.Group>(null);
  const endGlow = useRef(0);
  const lastProgress = useRef(0);
  const stretch = useRef(0);

  const { geometry, uniforms } = useMemo(() => {
    const n = pcount(4200, 900);
    const base = new THREE.PlaneGeometry(1, 1, 1, 1);
    base.translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    const data = new Float32Array(n * 4);
    const colors = new Float32Array(n * 3);
    const palette = ['#ffd27a', '#ffe9c4', '#ff9db5', '#f5c1d0', '#9fb8ff', '#ffffff', '#e8c07a'].map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      const r = 1.6 + Math.pow(Math.random(), 0.6) * 4.5;
      data.set([Math.random() * Math.PI * 2, r, -Math.random() * LENGTH, Math.random()], i * 4);
      const c = palette[Math.floor(Math.random() * palette.length)];
      colors.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 4));
    g.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
    g.instanceCount = n;
    const u = { uCamZ: { value: 0 }, uStretch: { value: 0 }, uTime: { value: 0 }, uIntensity: { value: 1 } };
    return { geometry: g, uniforms: u };
  }, []);

  const ringData = useMemo(
    () =>
      Array.from({ length: RINGS }, (_, i) => ({
        uniforms: {
          uColor: { value: new THREE.Color(i % 3 === 0 ? '#ffd27a' : i % 3 === 1 ? '#ff9db5' : '#bcd0ff') },
          uOpacity: { value: 0.5 },
        },
        z: -10 - i * 13,
        scale: 9 + (i % 4) * 1.5,
      })),
    [],
  );

  useSceneFrame('tunnel', group, (t, { camera, clock, dt, scene }) => {
    applyAtmosphere(scene, '#020108', 0);
    ambience.bloom = 1.5;
    const e = easeInOutCubic(t);
    const camZ = -e * 150;
    // étirement selon la vitesse de défilement
    const v = Math.abs(film.progress - lastProgress.current) / Math.max(dt, 1e-3);
    lastProgress.current = film.progress;
    stretch.current += (Math.min(6, v * 900) + 0.8 - stretch.current) * Math.min(1, dt * 4);
    uniforms.uCamZ.value = camZ;
    uniforms.uStretch.value = stretch.current;
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uIntensity.value = Math.min(1, t * 6) * (1 - Math.max(0, t - 0.85) * 3);
    if (rings.current) {
      rings.current.children.forEach((r, i) => {
        const d = ringData[i];
        const m = (((camZ - d.z) % 180) + 180) % 180;
        r.position.z = camZ - m;
        r.rotation.z = clock.elapsedTime * 0.1 * (i % 2 ? 1 : -1);
        const dist = camZ - r.position.z;
        d.uniforms.uOpacity.value = THREE.MathUtils.smoothstep(dist, 0, 20) * (1 - THREE.MathUtils.smoothstep(dist, 60, 120)) * 0.6;
      });
    }
    endGlow.current = THREE.MathUtils.smoothstep(t, 0.6, 1.0) * 1.2;
    const sway = Math.sin(clock.elapsedTime * 0.7) * 0.15;
    setCamera(camera, [sway, Math.cos(clock.elapsedTime * 0.5) * 0.1, camZ], [sway * 0.5, 0, camZ - 20], 62 + e * 8, 0.1, Math.sin(t * Math.PI) * 0.35);
    focus.bokeh = 0;
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} frustumCulled={false}>
        <shaderMaterial
          vertexShader={vert}
          fragmentShader={frag}
          uniforms={uniforms} onUpdate={keepUniforms(uniforms)}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      <group ref={rings}>
        {ringData.map((r, i) => (
          <mesh key={i} position={[0, 0, r.z]} scale={r.scale}>
            <planeGeometry args={[1, 1]} />
            <shaderMaterial
              vertexShader={ringVert}
              fragmentShader={ringFrag}
              uniforms={r.uniforms} onUpdate={keepUniforms(r.uniforms)}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
      </group>
      <Glow position={[0, 0, -175]} scale={60} color="#dfe9ff" opacityRef={endGlow} />
    </group>
  );
}

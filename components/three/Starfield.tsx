'use client';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { pcount } from '@/lib/quality';
import { keepUniforms } from '@/lib/three/uniforms';

const vertex = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uScale;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.6 + 0.4 * sin(uTime * (0.6 + aPhase * 1.8) + aPhase * 40.0);
    vTwinkle = tw;
    vColor = aColor;
    gl_PointSize = aSize * uPixelRatio * uScale * (0.75 + 0.35 * tw) * (300.0 / max(1.0, -mv.z)) ;
    gl_PointSize = clamp(gl_PointSize, 0.0, 64.0);
  }
`;

const fragment = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float core = smoothstep(0.5, 0.0, d);
    float glow = pow(core, 3.0);
    // petite croix de diffraction
    float cross = max(0.0, 1.0 - abs(c.x) * 18.0) * max(0.0, 1.0 - abs(c.y) * 2.2)
                + max(0.0, 1.0 - abs(c.y) * 18.0) * max(0.0, 1.0 - abs(c.x) * 2.2);
    float a = glow + cross * 0.25 * vTwinkle;
    gl_FragColor = vec4(vColor * a * 1.6, a * uOpacity);
  }
`;

type Props = {
  count?: number;
  radius?: number;
  depth?: number;
  size?: number;
  opacity?: number;
  /** Bande galactique : concentre une partie des étoiles sur un plan */
  galaxy?: boolean;
};

export function Starfield({ count = 6000, radius = 120, depth = 80, size = 1.4, opacity = 1, galaxy = true }: Props) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const geometry = useMemo(() => {
    const n = pcount(count, 600);
    const pos = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const phases = new Float32Array(n);
    const colors = new Float32Array(n * 3);
    const palette = [new THREE.Color('#cfe0ff'), new THREE.Color('#fff4e0'), new THREE.Color('#ffd9b0'), new THREE.Color('#ffc8d8'), new THREE.Color('#ffffff')];
    const v = new THREE.Vector3();
    const bandNormal = new THREE.Vector3(0.3, 1, 0.2).normalize();
    for (let i = 0; i < n; i++) {
      const inBand = galaxy && Math.random() < 0.45;
      v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      if (inBand) {
        // projette vers le plan galactique
        const d = v.dot(bandNormal);
        v.addScaledVector(bandNormal, -d * (0.85 + Math.random() * 0.15)).normalize();
      }
      const r = radius + Math.random() * depth;
      v.multiplyScalar(r);
      pos.set([v.x, v.y, v.z], i * 3);
      const big = Math.random() < 0.03;
      sizes[i] = (big ? 2.6 + Math.random() * 2 : 0.6 + Math.random() * 1.2) * size;
      phases[i] = Math.random();
      const c = palette[Math.floor(Math.random() * palette.length)];
      const k = inBand ? 0.55 + Math.random() * 0.4 : 0.7 + Math.random() * 0.3;
      colors.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    return g;
  }, [count, radius, depth, size, galaxy]);

  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uPixelRatio: { value: 1 }, uOpacity: { value: opacity }, uScale: { value: 1 } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uPixelRatio.value = state.gl.getPixelRatio();
    uniforms.uOpacity.value = opacity;
  });

  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={mat}
        vertexShader={vertex}
        fragmentShader={fragment}
        uniforms={uniforms} onUpdate={keepUniforms(uniforms)}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

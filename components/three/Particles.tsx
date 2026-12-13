'use client';
/**
 * Systèmes de particules GPU partagés : poussière d'or, pétales de roses,
 * nébuleuses, nuages volumétriques (billboards), halos.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NOISE3D, ROTATE, HASH } from '@/lib/three/glsl';
import { petalGeometry } from '@/lib/three/geometries';
import { glowTexture } from '@/lib/three/canvasTextures';
import { pcount } from '@/lib/quality';
import { keepUniforms } from '@/lib/three/uniforms';

/* ═══════════════════════ Poussière d'or scintillante ═══════════════════════ */

const dustVert = /* glsl */ `
  attribute vec4 aRand;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform vec3 uBox;
  uniform float uRise;
  varying float vTw;
  varying float vHue;
  void main() {
    vec3 p = position;
    p.y += uTime * uRise * (0.3 + aRand.x);
    p.x += sin(uTime * 0.3 + aRand.y * 6.28) * 0.25;
    p.z += cos(uTime * 0.25 + aRand.z * 6.28) * 0.25;
    p = mod(p + uBox * 0.5, uBox) - uBox * 0.5;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vTw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (1.5 + aRand.w * 3.0) + aRand.x * 50.0), 3.0);
    vHue = aRand.y;
    gl_PointSize = uSize * uPixelRatio * (0.4 + aRand.z) * (40.0 / max(0.5, -mv.z));
    gl_PointSize = min(gl_PointSize, 48.0);
  }
`;
const dustFrag = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  varying float vTw;
  varying float vHue;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(smoothstep(0.5, 0.0, d), 2.2) * vTw * uOpacity;
    vec3 col = mix(uColorA, uColorB, vHue);
    gl_FragColor = vec4(col * a * 2.0, a);
  }
`;

type DustProps = {
  count?: number;
  box?: [number, number, number];
  position?: [number, number, number];
  size?: number;
  rise?: number;
  colorA?: string;
  colorB?: string;
  opacity?: number;
  opacityRef?: { current: number };
};

export function GoldDust({
  count = 1500,
  box = [20, 12, 20],
  position = [0, 0, 0],
  size = 3,
  rise = 0.08,
  colorA = '#ffd38a',
  colorB = '#ffb3c6',
  opacity = 1,
  opacityRef,
}: DustProps) {
  const { geometry, uniforms } = useMemo(() => {
    const n = pcount(count, 80);
    const pos = new Float32Array(n * 3);
    const rnd = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      pos.set([(Math.random() - 0.5) * box[0], (Math.random() - 0.5) * box[1], (Math.random() - 0.5) * box[2]], i * 3);
      rnd.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));
    const u = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSize: { value: size },
      uBox: { value: new THREE.Vector3(...box) },
      uRise: { value: rise },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uOpacity: { value: opacity },
    };
    return { geometry: g, uniforms: u };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);
  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime;
    uniforms.uPixelRatio.value = s.gl.getPixelRatio();
    uniforms.uOpacity.value = opacityRef ? opacityRef.current : opacity;
  });
  return (
    <points geometry={geometry} position={position} frustumCulled={false}>
      <shaderMaterial
        vertexShader={dustVert}
        fragmentShader={dustFrag}
        uniforms={uniforms} onUpdate={keepUniforms(uniforms)}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ═══════════════════════ Pétales de roses en suspension ═══════════════════════ */

const petalVert = /* glsl */ `
  ${ROTATE}
  attribute vec3 aOffset;
  attribute vec4 aSeed;
  attribute vec3 aColor;
  attribute float aV;
  uniform float uTime;
  uniform vec3 uBox;
  uniform float uFall;
  uniform float uScale;
  varying vec3 vColor;
  varying float vV;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vFog;
  void main() {
    float t = uTime * (0.4 + aSeed.x * 0.6);
    vec3 axis = normalize(vec3(sin(aSeed.y * 6.28), cos(aSeed.z * 6.28), sin(aSeed.w * 6.28) + 0.2));
    mat3 R = rotAxis(axis, t * (0.6 + aSeed.w) + aSeed.y * 6.28);
    vec3 local = R * (position * uScale * (0.6 + aSeed.z * 0.7));
    vec3 n = R * normal;
    vec3 o = aOffset;
    o.y -= uTime * uFall * (0.5 + aSeed.x);
    o.x += sin(uTime * 0.5 + aSeed.y * 10.0) * 0.6 + uTime * 0.05;
    o.z += cos(uTime * 0.4 + aSeed.z * 10.0) * 0.5;
    o = mod(o + uBox * 0.5, uBox) - uBox * 0.5;
    vec4 world = modelMatrix * vec4(o + local, 1.0);
    vec4 mv = viewMatrix * world;
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
    vV = aV;
    vNormal = normalize(mat3(modelMatrix) * n);
    vView = normalize(cameraPosition - world.xyz);
    vFog = smoothstep(4.0, 40.0, -mv.z);
  }
`;
const petalFrag = /* glsl */ `
  uniform vec3 uLightDir;
  uniform vec3 uLightColor;
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vV;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vFog;
  void main() {
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    float diff = max(dot(n, uLightDir), 0.0);
    // diffusion à travers le pétale (translucidité)
    float trans = pow(max(dot(-n, uLightDir), 0.0), 1.5) * 0.6;
    float rim = pow(1.0 - abs(dot(n, vView)), 2.5);
    vec3 base = vColor * mix(0.45, 1.15, smoothstep(0.0, 1.0, vV));
    vec3 col = base * (0.28 + diff * 0.85 * uLightColor) + base * trans * vec3(1.0, 0.55, 0.5) + rim * base * 0.5;
    float spec = pow(max(dot(reflect(-uLightDir, n), vView), 0.0), 24.0) * 0.25;
    col += spec;
    gl_FragColor = vec4(col, uOpacity * (1.0 - vFog * 0.7));
  }
`;

type PetalProps = {
  count?: number;
  box?: [number, number, number];
  position?: [number, number, number];
  fall?: number;
  scale?: number;
  colors?: string[];
  opacityRef?: { current: number };
};

export function Petals({
  count = 300,
  box = [16, 10, 16],
  position = [0, 0, 0],
  fall = 0.15,
  scale = 0.16,
  colors = ['#9b0f24', '#c21f3a', '#e05a78', '#f2a0b4', '#7a0a1a'],
  opacityRef,
}: PetalProps) {
  const { geometry, uniforms } = useMemo(() => {
    const n = pcount(count, 30);
    const base = petalGeometry(3, 4, 0.5, 0.25);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('normal', base.getAttribute('normal'));
    g.setAttribute('aV', base.getAttribute('aV'));
    const off = new Float32Array(n * 3);
    const seed = new Float32Array(n * 4);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      off.set([(Math.random() - 0.5) * box[0], (Math.random() - 0.5) * box[1], (Math.random() - 0.5) * box[2]], i * 3);
      seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
      c.set(colors[Math.floor(Math.random() * colors.length)]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3));
    g.instanceCount = n;
    const u = {
      uTime: { value: 0 },
      uBox: { value: new THREE.Vector3(...box) },
      uFall: { value: fall },
      uScale: { value: scale },
      uLightDir: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() },
      uLightColor: { value: new THREE.Color('#ffe2c4') },
      uOpacity: { value: 1 },
    };
    return { geometry: g, uniforms: u };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);
  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime;
    if (opacityRef) uniforms.uOpacity.value = opacityRef.current;
  });
  return (
    <mesh geometry={geometry} position={position} frustumCulled={false}>
      <shaderMaterial
        vertexShader={petalVert}
        fragmentShader={petalFrag}
        uniforms={uniforms} onUpdate={keepUniforms(uniforms)}
        side={THREE.DoubleSide}
        transparent
      />
    </mesh>
  );
}

/* ═══════════════════════ Nébuleuse (fond cosmique) ═══════════════════════ */

const nebulaFrag = /* glsl */ `
  ${NOISE3D}
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float n = fbm(vec3(p * 1.6, uTime * 0.02));
    float n2 = fbm(vec3(p * 3.2 + 4.0, uTime * 0.03 + 2.0));
    float mask = smoothstep(1.0, 0.1, r) * smoothstep(-0.3, 0.6, n);
    vec3 col = mix(uColorA, uColorB, smoothstep(-0.4, 0.6, n2));
    col = mix(col, uColorC, smoothstep(0.35, 0.8, n * n2 + 0.3));
    float a = mask * (0.55 + 0.45 * n2) * uOpacity;
    gl_FragColor = vec4(col * a, a);
  }
`;
const quadVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export function Nebula({
  position = [0, 0, -60],
  scale = 80,
  colors = ['#1b2a6b', '#7a2457', '#e6a46a'],
  opacity = 0.6,
  rotation = 0,
}: {
  position?: [number, number, number];
  scale?: number;
  colors?: [string, string, string] | string[];
  opacity?: number;
  rotation?: number;
}) {
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(colors[0]) },
      uColorB: { value: new THREE.Color(colors[1]) },
      uColorC: { value: new THREE.Color(colors[2]) },
      uOpacity: { value: opacity },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const ref = useRef<THREE.Mesh>(null);
  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime;
    uniforms.uOpacity.value = opacity;
    if (ref.current) ref.current.quaternion.copy(s.camera.quaternion);
  });
  return (
    <mesh ref={ref} position={position} scale={scale} rotation-z={rotation} frustumCulled={false} renderOrder={-10}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        vertexShader={quadVert}
        fragmentShader={nebulaFrag}
        uniforms={uniforms} onUpdate={keepUniforms(uniforms)}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

/* ═══════════════════════ Nuages volumétriques (billboards) ═══════════════════════ */

const cloudVert = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec2 aScaleRot;
  attribute float aSeed;
  uniform float uTime;
  varying vec2 vUv;
  varying float vSeed;
  varying float vDepth;
  void main() {
    vUv = uv;
    vSeed = aSeed;
    vec3 center = aOffset + vec3(sin(uTime * 0.05 + aSeed * 6.0) * 0.6, 0.0, 0.0);
    vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
    float c = cos(aScaleRot.y + uTime * 0.01 * (aSeed - 0.5));
    float s = sin(aScaleRot.y + uTime * 0.01 * (aSeed - 0.5));
    vec2 q = mat2(c, -s, s, c) * position.xy * aScaleRot.x;
    mvCenter.xy += q;
    vDepth = -mvCenter.z;
    gl_Position = projectionMatrix * mvCenter;
  }
`;
const cloudFrag = /* glsl */ `
  ${NOISE3D}
  uniform vec3 uColor;
  uniform vec3 uShadow;
  uniform float uOpacity;
  uniform float uTime;
  uniform vec2 uNear;
  varying vec2 vUv;
  varying float vSeed;
  varying float vDepth;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float n = fbm3(vec3(p * 1.8 + vSeed * 13.0, uTime * 0.03 + vSeed));
    // bords plus nets (cumulus) plutôt qu'un voile uniforme
    float a = smoothstep(0.95, 0.4, r + n * 0.5);
    // fondu près de la caméra pour la traversée
    a *= smoothstep(uNear.x, uNear.y, vDepth);
    // dessus éclairé, dessous dans l'ombre, liseré lumineux sur le pourtour
    vec3 col = mix(uShadow, uColor, smoothstep(-0.5, 0.6, p.y * 0.6 + n + 0.25));
    col += uColor * smoothstep(0.55, 0.9, r + n * 0.5) * 0.18;
    gl_FragColor = vec4(col, a * uOpacity);
  }
`;

type CloudProps = {
  count?: number;
  /** zone [x, y, z] dans laquelle les nuages sont répartis */
  area?: [number, number, number];
  position?: [number, number, number];
  scale?: [number, number];
  color?: string;
  shadow?: string;
  opacityRef?: { current: number };
  /** distances [début, fin] du fondu près de la caméra */
  fadeNear?: [number, number];
};

export function Clouds({
  count = 120,
  area = [30, 6, 40],
  position = [0, 0, 0],
  scale = [4, 9],
  color = '#ffffff',
  shadow = '#9fb3d6',
  opacityRef,
  fadeNear = [0.4, 3],
}: CloudProps) {
  const { geometry, uniforms } = useMemo(() => {
    const n = pcount(count, 30);
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    const off = new Float32Array(n * 3);
    const sr = new Float32Array(n * 2);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      off.set([(Math.random() - 0.5) * area[0], (Math.random() - 0.5) * area[1], (Math.random() - 0.5) * area[2]], i * 3);
      sr.set([scale[0] + Math.random() * (scale[1] - scale[0]), Math.random() * Math.PI * 2], i * 2);
      seed[i] = Math.random();
    }
    g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 3));
    g.setAttribute('aScaleRot', new THREE.InstancedBufferAttribute(sr, 2));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
    g.instanceCount = n;
    const u = {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uShadow: { value: new THREE.Color(shadow) },
      uOpacity: { value: 1 },
      uNear: { value: new THREE.Vector2(fadeNear[0], fadeNear[1]) },
    };
    return { geometry: g, uniforms: u };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);
  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime;
    if (opacityRef) uniforms.uOpacity.value = opacityRef.current;
  });
  return (
    <mesh geometry={geometry} position={position} frustumCulled={false}>
      <shaderMaterial vertexShader={cloudVert} fragmentShader={cloudFrag} uniforms={uniforms} onUpdate={keepUniforms(uniforms)} transparent depthWrite={false} />
    </mesh>
  );
}

/* ═══════════════════════ Halo (billboard additif) ═══════════════════════ */

export function Glow({
  position = [0, 0, 0],
  scale = 1,
  color = '#ffd9a0',
  opacity = 1,
  opacityRef,
}: {
  position?: [number, number, number];
  scale?: number | [number, number, number];
  color?: string;
  opacity?: number;
  opacityRef?: { current: number };
}) {
  const mat = useRef<THREE.SpriteMaterial>(null);
  useFrame(() => {
    if (mat.current && opacityRef) mat.current.opacity = opacityRef.current;
  });
  const s: [number, number, number] = typeof scale === 'number' ? [scale, scale, scale] : scale;
  return (
    <sprite position={position} scale={s}>
      <spriteMaterial
        ref={mat}
        map={glowTexture()}
        color={color}
        transparent
        opacity={opacity}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </sprite>
  );
}

/* ═══════════════════════ Étincelles en explosion (burst) ═══════════════════════ */

const burstVert = /* glsl */ `
  ${HASH}
  attribute float aIndex;
  uniform float uTime;
  uniform float uStart;
  uniform float uPixelRatio;
  uniform float uSpeed;
  uniform float uSize;
  varying float vLife;
  varying float vHue;
  void main() {
    float t = uTime - uStart;
    vec3 r = hash31(aIndex + 1.0);
    vec3 dir = normalize(r * 2.0 - 1.0 + vec3(0.0, 0.25, 0.0));
    float speed = uSpeed * (0.3 + r.x * 0.9);
    float life = clamp(t / (1.6 + r.y * 1.6), 0.0, 1.0);
    vec3 p = position + dir * speed * (1.0 - exp(-t * 1.8)) + vec3(0.0, -0.35 * t * t, 0.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vLife = (t < 0.0) ? 1.0 : life;
    vHue = r.z;
    gl_PointSize = uSize * uPixelRatio * (1.0 - life) * (30.0 / max(0.5, -mv.z)) * (0.5 + r.z);
    if (t < 0.0) gl_PointSize = 0.0;
  }
`;
const burstFrag = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying float vLife;
  varying float vHue;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(smoothstep(0.5, 0.0, d), 2.0) * (1.0 - vLife);
    gl_FragColor = vec4(mix(uColorA, uColorB, vHue) * a * 2.5, a);
  }
`;

/** Gerbe d'étincelles déclenchée par `startRef.current` (temps horloge). */
export function SparkBurst({
  count = 600,
  position = [0, 0, 0],
  startRef,
  speed = 4,
  size = 6,
  colorA = '#ffd27a',
  colorB = '#ffffff',
}: {
  count?: number;
  position?: [number, number, number];
  startRef: { current: number };
  speed?: number;
  size?: number;
  colorA?: string;
  colorB?: string;
}) {
  const { geometry, uniforms } = useMemo(() => {
    const n = pcount(count, 60);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const idx = new Float32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setAttribute('aIndex', new THREE.BufferAttribute(idx, 1));
    const u = {
      uTime: { value: 0 },
      uStart: { value: -100 },
      uPixelRatio: { value: 1 },
      uSpeed: { value: speed },
      uSize: { value: size },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
    };
    return { geometry: g, uniforms: u };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);
  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime;
    uniforms.uStart.value = startRef.current;
    uniforms.uPixelRatio.value = s.gl.getPixelRatio();
  });
  return (
    <points geometry={geometry} position={position} frustumCulled={false}>
      <shaderMaterial
        vertexShader={burstVert}
        fragmentShader={burstFrag}
        uniforms={uniforms} onUpdate={keepUniforms(uniforms)}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

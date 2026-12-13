'use client';
/**
 * Scène 8 — « Les raisons pour lesquelles je t'aime »
 * Une constellation d'étoiles interactives. Chaque étoile touchée s'illumine
 * et révèle une déclaration. Quand toutes sont découvertes, elles se
 * déplacent pour former un immense cœur lumineux.
 */
import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus, fitDistance } from '@/components/canvas/sceneUtils';
import { activeSection, clamp01, easeInOutCubic } from '@/lib/timeline';
import { heartPoint } from '@/lib/three/geometries';
import { pcount } from '@/lib/quality';
import { Starfield } from '@/components/three/Starfield';
import { Nebula, GoldDust } from '@/components/three/Particles';
import { useStore, store } from '@/lib/store';
import { audio } from '@/lib/audio';
import { experienceConfig as cfg } from '@/config/experience.config';
import { keepUniforms } from '@/lib/three/uniforms';

const starVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const starFrag = /* glsl */ `
  uniform float uTime;
  uniform float uLit;
  uniform float uHover;
  uniform float uSeed;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    float a = atan(p.y, p.x);
    float core = exp(-r * 9.0) * 2.5;
    float halo = exp(-r * 3.2) * (0.35 + 0.65 * uLit);
    float spikes = pow(max(0.0, cos(a * 2.0)), 60.0) + pow(max(0.0, cos(a * 2.0 + 1.5708)), 60.0);
    spikes *= smoothstep(1.0, 0.0, r) * (0.4 + uLit * 1.2);
    float spikes2 = pow(max(0.0, cos(a * 4.0 + 0.785)), 120.0) * smoothstep(0.6, 0.0, r) * 0.6;
    float twinkle = 0.85 + 0.15 * sin(uTime * 3.0 + uSeed * 10.0);
    float pulse = 1.0 + uHover * 0.35 + (1.0 - uLit) * 0.2 * sin(uTime * 2.2 + uSeed * 5.0);
    float v = (core + halo + spikes + spikes2) * twinkle * pulse;
    vec3 col = mix(uColor, vec3(1.0, 0.95, 0.85), clamp(core, 0.0, 1.0));
    gl_FragColor = vec4(col * v, clamp(v, 0.0, 1.0));
  }
`;

const heartVert = /* glsl */ `
  attribute vec3 aTarget;
  attribute vec4 aRand;
  uniform float uForm;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vAlpha;
  void main() {
    float d = aRand.x * 0.35;
    float f = clamp((uForm - d) / 0.65, 0.0, 1.0);
    f = f * f * (3.0 - 2.0 * f);
    vec3 p = mix(position, aTarget, f);
    p += vec3(sin(uTime * 0.7 + aRand.y * 20.0), cos(uTime * 0.6 + aRand.z * 20.0), 0.0) * 0.04 * f;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float beat = 1.0 + 0.25 * pow(max(0.0, sin(uTime * 2.4)), 12.0) * f;
    vAlpha = (0.25 + 0.75 * f) * (0.6 + 0.4 * sin(uTime * 3.0 + aRand.w * 30.0));
    gl_PointSize = (1.0 + aRand.w * 2.2) * uPixelRatio * beat * (18.0 / max(0.5, -mv.z));
  }
`;
const heartFrag = /* glsl */ `
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(smoothstep(0.5, 0.0, d), 2.0) * vAlpha * uOpacity;
    gl_FragColor = vec4(vec3(1.0, 0.5, 0.62) * a * 2.4, a);
  }
`;

export function ReasonsScene() {
  const group = useRef<THREE.Group>(null);
  const stars = useRef<(THREE.Group | null)[]>([]);
  const lines = useRef<THREE.LineSegments>(null);
  const formStart = useRef(-1);
  const hovered = useRef(-1);
  const reasons = cfg.reasons;
  const n = reasons.length;
  const findReason = useStore((s) => s.findReason);

  /* positions initiales (constellation) et cibles (cœur) ; sur téléphone
     vertical, la constellation s'étire en hauteur plutôt qu'en largeur */
  const viewSize = useThree((st) => st.size);
  const tall = viewSize.width / Math.max(1, viewSize.height) < 0.8;
  const layout = useMemo(() => {
    const rnd = (i: number) => {
      const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
      return x - Math.floor(x);
    };
    return reasons.map((_, i) => {
      const a = (i / n) * Math.PI * 2 + 0.4;
      const r = 2.6 + rnd(i) * 1.6;
      const sx = tall ? 0.62 : 1.25;
      const sy = tall ? 1.3 : 0.85;
      const start = new THREE.Vector3(Math.cos(a) * r * sx, Math.sin(a) * r * sy + 0.4, -rnd(i + 3) * 3);
      const h = heartPoint((i / n) * Math.PI * 2 + 0.0001);
      const target = new THREE.Vector3(h.x * 3.6, h.y * 3.6 - 1.2, 0);
      return { start, target };
    });
  }, [reasons, n, tall]);

  const starU = useMemo(
    () =>
      reasons.map((_, i) => ({
        uTime: { value: 0 },
        uLit: { value: 0 },
        uHover: { value: 0 },
        uSeed: { value: i * 1.7 },
        uColor: { value: new THREE.Color(i % 2 ? '#ffc6d6' : '#ffd99a') },
      })),
    [reasons],
  );

  const heartParticles = useMemo(() => {
    const count = pcount(5000, 1200);
    const pos = new Float32Array(count * 3);
    const target = new Float32Array(count * 3);
    const rand = new Float32Array(count * 4);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      pos.set([(Math.random() - 0.5) * 30, (Math.random() - 0.5) * 18, -Math.random() * 14 - 2], i * 3);
      const t = Math.random() * Math.PI * 2;
      heartPoint(t, v);
      const fill = Math.random() < 0.35 ? Math.sqrt(Math.random()) : 1;
      const jitter = (Math.random() - 0.5) * 0.12;
      target.set([v.x * 3.6 * fill + jitter, (v.y * 3.6 - 1.2) * fill + (1 - fill) * 0.8 + jitter, (Math.random() - 0.5) * 0.4], i * 3);
      rand.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aTarget', new THREE.BufferAttribute(target, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
    return { geometry: g, uniforms: { uForm: { value: 0 }, uTime: { value: 0 }, uPixelRatio: { value: 1.5 }, uOpacity: { value: 0.4 } } };
  }, []);

  const lineGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
    return g;
  }, [n]);

  const tmpV = useMemo(() => new THREE.Vector3(), []);

  useSceneFrame('reasons', group, (t, { camera, clock, scene }) => {
    applyAtmosphere(scene, '#02020a', 0);
    ambience.bloom = 1.4;
    const time = clock.elapsedTime;
    const st = store();
    const found = st.reasonsFound;
    const complete = found.length >= n;
    if (complete && formStart.current < 0) {
      formStart.current = time + 1.2;
      window.setTimeout(() => {
        if (store().reasonsFound.length >= n) {
          store().set({ reasonsComplete: true });
          audio.shimmer(1.4, 3.5);
        }
      }, 2200);
    }
    if (!complete) formStart.current = -1;
    const form = formStart.current > 0 ? easeInOutCubic(clamp01((time - formStart.current) / 3.2)) : 0;

    layout.forEach((L, i) => {
      const g = stars.current[i];
      if (!g) return;
      const lit = found.includes(i) ? 1 : 0;
      const u = starU[i];
      u.uTime.value = time;
      u.uLit.value += (lit - u.uLit.value) * 0.08;
      u.uHover.value += ((hovered.current === i ? 1 : 0) - u.uHover.value) * 0.15;
      tmpV.lerpVectors(L.start, L.target, form);
      g.position.set(tmpV.x + Math.sin(time * 0.4 + i) * 0.05 * (1 - form), tmpV.y + Math.cos(time * 0.5 + i) * 0.05 * (1 - form), tmpV.z);
      g.scale.setScalar(1.6 + u.uLit.value * 0.6 + u.uHover.value * 0.4 - form * 0.6);
      g.quaternion.copy(camera.quaternion);
    });

    // lignes reliant les étoiles découvertes (ordre de découverte)
    const pos = lineGeo.getAttribute('position') as THREE.BufferAttribute;
    let k = 0;
    const order = form > 0 ? Array.from({ length: n }, (_, i) => i) : found;
    for (let i = 0; i < order.length - (form > 0 ? 0 : 1); i++) {
      const a = stars.current[order[i]];
      const b = stars.current[order[(i + 1) % order.length]];
      if (!a || !b) continue;
      pos.setXYZ(k++, a.position.x, a.position.y, a.position.z);
      pos.setXYZ(k++, b.position.x, b.position.y, b.position.z);
    }
    for (let i = k; i < pos.count; i++) pos.setXYZ(i, 0, 0, 0);
    pos.needsUpdate = true;
    lineGeo.setDrawRange(0, k);

    heartParticles.uniforms.uForm.value = form;
    heartParticles.uniforms.uTime.value = time;
    heartParticles.uniforms.uOpacity.value = 0.35 + form * 0.65;

    const e = easeInOutCubic(t);
    // toutes les étoiles (puis tout le cœur) restent dans l'écran
    const fitStars = tall ? fitDistance(camera, 6.8, 12.4, 50) : fitDistance(camera, 12.2, 9, 50);
    const fitHeart = fitDistance(camera, 8.4, 9.4, 50);
    const dist = Math.max(11.5 - e * 1.5 + form * 1.2, THREE.MathUtils.lerp(fitStars, fitHeart, form));
    setCamera(camera, [Math.sin(e * 0.6 - 0.3) * (tall ? 0.8 : 2), 0.3 + e * 0.3 - form * 0.6, dist], [0, 0.2 - form * 0.6, 0], 50, 0.5);
    focus.bokeh = 0;
  });

  // curseur sur les étoiles
  useFrame(() => {
    if (hovered.current >= 0) document.body.style.cursor = 'pointer';
  });

  return (
    <group ref={group}>
      <Starfield count={7000} radius={90} depth={80} size={1.2} />
      <Nebula position={[10, 4, -70]} scale={120} colors={['#101a55', '#5d1a4e', '#e88aa8']} opacity={0.45} />
      <Nebula position={[-30, -10, -60]} scale={90} colors={['#08143f', '#2d1a66', '#8ab0ff']} opacity={0.3} rotation={1} />
      <GoldDust count={500} box={[20, 12, 10]} size={1.6} colorA="#ffffff" colorB="#ffd1e0" />

      <points geometry={heartParticles.geometry} frustumCulled={false}>
        <shaderMaterial
          vertexShader={heartVert}
          fragmentShader={heartFrag}
          uniforms={heartParticles.uniforms} onUpdate={keepUniforms(heartParticles.uniforms)}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      <lineSegments ref={lines} geometry={lineGeo} frustumCulled={false}>
        <lineBasicMaterial color="#ffd9a8" transparent opacity={0.45} blending={THREE.AdditiveBlending} depthWrite={false} />
      </lineSegments>

      {layout.map((L, i) => (
        <group
          key={i}
          ref={(el) => {
            stars.current[i] = el;
          }}
          position={L.start}
        >
          <mesh>
            <planeGeometry args={[1, 1]} />
            <shaderMaterial
              vertexShader={starVert}
              fragmentShader={starFrag}
              uniforms={starU[i]} onUpdate={keepUniforms(starU[i])}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
          {/* zone de contact élargie (doigt) */}
          <mesh
            onClick={(e) => {
              if (activeSection() !== 'reasons') return;
              e.stopPropagation();
              audio.chime(i);
              findReason(i);
            }}
            onPointerOver={(e) => {
              if (activeSection() !== 'reasons') return;
              e.stopPropagation();
              hovered.current = i;
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              hovered.current = -1;
              document.body.style.cursor = '';
            }}
          >
            <circleGeometry args={[0.55, 16]} />
            <meshBasicMaterial colorWrite={false} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

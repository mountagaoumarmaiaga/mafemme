'use client';
/**
 * Effets de fête entièrement calculés sur GPU :
 * feux d'artifice (gerbes + traînées), confettis 3D, ballons, cœurs.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { HASH, ROTATE } from '@/lib/three/glsl';
import { heartGeometry } from '@/lib/three/geometries';
import { pcount, qualityRef } from '@/lib/quality';
import { audio } from '@/lib/audio';
import { keepUniforms } from '@/lib/three/uniforms';

/* ═══════════════════════ Feux d'artifice ═══════════════════════ */

const BURSTS = 8;

const fwVert = /* glsl */ `
  ${HASH}
  attribute vec3 aDir;
  attribute vec3 aInfo; // x: burst index, y: trail offset, z: random
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec3 uPos[${BURSTS}];
  uniform float uStart[${BURSTS}];
  uniform vec3 uColor[${BURSTS}];
  uniform float uScale[${BURSTS}];
  uniform float uSize;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    int b = int(aInfo.x);
    float t = uTime - uStart[b] - aInfo.y;
    float life = 2.8 + aInfo.z * 0.8;
    vec3 p = uPos[b];
    float alive = step(0.0, t) * step(t, life);
    float sp = uScale[b] * (0.75 + 0.25 * aInfo.z);
    p += aDir * sp * (1.0 - exp(-t * 2.4));
    p.y -= 0.22 * t * t;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float fade = 1.0 - smoothstep(0.0, life, t);
    float flicker = 0.7 + 0.3 * sin(uTime * 40.0 + aInfo.z * 100.0);
    float trail = 1.0 - aInfo.y * 9.0;
    vAlpha = alive * fade * flicker * trail;
    vColor = mix(vec3(1.0, 0.95, 0.85), uColor[b], smoothstep(0.0, 0.35, t));
    gl_PointSize = uSize * uPixelRatio * (0.6 + fade) * trail * (60.0 / max(1.0, -mv.z)) * alive;
  }
`;
const fwFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(smoothstep(0.5, 0.0, d), 1.8) * vAlpha;
    gl_FragColor = vec4(vColor * a * 3.0, a);
  }
`;

const FW_COLORS = ['#ffd27a', '#ff8fb1', '#fff3d6', '#ff4d6d', '#ffc46b', '#f7b2ff', '#9fd6ff', '#ffe9a8'];

type FireworksProps = {
  /** Renvoie vrai lorsque les feux doivent être tirés */
  active: () => boolean;
  /** Zone de tir [x, y, z] autour de `center` */
  center?: [number, number, number];
  spread?: [number, number, number];
  scale?: number;
  /** Intervalle moyen entre deux bouquets (s) */
  interval?: number;
  sound?: boolean;
};

export function Fireworks({ active, center = [0, 6, -20], spread = [24, 6, 6], scale = 4, interval = 0.9, sound = true }: FireworksProps) {
  const next = useRef(0);
  const cursor = useRef(0);
  const { geometry, uniforms } = useMemo(() => {
    const perBurst = pcount(260, 60);
    const trails = qualityRef.settings.particles > 0.5 ? 3 : 2;
    const n = perBurst * BURSTS * trails;
    const dir = new Float32Array(n * 3);
    const info = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    let k = 0;
    for (let b = 0; b < BURSTS; b++) {
      for (let i = 0; i < perBurst; i++) {
        v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
        const r = Math.random();
        for (let tr = 0; tr < trails; tr++) {
          dir.set([v.x, v.y, v.z], k * 3);
          info.set([b, tr * 0.035, r], k * 3);
          k++;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
    const u = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSize: { value: 5 },
      uPos: { value: Array.from({ length: BURSTS }, () => new THREE.Vector3()) },
      uStart: { value: Array.from({ length: BURSTS }, () => -100) },
      uColor: { value: Array.from({ length: BURSTS }, () => new THREE.Color()) },
      uScale: { value: Array.from({ length: BURSTS }, () => scale) },
    };
    return { geometry: g, uniforms: u };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((s) => {
    const t = s.clock.elapsedTime;
    uniforms.uTime.value = t;
    uniforms.uPixelRatio.value = s.gl.getPixelRatio();
    if (active() && t > next.current) {
      const b = cursor.current++ % BURSTS;
      uniforms.uPos.value[b].set(
        center[0] + (Math.random() - 0.5) * spread[0],
        center[1] + (Math.random() - 0.5) * spread[1],
        center[2] + (Math.random() - 0.5) * spread[2],
      );
      uniforms.uStart.value[b] = t;
      uniforms.uColor.value[b].set(FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)]);
      uniforms.uScale.value[b] = scale * (0.7 + Math.random() * 0.6);
      next.current = t + interval * (0.5 + Math.random());
      if (sound) audio.firework(0.05, 0.6 + Math.random() * 0.4);
    }
  });

  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        vertexShader={fwVert}
        fragmentShader={fwFrag}
        uniforms={uniforms} onUpdate={keepUniforms(uniforms)}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ═══════════════════════ Confettis ═══════════════════════ */

const confVert = /* glsl */ `
  ${ROTATE}
  ${HASH}
  attribute vec3 aVel;
  attribute vec4 aSpin;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uStart;
  varying vec3 vColor;
  varying float vShine;
  varying float vAlpha;
  void main() {
    float t = max(0.0, uTime - uStart);
    float k = 1.6;
    float e = (1.0 - exp(-k * t)) / k;
    vec3 p = aVel * e;
    p.y -= 1.1 * (t - e);
    p.x += sin(t * (2.0 + aSpin.w * 3.0) + aSpin.w * 20.0) * 0.25 * min(t, 1.0);
    mat3 R = rotAxis(aSpin.xyz, t * (4.0 + aSpin.w * 8.0));
    vec3 local = R * position;
    vec3 n = R * vec3(0.0, 0.0, 1.0);
    vec4 world = modelMatrix * vec4(p + local, 1.0);
    gl_Position = projectionMatrix * viewMatrix * world;
    vec3 view = normalize(cameraPosition - world.xyz);
    vShine = pow(abs(dot(n, view)), 3.0);
    vColor = aColor;
    vAlpha = (uTime < uStart) ? 0.0 : 1.0 - smoothstep(6.0, 9.0, t);
  }
`;
const confFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vShine;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.01) discard;
    vec3 col = vColor * (0.45 + 0.9 * vShine) + vShine * 0.35;
    gl_FragColor = vec4(col, vAlpha);
  }
`;

const CONFETTI = ['#e8c07a', '#f6d79a', '#ff9db5', '#ffffff', '#c41e3a', '#ffd1dc', '#d4af37'];

export function Confetti({
  startRef,
  count = 1400,
  position = [0, 0, 0],
  power = 6,
}: {
  startRef: { current: number };
  count?: number;
  position?: [number, number, number];
  power?: number;
}) {
  const { geometry, uniforms } = useMemo(() => {
    const n = pcount(count, 120);
    const base = new THREE.PlaneGeometry(0.07, 0.12);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    const vel = new Float32Array(n * 3);
    const spin = new Float32Array(n * 4);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.6 + Math.random() * 0.9;
      const out = Math.random();
      v.set(Math.cos(a) * out, up, Math.sin(a) * out).normalize().multiplyScalar(power * (0.4 + Math.random() * 0.8));
      vel.set([v.x, v.y, v.z], i * 3);
      v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      spin.set([v.x, v.y, v.z, Math.random()], i * 4);
      c.set(CONFETTI[Math.floor(Math.random() * CONFETTI.length)]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('aVel', new THREE.InstancedBufferAttribute(vel, 3));
    g.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spin, 4));
    g.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3));
    g.instanceCount = n;
    return { geometry: g, uniforms: { uTime: { value: 0 }, uStart: { value: 1e9 } } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime;
    uniforms.uStart.value = startRef.current;
  });
  return (
    <mesh geometry={geometry} position={position} frustumCulled={false}>
      <shaderMaterial vertexShader={confVert} fragmentShader={confFrag} uniforms={uniforms} onUpdate={keepUniforms(uniforms)} side={THREE.DoubleSide} transparent />
    </mesh>
  );
}

/* ═══════════════════════ Ballons ═══════════════════════ */

const BALLOON_COLORS = ['#c41e3a', '#f2a0b4', '#e8c07a', '#fff4e6', '#9b0f24', '#f7c6d0', '#d4af37'];

export function Balloons({ startRef, count = 14, radius = 3.2 }: { startRef: { current: number }; count?: number; radius?: number }) {
  const group = useRef<THREE.Group>(null);
  const data = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const r = radius * (0.7 + Math.random() * 0.6);
        return {
          x: Math.cos(a) * r,
          z: Math.sin(a) * r,
          speed: 0.5 + Math.random() * 0.45,
          delay: Math.random() * 1.6,
          phase: Math.random() * 10,
          color: BALLOON_COLORS[i % BALLOON_COLORS.length],
          scale: 0.32 + Math.random() * 0.12,
        };
      }),
    [count, radius],
  );
  const materials = useMemo(
    () =>
      data.map(
        (d) =>
          new THREE.MeshPhysicalMaterial({
            color: d.color,
            roughness: 0.18,
            metalness: d.color === '#e8c07a' || d.color === '#d4af37' ? 0.7 : 0,
            clearcoat: 1,
            clearcoatRoughness: 0.08,
            sheen: 0.4,
            sheenColor: new THREE.Color('#ffffff'),
          }),
      ),
    [data],
  );
  const balloonGeo = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const a = t * Math.PI;
      // forme de ballon : plus large en haut, pincée en bas
      const r = Math.sin(a) * (0.85 + 0.15 * Math.cos(a)) * (1 - 0.25 * Math.pow(1 - t, 3));
      pts.push(new THREE.Vector2(Math.max(0.0001, r), -Math.cos(a) * 1.15));
    }
    return new THREE.LatheGeometry(pts, 32);
  }, []);
  const strings = useMemo(() => {
    const pts = Array.from({ length: 12 }, (_, i) => new THREE.Vector3(Math.sin(i * 0.9) * 0.05, -1.15 - i * 0.18, 0));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: '#f3e2c0', transparent: true, opacity: 0.6 });
    return data.map(() => new THREE.Line(geo, mat));
  }, [data]);

  useFrame((s) => {
    const g = group.current;
    if (!g) return;
    const t = s.clock.elapsedTime - startRef.current;
    g.visible = t > 0;
    if (t <= 0) return;
    g.children.forEach((child, i) => {
      const d = data[i];
      const tt = Math.max(0, t - d.delay);
      child.position.set(d.x + Math.sin(tt * 0.8 + d.phase) * 0.25, -2.5 + tt * d.speed, d.z + Math.cos(tt * 0.7 + d.phase) * 0.25);
      child.rotation.z = Math.sin(tt * 1.1 + d.phase) * 0.12;
      child.visible = tt > 0 && tt < 30;
    });
  });

  return (
    <group ref={group} visible={false}>
      {data.map((d, i) => (
        <group key={i} scale={d.scale}>
          <mesh geometry={balloonGeo} material={materials[i]} />
          <mesh position={[0, -1.17, 0]} material={materials[i]}>
            <coneGeometry args={[0.08, 0.1, 12]} />
          </mesh>
          <primitive object={strings[i]} />
        </group>
      ))}
    </group>
  );
}

/* ═══════════════════════ Cœurs flottants ═══════════════════════ */

export function FloatingHearts({
  startRef,
  count = 24,
  area = [7, 7],
  base = -2,
}: {
  startRef: { current: number };
  count?: number;
  area?: [number, number];
  base?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => {
    const g = heartGeometry(0.5, 0.14, 0.06);
    g.rotateZ(Math.PI);
    return g;
  }, []);
  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#d81b45',
        roughness: 0.2,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        emissive: new THREE.Color('#5a0010'),
        emissiveIntensity: 0.6,
      }),
    [],
  );
  const data = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: (Math.random() - 0.5) * area[0],
        z: (Math.random() - 0.5) * area[1],
        speed: 0.35 + Math.random() * 0.5,
        delay: Math.random() * 3,
        phase: Math.random() * 10,
        scale: 0.25 + Math.random() * 0.35,
      })),
    [count, area],
  );
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  useFrame((s) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = s.clock.elapsedTime - startRef.current;
    mesh.visible = t > 0;
    if (t <= 0) return;
    data.forEach((d, i) => {
      const tt = Math.max(0, t - d.delay);
      const life = (tt * d.speed) % 9;
      p.set(d.x + Math.sin(tt + d.phase) * 0.3, base + life, d.z);
      e.set(0, tt * 1.2 + d.phase, Math.sin(tt * 1.5) * 0.2);
      q.setFromEuler(e);
      const k = tt > 0 ? Math.min(1, life * 2) * (1 - Math.max(0, life - 7.5) / 1.5) : 0;
      sc.setScalar(d.scale * k);
      m.compose(p, q, sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geometry, material, count]} frustumCulled={false} visible={false} />;
}

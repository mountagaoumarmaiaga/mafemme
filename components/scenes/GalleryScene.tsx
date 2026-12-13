'use client';
/**
 * Scène 5 — « Le musée de nos souvenirs »
 * Une galerie romantique en 3D : cadres dorés suspendus par des fils d'or,
 * éclairage individuel (cônes de lumière + flaques au sol), sol réfléchissant,
 * colonnade, pétales flottants. La caméra voyage d'un souvenir à l'autre
 * comme dans un film. Un clic sur un cadre agrandit la photographie.
 */
import { useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Text, MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus, fitDistanceFor, portraitLift } from '@/components/canvas/sceneUtils';
import { activeSection, smoothstep } from '@/lib/timeline';
import { PhotoFrame, frameSize } from '@/components/three/PhotoFrame';
import { Petals, GoldDust } from '@/components/three/Particles';
import { getPhoto, FONT_SERIF_ITALIC, FONT_SANS } from '@/lib/assets';
import { brushedGoldMaterial, goldMaterial } from '@/lib/three/materials';
import { qualityRef } from '@/lib/quality';
import { useStore } from '@/lib/store';
import { experienceConfig as cfg } from '@/config/experience.config';
import { keepUniforms } from '@/lib/three/uniforms';

export const GALLERY_SPACING = 6.5;
const FRAME_Y = 1.85;

/** Instant local (0..1) où la caméra s'arrête devant le cadre i */
export function galleryStationTime(i: number, n: number) {
  const a = 0.1,
    b = 0.95;
  return n <= 1 ? (a + b) / 2 : a + (i / (n - 1)) * (b - a);
}

function layout(n: number) {
  return Array.from({ length: n }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const frame = new THREE.Vector3(side * 1.9, FRAME_Y, -i * GALLERY_SPACING);
    const cam = new THREE.Vector3(side * 0.15, 1.7, frame.z + 3.3);
    const rotY = Math.atan2(cam.x - frame.x, cam.z - frame.z);
    return { frame, cam, rotY, side };
  });
}

const coneVert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const coneFrag = /* glsl */ `
  uniform float uIntensity;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 v = normalize(cameraPosition - vPosW);
    float edge = pow(abs(dot(normalize(vNormalW), v)), 1.5);
    float fall = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
    float dust = 0.85 + 0.15 * sin(vUv.y * 40.0 + uTime * 0.8 + vUv.x * 30.0);
    float a = edge * fall * dust * 0.16 * uIntensity;
    gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a, a);
  }
`;
const poolFrag = /* glsl */ `
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.0, r) * 0.35 * uIntensity;
    gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * a, a);
  }
`;

function wallTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2a0a12';
  ctx.fillRect(0, 0, 512, 512);
  // panneaux moulurés
  ctx.strokeStyle = 'rgba(200,150,80,0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 40, 432, 432);
  ctx.strokeStyle = 'rgba(200,150,80,0.18)';
  ctx.strokeRect(60, 60, 392, 392);
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function GalleryScene() {
  const group = useRef<THREE.Group>(null);
  const frames = useRef<(THREE.Group | null)[]>([]);
  const spot = useRef<THREE.SpotLight>(null);
  const spotTarget = useMemo(() => new THREE.Object3D(), []);
  const setStore = useStore((s) => s.set);
  const items = cfg.gallery;
  const n = items.length;
  const slots = useMemo(() => layout(n), [n]);
  const photos = items.map((it, i) => getPhoto(it.src, `Souvenir ${i + 1}`, it.caption));
  const hallLength = (n - 1) * GALLERY_SPACING + 20;

  const coneU = useMemo(() => slots.map(() => ({ uIntensity: { value: 1 }, uTime: { value: 0 } })), [slots]);
  // stations de caméra : assez loin pour que chaque cadre tienne entier à
  // l'écran (sur téléphone vertical, on recule dans l'axe du regard)
  const viewSize = useThree((st) => st.size);
  const aspect = viewSize.width / Math.max(1, viewSize.height);
  const stations = useMemo(
    () =>
      slots.map((s, i) => {
        const fs = frameSize(photos[i], 2.1, 2.8, 0.15, 0.12);
        const base = s.cam.distanceTo(s.frame);
        const d = Math.max(base, fitDistanceFor(aspect, fs.w * 1.2, fs.h * 1.22, 46));
        return s.frame.clone().add(s.cam.clone().sub(s.frame).normalize().multiplyScalar(d));
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slots, aspect, photos.map((p) => p.aspect).join()],
  );
  const curve = useMemo(() => {
    const pts = [new THREE.Vector3(0, 2.2, 9), ...stations];
    pts.push(new THREE.Vector3(0, 1.8, slots[n - 1].frame.z - 6));
    return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  }, [stations, slots, n]);
  const wall = useMemo(() => wallTexture(), []);

  const tmp = useMemo(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3() }), []);

  useSceneFrame('gallery', group, (t, { camera, clock, scene }) => {
    applyAtmosphere(scene, '#07040a', 0.035, '#07040a');
    ambience.bloom = 0.9;
    const time = clock.elapsedTime;

    // index flottant de station, avec temps d'arrêt devant chaque cadre
    const first = galleryStationTime(0, n);
    const last = galleryStationTime(n - 1, n);
    let u: number; // paramètre sur la courbe (0 = entrée, 1..n = cadres)
    let lookIdx: number;
    if (t < first) {
      const k = smoothstep(0, first, t);
      u = k;
      lookIdx = 0;
    } else if (t > last) {
      const k = smoothstep(last, 1, t);
      u = n + k * 0.6;
      lookIdx = n - 1 + k;
    } else {
      const s = ((t - first) / (last - first)) * (n - 1);
      const i0 = Math.floor(s);
      const f = s - i0;
      const fe = smoothstep(0.3, 0.7, f);
      u = 1 + i0 + fe;
      lookIdx = i0 + fe;
    }
    // getPoint (et non getPointAt) : u = 1..n tombe exactement sur chaque
    // station, donc à la bonne distance du cadre regardé
    curve.getPoint(Math.min(1, u / (n + 1)), tmp.pos);
    const li = Math.max(0, Math.min(n - 1, Math.floor(lookIdx)));
    const lf = Math.min(1, lookIdx - li);
    tmp.a.copy(slots[li].frame);
    tmp.b.copy(slots[Math.min(n - 1, li + 1)].frame);
    tmp.look.lerpVectors(tmp.a, tmp.b, lf);
    if (t < first) tmp.look.lerp(new THREE.Vector3(0, 1.9, -4), 1 - smoothstep(0, first, t));
    if (lookIdx > n - 1) tmp.look.z -= (lookIdx - (n - 1)) * 6;
    // sur téléphone, le cadre remonte un peu pour laisser la légende en bas
    const lift = portraitLift(camera, tmp.pos.distanceTo(tmp.look), 46, 0.08);
    tmp.pos.y -= lift;
    tmp.look.y -= lift;
    setCamera(camera, tmp.pos, tmp.look, 46, 0.18);
    focus.target.copy(tmp.look);
    focus.bokeh = 3.5;

    // projecteur qui suit le souvenir regardé
    const cur = Math.round(Math.max(0, Math.min(n - 1, lookIdx)));
    if (spot.current) {
      const f = slots[cur].frame;
      spot.current.position.lerp(tmp.a.set(f.x * 0.4, 5.6, f.z + 2.4), 0.08);
      spotTarget.position.lerp(f, 0.08);
      spotTarget.updateMatrixWorld();
    }
    // balancement subtil des cadres
    frames.current.forEach((g, i) => {
      if (!g) return;
      g.rotation.y = slots[i].rotY + Math.sin(time * 0.4 + i) * 0.025;
      g.rotation.z = Math.sin(time * 0.6 + i * 2) * 0.008;
    });
    coneU.forEach((c, i) => {
      c.uTime.value = time;
      c.uIntensity.value = 0.6 + 0.4 * (1 - Math.min(1, Math.abs(lookIdx - i)));
    });
  });

  const reflections = qualityRef.settings.reflections;

  return (
    <group ref={group}>
      {/* sol */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -hallLength / 2 + 10]}>
        <planeGeometry args={[14, hallLength + 20]} />
        {reflections ? (
          <MeshReflectorMaterial
            resolution={qualityRef.settings.reflectRes}
            mixBlur={0.9}
            mixStrength={1.6}
            blur={[200, 60]}
            roughness={0.7}
            depthScale={0.8}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.2}
            color="#120a0c"
            metalness={0.6}
            mirror={0.7}
          />
        ) : (
          <meshStandardMaterial color="#120a0c" roughness={0.25} metalness={0.5} />
        )}
      </mesh>
      {/* murs de velours */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 6.5, 4, -hallLength / 2 + 10]} rotation={[0, -s * Math.PI / 2, 0]}>
          <planeGeometry args={[hallLength + 20, 8]} />
          <meshStandardMaterial map={wall} map-repeat={[(hallLength + 20) / 4, 2]} roughness={0.9} color="#a06070" />
        </mesh>
      ))}
      {/* plafond */}
      <mesh position={[0, 7.5, -hallLength / 2 + 10]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[14, hallLength + 20]} />
        <meshStandardMaterial color="#0a0508" roughness={1} />
      </mesh>
      {/* colonnade */}
      {Array.from({ length: Math.ceil(hallLength / 6) + 1 }, (_, i) => (
        <group key={i} position={[0, 0, 8 - i * 6]}>
          {[-1, 1].map((s) => (
            <group key={s} position={[s * 5.2, 0, 0]}>
              <mesh position={[0, 3.6, 0]}>
                <cylinderGeometry args={[0.28, 0.32, 7.2, 24]} />
                <meshStandardMaterial color="#2b1d1f" roughness={0.35} metalness={0.2} />
              </mesh>
              <mesh position={[0, 7.1, 0]} material={brushedGoldMaterial()}>
                <boxGeometry args={[0.8, 0.22, 0.8]} />
              </mesh>
              <mesh position={[0, 0.12, 0]} material={brushedGoldMaterial()}>
                <boxGeometry args={[0.78, 0.24, 0.78]} />
              </mesh>
            </group>
          ))}
        </group>
      ))}

      <hemisphereLight args={['#ffe0c8', '#1a0a10', 0.25]} />
      <ambientLight intensity={0.08} />
      <spotLight ref={spot} position={[0, 5.6, 4]} target={spotTarget} angle={0.38} penumbra={0.7} intensity={90} distance={18} color="#ffe2b8" />
      <primitive object={spotTarget} />
      <pointLight position={[0, 4, 4]} intensity={6} color="#ff9fb4" distance={14} />

      <Petals count={220} box={[10, 6, hallLength]} position={[0, 3, -hallLength / 2 + 8]} fall={0.06} scale={0.12} />
      <GoldDust count={900} box={[10, 6, hallLength]} position={[0, 3, -hallLength / 2 + 8]} size={1.8} />

      {slots.map((s, i) => {
        const size = frameSize(photos[i], 2.1, 2.8, 0.15, 0.12);
        return (
          <group key={i}>
            <group
              ref={(el) => {
                frames.current[i] = el;
              }}
              position={s.frame}
              rotation={[0, s.rotY, 0]}
            >
              {/* fils de suspension */}
              {[-1, 1].map((k) => (
                <mesh key={k} position={[k * size.w * 0.32, size.h / 2 + (7.5 - FRAME_Y - size.h / 2) / 2, -0.02]} material={goldMaterial()}>
                  <cylinderGeometry args={[0.006, 0.006, 7.5 - FRAME_Y - size.h / 2, 6]} />
                </mesh>
              ))}
              <PhotoFrame photo={photos[i]} height={2.1} maxWidth={2.8} border={0.15} mat={0.12} onClick={() => activeSection() === 'gallery' && setStore({ lightbox: i })} />
              {/* plaque de laiton */}
              <group position={[0, -size.h / 2 - 0.32, 0.02]}>
                <mesh material={brushedGoldMaterial()}>
                  <boxGeometry args={[1.9, 0.36, 0.03]} />
                </mesh>
                <Text font={FONT_SERIF_ITALIC} fontSize={0.12} position={[0, 0.04, 0.02]} color="#2a1508" anchorX="center" anchorY="middle" maxWidth={1.8}>
                  {items[i].caption}
                </Text>
                <Text font={FONT_SANS} fontSize={0.05} letterSpacing={0.25} position={[0, -0.1, 0.02]} color="#3a2410" anchorX="center" anchorY="middle">
                  {`N° ${String(i + 1).padStart(2, '0')}${items[i].detail ? ' — ' + items[i].detail.toUpperCase() : ''}`}
                </Text>
              </group>
            </group>
            {/* cône de lumière et flaque au sol */}
            <mesh position={[s.frame.x, (FRAME_Y + 7.5) / 2 - 0.4, s.frame.z + 0.5]}>
              <cylinderGeometry args={[0.15, 1.7, 7.5 - FRAME_Y + 1.6, 32, 1, true]} />
              <shaderMaterial
                vertexShader={coneVert}
                fragmentShader={coneFrag}
                uniforms={coneU[i]} onUpdate={keepUniforms(coneU[i])}
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh position={[s.frame.x, 0.01, s.frame.z + 0.9]} rotation={[-Math.PI / 2, 0, 0]} scale={3.6}>
              <planeGeometry args={[1, 1]} />
              <shaderMaterial vertexShader={coneVert} fragmentShader={poolFrag} uniforms={coneU[i]} onUpdate={keepUniforms(coneU[i])} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

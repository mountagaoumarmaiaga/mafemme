'use client';
/**
 * Scène 6 — Salle de cinéma privée
 * Une porte capitonnée s'ouvre, la caméra traverse la salle (fauteuils de
 * velours rouge, éclairage architectural doré), les rideaux s'écartent et
 * l'écran diffuse vos vidéos. La lumière de l'écran éclaire la salle.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus, keyframesV, keyframes, fitDistance, portraitAmount, portraitLift } from '@/components/canvas/sceneUtils';
import { activeSection, easeInOutCubic, remap, smoothstep } from '@/lib/timeline';
import { goldMaterial, brushedGoldMaterial, velvetMaterial } from '@/lib/three/materials';
import { cinema } from '@/lib/cinema';
import { GoldDust } from '@/components/three/Particles';
import { FONT_SERIF } from '@/lib/assets';
import { useStore } from '@/lib/store';
import { keepUniforms } from '@/lib/three/uniforms';

const SCREEN_W = 12;
const SCREEN_H = 6.75;
const SCREEN_Z = -26;
const SCREEN_Y = 4.4;

const screenVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const screenFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uScale;
  uniform vec2 uCover;
  uniform float uFade;
  uniform float uOn;
  varying vec2 vUv;
  void main() {
    vec2 uv = (vUv - 0.5) / uScale + 0.5;
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    vec3 col = texture2D(uMap, clamp(uv, 0.0, 1.0)).rgb;
    // Vidéo verticale (téléphone) : les côtés reprennent l'image, floutée et
    // assombrie, comme une ambiance lumineuse — la vidéo elle-même reste intacte.
    if (inside < 0.5) {
      vec2 cuv = (vUv - 0.5) * uCover + 0.5;
      vec3 b = vec3(0.0);
      for (int i = 0; i < 12; i++) {
        float a = float(i) * 2.39996;
        float r = 0.012 + 0.05 * fract(float(i) * 0.618);
        b += texture2D(uMap, clamp(cuv + vec2(cos(a), sin(a)) * r, 0.0, 1.0)).rgb;
      }
      col = b / 12.0 * 0.32;
    }
    // léger vignettage de projection
    float v = smoothstep(1.2, 0.35, length(vUv - 0.5) * 1.4);
    col *= mix(0.85, 1.0, v);
    col = mix(vec3(0.015), col, uFade * uOn);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Fauteuil de cinéma (dossier + assise + accoudoirs) fusionné */
function seatGeometry() {
  const back = new RoundedBoxGeometry(0.62, 0.85, 0.16, 3, 0.06);
  back.rotateX(-0.12);
  back.translate(0, 0.82, 0.22);
  const cushion = new RoundedBoxGeometry(0.6, 0.16, 0.56, 3, 0.06);
  cushion.translate(0, 0.42, -0.02);
  const armL = new RoundedBoxGeometry(0.08, 0.32, 0.6, 2, 0.03);
  armL.translate(-0.34, 0.55, 0);
  const armR = armL.clone();
  armR.translate(0.68, 0, 0);
  return mergeGeometries([back, cushion, armL, armR].map((g) => g.toNonIndexed()))!;
}

/** Rideau plissé dont les plis se resserrent à l'ouverture */
function useCurtain(side: -1 | 1) {
  return useMemo(() => {
    const w = SCREEN_W / 2 + 0.9;
    const h = SCREEN_H + 2.4;
    const g = new THREE.PlaneGeometry(w, h, 90, 1);
    const base = Float32Array.from(g.getAttribute('position').array as ArrayLike<number>);
    const update = (open: number, time: number) => {
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x0 = base[i * 3];
        const y0 = base[i * 3 + 1];
        // u : 0 côté centre de l'écran → 1 côté extérieur
        const u = side < 0 ? (w / 2 - x0) / w : (x0 + w / 2) / w;
        const compress = 1 - open * 0.78;
        const uu = 1 - (1 - u) * compress;
        const x = side < 0 ? w / 2 - uu * w : uu * w - w / 2;
        const folds = 0.1 + open * 0.14;
        const wave = Math.sin(uu * 40 + time * 0.5 * open) * folds + Math.sin(uu * 13) * 0.05;
        const sway = Math.sin(time * 0.8 + y0 * 0.6) * 0.02 * (1 - u);
        pos.setXYZ(i, x, y0, wave + sway);
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
    };
    update(0, 0);
    return { geometry: g, update, w, h };
  }, [side]);
}

export function CinemaScene() {
  const group = useRef<THREE.Group>(null);
  const doorL = useRef<THREE.Group>(null);
  const doorR = useRef<THREE.Group>(null);
  const screenLight = useRef<THREE.PointLight>(null);
  const curtainL = useCurtain(-1);
  const curtainR = useCurtain(1);
  const lastOpen = useRef(-1);
  const sampler = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    return { c, ctx: c.getContext('2d', { willReadFrequently: true })! };
  }, []);
  const avgColor = useMemo(() => new THREE.Color('#ffffff'), []);
  const frameCount = useRef(0);

  const mats = useMemo(
    () => ({
      velvet: velvetMaterial('#6e0a18', '#ff6f86'),
      seat: velvetMaterial('#7d0c1c', '#ff8a9c'),
      carpet: new THREE.MeshStandardMaterial({ color: '#2a0508', roughness: 0.95 }),
      wall: new THREE.MeshStandardMaterial({ color: '#160709', roughness: 0.8 }),
      panel: new THREE.MeshStandardMaterial({ color: '#2a0d12', roughness: 0.6, metalness: 0.1 }),
      glowStrip: new THREE.MeshStandardMaterial({ color: '#000000', emissive: new THREE.Color('#ffc874'), emissiveIntensity: 2.4 }),
      bulb: new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: new THREE.Color('#ffd28a'), emissiveIntensity: 4 }),
      doorPad: velvetMaterial('#5a0814', '#ff8a9c'),
    }),
    [],
  );
  const seatGeo = useMemo(() => seatGeometry(), []);
  const seats = useMemo(() => {
    const list: THREE.Matrix4[] = [];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 12; c++) {
        const side = c < 6 ? -1 : 1;
        const k = c % 6;
        const x = side * (1.1 + k * 0.72);
        const z = -9 - r * 1.35;
        const y = r * 0.26;
        const curve = Math.abs(x) * 0.06;
        list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z - curve), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -side * 0.06 * (k / 6), 0)), new THREE.Vector3(1, 1, 1)));
      }
    }
    return list;
  }, []);

  const screenU = useMemo(
    () => ({ uMap: { value: null as THREE.Texture | null }, uScale: { value: new THREE.Vector2(1, 1) }, uCover: { value: new THREE.Vector2(1, 1) }, uFade: { value: 1 }, uOn: { value: 0 } }),
    [],
  );

  // pause automatique quand on quitte la salle
  useEffect(() => {
    let prev = activeSection();
    const id = window.setInterval(() => {
      const cur = activeSection();
      if (prev === 'cinema' && cur !== 'cinema') cinema.pause();
      prev = cur;
    }, 300);
    return () => window.clearInterval(id);
  }, []);

  const tmp = useMemo(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), close: new THREE.Vector3() }), []);
  const smoothAspect = useRef(9 / 16);

  useSceneFrame('cinema', group, (t, { camera, clock, scene, dt }) => {
    applyAtmosphere(scene, '#030102', 0.02, '#030102');
    ambience.bloom = 0.9;
    const time = clock.elapsedTime;
    cinema.update(dt);
    const tex = cinema.current();
    screenU.uMap.value = tex;
    screenU.uFade.value = cinema.fade;
    // conserve les proportions de la vidéo (bandes noires si besoin)
    const sa = SCREEN_W / SCREEN_H;
    const va = cinema.aspect;
    screenU.uScale.value.set(va < sa ? va / sa : 1, va < sa ? 1 : sa / va);
    screenU.uCover.value.set(va < sa ? 1 : sa / va, va < sa ? va / sa : 1);

    // portes
    const doorOpen = easeInOutCubic(remap(t, 0.06, 0.26));
    if (doorL.current) doorL.current.rotation.y = doorOpen * 1.75;
    if (doorR.current) doorR.current.rotation.y = -doorOpen * 1.75;
    // rideaux
    const open = easeInOutCubic(remap(t, 0.36, 0.58));
    screenU.uOn.value = remap(t, 0.3, 0.5);
    if (Math.abs(open - lastOpen.current) > 0.0005 || open > 0.99) {
      curtainL.update(open, time);
      curtainR.update(open, time);
      lastOpen.current = open;
    }

    // couleur moyenne de l'image → lumière de l'écran sur la salle
    frameCount.current++;
    if (sampler && tex && frameCount.current % 12 === 0) {
      try {
        const src = (tex.image as CanvasImageSource) ?? null;
        if (src) {
          sampler.ctx.drawImage(src, 0, 0, 8, 8);
          const d = sampler.ctx.getImageData(0, 0, 8, 8).data;
          let r = 0,
            g = 0,
            b = 0;
          for (let i = 0; i < d.length; i += 4) {
            r += d[i];
            g += d[i + 1];
            b += d[i + 2];
          }
          const n = d.length / 4;
          avgColor.setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
        }
      } catch {
        /* image pas encore prête */
      }
    }
    if (screenLight.current) {
      screenLight.current.color.lerp(avgColor, 0.1);
      const playing = useStore.getState().videoPlaying ? 1 : 0.55;
      screenLight.current.intensity = 40 * screenU.uOn.value * cinema.fade * playing;
    }

    // trajectoire de caméra
    keyframesV(
      t,
      [
        [0.0, [0, 1.8, 7.5]],
        [0.08, [0, 1.75, 5.2]],
        [0.3, [0, 1.9, -2.5]],
        [0.55, [0.2, 2.3, -9.8]],
        [0.7, [0, 2.15, -12.2]],
        [1.0, [0, 2.1, -12.8]],
      ],
      tmp.pos,
    );
    const lookZ = keyframes(t, [
      [0, 0],
      [0.22, -6],
      [0.45, SCREEN_Z],
    ]);
    const lookY = keyframes(t, [
      [0, 2.2],
      [0.3, 3],
      [0.6, SCREEN_Y - 0.2],
    ]);
    tmp.look.set(0, lookY, lookZ);
    // Téléphone vertical : on s'approche de l'écran pour que l'image (souvent
    // filmée en vertical) occupe vraiment l'écran du téléphone.
    const pa = portraitAmount(camera);
    if (pa > 0) {
      smoothAspect.current += (cinema.aspect - smoothAspect.current) * Math.min(1, dt * 3);
      const sa = SCREEN_W / SCREEN_H;
      const va = smoothAspect.current;
      const cw = va < sa ? SCREEN_H * va : SCREEN_W;
      const ch = va < sa ? SCREEN_H : SCREEN_W / va;
      const d = Math.min(13.2, fitDistance(camera, cw * 1.24, ch * 1.2, 50));
      const lift = portraitLift(camera, d, 50, 0.07);
      const k = pa * smoothstep(0.45, 0.72, t);
      tmp.pos.lerp(tmp.close.set(0, SCREEN_Y - lift - 0.3, SCREEN_Z + d), k);
      tmp.look.lerp(tmp.close.set(0, SCREEN_Y - lift, SCREEN_Z), k);
    }
    setCamera(camera, tmp.pos, tmp.look, 50, t > 0.6 ? 0.06 : 0.15);
    focus.target.set(0, SCREEN_Y, SCREEN_Z);
    focus.bokeh = 0;
  });

  const marqueeBulbs = useMemo(() => {
    const list: [number, number, number][] = [];
    for (let i = 0; i < 22; i++) {
      const x = -2.4 + (i / 21) * 4.8;
      list.push([x, 5.05, 0.16], [x, 4.15, 0.16]);
    }
    return list;
  }, []);

  return (
    <group ref={group}>
      {/* ───── Mur d'entrée et porte capitonnée ───── */}
      <group position={[0, 0, 0]}>
        <mesh position={[-4.5, 3.5, 0]} material={mats.wall}>
          <boxGeometry args={[6, 7, 0.3]} />
        </mesh>
        <mesh position={[4.5, 3.5, 0]} material={mats.wall}>
          <boxGeometry args={[6, 7, 0.3]} />
        </mesh>
        <mesh position={[0, 5.5, 0]} material={mats.wall}>
          <boxGeometry args={[3, 3, 0.3]} />
        </mesh>
        {/* encadrement doré */}
        <mesh position={[0, 4.02, 0.12]} material={goldMaterial()}>
          <boxGeometry args={[3.2, 0.1, 0.12]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 1.55, 2, 0.12]} material={goldMaterial()}>
            <boxGeometry args={[0.1, 4.1, 0.12]} />
          </mesh>
        ))}
        {/* enseigne lumineuse */}
        <mesh position={[0, 4.6, 0.12]} material={mats.panel}>
          <boxGeometry args={[5.2, 1.1, 0.1]} />
        </mesh>
        <Text font={FONT_SERIF} fontSize={0.48} letterSpacing={0.12} position={[0, 4.6, 0.2]} anchorX="center" anchorY="middle" material={goldMaterial()}>
          NOTRE CINÉMA
        </Text>
        {marqueeBulbs.map((p, i) => (
          <mesh key={i} position={p} material={mats.bulb}>
            <sphereGeometry args={[0.04, 10, 8]} />
          </mesh>
        ))}
        {/* battants (charnières sur les côtés) */}
        <group ref={doorL} position={[-1.5, 0, 0.05]}>
          <mesh position={[0.75, 1.98, 0]} material={mats.doorPad}>
            <boxGeometry args={[1.48, 3.94, 0.12]} />
          </mesh>
          {[0.6, 1.4, 2.2, 3.0].map((y) =>
            [0.35, 0.75, 1.15].map((x) => (
              <mesh key={`${x}-${y}`} position={[x, y + 0.2, 0.07]} material={goldMaterial()}>
                <sphereGeometry args={[0.025, 8, 6]} />
              </mesh>
            )),
          )}
          <mesh position={[1.3, 2, 0.12]} material={goldMaterial()}>
            <cylinderGeometry args={[0.025, 0.025, 0.8, 12]} />
          </mesh>
        </group>
        <group ref={doorR} position={[1.5, 0, 0.05]}>
          <mesh position={[-0.75, 1.98, 0]} material={mats.doorPad}>
            <boxGeometry args={[1.48, 3.94, 0.12]} />
          </mesh>
          {[0.6, 1.4, 2.2, 3.0].map((y) =>
            [-0.35, -0.75, -1.15].map((x) => (
              <mesh key={`${x}-${y}`} position={[x, y + 0.2, 0.07]} material={goldMaterial()}>
                <sphereGeometry args={[0.025, 8, 6]} />
              </mesh>
            )),
          )}
          <mesh position={[-1.3, 2, 0.12]} material={goldMaterial()}>
            <cylinderGeometry args={[0.025, 0.025, 0.8, 12]} />
          </mesh>
        </group>
        {/* appliques murales du couloir */}
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 3.2, 2.8, 0.25]}>
            <mesh material={mats.glowStrip}>
              <boxGeometry args={[0.12, 0.9, 0.06]} />
            </mesh>
            <pointLight intensity={3} distance={5} color="#ffc070" position={[0, 0, 0.4]} />
          </group>
        ))}
      </group>
      <mesh position={[0, 0, 6]} rotation={[-Math.PI / 2, 0, 0]} material={mats.carpet}>
        <planeGeometry args={[14, 12]} />
      </mesh>

      {/* ───── Salle ───── */}
      <mesh position={[0, 0, -14]} rotation={[-Math.PI / 2, 0, 0]} material={mats.carpet}>
        <planeGeometry args={[18, 28]} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 8.5, 5, -14]} rotation={[0, -s * Math.PI / 2, 0]} material={mats.velvet}>
            <planeGeometry args={[28, 10]} />
          </mesh>
          {/* éclairage architectural doré */}
          {Array.from({ length: 6 }, (_, i) => (
            <group key={i} position={[s * 8.4, 4.2, -3 - i * 4]}>
              <mesh material={mats.glowStrip}>
                <boxGeometry args={[0.06, 3.6, 0.06]} />
              </mesh>
              <mesh position={[0, 2, 0]} material={goldMaterial()}>
                <boxGeometry args={[0.16, 0.16, 0.5]} />
              </mesh>
            </group>
          ))}
          <pointLight position={[s * 7, 6.5, -8]} intensity={10} color="#ffb768" distance={14} />
          <pointLight position={[s * 7, 6.5, -18]} intensity={10} color="#ffb768" distance={14} />
        </group>
      ))}
      <mesh position={[0, 9.8, -14]} rotation={[Math.PI / 2, 0, 0]} material={mats.wall}>
        <planeGeometry args={[18, 28]} />
      </mesh>
      {/* corniche lumineuse */}
      <mesh position={[0, 9.4, -14]} material={mats.glowStrip}>
        <boxGeometry args={[16.5, 0.05, 0.05]} />
      </mesh>

      {/* fauteuils */}
      <instancedMesh
        args={[seatGeo, mats.seat, seats.length]}
        ref={(m) => {
          if (!m) return;
          seats.forEach((mm, i) => m.setMatrixAt(i, mm));
          m.instanceMatrix.needsUpdate = true;
          m.computeBoundingSphere();
        }}
      />

      {/* écran */}
      <group position={[0, SCREEN_Y, SCREEN_Z]}>
        {/* face avant à z = -0.03 : jamais dans le plan de l'écran (sinon z-fighting) */}
        <mesh position={[0, 0, -0.08]} material={mats.wall}>
          <boxGeometry args={[SCREEN_W + 1.2, SCREEN_H + 1.2, 0.1]} />
        </mesh>
        <mesh>
          <planeGeometry args={[SCREEN_W, SCREEN_H]} />
          <shaderMaterial vertexShader={screenVert} fragmentShader={screenFrag} uniforms={screenU} onUpdate={keepUniforms(screenU)} toneMapped={false} />
        </mesh>
        {/* cadre doré de l'écran */}
        {[
          [0, SCREEN_H / 2 + 0.08, SCREEN_W + 0.3, 0.08],
          [0, -SCREEN_H / 2 - 0.08, SCREEN_W + 0.3, 0.08],
        ].map(([x, y, w, h], i) => (
          <mesh key={i} position={[x, y, 0.03]} material={brushedGoldMaterial()}>
            <boxGeometry args={[w, h, 0.06]} />
          </mesh>
        ))}
        <pointLight ref={screenLight} position={[0, -0.5, 5]} intensity={0} distance={30} decay={1.2} />
        {/* lambrequin */}
        <mesh position={[0, SCREEN_H / 2 + 1.0, 0.7]} material={mats.velvet}>
          <boxGeometry args={[SCREEN_W + 2.4, 1.1, 0.3]} />
        </mesh>
        <mesh position={[0, SCREEN_H / 2 + 0.43, 0.86]} material={goldMaterial()}>
          <boxGeometry args={[SCREEN_W + 2.4, 0.06, 0.04]} />
        </mesh>
        {/* rideaux */}
        <mesh geometry={curtainL.geometry} material={mats.velvet} position={[-curtainL.w / 2 + 0.3, -0.4, 0.45]} />
        <mesh geometry={curtainR.geometry} material={mats.velvet} position={[curtainR.w / 2 - 0.3, -0.4, 0.45]} />
      </group>

      <GoldDust count={500} box={[14, 7, 22]} position={[0, 4, -14]} size={1.4} colorB="#fff0d0" />
      <ambientLight intensity={0.06} />
      <hemisphereLight args={['#ffd9b0', '#200508', 0.2]} />
    </group>
  );
}

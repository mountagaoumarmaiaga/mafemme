'use client';
/**
 * Scène 9 — Le cadeau mystérieux
 * Une boîte de velours rouge au ruban doré flotte dans l'espace. Au clic :
 * le nœud se défait, les rubans glissent, le couvercle s'envole, une
 * explosion de lumière dorée révèle une lettre qui se déplie en 3D.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus, fitDistance, portraitAmount } from '@/components/canvas/sceneUtils';
import { activeSection, clamp01, easeInOutCubic, easeOutCubic, remap } from '@/lib/timeline';
import { velvetMaterial } from '@/lib/three/materials';
import { makeLetterTexture } from '@/lib/three/canvasTextures';
import { Starfield } from '@/components/three/Starfield';
import { Nebula, GoldDust, Glow, SparkBurst } from '@/components/three/Particles';
import { useStore, store } from '@/lib/store';
import { audio } from '@/lib/audio';
import { experienceConfig as cfg } from '@/config/experience.config';

const S = 1.6; // côté de la boîte
const LID_H = 0.34;
const LETTER_W = 1.5;
const LETTER_H = 2.1;

function panelGeometry(i: number) {
  // panneau i (0 = haut, 1 = milieu, 2 = bas) ; charnières aux bords
  const h = LETTER_H / 3;
  const g = new THREE.PlaneGeometry(LETTER_W, h, 8, 4);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let k = 0; k < uv.count; k++) uv.setY(k, (2 - i + uv.getY(k)) / 3);
  // décale pour que la charnière soit à l'origine
  if (i === 0) g.translate(0, h / 2, 0);
  if (i === 2) g.translate(0, -h / 2, 0);
  return g;
}

/** Papier cadeau : velours bordeaux semé de petits cœurs dorés (couleur + métal/rugosité) */
function giftWrapTextures() {
  const N = 512;
  const col = document.createElement('canvas');
  col.width = col.height = N;
  const mr = document.createElement('canvas');
  mr.width = mr.height = N;
  const c = col.getContext('2d')!;
  const m = mr.getContext('2d')!;
  c.fillStyle = '#7a0a1b';
  c.fillRect(0, 0, N, N);
  m.fillStyle = 'rgb(0,210,0)'; // velours : non métallique, rugueux
  m.fillRect(0, 0, N, N);
  const heart = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y + r * 0.9);
    ctx.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.7, y - r * 1.25, x, y - r * 0.45);
    ctx.bezierCurveTo(x + r * 0.7, y - r * 1.25, x + r * 1.5, y - r * 0.1, x, y + r * 0.9);
    ctx.fill();
  };
  c.fillStyle = '#e9c37c';
  m.fillStyle = 'rgb(0,70,255)'; // or : métallique, satiné
  const step = N / 5;
  for (let row = 0; row < 6; row++) {
    for (let k = 0; k < 6; k++) {
      const x = k * step + (row % 2 ? step / 2 : 0);
      const y = row * step;
      const r = row % 2 ? 12 : 15;
      heart(c, x, y, r);
      heart(m, x, y, r);
    }
  }
  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const metalRough = new THREE.CanvasTexture(mr);
  return { map, metalRough };
}

/**
 * Boucle de nœud en ruban plat (forme de goutte), légèrement bombée et
 * vrillée — bien plus proche d'un vrai nœud qu'un tore.
 */
function bowLoopGeometry(len = 0.5, height = 0.3, width = 0.2, steps = 72) {
  const across = 5;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const th = (i / steps) * Math.PI * 2;
    const k = (1 - Math.cos(th)) / 2;
    const x = len * k;
    const y = height * Math.sin(th) * (0.55 + 0.45 * k) * 1.2;
    // tangente → normale dans le plan de la boucle (vers l'extérieur)
    const th2 = th + 0.001;
    const k2 = (1 - Math.cos(th2)) / 2;
    const dx = len * k2 - x;
    const dy = height * Math.sin(th2) * (0.55 + 0.45 * k2) * 1.2 - y;
    const l = Math.hypot(dx, dy) || 1;
    const nx = dy / l;
    const ny = -dx / l;
    const w = width * (0.75 + 0.35 * k); // plus large au bout de la boucle
    const twist = Math.sin(th) * 0.25;
    for (let j = 0; j <= across; j++) {
      const s = j / across - 0.5;
      const bulge = (1 - 4 * s * s) * 0.025 * (0.4 + k);
      const z = s * w * Math.cos(twist);
      const off = s * w * Math.sin(twist) + bulge;
      pos.push(x + nx * off, y + ny * off, z);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j;
      const b = a + across + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Pan de ruban qui retombe, terminé par une découpe en V */
function bowTailGeometry(len = 0.55, width = 0.17, steps = 24) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // part vers l'avant (+z) et retombe en arc ; largeur selon x
    // posé sur le couvercle, légèrement ondulé, puis retombe au bord
    const y = -t * t * len * 0.09 + Math.sin(t * Math.PI * 2) * 0.012 - Math.max(0, t - 0.82) * len * 0.9;
    const z = t * len;
    const notch = i === steps ? width * 0.4 : 0; // découpe en V au bout
    for (let j = 0; j <= 2; j++) {
      const sx = j / 2 - 0.5;
      const lift = j === 1 ? notch : 0;
      pos.push(sx * width * (1 + t * 0.15), y + lift, z - lift * 0.4 + sx * sx * 0.04);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < 2; j++) {
      const a = i * 3 + j;
      const b = a + 3;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function GiftScene() {
  const group = useRef<THREE.Group>(null);
  const box = useRef<THREE.Group>(null);
  const lid = useRef<THREE.Group>(null);
  const bow = useRef<THREE.Group>(null);
  const ribbons = useRef<THREE.Group>(null);
  const letter = useRef<THREE.Group>(null);
  const topPanel = useRef<THREE.Group>(null);
  const bottomPanel = useRef<THREE.Group>(null);
  const burstLight = useRef<THREE.PointLight>(null);
  const openedAt = useRef(-1);
  const burstStart = useRef(-100);
  const glow = useRef(0);
  const hover = useRef(0);
  const letterShown = useRef(false);
  const setStore = useStore((s) => s.set);

  const mats = useMemo(() => {
    const velvet = velvetMaterial('#ffffff', '#ff7d92');
    const wrap = giftWrapTextures();
    velvet.map = wrap.map;
    velvet.metalnessMap = wrap.metalRough;
    velvet.roughnessMap = wrap.metalRough;
    velvet.metalness = 1;
    velvet.roughness = 1;
    velvet.sheen = 0.8;
    velvet.emissive = new THREE.Color('#2a0006');
    const satin = new THREE.MeshPhysicalMaterial({
      color: '#f0c97c',
      metalness: 0.9,
      roughness: 0.26,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
      sheen: 0.6,
      sheenColor: new THREE.Color('#fff1c8'),
      side: THREE.DoubleSide,
    });
    const inside = new THREE.MeshStandardMaterial({ color: '#1a0206', roughness: 0.9, side: THREE.BackSide });
    const paper = new THREE.MeshStandardMaterial({
      map: makeLetterTexture(cfg.letter.paragraphs, cfg.letter.greeting, cfg.letter.closing),
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    return { velvet, satin, inside, paper };
  }, []);

  const geo = useMemo(
    () => ({
      body: new RoundedBoxGeometry(S, S, S, 4, 0.05),
      lid: new RoundedBoxGeometry(S + 0.08, LID_H, S + 0.08, 4, 0.05),
      bowLoop: bowLoopGeometry(0.52, 0.26, 0.22),
      bowTail: bowTailGeometry(0.95, 0.2),
      panels: [0, 1, 2].map(panelGeometry),
    }),
    [],
  );

  const open = () => {
    if (activeSection() !== 'gift' || store().giftOpened) return;
    setStore({ giftOpened: true });
    audio.whoosh(1.2, 0.2, 400, 2400);
  };

  useSceneFrame('gift', group, (t, { camera, clock, scene }) => {
    applyAtmosphere(scene, '#030208', 0);
    ambience.bloom = 1.3;
    const time = clock.elapsedTime;
    const st = store();
    if (st.giftOpened && openedAt.current < 0) openedAt.current = time;
    if (!st.giftOpened) {
      openedAt.current = -1;
      letterShown.current = false;
      burstStart.current = -100;
    }
    const o = openedAt.current > 0 ? time - openedAt.current : -1;

    const bowP = o > 0 ? easeInOutCubic(clamp01(o / 0.7)) : 0;
    const ribbonP = o > 0 ? easeInOutCubic(clamp01((o - 0.35) / 0.9)) : 0;
    const lidP = o > 0 ? easeOutCubic(clamp01((o - 1.0) / 1.2)) : 0;
    const lightP = o > 0 ? clamp01((o - 1.2) / 0.3) * (1 - clamp01((o - 2.2) / 2.5) * 0.6) : 0;
    const riseP = o > 0 ? easeInOutCubic(clamp01((o - 1.5) / 1.8)) : 0;
    const unfoldTop = o > 0 ? easeInOutCubic(clamp01((o - 3.0) / 0.9)) : 0;
    const unfoldBottom = o > 0 ? easeInOutCubic(clamp01((o - 3.5) / 0.9)) : 0;

    if (o > 1.2 && burstStart.current < 0) {
      burstStart.current = time;
      audio.shimmer(1.3, 2.8);
    }
    if (o > 4.6 && !letterShown.current) {
      letterShown.current = true;
      setStore({ letterOpen: true });
    }

    hover.current += ((document.body.dataset.giftHover === '1' && o < 0 ? 1 : 0) - hover.current) * 0.1;
    mats.velvet.emissiveIntensity = 0.3 + hover.current * 0.8 + Math.sin(time * 2) * 0.1;

    if (box.current) {
      const idle = o < 0 ? 1 : 1 - riseP;
      box.current.position.y = -0.3 + Math.sin(time * 0.9) * 0.12 * idle;
      box.current.rotation.y = o < 0 ? Math.sin(time * 0.3) * 0.5 + 0.6 : THREE.MathUtils.lerp(box.current.rotation.y, 0.6, 0.05);
      box.current.rotation.z = Math.sin(time * 0.7) * 0.04 * idle;
    }
    if (bow.current) {
      const s = (1 + Math.sin(bowP * Math.PI) * 0.25) * (1 - bowP) + 0.0001;
      bow.current.scale.setScalar(s);
      bow.current.position.y = S / 2 + LID_H + 0.05 + bowP * 1.4;
      bow.current.rotation.y = bowP * 3;
    }
    if (ribbons.current) {
      ribbons.current.children.forEach((r, i) => {
        const dir = i % 2 === 0 ? 1 : -1;
        const axis = i < 2 ? 'x' : 'z';
        r.position[axis] = (r.userData.base ?? 0) + dir * ribbonP * 2.2;
        r.position.y = -ribbonP * 2.5;
        r.rotation.z = dir * ribbonP * 0.8;
        r.scale.setScalar(Math.max(0.0001, 1 - ribbonP));
      });
    }
    if (lid.current) {
      lid.current.position.set(lidP * 1.4, S / 2 + LID_H / 2 + lidP * 2.6, -lidP * 1.2);
      lid.current.rotation.set(-lidP * 0.9, lidP * 0.6, lidP * 0.5);
    }
    if (burstLight.current) burstLight.current.intensity = lightP * 60;
    glow.current = 0.25 + lightP * 1.6 + hover.current * 0.3;

    if (letter.current) {
      letter.current.visible = riseP > 0.001;
      letter.current.position.set(0, -0.1 + riseP * 2.4, riseP * 1.6);
      letter.current.rotation.set(-0.15 * (1 - riseP), Math.sin(time * 0.4) * 0.06 * riseP, 0);
      const sc = 0.45 + riseP * 0.55;
      letter.current.scale.setScalar(sc);
    }
    if (topPanel.current) topPanel.current.rotation.x = -(1 - unfoldTop) * Math.PI * 0.985;
    if (bottomPanel.current) bottomPanel.current.rotation.x = (1 - unfoldBottom) * Math.PI * 0.985;

    const e = easeInOutCubic(t);
    const toLetter = riseP;
    setCamera(
      camera,
      [
        Math.sin(e * 0.8 - 0.4) * 1.5 * (1 - portraitAmount(camera) * 0.6),
        1.2 + toLetter * 1.0,
        Math.max(THREE.MathUtils.lerp(8, 6.4, e), fitDistance(camera, 3.6, 3.8, 42)) - toLetter * 1.4,
      ],
      [0, 0.3 + toLetter * 1.8, 0],
      42,
      0.3,
    );
    focus.target.set(0, toLetter * 2.2, toLetter * 1.6);
    focus.bokeh = 2;
  });

  return (
    <group ref={group}>
      <Starfield count={5000} radius={80} depth={60} size={1.1} />
      <Nebula position={[0, 0, -70]} scale={110} colors={['#1a0a2e', '#6a1430', '#e6a46a']} opacity={0.5} />
      <GoldDust count={900} box={[12, 9, 10]} size={2.2} />

      <ambientLight intensity={0.15} />
      <spotLight position={[3, 7, 5]} angle={0.5} penumbra={0.8} intensity={70} color="#ffe6cc" distance={20} />
      <pointLight position={[-4, 1, 2]} intensity={14} color="#ff6f90" distance={12} />
      <pointLight position={[4, -1, -3]} intensity={10} color="#7a9cff" distance={12} />

      <group ref={box}>
        <group
          onClick={(e) => {
            e.stopPropagation();
            open();
          }}
          onPointerOver={() => {
            if (activeSection() !== 'gift' || store().giftOpened) return;
            document.body.dataset.giftHover = '1';
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.dataset.giftHover = '0';
            document.body.style.cursor = '';
          }}
        >
          <mesh geometry={geo.body} material={mats.velvet} />
          {/* intérieur sombre visible une fois ouvert */}
          <mesh position={[0, S / 2 - 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[S - 0.1, S - 0.1]} />
            <meshStandardMaterial color="#120104" roughness={1} />
          </mesh>
          {/* rubans latéraux */}
          <group ref={ribbons}>
            {[0, 1].map((i) => (
              <mesh key={`x${i}`} material={mats.satin} position={[i === 0 ? S / 2 + 0.006 : -S / 2 - 0.006, 0, 0]} userData={{ base: i === 0 ? S / 2 + 0.006 : -S / 2 - 0.006 }}>
                <boxGeometry args={[0.012, S + 0.02, 0.26]} />
              </mesh>
            ))}
            {[0, 1].map((i) => (
              <mesh key={`z${i}`} material={mats.satin} position={[0, 0, i === 0 ? S / 2 + 0.006 : -S / 2 - 0.006]} userData={{ base: i === 0 ? S / 2 + 0.006 : -S / 2 - 0.006 }}>
                <boxGeometry args={[0.26, S + 0.02, 0.012]} />
              </mesh>
            ))}
          </group>
          {/* couvercle */}
          <group ref={lid} position={[0, S / 2 + LID_H / 2, 0]}>
            <mesh geometry={geo.lid} material={mats.velvet} />
            <mesh material={mats.satin}>
              <boxGeometry args={[0.28, LID_H + 0.014, S + 0.1]} />
            </mesh>
            <mesh material={mats.satin}>
              <boxGeometry args={[S + 0.1, LID_H + 0.014, 0.28]} />
            </mesh>
          </group>
          {/* nœud */}
          <group ref={bow} position={[0, S / 2 + LID_H + 0.05, 0]}>
            {/* quatre boucles en ruban plat, en étoile, et deux pans en V */}
            {[0, 1, 2, 3].map((k) => (
              <mesh
                key={k}
                geometry={geo.bowLoop}
                material={mats.satin}
                position={[0, 0.07, 0]}
                rotation={[0, (k * Math.PI) / 2 + Math.PI / 4, 0.55 + (k % 2) * 0.12]}
              />
            ))}
            <mesh material={mats.satin} position={[0, 0.07, 0]} scale={[1, 0.8, 1]}>
              <sphereGeometry args={[0.11, 20, 14]} />
            </mesh>
            {[-1, 1].map((s) => (
              <mesh key={s} geometry={geo.bowTail} material={mats.satin} position={[0, 0.02, 0]} rotation={[0, s * 0.55, 0]} />
            ))}
          </group>
        </group>

        <pointLight ref={burstLight} position={[0, S / 2 + 0.6, 0]} intensity={0} color="#ffcf7a" distance={14} decay={1.4} />
        <Glow position={[0, S / 2 + 0.3, 0]} scale={4.5} color="#ffc773" opacityRef={glow} />
        <SparkBurst startRef={burstStart} position={[0, S / 2, 0]} count={1200} speed={5} size={7} />

        {/* lettre pliée en trois */}
        <group ref={letter} visible={false}>
          <mesh geometry={geo.panels[1]} material={mats.paper} />
          <group ref={topPanel} position={[0, LETTER_H / 6, 0.002]}>
            <mesh geometry={geo.panels[0]} material={mats.paper} />
          </group>
          <group ref={bottomPanel} position={[0, -LETTER_H / 6, 0.004]}>
            <mesh geometry={geo.panels[2]} material={mats.paper} />
          </group>
        </group>
      </group>
    </group>
  );
}

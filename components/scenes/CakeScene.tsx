'use client';
/**
 * Scène 4 — Le gâteau d'anniversaire interactif
 * Gâteau 3D à trois étages sur un présentoir doré : glaçage, coulures,
 * chocolat, perles nacrées, feuilles d'or, roses, inscription, bougies
 * aux flammes animées (shader). Rotation au doigt / à la souris.
 * Extinction (souffle micro ou bouton) : fumée, confettis, feux d'artifice,
 * ballons, cœurs, mélodie.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Text, MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus, fitDistance, portraitLift } from '@/components/canvas/sceneUtils';
import { activeSection, clamp01, easeInOutCubic, remap } from '@/lib/timeline';
import { tierGeometry, dripGeometry, standGeometry, roseGeometry, leafGeometry, mulberry32 } from '@/lib/three/geometries';
import { goldMaterial, brushedGoldMaterial, createRoseMaterial } from '@/lib/three/materials';
import { noiseTexture } from '@/lib/three/canvasTextures';
import { FONT_SCRIPT } from '@/lib/assets';
import { store } from '@/lib/store';
import { qualityRef, pcount } from '@/lib/quality';
import { Confetti, Fireworks, Balloons, FloatingHearts } from '@/components/three/Celebration';
import { GoldDust, Glow } from '@/components/three/Particles';
import { experienceConfig as cfg } from '@/config/experience.config';
import { keepUniforms } from '@/lib/three/uniforms';

const STAND_TOP = 0.92;
const TIERS = [
  { r: 1.25, h: 0.85, color: '#fbf5ee', drip: '#ee93ab', dripLen: 0.36 },
  { r: 0.92, h: 0.72, color: '#f6cdd6', drip: '#3b1d12', dripLen: 0.34 },
  { r: 0.62, h: 0.6, color: '#fdf7f2', drip: '#e8869f', dripLen: 0.28 },
];
const tierBase = (i: number) => STAND_TOP + TIERS.slice(0, i).reduce((a, t) => a + t.h, 0);
const TOP = tierBase(3);
const CANDLES = (() => {
  const list: { x: number; z: number; h: number }[] = [{ x: 0, z: 0, h: 0.52 }];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    list.push({ x: Math.cos(a) * 0.36, z: Math.sin(a) * 0.36, h: 0.4 });
  }
  return list;
})();

/* ─────────── Flamme ─────────── */
const flameVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const flameFrag = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uLit;
  varying vec2 vUv;
  void main() {
    float y = vUv.y;
    float sway = sin(uTime * 9.0 + uSeed * 10.0 + y * 4.0) * 0.06 + sin(uTime * 23.0 + uSeed * 3.0) * 0.015;
    float x = (vUv.x - 0.5) * 2.0 + sway * y * 1.6;
    float w = 0.62 * pow(max(1.0 - y, 0.0), 0.85) * smoothstep(0.0, 0.3, y) + 0.0001;
    float dx = abs(x) / w;
    float shape = smoothstep(1.0, 0.45, dx) * smoothstep(0.0, 0.06, y) * smoothstep(1.0, 0.82, y);
    float core = smoothstep(0.75, 0.0, dx) * smoothstep(0.62, 0.12, y);
    vec3 col = mix(vec3(1.0, 0.38, 0.06), vec3(1.0, 0.8, 0.42), shape);
    col = mix(col, vec3(1.0, 0.97, 0.88), core);
    float blue = smoothstep(0.24, 0.02, y) * smoothstep(1.0, 0.2, dx);
    col = mix(col, vec3(0.35, 0.5, 1.0), blue * 0.55);
    float a = shape * uLit;
    gl_FragColor = vec4(col * a * 3.2, a);
  }
`;

/* ─────────── Fumée ─────────── */
const smokeVert = /* glsl */ `
  attribute vec3 aOrigin;
  attribute vec4 aRand;
  uniform float uTime;
  uniform float uOutAt;
  uniform float uPixelRatio;
  varying float vAlpha;
  varying float vRand;
  void main() {
    float t = uTime - uOutAt - aRand.x * 2.2;
    float life = 3.2 + aRand.y * 2.2;
    float alive = step(0.0, t) * step(t, life);
    float k = clamp(t / life, 0.0, 1.0);
    vec3 p = aOrigin;
    p.y += t * (0.32 + aRand.z * 0.2);
    p.x += sin(t * 1.6 + aRand.z * 6.28) * 0.09 * t + t * 0.03;
    p.z += cos(t * 1.25 + aRand.w * 6.28) * 0.09 * t;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vAlpha = alive * (1.0 - k) * smoothstep(0.0, 0.08, k) * 0.32;
    vRand = aRand.w;
    gl_PointSize = (6.0 + 70.0 * k) * uPixelRatio * (6.0 / max(0.5, -mv.z)) * alive;
  }
`;
const smokeFrag = /* glsl */ `
  varying float vAlpha;
  varying float vRand;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float wisp = 0.65 + 0.35 * sin(atan(c.y, c.x) * 3.0 + vRand * 20.0);
    float a = smoothstep(0.5, 0.0, d) * wisp * vAlpha;
    gl_FragColor = vec4(vec3(0.82, 0.8, 0.78) * a, a);
  }
`;

function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fffaf3';
  ctx.fillRect(0, 0, 64, 256);
  ctx.strokeStyle = '#e9a7b8';
  ctx.lineWidth = 14;
  for (let y = -256; y < 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(-10, y);
    ctx.lineTo(74, y + 64);
    ctx.stroke();
  }
  ctx.strokeStyle = '#d8b26a';
  ctx.lineWidth = 3;
  for (let y = -256; y < 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(-10, y + 20);
    ctx.lineTo(74, y + 84);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function CakeScene() {
  const group = useRef<THREE.Group>(null);
  const cake = useRef<THREE.Group>(null);
  const candleLight = useRef<THREE.PointLight>(null);
  const partyA = useRef<THREE.PointLight>(null);
  const partyB = useRef<THREE.PointLight>(null);
  const topSpot = useRef<THREE.SpotLight>(null);
  const flames = useRef<(THREE.Mesh | null)[]>([]);
  const outAt = useRef(1e9);
  const confettiStart = useRef(1e9);
  const celebrateStart = useRef(1e9);
  const wasOut = useRef(false);
  const rot = useRef({ angle: 0, vel: 0, dragging: false, lastX: 0 });
  const flameGlow = useRef(0);
  const dustOpacity = useRef(0);
  const gl = useThree((s) => s.gl);

  /* Rotation manuelle (souris / doigt) */
  useEffect(() => {
    const el = gl.domElement;
    const down = (e: PointerEvent) => {
      if (activeSection() !== 'cake') return;
      rot.current.dragging = true;
      rot.current.lastX = e.clientX;
    };
    const move = (e: PointerEvent) => {
      if (!rot.current.dragging) return;
      const dx = e.clientX - rot.current.lastX;
      rot.current.lastX = e.clientX;
      rot.current.vel = dx * 0.006;
      rot.current.angle += dx * 0.008;
    };
    const up = () => (rot.current.dragging = false);
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [gl]);

  const m = useMemo(() => {
    const bump = noiseTexture(256, 1.4);
    bump.repeat.set(6, 2);
    const frosting = TIERS.map(
      (t) =>
        new THREE.MeshPhysicalMaterial({
          color: t.color,
          roughness: 0.62,
          sheen: 0.6,
          sheenColor: new THREE.Color('#ffffff'),
          sheenRoughness: 0.5,
          clearcoat: 0.08,
          bumpMap: bump,
          bumpScale: 0.6,
        }),
    );
    const drips = TIERS.map(
      (t, i) =>
        new THREE.MeshPhysicalMaterial({
          color: t.drip,
          roughness: i === 1 ? 0.25 : 0.3,
          clearcoat: 0.9,
          clearcoatRoughness: 0.15,
          side: THREE.DoubleSide,
        }),
    );
    const pearl = new THREE.MeshPhysicalMaterial({
      color: '#fffaf4',
      roughness: 0.18,
      iridescence: 1,
      iridescenceIOR: 1.7,
      iridescenceThicknessRange: [200, 600],
      clearcoat: 1,
      sheen: 0.4,
      sheenColor: new THREE.Color('#ffe0ea'),
    });
    const cocoa = new THREE.MeshPhysicalMaterial({
      color: '#5a2e1a',
      roughness: 0.7,
      bumpMap: bump,
      bumpScale: 1,
      sheen: 0.6,
      sheenColor: new THREE.Color('#c58a5c'),
      sheenRoughness: 0.6,
    });
    const candle = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.45 });
    const wick = new THREE.MeshStandardMaterial({ color: '#1a120c', roughness: 1 });
    const leaf = new THREE.MeshStandardMaterial({ color: '#2f5a2a', roughness: 0.55, side: THREE.DoubleSide });
    // feuille d'or : métal + légère lueur, sinon elle reflète le fond noir
    // de la salle et paraît noire (taches sombres sur le gâteau)
    const goldLeaf = goldMaterial().clone();
    goldLeaf.side = THREE.DoubleSide;
    goldLeaf.roughness = 0.32;
    goldLeaf.metalness = 0.85;
    goldLeaf.emissive = new THREE.Color('#b9852c');
    goldLeaf.emissiveIntensity = 0.45;
    goldLeaf.envMapIntensity = 2.2;
    return { frosting, drips, pearl, cocoa, candle, wick, leaf, goldLeaf };
  }, []);

  const geo = useMemo(() => {
    const tiers = TIERS.map((t) => tierGeometry(t.r, t.h, 0.07));
    const drips = TIERS.map((t, i) => dripGeometry(t.r, t.h, t.dripLen, 11 + i * 7));
    return { tiers, drips, stand: standGeometry() };
  }, []);

  /* Perles, feuilles d'or, truffes, roses, feuilles : instanciées */
  const instances = useMemo(() => {
    const rnd = mulberry32(42);
    const mat4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    // perles
    const pearlPos: THREE.Matrix4[] = [];
    TIERS.forEach((t, i) => {
      const n = Math.floor((Math.PI * 2 * t.r) / 0.066);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        p.set(Math.cos(a) * (t.r + 0.012), tierBase(i) + 0.03, Math.sin(a) * (t.r + 0.012));
        pearlPos.push(new THREE.Matrix4().compose(p, q.identity(), s.setScalar(1)));
      }
    });
    // pointes de coulures (gouttes arrondies)
    const dropPos: { m: THREE.Matrix4; tier: number }[] = [];
    geo.drips.forEach((d, i) => {
      d.tips.forEach((tip) => {
        p.copy(tip).add(new THREE.Vector3(0, tierBase(i), 0));
        dropPos.push({ m: new THREE.Matrix4().compose(p, q.identity(), s.set(0.85, 1.05, 0.85)), tier: i });
      });
    });
    // feuilles d'or
    const flakes: THREE.Matrix4[] = [];
    for (let k = 0; k < 70; k++) {
      const i = rnd() < 0.75 ? 1 : rnd() < 0.5 ? 0 : 2;
      const t = TIERS[i];
      const a = rnd() * Math.PI * 2;
      const y = tierBase(i) + 0.12 + rnd() * (t.h - 0.3);
      p.set(Math.cos(a) * (t.r + 0.006), y, Math.sin(a) * (t.r + 0.006));
      const n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rnd() * 6));
      const sc = 0.025 + rnd() * 0.04;
      flakes.push(new THREE.Matrix4().compose(p, q, s.set(sc, sc * (0.6 + rnd() * 0.6), sc)));
    }
    // truffes au chocolat sur le présentoir
    const truffles: THREE.Matrix4[] = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      p.set(Math.cos(a) * 1.43, STAND_TOP + 0.075, Math.sin(a) * 1.43);
      truffles.push(new THREE.Matrix4().compose(p, q.identity(), s.setScalar(1)));
    }
    // roses en cascade + couronne au sommet
    const roseMats: THREE.Matrix4[] = [];
    const roseCols: THREE.Color[] = [];
    const leafMats: THREE.Matrix4[] = [];
    const palette = ['#9e0f26', '#c4153a', '#f3b2c1', '#fff4ef', '#b3122f', '#e88aa0'];
    const place = (pos: THREE.Vector3, dir: THREE.Vector3, scale: number, col: string) => {
      q.setFromUnitVectors(up, dir.clone().normalize());
      roseMats.push(new THREE.Matrix4().compose(pos, q.clone(), s.setScalar(scale).clone()));
      roseCols.push(new THREE.Color(col));
      for (let l = 0; l < 2; l++) {
        const side = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(l ? 1 : -1);
        const lp = pos.clone().addScaledVector(side, scale * 0.55).addScaledVector(dir, -scale * 0.1);
        const ld = dir.clone().multiplyScalar(0.4).add(side).normalize();
        q.setFromUnitVectors(up, ld);
        leafMats.push(new THREE.Matrix4().compose(lp, q.clone(), s.setScalar(scale * 0.7).clone()));
      }
    };
    const cascade = 15;
    for (let k = 0; k < cascade; k++) {
      const f = k / (cascade - 1);
      const y = THREE.MathUtils.lerp(TOP - 0.05, STAND_TOP + 0.12, f);
      let tierIdx = 0;
      for (let i = 0; i < 3; i++) if (y >= tierBase(i)) tierIdx = i;
      const r = TIERS[tierIdx].r;
      const a = THREE.MathUtils.lerp(-0.2, 0.85, f) + (rnd() - 0.5) * 0.15 + Math.PI * 0.5 - 0.35;
      const local = y - tierBase(tierIdx);
      const nearTop = local > TIERS[tierIdx].h - 0.12;
      const dir = new THREE.Vector3(Math.cos(a), nearTop ? 0.9 : 0.35, Math.sin(a));
      const pos = new THREE.Vector3(Math.cos(a) * (r + 0.02), y, Math.sin(a) * (r + 0.02));
      place(pos, dir, 0.2 + rnd() * 0.12, palette[Math.floor(rnd() * palette.length)]);
    }
    // bouquet sur l'étage supérieur, entre les bougies
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3 + Math.PI / 6;
      const pos = new THREE.Vector3(Math.cos(a) * 0.5, TOP + 0.02, Math.sin(a) * 0.5);
      place(pos, new THREE.Vector3(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6), 0.17, palette[k % palette.length]);
    }
    // fleurs au pied de chaque étage (couronnes)
    for (let i = 0; i < 2; i++) {
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + i;
        const r = TIERS[i + 1].r + 0.12;
        const pos = new THREE.Vector3(Math.cos(a) * r, tierBase(i + 1) + 0.02, Math.sin(a) * r);
        place(pos, new THREE.Vector3(Math.cos(a) * 0.8, 1, Math.sin(a) * 0.8), 0.15, palette[(k + i) % palette.length]);
      }
    }
    return { pearlPos, dropPos, flakes, truffles, roseMats, roseCols, leafMats };
  }, [geo]);

  const roseGeo = useMemo(() => roseGeometry('high'), []);
  const leafGeo = useMemo(() => leafGeometry(), []);
  const flakeGeo = useMemo(() => new THREE.CircleGeometry(1, 5), []);
  const rose = useMemo(() => {
    const r = createRoseMaterial('uniform', 0.45);
    r.uniforms.uOpen.value = 0.75;
    return r;
  }, []);

  const setInstances = (mesh: THREE.InstancedMesh | null, list: THREE.Matrix4[], colors?: THREE.Color[]) => {
    if (!mesh) return;
    list.forEach((mm, i) => mesh.setMatrixAt(i, mm));
    if (colors) colors.forEach((c, i) => mesh.setColorAt(i, c));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  };

  const flameU = useMemo(
    () => CANDLES.map((_, i) => ({ uTime: { value: 0 }, uSeed: { value: i * 1.37 }, uLit: { value: 0 } })),
    [],
  );

  const smoke = useMemo(() => {
    const per = pcount(70, 24);
    const n = per * CANDLES.length;
    const origin = new Float32Array(n * 3);
    const rand = new Float32Array(n * 4);
    CANDLES.forEach((c, ci) => {
      for (let k = 0; k < per; k++) {
        const i = ci * per + k;
        origin.set([c.x, TOP + c.h + 0.04, c.z], i * 3);
        rand.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aOrigin', new THREE.BufferAttribute(origin, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
    return { geometry: g, uniforms: { uTime: { value: 0 }, uOutAt: { value: 1e9 }, uPixelRatio: { value: 1 } } };
  }, []);

  useSceneFrame('cake', group, (t, { camera, clock, scene, dt }) => {
    applyAtmosphere(scene, '#040203', 0.045, '#040203');
    const time = clock.elapsedTime;
    const st = store();

    // état d'extinction
    if (st.candlesOut && !wasOut.current) {
      wasOut.current = true;
      outAt.current = time;
      confettiStart.current = time + 0.9;
      celebrateStart.current = time + 0.7;
    } else if (!st.candlesOut && wasOut.current) {
      wasOut.current = false;
      outAt.current = 1e9;
      confettiStart.current = 1e9;
      celebrateStart.current = 1e9;
    }
    const sinceOut = time - outAt.current;
    const celebrate = clamp01((time - celebrateStart.current) / 2.5);

    // allumage progressif des bougies au défilement
    const lit = CANDLES.map((_, i) => {
      const ignite = remap(t, 0.03 + i * 0.012, 0.07 + i * 0.012);
      const blown = sinceOut > 0 ? 1 - clamp01((sinceOut - i * 0.05) / 0.25) : 1;
      return ignite * blown;
    });
    const litAvg = lit.reduce((a, b) => a + b, 0) / lit.length;
    flameU.forEach((u, i) => {
      u.uTime.value = time;
      u.uLit.value = lit[i];
    });
    flames.current.forEach((f, i) => {
      if (!f) return;
      const flick = 1 + Math.sin(time * 13 + i) * 0.05 + Math.sin(time * 29 + i * 2) * 0.03;
      f.scale.set(0.11 * (0.6 + 0.4 * lit[i]), 0.27 * lit[i] * flick + 0.0001, 1);
      f.rotation.y = Math.atan2(camera.position.x - f.position.x, camera.position.z - f.position.z);
      f.visible = lit[i] > 0.01;
    });
    flameGlow.current = litAvg * 0.9;
    if (candleLight.current) {
      candleLight.current.intensity = litAvg * (7 + Math.sin(time * 11) * 0.6 + Math.sin(time * 23) * 0.4);
    }
    // lumières de fête après l'extinction
    if (partyA.current && partyB.current && topSpot.current) {
      partyA.current.intensity = celebrate * 12;
      partyB.current.intensity = celebrate * 12;
      partyA.current.position.set(Math.cos(time * 0.7) * 4, 3.5, Math.sin(time * 0.7) * 4);
      partyB.current.position.set(Math.cos(time * 0.7 + Math.PI) * 4, 2.5, Math.sin(time * 0.7 + Math.PI) * 4);
      topSpot.current.intensity = 6 + celebrate * 40;
    }
    dustOpacity.current = 0.25 + celebrate * 0.75;
    smoke.uniforms.uTime.value = time;
    smoke.uniforms.uOutAt.value = outAt.current;
    smoke.uniforms.uPixelRatio.value = 1.5;
    ambience.bloom = 1.2;

    // apparition du gâteau
    const appear = easeInOutCubic(remap(t, 0.0, 0.16));
    if (cake.current) {
      const r = rot.current;
      if (!r.dragging) {
        r.angle += r.vel;
        r.vel *= Math.pow(0.04, dt);
      }
      cake.current.rotation.y = r.angle;
      cake.current.position.y = (1 - appear) * -0.6;
    }

    // caméra : rotation cinématographique à 360° autour du gâteau
    const e = easeInOutCubic(remap(t, 0.02, 0.96));
    const ang = -0.25 + e * Math.PI * 2;
    // gâteau entier à l'écran ; sur téléphone il remonte au-dessus du panneau
    const fit = fitDistance(camera, 3.7, 4.5, 42);
    const radius = THREE.MathUtils.lerp(fit * 1.33, fit, Math.min(1, e * 1.6));
    const height = THREE.MathUtils.lerp(5.2, 2.9, Math.min(1, e * 1.4));
    const lift = portraitLift(camera, radius, 42, 0.16);
    setCamera(camera, [Math.sin(ang) * radius, height - lift, Math.cos(ang) * radius], [0, 2.15 - lift, 0], 42, 0.2);
    focus.target.set(0, TOP, 0);
    focus.bokeh = 1.5;
  });

  const reflections = qualityRef.settings.reflections;

  return (
    <group ref={group}>
      {/* sol de marbre sombre */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <circleGeometry args={[30, 64]} />
        {reflections ? (
          <MeshReflectorMaterial
            resolution={qualityRef.settings.reflectRes}
            mixBlur={1}
            mixStrength={1.2}
            blur={[300, 80]}
            roughness={0.6}
            depthScale={1}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color="#0d0809"
            metalness={0.5}
            mirror={0.6}
          />
        ) : (
          <meshStandardMaterial color="#0d0809" roughness={0.3} metalness={0.4} />
        )}
      </mesh>

      <GoldDust count={600} box={[14, 7, 14]} position={[0, 3, 0]} size={2.2} opacityRef={dustOpacity} />

      {/* lumières */}
      <hemisphereLight args={['#ffe2c8', '#1a0a0f', 0.12]} />
      <pointLight ref={candleLight} position={[0, TOP + 0.75, 0]} color="#ffb260" distance={14} decay={1.4} intensity={0} />
      <directionalLight position={[-5, 4, -6]} intensity={0.6} color="#7f9cff" />
      <spotLight ref={topSpot} position={[0, 9, 3]} angle={0.42} penumbra={0.9} color="#ffe6cc" intensity={6} distance={20} />
      <pointLight ref={partyA} color="#ff7aa8" intensity={0} distance={12} />
      <pointLight ref={partyB} color="#ffd27a" intensity={0} distance={12} />

      <group ref={cake}>
        {/* présentoir */}
        <mesh geometry={geo.stand} material={brushedGoldMaterial()} />
        {/* étages */}
        {TIERS.map((tier, i) => (
          <group key={i} position={[0, tierBase(i), 0]}>
            <mesh geometry={geo.tiers[i]} material={m.frosting[i]} />
            <mesh geometry={geo.drips[i].geometry} material={m.drips[i]} />
            {/* ruban doré */}
            <mesh position={[0, 0.1, 0]} rotation={[Math.PI / 2, 0, 0]} material={goldMaterial()}>
              <torusGeometry args={[tier.r + 0.008, 0.014, 8, 128]} />
            </mesh>
            <mesh position={[0, 0.135, 0]} rotation={[Math.PI / 2, 0, 0]} material={goldMaterial()}>
              <torusGeometry args={[tier.r + 0.006, 0.007, 6, 128]} />
            </mesh>
          </group>
        ))}
        {/* gouttes au bout des coulures */}
        {[0, 1, 2].map((ti) => {
          const list = instances.dropPos.filter((d) => d.tier === ti).map((d) => d.m);
          return (
            <instancedMesh
              key={ti}
              ref={(mm) => setInstances(mm, list)}
              args={[undefined, undefined, Math.max(1, list.length)]}
              material={m.drips[ti]}
            >
              <sphereGeometry args={[0.04, 12, 10]} />
            </instancedMesh>
          );
        })}
        {/* perles nacrées */}
        <instancedMesh ref={(mm) => setInstances(mm, instances.pearlPos)} args={[undefined, undefined, instances.pearlPos.length]} material={m.pearl}>
          <sphereGeometry args={[0.03, 14, 10]} />
        </instancedMesh>
        {/* feuilles d'or */}
        <instancedMesh
          ref={(mm) => setInstances(mm, instances.flakes)}
          args={[flakeGeo, m.goldLeaf, instances.flakes.length]}
        />
        {/* truffes */}
        <instancedMesh ref={(mm) => setInstances(mm, instances.truffles)} args={[undefined, undefined, instances.truffles.length]} material={m.cocoa}>
          <sphereGeometry args={[0.075, 16, 12]} />
        </instancedMesh>
        {/* roses et feuillage */}
        <instancedMesh
          ref={(mm) => setInstances(mm, instances.roseMats, instances.roseCols)}
          args={[roseGeo, rose.material, instances.roseMats.length]}
        />
        <instancedMesh ref={(mm) => setInstances(mm, instances.leafMats)} args={[leafGeo, m.leaf, instances.leafMats.length]} />

        {/* inscription */}
        <Text
          font={FONT_SCRIPT}
          fontSize={0.2}
          position={[0, tierBase(1) + TIERS[1].h * 0.42, TIERS[1].r + 0.012]}
          // rayon négatif = cylindre derrière le texte : l'inscription épouse le gâteau
          {...({ curveRadius: -(TIERS[1].r + 0.012) } as object)}
          anchorX="center"
          anchorY="middle"
          material={goldMaterial()}
        >
          {cfg.texts.cakeInscription}
        </Text>

        {/* bougies */}
        {CANDLES.map((c, i) => (
          <group key={i} position={[c.x, TOP, c.z]}>
            <mesh position={[0, c.h / 2, 0]} material={m.candle}>
              <cylinderGeometry args={[0.032, 0.035, c.h, 20]} />
            </mesh>
            <mesh position={[0, c.h + 0.02, 0]} material={m.wick}>
              <cylinderGeometry args={[0.004, 0.005, 0.045, 6]} />
            </mesh>
            <mesh
              ref={(el) => {
                flames.current[i] = el;
              }}
              position={[0, c.h + 0.13, 0]}
            >
              <planeGeometry args={[1, 1]} />
              <shaderMaterial
                vertexShader={flameVert}
                fragmentShader={flameFrag}
                uniforms={flameU[i]} onUpdate={keepUniforms(flameU[i])}
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
        <Glow position={[0, TOP + 0.55, 0]} scale={2.2} color="#ffb060" opacityRef={flameGlow} />
        <points geometry={smoke.geometry} frustumCulled={false}>
          <shaderMaterial vertexShader={smokeVert} fragmentShader={smokeFrag} uniforms={smoke.uniforms} onUpdate={keepUniforms(smoke.uniforms)} transparent depthWrite={false} />
        </points>
      </group>

      {/* célébration */}
      <Confetti startRef={confettiStart} position={[0, TOP + 0.6, 0]} power={6.5} />
      <Fireworks active={() => store().candlesOut && activeSection() === 'cake'} center={[0, 8, -22]} spread={[30, 6, 8]} scale={5} interval={1.1} />
      <Balloons startRef={celebrateStart} count={14} radius={3.6} />
      <FloatingHearts startRef={celebrateStart} count={22} area={[9, 9]} base={-1} />
    </group>
  );
}

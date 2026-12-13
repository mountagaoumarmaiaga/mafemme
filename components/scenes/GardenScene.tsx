'use client';
/**
 * Scène 7 — « Un monde de roses »
 * Jardin nocturne : des milliers de roses (rouges, blanches, roses) qui
 * s'épanouissent au passage de la caméra, chemin lumineux, lanternes
 * suspendues, papillons lumineux, fontaine, et un immense cœur de roses.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus, portraitAmount } from '@/components/canvas/sceneUtils';
import { easeInOutCubic, remap } from '@/lib/timeline';
import { roseGeometry, leafGeometry, heartShape, mulberry32 } from '@/lib/three/geometries';
import { createRoseMaterial, goldMaterial } from '@/lib/three/materials';
import { noiseTexture } from '@/lib/three/canvasTextures';
import { qualityRef, pcount } from '@/lib/quality';
import { Starfield } from '@/components/three/Starfield';
import { Petals, GoldDust, Glow } from '@/components/three/Particles';
import { ROTATE } from '@/lib/three/glsl';
import { keepUniforms } from '@/lib/three/uniforms';

const PATH_START = 10;
const PATH_END = -30;
const HEART_Z = -37;
const FOUNTAIN_Z = -17;
const ARCHES = [2, -6, -24, -30];

/** Abscisse du chemin (légères courbes) */
const pathX = (z: number) => Math.sin(z * 0.11) * 0.9 * (z > FOUNTAIN_Z - 4 && z < FOUNTAIN_Z + 4 ? 0.3 : 1);

/* ─────────── Ciel nocturne ─────────── */
const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const skyFrag = /* glsl */ `
  varying vec3 vDir;
  void main() {
    float h = vDir.y;
    vec3 col = mix(vec3(0.07, 0.05, 0.12), vec3(0.01, 0.015, 0.05), smoothstep(0.0, 0.6, h));
    col = mix(vec3(0.12, 0.06, 0.12), col, smoothstep(-0.05, 0.12, h));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ─────────── Eau de la fontaine ─────────── */
const waterFrag = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    // ondes concentriques douces, qui s'estompent vers le bord du bassin
    float ripple = sin(r * 34.0 - uTime * 2.4) * 0.5 + 0.5;
    ripple = pow(ripple, 3.0) * smoothstep(1.0, 0.15, r);
    // reflets : petits éclats ronds et rares qui scintillent en douceur
    // (et non des carrés blancs qui clignotent)
    vec2 g = vUv * 70.0;
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    float rnd = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    float on = smoothstep(0.9, 1.0, rnd);
    float tw = 0.5 + 0.5 * sin(uTime * (2.0 + rnd * 3.0) + rnd * 40.0);
    float sparkle = on * tw * tw * smoothstep(0.28, 0.0, length(f)) * smoothstep(1.0, 0.3, r);
    vec3 col = mix(vec3(0.015, 0.035, 0.075), vec3(0.04, 0.08, 0.14), r);
    col += vec3(0.35, 0.32, 0.4) * ripple * 0.12 + vec3(1.0, 0.86, 0.62) * sparkle * 1.2;
    float a = smoothstep(1.0, 0.96, r);
    gl_FragColor = vec4(col, a);
  }
`;
const quadVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const jetVert = /* glsl */ `
  attribute vec4 aRand;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vAlpha;
  void main() {
    float t = fract(uTime * (0.45 + aRand.x * 0.2) + aRand.y);
    float ang = aRand.z * 6.2831;
    vec3 p;
    if (aRand.w < 0.45) {
      // jet central : monte puis retombe en couronne dans la vasque supérieure
      vec3 v = vec3(cos(ang) * 0.35, 2.4, sin(ang) * 0.35);
      p = vec3(0.0, 2.05, 0.0) + v * t + vec3(0.0, -3.6, 0.0) * t * t;
    } else {
      // nappe qui déborde de la vasque vers le bassin
      float r = 0.72 + t * 0.35;
      p = vec3(cos(ang) * r, 1.32 - t * t * 0.9, sin(ang) * r);
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vAlpha = smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.8, t);
    gl_PointSize = (0.9 + aRand.x * 1.3) * uPixelRatio * (12.0 / max(0.5, -mv.z));
  }
`;
const jetFrag = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * vAlpha * 0.7;
    gl_FragColor = vec4(vec3(0.75, 0.88, 1.0) * a * 1.6, a);
  }
`;

/* ─────────── Papillons lumineux ─────────── */
const flyVert = /* glsl */ `
  ${ROTATE}
  attribute vec4 aSeed;
  uniform float uTime;
  varying vec2 vUv;
  varying float vHue;
  vec3 pathAt(float t) {
    return vec3(
      sin(t * 0.31 + aSeed.x * 6.28) * (2.5 + aSeed.y * 3.0),
      1.2 + sin(t * 0.53 + aSeed.z * 6.28) * 0.6 + aSeed.w * 1.4,
      -aSeed.y * 40.0 + 6.0 + cos(t * 0.27 + aSeed.w * 6.28) * 3.0
    );
  }
  void main() {
    vUv = uv;
    vHue = aSeed.z;
    float t = uTime + aSeed.x * 100.0;
    vec3 c = pathAt(t);
    vec3 dir = normalize(pathAt(t + 0.05) - c + vec3(0.0001));
    float flap = sin(uTime * (14.0 + aSeed.y * 6.0) + aSeed.z * 30.0) * 1.05;
    vec3 p = position;
    float side = sign(p.x);
    float r = abs(p.x);
    p = vec3(side * r * cos(flap), r * sin(flap) * 1.0, p.z);
    float yaw = atan(dir.x, dir.z);
    mat3 R = rotAxis(vec3(0.0, 1.0, 0.0), yaw);
    vec3 world = c + R * (p * 0.16);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;
const flyFrag = /* glsl */ `
  varying vec2 vUv;
  varying float vHue;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float x = abs(p.x);
    // deux lobes d'ailes
    float upper = smoothstep(0.75, 0.55, length((vec2(x, p.y) - vec2(0.45, 0.25)) * vec2(1.0, 1.15)));
    float lower = smoothstep(0.5, 0.32, length((vec2(x, p.y) - vec2(0.35, -0.35)) * vec2(1.1, 1.0)));
    float body = smoothstep(0.06, 0.0, x) * smoothstep(0.7, 0.4, abs(p.y));
    float wing = max(upper, lower);
    float veins = 0.75 + 0.25 * sin((x * 6.0 + p.y * 3.0) * 6.0);
    vec3 col = mix(vec3(0.55, 0.8, 1.0), vec3(1.0, 0.75, 0.45), vHue);
    float a = max(wing * veins * smoothstep(0.0, 0.08, x), body);
    gl_FragColor = vec4(col * a * 2.0, a * 0.9);
  }
`;

export function GardenScene() {
  const group = useRef<THREE.Group>(null);
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const heartGlow = useRef(0);

  const roseGeo = useMemo(() => roseGeometry(qualityRef.tier === 'low' ? 'low' : 'high'), []);
  const leafGeo = useMemo(() => leafGeometry(), []);
  const bushRose = useMemo(() => createRoseMaterial('approach', 0.5), []);
  const heartRose = useMemo(() => createRoseMaterial('uniform', 0.45), []);
  const leafMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1f3d1c', roughness: 0.6, side: THREE.DoubleSide }), []);
  // silhouette d'arbres et de collines tout autour du jardin (texture dessinée)
  const treeline = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    // collines douces
    ctx.beginPath();
    ctx.moveTo(0, 256);
    for (let x = 0; x <= 2048; x += 16) {
      const y = 170 - 26 * Math.sin(x * 0.004 + 1.3) - 14 * Math.sin(x * 0.011 + 0.4);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(2048, 256);
    ctx.fill();
    // houppiers ronds et cyprès
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * 2048;
      const base = 172 - 26 * Math.sin(x * 0.004 + 1.3) - 14 * Math.sin(x * 0.011 + 0.4);
      if (rnd() < 0.25) {
        const h = 40 + rnd() * 70;
        ctx.beginPath();
        ctx.ellipse(x, base - h * 0.5, 6 + rnd() * 5, h * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const r = 10 + rnd() * 22;
        ctx.beginPath();
        ctx.arc(x, base - r * 0.6, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    const geometry = new THREE.CylinderGeometry(52, 52, 11, 96, 1, true);
    const material = new THREE.MeshBasicMaterial({ color: '#06050b', alphaMap: tex, transparent: true, side: THREE.BackSide, depthWrite: false });
    return { geometry, material };
  }, []);

  const groundTex = useMemo(() => {
    const t = noiseTexture(256, 1.6);
    t.repeat.set(30, 30);
    return t;
  }, []);

  /* Rosiers répartis en tronçons (pour l'élimination hors champ) */
  const chunks = useMemo(() => {
    const rnd = mulberry32(7);
    const totalRoses = qualityRef.settings.roses;
    const bushes: { x: number; z: number; r: number; h: number }[] = [];
    for (let z = PATH_START - 2; z > PATH_END - 6; z -= 1.25) {
      for (const side of [-1, 1]) {
        const px = pathX(z);
        const nearFountain = Math.abs(z - FOUNTAIN_Z) < 4.5;
        const offset = nearFountain ? 4.2 : 1.7;
        bushes.push({ x: px + side * (offset + rnd() * 0.6), z: z + rnd() * 0.6, r: 0.55 + rnd() * 0.35, h: 0.7 + rnd() * 0.5 });
        if (rnd() < 0.85) bushes.push({ x: px + side * (offset + 1.6 + rnd() * 2.5), z: z + rnd() * 0.8, r: 0.7 + rnd() * 0.5, h: 0.9 + rnd() * 0.7 });
        if (rnd() < 0.6) bushes.push({ x: px + side * (offset + 4.5 + rnd() * 4), z: z + rnd(), r: 0.8 + rnd() * 0.6, h: 1 + rnd() * 0.8 });
      }
    }
    const perBush = Math.max(6, Math.floor(totalRoses / bushes.length));
    const palette = [
      ['#8e0a1f', 0.38],
      ['#b5122e', 0.24],
      ['#fdf3ef', 0.2],
      ['#f2a6ba', 0.18],
    ] as [string, number][];
    const pick = () => {
      let r = rnd();
      for (const [c, w] of palette) {
        if ((r -= w) <= 0) return c;
      }
      return palette[0][0];
    };
    const nChunks = 8;
    const out = Array.from({ length: nChunks }, () => ({ roses: [] as THREE.Matrix4[], colors: [] as THREE.Color[], leaves: [] as THREE.Matrix4[] }));
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const n = new THREE.Vector3();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (const b of bushes) {
      const ci = Math.min(nChunks - 1, Math.max(0, Math.floor(((PATH_START - b.z) / (PATH_START - PATH_END + 6)) * nChunks)));
      const ch = out[ci];
      const leaves = Math.round(perBush * 1.6);
      for (let k = 0; k < leaves; k++) {
        const u = rnd() * Math.PI * 2;
        const v = rnd() * 0.9;
        n.set(Math.cos(u) * Math.sin(v * 1.5), Math.cos(v * 1.5) * 0.9 + 0.1, Math.sin(u) * Math.sin(v * 1.5)).normalize();
        p.set(b.x + n.x * b.r * (0.6 + rnd() * 0.45), Math.max(0.05, n.y * b.h * (0.5 + rnd() * 0.5)), b.z + n.z * b.r * (0.6 + rnd() * 0.45));
        q.setFromUnitVectors(up, n.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize());
        ch.leaves.push(new THREE.Matrix4().compose(p, q, s.setScalar(0.16 + rnd() * 0.1)));
      }
      for (let k = 0; k < perBush; k++) {
        const u = rnd() * Math.PI * 2;
        const v = Math.pow(rnd(), 0.7) * 0.85;
        n.set(Math.cos(u) * Math.sin(v * 1.5), Math.cos(v * 1.5), Math.sin(u) * Math.sin(v * 1.5)).normalize();
        p.set(b.x + n.x * b.r * 0.95, n.y * b.h + 0.05, b.z + n.z * b.r * 0.95);
        q.setFromUnitVectors(up, n.clone().lerp(up, 0.35).normalize());
        ch.roses.push(new THREE.Matrix4().compose(p, q, s.setScalar(0.13 + rnd() * 0.07)));
        ch.colors.push(new THREE.Color(pick()));
      }
    }
    return out;
  }, []);

  /* Le grand cœur de roses */
  const heart = useMemo(() => {
    const rnd = mulberry32(99);
    const count = Math.round(pcount(1100, 380));
    const pts = heartShape(1).getPoints(80);
    const inside = (x: number, y: number) => {
      let c = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        if (pts[i].y > y !== pts[j].y > y && x < ((pts[j].x - pts[i].x) * (y - pts[i].y)) / (pts[j].y - pts[i].y) + pts[i].x) c = !c;
      }
      return c;
    };
    const mats: THREE.Matrix4[] = [];
    const cols: THREE.Color[] = [];
    const q = new THREE.Quaternion();
    const scale = 3.2;
    let guard = 0;
    while (mats.length < count && guard++ < count * 30) {
      const x = (rnd() - 0.5) * 2.1;
      const y = rnd() * 1.25 - 0.25;
      if (!inside(x, y)) continue;
      const bulge = Math.sqrt(Math.max(0, 1 - (x * x) / 1.2)) * 0.45;
      const p = new THREE.Vector3(x * scale, 0.3 + (y + 0.25) * scale, (rnd() - 0.3) * 0.25 + bulge);
      const dir = new THREE.Vector3(x * 0.4, (y - 0.4) * 0.3, 1).normalize();
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      mats.push(new THREE.Matrix4().compose(p, q.clone(), new THREE.Vector3().setScalar(0.24 + rnd() * 0.08)));
      const r = rnd();
      cols.push(new THREE.Color(r < 0.75 ? '#a30c25' : r < 0.9 ? '#d01c40' : '#f0b6c4'));
    }
    return { mats, cols };
  }, []);

  const fountain = useMemo(() => {
    const basin = new THREE.LatheGeometry(
      [
        [0, 0],
        [1.9, 0],
        [2.0, 0.1],
        [2.0, 0.5],
        [1.85, 0.55],
        [1.8, 0.2],
        [0, 0.2],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      64,
    );
    const column = new THREE.LatheGeometry(
      [
        [0, 0.2],
        [0.35, 0.2],
        [0.22, 0.5],
        [0.16, 1.0],
        [0.25, 1.15],
        [0.78, 1.25],
        [0.8, 1.36],
        [0.7, 1.38],
        [0.2, 1.3],
        [0.12, 1.6],
        [0.18, 1.9],
        [0.06, 2.05],
        [0, 2.05],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      48,
    );
    const n = pcount(1400, 400);
    const rand = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) rand.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    const jets = new THREE.BufferGeometry();
    jets.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    jets.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
    return { basin, column, jets };
  }, []);
  const stone = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b8ada0', roughness: 0.85 }), []);
  const waterU = useMemo(() => ({ uTime: { value: 0 } }), []);
  const jetU = useMemo(() => ({ uTime: { value: 0 }, uPixelRatio: { value: 1.5 } }), []);

  /* Chemin lumineux : galets lumineux de part et d'autre */
  const pathLights = useMemo(() => {
    const list: THREE.Matrix4[] = [];
    for (let z = PATH_START; z > PATH_END - 2; z -= 0.9) {
      if (Math.abs(z - FOUNTAIN_Z) < 3.2) continue;
      for (const s of [-1, 1]) {
        list.push(new THREE.Matrix4().makeTranslation(pathX(z) + s * 0.95, 0.04, z));
      }
    }
    return list;
  }, []);
  const pathGeo = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let z = PATH_START + 2; z > HEART_Z + 3; z -= 0.5) pts.push(new THREE.Vector3(pathX(z), 0.012, z));
    const curve = new THREE.CatmullRomCurve3(pts);
    const segs = 200;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const p = curve.getPointAt(i / segs);
      const tg = curve.getTangentAt(i / segs);
      const side = new THREE.Vector3(-tg.z, 0, tg.x).normalize();
      pos.push(p.x + side.x * 0.8, p.y, p.z + side.z * 0.8, p.x - side.x * 0.8, p.y, p.z - side.z * 0.8);
      uv.push(0, i / 4, 1, i / 4);
      if (i < segs) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);

  const butterflies = useMemo(() => {
    const n = pcount(40, 12);
    const base = new THREE.PlaneGeometry(2, 1.6, 4, 1);
    base.rotateX(-Math.PI / 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = n;
    return { geometry: g, uniforms: { uTime: { value: 0 } } };
  }, []);

  const lanternMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#ffe1b0', emissive: new THREE.Color('#ffae55'), emissiveIntensity: 3, roughness: 0.6 }),
    [],
  );
  const ironMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#15110e', roughness: 0.5, metalness: 0.7 }), []);
  const pathLightMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#fff0d0', emissive: new THREE.Color('#ffcf80'), emissiveIntensity: 2.6 }),
    [],
  );

  const setInst = (m: THREE.InstancedMesh | null, list: THREE.Matrix4[], cols?: THREE.Color[]) => {
    if (!m) return;
    list.forEach((mm, i) => m.setMatrixAt(i, mm));
    cols?.forEach((c, i) => m.setColorAt(i, c));
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    if (m.boundingSphere) m.boundingSphere.radius += 1;
  };

  const tmp = useMemo(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3() }), []);
  const lanternPositions = useMemo(() => ARCHES.map((z) => new THREE.Vector3(pathX(z), 3.05, z)), []);

  useSceneFrame('garden', group, (t, { camera, clock, scene }) => {
    applyAtmosphere(scene, '#05040b', 0.028, '#0b0814');
    ambience.bloom = 1.15;
    const time = clock.elapsedTime;
    waterU.uTime.value = time;
    jetU.uTime.value = time;
    butterflies.uniforms.uTime.value = time;

    const e = easeInOutCubic(remap(t, 0, 0.92));
    const z = THREE.MathUtils.lerp(PATH_START + 1, HEART_Z + 9.5, e);
    const sway = Math.sin(time * 0.6) * 0.05;
    tmp.pos.set(pathX(z) * 0.7 + (Math.abs(z - FOUNTAIN_Z) < 5 ? -0.9 * (1 - Math.abs(z - FOUNTAIN_Z) / 5) : 0), 1.65 + sway, z);
    const ahead = z - 7;
    const toHeart = remap(t, 0.55, 0.9);
    tmp.look.set(pathX(ahead) * (1 - toHeart), THREE.MathUtils.lerp(1.3, 2.9, toHeart), THREE.MathUtils.lerp(ahead, HEART_Z, toHeart));
    // téléphone vertical : point de vue un peu plus haut et en retrait, pour
    // que la fontaine et les roses ne remplissent pas tout l'écran
    const pa = portraitAmount(camera);
    tmp.pos.y += pa * 0.9;
    tmp.pos.z += pa * 1.6;
    setCamera(camera, tmp.pos, tmp.look, 50, 0.2);
    focus.target.copy(tmp.look);
    focus.bokeh = 2;

    // le cœur s'épanouit à l'approche
    heartRose.uniforms.uOpen.value = 0.15 + 0.85 * easeInOutCubic(remap(t, 0.6, 0.95));
    heartRose.uniforms.uGlow.value = 0.15 * remap(t, 0.8, 1);
    heartGlow.current = 0.25 + 0.75 * remap(t, 0.65, 1);

    // trois lumières réelles suivent les lanternes les plus proches
    const sorted = [...lanternPositions].sort((a, b) => Math.abs(a.z - z + 4) - Math.abs(b.z - z + 4));
    lights.current.forEach((l, i) => {
      if (!l) return;
      const lp = sorted[i] ?? lanternPositions[0];
      l.position.set(lp.x, lp.y - 0.3, lp.z);
      l.intensity = 9 + Math.sin(time * 3 + i) * 0.6;
    });
  });

  return (
    <group ref={group}>
      <mesh scale={260}>
        <sphereGeometry args={[1, 32, 16]} />
        <shaderMaterial vertexShader={skyVert} fragmentShader={skyFrag} side={THREE.BackSide} depthWrite={false} />
      </mesh>
      <Starfield count={3500} radius={150} depth={60} size={1.1} galaxy />
      <Glow position={[-40, 45, -120]} scale={22} color="#e8eeff" opacity={0.9} />
      <Glow position={[-40, 45, -120]} scale={70} color="#8ea6ff" opacity={0.25} />

      {/* lisière d'arbres au loin : cache la limite du sol contre le ciel */}
      <mesh position={[0, 5.2, -15]} geometry={treeline.geometry} material={treeline.material} />
      {/* sol */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -15]}>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial color="#0f1a0d" roughness={0.95} map={groundTex} />
      </mesh>
      {/* chemin */}
      <mesh geometry={pathGeo}>
        <meshStandardMaterial color="#3a332c" roughness={0.7} map={groundTex} />
      </mesh>
      <instancedMesh ref={(m) => setInst(m, pathLights)} args={[undefined, pathLightMat, pathLights.length]}>
        <sphereGeometry args={[0.05, 10, 8]} />
      </instancedMesh>

      {/* lumières */}
      <hemisphereLight args={['#4a5a9a', '#0a0a08', 0.35]} />
      <directionalLight position={[-20, 30, -40]} intensity={0.55} color="#a9bcff" />
      {[0, 1, 2].map((i) => (
        <pointLight
          key={i}
          ref={(el) => {
            lights.current[i] = el;
          }}
          color="#ffb45e"
          distance={11}
          decay={1.5}
        />
      ))}
      <pointLight position={[0, 4, HEART_Z + 3]} intensity={30} color="#ff6b8a" distance={14} />
      <pointLight position={[0, 1.2, FOUNTAIN_Z]} intensity={6} color="#8fc0ff" distance={6} />

      {/* rosiers */}
      {chunks.map((c, i) => (
        <group key={i}>
          <instancedMesh ref={(m) => setInst(m, c.roses, c.colors)} args={[roseGeo, bushRose.material, Math.max(1, c.roses.length)]} />
          <instancedMesh ref={(m) => setInst(m, c.leaves)} args={[leafGeo, leafMat, Math.max(1, c.leaves.length)]} />
        </group>
      ))}

      {/* arches et lanternes */}
      {ARCHES.map((z, i) => (
        <group key={i} position={[pathX(z), 0, z]}>
          <mesh position={[0, 1.7, 0]} material={ironMat}>
            <torusGeometry args={[1.6, 0.04, 8, 48, Math.PI]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 1.6, 0.85, 0]} material={ironMat}>
              <cylinderGeometry args={[0.04, 0.05, 1.7, 8]} />
            </mesh>
          ))}
          <group position={[0, 3.05, 0]} scale={[1, 1, 1]}>
            <mesh position={[0, 0.35, 0]} material={goldMaterial()}>
              <cylinderGeometry args={[0.005, 0.005, 0.5, 4]} />
            </mesh>
            <mesh material={lanternMat}>
              <cylinderGeometry args={[0.17, 0.2, 0.42, 6]} />
            </mesh>
            <mesh position={[0, 0.24, 0]} material={goldMaterial()}>
              <coneGeometry args={[0.24, 0.14, 6]} />
            </mesh>
            <Glow scale={1.6} color="#ffb860" opacity={0.75} />
          </group>
        </group>
      ))}

      {/* fontaine */}
      <group position={[0, 0, FOUNTAIN_Z]}>
        <mesh geometry={fountain.basin} material={stone} />
        <mesh geometry={fountain.column} material={stone} />
        <mesh position={[0, 0.42, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.86, 64]} />
          <shaderMaterial vertexShader={quadVert} fragmentShader={waterFrag} uniforms={waterU} onUpdate={keepUniforms(waterU)} transparent />
        </mesh>
        <mesh position={[0, 1.33, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.72, 48]} />
          <shaderMaterial vertexShader={quadVert} fragmentShader={waterFrag} uniforms={waterU} onUpdate={keepUniforms(waterU)} transparent />
        </mesh>
        <points geometry={fountain.jets} frustumCulled={false}>
          <shaderMaterial vertexShader={jetVert} fragmentShader={jetFrag} uniforms={jetU} onUpdate={keepUniforms(jetU)} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </points>
      </group>

      {/* le cœur de roses */}
      <group position={[0, 0, HEART_Z]}>
        <instancedMesh ref={(m) => setInst(m, heart.mats, heart.cols)} args={[roseGeo, heartRose.material, Math.max(1, heart.mats.length)]} />
        <Glow position={[0, 2.6, -1.2]} scale={[11, 9, 1]} color="#ff5c7a" opacityRef={heartGlow} />
      </group>

      {/* papillons, lucioles, pétales */}
      <mesh geometry={butterflies.geometry} frustumCulled={false}>
        <shaderMaterial
          vertexShader={flyVert}
          fragmentShader={flyFrag}
          uniforms={butterflies.uniforms} onUpdate={keepUniforms(butterflies.uniforms)}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      <GoldDust count={900} box={[20, 4, 50]} position={[0, 1.6, -14]} size={2.6} colorA="#e9ff9a" colorB="#ffd27a" rise={0.03} />
      <Petals count={260} box={[14, 6, 50]} position={[0, 2.5, -14]} fall={0.12} scale={0.12} />
    </group>
  );
}

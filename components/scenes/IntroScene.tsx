'use client';
/**
 * Scène 1 — « Une surprise t'attend »
 * Des particules d'or se rassemblent pour former une enveloppe luxueuse en 3D,
 * scellée d'un cachet de cire en forme de cœur. Au clic, l'enveloppe s'ouvre
 * réellement, une lumière dorée s'en échappe et la caméra plonge à l'intérieur.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSceneFrame, setCamera, applyAtmosphere, focus, ambience, fitDistance, portraitAmount } from '@/components/canvas/sceneUtils';
import { introState, now } from '@/lib/scroll';
import { clamp01, easeInOutCubic, easeOutCubic } from '@/lib/timeline';
import { heartGeometry } from '@/lib/three/geometries';
import { goldMaterial } from '@/lib/three/materials';
import { pcount } from '@/lib/quality';
import { Glow, SparkBurst, GoldDust } from '@/components/three/Particles';
import { Starfield } from '@/components/three/Starfield';
import { keepUniforms } from '@/lib/three/uniforms';

const W = 3.2;
const H = 2.1;
const FLAP = H * 0.62;

function envelopeTexture(lining = false) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 672;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 1024, 672);
  if (lining) {
    g.addColorStop(0, '#5c0f1f');
    g.addColorStop(1, '#2b0610');
  } else {
    g.addColorStop(0, '#f8eedc');
    g.addColorStop(1, '#ead9b8');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 672);
  if (lining) {
    // motif damassé doré
    ctx.strokeStyle = 'rgba(232,192,122,0.35)';
    ctx.lineWidth = 1.5;
    for (let y = 0; y < 672; y += 48) {
      for (let x = (y / 48) % 2 ? 24 : 0; x < 1024; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, y - 10);
        ctx.quadraticCurveTo(x + 10, y, x, y + 10);
        ctx.quadraticCurveTo(x - 10, y, x, y - 10);
        ctx.stroke();
      }
    }
  } else {
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = `rgba(140,100,50,${Math.random() * 0.045})`;
      ctx.fillRect(Math.random() * 1024, Math.random() * 672, Math.random() * 4 + 1, 1);
    }
    ctx.strokeStyle = 'rgba(200,160,90,0.9)';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, 980, 628);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Points cibles sur la surface de l'enveloppe (pour le rassemblement des particules) */
function envelopeTargets(n: number) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.random();
    let x: number, y: number;
    if (r < 0.3) {
      // contour
      const side = Math.floor(Math.random() * 4);
      const k = Math.random();
      if (side === 0) [x, y] = [-W / 2 + k * W, -H / 2];
      else if (side === 1) [x, y] = [-W / 2 + k * W, H / 2];
      else if (side === 2) [x, y] = [-W / 2, -H / 2 + k * H];
      else [x, y] = [W / 2, -H / 2 + k * H];
    } else if (r < 0.55) {
      // arêtes du rabat
      const k = Math.random();
      const left = Math.random() < 0.5;
      x = (left ? -1 : 1) * (W / 2) * (1 - k);
      y = H / 2 - FLAP * k;
    } else {
      x = (Math.random() - 0.5) * W;
      y = (Math.random() - 0.5) * H;
    }
    out.set([x, y, 0.05 + (Math.random() - 0.5) * 0.04], i * 3);
  }
  return out;
}

const gatherVert = /* glsl */ `
  attribute vec3 aStart;
  attribute vec2 aRand;
  uniform float uGather;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uPulse;
  uniform float uScatter;
  varying float vAlpha;
  void main() {
    float d = aRand.x * 0.45;
    float g = clamp((uGather - d) / 0.55, 0.0, 1.0);
    g = g < 0.5 ? 4.0 * g * g * g : 1.0 - pow(-2.0 * g + 2.0, 3.0) / 2.0;
    // tourbillon pendant l'approche
    float ang = (1.0 - g) * (2.5 + aRand.y * 2.0);
    vec3 s = aStart;
    s.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * s.xz;
    vec3 p = mix(s, position, g);
    p += normalize(position + vec3(0.0, 0.0, 0.5)) * uPulse * 0.04 * g;
    // dispersion vers l'avant à l'ouverture
    p += vec3((aRand.y - 0.5) * 2.0, aRand.x * 2.0, 1.5 + aRand.x * 2.0) * uScatter;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.6 + 0.4 * sin(uTime * 3.0 + aRand.x * 60.0);
    vAlpha = tw * (0.35 + 0.65 * g) * (1.0 - uScatter * 0.8);
    gl_PointSize = (1.2 + aRand.y * 2.2) * uPixelRatio * (1.0 + uPulse * 0.4) * (14.0 / max(0.5, -mv.z));
  }
`;
const gatherFrag = /* glsl */ `
  uniform float uFade;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(smoothstep(0.5, 0.0, d), 2.0) * vAlpha * uFade;
    gl_FragColor = vec4(vec3(1.0, 0.78, 0.42) * a * 2.2, a);
  }
`;

const raysVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const raysFrag = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - vec2(0.5, 0.0);
    float ang = atan(p.x, p.y);
    float rays = 0.5 + 0.5 * sin(ang * 22.0 + uTime * 0.6) * sin(ang * 13.0 - uTime * 0.4);
    float fall = smoothstep(1.0, 0.0, length(p) * 1.25) * smoothstep(0.0, 0.05, vUv.y);
    float cone = smoothstep(0.9, 0.0, abs(ang));
    float a = rays * fall * cone * uIntensity;
    gl_FragColor = vec4(vec3(1.0, 0.82, 0.5) * a * 1.6, a);
  }
`;

export function IntroScene() {
  const group = useRef<THREE.Group>(null);
  const envelope = useRef<THREE.Group>(null);
  const flap = useRef<THREE.Group>(null);
  const seal = useRef<THREE.Group>(null);
  const card = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);
  const burstStart = useRef(-100);
  const glowOpacity = useRef(0);
  const dustOpacity = useRef(0);

  const paperTex = useMemo(() => envelopeTexture(false), []);
  const liningTex = useMemo(() => envelopeTexture(true), []);

  const mats = useMemo(() => {
    const paper = new THREE.MeshPhysicalMaterial({ map: paperTex, roughness: 0.75, sheen: 0.5, sheenColor: new THREE.Color('#fff4dc'), side: THREE.DoubleSide });
    const lining = new THREE.MeshStandardMaterial({ map: liningTex, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide });
    const wax = new THREE.MeshPhysicalMaterial({ color: '#8f0c1f', roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.25, sheen: 0.3, sheenColor: new THREE.Color('#ff6070') });
    const cardMat = new THREE.MeshStandardMaterial({ color: '#fff7e6', emissive: new THREE.Color('#ffcf85'), emissiveIntensity: 0, roughness: 0.6 });
    return { paper, lining, wax, cardMat };
  }, [paperTex, liningTex]);

  const geos = useMemo(() => {
    // poche avant (pentagone)
    const front = new THREE.Shape();
    front.moveTo(-W / 2, -H / 2);
    front.lineTo(W / 2, -H / 2);
    front.lineTo(W / 2, H / 2);
    front.lineTo(0, -0.08);
    front.lineTo(-W / 2, H / 2);
    front.lineTo(-W / 2, -H / 2);
    const frontGeo = new THREE.ShapeGeometry(front);
    remapUV(frontGeo);
    const flapShape = new THREE.Shape();
    flapShape.moveTo(-W / 2, 0);
    flapShape.lineTo(W / 2, 0);
    flapShape.quadraticCurveTo(0.25, -FLAP * 0.9, 0, -FLAP);
    flapShape.quadraticCurveTo(-0.25, -FLAP * 0.9, -W / 2, 0);
    const flapGeo = new THREE.ShapeGeometry(flapShape, 16);
    remapUV(flapGeo, true);
    const back = new THREE.PlaneGeometry(W, H);
    // cachet de cire : disque irrégulier + cœur en relief
    const disc = new THREE.CylinderGeometry(0.34, 0.36, 0.06, 48, 1);
    const pos = disc.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        z = pos.getZ(i);
      const a = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      if (r > 0.2) {
        const k = 1 + Math.sin(a * 7) * 0.04 + Math.sin(a * 13 + 1) * 0.025;
        pos.setX(i, x * k);
        pos.setZ(i, z * k);
      }
    }
    disc.computeVertexNormals();
    disc.rotateX(Math.PI / 2);
    const heart = heartGeometry(0.32, 0.04, 0.025);
    return { frontGeo, flapGeo, back, disc, heart };
  }, []);

  const gather = useMemo(() => {
    const n = pcount(5000, 1200);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(envelopeTargets(n), 3));
    const start = new Float32Array(n * 3);
    const rand = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const r = 7 + Math.random() * 9;
      const s = Math.sqrt(1 - u * u);
      start.set([Math.cos(a) * s * r, u * r * 0.6, Math.sin(a) * s * r - 3], i * 3);
      rand.set([Math.random(), Math.random()], i * 2);
    }
    g.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 2));
    const uniforms = {
      uGather: { value: 0 },
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uPulse: { value: 0 },
      uScatter: { value: 0 },
      uFade: { value: 1 },
    };
    return { geometry: g, uniforms };
  }, []);

  const raysU = useMemo(() => ({ uTime: { value: 0 }, uIntensity: { value: 0 } }), []);

  useSceneFrame('intro', group, (t, { camera, clock, scene, dt }) => {
    applyAtmosphere(scene, '#000000', 0);
    ambience.bloom = 1.2;
    const time = now();
    const started = introState.startedAt > 0 ? time - introState.startedAt : 0;
    const opened = introState.openAt > 0 ? time - introState.openAt : -1;
    introState.pulse = Math.max(0, introState.pulse - dt * 2.8);

    // 1. Rassemblement des particules (0.8 s → 5.5 s après l'écran noir)
    const gatherP = introState.startedAt > 0 ? clamp01((started - 0.8) / 4.7) : 0;
    const reveal = clamp01((started - 4.2) / 2.2);
    gather.uniforms.uGather.value = gatherP;
    gather.uniforms.uTime.value = clock.elapsedTime;
    gather.uniforms.uPixelRatio.value = 1.5;
    gather.uniforms.uPulse.value = introState.pulse;

    // 2. Ouverture
    const flapP = opened > 0 ? easeInOutCubic(clamp01((opened - 0.35) / 1.5)) : 0;
    const lightP = opened > 0 ? clamp01((opened - 0.9) / 1.4) : 0;
    const cardP = opened > 0 ? easeOutCubic(clamp01((opened - 1.2) / 1.8)) : 0;
    gather.uniforms.uScatter.value = opened > 0 ? easeOutCubic(clamp01((opened - 0.9) / 2.5)) : 0;
    gather.uniforms.uFade.value = 1 - reveal * 0.55;

    // L'enveloppe émerge du noir : couleur et reflets montent progressivement
    const k = reveal;
    mats.paper.color.setScalar(k);
    mats.paper.envMapIntensity = k * 0.8;
    mats.paper.sheen = 0.5 * k;
    mats.lining.color.setScalar(k);
    mats.lining.envMapIntensity = k;
    mats.wax.color.set('#8f0c1f').multiplyScalar(k);
    mats.wax.envMapIntensity = k * 1.2;
    mats.wax.clearcoat = 0.8 * k;
    mats.cardMat.emissiveIntensity = lightP * 1.5;

    if (envelope.current) {
      const pulse = 1 + introState.pulse * 0.012;
      envelope.current.scale.setScalar(pulse);
      envelope.current.position.y = Math.sin(clock.elapsedTime * 0.8) * 0.05;
      envelope.current.rotation.x = -0.12 + Math.sin(clock.elapsedTime * 0.5) * 0.03;
      envelope.current.rotation.y = Math.sin(clock.elapsedTime * 0.35) * 0.08;
    }
    if (flap.current) flap.current.rotation.x = -flapP * Math.PI * 1.05;
    if (seal.current) {
      const sealP = opened > 0 ? clamp01((opened - 0.1) / 0.5) : 0;
      seal.current.scale.setScalar(Math.max(0.0001, 1 - easeInOutCubic(sealP)));
      seal.current.rotation.z = sealP * 1.5;
    }
    if (card.current) {
      card.current.position.y = -0.2 + cardP * 1.3;
      card.current.visible = cardP > 0.001;
    }
    if (light.current) light.current.intensity = lightP * 7;
    raysU.uTime.value = clock.elapsedTime;
    raysU.uIntensity.value = lightP;
    glowOpacity.current = lightP;
    dustOpacity.current = reveal * 0.8;
    if (opened > 1.0 && burstStart.current < 0) burstStart.current = clock.elapsedTime;
    if (opened < 0) burstStart.current = -100;

    // Caméra : légère dérive, puis plongée dans la lumière (pilotée par le défilement)
    const dive = easeInOutCubic(t);
    // l'enveloppe tient toujours dans la largeur ; sur téléphone elle remonte
    // dans le tiers haut pour laisser la place au texte et au bouton
    const base = Math.max(6.4, fitDistance(camera, W * 1.16, H * 1.3, 40));
    const z = base - dive * (base - 0.8);
    const lift = portraitAmount(camera) * 0.16 * base * (1 - dive);
    setCamera(camera, [0, 0.15 + dive * 0.75 - lift, z], [0, 0.35 + dive * 0.75 - lift, 0], 40 - dive * 8, 0.18);
    focus.target.set(0, 0, 0);
    focus.bokeh = 0;
  });

  return (
    <group ref={group}>
      <Starfield count={2500} radius={60} depth={40} size={0.9} />
      <GoldDust count={500} box={[14, 9, 10]} position={[0, 0, -2]} size={2.2} opacityRef={dustOpacity} />
      <ambientLight intensity={0.25} color="#ffe9cc" />
      <directionalLight position={[2, 3, 5]} intensity={1.6} color="#fff1dc" />
      <pointLight position={[-3, -1, 3]} intensity={6} color="#ff9fb4" distance={12} />

      <points geometry={gather.geometry} frustumCulled={false}>
        <shaderMaterial
          vertexShader={gatherVert}
          fragmentShader={gatherFrag}
          uniforms={gather.uniforms} onUpdate={keepUniforms(gather.uniforms)}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      <group ref={envelope}>
        {/* dos */}
        <mesh geometry={geos.back} material={mats.lining} position={[0, 0, -0.03]} />
        {/* carte lumineuse */}
        <mesh ref={card} material={mats.cardMat} position={[0, -0.2, -0.015]} visible={false}>
          <planeGeometry args={[W * 0.88, H * 0.86]} />
        </mesh>
        <pointLight ref={light} position={[0, 0.6, 0.6]} intensity={0} color="#ffcf85" distance={9} decay={1.6} />
        {/* poche avant */}
        <mesh geometry={geos.frontGeo} material={mats.paper} position={[0, 0, 0.0]} />
        {/* rabat (charnière sur le bord supérieur) */}
        <group ref={flap} position={[0, H / 2, 0.012]}>
          <mesh geometry={geos.flapGeo} material={mats.paper} />
          <mesh geometry={geos.flapGeo} material={mats.lining} position={[0, 0, -0.003]} />
          <group ref={seal} position={[0, -FLAP + 0.18, 0.03]}>
            <mesh geometry={geos.disc} material={mats.wax} />
            <mesh geometry={geos.heart} material={mats.wax} position={[0, 0.0, 0.045]} scale={0.85} />
            <mesh position={[0, 0, 0.035]} rotation={[Math.PI / 2, 0, 0]} material={goldMaterial()}>
              <torusGeometry args={[0.27, 0.008, 8, 64]} />
            </mesh>
          </group>
        </group>
        {/* rayons de lumière */}
        <mesh position={[0, H / 2 - 0.1, 0.05]} scale={[7, 6, 1]}>
          <planeGeometry args={[1, 1]} />
          <shaderMaterial
            vertexShader={raysVert}
            fragmentShader={raysFrag}
            uniforms={raysU} onUpdate={keepUniforms(raysU)}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
        <Glow position={[0, H / 2, 0.3]} scale={5} color="#ffcf85" opacityRef={glowOpacity} />
        <SparkBurst startRef={burstStart} position={[0, H / 2 - 0.2, 0.2]} count={700} speed={3.5} size={5} />
      </group>
    </group>
  );
}

/** Recalcule des UV 0..1 à partir des positions (formes planes) */
function remapUV(g: THREE.BufferGeometry, flapMode = false) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + W / 2) / W;
    uv[i * 2 + 1] = flapMode ? 1 + pos.getY(i) / H : (pos.getY(i) + H / 2) / H;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

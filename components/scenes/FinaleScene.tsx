'use client';
/**
 * Scène 10 — Grand final « Pour toujours »
 * La caméra s'élève au-dessus du jardin, traverse les nuages et retourne dans
 * l'espace. La Terre réapparaît, entourée de particules d'or ; des milliers
 * d'étoiles se rassemblent pour former son prénom ; feux d'artifice, pluie de
 * pétales, constellation en forme de cœur et lettres d'or 3D.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSceneFrame, setCamera, applyAtmosphere, ambience, focus, fitDistance, portraitAmount } from '@/components/canvas/sceneUtils';
import { activeSection, easeInOutCubic, remap, toLocal, film } from '@/lib/timeline';
import { Earth, Sun } from '@/components/three/Earth';
import { Starfield } from '@/components/three/Starfield';
import { Nebula, Clouds, Petals, Glow, GoldDust } from '@/components/three/Particles';
import { Fireworks } from '@/components/three/Celebration';
import { GoldText3D } from '@/components/three/GoldText3D';
import { textToPoints } from '@/lib/three/canvasTextures';
import { glowingGoldMaterial } from '@/lib/three/materials';
import { heartPoint } from '@/lib/three/geometries';
import { pcount } from '@/lib/quality';
import { experienceConfig as cfg } from '@/config/experience.config';
import { keepUniforms } from '@/lib/three/uniforms';

const SPLIT = 0.17;
const SUN_DIR = new THREE.Vector3(-0.6, 0.25, 0.75).normalize();

const nameVert = /* glsl */ `
  attribute vec3 aTarget;
  attribute vec4 aRand;
  uniform float uForm;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vAlpha;
  varying float vHue;
  void main() {
    float d = aRand.x * 0.4;
    float f = clamp((uForm - d) / 0.6, 0.0, 1.0);
    f = f * f * (3.0 - 2.0 * f);
    float ang = (1.0 - f) * (3.0 + aRand.y * 3.0);
    vec3 s = position;
    s.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * s.xz;
    vec3 p = mix(s, aTarget, f);
    p += vec3(sin(uTime + aRand.z * 30.0), cos(uTime * 0.8 + aRand.w * 30.0), 0.0) * 0.015 * f;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vAlpha = (0.3 + 0.7 * f) * (0.65 + 0.35 * sin(uTime * 4.0 + aRand.w * 50.0));
    vHue = aRand.z;
    gl_PointSize = (1.0 + aRand.w * 2.0) * uPixelRatio * (16.0 / max(0.5, -mv.z));
  }
`;
const nameFrag = /* glsl */ `
  varying float vAlpha;
  varying float vHue;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(smoothstep(0.5, 0.0, d), 2.0) * vAlpha;
    vec3 col = mix(vec3(1.0, 0.85, 0.55), vec3(1.0, 0.95, 0.9), vHue);
    gl_FragColor = vec4(col * a * 2.6, a);
  }
`;

const ringVert = /* glsl */ `
  attribute vec4 aRand;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    float r = 2.9 + aRand.x * 1.6;
    float a = aRand.y * 6.2831 + uTime * (0.08 + 0.06 / r);
    vec3 p = vec3(cos(a) * r, (aRand.z - 0.5) * 0.12 * r, sin(a) * r);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vAlpha = (0.4 + 0.6 * sin(uTime * 2.0 + aRand.w * 40.0)) * uOpacity;
    gl_PointSize = (0.8 + aRand.w * 1.8) * uPixelRatio * (16.0 / max(0.5, -mv.z));
  }
`;
const ringFrag = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(smoothstep(0.5, 0.0, d), 2.0) * vAlpha;
    gl_FragColor = vec4(vec3(1.0, 0.8, 0.45) * a * 2.2, a);
  }
`;

/* Ciel qui passe de la nuit du jardin au bleu profond de l'altitude */
const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const skyFrag = /* glsl */ `
  uniform float uAlt;
  varying vec3 vDir;
  void main() {
    float h = vDir.y;
    vec3 low = mix(vec3(0.07, 0.05, 0.12), vec3(0.1, 0.12, 0.3), uAlt);
    vec3 high = mix(vec3(0.01, 0.015, 0.05), vec3(0.0, 0.0, 0.02), uAlt);
    vec3 col = mix(low, high, smoothstep(-0.1, 0.7, h));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function FinaleScene() {
  const group = useRef<THREE.Group>(null);
  const ascend = useRef<THREE.Group>(null);
  const space = useRef<THREE.Group>(null);
  const earthGroup = useRef<THREE.Group>(null);
  const cloudOpacity = useRef(1);
  const titleP = useRef(0);
  const petalOpacity = useRef(0);
  const heartOpacity = useRef(0);
  const nameGroup = useRef<THREE.Group>(null);

  const nameStars = useMemo(() => {
    const count = pcount(6000, 1600);
    const target = textToPoints(cfg.wife.firstName, count, 7.4, 'italic 600 220px "Cormorant Garamond"');
    const pos = new Float32Array(count * 3);
    const rand = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const r = 18 + Math.random() * 25;
      const s = Math.sqrt(1 - u * u);
      pos.set([Math.cos(a) * s * r, u * r, Math.sin(a) * s * r], i * 3);
      rand.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aTarget', new THREE.BufferAttribute(target, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
    return { geometry: g, uniforms: { uForm: { value: 0 }, uTime: { value: 0 }, uPixelRatio: { value: 1.5 } } };
  }, []);

  const ring = useMemo(() => {
    const count = pcount(5000, 1200);
    const rand = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) rand.set([Math.pow(Math.random(), 1.5), Math.random(), Math.random(), Math.random()], i * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
    return { geometry: g, uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1.5 }, uOpacity: { value: 0 } } };
  }, []);

  /* constellation en forme de cœur (fond) */
  const heart = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const N = 22;
    for (let i = 0; i < N; i++) {
      const p = heartPoint((i / N) * Math.PI * 2);
      pts.push(new THREE.Vector3(p.x * 14, p.y * 14 - 2, -45));
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]]);
    return { pts, line: new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#ff9db5', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })) };
  }, []);

  const skyU = useMemo(() => ({ uAlt: { value: 0 } }), []);

  useSceneFrame('finale', group, (t, { camera, clock, scene }) => {
    const time = clock.elapsedTime;
    const inSky = t < SPLIT;
    if (ascend.current) ascend.current.visible = inSky;
    if (space.current) space.current.visible = !inSky;

    if (inSky) {
      const u = remap(t, 0, SPLIT);
      const e = easeInOutCubic(u);
      applyAtmosphere(scene, '#06060f', 0);
      ambience.bloom = 1.1;
      skyU.uAlt.value = e;
      cloudOpacity.current = 1;
      // montée verticale, regard vers le ciel
      setCamera(camera, [0, THREE.MathUtils.lerp(1.5, 34, e), 4 - e * 4], [0, THREE.MathUtils.lerp(12, 60, e), -14 + e * 10], 55, 0.1);
      focus.bokeh = 0;
      return;
    }

    applyAtmosphere(scene, '#010106', 0);
    ambience.bloom = 1.35;
    const u = remap(t, SPLIT, 1);
    const e = easeInOutCubic(u);
    // la Terre réapparaît, la caméra recule lentement
    // le cœur d'étoiles (28 m de large, 45 m derrière la Terre) tient
    // entier dans l'écran, y compris sur téléphone vertical
    const pa = portraitAmount(camera);
    const endZ = Math.max(15, fitDistance(camera, 28 * 1.16, 24 * 1.12, 45) - 45);
    const camZ = THREE.MathUtils.lerp(6.5, endZ, easeInOutCubic(remap(u, 0, 0.55)));
    const camY = THREE.MathUtils.lerp(-1.5, 1.2, easeInOutCubic(remap(u, 0, 0.5)));
    setCamera(camera, [Math.sin(e * 0.7) * 1.5 * (1 - pa * 0.85), camY, camZ], [0, 0.9, 0], 45, 0.4);
    if (nameGroup.current) nameGroup.current.scale.setScalar(camera.aspect < 1 ? 0.62 : 1);
    focus.bokeh = 0;

    ring.uniforms.uTime.value = time;
    ring.uniforms.uOpacity.value = remap(u, 0.02, 0.2);
    nameStars.uniforms.uTime.value = time;
    nameStars.uniforms.uForm.value = easeInOutCubic(remap(u, 0.15, 0.42));
    // le titre 3D s'efface avant les dernières phrases, affichées au même endroit
    titleP.current = remap(u, 0.42, 0.62) * (1 - remap(t, 0.74, 0.785));
    petalOpacity.current = remap(u, 0.35, 0.5);
    heartOpacity.current = remap(u, 0.3, 0.55);
    (heart.line.material as THREE.LineBasicMaterial).opacity = heartOpacity.current * 0.5;
    if (earthGroup.current) earthGroup.current.rotation.z = 0.1;
  });

  const fireworksOn = () => activeSection() === 'finale' && toLocal('finale', film.progress) > SPLIT + 0.3 * (1 - SPLIT);

  return (
    <group ref={group}>
      {/* ═════ Ascension à travers les nuages ═════ */}
      <group ref={ascend}>
        <mesh scale={250}>
          <sphereGeometry args={[1, 32, 16]} />
          <shaderMaterial vertexShader={skyVert} fragmentShader={skyFrag} uniforms={skyU} onUpdate={keepUniforms(skyU)} side={THREE.BackSide} depthWrite={false} />
        </mesh>
        <Starfield count={3000} radius={150} depth={50} size={1.1} />
        <Glow position={[-40, 60, -100]} scale={30} color="#e8eeff" opacity={0.8} />
        <Clouds count={200} area={[50, 14, 50]} position={[0, 26, -6]} scale={[5, 12]} color="#cdd6f0" shadow="#3a3f66" opacityRef={cloudOpacity} fadeNear={[0.3, 4]} />
        <hemisphereLight args={['#8090ff', '#101010', 0.5]} />
      </group>

      {/* ═════ Retour dans l'espace ═════ */}
      <group ref={space} visible={false}>
        <Starfield count={9000} radius={150} depth={120} size={1.25} />
        <Nebula position={[-50, 20, -120]} scale={170} colors={['#16205c', '#6a1f55', '#e0a060']} opacity={0.5} />
        <Nebula position={[60, -30, -90]} scale={130} colors={['#0a1640', '#43195e', '#ff9db5']} opacity={0.35} rotation={2.2} />
        <group ref={earthGroup}>
          <Earth radius={2} sunDir={SUN_DIR} spin={0.035} />
        </group>
        <Sun position={[SUN_DIR.x * 120, SUN_DIR.y * 120, SUN_DIR.z * 120]} intensity={0.8} />
        <points geometry={ring.geometry} rotation={[0.35, 0, 0.12]} frustumCulled={false}>
          <shaderMaterial vertexShader={ringVert} fragmentShader={ringFrag} uniforms={ring.uniforms} onUpdate={keepUniforms(ring.uniforms)} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </points>
        <group ref={nameGroup} position={[0, 3.7, 1]}>
          <points geometry={nameStars.geometry} frustumCulled={false}>
            <shaderMaterial vertexShader={nameVert} fragmentShader={nameFrag} uniforms={nameStars.uniforms} onUpdate={keepUniforms(nameStars.uniforms)} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
          </points>
        </group>
        <primitive object={heart.line} />
        {heart.pts.map((p, i) => (
          <Glow key={i} position={[p.x, p.y, p.z]} scale={1.6} color={i % 2 ? '#ffd0dc' : '#ffe2a8'} opacityRef={heartOpacity} />
        ))}
        <GoldText3D
          text={cfg.texts.finaleTitle.replace(', ', ',\n')}
          size={0.62}
          depth={0.2}
          lineHeight={1.3}
          maxWidth={8}
          narrowScale={0.62}
          // sous la Terre et le cœur, sur le fond étoilé : jamais devant le globe
          position={[0, -3.35, 2.4]}
          material={glowingGoldMaterial()}
          progress={() => titleP.current}
        />
        <Petals count={400} box={[24, 16, 14]} position={[0, 0, 2]} fall={0.45} scale={0.16} opacityRef={petalOpacity} />
        <GoldDust count={1200} box={[24, 14, 16]} size={2} />
        <Fireworks active={fireworksOn} center={[0, 6, -14]} spread={[28, 8, 6]} scale={5.5} interval={0.7} />
        <ambientLight intensity={0.25} />
        <directionalLight position={[2, 3, 8]} intensity={2.2} color="#fff0dc" />
        <pointLight position={[-4, 2, 6]} intensity={30} color="#ff9db5" distance={20} />
        <pointLight position={[4, -1, 6]} intensity={30} color="#ffd27a" distance={20} />
      </group>
    </group>
  );
}

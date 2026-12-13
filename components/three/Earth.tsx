'use client';
/**
 * La Terre en véritable 3D : surface (textures satellites si présentes dans
 * /public/textures/earth, sinon génération procédurale GLSL), lumières des
 * villes côté nuit, nuages animés indépendamment, atmosphère diffusante,
 * reflets spéculaires des océans, soleil levant à l'horizon.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NOISE3D } from '@/lib/three/glsl';
import { assets } from '@/lib/assets';
import { glowTexture } from '@/lib/three/canvasTextures';
import { keepUniforms } from '@/lib/three/uniforms';

const surfaceVert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vObj;
  void main() {
    vUv = uv;
    vObj = position;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const surfaceFrag = /* glsl */ `
  ${NOISE3D}
  uniform sampler2D uDay;
  uniform sampler2D uNight;
  uniform sampler2D uSpec;
  uniform float uTextured;
  uniform float uHasSpec;
  uniform vec3 uSunDir;
  uniform float uCity;
  uniform float uExposure;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vObj;

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    float ndl = dot(n, uSunDir);
    float day = smoothstep(-0.12, 0.28, ndl);
    vec3 p = normalize(vObj);

    vec3 dayCol;
    vec3 nightCol;
    float ocean;
    if (uTextured > 0.5) {
      dayCol = texture2D(uDay, vUv).rgb;
      nightCol = texture2D(uNight, vUv).rgb * vec3(1.0, 0.8, 0.55);
      ocean = uHasSpec > 0.5 ? texture2D(uSpec, vUv).r : smoothstep(0.12, 0.02, dayCol.g - dayCol.b * 0.6);
    } else {
      float h = fbm(p * 1.7 + vec3(3.1, 1.7, 0.4)) + 0.35 * fbm(p * 4.3 + 7.0);
      float land = smoothstep(0.03, 0.07, h);
      ocean = 1.0 - land;
      float lat = abs(p.y);
      float detail = fbm(p * 9.0);
      vec3 deep = vec3(0.01, 0.045, 0.13);
      vec3 shallow = vec3(0.03, 0.2, 0.32);
      vec3 sea = mix(deep, shallow, smoothstep(-0.22, 0.05, h));
      vec3 green = vec3(0.12, 0.22, 0.08);
      vec3 forest = vec3(0.05, 0.13, 0.05);
      vec3 desert = vec3(0.58, 0.46, 0.28);
      vec3 mountain = vec3(0.32, 0.27, 0.22);
      float dry = smoothstep(0.1, 0.5, fbm(p * 2.4 + 11.0)) * (1.0 - smoothstep(0.15, 0.45, abs(lat - 0.3)));
      vec3 ground = mix(mix(forest, green, detail * 0.5 + 0.5), desert, dry);
      ground = mix(ground, mountain, smoothstep(0.35, 0.6, h));
      float ice = smoothstep(0.8, 0.88, lat + detail * 0.06);
      dayCol = mix(sea, ground, land);
      dayCol = mix(dayCol, vec3(0.92, 0.95, 1.0), ice);
      // lumières des villes : grappes sur les terres
      float region = smoothstep(-0.05, 0.3, fbm(p * 3.0 + 2.0));
      float towns = smoothstep(0.1, 0.42, fbm(p * 24.0 + 5.0));
      float sparks = smoothstep(0.22, 0.5, fbm(p * 70.0 + 1.3));
      float coast = smoothstep(0.03, 0.12, h); // les côtes sont plus peuplées
      float cities = (towns * 0.65 + sparks * 0.6) * region * mix(1.0, 0.55, coast);
      cities *= land * (1.0 - ice);
      nightCol = vec3(1.0, 0.66, 0.3) * cities * 2.4;
    }

    // éclairage solaire
    vec3 col = dayCol * (0.02 + 1.25 * max(ndl, 0.0)) * day;
    // réflexion du soleil sur les océans
    vec3 h2 = normalize(uSunDir + v);
    float spec = pow(max(dot(n, h2), 0.0), 60.0) * ocean * day;
    col += vec3(1.0, 0.85, 0.6) * spec * 0.9;
    // lumières nocturnes
    col += nightCol * (1.0 - smoothstep(-0.2, 0.08, ndl)) * uCity;
    // diffusion atmosphérique sur le limbe
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 rim = mix(vec3(0.25, 0.5, 1.0), vec3(1.0, 0.55, 0.3), smoothstep(0.25, 0.0, ndl));
    col += rim * fres * smoothstep(-0.12, 0.35, ndl) * 0.9;
    // teinte du terminateur (aube)
    col += vec3(0.9, 0.35, 0.15) * smoothstep(0.18, 0.0, abs(ndl - 0.02)) * 0.06;
    gl_FragColor = vec4(col * uExposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const cloudFrag = /* glsl */ `
  ${NOISE3D}
  uniform sampler2D uClouds;
  uniform float uTextured;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vObj;
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 p = normalize(vObj);
    float c;
    if (uTextured > 0.5) {
      vec4 ct = texture2D(uClouds, vUv);
      c = ct.r * ct.a; // fonctionne avec un PNG en niveaux de gris ou avec transparence
    } else {
      vec3 q = p * 2.6 + vec3(uTime * 0.004, 0.0, 0.0);
      float warp = fbm(q * 0.8);
      c = fbm(q + warp * 0.9) * 0.9 + fbm(p * 7.0 + warp) * 0.35;
      c = smoothstep(0.08, 0.55, c);
      c *= 1.0 - smoothstep(0.82, 0.98, abs(p.y)) * 0.4;
    }
    float ndl = dot(n, uSunDir);
    float lit = smoothstep(-0.18, 0.3, ndl);
    vec3 col = mix(vec3(0.04, 0.05, 0.08), vec3(1.0, 0.98, 0.95), lit);
    col = mix(col, vec3(1.0, 0.6, 0.4), smoothstep(0.2, 0.0, abs(ndl)) * 0.45);
    gl_FragColor = vec4(col, c * uOpacity * (0.25 + 0.75 * lit));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const atmoVert = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const atmoFrag = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uIntensity;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    // Coque vue de l'intérieur : dot(n, v) vaut 0 au bord extérieur de la coque
    // et ≈ -0.40 au ras du limbe (coque à 1.09 × le rayon). Lueur maximale
    // contre la planète, qui s'éteint vers l'espace.
    float t = clamp(-dot(n, v) / 0.40, 0.0, 1.0);
    float rim = t * t * t;
    // normale du point de tangence (limbe) : composante de n perpendiculaire au regard
    vec3 m = normalize(n - dot(n, v) * v);
    float ndl = dot(m, uSunDir);
    float dayside = smoothstep(-0.28, 0.2, ndl);
    float dawn = smoothstep(0.32, 0.0, abs(ndl + 0.04));
    vec3 col = mix(vec3(0.28, 0.55, 1.0), vec3(1.0, 0.52, 0.28), dawn * 0.85);
    float a = rim * dayside * (1.0 + dawn * 0.6) * uIntensity;
    gl_FragColor = vec4(col * a, a);
  }
`;

type EarthProps = {
  radius?: number;
  sunDir?: THREE.Vector3;
  /** Rotation de la planète (rad/s) */
  spin?: number;
  /** Intensité des lumières des villes */
  city?: number;
  segments?: number;
};

export function Earth({ radius = 2, sunDir, spin = 0.03, city = 1, segments = 128 }: EarthProps) {
  const planet = useRef<THREE.Group>(null);
  const clouds = useRef<THREE.Mesh>(null);
  const sun = useMemo(() => (sunDir ?? new THREE.Vector3(1, 0.2, 0.4)).clone().normalize(), [sunDir]);
  const textured = !!assets.earth.day;
  const blank = useMemo(() => new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1), []);

  const surfaceU = useMemo(
    () => ({
      uDay: { value: assets.earth.day ?? blank },
      uNight: { value: assets.earth.night ?? blank },
      uSpec: { value: assets.earth.specular ?? blank },
      uTextured: { value: textured ? 1 : 0 },
      uHasSpec: { value: assets.earth.specular ? 1 : 0 },
      uSunDir: { value: sun },
      uCity: { value: city },
      uExposure: { value: 1 },
    }),
    [blank, textured, sun, city],
  );
  const cloudU = useMemo(
    () => ({
      uClouds: { value: assets.earth.clouds ?? blank },
      uTextured: { value: assets.earth.clouds ? 1 : 0 },
      uSunDir: { value: sun },
      uTime: { value: 0 },
      uOpacity: { value: 0.95 },
    }),
    [blank, sun],
  );
  const atmoU = useMemo(() => ({ uSunDir: { value: sun }, uIntensity: { value: 1 } }), [sun]);

  useFrame((s, dt) => {
    if (planet.current) planet.current.rotation.y += dt * spin;
    if (clouds.current) clouds.current.rotation.y += dt * spin * 0.35;
    cloudU.uTime.value = s.clock.elapsedTime;
  });

  return (
    <group>
      <group ref={planet} rotation={[0.41, 0, 0]}>
        <mesh>
          <sphereGeometry args={[radius, segments, segments / 2]} />
          <shaderMaterial vertexShader={surfaceVert} fragmentShader={surfaceFrag} uniforms={surfaceU} onUpdate={keepUniforms(surfaceU)} />
        </mesh>
        <mesh ref={clouds} scale={1.012}>
          <sphereGeometry args={[radius, segments, segments / 2]} />
          <shaderMaterial
            vertexShader={surfaceVert}
            fragmentShader={cloudFrag}
            uniforms={cloudU} onUpdate={keepUniforms(cloudU)}
            transparent
            depthWrite={false}
          />
        </mesh>
      </group>
      <mesh scale={1.09}>
        <sphereGeometry args={[radius, 96, 48]} />
        <shaderMaterial
          vertexShader={atmoVert}
          fragmentShader={atmoFrag}
          uniforms={atmoU} onUpdate={keepUniforms(atmoU)}
          side={THREE.BackSide}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}

/** Soleil : disque éblouissant + halo + traînée anamorphique. */
export function Sun({ position, intensity = 1 }: { position: [number, number, number]; intensity?: number }) {
  const tex = glowTexture();
  return (
    <group position={position}>
      <sprite scale={[6, 6, 1]}>
        <spriteMaterial map={tex} color="#fff6e8" transparent opacity={intensity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <sprite scale={[26, 26, 1]}>
        <spriteMaterial map={tex} color="#ffb36b" transparent opacity={0.45 * intensity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <sprite scale={[90, 2.2, 1]}>
        <spriteMaterial map={tex} color="#ffd9a8" transparent opacity={0.4 * intensity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
    </group>
  );
}

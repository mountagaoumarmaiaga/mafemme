/** Matériaux physiques partagés (or, velours, glaçage, roses…) */
import * as THREE from 'three';

let gold: THREE.MeshPhysicalMaterial | null = null;
/** Or poli (réagit à l'environnement HDR procédural). */
export function goldMaterial(): THREE.MeshPhysicalMaterial {
  if (gold) return gold;
  gold = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f4c77b'),
    metalness: 1,
    roughness: 0.2,
    clearcoat: 0.35,
    clearcoatRoughness: 0.15,
    envMapIntensity: 1.6,
  });
  return gold;
}

let goldGlow: THREE.MeshPhysicalMaterial | null = null;
/** Or qui rayonne légèrement : lisible même sur un fond noir (espace). */
export function glowingGoldMaterial(): THREE.MeshPhysicalMaterial {
  if (goldGlow) return goldGlow;
  goldGlow = goldMaterial().clone();
  goldGlow.emissive = new THREE.Color('#c88a2c');
  goldGlow.emissiveIntensity = 0.55;
  goldGlow.envMapIntensity = 2.2;
  return goldGlow;
}

let goldSoft: THREE.MeshPhysicalMaterial | null = null;
/** Or brossé, plus doux (cadres, socles). */
export function brushedGoldMaterial(): THREE.MeshPhysicalMaterial {
  if (goldSoft) return goldSoft;
  goldSoft = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d8ad62'),
    metalness: 1,
    roughness: 0.34,
    envMapIntensity: 1.35,
  });
  return goldSoft;
}

export type RoseMode = 'uniform' | 'approach';

/**
 * Matériau de rose : interpole entre forme fermée et épanouie.
 *  · 'uniform'  : ouverture pilotée par uOpen
 *  · 'approach' : les roses s'ouvrent quand la caméra passe à leur hauteur
 */
export function createRoseMaterial(mode: RoseMode, roughness = 0.5) {
  const uniforms = {
    uOpen: { value: 1 },
    uNear: { value: 1.5 },
    uFar: { value: 12 },
    uMinOpen: { value: 0.1 },
    uGlow: { value: 0 },
  };
  const m = new THREE.MeshStandardMaterial({
    roughness,
    metalness: 0,
    side: THREE.DoubleSide,
    color: '#ffffff',
  });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aOpenPos;
        attribute vec3 aOpenNormal;
        attribute vec2 aRose;
        uniform float uOpen;
        uniform float uNear;
        uniform float uFar;
        uniform float uMinOpen;
        varying vec2 vRose;
        varying float vOpen;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `float openF = uOpen;
        ${
          mode === 'approach'
            ? `
        #ifdef USE_INSTANCING
          vec3 instPos = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          vec3 instPos = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        float ahead = cameraPosition.z - instPos.z;
        float seed = fract(sin(dot(instPos.xz, vec2(12.9898, 78.233))) * 43758.5453);
        openF = mix(uMinOpen, 1.0, 1.0 - smoothstep(uNear, uFar + seed * 6.0, ahead));
        openF *= uOpen;`
            : ''
        }
        vOpen = openF;
        vec3 objectNormal = normalize(mix(normal, aOpenNormal, openF));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = mix(position, aOpenPos, openF);
        vRose = aRose;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGlow;
        varying vec2 vRose;
        varying float vOpen;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float shade = mix(0.32, 1.0, smoothstep(0.0, 0.9, vRose.y)) * mix(0.5, 1.0, vRose.x);
        diffuseColor.rgb *= shade;
        diffuseColor.rgb += diffuseColor.rgb * 0.3 * smoothstep(0.78, 1.0, vRose.y);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * (0.08 + uGlow) * smoothstep(0.2, 1.0, vRose.y);`,
      );
  };
  m.customProgramCacheKey = () => `rose-${mode}`;
  return { material: m, uniforms };
}

/** Velours rouge (cadeau, fauteuils, rideaux) */
export function velvetMaterial(color = '#7a0d1e', sheen = '#ff8aa0') {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    roughness: 0.85,
    metalness: 0,
    sheen: 1,
    sheenColor: new THREE.Color(sheen),
    sheenRoughness: 0.35,
  });
}

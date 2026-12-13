'use client';
/**
 * Outils communs aux scènes : activation, pilotage de caméra, parallaxe,
 * ambiance (fond / brouillard), cible de mise au point (profondeur de champ).
 */
import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { activeSection, film, localProgress, type SectionId } from '@/lib/timeline';
import { qualityRef } from '@/lib/quality';

/** Pointeur normalisé (-1..1), lissé — parallaxe de caméra */
export const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1);
    },
    { passive: true },
  );
  window.addEventListener(
    'deviceorientation',
    (e) => {
      if (e.gamma == null || e.beta == null) return;
      pointer.tx = THREE.MathUtils.clamp(e.gamma / 30, -1, 1);
      pointer.ty = THREE.MathUtils.clamp((e.beta - 45) / 30, -1, 1);
    },
    { passive: true },
  );
}

/** Point de mise au point partagé avec l'effet de profondeur de champ */
export const focus = {
  target: new THREE.Vector3(0, 0, 0),
  /** échelle du bokeh (0 = net partout) */
  bokeh: 0,
};

/** Paramètres d'ambiance globaux appliqués par la scène active */
export const ambience = {
  bloom: 1,
  vignette: 0.7,
  exposure: 1,
};

const tmpTarget = new THREE.Vector3();
const tmpPos = new THREE.Vector3();

/**
 * Exécute `fn` à chaque image uniquement lorsque la scène est active,
 * et règle la visibilité du groupe.
 */
export function useSceneFrame(
  id: SectionId,
  group: React.RefObject<THREE.Object3D | null>,
  fn: (t: number, state: { camera: THREE.PerspectiveCamera; clock: THREE.Clock; dt: number; scene: THREE.Scene }) => void,
) {
  const wasActive = useRef(false);
  useFrame((state, dt) => {
    const active = !film.hold && activeSection() === id;
    if (group.current) group.current.visible = active;
    if (!active) {
      wasActive.current = false;
      return;
    }
    wasActive.current = true;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 2.5);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 2.5);
    fn(localProgress(id), {
      camera: state.camera as THREE.PerspectiveCamera,
      clock: state.clock,
      dt: Math.min(dt, 0.1),
      scene: state.scene,
    });
  }, -1);
}

/** Place la caméra et la fait regarder une cible, avec une parallaxe douce. */
export function setCamera(
  camera: THREE.PerspectiveCamera,
  pos: THREE.Vector3 | [number, number, number],
  target: THREE.Vector3 | [number, number, number],
  fov = 45,
  parallax = 0.25,
  roll = 0,
) {
  if (Array.isArray(pos)) tmpPos.set(pos[0], pos[1], pos[2]);
  else tmpPos.copy(pos);
  if (Array.isArray(target)) tmpTarget.set(target[0], target[1], target[2]);
  else tmpTarget.copy(target);
  const k = qualityRef.reduced ? 0.3 : 1;
  camera.position.set(tmpPos.x + pointer.x * parallax * k, tmpPos.y + pointer.y * parallax * 0.6 * k, tmpPos.z);
  camera.up.set(Math.sin(roll), Math.cos(roll), 0);
  camera.lookAt(tmpTarget);
  // fov adapté aux écrans verticaux (smartphones)
  const adjusted = effectiveFov(camera, fov);
  if (Math.abs(camera.fov - adjusted) > 0.01) {
    camera.fov = adjusted;
    camera.updateProjectionMatrix();
  }
}

/** Applique fond + brouillard quand la scène devient active */
export function applyAtmosphere(scene: THREE.Scene, background: string, fogDensity = 0, fogColor?: string) {
  const bg = scene.background as THREE.Color | null;
  if (!bg || !(bg instanceof THREE.Color)) scene.background = new THREE.Color(background);
  else bg.set(background);
  const fog = scene.fog as THREE.FogExp2 | null;
  if (fog) {
    fog.color.set(fogColor ?? background);
    fog.density = fogDensity;
  }
}

/** fov réellement appliqué par setCamera (élargi sur les écrans verticaux) */
export function effectiveFov(camera: THREE.PerspectiveCamera, fov: number) {
  const a = camera.aspect;
  return a < 1 ? Math.min(75, fov * (1 + (1 - a) * 0.55)) : fov;
}

/**
 * Distance de caméra pour qu'un sujet de w × h (marges comprises) tienne
 * entièrement à l'écran, quel que soit le format (téléphone vertical inclus).
 */
export function fitDistance(camera: THREE.PerspectiveCamera, w: number, h: number, fov: number) {
  return fitDistanceFor(camera.aspect, w, h, fov);
}

/** Variante de fitDistance à partir du seul format d'écran (largeur / hauteur) */
export function fitDistanceFor(aspect: number, w: number, h: number, fov: number) {
  const eff = aspect < 1 ? Math.min(75, fov * (1 + (1 - aspect) * 0.55)) : fov;
  const t = Math.tan(THREE.MathUtils.degToRad(eff) / 2);
  return Math.max(h / 2 / t, w / 2 / (t * Math.max(0.1, aspect)));
}

/** 0 en paysage → 1 sur un téléphone vertical (format ≤ 0.5) */
export function portraitAmount(camera: THREE.PerspectiveCamera) {
  return Math.min(1, Math.max(0, (1 - camera.aspect) / 0.5));
}

/**
 * Décalage vertical (en mètres, à la distance `dist`) qui remonte le sujet de
 * `frac` × la hauteur d'écran sur téléphone, pour libérer le bas de l'écran
 * aux textes et aux boutons. Nul en paysage.
 */
export function portraitLift(camera: THREE.PerspectiveCamera, dist: number, fov: number, frac: number) {
  const t = Math.tan(THREE.MathUtils.degToRad(effectiveFov(camera, fov)) / 2);
  return portraitAmount(camera) * frac * 2 * dist * t;
}

/** Recul de caméra pour les écrans verticaux (smartphones) */
export function aspectFactor(camera: THREE.PerspectiveCamera) {
  const a = camera.aspect;
  return a < 1 ? 1 + (1 - a) * 0.95 : 1;
}

/** Facteur d'écran (portrait mobile → recul de la caméra) */
export function useAspectFactor() {
  const size = useThree((s) => s.size);
  const aspect = size.width / Math.max(1, size.height);
  return aspect < 1 ? 1 + (1 - aspect) * 0.9 : 1;
}

/** Interpolation le long de keyframes [t, valeur] */
export function keyframes(t: number, frames: [number, number][]): number {
  if (t <= frames[0][0]) return frames[0][1];
  for (let i = 1; i < frames.length; i++) {
    if (t <= frames[i][0]) {
      const [t0, v0] = frames[i - 1];
      const [t1, v1] = frames[i];
      const k = (t - t0) / (t1 - t0);
      const e = k * k * (3 - 2 * k);
      return v0 + (v1 - v0) * e;
    }
  }
  return frames[frames.length - 1][1];
}

/** Interpolation vectorielle le long de keyframes */
export function keyframesV(t: number, frames: [number, [number, number, number]][], out: THREE.Vector3) {
  if (t <= frames[0][0]) return out.set(...frames[0][1]);
  for (let i = 1; i < frames.length; i++) {
    if (t <= frames[i][0]) {
      const [t0, a] = frames[i - 1];
      const [t1, b] = frames[i];
      const k = (t - t0) / (t1 - t0);
      const e = k * k * (3 - 2 * k);
      return out.set(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e);
    }
  }
  return out.set(...frames[frames.length - 1][1]);
}

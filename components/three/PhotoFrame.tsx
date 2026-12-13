'use client';
/**
 * Cadre photo 3D : moulure dorée biseautée, passe-partout ivoire, photographie
 * affichée telle quelle (aucune retouche), verre avec reflet mobile.
 */
import { useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { frameGeometry } from '@/lib/three/geometries';
import { brushedGoldMaterial } from '@/lib/three/materials';
import type { PhotoAsset } from '@/lib/assets';
import { keepUniforms } from '@/lib/three/uniforms';

/** Vrai si l'objet et tous ses parents sont visibles */
function isShown(o: THREE.Object3D | null): boolean {
  while (o) {
    if (!o.visible) return false;
    o = o.parent;
  }
  return true;
}

const glassVert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const glassFrag = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vec3 v = normalize(cameraPosition - vWorld);
    float band = (vUv.x + vUv.y * 0.6) + v.x * 0.8 + v.y * 0.4;
    float sheen = smoothstep(0.0, 0.08, fract(band * 0.5 + uTime * 0.02) - 0.42) * smoothstep(0.3, 0.12, fract(band * 0.5 + uTime * 0.02) - 0.42);
    float edge = smoothstep(0.0, 0.2, vUv.y) * 0.04;
    float a = (sheen * 0.16 + edge) * uStrength;
    gl_FragColor = vec4(vec3(1.0, 0.97, 0.92) * a, a);
  }
`;

type Props = {
  photo: PhotoAsset;
  /** Hauteur de la photo (monde) */
  height?: number;
  /** Largeur max (photos panoramiques) */
  maxWidth?: number;
  border?: number;
  mat?: number;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  glass?: boolean;
  frameMaterial?: THREE.Material;
};

export function PhotoFrame({ photo, height = 2, maxWidth = 3.2, border = 0.16, mat = 0.12, onClick, glass = true, frameMaterial }: Props) {
  let h = height;
  let w = h * photo.aspect;
  if (w > maxWidth) {
    w = maxWidth;
    h = w / photo.aspect;
  }
  const outerW = w + mat * 2;
  const outerH = h + mat * 2;
  const frame = useMemo(() => frameGeometry(outerW, outerH, border), [outerW, outerH, border]);
  const glassU = useMemo(() => ({ uTime: { value: 0 }, uStrength: { value: 1 } }), []);
  const hover = useRef(false);
  useFrame((s) => {
    glassU.uTime.value = s.clock.elapsedTime;
  });

  return (
    <group
      onClick={onClick}
      onPointerOver={(e) => {
        if (!onClick || !isShown(e.eventObject)) return;
        e.stopPropagation();
        hover.current = true;
        document.body.style.cursor = 'zoom-in';
      }}
      onPointerOut={() => {
        if (!onClick) return;
        hover.current = false;
        document.body.style.cursor = '';
      }}
    >
      {/* moulure dorée */}
      <mesh geometry={frame} material={frameMaterial ?? brushedGoldMaterial()} />
      {/* dos du cadre */}
      <mesh position={[0, 0, -0.06]}>
        <boxGeometry args={[outerW + border * 1.6, outerH + border * 1.6, 0.04]} />
        <meshStandardMaterial color="#1a1210" roughness={0.9} />
      </mesh>
      {/* passe-partout */}
      <mesh position={[0, 0, -0.012]}>
        <planeGeometry args={[outerW + 0.02, outerH + 0.02]} />
        <meshStandardMaterial color="#efe4d0" roughness={0.95} />
      </mesh>
      {/* biseau intérieur du passe-partout */}
      <mesh position={[0, 0, -0.008]}>
        <planeGeometry args={[w + 0.02, h + 0.02]} />
        <meshStandardMaterial color="#fffaf0" roughness={0.8} />
      </mesh>
      {/* photographie — affichée sans modification */}
      <mesh position={[0, 0, -0.004]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={photo.texture} toneMapped={false} />
      </mesh>
      {glass && (
        <mesh position={[0, 0, 0.004]}>
          <planeGeometry args={[outerW, outerH]} />
          <shaderMaterial
            vertexShader={glassVert}
            fragmentShader={glassFrag}
            uniforms={glassU} onUpdate={keepUniforms(glassU)}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}
    </group>
  );
}

/** Dimensions extérieures d'un cadre (pour positionner éclairages et légendes) */
export function frameSize(photo: PhotoAsset, height = 2, maxWidth = 3.2, border = 0.16, mat = 0.12) {
  let h = height;
  let w = h * photo.aspect;
  if (w > maxWidth) {
    w = maxWidth;
    h = w / photo.aspect;
  }
  return { w: w + 2 * (mat + border), h: h + 2 * (mat + border), photoW: w, photoH: h };
}

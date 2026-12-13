'use client';
/**
 * Post-production cinématographique : bloom, profondeur de champ (qualité
 * haute), aberration chromatique subtile, grain argentique, vignettage,
 * tone mapping neutre (préserve fidèlement les couleurs des photographies).
 */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette, Noise, ChromaticAberration, ToneMapping, DepthOfField } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode, KernelSize } from 'postprocessing';
import * as THREE from 'three';
import { ambience, focus } from './sceneUtils';
import type { QualitySettings } from '@/lib/quality';

type BloomLike = { intensity: number };
type DofLike = { target: THREE.Vector3 | null; bokehScale: number };

export function Effects({ settings, reduced }: { settings: QualitySettings; reduced: boolean }) {
  const bloom = useRef<BloomLike>(null);
  const dof = useRef<DofLike>(null);
  const caOffset = useRef(new THREE.Vector2(0.0006, 0.0004));

  useFrame((_, dt) => {
    if (bloom.current) bloom.current.intensity += (ambience.bloom - bloom.current.intensity) * Math.min(1, dt * 3);
    if (dof.current) {
      if (dof.current.target !== focus.target) dof.current.target = focus.target;
      dof.current.bokehScale += (focus.bokeh - dof.current.bokehScale) * Math.min(1, dt * 2);
    }
  });

  return (
    <EffectComposer multisampling={settings.antialias ? 4 : 0} enableNormalPass={false}>
      {settings.dof && !reduced ? (
        <DepthOfField
          ref={dof as never}
          focusDistance={0}
          focalLength={0.03}
          bokehScale={0}
          height={480}
        />
      ) : (
        <></>
      )}
      <Bloom
        ref={bloom as never}
        mipmapBlur
        intensity={1}
        luminanceThreshold={1.0}
        luminanceSmoothing={0.25}
        radius={0.78}
        kernelSize={KernelSize.LARGE}
      />
      <ChromaticAberration offset={caOffset.current} radialModulation modulationOffset={0.35} blendFunction={BlendFunction.NORMAL} />
      {/* Tone mapping AVANT le grain et le vignettage : ces derniers travaillent
          sur des valeurs 0..1 (un mélange « soft light » en HDR décale les teintes) */}
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.28} darkness={0.72} eskil={false} />
      <Noise premultiply opacity={0.18} blendFunction={BlendFunction.SOFT_LIGHT} />
    </EffectComposer>
  );
}

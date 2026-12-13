import type * as THREE from 'three';

/**
 * React Three Fiber (v9.8+) copie les uniformes passés en prop à un
 * <shaderMaterial> : modifier ensuite `u.uTime.value` n'aurait plus d'effet.
 * Ce rappel `onUpdate` rebranche le matériau sur l'objet d'uniformes que les
 * scènes animent à chaque image.
 *
 *   <shaderMaterial uniforms={u} onUpdate={keepUniforms(u)} … />
 */
export const keepUniforms =
  (u: Record<string, THREE.IUniform>) =>
  (m: THREE.ShaderMaterial): void => {
    if (m.uniforms !== u) {
      m.uniforms = u;
      m.uniformsNeedUpdate = true;
    }
  };

/**
 * Qualité graphique adaptative : un premier palier est estimé au démarrage
 * (appareil, mémoire, GPU), puis ajusté en direct selon les FPS mesurés.
 */

export type QualityTier = 'low' | 'medium' | 'high';

export type QualitySettings = {
  dpr: [number, number];
  /** Multiplicateur appliqué à toutes les quantités de particules */
  particles: number;
  bloom: boolean;
  dof: boolean;
  reflections: boolean;
  /** Résolution des réflexions du sol */
  reflectRes: number;
  antialias: boolean;
  /** Nombre de roses du jardin */
  roses: number;
};

export const QUALITY: Record<QualityTier, QualitySettings> = {
  low: { dpr: [0.75, 1.25], particles: 0.35, bloom: true, dof: false, reflections: false, reflectRes: 256, antialias: false, roses: 900 },
  medium: { dpr: [1, 1.5], particles: 0.65, bloom: true, dof: false, reflections: true, reflectRes: 512, antialias: false, roses: 1800 },
  high: { dpr: [1, 2], particles: 1, bloom: true, dof: true, reflections: true, reflectRes: 1024, antialias: false, roses: 3200 },
};

export function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    return !!gl;
  } catch {
    return false;
  }
}

export function isMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
}

export function detectQuality(): QualityTier {
  if (typeof window === 'undefined') return 'medium';
  const mobile = isMobile();
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  let renderer = '';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') as WebGLRenderingContext | null;
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && ext) renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)).toLowerCase();
  } catch {
    /* ignore */
  }
  const weakGpu = /mali-4|mali-t|adreno \(tm\) [2-5]\d\d|powervr|intel\(r\) hd|swiftshader|llvmpipe|software/.test(renderer);
  if (weakGpu || memory <= 2 || cores <= 2) return 'low';
  if (mobile) {
    // iPhone récents / Android haut de gamme : moyen (la résolution native est déjà très élevée)
    return memory >= 6 || /apple gpu|adreno \(tm\) [6-9]\d\d|mali-g7|mali-g6|immortalis/.test(renderer) ? 'medium' : 'low';
  }
  return 'high';
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Mutable : lu à chaque image (évite les re-rendus React) */
export const qualityRef: { tier: QualityTier; settings: QualitySettings; reduced: boolean } = {
  tier: 'high',
  settings: QUALITY.high,
  reduced: false,
};

/** Quantité de particules adaptée à la qualité */
export const pcount = (n: number, min = 8) => Math.max(min, Math.round(n * qualityRef.settings.particles));

/**
 * La « pellicule » : une timeline cinématographique continue, de 0 à 1,
 * pilotée par le défilement. Chaque scène occupe une plage de cette timeline.
 */

export type SectionId =
  | 'intro'
  | 'tunnel'
  | 'earth'
  | 'portrait'
  | 'cake'
  | 'gallery'
  | 'cinema'
  | 'garden'
  | 'reasons'
  | 'gift'
  | 'finale';

export type Section = {
  id: SectionId;
  /** Longueur relative en « écrans » de défilement */
  weight: number;
  /** Nom de chapitre (indicateur de progression) */
  label: string;
  /** Couleur du voile de transition à l'entrée de la scène */
  veil: string;
};

export const SECTIONS: Section[] = [
  { id: 'intro', weight: 1.2, label: 'Une surprise', veil: '#000000' },
  { id: 'tunnel', weight: 1.8, label: 'Le passage', veil: '#ffe7b0' },
  { id: 'earth', weight: 6.5, label: 'Le monde', veil: '#cfe3ff' },
  { id: 'portrait', weight: 4, label: 'La reine', veil: '#fff1d6' },
  { id: 'cake', weight: 5, label: 'Le gâteau', veil: '#000000' },
  { id: 'gallery', weight: 7.5, label: 'Nos souvenirs', veil: '#000000' },
  { id: 'cinema', weight: 4.5, label: 'Le cinéma', veil: '#000000' },
  { id: 'garden', weight: 5.5, label: 'Le jardin', veil: '#0a0f1f' },
  { id: 'reasons', weight: 4, label: 'Les raisons', veil: '#000000' },
  { id: 'gift', weight: 3.5, label: 'Le cadeau', veil: '#000000' },
  { id: 'finale', weight: 7, label: 'Pour toujours', veil: '#0a0c1c' },
];

export const TOTAL_WEIGHT = SECTIONS.reduce((a, s) => a + s.weight, 0);

export type Range = { start: number; end: number };

export const RANGES: Record<SectionId, Range> = (() => {
  const out = {} as Record<SectionId, Range>;
  let acc = 0;
  for (const s of SECTIONS) {
    const start = acc / TOTAL_WEIGHT;
    acc += s.weight;
    out[s.id] = { start, end: acc / TOTAL_WEIGHT };
  }
  return out;
})();

/** Convertit un instant local (0..1) d'une scène en instant global de la timeline. */
export function toGlobal(id: SectionId, local: number): number {
  const r = RANGES[id];
  return r.start + (r.end - r.start) * local;
}

/** Progression locale (peut sortir de 0..1) d'une scène pour une progression globale. */
export function toLocal(id: SectionId, global: number): number {
  const r = RANGES[id];
  return (global - r.start) / (r.end - r.start);
}

export function sectionAt(global: number): SectionId {
  for (const s of SECTIONS) {
    if (global < RANGES[s.id].end) return s.id;
  }
  return 'finale';
}

/** Voiles internes supplémentaires (en plus des voiles entre scènes). */
export const EXTRA_VEILS: { at: number; width: number; color: string; strength: number }[] = [
  // Traversée des nuages terrestres
  { at: toGlobal('earth', 0.6), width: 0.006, color: '#f3f7ff', strength: 0.96 },
  // Montée au-dessus des nuages pendant le final
  { at: toGlobal('finale', 0.17), width: 0.006, color: '#e9f0ff', strength: 0.9 },
];

/** Demi-largeur (en progression globale) des fondus entre scènes. */
export const VEIL_HALF_WIDTH = 0.0065;

/**
 * Mutable, partagé hors React (lu à chaque image par les scènes 3D).
 * `progress` est la position scrubée de la timeline.
 */
export const film = {
  progress: 0,
  velocity: 0,
  /** Force l'affichage d'une scène (préchauffage des shaders pendant le chargement). */
  forced: null as SectionId | null,
  /** Progression locale utilisée pendant le préchauffage */
  forcedLocal: 0.5,
  /** Masque toutes les scènes (pendant une compilation asynchrone des shaders) */
  hold: false,
  /** Temps écoulé (s) — mis à jour par la boucle de rendu */
  time: 0,
};

export function activeSection(): SectionId {
  return film.forced ?? sectionAt(film.progress);
}

/** Progression locale de la scène, bornée 0..1 (avec préchauffage au milieu). */
export function localProgress(id: SectionId): number {
  if (film.forced) return film.forced === id ? film.forcedLocal : 0;
  return clamp01(toLocal(id, film.progress));
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Remappe v de [a,b] vers [0,1] (borné). */
export const remap = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t: number) => t * t * t;

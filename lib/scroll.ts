/**
 * Accès global au défilement (Lenis) : verrouillage pendant l'introduction,
 * défilement automatique (plongée dans le tunnel), retour au début.
 */
import type Lenis from 'lenis';

export const scrollApi = {
  lenis: null as Lenis | null,
  /** Hauteur totale défilable (px) */
  max: () => (typeof document === 'undefined' ? 1 : Math.max(1, document.documentElement.scrollHeight - window.innerHeight)),
  toProgress(p: number, opts: { duration?: number; immediate?: boolean; onComplete?: () => void } = {}) {
    const target = p * this.max();
    if (this.lenis) {
      this.lenis.scrollTo(target, {
        duration: opts.duration ?? 2,
        immediate: opts.immediate,
        lock: !opts.immediate,
        force: true,
        easing: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
        onComplete: opts.onComplete,
      });
    } else {
      window.scrollTo({ top: target, behavior: opts.immediate ? 'auto' : 'smooth' });
      if (opts.onComplete) window.setTimeout(opts.onComplete, (opts.duration ?? 2) * 1000);
    }
  },
  /** Termine immédiatement le lissage du scrub (saut sans traverser les scènes) */
  settle: () => {},
  stop() {
    this.lenis?.stop();
  },
  start() {
    this.lenis?.start();
  },
};

/** État temporel de l'introduction (horloge performance.now en secondes) */
export const introState = {
  /** début de l'écran noir + battement de cœur */
  startedAt: -1,
  /** clic sur « Découvrir ma surprise » */
  openAt: -1,
  /** impulsion du battement de cœur (0..1, décroît) */
  pulse: 0,
};

export const now = () => performance.now() / 1000;

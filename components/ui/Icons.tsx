/** Icônes fines (trait 1.5px), dessinées pour l'expérience */
type P = { className?: string };
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const IconPlay = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} aria-hidden>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />
  </svg>
);
export const IconPause = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} aria-hidden>
    <rect x="6.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" />
    <rect x="14" y="5" width="3.5" height="14" rx="1" fill="currentColor" />
  </svg>
);
export const IconNext = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} {...base} aria-hidden>
    <path d="M6 6l8 6-8 6zM17.5 6v12" />
  </svg>
);
export const IconPrev = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} {...base} aria-hidden>
    <path d="M18 6l-8 6 8 6zM6.5 6v12" />
  </svg>
);
export const IconMic = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} {...base} aria-hidden>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M8.5 21h7" />
  </svg>
);
export const IconWind = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} {...base} aria-hidden>
    <path d="M3 9h11a3 3 0 10-3-3M3 15h15a3 3 0 11-3 3M3 12h8" />
  </svg>
);
export const IconClose = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} {...base} aria-hidden>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const IconMotion = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} {...base} aria-hidden>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6" />
  </svg>
);
export const IconStill = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} {...base} aria-hidden>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M4 20L20 4" />
  </svg>
);
export const IconReplay = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} {...base} aria-hidden>
    <path d="M4 12a8 8 0 108-8 8.2 8.2 0 00-5.7 2.3L4 8.5M4 4v4.5h4.5" />
  </svg>
);
export const IconHeart = (p: P) => (
  <svg viewBox="0 0 24 24" {...p} {...base} aria-hidden>
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0112 7.3a4.3 4.3 0 017.5 2.5C19.5 15.4 12 20 12 20z" />
  </svg>
);

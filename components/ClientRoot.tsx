'use client';
/**
 * L'expérience est entièrement rendue côté navigateur (WebGL, Web Audio,
 * micro) : on évite le rendu serveur et on affiche un écran d'attente sobre.
 */
import dynamic from 'next/dynamic';

const Experience = dynamic(() => import('./Experience'), {
  ssr: false,
  loading: () => (
    <div className="loader" aria-busy="true">
      <div className="loader__inner">
        <p className="loader__title">Pour toi</p>
        <div className="loader__label">Ouverture…</div>
      </div>
    </div>
  ),
});

export default function ClientRoot() {
  return <Experience />;
}

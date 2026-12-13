'use client';
/**
 * Chef d'orchestre : détection de l'appareil, préchargement des médias,
 * montage du canvas WebGL unique et de l'interface superposée.
 */
import { Component, useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { useStore } from '@/lib/store';
import { preloadAll } from '@/lib/assets';
import { QUALITY, detectQuality, isWebGLAvailable, prefersReducedMotion, qualityRef, type QualityTier } from '@/lib/quality';
import { ScrollDriver } from './ui/ScrollDriver';
import { CakePanel, CinemaPanel, FinalePanel, GiftPanel, Hud, Intro, Lightbox, Loader, ReasonsPanel } from './ui/Overlays';
import { Fallback } from './ui/Fallback';

const Stage = dynamic(() => import('./canvas/Stage'), { ssr: false });

/** Si la 3D plante (pilote graphique capricieux…), on bascule sur la version simple. */
class SafeStage extends Component<{ children: ReactNode; onError: (e: unknown) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error('[experience] erreur de rendu 3D', error);
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Mode = 'checking' | 'webgl' | 'fallback';

export default function Experience() {
  const [mode, setMode] = useState<Mode>('checking');
  const [assetsReady, setAssetsReady] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | undefined>();
  const set = useStore((s) => s.set);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('simple') || !isWebGLAvailable()) {
      setMode('fallback');
      return;
    }
    // Qualité : détection automatique, ou forcée avec ?q=low|medium|high
    const forced = params.get('q') as QualityTier | null;
    const tier: QualityTier = forced && forced in QUALITY ? forced : detectQuality();
    qualityRef.tier = tier;
    qualityRef.settings = QUALITY[tier];
    const reduced = prefersReducedMotion();
    qualityRef.reduced = reduced;
    set({ quality: tier, reducedMotion: reduced });
    setMode('webgl');

    let cancelled = false;
    preloadAll((p, label) => {
      if (!cancelled) set({ loadProgress: p * 0.6, loadLabel: label });
    })
      .catch((e) => console.warn('[experience] préchargement incomplet', e))
      .finally(() => {
        if (!cancelled) setAssetsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [set]);

  // Perte du contexte WebGL (onglet en arrière-plan sur mobile, mémoire saturée)
  useEffect(() => {
    if (mode !== 'webgl') return;
    const onLost = (e: Event) => {
      e.preventDefault();
      console.warn('[experience] contexte WebGL perdu');
    };
    const onRestored = () => window.location.reload();
    const canvas = () => document.querySelector('canvas');
    const id = window.setInterval(() => {
      const c = canvas();
      if (!c) return;
      c.addEventListener('webglcontextlost', onLost);
      c.addEventListener('webglcontextrestored', onRestored);
      clearInterval(id);
    }, 500);
    return () => {
      clearInterval(id);
      const c = canvas();
      c?.removeEventListener('webglcontextlost', onLost);
      c?.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [mode]);

  if (mode === 'fallback') return <Fallback reason={fallbackReason} />;

  return (
    <>
      {mode === 'webgl' && assetsReady && (
        <SafeStage
          onError={() => {
            setFallbackReason('Version simplifiée — la 3D n’a pas pu démarrer sur cet appareil');
            setMode('fallback');
            document.documentElement.classList.remove('is-locked');
          }}
        >
          <Stage />
        </SafeStage>
      )}
      <ScrollDriver />
      <Intro />
      <CakePanel />
      <CinemaPanel />
      <ReasonsPanel />
      <GiftPanel />
      <FinalePanel />
      <Lightbox />
      <Hud />
      <Loader />
    </>
  );
}

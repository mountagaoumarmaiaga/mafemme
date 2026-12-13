'use client';
/**
 * Interface superposée : chargement, introduction, commandes (son,
 * animations), chapitres, panneaux interactifs de chaque scène.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useStore, store } from '@/lib/store';
import { audio } from '@/lib/audio';
import { cinema } from '@/lib/cinema';
import { assets, getPhoto } from '@/lib/assets';
import { scrollApi, introState, now } from '@/lib/scroll';
import { RANGES, SECTIONS, film, localProgress, activeSection } from '@/lib/timeline';
import { qualityRef } from '@/lib/quality';
import { useFilmCondition } from './hooks';
import { experienceConfig as cfg } from '@/config/experience.config';
import {
  IconClose,
  IconMic,
  IconMotion,
  IconNext,
  IconPause,
  IconPlay,
  IconPrev,
  IconReplay,
  IconStill,
  IconWind,
} from './Icons';

/* ═══════════════════════ Séquence d'ouverture ═══════════════════════ */

export function beginIntro() {
  introState.startedAt = now();
  introState.openAt = -1;
  store().set({ phase: 'intro' });
  audio.startHeartbeat(56);
}

export function openEnvelope() {
  if (store().phase !== 'intro') return;
  store().set({ phase: 'opening' });
  introState.openAt = now();
  audio.stopHeartbeat();
  audio.shimmer(1.2, 3);
  window.setTimeout(() => audio.startMusic(assets.musicUrl, cfg.music.volume), 900);
  window.setTimeout(() => {
    scrollApi.toProgress(RANGES.earth.start + 0.003, {
      duration: qualityRef.reduced ? 3 : 6.5,
      onComplete: () => store().set({ phase: 'experience' }),
    });
  }, 2700);
}

export function replay() {
  cinema.pause();
  audio.stopListening();
  store().resetInteractive();
  // l'enveloppe se reforme directement (sans les 3,5 s d'écran noir)
  introState.startedAt = now() - 3.5;
  introState.openAt = -1;
  scrollApi.toProgress(0, { immediate: true });
  scrollApi.settle();
  film.progress = 0;
  store().set({ phase: 'intro' });
  audio.startHeartbeat(56);
}

/* ═══════════════════════ Chargement ═══════════════════════ */

export function Loader() {
  const phase = useStore((s) => s.phase);
  const progress = useStore((s) => s.loadProgress);
  const label = useStore((s) => s.loadLabel);
  const [shown, setShown] = useState(0);
  const r = 66;
  const C = 2 * Math.PI * r;

  // le pourcentage affiché rattrape doucement la valeur réelle
  useEffect(() => {
    const o = { v: shown };
    const tw = gsap.to(o, { v: progress, duration: 0.6, ease: 'power2.out', onUpdate: () => setShown(o.v) });
    return () => {
      tw.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress]);

  const enter = async (withSound: boolean) => {
    await audio.unlock();
    useStore.getState().set({ musicOn: withSound });
    audio.setMuted(!withSound);
    beginIntro();
  };

  const hidden = phase !== 'loading' && phase !== 'gate';
  return (
    <div className={`loader ${hidden ? 'is-hidden' : ''}`} role="dialog" aria-label="Chargement de l'expérience">
      <div className="loader__inner">
        <p className="loader__title">Pour toi</p>
        {phase === 'loading' ? (
          <>
            <div className="loader__ring" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(shown * 100)}>
              <svg viewBox="0 0 148 148">
                <circle cx="74" cy="74" r={r} stroke="rgba(243,226,192,0.12)" strokeWidth="1" fill="none" />
                <circle
                  cx="74"
                  cy="74"
                  r={r}
                  stroke="url(#gold)"
                  strokeWidth="1.6"
                  fill="none"
                  strokeDasharray={C}
                  strokeDashoffset={C * (1 - shown)}
                  strokeLinecap="round"
                />
                <defs>
                  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#a97c33" />
                    <stop offset="0.5" stopColor="#fff3d2" />
                    <stop offset="1" stopColor="#d9b26a" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="loader__pct">
                <span>
                  {Math.round(shown * 100)}
                  <small>%</small>
                </span>
              </div>
            </div>
            <div className="loader__label">{label}</div>
          </>
        ) : (
          <div className="gate">
            <p>Installe-toi confortablement, monte le son, et laisse-toi guider.</p>
            <button className="btn" onClick={() => enter(true)} autoFocus>
              Entrer
            </button>
            <button className="link" onClick={() => enter(false)}>
              Continuer sans le son
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════ Introduction ═══════════════════════ */

export function Intro() {
  const phase = useStore((s) => s.phase);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (phase !== 'intro') return;
    setStep(0);
    const elapsed = Math.max(0, now() - introState.startedAt);
    const timers = [
      window.setTimeout(() => setStep(1), Math.max(0, 2600 - elapsed * 1000)),
      window.setTimeout(() => setStep(2), Math.max(0, 5200 - elapsed * 1000)),
      window.setTimeout(() => setStep(3), Math.max(0, 7400 - elapsed * 1000)),
    ];
    return () => timers.forEach(clearTimeout);
  }, [phase]);

  // pulsation du battement de cœur
  useEffect(() => {
    const off = audio.onBeat(() => {
      introState.pulse = 1;
    });
    return () => {
      off();
    };
  }, []);

  if (phase !== 'intro' && phase !== 'opening') return null;
  const leaving = phase === 'opening';
  return (
    <div className={`intro ${leaving ? 'is-leaving' : ''}`}>
      <p className={`intro__line ${step >= 1 ? 'is-in' : ''}`}>{cfg.texts.intro[0]}</p>
      <p className={`intro__line ${step >= 2 ? 'is-in' : ''}`}>{cfg.texts.intro[1]}</p>
      <button className={`btn ${step >= 3 ? 'is-in' : ''}`} onClick={openEnvelope} tabIndex={step >= 3 ? 0 : -1}>
        {cfg.texts.introButton}
      </button>
    </div>
  );
}

/* ═══════════════════════ HUD ═══════════════════════ */

export function Hud() {
  const phase = useStore((s) => s.phase);
  const musicOn = useStore((s) => s.musicOn);
  const reduced = useStore((s) => s.reducedMotion);
  const section = useStore((s) => s.section);
  const set = useStore((s) => s.set);
  const scrolled = useFilmCondition(() => film.progress > RANGES.earth.start + 0.02);

  useEffect(() => {
    qualityRef.reduced = reduced;
    document.documentElement.classList.toggle('reduce-motion', reduced);
  }, [reduced]);

  if (phase === 'loading' || phase === 'gate') return null;
  const idx = SECTIONS.findIndex((s) => s.id === section);
  return (
    <>
      <div className="hud">
        <button
          className="hud__btn"
          aria-pressed={musicOn}
          aria-label={musicOn ? 'Couper le son' : 'Activer le son'}
          title={musicOn ? 'Couper le son' : 'Activer le son'}
          onClick={async () => {
            await audio.unlock();
            const next = !musicOn;
            audio.setMuted(!next);
            if (next && !audio.started && store().phase === 'experience') audio.startMusic(assets.musicUrl, cfg.music.volume);
            set({ musicOn: next });
          }}
        >
          <span className={`eq ${musicOn ? '' : 'is-off'}`}>
            <i />
            <i />
            <i />
            <i />
          </span>
        </button>
        <button
          className="hud__btn"
          aria-pressed={!reduced}
          aria-label={reduced ? 'Réactiver les animations' : 'Réduire les animations'}
          title={reduced ? 'Réactiver les animations' : 'Réduire les animations'}
          onClick={() => set({ reducedMotion: !reduced })}
        >
          {reduced ? <IconStill /> : <IconMotion />}
        </button>
      </div>
      {phase === 'experience' && (
        <nav className="chapters" aria-label="Chapitres">
          {SECTIONS.slice(2).map((s, i) => (
            <div key={s.id} className={`chapters__dot ${s.id === section ? 'is-active' : ''} ${i + 2 < idx ? 'is-past' : ''}`}>
              {s.label}
            </div>
          ))}
        </nav>
      )}
      {phase === 'experience' && (
        <div className="scroll-hint" style={{ opacity: scrolled ? 0 : 1 }}>
          <span>Fais défiler doucement</span>
          <span className="scroll-hint__line" />
        </div>
      )}
    </>
  );
}

/* ═══════════════════════ Gâteau ═══════════════════════ */

function blowOut() {
  const st = store();
  if (st.candlesOut) return;
  audio.stopListening();
  audio.blow();
  st.set({ candlesOut: true, candlesOutAt: now(), mic: 'idle' });
  if (cfg.music.birthdayMelody) window.setTimeout(() => audio.playBirthdayMelody(), 1400);
}

export function CakePanel() {
  const section = useStore((s) => s.section);
  const out = useStore((s) => s.candlesOut);
  const mic = useStore((s) => s.mic);
  const set = useStore((s) => s.set);
  const ready = useFilmCondition(() => activeSection() === 'cake' && localProgress('cake') > 0.16);
  const meter = useRef<HTMLElement>(null);

  useEffect(() => {
    if (mic !== 'listening') return;
    const tick = () => {
      if (meter.current) meter.current.style.transform = `scaleX(${audio.micLevel.toFixed(3)})`;
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [mic]);

  // couper le micro si l'on quitte la scène
  useEffect(() => {
    if (section !== 'cake' && mic === 'listening') {
      audio.stopListening();
      set({ mic: 'idle' });
    }
  }, [section, mic, set]);

  if (section !== 'cake') return null;
  if (out)
    return (
      <div className="celebrate" aria-live="polite">
        <h2>{cfg.texts.cakeCelebration}</h2>
      </div>
    );
  if (!ready) return null;

  const listen = async () => {
    set({ mic: 'requesting' });
    const res = await audio.listenForBlow(blowOut);
    set({ mic: res });
  };

  return (
    <div className="panel panel--bottom">
      <p className="wish">{cfg.texts.cakeWish}</p>
      {mic === 'listening' ? (
        <>
          <p className="note">Souffle doucement vers le micro…</p>
          <div className="meter">
            <i ref={meter} style={{ transform: 'scaleX(0)' }} />
          </div>
          <button className="link" onClick={blowOut}>
            Ou touche ici
          </button>
        </>
      ) : (
        <>
          <div className="panel__row">
            <button className="btn" onClick={blowOut}>
              <IconWind />
              Souffler les bougies
            </button>
            {mic !== 'unsupported' && mic !== 'denied' && (
              <button className="btn btn--ghost" onClick={listen} disabled={mic === 'requesting'}>
                <IconMic />
                {mic === 'requesting' ? 'Autorisation…' : 'Avec le micro'}
              </button>
            )}
          </div>
          {(mic === 'denied' || mic === 'unsupported') && (
            <p className="note">Le micro n’est pas disponible — le bouton fonctionne tout aussi bien.</p>
          )}
          <p className="note">Fais tourner le gâteau du bout du doigt</p>
        </>
      )}
    </div>
  );
}

/* ═══════════════════════ Galerie : agrandissement ═══════════════════════ */

export function Lightbox() {
  const index = useStore((s) => s.lightbox);
  const set = useStore((s) => s.set);
  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && set({ lightbox: null });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, set]);
  if (index === null) return null;
  const item = cfg.gallery[index];
  const photo = getPhoto(item.src);
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={item.caption} onClick={() => set({ lightbox: null })}>
      <figure onClick={(e) => e.stopPropagation()}>
        {photo.placeholder ? (
          <div className="placeholder-card">
            Photo à ajouter
            <code>public{item.src}</code>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.src} alt={item.caption} />
        )}
        <figcaption>
          <strong>{item.caption}</strong>
          {item.detail && <span>{item.detail}</span>}
        </figcaption>
      </figure>
      <button className="hud__btn close-x" aria-label="Fermer" onClick={() => set({ lightbox: null })}>
        <IconClose />
      </button>
    </div>
  );
}

/* ═══════════════════════ Cinéma ═══════════════════════ */

export function CinemaPanel() {
  const section = useStore((s) => s.section);
  const playing = useStore((s) => s.videoPlaying);
  const index = useStore((s) => s.videoIndex);
  const ready = useFilmCondition(() => activeSection() === 'cinema' && localProgress('cinema') > 0.52);
  const bar = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!ready) return;
    const tick = () => {
      if (bar.current) bar.current.style.transform = `scaleX(${cinema.progress().toFixed(4)})`;
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [ready]);

  if (section !== 'cinema' || !ready || !cfg.videos.length) return null;
  const v = cfg.videos[index];
  const missing = assets.videoExists.get(v.src) !== true;
  return (
    <div className="panel panel--bottom">
      <div className="player glass">
        <div className="player__controls">
          <button className="player__btn" aria-label="Vidéo précédente" onClick={() => cinema.prev()}>
            <IconPrev />
          </button>
          <button className="player__btn player__btn--main" aria-label={playing ? 'Pause' : 'Lecture'} onClick={() => cinema.toggle()}>
            {playing ? <IconPause /> : <IconPlay />}
          </button>
          <button className="player__btn" aria-label="Vidéo suivante" onClick={() => cinema.next()}>
            <IconNext />
          </button>
        </div>
        <div className="player__info">
          <div className="player__meta">
            {String(index + 1).padStart(2, '0')} / {String(cfg.videos.length).padStart(2, '0')}
            {missing ? ' · à ajouter' : ''}
          </div>
          <div className="player__title">{v.title}</div>
        </div>
        <div
          className="player__bar"
          onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            cinema.seek((e.clientX - r.left) / r.width);
          }}
        >
          <i ref={bar} style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════ Constellation ═══════════════════════ */

export function ReasonsPanel() {
  const section = useStore((s) => s.section);
  const found = useStore((s) => s.reasonsFound);
  const open = useStore((s) => s.reasonOpen);
  const complete = useStore((s) => s.reasonsComplete);
  const set = useStore((s) => s.set);
  const ready = useFilmCondition(() => activeSection() === 'reasons' && localProgress('reasons') > 0.08);

  useEffect(() => {
    if (open === null) return;
    const id = window.setTimeout(() => set({ reasonOpen: null }), 7000);
    return () => clearTimeout(id);
  }, [open, set]);

  if (section !== 'reasons' || !ready) return null;
  const reason = open !== null ? cfg.reasons[open] : null;
  return (
    <>
      <div className="panel panel--top" style={{ pointerEvents: 'none' }}>
        <div className="counter">
          <b>{found.length}</b> / {cfg.reasons.length} étoiles
        </div>
      </div>
      {reason ? (
        <div className="panel panel--bottom" key={open}>
          <div className="reason-card glass" onClick={() => set({ reasonOpen: null })} role="status">
            <div className="reason-card__kicker">Raison n° {open! + 1}</div>
            <div className="reason-card__title">{reason.title}</div>
            <p className="reason-card__msg">{reason.message}</p>
          </div>
        </div>
      ) : complete ? (
        <div className="panel panel--bottom">
          <p className="wish">{cfg.texts.reasonsComplete}</p>
        </div>
      ) : (
        <div className="panel panel--bottom" style={{ pointerEvents: 'none' }}>
          <span className="pulse-hint">{cfg.texts.reasonsHint}</span>
        </div>
      )}
    </>
  );
}

/* ═══════════════════════ Cadeau & lettre ═══════════════════════ */

export function GiftPanel() {
  const section = useStore((s) => s.section);
  const opened = useStore((s) => s.giftOpened);
  const letterOpen = useStore((s) => s.letterOpen);
  const set = useStore((s) => s.set);
  const ready = useFilmCondition(() => activeSection() === 'gift' && localProgress('gift') > 0.12);
  return (
    <>
      {section === 'gift' && ready && !opened && (
        <div className="panel panel--bottom" style={{ pointerEvents: 'none' }}>
          <span className="pulse-hint">Touche la boîte</span>
        </div>
      )}
      {section === 'gift' && opened && !letterOpen && (
        <div className="panel panel--bottom">
          <button className="btn btn--ghost" onClick={() => set({ letterOpen: true })}>
            Relire la lettre
          </button>
        </div>
      )}
      {letterOpen && <Letter onClose={() => set({ letterOpen: false })} />}
    </>
  );
}

/** Découpe en graphèmes : un emoji composé (❤️) reste un seul caractère. */
function graphemes(text: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment: (t: string) => Iterable<{ segment: string }> } }).Segmenter;
  if (Seg) return Array.from(new Seg('fr', { granularity: 'grapheme' }).segment(text), (x) => x.segment);
  return Array.from(text);
}

/** Lettre manuscrite : chaque lettre apparaît comme tracée à la plume. */
function Letter({ onClose }: { onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);
  const blocks = useMemo(
    () => [
      { cls: 'letter__hand letter__greeting', chars: graphemes(cfg.letter.greeting), text: cfg.letter.greeting },
      ...cfg.letter.paragraphs.map((p) => ({ cls: 'letter__body', chars: graphemes(p), text: p })),
      { cls: 'letter__hand letter__closing', chars: graphemes(cfg.letter.closing), text: cfg.letter.closing },
    ],
    [],
  );
  const reveal = useCallback(() => {
    root.current?.classList.add('is-done');
    setDone(true);
  }, []);
  useEffect(() => {
    const box = root.current;
    const chars = Array.from(box?.querySelectorAll<HTMLElement>('.ch') ?? []);
    // vitesse adaptée à la longueur : une lettre longue s'écrit en ~30 s
    const cps = Math.max(38, chars.length / 30) * (qualityRef.reduced ? 4 : 1);
    let i = 0;
    let raf = 0;
    let acc = 0;
    let last = performance.now();
    let userScrolled = false;
    const onWheel = () => (userScrolled = true);
    box?.addEventListener('wheel', onWheel, { passive: true });
    box?.addEventListener('touchstart', onWheel, { passive: true });
    const step = (t: number) => {
      acc += ((t - last) / 1000) * cps;
      last = t;
      let lastEl: HTMLElement | null = null;
      while (acc >= 1 && i < chars.length) {
        lastEl = chars[i++];
        lastEl.classList.add('on');
        acc -= 1;
      }
      // la plume entraîne la feuille : défilement doux pour suivre l'écriture
      if (lastEl && box && !userScrolled) {
        const target = lastEl.offsetTop - box.clientHeight * 0.62;
        if (target > box.scrollTop) box.scrollTop += (target - box.scrollTop) * 0.12;
      }
      if (i < chars.length) raf = requestAnimationFrame(step);
      else setDone(true);
    };
    raf = requestAnimationFrame(step);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      box?.removeEventListener('wheel', onWheel);
      box?.removeEventListener('touchstart', onWheel);
    };
  }, [onClose]);

  return (
    <div className="letter-overlay" role="dialog" aria-modal="true" aria-label="Lettre d'amour" onClick={() => !done && reveal()}>
      <div className="letter" ref={root}>
        {blocks.map((b, bi) => (
          <p key={bi} className={b.cls} aria-label={b.text}>
            {b.chars.map((ch, i) => (
              <span key={i} className="ch" aria-hidden>
                {ch}
              </span>
            ))}
          </p>
        ))}
        <p className="letter__sign">{cfg.signature}</p>
        {!done && <p className="letter__skip">Touche la lettre pour tout afficher</p>}
        <div className="letter__close">
          <button
            className="btn"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            Refermer la lettre
          </button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════ Final ═══════════════════════ */

export function FinalePanel() {
  const show = useFilmCondition(() => activeSection() === 'finale' && localProgress('finale') > 0.965);
  if (!show) return null;
  return (
    <button className="btn replay" onClick={replay}>
      <IconReplay />
      {cfg.texts.replay}
    </button>
  );
}

'use client';
/**
 * Moteur de défilement cinématographique :
 *  · Lenis pour un défilement fluide
 *  · GSAP + ScrollTrigger : une timeline maîtresse unique, scrubée, qui pilote
 *    la progression du film (lue par les scènes 3D) et tous les textes
 *  · voiles de transition entre les univers
 */
import { useEffect, useMemo, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { RANGES, SECTIONS, TOTAL_WEIGHT, EXTRA_VEILS, VEIL_HALF_WIDTH, film, toGlobal } from '@/lib/timeline';
import { buildScript, type Caption } from '@/lib/script';
import { scrollApi } from '@/lib/scroll';
import { useStore } from '@/lib/store';

gsap.registerPlugin(ScrollTrigger);

function Words({ text }: { text: string }) {
  const words = text.split(' ');
  return (
    <>
      {words.map((w, i) => (
        <span className="w" key={i}>
          {w}
          {i < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </>
  );
}

function CaptionView({ c, index }: { c: Caption; index: number }) {
  return (
    <div className={`caption caption--${c.style} pos--${c.position ?? 'center'}`} data-caption={index} aria-hidden="false">
      {c.kicker && <div className="caption__kicker">{c.kicker}</div>}
      <div className="caption__text">
        <Words text={c.text} />
      </div>
      {c.sub && <div className="caption__sub">{c.sub}</div>}
    </div>
  );
}

const veils = [
  ...SECTIONS.slice(1).map((s) => ({ at: RANGES[s.id].start, width: VEIL_HALF_WIDTH, color: s.veil, strength: 1 })),
  ...EXTRA_VEILS,
];

export function ScrollDriver() {
  const track = useRef<HTMLDivElement>(null);
  const captionsRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const script = useMemo(() => buildScript(), []);
  const reduced = useStore((s) => s.reducedMotion);
  const phase = useStore((s) => s.phase);

  /* Lenis + timeline maîtresse */
  useEffect(() => {
    const lenis = new Lenis({
      lerp: reduced ? 0.2 : 0.075,
      smoothWheel: true,
      wheelMultiplier: 0.85,
      touchMultiplier: 1.2,
      syncTouch: false,
    });
    scrollApi.lenis = lenis;
    lenis.on('scroll', ScrollTrigger.update);
    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: track.current,
        start: 'top top',
        end: 'bottom bottom',
        scrub: reduced ? true : 0.9,
        onUpdate: (self) => {
          film.velocity = self.getVelocity();
        },
      },
    });
    tl.to(film, { progress: 1, duration: 1 }, 0);
    scrollApi.settle = () => {
      ScrollTrigger.update();
      tl.scrollTrigger?.getTween()?.progress(1);
    };

    // Textes : apparition mot à mot, flou → net, puis disparition
    const els = captionsRef.current?.querySelectorAll<HTMLElement>('[data-caption]') ?? [];
    els.forEach((el) => {
      const c = script[Number(el.dataset.caption)];
      const gin = toGlobal(c.section, c.in);
      const gout = toGlobal(c.section, Math.min(c.out, 1));
      const span = gout - gin;
      const fade = Math.min(0.009, span * 0.3);
      const words = el.querySelectorAll('.w');
      const extras = el.querySelectorAll('.caption__kicker, .caption__sub');
      gsap.set(el, { autoAlpha: 0 });
      tl.set(el, { autoAlpha: 1 }, gin);
      tl.fromTo(
        words,
        { opacity: 0, y: reduced ? 0 : 18, filter: reduced ? 'none' : 'blur(10px)' },
        { opacity: 1, y: 0, filter: 'blur(0px)', duration: fade, stagger: { amount: fade * 0.9 } },
        gin,
      );
      if (extras.length) tl.fromTo(extras, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: fade }, gin + fade * 0.4);
      if (c.out <= 1) {
        tl.to(el, { autoAlpha: 0, y: reduced ? 0 : -14, filter: reduced ? 'none' : 'blur(6px)', duration: fade * 0.8 }, gout - fade * 0.8);
      }
    });
    tl.set({}, {}, 1);

    // Voiles de transition entre les scènes (lus à chaque image)
    const tick = () => {
      const p = film.progress;
      let best = 0;
      let color = '#000';
      for (const v of veils) {
        const d = Math.abs(p - v.at);
        if (d < v.width) {
          const k = 1 - d / v.width;
          const o = v.strength * (k * k * (3 - 2 * k));
          if (o > best) {
            best = o;
            color = v.color;
          }
        }
      }
      const el = veilRef.current;
      if (el) {
        el.style.opacity = best.toFixed(3);
        if (el.dataset.color !== color) {
          el.dataset.color = color;
          el.style.setProperty('--veil', color);
        }
      }
    };
    gsap.ticker.add(tick);

    const onResize = () => ScrollTrigger.refresh();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      gsap.ticker.remove(raf);
      gsap.ticker.remove(tick);
      tl.scrollTrigger?.kill();
      tl.kill();
      lenis.destroy();
      scrollApi.lenis = null;
    };
  }, [script, reduced]);

  /* Défilement verrouillé avant l'ouverture de l'enveloppe */
  useEffect(() => {
    if (phase === 'experience') {
      scrollApi.start();
      document.documentElement.classList.remove('is-locked');
    } else {
      scrollApi.stop();
      document.documentElement.classList.add('is-locked');
    }
  }, [phase]);

  return (
    <>
      <div ref={track} className="scroll-track" style={{ height: `${TOTAL_WEIGHT * 100}svh` }} aria-hidden />
      <div ref={captionsRef} className="captions" aria-live="polite">
        {script.map((c, i) => (
          <CaptionView key={i} c={c} index={i} />
        ))}
      </div>
      <div ref={veilRef} className="veil" />
    </>
  );
}

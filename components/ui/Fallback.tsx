'use client';
/**
 * Version sans WebGL : si l'appareil ne peut pas afficher la 3D, on garde
 * l'histoire, les photos, les vidéos et la lettre, dans une mise en page sobre.
 */
import { useState } from 'react';
import { experienceConfig as cfg } from '@/config/experience.config';

function Photo({ src, alt }: { src: string; alt: string }) {
  const [missing, setMissing] = useState(false);
  if (missing)
    return (
      <div className="placeholder-card">
        Photo à ajouter
        <code>public{src}</code>
      </div>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" onError={() => setMissing(true)} />;
}

function Video({ src, title }: { src: string; title: string }) {
  const [missing, setMissing] = useState(false);
  if (missing)
    return (
      <div className="placeholder-card" style={{ aspectRatio: '16 / 9' }}>
        Vidéo à ajouter
        <code>public{src}</code>
      </div>
    );
  return <video src={src} controls playsInline preload="metadata" title={title} onError={() => setMissing(true)} />;
}

export function Fallback({ reason }: { reason?: string }) {
  const t = cfg.texts;
  return (
    <main className="fallback">
      <section>
        <p className="notice">{reason ?? 'Version simplifiée — ton appareil ne permet pas l’affichage 3D'}</p>
        <p className="lead">{t.intro[0]}</p>
        <p className="lead">{t.intro[1]}</p>
      </section>

      <section>
        {t.earth.map((l) => (
          <p className="lead" key={l}>
            {l}
          </p>
        ))}
        <div style={{ width: 'min(420px, 100%)' }}>
          <figure>
            <Photo src={cfg.photos.reveal} alt={cfg.wife.firstName} />
          </figure>
        </div>
        <p className="script">{cfg.wife.firstName}</p>
      </section>

      <section>
        <div style={{ width: 'min(420px, 100%)' }}>
          <figure>
            <Photo src={cfg.photos.portrait} alt={cfg.wife.firstName} />
          </figure>
        </div>
        <p className="lead">{t.portrait[0]}</p>
        <p className="script">{t.portrait[1]}</p>
      </section>

      <section>
        <h2>{t.cakeCelebration}</h2>
      </section>

      <section>
        <h2>{t.gallery}</h2>
        <div className="grid">
          {cfg.gallery.map((g) => (
            <figure key={g.src}>
              <Photo src={g.src} alt={g.caption} />
              <figcaption>
                {g.caption}
                {g.detail ? ` — ${g.detail}` : ''}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {cfg.videos.length > 0 && (
        <section>
          <p className="lead">{t.cinema}</p>
          <div className="grid">
            {cfg.videos.map((v) => (
              <figure key={v.src}>
                <Video src={v.src} title={v.title} />
                <figcaption>{v.title}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section>
        <p className="lead">{t.garden}</p>
      </section>

      <section>
        <h2>{t.reasonsTitle}</h2>
        <ul>
          {cfg.reasons.map((r) => (
            <li key={r.title}>
              <strong>{r.title}</strong>
              <span>{r.message}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="letter" style={{ position: 'relative', textAlign: 'left' }}>
          <p className="letter__hand letter__greeting">{cfg.letter.greeting}</p>
          {cfg.letter.paragraphs.map((p) => (
            <p className="letter__body" key={p}>
              {p}
            </p>
          ))}
          <p className="letter__hand letter__closing">{cfg.letter.closing}</p>
          <p className="letter__sign">{cfg.signature}</p>
        </div>
      </section>

      <section>
        <h1>{t.finaleTitle.replace('\n', ' ')}</h1>
        {t.finaleLines.map((l) => (
          <p className="lead" key={l}>
            {l}
          </p>
        ))}
        <p className="script" style={{ fontSize: 'clamp(30px, 5vw, 56px)' }}>
          {cfg.signature}
        </p>
      </section>
    </main>
  );
}

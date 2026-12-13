/**
 * Le « scénario » : tous les textes synchronisés au défilement,
 * positionnés en temps local de chaque scène.
 */
import { experienceConfig as cfg } from '@/config/experience.config';
import type { SectionId } from './timeline';
import { galleryStationTime } from '@/components/scenes/GalleryScene';

export type CaptionStyle = 'lead' | 'script' | 'title' | 'gallery' | 'quote' | 'signature' | 'eyebrow';
export type Position = 'center' | 'lower' | 'upper' | 'bottom-left';

export type Caption = {
  section: SectionId;
  in: number;
  out: number;
  text: string;
  style: CaptionStyle;
  position?: Position;
  /** Texte secondaire (légendes de la galerie) */
  sub?: string;
  kicker?: string;
};

export function buildScript(): Caption[] {
  const c: Caption[] = [];
  const t = cfg.texts;

  // La Terre
  c.push({ section: 'earth', in: 0.05, out: 0.3, text: t.earth[0], style: 'lead', position: 'lower' });
  c.push({ section: 'earth', in: 0.36, out: 0.56, text: t.earth[1], style: 'lead', position: 'lower' });

  // Le portrait
  c.push({ section: 'portrait', in: 0.12, out: 0.52, text: t.portrait[0], style: 'lead', position: 'lower' });
  c.push({ section: 'portrait', in: 0.58, out: 0.97, text: t.portrait[1], style: 'script', position: 'lower' });

  // Le musée
  c.push({ section: 'gallery', in: 0.0, out: 0.08, text: t.gallery, style: 'title', position: 'center', kicker: 'Chapitre III' });
  cfg.gallery.forEach((g, i) => {
    const at = galleryStationTime(i, cfg.gallery.length);
    const half = Math.min(0.045, 0.4 / cfg.gallery.length);
    c.push({
      section: 'gallery',
      in: at - half,
      out: at + half,
      text: g.caption,
      sub: g.detail,
      kicker: `N° ${String(i + 1).padStart(2, '0')}`,
      style: 'gallery',
      position: 'bottom-left',
    });
  });

  // Le cinéma
  c.push({ section: 'cinema', in: 0.1, out: 0.34, text: t.cinema, style: 'quote', position: 'center' });

  // Le jardin
  c.push({ section: 'garden', in: 0.74, out: 0.99, text: t.garden, style: 'quote', position: 'upper' });

  // Les raisons
  c.push({ section: 'reasons', in: 0.0, out: 0.22, text: t.reasonsTitle, style: 'title', position: 'upper', kicker: t.reasonsHint });

  // Le cadeau
  c.push({ section: 'gift', in: 0.04, out: 0.55, text: t.giftTeaser, style: 'lead', position: 'upper' });

  // Le final
  c.push({ section: 'finale', in: 0.79, out: 0.885, text: t.finaleLines[0], style: 'lead', position: 'lower' });
  c.push({ section: 'finale', in: 0.875, out: 1.01, text: t.finaleLines[1], style: 'lead', position: 'upper' });
  c.push({ section: 'finale', in: 0.93, out: 1.01, text: cfg.signature, style: 'signature', position: 'lower' });

  return c;
}

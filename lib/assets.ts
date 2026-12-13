/**
 * Préchargement réel de tous les médias, avec pourcentage exact.
 * Les fichiers absents sont remplacés par des emplacements temporaires
 * clairement identifiés (jamais par des images inventées).
 */
import * as THREE from 'three';
// TTFLoader de three-stdlib : opentype.js y est inclus (celui de three l'importe depuis un CDN)
import { TTFLoader } from 'three-stdlib';
import { Font, FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { experienceConfig as cfg } from '@/config/experience.config';
import { makePhotoPlaceholder } from './three/canvasTextures';

export type PhotoAsset = {
  texture: THREE.Texture;
  /** largeur / hauteur */
  aspect: number;
  placeholder: boolean;
  src: string;
};

export const assets = {
  photos: new Map<string, PhotoAsset>(),
  font3d: null as Font | null,
  earth: {} as Partial<Record<'day' | 'night' | 'clouds' | 'specular' | 'normal', THREE.Texture>>,
  musicUrl: null as string | null,
  videoExists: new Map<string, boolean>(),
  ready: false,
};

export const FONT_SCRIPT = '/fonts/great-vibes.woff';
export const FONT_SERIF = '/fonts/cormorant-600.woff';
export const FONT_SERIF_ITALIC = '/fonts/cormorant-500-italic.woff';
export const FONT_SANS = '/fonts/jost-400.woff';

let maxAnisotropy = 8;
export function setMaxAnisotropy(v: number) {
  maxAnisotropy = v;
}

async function exists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (!res.ok) return false;
    const type = res.headers.get('content-type') || '';
    // Certains hébergeurs renvoient une page HTML 200 pour un fichier manquant
    return !type.includes('text/html');
  } catch {
    return false;
  }
}

function loadTexture(url: string): Promise<THREE.Texture | null> {
  return new Promise((resolve) => {
    new THREE.TextureLoader().load(
      url,
      (t) => resolve(t),
      undefined,
      () => resolve(null),
    );
  });
}

/** Télécharge un fichier en suivant la progression octet par octet. */
async function fetchWithProgress(url: string, onProgress: (f: number) => void): Promise<Blob | null> {
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) return null;
    const type = res.headers.get('content-type') || '';
    if (type.includes('text/html')) return null;
    const total = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    const chunks: BlobPart[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value as BlobPart);
        received += value.length;
        if (total) onProgress(Math.min(1, received / total));
      }
    }
    onProgress(1);
    return new Blob(chunks, { type: type || 'audio/mpeg' });
  } catch {
    return null;
  }
}

async function loadFont3D(): Promise<Font | null> {
  try {
    // TTFLoader.load() de three-stdlib renvoie la police opentype brute (sans la
    // convertir) : on télécharge nous-mêmes et on appelle parse(), qui convertit.
    const res = await fetch(FONT_SERIF);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = new TTFLoader().parse(await res.arrayBuffer());
    const font = new Font(json as unknown as ConstructorParameters<typeof Font>[0]);
    if (!(font.data as { glyphs?: Record<string, unknown> }).glyphs?.A) throw new Error('glyphes absents');
    return font;
  } catch (e) {
    console.warn('[assets] police TTF illisible, repli sur la police de secours', e);
    try {
      return await new FontLoader().loadAsync('/fonts/fallback.typeface.json');
    } catch {
      return null;
    }
  }
}

function prepPhoto(t: THREE.Texture) {
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAnisotropy;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

export function getPhoto(src: string, label = 'Photo', caption = ''): PhotoAsset {
  const found = assets.photos.get(src);
  if (found) return found;
  // Ne devrait pas arriver après le préchargement, mais on reste robuste
  const texture = makePhotoPlaceholder(label, caption, src);
  const a: PhotoAsset = { texture, aspect: 4 / 5, placeholder: true, src };
  assets.photos.set(src, a);
  return a;
}

/**
 * Précharge l'ensemble des médias.
 * @param onProgress reçoit (fraction 0..1, libellé)
 */
export async function preloadAll(onProgress: (p: number, label: string) => void) {
  type Job = { weight: number; label: string; run: (sub: (f: number) => void) => Promise<void> };
  const jobs: Job[] = [];

  // Polices du document (DOM + textures canvas)
  jobs.push({
    weight: 1,
    label: 'Typographies',
    run: async () => {
      if (typeof document !== 'undefined' && document.fonts) {
        await Promise.all([
          document.fonts.load('600 40px "Cormorant Garamond"'),
          document.fonts.load('italic 500 40px "Cormorant Garamond"'),
          document.fonts.load('400 40px "Great Vibes"'),
          document.fonts.load('400 20px "Jost"'),
        ]).catch(() => undefined);
      }
    },
  });

  // Police des lettres d'or 3D
  jobs.push({
    weight: 1.5,
    label: 'Lettres d’or',
    run: async () => {
      assets.font3d = await loadFont3D();
      // Préchauffe aussi les polices SDF (troika) dans le cache HTTP
      await Promise.all([FONT_SCRIPT, FONT_SERIF_ITALIC, FONT_SANS].map((u) => fetch(u).catch(() => null)));
    },
  });

  // Photographies
  const photoList: { src: string; label: string; caption: string }[] = [
    { src: cfg.photos.reveal, label: 'Portrait', caption: 'Révélée au-delà des nuages' },
    { src: cfg.photos.portrait, label: 'Portrait', caption: 'La reine de mon univers' },
    ...cfg.gallery.map((g, i) => ({ src: g.src, label: `Souvenir ${i + 1}`, caption: g.caption })),
  ];
  const uniquePhotos = photoList.filter((p, i) => photoList.findIndex((q) => q.src === p.src) === i);
  for (const p of uniquePhotos) {
    jobs.push({
      weight: 1,
      label: 'Photographies',
      run: async () => {
        const tex = p.src ? await loadTexture(p.src) : null;
        if (tex && tex.image) {
          const img = tex.image as { width: number; height: number };
          assets.photos.set(p.src, { texture: prepPhoto(tex), aspect: img.width / img.height, placeholder: false, src: p.src });
        } else {
          assets.photos.set(p.src, {
            texture: makePhotoPlaceholder(p.label, p.caption, p.src),
            aspect: 4 / 5,
            placeholder: true,
            src: p.src,
          });
        }
      },
    });
  }

  // Textures satellites de la Terre (facultatives)
  for (const key of ['day', 'night', 'clouds', 'specular', 'normal'] as const) {
    jobs.push({
      weight: 0.8,
      label: 'Planète Terre',
      run: async () => {
        const url = cfg.earthTextures[key];
        if (!url || !(await exists(url))) return;
        const t = await loadTexture(url);
        if (!t) return;
        if (key === 'day' || key === 'night') t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = maxAnisotropy;
        assets.earth[key] = t;
      },
    });
  }

  // Musique (téléchargement complet avec progression réelle)
  jobs.push({
    weight: 4,
    label: 'Musique',
    run: async (sub) => {
      const src = cfg.music.background;
      if (!src || !(await exists(src))) return;
      const blob = await fetchWithProgress(src, sub);
      if (blob) assets.musicUrl = URL.createObjectURL(blob);
    },
  });

  // Vidéos (vérification seulement — elles sont diffusées en streaming)
  for (const v of cfg.videos) {
    jobs.push({
      weight: 0.3,
      label: 'Vidéos',
      run: async () => {
        assets.videoExists.set(v.src, await exists(v.src));
      },
    });
  }

  const total = jobs.reduce((a, j) => a + j.weight, 0);
  const progress = new Array(jobs.length).fill(0);
  const report = (label: string) => {
    let done = 0;
    jobs.forEach((j, i) => (done += j.weight * progress[i]));
    onProgress(done / total, label);
  };

  // Exécution parallèle limitée (4 à la fois)
  let cursor = 0;
  const worker = async () => {
    while (cursor < jobs.length) {
      const i = cursor++;
      const job = jobs[i];
      report(job.label);
      try {
        await job.run((f) => {
          progress[i] = f;
          report(job.label);
        });
      } catch (e) {
        console.warn('[assets]', job.label, e);
      }
      progress[i] = 1;
      report(job.label);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  assets.ready = true;
}

/**
 * Textures générées sur canvas : emplacements temporaires élégants,
 * halos, papier, bruit… (aucune image externe requise)
 */
import * as THREE from 'three';

const GOLD = '#d9b26a';
const CHAMPAGNE = '#f3e2c0';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** Emplacement « PHOTO À AJOUTER » — clairement identifié. */
export function makePhotoPlaceholder(label: string, caption: string, src: string): THREE.Texture {
  const W = 1024,
    H = 1280;
  const { c, ctx } = canvas(W, H);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#1a1426');
  g.addColorStop(0.5, '#120d1b');
  g.addColorStop(1, '#2a1520');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // halo central
  const r = ctx.createRadialGradient(W / 2, H * 0.42, 10, W / 2, H * 0.42, W * 0.7);
  r.addColorStop(0, 'rgba(243,200,180,0.22)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, W, H);
  // double filet doré
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.lineWidth = 1;
  ctx.strokeRect(66, 66, W - 132, H - 132);
  // silhouette de cœur stylisée
  ctx.save();
  ctx.translate(W / 2, H * 0.38);
  ctx.scale(3.2, 3.2);
  ctx.beginPath();
  ctx.moveTo(0, 22);
  ctx.bezierCurveTo(-42, -6, -26, -40, 0, -22);
  ctx.bezierCurveTo(26, -40, 42, -6, 0, 22);
  ctx.strokeStyle = 'rgba(217,178,106,0.85)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.fillStyle = CHAMPAGNE;
  ctx.font = '400 30px "Jost", sans-serif';
  ctx.letterSpacing = '10px';
  ctx.fillText('PHOTO À AJOUTER', W / 2, H * 0.6);
  ctx.letterSpacing = '0px';
  ctx.fillStyle = GOLD;
  ctx.font = 'italic 500 64px "Cormorant Garamond", serif';
  wrapText(ctx, caption || label, W - 220).forEach((l, i) => ctx.fillText(l, W / 2, H * 0.69 + i * 72));
  ctx.fillStyle = 'rgba(243,226,192,0.55)';
  ctx.font = '400 26px "Jost", monospace';
  ctx.fillText(`public${src}`, W / 2, H - 120);
  ctx.font = '400 22px "Jost", sans-serif';
  ctx.fillText('config/experience.config.ts', W / 2, H - 84);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let glow: THREE.Texture | null = null;
/** Halo radial doux (sprites, particules). */
export function glowTexture(): THREE.Texture {
  if (glow) return glow;
  const S = 128;
  const { c, ctx } = canvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  glow = new THREE.CanvasTexture(c);
  return glow;
}

/** Bruit fin (glaçage, papier, velours). */
export function noiseTexture(size = 256, contrast = 1): THREE.Texture {
  const { c, ctx } = canvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 255 * contrast * 0.5;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // léger flou pour un grain organique
  ctx.filter = 'blur(1px)';
  ctx.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Papier de lettre ivoire avec texte manuscrit (vu de loin sur la lettre 3D). */
export function makeLetterTexture(lines: string[], greeting: string, closing: string): THREE.Texture {
  const W = 1024,
    H = 1448;
  const { c, ctx } = canvas(W, H);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#fbf3e4');
  g.addColorStop(1, '#efe0c4');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // fibres
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(150,110,60,${Math.random() * 0.05})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, Math.random() * 3 + 1, 1);
  }
  // vignettage
  const v = ctx.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, W);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(120,80,30,0.22)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  // filet doré
  ctx.strokeStyle = 'rgba(190,150,80,0.8)';
  ctx.lineWidth = 2;
  ctx.strokeRect(40, 40, W - 80, H - 80);

  // formule d'ouverture (retour à la ligne si elle est longue)
  ctx.fillStyle = '#5a2430';
  ctx.font = '400 62px "Great Vibes", cursive';
  let y = 170;
  for (const l of wrapText(ctx, greeting, W - 200)) {
    ctx.fillText(l, 100, y);
    y += 70;
  }
  // corps : vu de loin sur la lettre 3D, il peut s'interrompre (la lettre
  // complète s'affiche ensuite en grand)
  y += 20;
  ctx.font = '400 50px "Great Vibes", cursive';
  const closingLines = wrapText(ctx, closing, W - 200);
  ctx.font = 'italic 500 38px "Cormorant Garamond", serif';
  ctx.fillStyle = '#3d2a2a';
  const bodyLimit = H - 140 - closingLines.length * 60;
  outer: for (const p of lines) {
    for (const l of wrapText(ctx, p, W - 200)) {
      if (y > bodyLimit) break outer;
      ctx.fillText(l, 100, y);
      y += 50;
    }
    y += 20;
  }
  ctx.fillStyle = '#5a2430';
  ctx.font = '400 50px "Great Vibes", cursive';
  ctx.textAlign = 'right';
  closingLines.forEach((l, i) => ctx.fillText(l, W - 100, H - 110 - (closingLines.length - 1 - i) * 60));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Emplacement vidéo animé (amorce de film « 3-2-1 ») tant que le fichier
 * n'est pas ajouté dans /public/videos.
 */
export function makeVideoPlaceholder(title: string, src: string) {
  const W = 1280,
    H = 720;
  const { c, ctx } = canvas(W, H);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const draw = (time: number) => {
    const n = 3 - (Math.floor(time) % 3);
    const frac = time % 1;
    ctx.fillStyle = '#0d0b10';
    ctx.fillRect(0, 0, W, H);
    // grain
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = `rgba(255,240,220,${Math.random() * 0.08})`;
      ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    ctx.save();
    ctx.translate(W / 2, H / 2 - 40);
    ctx.strokeStyle = 'rgba(217,178,106,0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 190, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 160, 0, Math.PI * 2);
    ctx.stroke();
    // balayage
    ctx.fillStyle = 'rgba(217,178,106,0.18)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 160, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(243,226,192,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-260, 0);
    ctx.lineTo(260, 0);
    ctx.moveTo(0, -230);
    ctx.lineTo(0, 230);
    ctx.stroke();
    ctx.fillStyle = '#f3e2c0';
    ctx.font = '600 200px "Cormorant Garamond", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), 0, 10);
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#d9b26a';
    ctx.font = '400 26px "Jost", sans-serif';
    ctx.letterSpacing = '8px';
    ctx.fillText('VIDÉO À AJOUTER', W / 2, H - 150);
    ctx.letterSpacing = '0px';
    ctx.fillStyle = '#f3e2c0';
    ctx.font = 'italic 500 46px "Cormorant Garamond", serif';
    ctx.fillText(title, W / 2, H - 96);
    ctx.fillStyle = 'rgba(243,226,192,0.5)';
    ctx.font = '400 20px "Jost", monospace';
    ctx.fillText(`public${src}`, W / 2, H - 56);
    texture.needsUpdate = true;
  };
  draw(0);
  return { texture, draw };
}

/**
 * Échantillonne des points à l'intérieur d'un texte rendu sur canvas
 * (pour former un prénom avec des milliers d'étoiles).
 * Retourne des coordonnées centrées, largeur normalisée à `width`.
 */
export function textToPoints(text: string, count: number, width: number, font = '600 200px "Cormorant Garamond"') {
  const { c, ctx } = canvas(2048, 400);
  ctx.font = font;
  const metrics = ctx.measureText(text);
  const tw = Math.min(2000, metrics.width + 40);
  c.width = Math.ceil(tw);
  ctx.font = font;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, 200, c.width - 20);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  const candidates: number[] = [];
  for (let y = 0; y < c.height; y += 2) {
    for (let x = 0; x < c.width; x += 2) {
      if (data[(y * c.width + x) * 4 + 3] > 128) candidates.push(x, y);
    }
  }
  const out = new Float32Array(count * 3);
  const scale = width / c.width;
  const nCand = candidates.length / 2;
  for (let i = 0; i < count; i++) {
    if (nCand === 0) break;
    const k = Math.floor(Math.random() * nCand);
    out[i * 3] = (candidates[k * 2] - c.width / 2 + (Math.random() - 0.5) * 2) * scale;
    out[i * 3 + 1] = -(candidates[k * 2 + 1] - 200 + (Math.random() - 0.5) * 2) * scale;
    out[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
  }
  return out;
}

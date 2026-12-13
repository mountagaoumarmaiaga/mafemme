// Copie les polices utilisées par les textes 3D (Text3D / troika) dans /public/fonts.
// Lancé automatiquement après `npm install` (postinstall).
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'fonts');
mkdirSync(out, { recursive: true });

const files = [
  ['@fontsource/cormorant-garamond/files/cormorant-garamond-latin-600-normal.woff', 'cormorant-600.woff'],
  ['@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-italic.woff', 'cormorant-500-italic.woff'],
  ['@fontsource/great-vibes/files/great-vibes-latin-400-normal.woff', 'great-vibes.woff'],
  ['@fontsource/jost/files/jost-latin-400-normal.woff', 'jost-400.woff'],
];

// Police de secours des lettres 3D (format typeface.json de three.js) : livrée
// dans public/fonts ; recopiée seulement si elle manque et qu'on la trouve.
const fallbackCandidates = [
  'three/examples/fonts/gentilis_bold.typeface.json',
  'stats-gl/node_modules/three/examples/fonts/gentilis_bold.typeface.json',
];
if (!existsSync(join(out, 'fallback.typeface.json'))) {
  const found = fallbackCandidates.find((c) => existsSync(join(root, 'node_modules', c)));
  if (found) files.push([found, 'fallback.typeface.json']);
}

for (const [src, dest] of files) {
  const from = join(root, 'node_modules', src);
  if (!existsSync(from)) {
    console.warn(`[fonts] introuvable : ${src}`);
    continue;
  }
  copyFileSync(from, join(out, dest));
  console.log(`[fonts] ${dest}`);
}

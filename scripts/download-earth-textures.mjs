/**
 * Télécharge (une seule fois) les textures satellite de la Terre utilisées
 * par les scènes « Terre » et « Final ». Sans elles, une Terre procédurale
 * (générée par shader) est affichée : le site fonctionne dans les deux cas.
 *
 * Source : dépôt officiel three.js (examples/textures/planets), images
 * dérivées de la NASA Blue Marble / Earth at Night (domaine public).
 *
 *   npm run textures
 */
import { mkdir, writeFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'textures', 'earth');
const BASE = 'https://raw.githubusercontent.com/mrdoob/three.js/r168/examples/textures/planets/';

const FILES = [
  ['earth_atmos_2048.jpg', 'earth_day.jpg'],
  ['earth_lights_2048.png', 'earth_night.png'],
  ['earth_clouds_1024.png', 'earth_clouds.png'],
  ['earth_specular_2048.jpg', 'earth_specular.jpg'],
  ['earth_normal_2048.jpg', 'earth_normal.jpg'],
];

await mkdir(out, { recursive: true });
let ok = 0;
for (const [remote, local] of FILES) {
  const dest = join(out, local);
  try {
    await access(dest);
    console.log(`✓ ${local} (déjà présent)`);
    ok++;
    continue;
  } catch {
    /* à télécharger */
  }
  try {
    const res = await fetch(BASE + remote);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await writeFile(dest, buf);
    console.log(`✓ ${local} (${(buf.length / 1024).toFixed(0)} Ko)`);
    ok++;
  } catch (e) {
    console.warn(`✗ ${local} — ${e.message}`);
  }
}
console.log(ok === FILES.length ? '\nTextures de la Terre prêtes.' : '\nCertaines textures manquent : la Terre procédurale sera utilisée à leur place.');

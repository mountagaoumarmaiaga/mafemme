/**
 * Géométries procédurales : pétales, roses (fermées/ouvertes), cœurs,
 * cadres moulurés, étages de gâteau, coulures de glaçage…
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ─────────────────────────── Cœur ─────────────────────────── */

/** Courbe de cœur paramétrique (t ∈ [0, 2π]), hauteur ≈ 1 */
export function heartPoint(t: number, out = new THREE.Vector3()) {
  const x = 16 * Math.pow(Math.sin(t), 3);
  const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  return out.set(x / 17, (y + 2) / 17, 0);
}

export function heartShape(size = 1): THREE.Shape {
  const s = new THREE.Shape();
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const p = heartPoint((i / steps) * Math.PI * 2);
    if (i === 0) s.moveTo(p.x * size, p.y * size);
    else s.lineTo(p.x * size, p.y * size);
  }
  return s;
}

export function heartGeometry(size = 1, depth = 0.25, bevel = 0.08): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(heartShape(size), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 5,
    curveSegments: 24,
  });
  g.center();
  return g;
}

/** Point aléatoire à l'intérieur du cœur (2D) */
export function randomInHeart(out = new THREE.Vector3()) {
  const shape = heartShape(1);
  const pts = shape.getPoints(64);
  for (let k = 0; k < 200; k++) {
    const x = (Math.random() - 0.5) * 2;
    const y = Math.random() * 1.15 - 0.25;
    if (pointInPolygon(x, y, pts)) return out.set(x, y, 0);
  }
  return out.set(0, 0.3, 0);
}

function pointInPolygon(x: number, y: number, pts: THREE.Vector2[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x,
      yi = pts[i].y,
      xj = pts[j].x,
      yj = pts[j].y;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/* ─────────────────────────── Pétale ─────────────────────────── */

/** Pétale incurvé (longueur 1 sur +Y, concave vers +Z). Attribut aV = position le long du pétale. */
export function petalGeometry(segU = 4, segV = 6, cup = 0.55, curl = 0.18): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const av: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    const w = 0.5 * Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * v)), 0.6) * (0.55 + 0.45 * Math.sin(Math.PI * 0.5 * Math.min(1, v * 1.4)));
    for (let i = 0; i <= segU; i++) {
      const u = (i / segU) * 2 - 1;
      const x = u * w;
      const y = v;
      const z = cup * x * x * 2 - curl * Math.pow(v, 3);
      positions.push(x, y, z);
      uvs.push(i / segU, v);
      av.push(v);
    }
  }
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * (segU + 1) + i;
      const b = a + segU + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aV', new THREE.Float32BufferAttribute(av, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/* ─────────────────────────── Rose ─────────────────────────── */

type RoseLayer = { count: number; radius: number; closed: number; open: number; scale: number; y: number };

/**
 * Rose complète en un seul maillage. Contient la forme fermée (position/normal)
 * et la forme épanouie (aOpenPos/aOpenNormal) : le shader interpole entre les deux.
 * aRose.x = couche (0 cœur → 1 extérieur), aRose.y = position le long du pétale.
 */
export function roseGeometry(detail: 'high' | 'low' = 'high'): THREE.BufferGeometry {
  const layers: RoseLayer[] = [
    { count: 3, radius: 0.015, closed: 0.08, open: 0.35, scale: 0.42, y: 0.08 },
    { count: 5, radius: 0.04, closed: 0.18, open: 0.6, scale: 0.55, y: 0.04 },
    { count: 5, radius: 0.07, closed: 0.32, open: 0.95, scale: 0.68, y: 0.02 },
    { count: detail === 'high' ? 7 : 5, radius: 0.095, closed: 0.55, open: 1.25, scale: 0.78, y: 0 },
  ];
  const base = detail === 'high' ? petalGeometry(3, 4, 0.6, 0.22) : petalGeometry(2, 3, 0.6, 0.22);
  const basePos = base.getAttribute('position') as THREE.BufferAttribute;
  const baseNor = base.getAttribute('normal') as THREE.BufferAttribute;
  const baseV = base.getAttribute('aV') as THREE.BufferAttribute;
  const index = base.getIndex()!;

  const positions: number[] = [];
  const normals: number[] = [];
  const openPos: number[] = [];
  const openNor: number[] = [];
  const rose: number[] = [];
  const indices: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  let petal = 0;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const mC = new THREE.Matrix4();
  const mO = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const nmC = new THREE.Matrix3();
  const nmO = new THREE.Matrix3();

  layers.forEach((L, li) => {
    for (let k = 0; k < L.count; k++) {
      const theta = petal * golden + li * 0.4;
      petal++;
      const psi = Math.atan2(-Math.cos(theta), -Math.sin(theta));
      const build = (m: THREE.Matrix4, lean: number) => {
        m.identity();
        m.multiply(tmp.makeTranslation(Math.cos(theta) * L.radius, L.y, Math.sin(theta) * L.radius));
        m.multiply(tmp.makeRotationY(psi));
        m.multiply(tmp.makeRotationX(-lean));
        m.multiply(tmp.makeScale(L.scale * (0.9 + Math.random() * 0.2), L.scale, L.scale));
      };
      const jitter = (Math.random() - 0.5) * 0.08;
      build(mC, L.closed + jitter);
      build(mO, L.open + jitter);
      nmC.getNormalMatrix(mC);
      nmO.getNormalMatrix(mO);
      const offset = positions.length / 3;
      for (let i = 0; i < basePos.count; i++) {
        v.fromBufferAttribute(basePos, i).applyMatrix4(mC);
        positions.push(v.x, v.y, v.z);
        v.fromBufferAttribute(basePos, i).applyMatrix4(mO);
        openPos.push(v.x, v.y, v.z);
        n.fromBufferAttribute(baseNor, i).applyMatrix3(nmC).normalize();
        normals.push(n.x, n.y, n.z);
        n.fromBufferAttribute(baseNor, i).applyMatrix3(nmO).normalize();
        openNor.push(n.x, n.y, n.z);
        rose.push(li / (layers.length - 1), baseV.getX(i));
      }
      for (let i = 0; i < index.count; i++) indices.push(offset + index.getX(i));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('aOpenPos', new THREE.Float32BufferAttribute(openPos, 3));
  g.setAttribute('aOpenNormal', new THREE.Float32BufferAttribute(openNor, 3));
  g.setAttribute('aRose', new THREE.Float32BufferAttribute(rose, 2));
  g.setIndex(indices);
  g.computeBoundingSphere();
  // la sphère englobante doit couvrir la forme ouverte
  if (g.boundingSphere) g.boundingSphere.radius *= 1.6;
  return g;
}

/** Feuille simple (pour les rosiers) */
export function leafGeometry(): THREE.BufferGeometry {
  const g = petalGeometry(2, 4, -0.25, 0.05);
  g.scale(0.55, 1, 1);
  return g;
}

/* ─────────────────────────── Cadres ─────────────────────────── */

function rectShape(w: number, h: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, h / 2);
  s.lineTo(-w / 2, h / 2);
  s.lineTo(-w / 2, -h / 2);
  return s;
}

/**
 * Cadre mouluré : plusieurs bandes concentriques biseautées d'épaisseurs
 * différentes, pour un profil riche (style cadre de musée).
 */
export function frameGeometry(w: number, h: number, border = 0.12): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bands = [
    { inset: 0, width: border * 0.38, depth: 0.05, bevel: 0.018 },
    { inset: border * 0.34, width: border * 0.36, depth: 0.08, bevel: 0.022 },
    { inset: border * 0.66, width: border * 0.34, depth: 0.04, bevel: 0.012 },
  ];
  for (const b of bands) {
    const ow = w + 2 * border - 2 * b.inset;
    const oh = h + 2 * border - 2 * b.inset;
    const shape = rectShape(ow, oh);
    const hole = rectShape(ow - 2 * b.width, oh - 2 * b.width);
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: b.depth,
      bevelEnabled: true,
      bevelThickness: b.bevel,
      bevelSize: b.bevel * 0.8,
      bevelSegments: 3,
      curveSegments: 1,
    });
    g.translate(0, 0, -b.depth / 2);
    parts.push(g.toNonIndexed());
  }
  const merged = mergeGeometries(parts)!;
  merged.computeVertexNormals();
  return merged;
}

/* ─────────────────────────── Gâteau ─────────────────────────── */

/** Étage de gâteau (bord supérieur arrondi) */
export function tierGeometry(radius: number, height: number, round = 0.06, segments = 96) {
  const pts: THREE.Vector2[] = [];
  pts.push(new THREE.Vector2(0, height));
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push(new THREE.Vector2(radius - round + Math.sin(a) * round, height - round + Math.cos(a) * round));
  }
  pts.push(new THREE.Vector2(radius, 0.02));
  pts.push(new THREE.Vector2(radius - 0.02, 0));
  pts.push(new THREE.Vector2(0, 0));
  return new THREE.LatheGeometry(pts, segments);
}

/** Coulures de glaçage autour du bord supérieur d'un étage. */
export function dripGeometry(radius: number, top: number, maxLen: number, seed = 1, cols = 240) {
  // Nappage façon ganache : une fine bande régulière sous le bord, d'où
  // tombent des coulures arrondies (demi-ellipses) de longueurs variées,
  // espacées irrégulièrement — comme un vrai glaçage coulé à la poche.
  const rows = 14;
  const rnd = mulberry32(seed);
  const band = maxLen * 0.2;
  const drips: { a: number; w: number; L: number }[] = [];
  let a0 = rnd() * 0.3;
  while (a0 < Math.PI * 2 - 0.12) {
    const w = (0.035 + rnd() * 0.035) / radius; // demi-largeur (radians)
    const L = maxLen * (0.35 + Math.pow(rnd(), 1.4) * 0.65);
    drips.push({ a: a0, w, L });
    a0 += w * 2 + (0.05 + rnd() * 0.16) / radius;
  }
  const angDist = (x: number, y: number) => {
    let d = Math.abs(x - y) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d;
  };
  const len = (a: number) => {
    let L = band * (0.9 + 0.1 * Math.sin(a * 9));
    for (const d of drips) {
      const x = angDist(a, d.a) / d.w;
      if (x < 1) {
        // flancs qui s'évasent vers la bande (ménisque) + bout arrondi
        const e = Math.sqrt(1 - x * x);
        L = Math.max(L, band + (d.L - band) * e);
      } else if (x < 1.6) {
        L = Math.max(L, band + (x < 1.6 ? (1.6 - x) * 0.25 * band : 0));
      }
    }
    return L;
  };
  const positions: number[] = [];
  const indices: number[] = [];
  const tips: THREE.Vector3[] = [];
  for (let i = 0; i <= cols; i++) {
    const a = (i / cols) * Math.PI * 2;
    const L = len(a);
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      // lèvre supérieure qui recouvre le bord, puis descente
      let r = radius + 0.009;
      let y = top - t * L;
      if (j === 0) {
        r = radius - 0.06;
        y = top + 0.014;
      } else if (j === 1) {
        r = radius - 0.01;
        y = top + 0.013;
      } else if (j === 2) {
        r = radius + 0.006;
        y = top + 0.002;
      }
      // épaisseur qui s'arrondit vers le bas de chaque coulure
      if (j > 2) r += Math.sin(t * Math.PI) * 0.004;
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
    }
  }
  for (const d of drips) {
    // goutte un peu plus épaisse au bout de chaque coulure
    if (d.L > band * 1.6) {
      tips.push(new THREE.Vector3(Math.cos(d.a) * (radius + 0.012), top - d.L + d.w * radius * 0.55, Math.sin(d.a) * (radius + 0.012)));
    }
  }
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j;
      const b = (i + 1) * (rows + 1) + j;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return { geometry: g, tips };
}

/** Pied de présentoir à gâteau (tour) */
export function standGeometry() {
  const pts = [
    [0, 0],
    [0.95, 0],
    [1.0, 0.03],
    [0.98, 0.06],
    [0.6, 0.1],
    [0.22, 0.16],
    [0.14, 0.3],
    [0.12, 0.62],
    [0.18, 0.7],
    [0.14, 0.74],
    [0.2, 0.8],
    [1.55, 0.84],
    [1.62, 0.88],
    [1.6, 0.92],
    [0, 0.92],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 96);
}

/* ─────────────────────────── Divers ─────────────────────────── */

export function mulberry32(a: number) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Points répartis uniformément sur une sphère */
export function randomOnSphere(r: number, out = new THREE.Vector3()) {
  const u = Math.random() * 2 - 1;
  const t = Math.random() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  return out.set(Math.cos(t) * s * r, u * r, Math.sin(t) * s * r);
}

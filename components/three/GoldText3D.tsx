'use client';
/**
 * Lettres d'or en véritable 3D (extrusion biseautée), générées depuis la
 * police Cormorant Garamond. Chaque lettre apparaît avec un léger décalage.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { assets } from '@/lib/assets';
import { goldMaterial } from '@/lib/three/materials';
import { clamp01, easeOutCubic } from '@/lib/timeline';

type Letter = { geometry: THREE.BufferGeometry; x: number; y: number; width: number };

type Props = {
  text: string;
  size?: number;
  depth?: number;
  /** Interligne (multiples lignes séparées par \n) */
  lineHeight?: number;
  letterSpacing?: number;
  /** Renvoie la progression d'apparition 0..1 */
  progress: () => number;
  /** Largeur maximale : le texte est réduit si nécessaire */
  maxWidth?: number;
  /** Échelle supplémentaire sur écran vertical (smartphone) */
  narrowScale?: number;
  material?: THREE.Material;
  position?: [number, number, number];
  rotation?: [number, number, number];
};

export function GoldText3D({
  text,
  size = 1,
  depth = 0.18,
  lineHeight = 1.25,
  letterSpacing = 0.02,
  progress,
  maxWidth,
  narrowScale = 1,
  material,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}: Props) {
  const group = useRef<THREE.Group>(null);
  const refs = useRef<(THREE.Mesh | null)[]>([]);

  const { letters, scale } = useMemo(() => {
    const font = assets.font3d;
    const out: Letter[] = [];
    if (!font) return { letters: out, scale: 1 };
    const res = (font.data as { resolution: number }).resolution || 1000;
    const glyphs = (font.data as { glyphs: Record<string, { ha: number }> }).glyphs;
    const lines = text.split('\n');
    let maxLineW = 0;
    lines.forEach((line, li) => {
      const chars = Array.from(line);
      let x = 0;
      const lineLetters: Letter[] = [];
      for (const ch of chars) {
        const glyph = glyphs[ch] || glyphs['?'];
        const adv = ((glyph?.ha ?? res * 0.5) / res) * size + letterSpacing * size;
        if (ch.trim() !== '' && glyph) {
          const g = new TextGeometry(ch, {
            font,
            size,
            depth,
            curveSegments: 6,
            bevelEnabled: true,
            bevelThickness: size * 0.03,
            bevelSize: size * 0.018,
            bevelSegments: 3,
          });
          g.computeBoundingBox();
          const bb = g.boundingBox!;
          // centre chaque lettre sur elle-même pour l'animer autour de son axe
          const cx = (bb.min.x + bb.max.x) / 2;
          const cy = (bb.min.y + bb.max.y) / 2;
          g.translate(-cx, -cy, -depth / 2);
          lineLetters.push({ geometry: g, x: x + cx, y: cy - li * size * lineHeight, width: adv });
        }
        x += adv;
      }
      maxLineW = Math.max(maxLineW, x);
      lineLetters.forEach((l) => (l.x -= x / 2));
      out.push(...lineLetters);
    });
    // centrage vertical
    const totalH = (lines.length - 1) * size * lineHeight;
    out.forEach((l) => (l.y += totalH / 2 - size * 0.35));
    const sc = maxWidth && maxLineW > maxWidth ? maxWidth / maxLineW : 1;
    return { letters: out, scale: sc };
  }, [text, size, depth, lineHeight, letterSpacing, maxWidth]);

  const mat = material ?? goldMaterial();

  useFrame((state) => {
    const p = progress();
    const n = letters.length;
    const t = state.clock.elapsedTime;
    if (group.current) {
      group.current.visible = p > 0.001;
      const cam = state.camera as THREE.PerspectiveCamera;
      group.current.scale.setScalar(scale * (cam.aspect < 1 ? narrowScale : 1));
    }
    for (let i = 0; i < n; i++) {
      const m = refs.current[i];
      if (!m) continue;
      const start = n > 1 ? (i / (n - 1)) * 0.55 : 0;
      const k = easeOutCubic(clamp01((p - start) / 0.45));
      const L = letters[i];
      m.visible = k > 0.001;
      m.position.set(L.x, L.y + (1 - k) * size * 0.8 + Math.sin(t * 1.2 + i * 0.6) * size * 0.015, (1 - k) * size * 1.2);
      m.rotation.set((1 - k) * 1.2, (1 - k) * -0.6 + Math.sin(t * 0.8 + i) * 0.03, 0);
      m.scale.setScalar(0.3 + 0.7 * k);
    }
  });

  return (
    <group ref={group} position={position} rotation={rotation} scale={scale}>
      {letters.map((l, i) => (
        <mesh
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          geometry={l.geometry}
          material={mat}
          position={[l.x, l.y, 0]}
        />
      ))}
    </group>
  );
}

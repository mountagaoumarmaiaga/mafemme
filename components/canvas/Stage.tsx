'use client';
/**
 * Le canvas WebGL principal, persistant pendant toute l'expérience :
 * toutes les scènes y vivent, seule la scène active est rendue.
 */
import { useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { Effects } from './Effects';
import { IntroScene } from '@/components/scenes/IntroScene';
import { TunnelScene } from '@/components/scenes/TunnelScene';
import { EarthScene } from '@/components/scenes/EarthScene';
import { PortraitScene } from '@/components/scenes/PortraitScene';
import { CakeScene } from '@/components/scenes/CakeScene';
import { GalleryScene } from '@/components/scenes/GalleryScene';
import { CinemaScene } from '@/components/scenes/CinemaScene';
import { GardenScene } from '@/components/scenes/GardenScene';
import { ReasonsScene } from '@/components/scenes/ReasonsScene';
import { GiftScene } from '@/components/scenes/GiftScene';
import { FinaleScene } from '@/components/scenes/FinaleScene';
import { SECTIONS, RANGES, film, activeSection, localProgress } from '@/lib/timeline';
import { qualityRef } from '@/lib/quality';
import { assets, setMaxAnisotropy } from '@/lib/assets';
import { useStore } from '@/lib/store';

/** Environnement HDR procédural (studio doré) — aucun fichier HDRI requis */
function StudioEnvironment() {
  return (
    <Environment frames={1} resolution={256} background={false}>
      <color attach="background" args={['#0a0608']} />
      <Lightformer form="rect" intensity={3} color="#fff1dc" scale={[12, 4]} position={[0, 6, -6]} rotation-x={Math.PI / 3} />
      <Lightformer form="rect" intensity={2.2} color="#ffd6a0" scale={[3, 10]} position={[-7, 1, 0]} rotation-y={Math.PI / 2} />
      <Lightformer form="rect" intensity={1.6} color="#ffc2d0" scale={[3, 10]} position={[7, 1, 0]} rotation-y={-Math.PI / 2} />
      <Lightformer form="ring" intensity={2.5} color="#ffe7c2" scale={3} position={[2, 4, 6]} />
      <Lightformer form="circle" intensity={1.2} color="#9fb8ff" scale={4} position={[0, -6, 2]} rotation-x={-Math.PI / 2} />
    </Environment>
  );
}

/**
 * Préchauffage, derrière l'écran de chargement, pour qu'aucune transition ne
 * saccade : chaque scène est affichée, ses shaders compilés (en asynchrone
 * quand le navigateur le permet : la page ne se fige pas), puis rendue une fois
 * (textures envoyées au GPU).
 */
let _warmTarget: THREE.WebGLRenderTarget | null = null;
const warmTarget = () => (_warmTarget ??= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));

function Warmup() {
  const setStore = useStore((s) => s.set);
  const w = useRef({ i: 0, frame: 0, busy: false, done: false, t0: 0, hidden: [] as THREE.Object3D[] });
  const steps = SECTIONS.flatMap((s) => [
    { id: s.id, local: 0.35 },
    { id: s.id, local: 0.85 },
  ]);

  useFrame(({ gl, scene, camera }) => {
    const st = w.current;
    if (st.done || st.busy) return;
    if (!st.t0) st.t0 = performance.now();
    const cur = steps[st.i];
    film.forced = cur.id;
    film.forcedLocal = cur.local;
    st.frame++;
    if (st.frame === 2) {
      // Pendant la compilation, rien n'est dessiné : un rendu obligerait
      // le navigateur à attendre la fin de la compilation (image figée).
      st.busy = true;
      const finish = () => {
        film.hold = false;
        st.hidden.forEach((o) => (o.visible = true));
        st.hidden.length = 0;
        st.busy = false;
      };
      try {
        // Compiler pour un rendu hors écran (comme la post-production) : sinon
        // les variantes « écran » (sRGB + tone mapping) seraient compilées pour
        // rien et les vraies le seraient une seconde fois au premier rendu.
        // compile() parcourt TOUS les objets, même invisibles : on détache un
        // instant les scènes inactives, sinon chaque matériau de chaque scène
        // serait recompilé pour l'éclairage de la scène courante.
        const prev = gl.getRenderTarget();
        const detached = scene.children.filter((o) => !o.visible);
        detached.forEach((o) => scene.remove(o));
        gl.setRenderTarget(warmTarget());
        let pending: Promise<unknown>;
        try {
          pending = gl.compileAsync(scene, camera);
        } finally {
          gl.setRenderTarget(prev);
          detached.forEach((o) => scene.add(o));
        }
        film.hold = true;
        scene.children.forEach((o) => {
          if (o.visible) {
            o.visible = false;
            st.hidden.push(o);
          }
        });
        pending.then(finish, finish);
      } catch {
        try {
          gl.compile(scene, camera);
        } catch {
          /* ignore */
        }
        finish();
      }
      return;
    }
    if (st.frame >= 3) {
      st.frame = 0;
      st.i++;
      setStore({ loadProgress: 0.6 + 0.4 * (st.i / steps.length), loadLabel: 'Préparation des scènes' });
      if (st.i >= steps.length) {
        st.done = true;
        film.forced = null;
        if (process.env.NODE_ENV === 'development') {
          const info = gl.info.programs?.length;
          console.debug(`[warmup] ${Math.round(performance.now() - st.t0)} ms, ${info} programmes`);
        }
        setStore({ loadProgress: 1, phase: 'gate' });
      }
    }
  });
  return null;
}

/** Synchronise l'état React avec la scène active (pour l'interface) */
function SectionWatcher() {
  const last = useRef('');
  const setStore = useStore((s) => s.set);
  useFrame(() => {
    if (film.forced) return;
    const s = activeSection();
    if (s !== last.current) {
      last.current = s;
      setStore({ section: s });
    }
  });
  return null;
}

function Renderer() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const once = useRef(false);
  if (!once.current) {
    once.current = true;
    setMaxAnisotropy(Math.min(8, gl.capabilities.getMaxAnisotropy()));
    if (process.env.NODE_ENV === 'development') Object.assign(window, { __gl: gl, __scene: scene, __film: film, __tl: { activeSection, localProgress, RANGES }, __assets: assets, __cam: camera });
    scene.fog = new THREE.FogExp2('#000000', 0);
    scene.background = new THREE.Color('#000000');
  }
  return null;
}

export default function Stage() {
  const settings = qualityRef.settings;
  const reduced = useStore((s) => s.reducedMotion);
  const [dpr, setDpr] = useState(Math.min(settings.dpr[1], typeof window !== 'undefined' ? window.devicePixelRatio : 1));

  return (
    <Canvas
      className="stage"
      dpr={dpr}
      gl={{ antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false, depth: true, preserveDrawingBuffer: false }}
      camera={{ fov: 45, near: 0.05, far: 1200, position: [0, 0, 6] }}
      flat={false}
      onCreated={({ gl }) => {
        gl.setClearColor('#000000', 1);
      }}
    >
      <Renderer />
      <PerformanceMonitor
        flipflops={4}
        onDecline={() => setDpr((d) => Math.max(settings.dpr[0], +(d - 0.25).toFixed(2)))}
        onIncline={() => setDpr((d) => Math.min(settings.dpr[1], +(d + 0.15).toFixed(2)))}
        onFallback={() => setDpr(settings.dpr[0])}
      />
      <StudioEnvironment />
      <IntroScene />
      <TunnelScene />
      <EarthScene />
      <PortraitScene />
      <CakeScene />
      <GalleryScene />
      <CinemaScene />
      <GardenScene />
      <ReasonsScene />
      <GiftScene />
      <FinaleScene />
      <Warmup />
      <SectionWatcher />
      <Effects settings={settings} reduced={reduced} />
    </Canvas>
  );
}

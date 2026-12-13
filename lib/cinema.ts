/**
 * Lecteur vidéo de la salle de cinéma privée : gère l'élément <video>,
 * la texture affichée sur l'écran 3D, les emplacements temporaires,
 * les transitions entre vidéos et l'atténuation de la musique.
 */
import * as THREE from 'three';
import { experienceConfig as cfg } from '@/config/experience.config';
import { assets } from './assets';
import { audio } from './audio';
import { makeVideoPlaceholder } from './three/canvasTextures';
import { useStore } from './store';

type Placeholder = ReturnType<typeof makeVideoPlaceholder>;

class Cinema {
  video: HTMLVideoElement | null = null;
  videoTexture: THREE.VideoTexture | null = null;
  placeholders = new Map<number, Placeholder>();
  index = 0;
  /** Texture affichée actuellement sur l'écran */
  texture: THREE.Texture | null = null;
  /** largeur / hauteur de la source */
  aspect = 16 / 9;
  /** 0 = noir (transition), 1 = image */
  fade = 1;
  fadeTarget = 1;
  private pending: number | null = null;
  private placeholderPlaying = false;
  private placeholderStart = 0;

  private ensureVideo() {
    if (this.video || typeof document === 'undefined') return;
    const v = document.createElement('video');
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.preload = 'metadata';
    v.crossOrigin = 'anonymous';
    v.addEventListener('loadedmetadata', () => {
      if (v.videoWidth && v.videoHeight) this.aspect = v.videoWidth / v.videoHeight;
    });
    v.addEventListener('play', () => this.onPlayState(true));
    v.addEventListener('pause', () => this.onPlayState(false));
    v.addEventListener('ended', () => this.next(true));
    this.video = v;
    const tex = new THREE.VideoTexture(v);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.videoTexture = tex;
  }

  private onPlayState(playing: boolean) {
    useStore.getState().set({ videoPlaying: playing });
    audio.duck(playing ? 0.12 : 1);
  }

  private hasFile(i: number) {
    const src = cfg.videos[i]?.src;
    return !!src && assets.videoExists.get(src) === true;
  }

  private placeholder(i: number) {
    let p = this.placeholders.get(i);
    if (!p) {
      const v = cfg.videos[i];
      p = makeVideoPlaceholder(v?.title ?? `Vidéo ${i + 1}`, v?.src ?? '');
      this.placeholders.set(i, p);
    }
    return p;
  }

  /** Prépare la vidéo i (sans la lancer) */
  load(i: number) {
    const count = cfg.videos.length;
    if (!count) return;
    this.index = ((i % count) + count) % count;
    useStore.getState().set({ videoIndex: this.index });
    if (this.hasFile(this.index)) {
      this.ensureVideo();
      const v = this.video!;
      const src = cfg.videos[this.index].src;
      if (!v.src.endsWith(src)) {
        v.src = src;
        if (cfg.videos[this.index].poster) v.poster = cfg.videos[this.index].poster!;
        v.load();
      }
      this.texture = this.videoTexture;
      this.aspect = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    } else {
      this.texture = this.placeholder(this.index).texture;
      this.aspect = 16 / 9;
    }
  }

  current() {
    if (!this.texture) this.load(this.index);
    return this.texture;
  }

  async play() {
    if (!this.texture) this.load(this.index);
    if (this.hasFile(this.index) && this.video) {
      try {
        await this.video.play();
      } catch {
        /* lecture refusée : l'utilisateur relancera */
      }
    } else {
      this.placeholderPlaying = true;
      this.placeholderStart = performance.now() / 1000;
      this.onPlayState(true);
    }
  }

  pause() {
    if (this.video && !this.video.paused) this.video.pause();
    if (this.placeholderPlaying) {
      this.placeholderPlaying = false;
      this.onPlayState(false);
    }
  }

  toggle() {
    if (useStore.getState().videoPlaying) this.pause();
    else this.play();
  }

  /** Transition en fondu vers la vidéo suivante / précédente */
  next(autoplay = useStore.getState().videoPlaying, dir = 1) {
    this.pending = this.index + dir;
    this.fadeTarget = 0;
    this.pendingAutoplay = autoplay;
    this.pause();
  }
  prev() {
    this.next(useStore.getState().videoPlaying, -1);
  }
  private pendingAutoplay = false;
  private lastDraw = 0;
  private lastIndex = -1;

  /** Progression 0..1 de la lecture */
  progress() {
    if (this.video && this.texture === this.videoTexture && this.video.duration) return this.video.currentTime / this.video.duration;
    if (this.placeholderPlaying) return ((performance.now() / 1000 - this.placeholderStart) % 9) / 9;
    return 0;
  }

  seek(f: number) {
    if (this.video && this.texture === this.videoTexture && this.video.duration) this.video.currentTime = f * this.video.duration;
  }

  /** Appelé à chaque image par la scène */
  update(dt: number) {
    this.fade += (this.fadeTarget - this.fade) * Math.min(1, dt * 5);
    if (this.pending !== null && this.fade < 0.03) {
      this.load(this.pending);
      this.pending = null;
      this.fadeTarget = 1;
      if (this.pendingAutoplay) this.play();
    }
    if (this.texture && this.texture !== this.videoTexture) {
      const p = this.placeholders.get(this.index);
      const nowS = performance.now() / 1000;
      if (p && (nowS - this.lastDraw > 1 / 24 || this.lastIndex !== this.index)) {
        this.lastDraw = nowS;
        this.lastIndex = this.index;
        const time = this.placeholderPlaying ? nowS - this.placeholderStart : 0;
        p.draw(time);
        if (this.placeholderPlaying && time > 9) this.next(true);
      }
    }
  }
}

export const cinema = new Cinema();

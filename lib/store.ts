import { create } from 'zustand';
import type { SectionId } from './timeline';
import type { QualityTier } from './quality';

export type Phase =
  | 'loading' // chargement des médias + préchauffage
  | 'gate' // « Entrer » (geste utilisateur requis pour l'audio)
  | 'intro' // écran noir, battement de cœur, enveloppe
  | 'opening' // ouverture de l'enveloppe + plongée dans le tunnel
  | 'experience'; // défilement libre

export type MicState = 'idle' | 'requesting' | 'listening' | 'denied' | 'unsupported';

type State = {
  phase: Phase;
  loadProgress: number;
  loadLabel: string;
  section: SectionId;
  musicOn: boolean;
  reducedMotion: boolean;
  quality: QualityTier;
  /* Gâteau */
  candlesOut: boolean;
  candlesOutAt: number;
  mic: MicState;
  /* Galerie */
  lightbox: number | null;
  /* Cinéma */
  videoIndex: number;
  videoPlaying: boolean;
  /* Constellation */
  reasonsFound: number[];
  reasonOpen: number | null;
  reasonsComplete: boolean;
  /* Cadeau */
  giftOpened: boolean;
  letterOpen: boolean;
  /* Divers */
  replayCount: number;

  set: (partial: Partial<State>) => void;
  findReason: (i: number) => void;
  resetInteractive: () => void;
};

export const useStore = create<State>((set, get) => ({
  phase: 'loading',
  loadProgress: 0,
  loadLabel: 'Préparation',
  section: 'intro',
  musicOn: true,
  reducedMotion: false,
  quality: 'high',
  candlesOut: false,
  candlesOutAt: 0,
  mic: 'idle',
  lightbox: null,
  videoIndex: 0,
  videoPlaying: false,
  reasonsFound: [],
  reasonOpen: null,
  reasonsComplete: false,
  giftOpened: false,
  letterOpen: false,
  replayCount: 0,

  set: (partial) => set(partial),
  findReason: (i) => {
    const found = get().reasonsFound;
    if (found.includes(i)) {
      set({ reasonOpen: i });
      return;
    }
    set({ reasonsFound: [...found, i], reasonOpen: i });
  },
  resetInteractive: () =>
    set({
      candlesOut: false,
      candlesOutAt: 0,
      lightbox: null,
      videoIndex: 0,
      videoPlaying: false,
      reasonsFound: [],
      reasonOpen: null,
      reasonsComplete: false,
      giftOpened: false,
      letterOpen: false,
      replayCount: get().replayCount + 1,
    }),
}));

/** Accès hors React (boucle de rendu) */
export const store = () => useStore.getState();

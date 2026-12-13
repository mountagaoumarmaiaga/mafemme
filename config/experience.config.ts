/**
 * ════════════════════════════════════════════════════════════════════════════
 *  THE UNIVERSE CELEBRATES YOU — FICHIER DE PERSONNALISATION CENTRAL
 * ════════════════════════════════════════════════════════════════════════════
 *
 *  Tout ce qui est personnel se modifie ICI, et uniquement ici.
 *
 *  ▸ Les médias se placent dans /public :
 *      /public/photos    → photographies (jpg, png, webp)
 *      /public/videos    → vidéos (mp4 H.264 recommandé, 1080p max)
 *      /public/music     → musique de fond (mp3 / m4a / ogg)
 *      /public/textures  → textures optionnelles (Terre satellite, HDRI)
 *      /public/models    → modèles GLB optionnels
 *
 *  ▸ Tant qu'un fichier est absent, l'expérience affiche automatiquement un
 *    emplacement temporaire clairement identifié (cadre « PHOTO À AJOUTER »,
 *    vidéo « À AJOUTER », musique générée en temps réel…). Rien n'est inventé.
 *
 *  ▸ Chemins : toujours commencer par « / » (ex. '/photos/portrait.jpg').
 * ════════════════════════════════════════════════════════════════════════════
 */

export type GalleryItem = {
  /** Chemin de la photo dans /public */
  src: string;
  /** Légende affichée sous le cadre */
  caption: string;
  /** Petite ligne secondaire (date, lieu…) — facultatif */
  detail?: string;
};

export type VideoItem = {
  src: string;
  title: string;
  /** Image affichée avant la lecture — facultatif */
  poster?: string;
};

export type Reason = {
  /** Titre court, révélé dans l'étoile */
  title: string;
  /** Déclaration complète */
  message: string;
};

export type ExperienceConfig = {
  wife: { firstName: string; nickname: string; birthday: string };
  signature: string;
  photos: { reveal: string; portrait: string };
  gallery: GalleryItem[];
  videos: VideoItem[];
  music: { background: string; volume: number; birthdayMelody: boolean };
  texts: {
    intro: string[];
    introButton: string;
    earth: string[];
    portrait: string[];
    cakeWish: string;
    cakeCelebration: string;
    cakeInscription: string;
    gallery: string;
    cinema: string;
    garden: string;
    reasonsTitle: string;
    reasonsHint: string;
    reasonsComplete: string;
    giftTeaser: string;
    finaleTitle: string;
    finaleLines: string[];
    replay: string;
  };
  reasons: Reason[];
  letter: { greeting: string; paragraphs: string[]; closing: string };
  importantDates: { date: string; label: string }[];
  earthTextures: { day: string; night: string; clouds: string; specular: string; normal: string };
};

export const experienceConfig: ExperienceConfig = {
  /* ───────────────────────── Elle ───────────────────────── */
  wife: {
    /**
     * ⚠️ À REMPLACER — son prénom, affiché en lettres d'or 3D et en étoiles.
     * En attendant : « Ma Douce », le petit nom de ta lettre.
     */
    firstName: 'Ma Douce',
    /** Son surnom amoureux (utilisé dans la lettre et certains textes). */
    nickname: 'ma douce',
    /** Date d'anniversaire au format AAAA-MM-JJ (affichée discrètement). */
    birthday: '2026-12-14',
  },

  /** Signature finale */
  signature: "Ton époux, qui t'aime infiniment.",

  /* ───────────────────────── Photos ───────────────────────── */
  photos: {
    /** Photo révélée après la traversée des nuages (scène « Terre ») — tenue blanche. */
    reveal: '/photos/portrait-1.jpg',
    /** Photo du cadre flottant (scène « La reine de mon univers ») — robe rouge. */
    portrait: '/photos/portrait-2.jpg',
  },

  /** Le musée de nos souvenirs — 6 cadres conseillés (de 3 à 10 possibles). */
  gallery: [
    { src: '/photos/souvenir-1.jpg', caption: 'Toi et moi', detail: 'Le début de notre histoire' },
    { src: '/photos/souvenir-2.jpg', caption: 'Main dans la main', detail: 'Ceux que je garde au fond du cœur' },
    { src: '/photos/souvenir-3.jpg', caption: 'Ton sourire', detail: 'Ma lumière préférée' },
    { src: '/photos/souvenir-4.jpg', caption: 'Ta joie de vivre', detail: 'Elle illumine chaque endroit où tu passes' },
    { src: '/photos/souvenir-5.jpg', caption: 'Chaque instant avec toi', detail: 'Un trésor de plus' },
    { src: '/photos/souvenir-6.jpg', caption: 'Notre histoire continue…', detail: 'Et le plus beau reste à écrire' },
  ],

  /* ───────────────────────── Vidéos ───────────────────────── */
  videos: [
    { src: '/videos/video-1.mp4', title: 'Notre première rencontre' },
    { src: '/videos/video-2.mp4', title: 'Notre plus beau moment' },
    { src: '/videos/video-3.mp4', title: 'Et ce n’est que le début…' },
  ],

  /* ───────────────────────── Musique ───────────────────────── */
  music: {
    /** Musique de fond. Si le fichier est absent, une ambiance musicale est générée en direct. */
    background: '/music/theme.mp3',
    /** Volume de 0 à 1 */
    volume: 0.55,
    /** Mélodie « Joyeux anniversaire » jouée à l'extinction des bougies (générée en direct). */
    birthdayMelody: true,
  },

  /* ───────────────────────── Textes ───────────────────────── */
  texts: {
    intro: ["Aujourd'hui n'est pas un jour comme les autres…", "J'ai préparé quelque chose uniquement pour toi."],
    introButton: 'Découvrir ma surprise',
    earth: ['Il existe des milliards de personnes sur cette planète…', "Mais parmi toutes ces personnes, mon cœur t'a choisie."],
    portrait: ["Aujourd'hui, l'univers célèbre une femme exceptionnelle.", 'Joyeux anniversaire, mon amour.'],
    cakeWish: 'Ferme les yeux et fais un vœu…',
    cakeCelebration: 'JOYEUX ANNIVERSAIRE MON AMOUR',
    /** Inscription écrite sur le gâteau */
    cakeInscription: 'Happy Birthday, My Love',
    gallery: 'Le musée de nos souvenirs',
    cinema: 'Certains souvenirs ne se racontent pas. Ils se revivent.',
    garden:
      "Si chaque pensée que j'ai pour toi devenait une fleur, je pourrais t'offrir un jardin infini.",
    reasonsTitle: 'Les raisons pour lesquelles je t’aime',
    reasonsHint: 'Touche chaque étoile',
    reasonsComplete: 'Et il en existe encore des milliers d’autres…',
    giftTeaser: 'Il reste encore une dernière surprise…',
    finaleTitle: 'JOYEUX ANNIVERSAIRE, MON AMOUR',
    finaleLines: ['Si je devais recommencer ma vie, je te choisirais encore.', "Aujourd'hui, demain et pour toujours."],
    replay: "Revivre l'expérience",
  },

  /* ───────────── Les raisons pour lesquelles je t'aime (8 étoiles) ───────────── */
  reasons: [
    { title: 'Ton sourire', message: 'Il éclaire mes journées les plus sombres et rend chaque matin plus doux.' },
    { title: 'Ta douceur', message: 'Elle apaise tout ce qu’elle touche, à commencer par mon cœur.' },
    { title: 'Ton courage', message: 'Tu affrontes la vie avec une force qui m’inspire chaque jour.' },
    { title: 'Ta générosité', message: 'Tu donnes sans compter, et le monde est plus beau grâce à toi.' },
    { title: 'Ta beauté', message: 'Celle que l’on voit, et surtout celle que tu portes à l’intérieur.' },
    { title: 'Ta patience', message: 'Tu sais attendre, comprendre, et pardonner. Tu me rends meilleur.' },
    { title: 'Ta présence à mes côtés', message: 'Avec toi, je ne suis jamais seul. Tu es mon refuge.' },
    { title: 'La paix que tu apportes dans ma vie', message: 'Auprès de toi, tout devient calme, simple et lumineux.' },
  ],

  /* ───────────────────────── La lettre d'amour (ton texte) ───────────────────────── */
  letter: {
    greeting: 'Joyeux anniversaire à ma douce, ma femme, ma partenaire de vie et ma personne sûre. ❤️🥹',
    paragraphs: [
      'En ce jour spécial, je demande à Allah de t’accorder une longue vie, une excellente santé, la paix du cœur, la réussite dans tout ce que tu entreprendras et beaucoup de bonheur.',
      'Je ne te souhaite pas seulement une belle journée, je nous souhaite un bel avenir. Un avenir où nous continuerons à grandir ensemble, à nous soutenir dans les moments difficiles, à célébrer nos victoires et à réaliser tous ces projets dont nous rêvons.',
      'Je prie Allah de nous donner la patience, la sagesse et la compréhension nécessaires pour construire un foyer rempli d’amour, de respect, de confiance et de sérénité. Qu’Il nous permette de concrétiser nos projets, de bâtir notre patrimoine, d’avoir une belle famille et de voir grandir les fruits de nos efforts.',
      'Je sais que le chemin de la vie n’est pas toujours facile, mais ce qui compte pour moi, c’est que nous avancions ensemble, main dans la main, avec Allah au centre de notre union.',
      'Merci d’être cette personne qui occupe une place si particulière dans mon cœur. Je ne promets pas une vie sans difficultés, mais je souhaite être à tes côtés pour affronter chaque étape et construire quelque chose de beau et de durable avec toi.',
      'Profite de ta journée, ma douce. Qu’Allah fasse de cette nouvelle année de ta vie une année encore plus belle que les précédentes.',
    ],
    closing:
      'Je t’aime, et mon plus beau souhait est de continuer à célébrer beaucoup d’autres anniversaires à tes côtés, Incha’Allah. ❤️😘',
  },

  /* ───────────────────────── Dates importantes ───────────────────────── */
  /** Affichées dans le musée (sous le titre) et dans la lettre si vous le souhaitez. */
  importantDates: [
    { date: 'JJ/MM/AAAA', label: 'Notre rencontre' },
    { date: 'JJ/MM/AAAA', label: 'Notre premier rendez-vous' },
    { date: 'JJ/MM/AAAA', label: 'Notre mariage' },
  ],

  /* ───────────────────────── Textures 3D optionnelles ───────────────────────── */
  /**
   * Textures satellites de la Terre. Si elles sont absentes, une Terre
   * procédurale (shaders GLSL) est générée. Pour télécharger des textures
   * satellites libres de droits : `npm run textures` (voir README).
   */
  earthTextures: {
    day: '/textures/earth/earth_day.jpg',
    night: '/textures/earth/earth_night.png',
    clouds: '/textures/earth/earth_clouds.png',
    specular: '/textures/earth/earth_specular.jpg',
    normal: '/textures/earth/earth_normal.jpg',
  },
};

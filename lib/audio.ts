/**
 * Moteur audio — Web Audio API
 *  · musique de fond (fichier /public/music ou ambiance générée en direct)
 *  · battement de cœur, effets sonores (scintillement, carillons, feux d'artifice)
 *  · mélodie « Joyeux anniversaire » (domaine public) en boîte à musique
 *  · détection du souffle dans le microphone
 *  · atténuation automatique (ducking) pendant les vidéos
 */

type Listener = () => void;

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private musicEl: HTMLAudioElement | null = null;
  private musicVolume = 0.55;
  private duckLevel = 1;
  private muted = false;
  private generativeTimer: number | null = null;
  private generativeNext = 0;
  private generativeStep = 0;
  private heartbeatTimer: number | null = null;
  private beatListeners = new Set<Listener>();
  private micStream: MediaStream | null = null;
  private micRaf = 0;
  /** Niveau du micro 0..1 (pour l'indicateur visuel) */
  micLevel = 0;
  started = false;

  /** À appeler dans un geste utilisateur (clic / toucher). */
  async unlock() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => undefined);
      return;
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.4;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(comp).connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(4.2, 2.6);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 1;
    this.reverbSend.connect(this.reverb).connect(this.master);
    if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
  }

  private makeImpulse(seconds: number, decay: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  /* ─────────────────────────── Musique ─────────────────────────── */

  /**
   * Lance la musique de fond. `src` est utilisé s'il existe (vérifié au
   * chargement), sinon une ambiance romantique est générée en direct.
   */
  startMusic(src: string | null, volume = 0.55) {
    if (!this.ctx || this.started) return;
    this.started = true;
    this.musicVolume = volume;
    const ctx = this.ctx;
    if (src) {
      const el = new Audio();
      el.src = src;
      el.loop = true;
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      this.musicEl = el;
      try {
        const node = ctx.createMediaElementSource(el);
        node.connect(this.musicBus);
      } catch {
        /* ignore */
      }
      el.play().catch(() => this.startGenerative());
    } else {
      this.startGenerative();
    }
    this.applyMusicGain(4);
  }

  private applyMusicGain(time = 1.2) {
    if (!this.ctx) return;
    const target = this.musicVolume * this.duckLevel;
    const g = this.musicBus.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(target, this.ctx.currentTime, time / 3);
  }

  /** Atténue la musique (vidéo en cours). 1 = normal. */
  duck(level: number) {
    this.duckLevel = level;
    this.applyMusicGain(0.8);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.25);
    if (this.musicEl) {
      if (m) this.musicEl.pause();
      else this.musicEl.play().catch(() => undefined);
    }
  }

  isMuted() {
    return this.muted;
  }

  /* Ambiance générative : nappes + arpèges de piano + basse douce. */
  private chords = [
    [50, 57, 61, 66, 69], // Dmaj7(9)
    [47, 54, 57, 62, 66], // Bm7
    [43, 50, 59, 62, 66], // Gmaj7
    [45, 52, 57, 61, 64], // A(add9)
    [42, 49, 57, 61, 64], // F#m7
    [47, 54, 57, 62, 64], // Bm(add9)
    [43, 50, 55, 59, 66], // Gmaj7
    [45, 52, 55, 61, 64], // A7
  ];

  private startGenerative() {
    if (!this.ctx || this.generativeTimer !== null) return;
    this.generativeNext = this.ctx.currentTime + 0.3;
    this.generativeStep = 0;
    const tick = () => {
      if (!this.ctx) return;
      while (this.generativeNext < this.ctx.currentTime + 0.6) {
        this.scheduleStep(this.generativeStep, this.generativeNext);
        this.generativeStep++;
        this.generativeNext += 0.5; // croche à 60 BPM
      }
    };
    tick();
    this.generativeTimer = window.setInterval(tick, 120);
  }

  private scheduleStep(step: number, t: number) {
    const chordIdx = Math.floor(step / 16) % this.chords.length;
    const chord = this.chords[chordIdx];
    const inBar = step % 16;
    if (inBar === 0) {
      // Nappe (8 secondes)
      chord.forEach((n, i) => this.pad(mtof(n), t, 8.4, i === 0 ? 0.05 : 0.032));
      this.pad(mtof(chord[0] - 12), t, 8.4, 0.05, 'sine');
    }
    // Arpège de piano : motif délicat, avec silences
    const pattern = [0, -1, 2, -1, 3, 4, -1, 2, 1, -1, 3, -1, 4, 3, 2, -1];
    const idx = pattern[inBar];
    if (idx >= 0) {
      const note = chord[Math.min(idx, chord.length - 1)] + 12 + (idx >= 3 ? 12 : 0);
      this.piano(mtof(note), t, 0.06 + Math.random() * 0.025);
    }
  }

  private pad(freq: number, t: number, dur: number, vol: number, type: OscillatorType = 'sawtooth') {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = type === 'sine' ? 400 : 820;
    f.Q.value = 0.4;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 2.6);
    g.gain.setValueAtTime(vol, t + dur - 3);
    g.gain.linearRampToValueAtTime(0, t + dur);
    f.connect(g);
    g.connect(this.musicBus);
    const send = ctx.createGain();
    send.gain.value = 0.6;
    g.connect(send).connect(this.reverbSend);
    for (const detune of type === 'sine' ? [0] : [-7, 6]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
  }

  private piano(freq: number, t: number, vol: number, bus?: AudioNode) {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(vol, t + 0.008);
    out.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.35);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4200, t);
    f.frequency.exponentialRampToValueAtTime(1200, t + 1.5);
    f.connect(out);
    out.connect(bus ?? this.musicBus);
    const send = ctx.createGain();
    send.gain.value = 0.85;
    out.connect(send).connect(this.reverbSend);
    const partials: [number, number][] = [
      [1, 1],
      [2, 0.35],
      [3, 0.12],
      [4.01, 0.06],
    ];
    for (const [mul, amp] of partials) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq * mul;
      og.gain.value = amp;
      o.connect(og).connect(f);
      o.start(t);
      o.stop(t + 3.3);
    }
  }

  /* ─────────────────────────── Battement de cœur ─────────────────────────── */

  onBeat(fn: Listener) {
    this.beatListeners.add(fn);
    return () => this.beatListeners.delete(fn);
  }

  startHeartbeat(bpm = 58) {
    if (!this.ctx || this.heartbeatTimer !== null) return;
    const period = 60 / bpm;
    let next = this.ctx.currentTime + 0.4;
    const tick = () => {
      if (!this.ctx) return;
      while (next < this.ctx.currentTime + 0.5) {
        this.thump(next, 1);
        this.thump(next + 0.24, 0.6);
        const delay = Math.max(0, (next - this.ctx.currentTime) * 1000);
        window.setTimeout(() => this.beatListeners.forEach((l) => l()), delay);
        next += period;
      }
    };
    tick();
    this.heartbeatTimer = window.setInterval(tick, 100);
  }

  stopHeartbeat() {
    if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private thump(t: number, amp: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 160;
    o.type = 'sine';
    o.frequency.setValueAtTime(68, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.75 * amp, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(f).connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.3);
  }

  /* ─────────────────────────── Effets ─────────────────────────── */

  /** Scintillement magique (ouverture d'enveloppe, cadeau, révélations). */
  shimmer(intensity = 1, duration = 2.4) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const scale = [74, 76, 78, 81, 83, 86, 88, 90, 93, 95, 98];
    const n = Math.round(18 * intensity);
    for (let i = 0; i < n; i++) {
      const t = t0 + (i / n) * duration * 0.7 + Math.random() * 0.05;
      const freq = mtof(scale[Math.floor(Math.random() * scale.length)]);
      this.bell(freq, t, 0.035 * intensity, 1.6);
    }
    this.whoosh(duration * 0.8, 0.12 * intensity, 600, 6000);
  }

  bell(freq: number, t: number, vol: number, decay = 2.4) {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(vol, t + 0.004);
    out.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    out.connect(this.sfxBus);
    const send = ctx.createGain();
    send.gain.value = 0.9;
    out.connect(send).connect(this.reverbSend);
    const partials: [number, number][] = [
      [1, 1],
      [2.76, 0.35],
      [5.4, 0.14],
      [8.93, 0.05],
    ];
    for (const [mul, amp] of partials) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.frequency.value = freq * mul;
      og.gain.value = amp;
      o.connect(og).connect(out);
      o.start(t);
      o.stop(t + decay + 0.1);
    }
  }

  /** Carillon d'étoile, hauteur selon l'index. */
  chime(index: number) {
    if (!this.ctx) return;
    const scale = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93];
    const t = this.ctx.currentTime + 0.01;
    const f = mtof(scale[index % scale.length]);
    this.bell(f, t, 0.12, 3.2);
    this.bell(f * 1.5, t + 0.09, 0.05, 2.4);
    this.bell(f * 2, t + 0.18, 0.035, 2);
  }

  whoosh(duration = 1.2, vol = 0.2, from = 300, to = 3000) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(duration + 0.2);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + duration * 0.45);
    g.gain.linearRampToValueAtTime(0, t + duration);
    src.connect(f).connect(g).connect(this.sfxBus);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    g.connect(send).connect(this.reverbSend);
    src.start(t);
    src.stop(t + duration + 0.2);
  }

  /** Bruit de souffle sur les bougies */
  blow() {
    this.whoosh(1.1, 0.35, 1800, 400);
  }

  /** Détonation de feu d'artifice (avec crépitements). */
  firework(delay = 0, vol = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(1.5);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, t);
    f.frequency.exponentialRampToValueAtTime(140, t + 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.32 * vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    src.connect(f).connect(g).connect(this.sfxBus);
    const send = ctx.createGain();
    send.gain.value = 0.9;
    g.connect(send).connect(this.reverbSend);
    src.start(t);
    src.stop(t + 1.5);
    // crépitements
    for (let i = 0; i < 14; i++) {
      const tc = t + 0.25 + Math.random() * 1.1;
      const c = ctx.createBufferSource();
      c.buffer = this.noiseBuffer(0.03);
      const cg = ctx.createGain();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2500;
      cg.gain.setValueAtTime(0.06 * vol * Math.random(), tc);
      cg.gain.exponentialRampToValueAtTime(0.0001, tc + 0.03);
      c.connect(hp).connect(cg).connect(this.sfxBus);
      c.start(tc);
      c.stop(tc + 0.04);
    }
  }

  private noiseCache = new Map<number, AudioBuffer>();
  private noiseBuffer(seconds: number) {
    const key = Math.round(seconds * 100);
    const cached = this.noiseCache.get(key);
    if (cached) return cached;
    const ctx = this.ctx!;
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseCache.set(key, buf);
    return buf;
  }

  /* ─────────────────────────── Joyeux anniversaire ─────────────────────────── */

  /** Mélodie traditionnelle (domaine public) jouée en boîte à musique. */
  playBirthdayMelody() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const beat = 0.44;
    const G4 = 67,
      A4 = 69,
      B4 = 71,
      C5 = 72,
      D5 = 74,
      E5 = 76,
      F5 = 77,
      G5 = 79;
    const melody: [number, number][] = [
      [G4, 0.75], [G4, 0.25], [A4, 1], [G4, 1], [C5, 1], [B4, 2],
      [G4, 0.75], [G4, 0.25], [A4, 1], [G4, 1], [D5, 1], [C5, 2],
      [G4, 0.75], [G4, 0.25], [G5, 1], [E5, 1], [C5, 1], [B4, 1], [A4, 2.5],
      [F5, 0.75], [F5, 0.25], [E5, 1], [C5, 1], [D5, 1], [C5, 3],
    ];
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(this.sfxBus);
    let t = ctx.currentTime + 0.35;
    for (const [note, dur] of melody) {
      this.musicBox(mtof(note + 12), t, 0.09, bus);
      this.piano(mtof(note), t, 0.05, bus);
      t += dur * beat;
    }
    // Accompagnement : accords doux
    const chords: [number[], number][] = [
      [[48, 55, 64], 3], [[43, 53, 59], 3], [[43, 53, 59], 3], [[48, 55, 64], 3],
      [[48, 55, 64], 3], [[41, 53, 57], 3.5], [[48, 55, 64], 1.5], [[43, 53, 59], 1], [[48, 55, 64], 3],
    ];
    let tc = ctx.currentTime + 0.35 + beat;
    for (const [notes, dur] of chords) {
      notes.forEach((n) => this.piano(mtof(n), tc, 0.035, bus));
      tc += dur * beat;
    }
    this.duck(0.25);
    window.setTimeout(() => this.duck(1), (t - ctx.currentTime + 1.2) * 1000);
  }

  private musicBox(freq: number, t: number, vol: number, bus: AudioNode) {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(vol, t + 0.003);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    out.connect(bus);
    const send = ctx.createGain();
    send.gain.value = 0.7;
    out.connect(send).connect(this.reverbSend);
    for (const [mul, amp] of [
      [1, 1],
      [4, 0.25],
      [6.2, 0.08],
    ] as [number, number][]) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.frequency.value = freq * mul;
      og.gain.setValueAtTime(amp, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + (mul > 1 ? 0.4 : 1.8));
      o.connect(og).connect(out);
      o.start(t);
      o.stop(t + 1.9);
    }
  }

  /* ─────────────────────────── Microphone ─────────────────────────── */

  /**
   * Écoute le micro et appelle `onBlow` lorsqu'un souffle franc et soutenu
   * est détecté. Renvoie l'état obtenu.
   */
  async listenForBlow(onBlow: () => void): Promise<'listening' | 'denied' | 'unsupported'> {
    if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
    await this.unlock();
    if (!this.ctx) return 'unsupported';
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch {
      return 'denied';
    }
    this.micStream = stream;
    const ctx = this.ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.2;
    source.connect(analyser);
    const time = new Float32Array(analyser.fftSize);
    const freq = new Uint8Array(analyser.frequencyBinCount);
    const startedAt = performance.now();
    let ambient = 0.01;
    let samples = 0;
    let sustained = 0;
    let last = performance.now();
    const binHz = ctx.sampleRate / analyser.fftSize;
    const lowEnd = Math.max(2, Math.floor(600 / binHz));

    const loop = () => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      analyser.getFloatTimeDomainData(time);
      analyser.getByteFrequencyData(freq);
      let sum = 0;
      for (let i = 0; i < time.length; i++) sum += time[i] * time[i];
      const rms = Math.sqrt(sum / time.length);
      let low = 0,
        all = 0;
      for (let i = 1; i < freq.length; i++) {
        all += freq[i];
        if (i < lowEnd) low += freq[i];
      }
      const lowRatio = all > 0 ? low / all : 0;
      // Calibrage du bruit ambiant pendant les 700 premières ms
      if (now - startedAt < 700) {
        ambient = (ambient * samples + rms) / (samples + 1);
        samples++;
      }
      const threshold = Math.max(0.06, ambient * 4.5);
      this.micLevel = Math.min(1, rms / (threshold * 1.6));
      // Un souffle = énergie forte, large bande, dominée par les basses fréquences
      if (now - startedAt > 700 && rms > threshold && lowRatio > 0.18) sustained += dt;
      else sustained = Math.max(0, sustained - dt * 0.6);
      if (sustained > 260) {
        this.stopListening();
        onBlow();
        return;
      }
      this.micRaf = requestAnimationFrame(loop);
    };
    this.micRaf = requestAnimationFrame(loop);
    return 'listening';
  }

  stopListening() {
    cancelAnimationFrame(this.micRaf);
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
    this.micLevel = 0;
  }
}

export const audio = new AudioEngine();

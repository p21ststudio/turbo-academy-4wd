export type BgmTheme = 'none' | 'garage' | 'race';

interface AudioPrefs {
  muted: boolean;
  bgmEnabled: boolean;
}

const AUDIO_PREFS_KEY = 'turbo4wd_audio_prefs_v1';

function loadAudioPrefs(): AudioPrefs {
  if (typeof window === 'undefined') return { muted: false, bgmEnabled: true };
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_KEY);
    if (!raw) return { muted: false, bgmEnabled: true };
    const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
    return {
      muted: Boolean(parsed.muted),
      bgmEnabled: parsed.bgmEnabled !== undefined ? Boolean(parsed.bgmEnabled) : true,
    };
  } catch {
    return { muted: false, bgmEnabled: true };
  }
}

function saveAudioPrefs(prefs: AudioPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota issues
  }
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 16-bit SNES Garage / Pit-Stop Theme (118 BPM, 64 16th-note steps, upbeat jazzy F-Zero/Top Gear menu feel)
const GARAGE_LEAD: Array<number | null> = [
  72, null, 76, null, 79, null, 76, null, 84, null, null, 83, 81, null, 79, null,
  77, null, 76, null, 74, null, 72, null, 74, null, 76, null, 79, null, null, null,
  72, null, 76, null, 79, null, 84, null, 86, null, null, 84, 83, null, 79, null,
  81, null, 79, null, 76, null, 74, null, 72, null, null, 74, 72, null, null, null,
];
const GARAGE_BASS: Array<number | null> = [
  48, null, 48, 60, null, 48, 55, null, 48, null, 48, 60, null, 55, 52, null,
  41, null, 41, 53, null, 41, 48, null, 43, null, 43, 55, null, 43, 47, null,
  45, null, 45, 57, null, 45, 52, null, 43, null, 43, 55, null, 47, 50, null,
  41, null, 43, null, 48, null, 55, null, 48, null, 43, null, 48, null, null, null,
];
const GARAGE_ARP: Array<number | null> = [
  64, 67, 72, 67, 64, 67, 72, 67, 64, 67, 72, 67, 64, 67, 72, 67,
  65, 69, 72, 69, 62, 67, 71, 67, 64, 67, 72, 67, 62, 67, 71, 67,
  60, 64, 69, 64, 62, 67, 71, 67, 64, 67, 72, 67, 62, 67, 71, 67,
  65, 69, 72, 69, 62, 67, 71, 67, 64, 67, 72, 67, 64, 67, 72, null,
];

// 16-bit SNES Circuit Race Theme (154 BPM, 64 16th-note steps, driving Top Gear / Mute City energy)
const RACE_LEAD: Array<number | null> = [
  64, null, 64, 67, null, 71, null, 72, null, 71, null, 67, 64, null, 67, null,
  69, null, 69, 72, null, 76, null, 74, null, 72, null, 71, 69, null, 71, null,
  64, null, 64, 67, null, 71, null, 74, null, 76, null, 79, 76, null, 74, null,
  72, null, 71, null, 69, null, 67, null, 66, null, 67, null, 71, null, null, null,
];
const RACE_BASS: Array<number | null> = [
  40, 40, 52, 40, 40, 52, 40, 52, 40, 40, 52, 40, 40, 52, 43, 47,
  45, 45, 57, 45, 45, 57, 45, 57, 43, 43, 55, 43, 47, 47, 59, 47,
  40, 40, 52, 40, 40, 52, 40, 52, 48, 48, 60, 48, 47, 47, 59, 47,
  45, 45, 57, 45, 43, 43, 55, 43, 42, 42, 54, 42, 47, 47, 59, 47,
];
const RACE_ARP: Array<number | null> = [
  64, 67, 71, 76, 64, 67, 71, 76, 64, 67, 71, 76, 64, 67, 71, 76,
  69, 72, 76, 81, 69, 72, 76, 81, 67, 71, 74, 79, 66, 71, 74, 78,
  64, 67, 71, 76, 64, 67, 71, 76, 60, 64, 67, 72, 62, 67, 71, 74,
  69, 72, 76, 81, 67, 71, 74, 79, 66, 69, 74, 78, 66, 71, 75, 78,
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted: boolean;
  private bgmEnabled: boolean;
  private currentTheme: BgmTheme = 'garage';
  private listeners = new Set<() => void>();

  // BGM Sequencer state
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private nextNoteTime = 0;

  // SNES Twin-Motor & Track Ambience state
  private motorOsc1: OscillatorNode | null = null;
  private motorOsc2: OscillatorNode | null = null;
  private motorFilter: BiquadFilterNode | null = null;
  private motorGain: GainNode | null = null;
  private trackNoiseSrc: AudioBufferSourceNode | null = null;
  private trackFilter: BiquadFilterNode | null = null;
  private trackGain: GainNode | null = null;

  constructor() {
    const prefs = loadAudioPrefs();
    this.muted = prefs.muted;
    this.bgmEnabled = prefs.bgmEnabled;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  private ensureContext(allowWhenMuted = false): AudioContext | null {
    if ((!allowWhenMuted && this.muted) || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Master SNES warm bus: compressor + slight CRT/SPC700 lowpass
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.15, this.ctx.currentTime);

      const warmFilter = this.ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.setValueAtTime(6800, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.setValueAtTime(this.bgmEnabled && !this.muted ? 0.36 : 0, this.ctx.currentTime);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(0.9, this.ctx.currentTime);

      this.bgmGain.connect(warmFilter);
      this.sfxGain.connect(warmFilter);
      warmFilter.connect(compressor);
      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Prebuild 1.5s white noise buffer for SNES snare, hi-hat, crash & track wind
      const bufSize = Math.floor(this.ctx.sampleRate * 1.5);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlockFromGesture() {
    const ctx = this.ensureContext(true);
    if (!ctx) return;
    if (this.bgmEnabled && !this.muted && this.currentTheme !== 'none' && !this.bgmTimer) {
      this.startBgmLoop();
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    saveAudioPrefs({ muted: this.muted, bgmEnabled: this.bgmEnabled });
    if (muted) {
      this.stopMotorHum();
      this.stopBgmLoop();
    }
    if (this.ctx && this.masterGain && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, now, 0.03);
      this.bgmGain.gain.setTargetAtTime(!muted && this.bgmEnabled ? 0.36 : 0, now, 0.03);
    }
    if (!muted && this.bgmEnabled && this.currentTheme !== 'none') {
      this.ensureContext(true);
      this.startBgmLoop();
    }
    this.notify();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setBgmEnabled(enabled: boolean) {
    this.bgmEnabled = enabled;
    saveAudioPrefs({ muted: this.muted, bgmEnabled: this.bgmEnabled });
    if (this.ctx && this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(
        !this.muted && enabled ? 0.36 : 0,
        this.ctx.currentTime,
        0.04
      );
    }
    if (enabled && !this.muted && this.currentTheme !== 'none') {
      this.ensureContext(true);
      this.startBgmLoop();
    } else {
      this.stopBgmLoop();
    }
    this.notify();
  }

  isBgmEnabled(): boolean {
    return this.bgmEnabled;
  }

  setBgmTheme(theme: BgmTheme) {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;
    this.bgmStep = 0;
    if (theme === 'none') {
      this.stopBgmLoop();
      return;
    }
    if (this.ctx && this.ctx.state === 'running' && this.bgmEnabled && !this.muted) {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      if (!this.bgmTimer) {
        this.startBgmLoop();
      }
    }
  }

  private duckBgm(durationSec = 1.2) {
    if (!this.ctx || !this.bgmGain || this.muted || !this.bgmEnabled) return;
    const now = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setTargetAtTime(0.1, now, 0.04);
    this.bgmGain.gain.setTargetAtTime(0.36, now + durationSec, 0.2);
  }

  private startBgmLoop() {
    if (this.bgmTimer || typeof window === 'undefined') return;
    const ctx = this.ctx;
    if (!ctx) return;
    this.nextNoteTime = Math.max(ctx.currentTime + 0.04, this.nextNoteTime);

    this.bgmTimer = window.setInterval(() => {
      const c = this.ctx;
      if (!c || c.state !== 'running' || this.muted || !this.bgmEnabled || this.currentTheme === 'none') {
        return;
      }
      const stepDuration = this.currentTheme === 'race' ? 60 / 154 / 4 : 60 / 118 / 4;
      while (this.nextNoteTime < c.currentTime + 0.14) {
        this.scheduleBgmStep(this.bgmStep, this.nextNoteTime, stepDuration);
        this.nextNoteTime += stepDuration;
        this.bgmStep = (this.bgmStep + 1) % 64;
      }
    }, 45);
  }

  private stopBgmLoop() {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleSynthNote(
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    detuneCents = 0
  ) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    if (detuneCents !== 0) osc.detune.setValueAtTime(detuneCents, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + Math.max(0.03, duration));

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  private scheduleDrumHit(kind: 'kick' | 'snare' | 'hat', time: number, volumeScale = 1) {
    if (!this.ctx || !this.bgmGain) return;
    if (kind === 'kick') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(145, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);
      gain.gain.setValueAtTime(0.28 * volumeScale, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(time);
      osc.stop(time + 0.12);
      return;
    }

    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    if (kind === 'snare') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2100, time);
      filter.Q.setValueAtTime(0.8, time);
      gain.gain.setValueAtTime(0.16 * volumeScale, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.bgmGain);
      src.start(time);
      src.stop(time + 0.12);
    } else {
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(6200, time);
      gain.gain.setValueAtTime(0.055 * volumeScale, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.bgmGain);
      src.start(time);
      src.stop(time + 0.045);
    }
  }

  private scheduleBgmStep(step: number, time: number, stepDur: number) {
    if (!this.ctx || !this.bgmGain) return;
    const isRace = this.currentTheme === 'race';
    const leadArr = isRace ? RACE_LEAD : GARAGE_LEAD;
    const bassArr = isRace ? RACE_BASS : GARAGE_BASS;
    const arpArr = isRace ? RACE_ARP : GARAGE_ARP;

    const lead = leadArr[step];
    if (lead !== null) {
      const f = midiToFreq(lead);
      this.scheduleSynthNote(this.bgmGain, f, time, stepDur * 1.75, 'square', isRace ? 0.11 : 0.085, 0);
      this.scheduleSynthNote(this.bgmGain, f, time, stepDur * 1.75, 'square', isRace ? 0.065 : 0.05, 8);
    }

    const bass = bassArr[step];
    if (bass !== null) {
      const bf = midiToFreq(bass);
      this.scheduleSynthNote(this.bgmGain, bf, time, stepDur * 0.9, 'triangle', 0.19);
      if (isRace) {
        this.scheduleSynthNote(this.bgmGain, bf, time, stepDur * 0.75, 'sawtooth', 0.045);
      }
    }

    const arp = arpArr[step];
    if (arp !== null) {
      const af = midiToFreq(arp);
      this.scheduleSynthNote(this.bgmGain, af, time, stepDur * 0.85, 'triangle', isRace ? 0.065 : 0.055);
    }

    // 16-bit SNES Percussion Pattern
    if (isRace) {
      if (step % 4 === 0) this.scheduleDrumHit('kick', time, 1.0);
      if (step % 8 === 4 || step % 16 === 14) this.scheduleDrumHit('snare', time, 0.95);
      if (step % 2 === 1) this.scheduleDrumHit('hat', time, 0.9);
    } else {
      if (step % 8 === 0 || step % 16 === 10) this.scheduleDrumHit('kick', time, 0.8);
      if (step % 8 === 4) this.scheduleDrumHit('snare', time, 0.75);
      if (step % 2 === 0) this.scheduleDrumHit('hat', time, 0.6);
    }
  }

  // ==================== SNES SOUND EFFECTS ====================

  playTone(freq: number, duration = 0.12, type: OscillatorType = 'triangle', volume = 0.12, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const start = ctx.currentTime + delay;
    this.scheduleSynthNote(this.sfxGain, freq, start, duration, type, volume);
  }

  playCorrect() {
    this.playTone(523.25, 0.09, 'square', 0.1, 0);
    this.playTone(659.25, 0.09, 'square', 0.1, 0.07);
    this.playTone(783.99, 0.1, 'square', 0.11, 0.14);
    this.playTone(1046.5, 0.22, 'triangle', 0.18, 0.21);
  }

  playWrong() {
    this.playTone(196, 0.14, 'sawtooth', 0.11, 0);
    this.playTone(155.56, 0.22, 'sawtooth', 0.11, 0.11);
  }

  playEquip() {
    // Crisp SNES pit-menu click + wrench lock
    this.playTone(620, 0.045, 'square', 0.08, 0);
    this.playTone(930, 0.075, 'triangle', 0.12, 0.04);
  }

  playEmote() {
    this.playTone(587.33, 0.05, 'triangle', 0.11, 0);
    this.playTone(880, 0.08, 'square', 0.08, 0.045);
  }

  playUnlockFanfare() {
    this.duckBgm(1.1);
    const notes = [
      { f: 523.25, d: 0.12, t: 0 },
      { f: 659.25, d: 0.12, t: 0.09 },
      { f: 783.99, d: 0.12, t: 0.18 },
      { f: 1046.5, d: 0.36, t: 0.27 },
      { f: 783.99, d: 0.12, t: 0.42 },
      { f: 1046.5, d: 0.45, t: 0.54 },
    ];
    notes.forEach((n) => {
      this.playTone(n.f, n.d, 'square', 0.1, n.t);
      this.playTone(n.f * 0.5, n.d, 'triangle', 0.12, n.t);
    });
  }

  playCountdownBeep(go = false) {
    if (go) {
      this.playTone(880, 0.32, 'square', 0.13, 0);
      this.playTone(1108.73, 0.32, 'square', 0.09, 0);
      this.playTone(1318.51, 0.36, 'triangle', 0.12, 0.02);
    } else {
      this.playTone(440, 0.14, 'square', 0.11, 0);
      this.playTone(220, 0.14, 'triangle', 0.1, 0);
    }
  }

  playLapChime(isFinalLap = false) {
    if (isFinalLap) {
      this.playTone(783.99, 0.08, 'square', 0.1, 0);
      this.playTone(987.77, 0.08, 'square', 0.1, 0.07);
      this.playTone(1174.66, 0.16, 'square', 0.12, 0.14);
    } else {
      this.playTone(659.25, 0.08, 'square', 0.09, 0);
      this.playTone(987.77, 0.14, 'triangle', 0.12, 0.07);
    }
  }

  playBrakeScreech() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.16);
    filter.Q.setValueAtTime(4.5, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.18);
  }

  playBoost() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'square';

    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.32);
    osc2.frequency.setValueAtTime(390, now);
    osc2.frequency.exponentialRampToValueAtTime(1320, now + 0.32);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.4);
    osc2.stop(now + 0.4);

    // Classic SNES jet/turbo noise whoosh
    if (this.noiseBuffer) {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(3600, now + 0.3);
      filter.Q.setValueAtTime(1.6, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.14, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      nSrc.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      nSrc.start(now);
      nSrc.stop(now + 0.36);
    }
  }

  playCourseOut() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // Descending 16-bit spin-out whistle
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.48);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.52);

    // 16-bit barrier crash noise burst
    if (this.noiseBuffer) {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.45);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      nSrc.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      nSrc.start(now);
      nSrc.stop(now + 0.48);
    }
  }

  // ==================== SNES MINI 4WD MOTOR + TRACK AMBIENCE ====================

  startMotorHum() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.motorOsc1) return;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(650, now);
    filter.Q.setValueAtTime(3.2, now);

    const mGain = ctx.createGain();
    mGain.gain.setValueAtTime(0.055, now);

    // Primary high-RPM Mini 4WD motor sawtooth + sub-harmonic triangle
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(140, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(70, now);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(mGain);
    mGain.connect(this.sfxGain);

    osc1.start(now);
    osc2.start(now);

    this.motorOsc1 = osc1;
    this.motorOsc2 = osc2;
    this.motorFilter = filter;
    this.motorGain = mGain;

    // Subtle track roller / wind ambience
    if (this.noiseBuffer) {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      nSrc.loop = true;

      const tFilter = ctx.createBiquadFilter();
      tFilter.type = 'bandpass';
      tFilter.frequency.setValueAtTime(1100, now);
      tFilter.Q.setValueAtTime(1.5, now);

      const tGain = ctx.createGain();
      tGain.gain.setValueAtTime(0.012, now);

      nSrc.connect(tFilter);
      tFilter.connect(tGain);
      tGain.connect(this.sfxGain);
      nSrc.start(now);

      this.trackNoiseSrc = nSrc;
      this.trackFilter = tFilter;
      this.trackGain = tGain;
    }
  }

  updateMotorSpeed(speedKmh: number, boostActive = false) {
    if (!this.ctx || !this.motorOsc1 || !this.motorOsc2 || !this.motorFilter || this.muted) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(90, speedKmh));
    const baseFreq = 115 + clamped * 5.6 + (boostActive ? 95 : 0);

    this.motorOsc1.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.motorOsc2.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
    this.motorFilter.frequency.setTargetAtTime(
      520 + clamped * 28 + (boostActive ? 900 : 0),
      now,
      0.08
    );

    if (this.motorGain) {
      this.motorGain.gain.setTargetAtTime(boostActive ? 0.075 : 0.055, now, 0.06);
    }
    if (this.trackFilter && this.trackGain) {
      this.trackFilter.frequency.setTargetAtTime(900 + clamped * 24 + (boostActive ? 800 : 0), now, 0.08);
      this.trackGain.gain.setTargetAtTime(
        0.008 + (clamped / 90) * 0.022 + (boostActive ? 0.02 : 0),
        now,
        0.08
      );
    }
  }

  stopMotorHum() {
    [this.motorOsc1, this.motorOsc2, this.trackNoiseSrc].forEach((node) => {
      if (node) {
        try {
          node.stop();
          node.disconnect();
        } catch {}
      }
    });
    [this.motorFilter, this.motorGain, this.trackFilter, this.trackGain].forEach((node) => {
      if (node) {
        try {
          node.disconnect();
        } catch {}
      }
    });
    this.motorOsc1 = null;
    this.motorOsc2 = null;
    this.motorFilter = null;
    this.motorGain = null;
    this.trackNoiseSrc = null;
    this.trackFilter = null;
    this.trackGain = null;
  }
}

export const soundEngine = new SoundEngine();

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private motorOsc: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) this.stopMotorHum();
  }

  isMuted(): boolean {
    return this.muted;
  }

  playTone(freq: number, duration = 0.12, type: OscillatorType = 'triangle', volume = 0.12) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  playCorrect() {
    this.playTone(523.25, 0.1, 'triangle', 0.14);
    setTimeout(() => this.playTone(659.25, 0.12, 'triangle', 0.14), 80);
    setTimeout(() => this.playTone(783.99, 0.18, 'triangle', 0.14), 160);
  }

  playWrong() {
    this.playTone(220, 0.16, 'sawtooth', 0.08);
    setTimeout(() => this.playTone(175, 0.22, 'sawtooth', 0.08), 110);
  }

  playEquip() {
    this.playTone(440, 0.06, 'square', 0.07);
    setTimeout(() => this.playTone(660, 0.08, 'triangle', 0.1), 50);
  }

  playUnlockFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.22, 'triangle', 0.14), idx * 90);
    });
  }

  playCountdownBeep(go = false) {
    this.playTone(go ? 880 : 440, go ? 0.3 : 0.14, 'square', 0.1);
  }

  playBoost() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(300, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(920, ctx.currentTime + 0.35);
    gain.gain.setValueAtTime(0.09, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  }

  startMotorHum() {
    const ctx = this.ensureContext();
    if (!ctx || this.motorOsc) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, ctx.currentTime);
    gain.gain.setValueAtTime(0.025, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    this.motorOsc = osc;
    this.motorGain = gain;
  }

  updateMotorSpeed(speedKmh: number) {
    if (!this.ctx || !this.motorOsc || !this.motorGain || this.muted) return;
    const targetFreq = 130 + Math.min(75, speedKmh) * 5.2;
    this.motorOsc.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.08);
  }

  stopMotorHum() {
    if (this.motorOsc) {
      try {
        this.motorOsc.stop();
        this.motorOsc.disconnect();
      } catch {}
      this.motorOsc = null;
    }
    if (this.motorGain) {
      try {
        this.motorGain.disconnect();
      } catch {}
      this.motorGain = null;
    }
  }
}

export const soundEngine = new SoundEngine();

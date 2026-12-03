import type { ISoundFX } from '../types/game';

interface AudioContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly destination: AudioDestinationNode;
  resume(): Promise<void>;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
  createBuffer?(
    numberOfChannels: number,
    length: number,
    sampleRate: number,
  ): AudioBuffer;
  createBufferSource?(): AudioBufferSourceNode;
}

type AudioContextConstructor = new () => AudioContextLike;

interface NoteStep {
  freq: number;
  delay: number;
  duration: number;
  type: OscillatorType;
  peakGain: number;
}

const PENTATONIC_BGM_NOTES = [
  523.25, // C5
  659.25, // E5
  783.99, // G5
  659.25, // E5
  587.33, // D5
  880.0, // A5
  783.99, // G5
  523.25, // C5
] as const;

function getAudioContextConstructor(): AudioContextConstructor | undefined {
  const g = globalThis as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return g.AudioContext ?? g.webkitAudioContext;
}

export class SoundFX implements ISoundFX {
  private ctx: AudioContextLike | null = null;
  private muted = false;
  private ambientTimer: number | null = null;
  private ambientStep = 0;

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      // iOS Safari requires playing a silent buffer inside a user gesture to fully unlock Web Audio
      if (
        typeof ctx.createBuffer === 'function' &&
        typeof ctx.createBufferSource === 'function'
      ) {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      }
    } catch {
      // Ignore AudioContext resume errors
    }
  }

  public startAmbient(): void {
    if (this.ambientTimer !== null || typeof window === 'undefined') {
      return;
    }
    this.ambientTimer = window.setInterval(() => {
      if (this.muted) {
        return;
      }
      const ctx = this.ctx;
      if (!ctx || ctx.state !== 'running') {
        return;
      }
      const freq = PENTATONIC_BGM_NOTES[this.ambientStep % PENTATONIC_BGM_NOTES.length];
      this.ambientStep += 1;
      this.scheduleNotes(ctx, [
        { freq, delay: 0, duration: 0.45, type: 'sine', peakGain: 0.032 },
      ]);
    }, 1150);
  }

  public stopAmbient(): void {
    if (this.ambientTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playClick(): void {
    this.playSequence([
      { freq: 520, delay: 0, duration: 0.055, type: 'triangle', peakGain: 0.14 },
    ]);
  }

  public playBuild(): void {
    this.playSequence([
      { freq: 523.25, delay: 0, duration: 0.09, type: 'triangle', peakGain: 0.16 },
      { freq: 659.25, delay: 0.07, duration: 0.09, type: 'triangle', peakGain: 0.16 },
      { freq: 783.99, delay: 0.14, duration: 0.14, type: 'triangle', peakGain: 0.18 },
    ]);
  }

  public playUpgrade(): void {
    this.playSequence([
      { freq: 523.25, delay: 0, duration: 0.08, type: 'sine', peakGain: 0.15 },
      { freq: 659.25, delay: 0.06, duration: 0.08, type: 'sine', peakGain: 0.15 },
      { freq: 783.99, delay: 0.12, duration: 0.08, type: 'sine', peakGain: 0.16 },
      { freq: 1046.5, delay: 0.18, duration: 0.18, type: 'triangle', peakGain: 0.19 },
    ]);
  }

  public playCoin(): void {
    this.playSequence([
      { freq: 987.77, delay: 0, duration: 0.07, type: 'sine', peakGain: 0.14 },
      { freq: 1318.51, delay: 0.055, duration: 0.12, type: 'sine', peakGain: 0.16 },
    ]);
  }

  public playTip(): void {
    this.playSequence([
      { freq: 1046.5, delay: 0, duration: 0.06, type: 'sine', peakGain: 0.15 },
      { freq: 1318.51, delay: 0.05, duration: 0.06, type: 'sine', peakGain: 0.15 },
      { freq: 1567.98, delay: 0.1, duration: 0.15, type: 'sine', peakGain: 0.17 },
    ]);
  }

  public playSettlement(): void {
    this.playSequence([
      { freq: 523.25, delay: 0, duration: 0.1, type: 'triangle', peakGain: 0.15 },
      { freq: 659.25, delay: 0.09, duration: 0.1, type: 'triangle', peakGain: 0.15 },
      { freq: 783.99, delay: 0.18, duration: 0.1, type: 'triangle', peakGain: 0.16 },
      { freq: 987.77, delay: 0.27, duration: 0.1, type: 'sine', peakGain: 0.16 },
      { freq: 1046.5, delay: 0.36, duration: 0.25, type: 'triangle', peakGain: 0.19 },
    ]);
  }

  private ensureContext(): AudioContextLike | null {
    if (this.ctx) {
      return this.ctx;
    }
    const Ctor = getAudioContextConstructor();
    if (!Ctor) {
      return null;
    }
    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playSequence(steps: readonly NoteStep[]): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    try {
      if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => {
            if (!this.muted) {
              this.scheduleNotes(ctx, steps);
            }
          })
          .catch(() => {});
        return;
      }
      this.scheduleNotes(ctx, steps);
    } catch {
      // Ignore Web Audio errors (e.g. closed/blocked AudioContext)
    }
  }

  private scheduleNotes(ctx: AudioContextLike, steps: readonly NoteStep[]): void {
    try {
      const baseTime = ctx.currentTime;
      for (const step of steps) {
        const startTime = baseTime + step.delay;
        const stopTime = startTime + step.duration;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = step.type;
        osc.frequency.setValueAtTime(step.freq, startTime);

        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.exponentialRampToValueAtTime(step.peakGain, startTime + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, stopTime);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(stopTime);
      }
    } catch {
      // Ignore Web Audio errors
    }
  }
}

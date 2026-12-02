import type { ISoundFX } from '../types/game';

interface AudioContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly destination: AudioDestinationNode;
  resume(): Promise<void>;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
}

type AudioContextConstructor = new () => AudioContextLike;

interface NoteStep {
  freq: number;
  delay: number;
  duration: number;
  type: OscillatorType;
  peakGain: number;
}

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

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore AudioContext resume errors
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
      { freq: 520, delay: 0, duration: 0.055, type: 'triangle', peakGain: 0.12 },
    ]);
  }

  public playBuild(): void {
    this.playSequence([
      { freq: 523.25, delay: 0, duration: 0.09, type: 'triangle', peakGain: 0.15 },
      { freq: 659.25, delay: 0.07, duration: 0.09, type: 'triangle', peakGain: 0.15 },
      { freq: 783.99, delay: 0.14, duration: 0.14, type: 'triangle', peakGain: 0.16 },
    ]);
  }

  public playUpgrade(): void {
    this.playSequence([
      { freq: 523.25, delay: 0, duration: 0.08, type: 'sine', peakGain: 0.14 },
      { freq: 659.25, delay: 0.06, duration: 0.08, type: 'sine', peakGain: 0.14 },
      { freq: 783.99, delay: 0.12, duration: 0.08, type: 'sine', peakGain: 0.15 },
      { freq: 1046.5, delay: 0.18, duration: 0.18, type: 'triangle', peakGain: 0.18 },
    ]);
  }

  public playCoin(): void {
    this.playSequence([
      { freq: 987.77, delay: 0, duration: 0.07, type: 'sine', peakGain: 0.12 },
      { freq: 1318.51, delay: 0.055, duration: 0.12, type: 'sine', peakGain: 0.14 },
    ]);
  }

  public playTip(): void {
    this.playSequence([
      { freq: 1046.5, delay: 0, duration: 0.06, type: 'sine', peakGain: 0.13 },
      { freq: 1318.51, delay: 0.05, duration: 0.06, type: 'sine', peakGain: 0.13 },
      { freq: 1567.98, delay: 0.1, duration: 0.15, type: 'sine', peakGain: 0.15 },
    ]);
  }

  public playSettlement(): void {
    this.playSequence([
      { freq: 523.25, delay: 0, duration: 0.1, type: 'triangle', peakGain: 0.14 },
      { freq: 659.25, delay: 0.09, duration: 0.1, type: 'triangle', peakGain: 0.14 },
      { freq: 783.99, delay: 0.18, duration: 0.1, type: 'triangle', peakGain: 0.15 },
      { freq: 987.77, delay: 0.27, duration: 0.1, type: 'sine', peakGain: 0.15 },
      { freq: 1046.5, delay: 0.36, duration: 0.25, type: 'triangle', peakGain: 0.18 },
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
        void ctx.resume().catch(() => {});
      }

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
      // Ignore Web Audio errors (e.g. closed/blocked AudioContext)
    }
  }
}

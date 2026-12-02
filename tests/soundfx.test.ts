import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundFX } from '../src/game/SoundFX';

interface MockOscillator {
  type: OscillatorType;
  frequency: { setValueAtTime: ReturnType<typeof vi.fn> };
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

interface MockGain {
  gain: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
}

function installMockAudioContext(initialState: 'suspended' | 'running' = 'suspended') {
  const oscillators: MockOscillator[] = [];
  const gains: MockGain[] = [];
  const destination = { kind: 'destination' };
  const resume = vi.fn().mockResolvedValue(undefined);

  const instance = {
    state: initialState,
    currentTime: 10,
    destination,
    resume,
    createOscillator: vi.fn(() => {
      const osc: MockOscillator = {
        type: 'sine',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(osc);
      return osc;
    }),
    createGain: vi.fn(() => {
      const gain: MockGain = {
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
      gains.push(gain);
      return gain;
    }),
  };

  const ctor = vi.fn(() => instance);
  (globalThis as unknown as { AudioContext?: unknown }).AudioContext = ctor;

  return { ctor, instance, oscillators, gains, resume, destination };
}

describe('SoundFX', () => {
  const originalAudioContext = (globalThis as unknown as { AudioContext?: unknown })
    .AudioContext;
  const originalWebkitAudioContext = (
    globalThis as unknown as { webkitAudioContext?: unknown }
  ).webkitAudioContext;

  afterEach(() => {
    (globalThis as unknown as { AudioContext?: unknown }).AudioContext =
      originalAudioContext;
    (globalThis as unknown as { webkitAudioContext?: unknown }).webkitAudioContext =
      originalWebkitAudioContext;
  });

  it('toggles mute state cleanly', () => {
    const sfx = new SoundFX();
    expect(sfx.isMuted()).toBe(false);

    sfx.setMuted(true);
    expect(sfx.isMuted()).toBe(true);

    sfx.setMuted(false);
    expect(sfx.isMuted()).toBe(false);
  });

  it('gracefully no-ops when AudioContext is unavailable', () => {
    delete (globalThis as unknown as { AudioContext?: unknown }).AudioContext;
    delete (globalThis as unknown as { webkitAudioContext?: unknown })
      .webkitAudioContext;

    const sfx = new SoundFX();
    expect(() => {
      sfx.unlock();
      sfx.playClick();
      sfx.playBuild();
      sfx.playUpgrade();
      sfx.playCoin();
      sfx.playTip();
      sfx.playSettlement();
    }).not.toThrow();
  });

  it('lazily constructs AudioContext on unlock and resumes when suspended', () => {
    const mock = installMockAudioContext('suspended');
    const sfx = new SoundFX();

    expect(mock.ctor).not.toHaveBeenCalled();

    sfx.unlock();
    expect(mock.ctor).toHaveBeenCalledTimes(1);
    expect(mock.resume).toHaveBeenCalledTimes(1);

    // Subsequent unlock reuses the same AudioContext
    sfx.unlock();
    expect(mock.ctor).toHaveBeenCalledTimes(1);
  });

  it('does not schedule oscillators when muted', () => {
    const mock = installMockAudioContext('running');
    const sfx = new SoundFX();
    sfx.setMuted(true);

    sfx.playClick();
    sfx.playBuild();
    sfx.playUpgrade();
    sfx.playCoin();
    sfx.playTip();
    sfx.playSettlement();

    expect(mock.ctor).not.toHaveBeenCalled();
    expect(mock.oscillators).toHaveLength(0);
  });

  it('schedules oscillator and gain envelopes for each sound effect', () => {
    const mock = installMockAudioContext('running');
    const sfx = new SoundFX();

    sfx.playClick();
    expect(mock.oscillators).toHaveLength(1);
    expect(mock.gains).toHaveLength(1);
    expect(mock.oscillators[0].connect).toHaveBeenCalledWith(mock.gains[0]);
    expect(mock.gains[0].connect).toHaveBeenCalledWith(mock.destination);
    expect(mock.oscillators[0].start).toHaveBeenCalledTimes(1);
    expect(mock.oscillators[0].stop).toHaveBeenCalledTimes(1);

    sfx.playBuild();
    expect(mock.oscillators).toHaveLength(1 + 3);

    sfx.playUpgrade();
    expect(mock.oscillators).toHaveLength(1 + 3 + 4);

    sfx.playCoin();
    expect(mock.oscillators).toHaveLength(1 + 3 + 4 + 2);

    sfx.playTip();
    expect(mock.oscillators).toHaveLength(1 + 3 + 4 + 2 + 3);

    sfx.playSettlement();
    expect(mock.oscillators).toHaveLength(1 + 3 + 4 + 2 + 3 + 5);
  });

  it('survives throwing AudioContext constructor, throwing createOscillator, and rejected resume()', () => {
    // 1. Throwing AudioContext constructor
    (globalThis as unknown as { AudioContext?: unknown }).AudioContext = vi.fn(() => {
      throw new Error('NotAllowedError');
    });
    const sfxBadCtor = new SoundFX();
    expect(() => {
      sfxBadCtor.unlock();
      sfxBadCtor.playClick();
    }).not.toThrow();

    // 2. Rejected resume() and throwing createOscillator()
    const mock = installMockAudioContext('suspended');
    mock.resume.mockRejectedValue(new Error('AudioContext blocked'));
    mock.instance.createOscillator.mockImplementation(() => {
      throw new Error('InvalidStateError');
    });

    const sfxBrokenOps = new SoundFX();
    expect(() => {
      sfxBrokenOps.unlock();
      sfxBrokenOps.playClick();
      sfxBrokenOps.playSettlement();
    }).not.toThrow();
    expect(mock.resume).toHaveBeenCalled();
  });
});

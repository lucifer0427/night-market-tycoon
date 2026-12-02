import { describe, expect, it } from 'vitest';
import { GACHA_CATALOG, GACHA_PULL_COST, STARTING_GACHA_TOKENS } from '../src/data/gacha';
import { Economy } from '../src/game/Economy';
import { SaveManager } from '../src/game/SaveManager';

describe('Gacha & Mini-Game Economy', () => {
  it('starts with default gacha tokens and empty collection', () => {
    const economy = new Economy();
    const snap = economy.getSnapshot();
    expect(snap.gachaTokens).toBe(STARTING_GACHA_TOKENS);
    expect(snap.collectedGachaIds).toEqual([]);
  });

  it('awards coins and gacha tokens from mini-games', () => {
    const economy = new Economy();
    const before = economy.getSnapshot();
    economy.awardMiniGameReward(85, 2);
    const after = economy.getSnapshot();
    expect(after.coins).toBe(before.coins + 85);
    expect(after.gachaTokens).toBe(before.gachaTokens + 2);
  });

  it('pulls gacha when tokens are sufficient and rejects when insufficient', () => {
    const economy = new Economy();
    const firstPull = economy.pullGacha(() => 0.1);
    expect(firstPull.ok).toBe(true);
    if (firstPull.ok) {
      expect(firstPull.data.isNew).toBe(true);
      expect(GACHA_CATALOG.some((g) => g.id === firstPull.data.item.id)).toBe(true);
    }
    expect(economy.getSnapshot().gachaTokens).toBe(STARTING_GACHA_TOKENS - GACHA_PULL_COST);

    const secondPull = economy.pullGacha(() => 0.1);
    expect(secondPull.ok).toBe(false);
    if (!secondPull.ok) {
      expect(secondPull.reason).toBe('INSUFFICIENT_TOKENS');
    }
  });

  it('validates and preserves gacha state in SaveManager while staying backwards-compatible', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as Storage;

    const saveManager = new SaveManager(mockStorage);
    const economy = new Economy();
    economy.awardMiniGameReward(50, 4);
    economy.pullGacha(() => 0.2);

    const saved = economy.toSaveData();
    expect(saveManager.save(saved)).toBe(true);

    const loaded = saveManager.load();
    expect(loaded.gachaTokens).toBe(4);
    expect(loaded.collectedGachaIds?.length).toBe(1);

    // Backwards-compatible legacy save without gacha fields
    const legacy = {
      version: 1,
      savedAt: Date.now(),
      day: 2,
      coins: 500,
      popularity: 1.5,
      stalls: [],
      decorations: [],
      unlockedEncyclopedia: [],
      soundMuted: false,
      tutorialCompleted: true,
    };
    const validatedLegacy = saveManager.validateSaveData(legacy);
    expect(validatedLegacy).not.toBeNull();
    expect(validatedLegacy?.gachaTokens).toBe(STARTING_GACHA_TOKENS);
    expect(validatedLegacy?.collectedGachaIds).toEqual([]);
  });
});

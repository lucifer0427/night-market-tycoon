import { describe, expect, it } from 'vitest';
import {
  CLEANING_FEE_PER_STALL,
  DECORATION_CATALOG,
  DEFAULT_TIP_AMOUNT,
  MAX_POPULARITY,
  NIGHT_DURATION_SECONDS,
  RESCUE_COINS_BONUS,
  STALL_CATALOG,
  STARTING_COINS,
  STARTING_POPULARITY,
  findDecorationById,
  findStallById,
  getDecorationById,
  getEffectivePrepTime,
  getStallById,
  getTrafficMultiplier,
  getUnitPrice,
  getUnitProfit,
  getUpgradeCost,
} from '../src/data/stalls';
import { Economy } from '../src/game/Economy';
import { SAVE_STORAGE_KEY, SaveManager } from '../src/game/SaveManager';
import type {
  DecorationId,
  PricingStrategy,
  SaveData,
  StallId,
} from '../src/types/game';

class MemoryStorage implements Storage {
  private readonly store = new Map<string, string>();

  public get length(): number {
    return this.store.size;
  }

  public clear(): void {
    this.store.clear();
  }

  public getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  public key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  public removeItem(key: string): void {
    this.store.delete(key);
  }

  public setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

describe('Stall & Decoration Catalog (src/data/stalls.ts)', () => {
  it('defines exact costs and prices for all 6 stalls', () => {
    const expected: Record<StallId, { buildCost: number; unitCost: number; basePrice: number }> = {
      bubble_tea: { buildCost: 100, unitCost: 15, basePrice: 35 },
      fried_chicken: { buildCost: 180, unitCost: 25, basePrice: 55 },
      oyster_omelet: { buildCost: 260, unitCost: 35, basePrice: 70 },
      stinky_tofu: { buildCost: 340, unitCost: 30, basePrice: 65 },
      ring_toss: { buildCost: 220, unitCost: 10, basePrice: 40 },
      goldfish_scoop: { buildCost: 300, unitCost: 12, basePrice: 50 },
    };

    expect(STALL_CATALOG).toHaveLength(6);
    for (const [id, spec] of Object.entries(expected) as [
      StallId,
      { buildCost: number; unitCost: number; basePrice: number },
    ][]) {
      const def = getStallById(id);
      expect(def.buildCost).toBe(spec.buildCost);
      expect(def.unitCost).toBe(spec.unitCost);
      expect(def.basePrice).toBe(spec.basePrice);
      expect(def.prepTimeSeconds).toBeGreaterThanOrEqual(2.0);
      expect(def.prepTimeSeconds).toBeLessThanOrEqual(4.0);
      expect(def.encyclopedia.story.length).toBeGreaterThan(10);
      expect(def.encyclopedia.trivia.length).toBeGreaterThan(10);
    }
  });

  it('guarantees unitPrice > unitCost across all 6 stalls and all 3 pricing strategies', () => {
    const strategies: PricingStrategy[] = ['budget', 'standard', 'premium'];
    for (const stall of STALL_CATALOG) {
      for (const strategy of strategies) {
        const unitPrice = getUnitPrice(stall.id, strategy);
        const unitProfit = getUnitProfit(stall.id, strategy);
        expect(unitPrice).toBeGreaterThan(stall.unitCost);
        expect(unitProfit).toBe(unitPrice - stall.unitCost);
        expect(unitProfit).toBeGreaterThan(0);
      }
      expect(getTrafficMultiplier('budget')).toBeGreaterThan(getTrafficMultiplier('standard'));
      expect(getTrafficMultiplier('standard')).toBeGreaterThan(getTrafficMultiplier('premium'));
    }
  });

  it('defines 3 decorations and valid upgrade/prep-time helpers', () => {
    expect(DECORATION_CATALOG).toHaveLength(3);
    expect(getDecorationById('red_lanterns').cost).toBe(80);
    expect(getUpgradeCost('bubble_tea', 1)).toBe(80);
    expect(getUpgradeCost('bubble_tea', 2)).toBe(150);
    expect(getUpgradeCost('bubble_tea', 3)).toBeNull();
    expect(getEffectivePrepTime('bubble_tea', 1)).toBe(2.0);
    expect(getEffectivePrepTime('bubble_tea', 2)).toBeLessThan(2.0);
    expect(getEffectivePrepTime('bubble_tea', 3)).toBeLessThan(getEffectivePrepTime('bubble_tea', 2));
  });

  it('handles findStallById/findDecorationById and throws on unknown IDs in getStallById/getDecorationById', () => {
    expect(findStallById('bubble_tea')?.id).toBe('bubble_tea');
    expect(findStallById('non_existent' as StallId)).toBeUndefined();
    expect(findDecorationById('red_lanterns')?.id).toBe('red_lanterns');
    expect(findDecorationById('non_existent' as DecorationId)).toBeUndefined();

    expect(() => getStallById('non_existent' as StallId)).toThrow();
    expect(() => getDecorationById('non_existent' as DecorationId)).toThrow();
  });
});

describe('Economy State & Financial Logic (src/game/Economy.ts)', () => {
  it('initializes with expected starting state', () => {
    const economy = new Economy();
    const snap = economy.getSnapshot();

    expect(snap.day).toBe(1);
    expect(snap.phase).toBe('prep');
    expect(snap.coins).toBe(STARTING_COINS);
    expect(snap.popularity).toBe(STARTING_POPULARITY);
    expect(snap.timeRemainingSec).toBe(NIGHT_DURATION_SECONDS);
    expect(snap.stalls).toEqual([]);
    expect(snap.decorations).toEqual([]);
    expect(snap.unlockedEncyclopedia).toEqual([]);
    expect(snap.soundMuted).toBe(false);
    expect(snap.tutorialCompleted).toBe(false);
  });

  it('builds stalls, unlocks encyclopedia once, and enforces slot/coin/phase guards', () => {
    const economy = new Economy();

    const invalidSlotNeg = economy.buildStall(-1, 'bubble_tea');
    expect(invalidSlotNeg).toEqual({ ok: false, reason: 'INVALID_SLOT' });

    const invalidSlotHigh = economy.buildStall(8, 'bubble_tea');
    expect(invalidSlotHigh).toEqual({ ok: false, reason: 'INVALID_SLOT' });

    const tooExpensive = economy.buildStall(0, 'stinky_tofu');
    expect(tooExpensive).toEqual({ ok: false, reason: 'INSUFFICIENT_COINS' });

    const build1 = economy.buildStall(0, 'bubble_tea');
    expect(build1.ok).toBe(true);
    expect(economy.getSnapshot().coins).toBe(150);
    expect(economy.getSnapshot().unlockedEncyclopedia).toEqual(['bubble_tea']);
    expect(economy.getSnapshot().popularity).toBeGreaterThan(STARTING_POPULARITY);

    const occupied = economy.buildStall(0, 'bubble_tea');
    expect(occupied).toEqual({ ok: false, reason: 'SLOT_OCCUPIED' });

    const build2 = economy.buildStall(1, 'bubble_tea');
    expect(build2.ok).toBe(true);
    expect(economy.getSnapshot().coins).toBe(50);
    expect(economy.getSnapshot().unlockedEncyclopedia).toEqual(['bubble_tea']);

    economy.startNight();
    const wrongPhase = economy.buildStall(2, 'bubble_tea');
    expect(wrongPhase).toEqual({ ok: false, reason: 'INVALID_PHASE' });
  });

  it('calculates daily ledger netProfit accurately for positive, negative, and zero-stall nights', () => {
    // 1. Positive profit night
    const economy = new Economy();
    economy.buildStall(0, 'bubble_tea'); // 250 - 100 = 150
    economy.setPricingStrategy(0, 'premium'); // round(35 * 1.3) = 46, cost 15
    economy.startNight();

    const sale1 = economy.recordSale(0);
    expect(sale1).toEqual({ ok: true, data: { unitPrice: 46, unitCost: 15 } });
    const sale2 = economy.recordSale(0);
    expect(sale2).toEqual({ ok: true, data: { unitPrice: 46, unitCost: 15 } });
    const tip = economy.recordTip(0, 20);
    expect(tip).toEqual({ ok: true, data: { tipAmount: 20 } });

    const settle = economy.settleNight();
    expect(settle.ok).toBe(true);
    if (settle.ok) {
      expect(settle.data.totalRevenue).toBe(92);
      expect(settle.data.ingredientCost).toBe(30);
      expect(settle.data.bonusTips).toBe(20);
      expect(settle.data.cleaningFee).toBe(CLEANING_FEE_PER_STALL);
      expect(settle.data.netProfit).toBe(92 + 20 - 30 - CLEANING_FEE_PER_STALL);
      expect(settle.data.netProfit).toBe(72);
      expect(settle.data.totalSales).toBe(2);
      expect(settle.data.salesByStall.bubble_tea).toBe(2);
    }
    expect(economy.getSnapshot().coins).toBe(150 + 72);

    // 2. Negative profit night (0 sales with 2 stalls -> cleaningFee = 20)
    economy.nextDay();
    economy.buildStall(1, 'bubble_tea'); // 222 - 100 = 122
    economy.startNight();
    const negSettle = economy.settleNight();
    expect(negSettle.ok).toBe(true);
    if (negSettle.ok) {
      expect(negSettle.data.totalRevenue).toBe(0);
      expect(negSettle.data.ingredientCost).toBe(0);
      expect(negSettle.data.bonusTips).toBe(0);
      expect(negSettle.data.cleaningFee).toBe(20);
      expect(negSettle.data.netProfit).toBe(-20);
    }
    expect(economy.getSnapshot().coins).toBe(102);

    // 3. Zero-stall night -> cleaningFee === 0
    const emptyEconomy = new Economy();
    emptyEconomy.startNight();
    const emptySettle = emptyEconomy.settleNight();
    expect(emptySettle.ok).toBe(true);
    if (emptySettle.ok) {
      expect(emptySettle.data.cleaningFee).toBe(0);
      expect(emptySettle.data.netProfit).toBe(0);
    }
    expect(emptyEconomy.getSnapshot().coins).toBe(STARTING_COINS);
  });

  it('handles Lv.1 -> Lv.2 -> Lv.3 upgrades, MAX_LEVEL, and INSUFFICIENT_COINS', () => {
    const economy = new Economy();
    economy.buildStall(0, 'bubble_tea'); // coins = 150

    const upg2 = economy.upgradeStall(0); // cost 80 -> coins = 70
    expect(upg2.ok).toBe(true);
    if (upg2.ok) {
      expect(upg2.data.level).toBe(2);
    }
    expect(economy.getSnapshot().coins).toBe(70);

    // Lv2 -> Lv3 costs 150, only 70 coins left
    const insufficient = economy.upgradeStall(0);
    expect(insufficient).toEqual({ ok: false, reason: 'INSUFFICIENT_COINS' });

    // Earn enough coins to upgrade to Lv.3
    economy.startNight();
    for (let i = 0; i < 6; i++) {
      economy.recordSale(0); // +35 - 15 net = +20/sale
    }
    economy.settleNight(); // 70 + 6*35 - 6*15 - 10 = 180
    economy.nextDay();

    const upg3 = economy.upgradeStall(0); // cost 150 -> coins = 30
    expect(upg3.ok).toBe(true);
    if (upg3.ok) {
      expect(upg3.data.level).toBe(3);
    }

    const maxLevel = economy.upgradeStall(0);
    expect(maxLevel).toEqual({ ok: false, reason: 'MAX_LEVEL' });
  });

  it('handles decoration purchases, ALREADY_OWNED, and popularity boost', () => {
    const economy = new Economy();
    const initialPop = economy.getSnapshot().popularity;

    const buy1 = economy.buyDecoration('red_lanterns'); // cost 80 -> coins = 170
    expect(buy1).toEqual({ ok: true, data: 'red_lanterns' });
    expect(economy.getSnapshot().coins).toBe(170);
    expect(economy.getSnapshot().popularity).toBeGreaterThan(initialPop);

    const dup = economy.buyDecoration('red_lanterns');
    expect(dup).toEqual({ ok: false, reason: 'ALREADY_OWNED' });

    const tooExpensive = economy.buyDecoration('lucky_tree'); // cost 150, OK? Wait: 170 >= 150!
    expect(tooExpensive).toEqual({ ok: true, data: 'lucky_tree' });
    expect(economy.getSnapshot().coins).toBe(20);

    const insufficient = economy.buyDecoration('wooden_bench'); // cost 120 > 20
    expect(insufficient).toEqual({ ok: false, reason: 'INSUFFICIENT_COINS' });
  });

  it('triggers soft-lock rescue bonus on nextDay() when coins < 100 and stalls.length === 0', () => {
    const saveWithLowCoins: SaveData = {
      version: 1,
      savedAt: 1000,
      day: 2,
      coins: 40,
      popularity: 1.0,
      stalls: [],
      decorations: [],
      unlockedEncyclopedia: [],
      soundMuted: false,
      tutorialCompleted: true,
    };

    const economy = new Economy(saveWithLowCoins);
    economy.startNight();
    economy.settleNight();
    const next = economy.nextDay();

    expect(next).toEqual({ ok: true, data: { rescued: true } });
    expect(economy.getSnapshot().coins).toBe(40 + RESCUE_COINS_BONUS);
    expect(economy.getSnapshot().day).toBe(3);
  });

  it('rejects invalid slots (float, NaN, Infinity), unknown items, and out-of-phase actions', () => {
    const economy = new Economy();

    for (const badSlot of [1.5, Number.NaN, Number.POSITIVE_INFINITY, -1, 8]) {
      expect(economy.buildStall(badSlot, 'bubble_tea')).toEqual({
        ok: false,
        reason: 'INVALID_SLOT',
      });
      expect(economy.upgradeStall(badSlot)).toEqual({
        ok: false,
        reason: 'INVALID_SLOT',
      });
      expect(economy.setPricingStrategy(badSlot, 'standard')).toEqual({
        ok: false,
        reason: 'INVALID_SLOT',
      });
    }

    expect(economy.buildStall(0, 'unknown_stall' as StallId)).toEqual({
      ok: false,
      reason: 'UNKNOWN_ITEM',
    });
    expect(economy.buyDecoration('unknown_deco' as DecorationId)).toEqual({
      ok: false,
      reason: 'UNKNOWN_ITEM',
    });

    // Empty slot guards
    expect(economy.upgradeStall(0)).toEqual({ ok: false, reason: 'SLOT_EMPTY' });
    expect(economy.setPricingStrategy(0, 'budget')).toEqual({
      ok: false,
      reason: 'SLOT_EMPTY',
    });

    // Build out-of-order and verify slot sorting
    expect(economy.buildStall(5, 'bubble_tea').ok).toBe(true);
    expect(economy.buildStall(1, 'bubble_tea').ok).toBe(true);
    expect(economy.getSnapshot().stalls.map((s) => s.slotIndex)).toEqual([1, 5]);

    expect(economy.setPricingStrategy(1, 'bogus' as PricingStrategy)).toEqual({
      ok: false,
      reason: 'UNKNOWN_ITEM',
    });

    // Prep phase rejects open/summary actions
    expect(economy.recordSale(1)).toEqual({ ok: false, reason: 'INVALID_PHASE' });
    expect(economy.recordTip(1)).toEqual({ ok: false, reason: 'INVALID_PHASE' });
    expect(economy.settleNight()).toEqual({ ok: false, reason: 'INVALID_PHASE' });
    expect(economy.nextDay()).toEqual({ ok: false, reason: 'INVALID_PHASE' });

    // Open phase rejects prep/summary actions and invalid slots
    economy.startNight();
    expect(economy.startNight()).toEqual({ ok: false, reason: 'INVALID_PHASE' });
    expect(economy.buildStall(2, 'bubble_tea')).toEqual({
      ok: false,
      reason: 'INVALID_PHASE',
    });
    expect(economy.upgradeStall(1)).toEqual({ ok: false, reason: 'INVALID_PHASE' });
    expect(economy.setPricingStrategy(1, 'budget')).toEqual({
      ok: false,
      reason: 'INVALID_PHASE',
    });
    expect(economy.buyDecoration('red_lanterns')).toEqual({
      ok: false,
      reason: 'INVALID_PHASE',
    });
    expect(economy.nextDay()).toEqual({ ok: false, reason: 'INVALID_PHASE' });
    expect(economy.recordSale(Number.NaN)).toEqual({
      ok: false,
      reason: 'INVALID_SLOT',
    });
    expect(economy.recordSale(0)).toEqual({ ok: false, reason: 'SLOT_EMPTY' });
    expect(economy.recordTip(0)).toEqual({ ok: false, reason: 'SLOT_EMPTY' });

    // Summary phase rejects prep/open actions
    economy.settleNight();
    expect(economy.startNight()).toEqual({ ok: false, reason: 'INVALID_PHASE' });
    expect(economy.recordSale(1)).toEqual({ ok: false, reason: 'INVALID_PHASE' });
    expect(economy.recordTip(1)).toEqual({ ok: false, reason: 'INVALID_PHASE' });
    expect(economy.settleNight()).toEqual({ ok: false, reason: 'INVALID_PHASE' });
  });

  it('computes default tips + decoration bonuses, ignores invalid tip amounts, and clamps coins >= 0', () => {
    const economy = new Economy({
      version: 1,
      savedAt: 1000,
      day: 1,
      coins: 5,
      popularity: 1.0,
      stalls: [{ slotIndex: 0, stallId: 'bubble_tea', level: 1, pricingStrategy: 'standard' }],
      decorations: ['red_lanterns', 'wooden_bench'], // tipBonus = 2 + 3 = 5
      unlockedEncyclopedia: ['bubble_tea'],
      soundMuted: false,
      tutorialCompleted: true,
    });

    economy.startNight();
    // Default tip = 15 + 5 = 20
    expect(economy.recordTip(0)).toEqual({ ok: true, data: { tipAmount: DEFAULT_TIP_AMOUNT + 5 } });
    // Invalid tip amounts (NaN, negative, Infinity) fall back to default + decoration bonus
    expect(economy.recordTip(0, Number.NaN)).toEqual({
      ok: true,
      data: { tipAmount: DEFAULT_TIP_AMOUNT + 5 },
    });
    expect(economy.recordTip(0, -10)).toEqual({
      ok: true,
      data: { tipAmount: DEFAULT_TIP_AMOUNT + 5 },
    });
    expect(economy.recordTip(0, Number.POSITIVE_INFINITY)).toEqual({
      ok: true,
      data: { tipAmount: DEFAULT_TIP_AMOUNT + 5 },
    });

    // Separate test for coins floor clamp when deductions exceed coins
    const brokeWithStalls = new Economy({
      version: 1,
      savedAt: 1000,
      day: 1,
      coins: 3,
      popularity: 1.0,
      stalls: [
        { slotIndex: 0, stallId: 'bubble_tea', level: 1, pricingStrategy: 'standard' },
        { slotIndex: 1, stallId: 'bubble_tea', level: 1, pricingStrategy: 'standard' },
      ],
      decorations: [],
      unlockedEncyclopedia: ['bubble_tea'],
      soundMuted: false,
      tutorialCompleted: true,
    });
    brokeWithStalls.startNight();
    const res = brokeWithStalls.settleNight();
    expect(res.ok).toBe(true);
    expect(brokeWithStalls.getSnapshot().coins).toBe(0);
  });

  it('enforces rescue boundaries, popularity cap, and setTimeRemaining guards', () => {
    // coins === 99 with 0 stalls -> rescues
    const save99: SaveData = {
      version: 1,
      savedAt: 1000,
      day: 1,
      coins: 99,
      popularity: 1.0,
      stalls: [],
      decorations: [],
      unlockedEncyclopedia: [],
      soundMuted: false,
      tutorialCompleted: true,
    };
    const e99 = new Economy(save99);
    expect(e99.rescueIfSoftLocked()).toBe(true);
    expect(e99.getSnapshot().coins).toBe(99 + RESCUE_COINS_BONUS);

    // coins === 100 with 0 stalls -> does NOT rescue
    const e100 = new Economy({ ...save99, coins: 100 });
    expect(e100.rescueIfSoftLocked()).toBe(false);
    expect(e100.getSnapshot().coins).toBe(100);

    // coins === 0 with 1 stall -> does NOT rescue
    const eWithStall = new Economy({
      ...save99,
      coins: 0,
      stalls: [{ slotIndex: 0, stallId: 'bubble_tea', level: 1, pricingStrategy: 'standard' }],
    });
    expect(eWithStall.rescueIfSoftLocked()).toBe(false);
    expect(eWithStall.getSnapshot().coins).toBe(0);

    // Popularity capped at MAX_POPULARITY (5.0)
    const maxStalls = Array.from({ length: 8 }, (_, idx) => ({
      slotIndex: idx,
      stallId: 'stinky_tofu' as const,
      level: 3 as const,
      pricingStrategy: 'standard' as const,
    }));
    const eMaxPop = new Economy({
      ...save99,
      stalls: maxStalls,
      decorations: ['red_lanterns', 'wooden_bench', 'lucky_tree'],
    });
    expect(eMaxPop.getSnapshot().popularity).toBe(MAX_POPULARITY);

    // setTimeRemaining ignores NaN/Infinity and clamps negative to 0
    eMaxPop.setTimeRemaining(12.5);
    expect(eMaxPop.getSnapshot().timeRemainingSec).toBe(12.5);
    eMaxPop.setTimeRemaining(-5);
    expect(eMaxPop.getSnapshot().timeRemainingSec).toBe(0);
    eMaxPop.setTimeRemaining(Number.NaN);
    expect(eMaxPop.getSnapshot().timeRemainingSec).toBe(0);
    eMaxPop.setTimeRemaining(Number.POSITIVE_INFINITY);
    expect(eMaxPop.getSnapshot().timeRemainingSec).toBe(0);
  });
});

describe('SaveManager Persistence & Validation (src/game/SaveManager.ts)', () => {
  it('performs round-trip save and load with MemoryStorage', () => {
    const storage = new MemoryStorage();
    const saveManager = new SaveManager(storage);
    const economy = new Economy();

    economy.buildStall(2, 'fried_chicken');
    economy.buyDecoration('red_lanterns'); // 250 - 180 = 70 < 80 -> won't buy, let's build bubble_tea instead
    const economy2 = new Economy();
    economy2.buildStall(0, 'bubble_tea');
    economy2.buyDecoration('red_lanterns');
    economy2.setSoundMuted(true);
    economy2.setTutorialCompleted(true);

    const data = economy2.toSaveData();
    expect(saveManager.save(data)).toBe(true);

    const loaded = saveManager.load();
    expect(loaded).toEqual(data);
  });

  it('falls back to default SaveData on corrupted JSON or invalid schema', () => {
    const storage = new MemoryStorage();
    const saveManager = new SaveManager(storage);

    // Corrupted JSON
    storage.setItem(SAVE_STORAGE_KEY, '{not-valid-json');
    const fromCorrupt = saveManager.load();
    expect(fromCorrupt.coins).toBe(STARTING_COINS);
    expect(fromCorrupt.day).toBe(1);
    expect(fromCorrupt.stalls).toEqual([]);

    // Wrong version
    const badVersion = { ...saveManager.createDefaultSaveData(), version: 99 };
    expect(saveManager.validateSaveData(badVersion)).toBeNull();

    // NaN coins
    const nanCoins = { ...saveManager.createDefaultSaveData(), coins: Number.NaN };
    expect(saveManager.validateSaveData(nanCoins)).toBeNull();

    // Out-of-range slot
    const badSlot = {
      ...saveManager.createDefaultSaveData(),
      stalls: [{ slotIndex: 8, stallId: 'bubble_tea', level: 1, pricingStrategy: 'standard' }],
    };
    expect(saveManager.validateSaveData(badSlot)).toBeNull();

    // Duplicate slot
    const dupSlot = {
      ...saveManager.createDefaultSaveData(),
      stalls: [
        { slotIndex: 1, stallId: 'bubble_tea', level: 1, pricingStrategy: 'standard' },
        { slotIndex: 1, stallId: 'fried_chicken', level: 1, pricingStrategy: 'standard' },
      ],
    };
    expect(saveManager.validateSaveData(dupSlot)).toBeNull();

    // Invalid level
    const badLevel = {
      ...saveManager.createDefaultSaveData(),
      stalls: [{ slotIndex: 1, stallId: 'bubble_tea', level: 4, pricingStrategy: 'standard' }],
    };
    expect(saveManager.validateSaveData(badLevel)).toBeNull();
  });

  it('clears storage and returns default SaveData on reset()', () => {
    const storage = new MemoryStorage();
    const saveManager = new SaveManager(storage);
    const economy = new Economy();
    economy.buildStall(0, 'bubble_tea');
    saveManager.save(economy.toSaveData());
    expect(storage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();

    const resetData = saveManager.reset();
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(resetData.coins).toBe(STARTING_COINS);
    expect(resetData.stalls).toEqual([]);
  });

  it('rejects non-objects, invalid scalars/arrays, strips prototype pollution, and survives throwing Storage', () => {
    const saveManager = new SaveManager(new MemoryStorage());
    const base = saveManager.createDefaultSaveData();

    // Non-objects
    for (const nonObj of [null, undefined, 'str', 123, true, []]) {
      expect(saveManager.validateSaveData(nonObj)).toBeNull();
    }

    // Invalid scalars & arrays
    expect(saveManager.validateSaveData({ ...base, savedAt: -1 })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, day: 0 })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, day: 1.5 })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, coins: -1 })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, coins: Number.POSITIVE_INFINITY })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, popularity: 0.5 })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, popularity: 5.5 })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, soundMuted: 'true' })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, tutorialCompleted: 1 })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, stalls: 'not-array' })).toBeNull();
    expect(saveManager.validateSaveData({ ...base, decorations: ['bad_deco'] })).toBeNull();
    expect(
      saveManager.validateSaveData({
        ...base,
        decorations: ['red_lanterns', 'red_lanterns'],
      }),
    ).toBeNull();
    expect(
      saveManager.validateSaveData({ ...base, unlockedEncyclopedia: ['bad_stall'] }),
    ).toBeNull();

    // Prototype pollution stripping via JSON.parse
    const pollutedJson = JSON.stringify({
      ...base,
      extraMaliciousKey: 'ignored',
    }).replace(
      '^{',
      '{"__proto__":{"polluted":true},',
    );
    const parsed = JSON.parse(pollutedJson) as unknown;
    const validated = saveManager.validateSaveData(parsed);
    expect(validated).not.toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(validated, 'extraMaliciousKey')).toBe(false);

    // Throwing Storage
    const throwingStorage: Storage = {
      length: 0,
      clear: () => {
        throw new Error('storage error');
      },
      getItem: () => {
        throw new Error('storage error');
      },
      key: () => null,
      removeItem: () => {
        throw new Error('storage error');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const resilientManager = new SaveManager(throwingStorage);
    expect(resilientManager.save(base)).toBe(false);
    expect(resilientManager.load().coins).toBe(STARTING_COINS);
    expect(() => resilientManager.reset()).not.toThrow();
    expect(resilientManager.reset().coins).toBe(STARTING_COINS);
  });
});

import { describe, expect, it, vi } from 'vitest';
import {
  CLEANING_FEE_PER_STALL,
  DEFAULT_TIP_AMOUNT,
  NIGHT_DURATION_SECONDS,
  RESCUE_COINS_BONUS,
  STARTING_COINS,
  getDecorationById,
  getStallById,
  getUnitPrice,
  getUpgradeCost,
} from '../src/data/stalls';
import { Economy } from '../src/game/Economy';
import {
  GameEngine,
  type IHUD,
  type IModals,
  type IWorldScene,
} from '../src/game/GameEngine';
import { SaveManager } from '../src/game/SaveManager';
import type {
  DailyLedger,
  ISoundFX,
  SaveData,
  WorldSceneCallbacks,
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

function createTestHarness(initialSave?: SaveData) {
  const storage = new MemoryStorage();
  const saveManager = new SaveManager(storage);
  if (initialSave) {
    saveManager.save(initialSave);
  }
  const economy = new Economy(initialSave);

  let worldCallbacks: WorldSceneCallbacks | null = null;
  let customerSeq = 0;

  const world: IWorldScene = {
    setCallbacks: vi.fn((cb: WorldSceneCallbacks) => {
      worldCallbacks = cb;
    }),
    setPhase: vi.fn(),
    syncStalls: vi.fn(),
    syncDecorations: vi.fn(),
    setSelectedSlot: vi.fn(),
    showTipIcon: vi.fn(),
    hideTipIcon: vi.fn(),
    spawnCustomer: vi.fn((_targetSlotIndex: number | null) => `cust-${++customerSeq}`),
    moveCustomerToQueue: vi.fn(),
    triggerCustomerHappy: vi.fn(),
    despawnCustomer: vi.fn(),
    update: vi.fn(),
    dispose: vi.fn(),
  };

  const hud: IHUD = {
    render: vi.fn(),
    openSlotDrawer: vi.fn(),
    openDecoDrawer: vi.fn(),
    closeDrawer: vi.fn(),
    showToast: vi.fn(),
  };

  const modals: IModals = {
    showSummary: vi.fn(),
    showEncyclopedia: vi.fn(),
    showTutorial: vi.fn(),
  };

  const soundFX: ISoundFX = {
    unlock: vi.fn(),
    setMuted: vi.fn(),
    isMuted: vi.fn(() => economy.getSnapshot().soundMuted),
    playClick: vi.fn(),
    playBuild: vi.fn(),
    playUpgrade: vi.fn(),
    playCoin: vi.fn(),
    playTip: vi.fn(),
    playSettlement: vi.fn(),
  };

  const engine = new GameEngine({
    economy,
    saveManager,
    world,
    soundFX,
    hud,
    modals,
  });

  return {
    storage,
    saveManager,
    economy,
    world,
    hud,
    modals,
    soundFX,
    engine,
    actions: engine.getUIActions(),
    getWorldCallbacks: () => {
      if (!worldCallbacks) {
        throw new Error('World callbacks were not registered');
      }
      return worldCallbacks;
    },
  };
}

describe('GameEngine Integration (src/game/GameEngine.ts)', () => {
  it('enforces 0-stall guard on startNight() with toast and stays in prep', () => {
    const { engine, hud, world } = createTestHarness();

    engine.startNight();

    expect(hud.showToast).toHaveBeenCalledWith('請先蓋至少一個攤位喔！');
    expect(engine.getSnapshot().phase).toBe('prep');
    expect(world.setPhase).toHaveBeenCalledTimes(1);
    expect(world.setPhase).toHaveBeenLastCalledWith('prep');
  });

  it('runs a full day/night cycle: buildStall -> startNight -> tick -> sales -> settleNight -> showSummary', () => {
    const { actions, engine, world, modals, soundFX, saveManager } = createTestHarness();

    actions.onBuildStall(0, 'bubble_tea');
    expect(engine.getSnapshot().stalls).toHaveLength(1);
    expect(engine.getSnapshot().coins).toBe(STARTING_COINS - getStallById('bubble_tea').buildCost);
    expect(soundFX.playBuild).toHaveBeenCalledTimes(1);

    engine.startNight();
    expect(engine.getSnapshot().phase).toBe('open');
    expect(world.setPhase).toHaveBeenLastCalledWith('open');

    // Advance 45s in 0.1s increments
    const totalTicks = Math.round(NIGHT_DURATION_SECONDS / 0.1);
    for (let i = 0; i < totalTicks; i++) {
      engine.tick(0.1);
    }

    expect(world.spawnCustomer).toHaveBeenCalled();
    expect(world.moveCustomerToQueue).toHaveBeenCalled();
    expect(world.triggerCustomerHappy).toHaveBeenCalled();
    expect(soundFX.playCoin).toHaveBeenCalled();

    const snap = engine.getSnapshot();
    expect(snap.phase).toBe('summary');
    expect(snap.timeRemainingSec).toBe(0);
    expect(world.setPhase).toHaveBeenLastCalledWith('summary');
    expect(soundFX.playSettlement).toHaveBeenCalledTimes(1);

    expect(modals.showSummary).toHaveBeenCalledTimes(1);
    const [summaryLedger, summaryPop] = vi.mocked(modals.showSummary).mock.calls[0] as [
      DailyLedger,
      number,
    ];

    expect(summaryLedger.totalSales).toBeGreaterThan(0);
    expect(summaryLedger.salesByStall.bubble_tea).toBe(summaryLedger.totalSales);
    expect(summaryLedger.totalRevenue).toBe(
      summaryLedger.totalSales * getUnitPrice('bubble_tea', 'standard'),
    );
    expect(summaryLedger.ingredientCost).toBe(
      summaryLedger.totalSales * getStallById('bubble_tea').unitCost,
    );
    expect(summaryLedger.cleaningFee).toBe(CLEANING_FEE_PER_STALL);
    expect(summaryLedger.netProfit).toBe(
      summaryLedger.totalRevenue +
        summaryLedger.bonusTips -
        summaryLedger.ingredientCost -
        summaryLedger.cleaningFee,
    );
    expect(summaryPop).toBe(snap.popularity);

    // Settlement also persists to SaveManager
    const saved = saveManager.load();
    expect(saved.coins).toBe(snap.coins);
    expect(saved.stalls).toEqual(snap.stalls);
  });

  it('handles tip spawning, clicking, bonusTips increase, and prevents double-award on second click', () => {
    const { actions, engine, world, soundFX, hud, getWorldCallbacks } = createTestHarness();

    actions.onBuildStall(2, 'bubble_tea');
    engine.startNight();

    // Advance until showTipIcon fires (TIP_INITIAL_DELAY_SEC is 4.0s)
    let tipSlot: number | null = null;
    for (let i = 0; i < 60; i++) {
      engine.tick(0.1);
      const calls = vi.mocked(world.showTipIcon).mock.calls;
      if (calls.length > 0) {
        tipSlot = calls[0][0];
        break;
      }
    }

    expect(tipSlot).toBe(2);
    const callbacks = getWorldCallbacks();

    const coinsBefore = engine.getSnapshot().coins;
    const tipsBefore = engine.getSnapshot().currentLedger.bonusTips;

    callbacks.onTipClicked(2);

    expect(engine.getSnapshot().currentLedger.bonusTips).toBe(tipsBefore + DEFAULT_TIP_AMOUNT);
    expect(engine.getSnapshot().coins).toBe(coinsBefore + DEFAULT_TIP_AMOUNT);
    expect(soundFX.playTip).toHaveBeenCalledTimes(1);
    expect(world.hideTipIcon).toHaveBeenCalledWith(2);
    expect(hud.showToast).toHaveBeenCalledWith(
      `✨ 熱情招呼！獲得小費 +$${DEFAULT_TIP_AMOUNT}！`,
    );

    // Second click on the same slot must not double-award
    callbacks.onTipClicked(2);
    expect(engine.getSnapshot().currentLedger.bonusTips).toBe(tipsBefore + DEFAULT_TIP_AMOUNT);
    expect(engine.getSnapshot().coins).toBe(coinsBefore + DEFAULT_TIP_AMOUNT);
    expect(soundFX.playTip).toHaveBeenCalledTimes(1);
  });

  it('clamps tick(dt) to MAX_TICK_DT (0.1s) and ignores negative/NaN dt', () => {
    const { actions, engine, world } = createTestHarness();

    actions.onBuildStall(0, 'bubble_tea');
    engine.startNight();
    expect(engine.getSnapshot().timeRemainingSec).toBe(NIGHT_DURATION_SECONDS);

    engine.tick(5.0);
    expect(engine.getSnapshot().timeRemainingSec).toBeCloseTo(NIGHT_DURATION_SECONDS - 0.1, 5);
    expect(world.update).toHaveBeenLastCalledWith(0.1);

    engine.tick(-2.0);
    expect(engine.getSnapshot().timeRemainingSec).toBeCloseTo(NIGHT_DURATION_SECONDS - 0.1, 5);
    expect(world.update).toHaveBeenLastCalledWith(0);

    engine.tick(Number.NaN);
    expect(engine.getSnapshot().timeRemainingSec).toBeCloseTo(NIGHT_DURATION_SECONDS - 0.1, 5);
    expect(world.update).toHaveBeenLastCalledWith(0);
  });

  it('supports upgradeStall, setPricing, buyDecoration, toggleMute, completeTutorial, nextDay, rescue check, and resetSave persistence', () => {
    const { actions, engine, saveManager, world, hud, soundFX } = createTestHarness();

    // Build bubble_tea (cost 100 -> 150 left)
    actions.onBuildStall(0, 'bubble_tea');
    expect(saveManager.load().stalls).toHaveLength(1);

    // Upgrade bubble_tea Lv1 -> Lv2 (cost 80 -> 70 left)
    actions.onUpgradeStall(0);
    expect(engine.getSnapshot().stalls[0].level).toBe(2);
    expect(engine.getSnapshot().coins).toBe(
      STARTING_COINS -
        getStallById('bubble_tea').buildCost -
        (getUpgradeCost('bubble_tea', 1) ?? 0),
    );
    expect(soundFX.playUpgrade).toHaveBeenCalledTimes(1);
    expect(saveManager.load().stalls[0].level).toBe(2);

    // Set pricing strategy
    actions.onSetPricing(0, 'premium');
    expect(engine.getSnapshot().stalls[0].pricingStrategy).toBe('premium');
    expect(saveManager.load().stalls[0].pricingStrategy).toBe('premium');

    // Toggle mute & complete tutorial
    actions.onToggleMute();
    expect(engine.getSnapshot().soundMuted).toBe(true);
    expect(soundFX.setMuted).toHaveBeenLastCalledWith(true);
    expect(saveManager.load().soundMuted).toBe(true);

    actions.onCompleteTutorial();
    expect(engine.getSnapshot().tutorialCompleted).toBe(true);
    expect(saveManager.load().tutorialCompleted).toBe(true);

    // Run night & earn enough coins to buy a decoration
    engine.startNight();
    for (let i = 0; i < 450; i++) {
      engine.tick(0.1);
    }
    expect(engine.getSnapshot().phase).toBe('summary');

    // Normal nextDay()
    actions.onNextDay();
    expect(engine.getSnapshot().day).toBe(2);
    expect(engine.getSnapshot().phase).toBe('prep');
    expect(world.setPhase).toHaveBeenLastCalledWith('prep');
    expect(saveManager.load().day).toBe(2);

    // Buy decoration (red_lanterns costs 80)
    const coinsBeforeDeco = engine.getSnapshot().coins;
    expect(coinsBeforeDeco).toBeGreaterThanOrEqual(getDecorationById('red_lanterns').cost);
    actions.onBuyDecoration('red_lanterns');
    expect(engine.getSnapshot().decorations).toContain('red_lanterns');
    expect(engine.getSnapshot().coins).toBe(
      coinsBeforeDeco - getDecorationById('red_lanterns').cost,
    );
    expect(world.syncDecorations).toHaveBeenLastCalledWith(['red_lanterns']);
    expect(saveManager.load().decorations).toEqual(['red_lanterns']);

    // Reset save clears persisted progress back to defaults
    actions.onResetSave();
    const resetSnap = engine.getSnapshot();
    expect(resetSnap.day).toBe(1);
    expect(resetSnap.coins).toBe(STARTING_COINS);
    expect(resetSnap.stalls).toEqual([]);
    expect(resetSnap.decorations).toEqual([]);
    expect(resetSnap.soundMuted).toBe(false);
    expect(resetSnap.tutorialCompleted).toBe(false);
    expect(hud.showToast).toHaveBeenLastCalledWith('存檔已重設，歡迎重新開始！');
    expect(saveManager.load().stalls).toEqual([]);
    expect(saveManager.load().coins).toBe(STARTING_COINS);

    // $100 rescue check on nextDay() when coins < 100 and 0 stalls
    const lowCoinSave: SaveData = {
      version: 1,
      savedAt: 1000,
      day: 3,
      coins: 40,
      popularity: 1.0,
      stalls: [],
      decorations: [],
      unlockedEncyclopedia: [],
      soundMuted: false,
      tutorialCompleted: true,
    };
    const rescueHarness = createTestHarness(lowCoinSave);
    rescueHarness.economy.startNight();
    rescueHarness.economy.settleNight();
    rescueHarness.actions.onNextDay();

    expect(rescueHarness.engine.getSnapshot().day).toBe(4);
    expect(rescueHarness.engine.getSnapshot().coins).toBe(40 + RESCUE_COINS_BONUS);
    expect(rescueHarness.hud.showToast).toHaveBeenCalledWith(
      '🎁 夜市協會補助了 $100 創業金，繼續加油吧！',
    );
    expect(rescueHarness.saveManager.load().coins).toBe(40 + RESCUE_COINS_BONUS);
  });

  it('rescues soft-locked player on startNight() when coins < 100 and 0 stalls', () => {
    const lowCoinSave: SaveData = {
      version: 1,
      savedAt: 1000,
      day: 2,
      coins: 50,
      popularity: 1.0,
      stalls: [],
      decorations: [],
      unlockedEncyclopedia: [],
      soundMuted: false,
      tutorialCompleted: true,
    };
    const { engine, hud, saveManager } = createTestHarness(lowCoinSave);

    engine.startNight();

    expect(engine.getSnapshot().phase).toBe('prep');
    expect(engine.getSnapshot().coins).toBe(50 + RESCUE_COINS_BONUS);
    expect(hud.showToast).toHaveBeenCalledWith('市政府補助夜市創業金 $100！');
    expect(saveManager.load().coins).toBe(50 + RESCUE_COINS_BONUS);
  });

  it('enforces out-of-phase guards, Infinity/-Infinity dt, and shouldRender=false', () => {
    const { actions, engine, world } = createTestHarness();
    actions.onBuildStall(0, 'bubble_tea');

    // settleNight & nextDay no-op in prep
    engine.settleNight();
    expect(engine.getSnapshot().phase).toBe('prep');
    engine.nextDay();
    expect(engine.getSnapshot().phase).toBe('prep');

    // startNight & tick with Infinity/-Infinity and shouldRender=false
    engine.startNight();
    engine.startNight(); // no-op in open
    expect(engine.getSnapshot().phase).toBe('open');

    engine.tick(Number.POSITIVE_INFINITY, false);
    expect(engine.getSnapshot().timeRemainingSec).toBe(NIGHT_DURATION_SECONDS);
    expect(world.update).toHaveBeenLastCalledWith(0, false);

    engine.tick(Number.NEGATIVE_INFINITY, false);
    expect(engine.getSnapshot().timeRemainingSec).toBe(NIGHT_DURATION_SECONDS);
    expect(world.update).toHaveBeenLastCalledWith(0, false);

    engine.tick(0.05, false);
    expect(engine.getSnapshot().timeRemainingSec).toBeCloseTo(NIGHT_DURATION_SECONDS - 0.05, 5);
    expect(world.update).toHaveBeenLastCalledWith(0.05, false);
  });

  it('expires unclaimed tip after 6.5s and closes drawer on settleNight()', () => {
    const { actions, engine, world, hud, getWorldCallbacks } = createTestHarness();
    actions.onBuildStall(0, 'bubble_tea');
    engine.startNight();

    // Advance until tip icon appears (at ~4.0s)
    let tipShown = false;
    for (let i = 0; i < 60; i++) {
      engine.tick(0.1);
      if (vi.mocked(world.showTipIcon).mock.calls.length > 0) {
        tipShown = true;
        break;
      }
    }
    expect(tipShown).toBe(true);

    // Advance 6.6s without clicking -> tip expires and hideTipIcon is called
    for (let i = 0; i < 66; i++) {
      engine.tick(0.1);
    }
    expect(world.hideTipIcon).toHaveBeenCalledWith(0);

    // Clicking expired tip awards nothing
    const coinsBefore = engine.getSnapshot().coins;
    getWorldCallbacks().onTipClicked(0);
    expect(engine.getSnapshot().coins).toBe(coinsBefore);

    // Settle night closes open drawer
    vi.mocked(hud.closeDrawer).mockClear();
    engine.settleNight();
    expect(hud.closeDrawer).toHaveBeenCalledTimes(1);
  });

  it('cleans up active customers/tips on mid-night resetSave()', () => {
    const { actions, engine, world, hud } = createTestHarness();
    actions.onBuildStall(0, 'bubble_tea');
    engine.startNight();

    // Advance 4.5s so at least 1 customer & 1 tip exist
    for (let i = 0; i < 45; i++) {
      engine.tick(0.1);
    }
    expect(vi.mocked(world.spawnCustomer).mock.calls.length).toBeGreaterThan(0);

    vi.mocked(world.despawnCustomer).mockClear();
    vi.mocked(world.hideTipIcon).mockClear();

    actions.onResetSave();
    expect(engine.getSnapshot().phase).toBe('prep');
    expect(world.despawnCustomer).toHaveBeenCalled();
    expect(world.hideTipIcon).toHaveBeenCalledWith(0);
    expect(hud.closeDrawer).toHaveBeenCalled();
    expect(world.setSelectedSlot).toHaveBeenLastCalledWith(null);
  });

  it('shows insufficient-coins toasts and wires openEncyclopedia, openTutorial, openDecoDrawer, and onSlotSelected', () => {
    const { actions, engine, hud, modals, world, soundFX, getWorldCallbacks } =
      createTestHarness();

    // Insufficient coins on buildStall, upgradeStall, buyDecoration
    actions.onBuildStall(0, 'stinky_tofu'); // costs 340 > 250
    expect(hud.showToast).toHaveBeenCalledWith('金幣不足喔！');

    actions.onBuildStall(0, 'bubble_tea'); // 250 - 100 = 150
    actions.onBuildStall(1, 'bubble_tea'); // 150 - 100 = 50
    vi.mocked(hud.showToast).mockClear();
    actions.onUpgradeStall(0); // costs 80 > 50
    expect(hud.showToast).toHaveBeenCalledWith('金幣不足喔！');

    vi.mocked(hud.showToast).mockClear();
    actions.onBuyDecoration('red_lanterns'); // costs 80 > 50
    expect(hud.showToast).toHaveBeenCalledWith('金幣不足喔！');

    // UI navigation helpers
    engine.openEncyclopedia();
    expect(soundFX.playClick).toHaveBeenCalled();
    expect(modals.showEncyclopedia).toHaveBeenCalledWith(['bubble_tea'], []);

    engine.openTutorial();
    expect(modals.showTutorial).toHaveBeenCalledTimes(1);

    engine.openDecoDrawer();
    expect(world.setSelectedSlot).toHaveBeenLastCalledWith(null);
    expect(hud.openDecoDrawer).toHaveBeenCalledTimes(1);

    getWorldCallbacks().onSlotSelected(3);
    expect(world.setSelectedSlot).toHaveBeenLastCalledWith(3);
    expect(hud.openSlotDrawer).toHaveBeenCalledWith(3, engine.getSnapshot());
  });

  it('emits LiveTelemetry with market logs, stall telemetry, and lighting mode toggles', () => {
    const { actions, hud, world } = createTestHarness();
    world.setLightingMode = vi.fn();

    actions.onBuildStall(0, 'bubble_tea');
    actions.onToggleLighting?.();

    expect(world.setLightingMode).toHaveBeenCalledWith('dusk');

    const renderMock = vi.mocked(hud.render);
    const lastCall = renderMock.mock.calls[renderMock.mock.calls.length - 1];
    const telemetry = lastCall?.[1];

    expect(telemetry).toBeDefined();
    expect(telemetry?.lightingMode).toBe('dusk');
    expect(telemetry?.simulatedClock).toBe('17:45:00');
    expect(telemetry?.stallTelemetry[0]).toEqual({
      slotIndex: 0,
      queueCount: 0,
      status: 'idle',
    });
    expect(telemetry?.logs.some((l) => l.type === 'build')).toBe(true);
  });
});

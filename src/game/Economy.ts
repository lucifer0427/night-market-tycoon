import {
  GACHA_CATALOG,
  GACHA_PULL_COST,
  STARTING_GACHA_TOKENS,
  findGachaById,
  type GachaItemDef,
} from '../data/gacha';
import {
  CLEANING_FEE_PER_STALL,
  DEFAULT_TIP_AMOUNT,
  MAX_POPULARITY,
  MIN_POPULARITY,
  NIGHT_DURATION_SECONDS,
  RESCUE_COINS_BONUS,
  RESCUE_COINS_THRESHOLD,
  STARTING_COINS,
  STARTING_POPULARITY,
  TOTAL_SLOTS,
  VALID_PRICING_STRATEGIES,
  createEmptySalesByStall,
  findDecorationById,
  findStallById,
  getDecorationById,
  getStallById,
  getUnitPrice,
  getUpgradeCost,
} from '../data/stalls';
import type {
  ActionResult,
  DailyLedger,
  DecorationId,
  EconomySnapshot,
  GamePhase,
  PlacedStall,
  PricingStrategy,
  SaveData,
  StallId,
  StallLevel,
} from '../types/game';

export class Economy {
  private day: number = 1;
  private phase: GamePhase = 'prep';
  private coins: number = STARTING_COINS;
  private gachaTokens: number = STARTING_GACHA_TOKENS;
  private popularity: number = STARTING_POPULARITY;
  private timeRemainingSec: number = NIGHT_DURATION_SECONDS;
  private stalls: PlacedStall[] = [];
  private decorations: DecorationId[] = [];
  private unlockedEncyclopedia: StallId[] = [];
  private collectedGachaIds: string[] = [];
  private currentLedger: DailyLedger = this.createEmptyLedger(1);
  private soundMuted: boolean = false;
  private tutorialCompleted: boolean = false;

  constructor(initialSave?: SaveData) {
    if (initialSave) {
      this.loadFromSave(initialSave);
    }
  }

  public buildStall(slotIndex: number, stallId: StallId): ActionResult<PlacedStall> {
    if (this.phase !== 'prep') {
      return { ok: false, reason: 'INVALID_PHASE' };
    }
    if (!this.isValidSlot(slotIndex)) {
      return { ok: false, reason: 'INVALID_SLOT' };
    }
    if (this.findStallAtSlot(slotIndex)) {
      return { ok: false, reason: 'SLOT_OCCUPIED' };
    }
    const def = findStallById(stallId);
    if (!def) {
      return { ok: false, reason: 'UNKNOWN_ITEM' };
    }
    if (this.coins < def.buildCost) {
      return { ok: false, reason: 'INSUFFICIENT_COINS' };
    }

    this.coins -= def.buildCost;
    const placed: PlacedStall = {
      slotIndex,
      stallId: def.id,
      level: 1,
      pricingStrategy: 'standard',
    };
    this.stalls.push(placed);
    this.stalls.sort((a, b) => a.slotIndex - b.slotIndex);

    if (!this.unlockedEncyclopedia.includes(def.id)) {
      this.unlockedEncyclopedia.push(def.id);
    }

    this.recalculatePopularity();
    return { ok: true, data: { ...placed } };
  }

  public upgradeStall(slotIndex: number): ActionResult<PlacedStall> {
    if (this.phase !== 'prep') {
      return { ok: false, reason: 'INVALID_PHASE' };
    }
    if (!this.isValidSlot(slotIndex)) {
      return { ok: false, reason: 'INVALID_SLOT' };
    }
    const stall = this.findStallAtSlot(slotIndex);
    if (!stall) {
      return { ok: false, reason: 'SLOT_EMPTY' };
    }
    const upgradeCost = getUpgradeCost(stall.stallId, stall.level);
    if (upgradeCost === null) {
      return { ok: false, reason: 'MAX_LEVEL' };
    }
    if (this.coins < upgradeCost) {
      return { ok: false, reason: 'INSUFFICIENT_COINS' };
    }

    this.coins -= upgradeCost;
    stall.level = (stall.level + 1) as StallLevel;
    this.recalculatePopularity();
    return { ok: true, data: { ...stall } };
  }

  public setPricingStrategy(
    slotIndex: number,
    strategy: PricingStrategy,
  ): ActionResult<PlacedStall> {
    if (this.phase !== 'prep') {
      return { ok: false, reason: 'INVALID_PHASE' };
    }
    if (!this.isValidSlot(slotIndex)) {
      return { ok: false, reason: 'INVALID_SLOT' };
    }
    const stall = this.findStallAtSlot(slotIndex);
    if (!stall) {
      return { ok: false, reason: 'SLOT_EMPTY' };
    }
    if (!VALID_PRICING_STRATEGIES.has(strategy)) {
      return { ok: false, reason: 'UNKNOWN_ITEM' };
    }

    stall.pricingStrategy = strategy;
    return { ok: true, data: { ...stall } };
  }

  public buyDecoration(decoId: DecorationId): ActionResult<DecorationId> {
    if (this.phase !== 'prep') {
      return { ok: false, reason: 'INVALID_PHASE' };
    }
    const deco = findDecorationById(decoId);
    if (!deco) {
      return { ok: false, reason: 'UNKNOWN_ITEM' };
    }
    if (this.decorations.includes(deco.id)) {
      return { ok: false, reason: 'ALREADY_OWNED' };
    }
    if (this.coins < deco.cost) {
      return { ok: false, reason: 'INSUFFICIENT_COINS' };
    }

    this.coins -= deco.cost;
    this.decorations.push(deco.id);
    this.recalculatePopularity();
    return { ok: true, data: deco.id };
  }

  public startNight(): ActionResult<void> {
    if (this.phase !== 'prep') {
      return { ok: false, reason: 'INVALID_PHASE' };
    }
    this.phase = 'open';
    this.timeRemainingSec = NIGHT_DURATION_SECONDS;
    this.currentLedger = this.createEmptyLedger(this.day);
    return { ok: true, data: undefined };
  }

  public recordSale(
    slotIndex: number,
  ): ActionResult<{ unitPrice: number; unitCost: number }> {
    if (this.phase !== 'open') {
      return { ok: false, reason: 'INVALID_PHASE' };
    }
    if (!this.isValidSlot(slotIndex)) {
      return { ok: false, reason: 'INVALID_SLOT' };
    }
    const stall = this.findStallAtSlot(slotIndex);
    if (!stall) {
      return { ok: false, reason: 'SLOT_EMPTY' };
    }

    const def = getStallById(stall.stallId);
    const unitPrice = getUnitPrice(stall.stallId, stall.pricingStrategy);
    const unitCost = def.unitCost;

    this.coins += unitPrice;
    this.currentLedger.totalRevenue += unitPrice;
    this.currentLedger.ingredientCost += unitCost;
    this.currentLedger.totalSales += 1;
    this.currentLedger.salesByStall[stall.stallId] += 1;
    this.updateCurrentNetProfit();

    return { ok: true, data: { unitPrice, unitCost } };
  }

  public recordTip(
    slotIndex: number,
    amount?: number,
  ): ActionResult<{ tipAmount: number }> {
    if (this.phase !== 'open') {
      return { ok: false, reason: 'INVALID_PHASE' };
    }
    if (!this.isValidSlot(slotIndex)) {
      return { ok: false, reason: 'INVALID_SLOT' };
    }
    const stall = this.findStallAtSlot(slotIndex);
    if (!stall) {
      return { ok: false, reason: 'SLOT_EMPTY' };
    }

    const tipBonus = this.decorations.reduce(
      (sum, id) => sum + getDecorationById(id).tipBonus,
      0,
    );
    const tipAmount =
      amount !== undefined && Number.isFinite(amount) && amount >= 0
        ? Math.round(amount)
        : DEFAULT_TIP_AMOUNT + tipBonus;

    this.coins += tipAmount;
    this.currentLedger.bonusTips += tipAmount;
    this.updateCurrentNetProfit();

    return { ok: true, data: { tipAmount } };
  }

  public settleNight(): ActionResult<DailyLedger> {
    if (this.phase !== 'open') {
      return { ok: false, reason: 'INVALID_PHASE' };
    }

    const cleaningFee = this.stalls.length * CLEANING_FEE_PER_STALL;
    this.currentLedger.cleaningFee = cleaningFee;
    this.updateCurrentNetProfit();

    const deductions = this.currentLedger.ingredientCost + cleaningFee;
    this.coins = Math.max(0, this.coins - deductions);
    this.phase = 'summary';
    this.timeRemainingSec = 0;

    return {
      ok: true,
      data: {
        ...this.currentLedger,
        salesByStall: { ...this.currentLedger.salesByStall },
      },
    };
  }

  public nextDay(): ActionResult<{ rescued: boolean }> {
    if (this.phase !== 'summary') {
      return { ok: false, reason: 'INVALID_PHASE' };
    }

    this.day += 1;
    this.phase = 'prep';
    this.timeRemainingSec = NIGHT_DURATION_SECONDS;
    this.currentLedger = this.createEmptyLedger(this.day);

    const rescued = this.rescueIfSoftLocked();

    return { ok: true, data: { rescued } };
  }

  public rescueIfSoftLocked(): boolean {
    if (this.coins < RESCUE_COINS_THRESHOLD && this.stalls.length === 0) {
      this.coins += RESCUE_COINS_BONUS;
      return true;
    }
    return false;
  }

  public setTimeRemaining(sec: number): void {
    if (Number.isFinite(sec)) {
      this.timeRemainingSec = Math.max(0, sec);
    }
  }

  public setSoundMuted(muted: boolean): void {
    this.soundMuted = muted;
  }

  public setTutorialCompleted(done: boolean): void {
    this.tutorialCompleted = done;
  }

  public awardMiniGameReward(coinsEarned: number, tokensEarned: number): void {
    const safeCoins = Math.max(0, Math.round(coinsEarned));
    const safeTokens = Math.max(0, Math.round(tokensEarned));
    this.coins += safeCoins;
    this.gachaTokens += safeTokens;
    if (this.phase === 'open' && safeCoins > 0) {
      this.currentLedger.bonusTips += safeCoins;
      this.updateCurrentNetProfit();
    }
  }

  public pullGacha(
    rng: () => number = Math.random,
  ): ActionResult<{ item: GachaItemDef; isNew: boolean }> {
    if (this.gachaTokens < GACHA_PULL_COST) {
      return { ok: false, reason: 'INSUFFICIENT_TOKENS' };
    }
    this.gachaTokens -= GACHA_PULL_COST;

    // Weight unowned items slightly higher so kids can complete their collection happily
    const weights = GACHA_CATALOG.map((item) => {
      const baseWeight =
        item.rarity === 'common' ? 5 : item.rarity === 'rare' ? 3 : 1.5;
      const owned = this.collectedGachaIds.includes(item.id);
      return owned ? baseWeight * 0.65 : baseWeight * 1.4;
    });
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    let roll = Math.max(0, Math.min(0.999999, rng())) * totalWeight;
    let chosen = GACHA_CATALOG[0];
    for (let i = 0; i < GACHA_CATALOG.length; i += 1) {
      roll -= weights[i];
      if (roll <= 0) {
        chosen = GACHA_CATALOG[i];
        break;
      }
    }

    const isNew = !this.collectedGachaIds.includes(chosen.id);
    if (isNew) {
      this.collectedGachaIds.push(chosen.id);
    }

    return { ok: true, data: { item: chosen, isNew } };
  }

  public getSnapshot(): EconomySnapshot {
    return {
      day: this.day,
      phase: this.phase,
      coins: this.coins,
      gachaTokens: this.gachaTokens,
      popularity: this.popularity,
      timeRemainingSec: this.timeRemainingSec,
      stalls: this.stalls.map((s) => ({ ...s })),
      decorations: [...this.decorations],
      unlockedEncyclopedia: [...this.unlockedEncyclopedia],
      collectedGachaIds: [...this.collectedGachaIds],
      currentLedger: {
        ...this.currentLedger,
        salesByStall: { ...this.currentLedger.salesByStall },
      },
      soundMuted: this.soundMuted,
      tutorialCompleted: this.tutorialCompleted,
    };
  }

  public loadFromSave(saveData: SaveData): void {
    this.day = saveData.day;
    this.phase = 'prep';
    this.coins = saveData.coins;
    this.gachaTokens =
      typeof saveData.gachaTokens === 'number' &&
      Number.isFinite(saveData.gachaTokens) &&
      saveData.gachaTokens >= 0
        ? Math.floor(saveData.gachaTokens)
        : STARTING_GACHA_TOKENS;
    this.timeRemainingSec = NIGHT_DURATION_SECONDS;
    this.stalls = saveData.stalls.map((s) => ({ ...s }));
    this.decorations = [...saveData.decorations];
    this.unlockedEncyclopedia = [...saveData.unlockedEncyclopedia];
    this.collectedGachaIds = Array.isArray(saveData.collectedGachaIds)
      ? saveData.collectedGachaIds.filter((id) => Boolean(findGachaById(id)))
      : [];
    this.currentLedger = this.createEmptyLedger(saveData.day);
    this.soundMuted = saveData.soundMuted;
    this.tutorialCompleted = saveData.tutorialCompleted;
    this.recalculatePopularity();
  }

  public toSaveData(): SaveData {
    return {
      version: 1,
      savedAt: Date.now(),
      day: this.day,
      coins: this.coins,
      gachaTokens: this.gachaTokens,
      popularity: this.popularity,
      stalls: this.stalls.map((s) => ({ ...s })),
      decorations: [...this.decorations],
      unlockedEncyclopedia: [...this.unlockedEncyclopedia],
      collectedGachaIds: [...this.collectedGachaIds],
      soundMuted: this.soundMuted,
      tutorialCompleted: this.tutorialCompleted,
    };
  }

  public reset(): void {
    this.day = 1;
    this.phase = 'prep';
    this.coins = STARTING_COINS;
    this.gachaTokens = STARTING_GACHA_TOKENS;
    this.popularity = STARTING_POPULARITY;
    this.timeRemainingSec = NIGHT_DURATION_SECONDS;
    this.stalls = [];
    this.decorations = [];
    this.unlockedEncyclopedia = [];
    this.collectedGachaIds = [];
    this.currentLedger = this.createEmptyLedger(1);
    this.soundMuted = false;
    this.tutorialCompleted = false;
  }

  private isValidSlot(slotIndex: number): boolean {
    return Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex < TOTAL_SLOTS;
  }

  private findStallAtSlot(slotIndex: number): PlacedStall | undefined {
    return this.stalls.find((s) => s.slotIndex === slotIndex);
  }

  private createEmptyLedger(day: number): DailyLedger {
    return {
      day,
      totalRevenue: 0,
      ingredientCost: 0,
      cleaningFee: 0,
      bonusTips: 0,
      netProfit: 0,
      totalSales: 0,
      salesByStall: createEmptySalesByStall(),
    };
  }

  private updateCurrentNetProfit(): void {
    this.currentLedger.netProfit =
      this.currentLedger.totalRevenue +
      this.currentLedger.bonusTips -
      this.currentLedger.ingredientCost -
      this.currentLedger.cleaningFee;
  }

  private recalculatePopularity(): void {
    let total = STARTING_POPULARITY;
    for (const stall of this.stalls) {
      const def = getStallById(stall.stallId);
      total += def.popularityBonuses[stall.level - 1];
    }
    for (const decoId of this.decorations) {
      total += getDecorationById(decoId).popularityBonus;
    }
    const clamped = Math.min(MAX_POPULARITY, Math.max(MIN_POPULARITY, total));
    this.popularity = Math.round(clamped * 100) / 100;
  }
}

export type StallId =
  | 'bubble_tea'
  | 'fried_chicken'
  | 'oyster_omelet'
  | 'stinky_tofu'
  | 'ring_toss'
  | 'goldfish_scoop';

export type DecorationId = 'red_lanterns' | 'wooden_bench' | 'lucky_tree';
export type StallCategory = 'drink' | 'fried' | 'hot' | 'classic' | 'game';
export type PricingStrategy = 'budget' | 'standard' | 'premium';
export type StallLevel = 1 | 2 | 3;
export type GamePhase = 'prep' | 'open' | 'summary';

export interface StallDef {
  id: StallId;
  name: string;
  category: StallCategory;
  categoryLabel: string;
  icon: string;
  buildCost: number;
  unitCost: number;
  basePrice: number;
  prepTimeSeconds: number;
  upgradeCosts: readonly [number, number]; // [Lv1->Lv2, Lv2->Lv3]
  speedMultipliers: readonly [number, number, number];
  popularityBonuses: readonly [number, number, number];
  canopyColors: readonly [string, string];
  themeColor: string;
  encyclopedia: {
    story: string;
    trivia: string;
  };
}

export interface DecorationDef {
  id: DecorationId;
  name: string;
  icon: string;
  cost: number;
  popularityBonus: number;
  tipBonus: number;
  description: string;
}

export interface PlacedStall {
  slotIndex: number; // 0..7
  stallId: StallId;
  level: StallLevel;
  pricingStrategy: PricingStrategy;
}

export interface DailyLedger {
  day: number;
  totalRevenue: number;
  ingredientCost: number;
  cleaningFee: number;
  bonusTips: number;
  netProfit: number;
  totalSales: number;
  salesByStall: Record<StallId, number>;
}

export interface MiniGameResult {
  stallId: StallId;
  coinsEarned: number;
  tokensEarned: number;
  scoreLabel: string;
  rankLabel: string;
}

export interface EconomySnapshot {
  day: number;
  phase: GamePhase;
  coins: number;
  gachaTokens: number;
  popularity: number; // 1.0 to 5.0
  timeRemainingSec: number;
  stalls: readonly PlacedStall[];
  decorations: readonly DecorationId[];
  unlockedEncyclopedia: readonly StallId[];
  collectedGachaIds: readonly string[];
  currentLedger: DailyLedger;
  soundMuted: boolean;
  tutorialCompleted: boolean;
}

export type ActionErrorReason =
  | 'INSUFFICIENT_COINS'
  | 'INSUFFICIENT_TOKENS'
  | 'MAX_LEVEL'
  | 'INVALID_SLOT'
  | 'SLOT_OCCUPIED'
  | 'SLOT_EMPTY'
  | 'ALREADY_OWNED'
  | 'INVALID_PHASE'
  | 'UNKNOWN_ITEM';

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; reason: ActionErrorReason };

export interface SaveData {
  version: 1;
  savedAt: number;
  day: number;
  coins: number;
  gachaTokens?: number;
  popularity: number;
  stalls: PlacedStall[];
  decorations: DecorationId[];
  unlockedEncyclopedia: StallId[];
  collectedGachaIds?: string[];
  soundMuted: boolean;
  tutorialCompleted: boolean;
}

export type LightingMode = 'auto' | 'dusk' | 'night';

export interface MarketLogEntry {
  id: string;
  timeLabel: string;
  type: 'sale' | 'tip' | 'build' | 'upgrade' | 'system';
  message: string;
}

export interface StallTelemetry {
  slotIndex: number;
  queueCount: number;
  status: 'idle' | 'serving' | 'busy';
}

export interface TimelineEventDot {
  id: string;
  label: string;
  progress: number; // 0..1 on timeline
  kind: 'rush' | 'tip' | 'vip';
}

export interface LiveTelemetry {
  simulatedClock: string;
  satisfactionRate: number;
  satisfactionDelta: number;
  trafficMultiplier: number;
  lightingMode: LightingMode;
  isFollowingCustomer: boolean;
  weather: {
    wind: string;
    visibility: string;
    temp: string;
    pressure: string;
  };
  gse: {
    supplyTrucks: [number, number];
    cleaners: [number, number];
    stallLights: [number, number];
  };
  timelineEvents: readonly TimelineEventDot[];
  stallTelemetry: Record<number, StallTelemetry>;
  logs: readonly MarketLogEntry[];
}

export interface WorldSceneCallbacks {
  onSlotSelected(slotIndex: number): void;
  onTipClicked(slotIndex: number): void;
  onFollowStateChanged?(following: boolean): void;
}

export interface UIActions {
  onStartNight(): void;
  onBuildStall(slotIndex: number, stallId: StallId): void;
  onUpgradeStall(slotIndex: number): void;
  onSetPricing(slotIndex: number, strategy: PricingStrategy): void;
  onBuyDecoration(decoId: DecorationId): void;
  onNextDay(): void;
  onToggleMute(): void;
  onResetSave(): void;
  onCompleteTutorial(): void;
  onPlayMiniGame?: (slotIndex: number) => void;
  onToggleLighting?: () => void;
  onToggleFollowCamera?: () => void;
}

export interface ISoundFX {
  unlock(): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  playClick(): void;
  playBuild(): void;
  playUpgrade(): void;
  playCoin(): void;
  playTip(): void;
  playSettlement(): void;
}

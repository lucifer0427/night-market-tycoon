import type {
  DecorationDef,
  DecorationId,
  PricingStrategy,
  StallDef,
  StallId,
  StallLevel,
} from '../types/game';

export const TOTAL_SLOTS = 8;
export const NIGHT_DURATION_SECONDS = 45;
export const STARTING_COINS = 250;
export const STARTING_POPULARITY = 1.0;
export const MIN_POPULARITY = 1.0;
export const MAX_POPULARITY = 5.0;
export const CLEANING_FEE_PER_STALL = 10;
export const DEFAULT_TIP_AMOUNT = 15;
export const RESCUE_COINS_THRESHOLD = 100;
export const RESCUE_COINS_BONUS = 100;

export interface PricingStrategyDef {
  id: PricingStrategy;
  label: string;
  description: string;
  priceMultiplier: number;
  trafficMultiplier: number;
}

export const PRICING_STRATEGIES: Record<PricingStrategy, PricingStrategyDef> = {
  budget: {
    id: 'budget',
    label: '薄利多銷',
    description: '價格打八折，吸引更多客人排隊！',
    priceMultiplier: 0.8,
    trafficMultiplier: 1.35,
  },
  standard: {
    id: 'standard',
    label: '經典定價',
    description: '原價販售，利潤與人潮最平衡。',
    priceMultiplier: 1.0,
    trafficMultiplier: 1.0,
  },
  premium: {
    id: 'premium',
    label: '豪華特調',
    description: '高單價 1.3 倍，賺更多但客人稍微少一點。',
    priceMultiplier: 1.3,
    trafficMultiplier: 0.75,
  },
};

export const STALL_CATALOG: readonly StallDef[] = [
  {
    id: 'bubble_tea',
    name: '珍珠奶茶',
    category: 'drink',
    categoryLabel: '飲品',
    icon: '🧋',
    buildCost: 100,
    unitCost: 15,
    basePrice: 35,
    prepTimeSeconds: 2.0,
    upgradeCosts: [80, 150],
    speedMultipliers: [1.0, 1.25, 1.55],
    popularityBonuses: [0.15, 0.3, 0.5],
    canopyColors: ['#ff6b6b', '#fff5e4'],
    themeColor: '#d97757',
    encyclopedia: {
      story:
        '珍珠奶茶誕生於 1980 年代的臺灣，把香濃奶茶加上 Q 彈的黑糖粉圓，搖一搖就變成全世界都喜歡的臺灣代表飲料！',
      trivia: '冷知識：早期的珍珠比較小顆，後來大家喜歡更有嚼勁的口感，才演變成現在常見的大顆「波霸」粉圓喔！',
    },
  },
  {
    id: 'fried_chicken',
    name: '鹽酥雞',
    category: 'fried',
    categoryLabel: '炸物',
    icon: '🍗',
    buildCost: 180,
    unitCost: 25,
    basePrice: 55,
    prepTimeSeconds: 3.0,
    upgradeCosts: [144, 270],
    speedMultipliers: [1.0, 1.25, 1.55],
    popularityBonuses: [0.2, 0.4, 0.65],
    canopyColors: ['#f59e0b', '#fef3c7'],
    themeColor: '#f59e0b',
    encyclopedia: {
      story:
        '走進夜市遠遠就能聞到九層塔和胡椒鹽的香味！金黃酥脆的鹽酥雞外酥內嫩，是大家逛夜市最常邊走邊吃的美味宵夜。',
      trivia: '冷知識：鹽酥雞的靈魂配角「九層塔」下鍋油炸只要幾秒鐘，就能讓整袋炸物香氣瞬間升級！',
    },
  },
  {
    id: 'oyster_omelet',
    name: '蚵仔煎',
    category: 'hot',
    categoryLabel: '熱炒',
    icon: '🍳',
    buildCost: 260,
    unitCost: 35,
    basePrice: 70,
    prepTimeSeconds: 4.0,
    upgradeCosts: [208, 390],
    speedMultipliers: [1.0, 1.25, 1.55],
    popularityBonuses: [0.25, 0.45, 0.75],
    canopyColors: ['#ef4444', '#fee2e2'],
    themeColor: '#ef4444',
    encyclopedia: {
      story:
        '在滋滋作響的大鐵板上放滿新鮮蚵仔、雞蛋與青菜，淋上地瓜粉水煎得外脆內Q，最後一定要淋上甜鹹適中的海山醬！',
      trivia: '冷知識：臺灣很多地方靠海養殖牡蠣（蚵仔），早期漁民利用在地食材與地瓜粉做出這道營養又飽足的小吃。',
    },
  },
  {
    id: 'stinky_tofu',
    name: '臭豆腐',
    category: 'classic',
    categoryLabel: '經典',
    icon: '🧈',
    buildCost: 340,
    unitCost: 30,
    basePrice: 65,
    prepTimeSeconds: 3.5,
    upgradeCosts: [272, 510],
    speedMultipliers: [1.0, 1.25, 1.55],
    popularityBonuses: [0.3, 0.55, 0.85],
    canopyColors: ['#8b5cf6', '#ede9fe'],
    themeColor: '#8b5cf6',
    encyclopedia: {
      story:
        '雖然名字裡有個「臭」字，但炸得金黃酥脆的臭豆腐，配上一口酸甜爽脆的臺式泡菜，咬下去卡滋卡滋讓人一口接一口！',
      trivia: '冷知識：臭豆腐獨特的氣味其實來自植物發酵的滷汁，而且臺式泡菜用的是高麗菜，剛好能解油膩喔！',
    },
  },
  {
    id: 'ring_toss',
    name: '套圈圈',
    category: 'game',
    categoryLabel: '童玩',
    icon: '⭕',
    buildCost: 220,
    unitCost: 10,
    basePrice: 40,
    prepTimeSeconds: 2.5,
    upgradeCosts: [176, 330],
    speedMultipliers: [1.0, 1.25, 1.55],
    popularityBonuses: [0.2, 0.4, 0.65],
    canopyColors: ['#3b82f6', '#dbeafe'],
    themeColor: '#3b82f6',
    encyclopedia: {
      story:
        '色彩繽紛的套圈圈是夜市最熱鬧的遊戲攤位之一！拿著塑膠圈瞄準心愛的玩具或小獎品，大人小孩都玩得不亦樂乎。',
      trivia: '冷知識：套圈圈有個小秘訣，丟的時候讓圈圈保持水平旋轉，落地時比較不容易彈走喔！',
    },
  },
  {
    id: 'goldfish_scoop',
    name: '撈金魚',
    category: 'game',
    categoryLabel: '童玩',
    icon: '🐟',
    buildCost: 300,
    unitCost: 12,
    basePrice: 50,
    prepTimeSeconds: 2.5,
    upgradeCosts: [240, 450],
    speedMultipliers: [1.0, 1.25, 1.55],
    popularityBonuses: [0.25, 0.45, 0.75],
    canopyColors: ['#06b6d4', '#cffafe'],
    themeColor: '#06b6d4',
    encyclopedia: {
      story:
        '清涼的水池裡有許多活潑游動的小金魚，玩家要小心翼翼地用薄薄的紙網把金魚撈進小碗裡，非常考驗專注力與手腕力道！',
      trivia: '冷知識：撈金魚用的「紙網」叫做「ポイ（Poi）」，只要放進水裡時角度斜斜的、動作輕一點，就不容易破掉喔！',
    },
  },
];

export const DECORATION_CATALOG: readonly DecorationDef[] = [
  {
    id: 'red_lanterns',
    name: '紅燈籠串',
    icon: '🏮',
    cost: 80,
    popularityBonus: 0.4,
    tipBonus: 2,
    description: '把整條夜市掛滿喜氣洋洋的紅燈籠，晚上看起來超有氣氛！',
  },
  {
    id: 'wooden_bench',
    name: '木頭長椅',
    icon: '🪑',
    cost: 120,
    popularityBonus: 0.5,
    tipBonus: 3,
    description: '讓逛累的客人可以坐下來吃美食，大家更願意多買幾樣！',
  },
  {
    id: 'lucky_tree',
    name: '夜市福樹',
    icon: '🌳',
    cost: 150,
    popularityBonus: 0.6,
    tipBonus: 5,
    description: '掛著祈福小吊牌的可愛綠樹，能替夜市帶來滿滿人潮與好運！',
  },
];

const STALL_MAP = new Map<StallId, StallDef>(STALL_CATALOG.map((s) => [s.id, s]));
const DECORATION_MAP = new Map<DecorationId, DecorationDef>(
  DECORATION_CATALOG.map((d) => [d.id, d]),
);

export const VALID_STALL_IDS: ReadonlySet<StallId> = new Set(
  STALL_CATALOG.map((s) => s.id),
);

export const VALID_DECORATION_IDS: ReadonlySet<DecorationId> = new Set(
  DECORATION_CATALOG.map((d) => d.id),
);

export const VALID_PRICING_STRATEGIES: ReadonlySet<PricingStrategy> = new Set([
  'budget',
  'standard',
  'premium',
]);

export function getStallById(stallId: StallId): StallDef {
  const def = STALL_MAP.get(stallId);
  if (!def) {
    throw new Error(`Unknown stallId: ${stallId}`);
  }
  return def;
}

export function findStallById(stallId: string): StallDef | undefined {
  return STALL_MAP.get(stallId as StallId);
}

export function getDecorationById(decoId: DecorationId): DecorationDef {
  const def = DECORATION_MAP.get(decoId);
  if (!def) {
    throw new Error(`Unknown decorationId: ${decoId}`);
  }
  return def;
}

export function findDecorationById(decoId: string): DecorationDef | undefined {
  return DECORATION_MAP.get(decoId as DecorationId);
}

export function getUnitPrice(stallId: StallId, strategy: PricingStrategy): number {
  const stall = getStallById(stallId);
  const multiplier = PRICING_STRATEGIES[strategy].priceMultiplier;
  return Math.round(stall.basePrice * multiplier);
}

export function getUnitProfit(stallId: StallId, strategy: PricingStrategy): number {
  const stall = getStallById(stallId);
  return getUnitPrice(stallId, strategy) - stall.unitCost;
}

export function getUpgradeCost(stallId: StallId, currentLevel: StallLevel): number | null {
  if (currentLevel >= 3) {
    return null;
  }
  const stall = getStallById(stallId);
  return currentLevel === 1 ? stall.upgradeCosts[0] : stall.upgradeCosts[1];
}

export function getEffectivePrepTime(stallId: StallId, level: StallLevel): number {
  const stall = getStallById(stallId);
  const speedMultiplier = stall.speedMultipliers[level - 1];
  return Number((stall.prepTimeSeconds / speedMultiplier).toFixed(2));
}

export function getTrafficMultiplier(strategy: PricingStrategy): number {
  return PRICING_STRATEGIES[strategy].trafficMultiplier;
}

export function createEmptySalesByStall(): Record<StallId, number> {
  return {
    bubble_tea: 0,
    fried_chicken: 0,
    oyster_omelet: 0,
    stinky_tofu: 0,
    ring_toss: 0,
    goldfish_scoop: 0,
  };
}

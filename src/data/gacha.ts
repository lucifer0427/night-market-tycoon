export type GachaRarity = 'common' | 'rare' | 'legendary';

export interface GachaItemDef {
  id: string;
  name: string;
  icon: string;
  rarity: GachaRarity;
  rarityLabel: string;
  description: string;
}

export const GACHA_PULL_COST = 2;
export const STARTING_GACHA_TOKENS = 2;

export const GACHA_CATALOG: readonly GachaItemDef[] = [
  {
    id: 'blue_white_slippers',
    name: '藍白拖吊飾',
    icon: '🩴',
    rarity: 'common',
    rarityLabel: '普通',
    description: '臺灣最具代表性的國民拖鞋，走到哪裡都超接地氣！',
  },
  {
    id: 'marble_soda',
    name: '彈珠汽水',
    icon: '🍾',
    rarity: 'common',
    rarityLabel: '普通',
    description: '壓下玻璃彈珠「啵」一聲，清涼氣泡立刻冒出來！',
  },
  {
    id: 'striped_bag',
    name: '茄芷袋徽章',
    icon: '🛍️',
    rarity: 'common',
    rarityLabel: '普通',
    description: '紅藍綠經典條紋編織袋，被稱為「臺灣 LV」的超實用提袋。',
  },
  {
    id: 'red_plastic_bag',
    name: '夜市紅白條紋袋',
    icon: '🥡',
    rarity: 'common',
    rarityLabel: '普通',
    description: '裝鹽酥雞、東山鴨頭和珍珠奶茶必備的夜市好夥伴！',
  },
  {
    id: 'retro_marbles',
    name: '懷舊彩色彈珠',
    icon: '🔮',
    rarity: 'common',
    rarityLabel: '普通',
    description: '夜市彈珠台裡的閃亮玻璃珠，滾動時會發出清脆聲響。',
  },
  {
    id: 'rice_cooker',
    name: '大同電鍋模型',
    icon: '🍲',
    rarity: 'rare',
    rarityLabel: '稀有',
    description: '臺灣家庭的傳家寶，蒸煮滷燉樣樣行的綠色經典電鍋！',
  },
  {
    id: 'boba_keychain',
    name: '迷你珍奶鑰匙圈',
    icon: '🧋',
    rarity: 'rare',
    rarityLabel: '稀有',
    description: '搖一搖裡面的黑糖珍珠還會跟著晃動的超萌吊飾！',
  },
  {
    id: 'sky_lantern',
    name: '平溪祈福天燈',
    icon: '🏮',
    rarity: 'rare',
    rarityLabel: '稀有',
    description: '寫滿願望升空的小天燈，象徵平安與好運連連。',
  },
  {
    id: 'goldfish_glass',
    name: '琉璃小金魚',
    icon: '🐠',
    rarity: 'rare',
    rarityLabel: '稀有',
    description: '晶瑩剔透的夜市金魚紀念品，代表年年有餘的好兆頭！',
  },
  {
    id: 'formosan_bear',
    name: '臺灣黑熊玩偶',
    icon: '🐻',
    rarity: 'legendary',
    rarityLabel: '傳說',
    description: '胸前有白色 V 字領的臺灣特有種黑熊，夜市套圈圈最高人氣大獎！',
  },
  {
    id: 'lion_dance_mask',
    name: '舞龍舞獅小面具',
    icon: '🦁',
    rarity: 'legendary',
    rarityLabel: '傳說',
    description: '廟口與夜市慶典最熱鬧的祥瑞象徵，帶來滿滿財運！',
  },
  {
    id: 'golden_tofu_trophy',
    name: '黃金臭豆腐獎盃',
    icon: '🏆',
    rarity: 'legendary',
    rarityLabel: '傳說',
    description: '頒給全夜市最厲害小小大亨的閃亮夢幻收藏！',
  },
];

export function findGachaById(id: string): GachaItemDef | undefined {
  return GACHA_CATALOG.find((item) => item.id === id);
}

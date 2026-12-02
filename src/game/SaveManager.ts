import { STARTING_GACHA_TOKENS, findGachaById } from '../data/gacha';
import {
  MAX_POPULARITY,
  MIN_POPULARITY,
  STARTING_COINS,
  STARTING_POPULARITY,
  TOTAL_SLOTS,
  VALID_DECORATION_IDS,
  VALID_PRICING_STRATEGIES,
  VALID_STALL_IDS,
} from '../data/stalls';
import type {
  DecorationId,
  PlacedStall,
  PricingStrategy,
  SaveData,
  StallId,
  StallLevel,
} from '../types/game';

export const SAVE_STORAGE_KEY = 'night-market-tycoon-save-v1';
export const SAVE_VERSION = 1 as const;

export class SaveManager {
  private readonly storage: Storage | null;

  constructor(storage?: Storage) {
    if (storage !== undefined) {
      this.storage = storage;
      return;
    }

    try {
      this.storage =
        typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? globalThis.localStorage
          : null;
    } catch {
      this.storage = null;
    }
  }

  public createDefaultSaveData(): SaveData {
    return {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      day: 1,
      coins: STARTING_COINS,
      gachaTokens: STARTING_GACHA_TOKENS,
      popularity: STARTING_POPULARITY,
      stalls: [],
      decorations: [],
      unlockedEncyclopedia: [],
      collectedGachaIds: [],
      soundMuted: false,
      tutorialCompleted: false,
    };
  }

  public save(data: SaveData): boolean {
    if (!this.storage) {
      return false;
    }

    const validated = this.validateSaveData(data);
    if (!validated) {
      return false;
    }

    try {
      this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(validated));
      return true;
    } catch {
      return false;
    }
  }

  public load(): SaveData {
    if (!this.storage) {
      return this.createDefaultSaveData();
    }

    try {
      const rawText = this.storage.getItem(SAVE_STORAGE_KEY);
      if (!rawText) {
        return this.createDefaultSaveData();
      }
      const parsed: unknown = JSON.parse(rawText);
      return this.validateSaveData(parsed) ?? this.createDefaultSaveData();
    } catch {
      return this.createDefaultSaveData();
    }
  }

  public reset(): SaveData {
    if (this.storage) {
      try {
        this.storage.removeItem(SAVE_STORAGE_KEY);
      } catch {
        // Ignore storage errors (e.g. private browsing restrictions)
      }
    }
    return this.createDefaultSaveData();
  }

  public validateSaveData(raw: unknown): SaveData | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }

    const record = raw as Record<string, unknown>;

    if (record.version !== SAVE_VERSION) {
      return null;
    }
    if (
      typeof record.savedAt !== 'number' ||
      !Number.isFinite(record.savedAt) ||
      record.savedAt < 0
    ) {
      return null;
    }
    if (
      typeof record.day !== 'number' ||
      !Number.isInteger(record.day) ||
      record.day < 1
    ) {
      return null;
    }
    if (
      typeof record.coins !== 'number' ||
      !Number.isFinite(record.coins) ||
      record.coins < 0
    ) {
      return null;
    }
    if (
      typeof record.popularity !== 'number' ||
      !Number.isFinite(record.popularity) ||
      record.popularity < MIN_POPULARITY ||
      record.popularity > MAX_POPULARITY
    ) {
      return null;
    }
    if (typeof record.soundMuted !== 'boolean') {
      return null;
    }
    if (typeof record.tutorialCompleted !== 'boolean') {
      return null;
    }

    if (!Array.isArray(record.stalls)) {
      return null;
    }
    const seenSlots = new Set<number>();
    const validatedStalls: PlacedStall[] = [];
    for (const item of record.stalls) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return null;
      }
      const s = item as Record<string, unknown>;
      if (
        typeof s.slotIndex !== 'number' ||
        !Number.isInteger(s.slotIndex) ||
        s.slotIndex < 0 ||
        s.slotIndex >= TOTAL_SLOTS ||
        seenSlots.has(s.slotIndex)
      ) {
        return null;
      }
      if (
        typeof s.stallId !== 'string' ||
        !VALID_STALL_IDS.has(s.stallId as StallId)
      ) {
        return null;
      }
      if (s.level !== 1 && s.level !== 2 && s.level !== 3) {
        return null;
      }
      if (
        typeof s.pricingStrategy !== 'string' ||
        !VALID_PRICING_STRATEGIES.has(s.pricingStrategy as PricingStrategy)
      ) {
        return null;
      }

      seenSlots.add(s.slotIndex);
      validatedStalls.push({
        slotIndex: s.slotIndex,
        stallId: s.stallId as StallId,
        level: s.level as StallLevel,
        pricingStrategy: s.pricingStrategy as PricingStrategy,
      });
    }

    if (!Array.isArray(record.decorations)) {
      return null;
    }
    const seenDecos = new Set<DecorationId>();
    const validatedDecorations: DecorationId[] = [];
    for (const d of record.decorations) {
      if (
        typeof d !== 'string' ||
        !VALID_DECORATION_IDS.has(d as DecorationId) ||
        seenDecos.has(d as DecorationId)
      ) {
        return null;
      }
      seenDecos.add(d as DecorationId);
      validatedDecorations.push(d as DecorationId);
    }

    if (!Array.isArray(record.unlockedEncyclopedia)) {
      return null;
    }
    const seenEncyclopedia = new Set<StallId>();
    const validatedEncyclopedia: StallId[] = [];
    for (const id of record.unlockedEncyclopedia) {
      if (
        typeof id !== 'string' ||
        !VALID_STALL_IDS.has(id as StallId) ||
        seenEncyclopedia.has(id as StallId)
      ) {
        return null;
      }
      seenEncyclopedia.add(id as StallId);
      validatedEncyclopedia.push(id as StallId);
    }

    let gachaTokens = STARTING_GACHA_TOKENS;
    if (record.gachaTokens !== undefined) {
      if (
        typeof record.gachaTokens !== 'number' ||
        !Number.isInteger(record.gachaTokens) ||
        record.gachaTokens < 0
      ) {
        return null;
      }
      gachaTokens = record.gachaTokens;
    }

    const collectedGachaIds: string[] = [];
    if (record.collectedGachaIds !== undefined) {
      if (!Array.isArray(record.collectedGachaIds)) {
        return null;
      }
      const seenGacha = new Set<string>();
      for (const gid of record.collectedGachaIds) {
        if (typeof gid !== 'string' || !findGachaById(gid) || seenGacha.has(gid)) {
          return null;
        }
        seenGacha.add(gid);
        collectedGachaIds.push(gid);
      }
    }

    return {
      version: SAVE_VERSION,
      savedAt: record.savedAt,
      day: record.day,
      coins: record.coins,
      gachaTokens,
      popularity: record.popularity,
      stalls: validatedStalls,
      decorations: validatedDecorations,
      unlockedEncyclopedia: validatedEncyclopedia,
      collectedGachaIds,
      soundMuted: record.soundMuted,
      tutorialCompleted: record.tutorialCompleted,
    };
  }
}

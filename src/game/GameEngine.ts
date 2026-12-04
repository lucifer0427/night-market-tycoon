import type { GachaItemDef } from '../data/gacha';
import {
  NIGHT_DURATION_SECONDS,
  getEffectivePrepTime,
  getStallById,
  getTrafficMultiplier,
} from '../data/stalls';
import type {
  ActionResult,
  DailyLedger,
  DecorationId,
  EconomySnapshot,
  GamePhase,
  ISoundFX,
  LightingMode,
  LiveTelemetry,
  MarketLogEntry,
  MiniGameResult,
  PlacedStall,
  PricingStrategy,
  StallId,
  StallTelemetry,
  UIActions,
  WorldSceneCallbacks,
} from '../types/game';
import type { Economy } from './Economy';
import type { SaveManager } from './SaveManager';

export interface IWorldScene {
  setCallbacks(callbacks: WorldSceneCallbacks): void;
  setPhase(phase: GamePhase): void;
  syncStalls(stalls: readonly PlacedStall[]): void;
  syncDecorations(decorations: readonly DecorationId[]): void;
  setSelectedSlot(slotIndex: number | null): void;
  showTipIcon(slotIndex: number): void;
  hideTipIcon(slotIndex: number): void;
  spawnCustomer(targetSlotIndex: number | null): string;
  moveCustomerToQueue(customerId: string, slotIndex: number): void;
  triggerCustomerHappy(customerId: string, text: string): void;
  despawnCustomer(customerId: string): void;
  update(dt: number, shouldRender?: boolean): void;
  dispose(): void;
  setLightingMode?(mode: LightingMode): void;
  getLightingMode?(): LightingMode;
  toggleFollowCustomer?(): boolean;
  isFollowingCustomer?(): boolean;
}

export interface IHUD {
  render(snapshot: EconomySnapshot, telemetry?: LiveTelemetry): void;
  openSlotDrawer(slotIndex: number, snapshot: EconomySnapshot): void;
  openDecoDrawer(snapshot: EconomySnapshot): void;
  closeDrawer(): void;
  showToast(message: string): void;
}

export interface IMiniGameOverlay {
  open(
    stallId: StallId,
    stallLevel: number,
    onComplete: (result: MiniGameResult) => void,
    onCancel?: () => void,
  ): void;
  close(): void;
}

export interface IModals {
  showSummary(ledger: DailyLedger, popularity: number): void;
  showEncyclopedia(
    unlockedIds: readonly StallId[],
    ownedDecos: readonly DecorationId[],
  ): void;
  showGacha?: (
    initialTokens: number,
    initialCollectedIds: readonly string[],
    onPull: () => ActionResult<{ item: GachaItemDef; isNew: boolean }>,
  ) => void;
  showTutorial(): void;
}

export interface GameEngineDeps {
  economy: Economy;
  saveManager: SaveManager;
  world: IWorldScene;
  soundFX: ISoundFX;
  hud?: IHUD;
  modals?: IModals;
  miniGames?: IMiniGameOverlay;
}

interface ActiveCustomer {
  id: string;
  slotIndex: number;
  state: 'walking' | 'queuing' | 'happy';
  timer: number;
}

const MAX_TICK_DT = 0.1;
const CUSTOMER_WALK_BASE_SEC = 2.6;
const CUSTOMER_WALK_JITTER_SEC = 0.8;
const CUSTOMER_HAPPY_SEC = 1.1;
const TIP_LIFETIME_SEC = 6.5;
const TIP_SPAWN_INTERVAL_SEC = 7.5;
const TIP_INITIAL_DELAY_SEC = 4.0;
const HUD_TIMER_SYNC_INTERVAL_SEC = 0.15;

export class GameEngine {
  private readonly economy: Economy;
  private readonly saveManager: SaveManager;
  private readonly world: IWorldScene;
  private readonly soundFX: ISoundFX;
  private hud?: IHUD;
  private modals?: IModals;
  private miniGames?: IMiniGameOverlay;

  private readonly activeCustomers = new Map<string, ActiveCustomer>();
  private readonly activeTips = new Map<number, number>(); // slotIndex -> remainingSec
  private readonly marketLogs: MarketLogEntry[] = [];

  private spawnTimer = 0;
  private tipSpawnTimer = TIP_INITIAL_DELAY_SEC;
  private hudSyncTimer = 0;
  private lastRenderedWholeSec = NIGHT_DURATION_SECONDS;
  private isMiniGameOpen = false;
  private lightingMode: LightingMode = 'night';
  private isFollowingCustomer = false;
  private logSeq = 0;

  constructor(deps: GameEngineDeps) {
    this.economy = deps.economy;
    this.saveManager = deps.saveManager;
    this.world = deps.world;
    this.soundFX = deps.soundFX;
    this.hud = deps.hud;
    this.modals = deps.modals;
    this.miniGames = deps.miniGames;

    const snap = this.economy.getSnapshot();
    this.soundFX.setMuted(snap.soundMuted);
    this.world.setPhase(snap.phase);
    this.world.syncStalls(snap.stalls);
    this.world.syncDecorations(snap.decorations);
    this.world.setCallbacks({
      onSlotSelected: (slotIndex) => this.handleSlotSelected(slotIndex),
      onTipClicked: (slotIndex) => this.handleTipClicked(slotIndex),
      onFollowStateChanged: (following) => {
        this.isFollowingCustomer = following;
        this.renderHUD();
      },
    });

    this.pushLog('system', `雲端夜市系統連線完成，第 ${snap.day} 夜待命中`);
    this.renderHUD(snap);
  }

  public attachUI(
    hud: IHUD,
    modals: IModals,
    miniGames?: IMiniGameOverlay,
  ): void {
    this.hud = hud;
    this.modals = modals;
    if (miniGames) {
      this.miniGames = miniGames;
    }
    this.renderHUD();
  }

  public getUIActions(): UIActions {
    return {
      onStartNight: () => this.startNight(),
      onBuildStall: (slotIndex, stallId) => this.buildStall(slotIndex, stallId),
      onUpgradeStall: (slotIndex) => this.upgradeStall(slotIndex),
      onSetPricing: (slotIndex, strategy) => this.setPricing(slotIndex, strategy),
      onBuyDecoration: (decoId) => this.buyDecoration(decoId),
      onNextDay: () => this.nextDay(),
      onToggleMute: () => this.toggleMute(),
      onResetSave: () => this.resetSave(),
      onCompleteTutorial: () => this.completeTutorial(),
      onPlayMiniGame: (slotIndex) => this.openMiniGame(slotIndex),
      onToggleLighting: () => this.toggleLighting(),
      onToggleFollowCamera: () => this.toggleFollowCamera(),
    };
  }

  public toggleLighting(): void {
    const next: LightingMode = this.lightingMode === 'night' ? 'dusk' : 'night';
    this.lightingMode = next;
    this.world.setLightingMode?.(next);
    this.soundFX.playClick();
    const label = next === 'dusk' ? '白天晴朗模式' : '夜間燈火運行';
    this.pushLog('system', `場景切換為：${label}`);
    this.renderHUD();
  }

  public toggleFollowCamera(): void {
    this.soundFX.playClick();
    if (!this.world.toggleFollowCustomer) {
      return;
    }
    const following = this.world.toggleFollowCustomer();
    this.isFollowingCustomer = following;
    if (!following && this.economy.getSnapshot().phase !== 'open') {
      this.hud?.showToast('開張營業有顧客進場後，即可開啟鏡頭跟拍！');
    } else if (following) {
      this.pushLog('system', '攝影機已鎖定顧客跟拍模式');
    }
    this.renderHUD();
  }

  public selectSlot(slotIndex: number): void {
    this.handleSlotSelected(slotIndex);
  }

  public getSnapshot(): EconomySnapshot {
    return this.economy.getSnapshot();
  }

  public openEncyclopedia(): void {
    this.soundFX.playClick();
    const snap = this.economy.getSnapshot();
    this.modals?.showEncyclopedia(snap.unlockedEncyclopedia, snap.decorations);
  }

  public openGacha(): void {
    this.soundFX.playClick();
    const snap = this.economy.getSnapshot();
    this.modals?.showGacha?.(
      snap.gachaTokens,
      snap.collectedGachaIds,
      () => {
        const res = this.economy.pullGacha();
        if (res.ok) {
          this.soundFX.playUpgrade();
          this.saveManager.save(this.economy.toSaveData());
          this.hud?.render(this.economy.getSnapshot());
        } else {
          this.soundFX.playClick();
        }
        return res;
      },
    );
  }

  public openMiniGame(slotIndex: number): void {
    const snap = this.economy.getSnapshot();
    const stall = snap.stalls.find((s) => s.slotIndex === slotIndex);
    if (!stall || !this.miniGames) {
      return;
    }
    this.soundFX.playClick();
    this.isMiniGameOpen = true;
    this.miniGames.open(
      stall.stallId,
      stall.level,
      (result) => {
        this.isMiniGameOpen = false;
        this.economy.awardMiniGameReward(result.coinsEarned, result.tokensEarned);
        this.saveManager.save(this.economy.toSaveData());
        this.hud?.render(this.economy.getSnapshot());
        this.hud?.showToast(
          `🎉 小遊戲完成！獲得 $${result.coinsEarned} 金幣 ＋ 🪙 ${result.tokensEarned} 枚扭蛋代幣！`,
        );
      },
      () => {
        this.isMiniGameOpen = false;
      },
    );
  }

  public openTutorial(): void {
    this.soundFX.playClick();
    this.modals?.showTutorial();
  }

  public openDecoDrawer(): void {
    this.soundFX.playClick();
    this.world.setSelectedSlot(null);
    this.hud?.openDecoDrawer(this.economy.getSnapshot());
  }

  public tick(dt: number, shouldRender = true): void {
    const clampedDt = Number.isFinite(dt)
      ? Math.min(Math.max(dt, 0), MAX_TICK_DT)
      : 0;

    if (this.isMiniGameOpen) {
      if (shouldRender) {
        this.world.update(0);
      } else {
        this.world.update(0, false);
      }
      return;
    }

    const snap = this.economy.getSnapshot();
    if (snap.phase === 'open') {
      const nextRemaining = Math.max(0, snap.timeRemainingSec - clampedDt);
      this.economy.setTimeRemaining(nextRemaining);

      if (nextRemaining <= 0) {
        this.settleNight();
        if (shouldRender) {
          this.world.update(clampedDt);
        } else {
          this.world.update(clampedDt, false);
        }
        return;
      }

      this.updateCustomers(clampedDt, snap);
      this.updateCustomerSpawning(clampedDt, snap);
      this.updateTips(clampedDt, snap);

      this.hudSyncTimer += clampedDt;
      const wholeSec = Math.ceil(nextRemaining);
      if (
        this.hudSyncTimer >= HUD_TIMER_SYNC_INTERVAL_SEC ||
        wholeSec !== this.lastRenderedWholeSec
      ) {
        this.hudSyncTimer = 0;
        this.lastRenderedWholeSec = wholeSec;
        this.renderHUD();
      }
    }

    if (shouldRender) {
      this.world.update(clampedDt);
    } else {
      this.world.update(clampedDt, false);
    }
  }

  public startNight(): void {
    const snap = this.economy.getSnapshot();
    if (snap.phase !== 'prep') {
      return;
    }

    if (snap.stalls.length === 0) {
      if (this.economy.rescueIfSoftLocked()) {
        this.saveManager.save(this.economy.toSaveData());
        this.renderHUD();
        this.hud?.showToast('市政府補助夜市創業金 $100！');
        return;
      }
      this.hud?.showToast('請先蓋至少一個攤位喔！');
      return;
    }

    const res = this.economy.startNight();
    if (!res.ok) {
      return;
    }

    this.clearActiveSimulationEntities();
    this.spawnTimer = 0.35;
    this.tipSpawnTimer = TIP_INITIAL_DELAY_SEC;
    this.hudSyncTimer = 0;
    this.lastRenderedWholeSec = NIGHT_DURATION_SECONDS;

    this.hud?.closeDrawer();
    this.world.setSelectedSlot(null);
    this.world.setPhase('open');
    this.soundFX.playClick();
    this.pushLog('system', `第 ${snap.day} 夜正式開張，夜市燈火亮起！`);
    this.renderHUD();
  }

  public settleNight(): void {
    const snapBefore = this.economy.getSnapshot();
    if (snapBefore.phase !== 'open') {
      return;
    }

    this.clearActiveSimulationEntities();

    const res = this.economy.settleNight();
    if (!res.ok) {
      return;
    }

    this.world.setPhase('summary');
    const snap = this.economy.getSnapshot();
    this.saveManager.save(this.economy.toSaveData());
    this.soundFX.playSettlement();
    this.hud?.closeDrawer();
    this.pushLog('system', `第 ${snap.day} 夜打烊結算，淨利 $${res.data.netProfit}`);
    this.renderHUD(snap);
    this.modals?.showSummary(res.data, snap.popularity);
  }

  public nextDay(): void {
    const res = this.economy.nextDay();
    if (!res.ok) {
      return;
    }

    const snap = this.economy.getSnapshot();
    this.world.setPhase('prep');
    this.saveManager.save(this.economy.toSaveData());
    this.soundFX.playClick();
    this.pushLog('system', `進入第 ${snap.day} 夜備料階段`);
    this.renderHUD(snap);

    if (res.data.rescued) {
      this.hud?.showToast('🎁 夜市協會補助了 $100 創業金，繼續加油吧！');
    }
  }

  private handleSlotSelected(slotIndex: number): void {
    this.soundFX.playClick();
    this.world.setSelectedSlot(slotIndex);
    this.hud?.openSlotDrawer(slotIndex, this.economy.getSnapshot());
  }

  private handleTipClicked(slotIndex: number): void {
    const snap = this.economy.getSnapshot();
    if (snap.phase !== 'open') {
      return;
    }
    if (!this.activeTips.has(slotIndex)) {
      return;
    }

    this.activeTips.delete(slotIndex);
    this.world.hideTipIcon(slotIndex);

    const res = this.economy.recordTip(slotIndex);
    if (!res.ok) {
      return;
    }

    this.soundFX.playTip();

    for (const customer of this.activeCustomers.values()) {
      if (customer.slotIndex === slotIndex && customer.state === 'queuing') {
        customer.timer = Math.max(0.05, customer.timer * 0.4);
      }
    }

    this.pushLog('tip', `攤位 #${slotIndex + 1} 收到熱情小費 +$${res.data.tipAmount}`);
    this.hud?.showToast(`✨ 熱情招呼！獲得小費 +$${res.data.tipAmount}！`);
    this.renderHUD();
  }

  private buildStall(slotIndex: number, stallId: StallId): void {
    const res = this.economy.buildStall(slotIndex, stallId);
    if (res.ok) {
      const snap = this.economy.getSnapshot();
      const stallDef = getStallById(stallId);
      this.soundFX.playBuild();
      this.world.syncStalls(snap.stalls);
      this.saveManager.save(this.economy.toSaveData());
      this.pushLog('build', `攤位 #${slotIndex + 1} 擺設完成：${stallDef.name}`);
      this.renderHUD(snap);
    } else if (res.reason === 'INSUFFICIENT_COINS') {
      this.hud?.showToast('金幣不足喔！');
    }
  }

  private upgradeStall(slotIndex: number): void {
    const res = this.economy.upgradeStall(slotIndex);
    if (res.ok) {
      const snap = this.economy.getSnapshot();
      const placed = snap.stalls.find((s) => s.slotIndex === slotIndex);
      const stallName = placed ? getStallById(placed.stallId).name : '攤位';
      this.soundFX.playUpgrade();
      this.world.syncStalls(snap.stalls);
      this.saveManager.save(this.economy.toSaveData());
      this.pushLog('upgrade', `攤位 #${slotIndex + 1} ${stallName} 升級至 Lv.${placed?.level ?? 2}`);
      this.renderHUD(snap);
    } else if (res.reason === 'INSUFFICIENT_COINS') {
      this.hud?.showToast('金幣不足喔！');
    }
  }

  private setPricing(slotIndex: number, strategy: PricingStrategy): void {
    const res = this.economy.setPricingStrategy(slotIndex, strategy);
    if (res.ok) {
      const snap = this.economy.getSnapshot();
      this.soundFX.playClick();
      this.world.syncStalls(snap.stalls);
      this.saveManager.save(this.economy.toSaveData());
      this.renderHUD(snap);
    }
  }

  private buyDecoration(decoId: DecorationId): void {
    const res = this.economy.buyDecoration(decoId);
    if (res.ok) {
      const snap = this.economy.getSnapshot();
      this.soundFX.playBuild();
      this.world.syncDecorations(snap.decorations);
      this.saveManager.save(this.economy.toSaveData());
      this.pushLog('build', `街道裝飾已啟用：${decoId}`);
      this.renderHUD(snap);
    } else if (res.reason === 'INSUFFICIENT_COINS') {
      this.hud?.showToast('金幣不足喔！');
    }
  }

  private toggleMute(): void {
    const nextMuted = !this.economy.getSnapshot().soundMuted;
    this.economy.setSoundMuted(nextMuted);
    this.soundFX.setMuted(nextMuted);
    if (!nextMuted) {
      this.soundFX.playClick();
    }
    this.saveManager.save(this.economy.toSaveData());
    this.renderHUD();
  }

  private completeTutorial(): void {
    this.economy.setTutorialCompleted(true);
    this.soundFX.playClick();
    this.saveManager.save(this.economy.toSaveData());
    this.renderHUD();
  }

  private resetSave(): void {
    this.clearActiveSimulationEntities();
    const fresh = this.saveManager.reset();
    this.economy.loadFromSave(fresh);

    const snap = this.economy.getSnapshot();
    this.soundFX.setMuted(snap.soundMuted);
    this.world.setPhase(snap.phase);
    this.world.setSelectedSlot(null);
    this.world.syncStalls(snap.stalls);
    this.world.syncDecorations(snap.decorations);
    this.hud?.closeDrawer();
    this.marketLogs.length = 0;
    this.pushLog('system', '存檔已重設，歡迎重新開始經營！');
    this.renderHUD(snap);
    this.hud?.showToast('存檔已重設，歡迎重新開始！');
  }

  private updateCustomers(dt: number, snap: EconomySnapshot): void {
    const completedIds: string[] = [];

    for (const customer of this.activeCustomers.values()) {
      customer.timer -= dt;
      if (customer.timer > 0) {
        continue;
      }

      if (customer.state === 'walking') {
        const stall = snap.stalls.find((s) => s.slotIndex === customer.slotIndex);
        if (!stall) {
          completedIds.push(customer.id);
          continue;
        }
        customer.state = 'queuing';
        customer.timer = getEffectivePrepTime(stall.stallId, stall.level);
        this.world.moveCustomerToQueue(customer.id, customer.slotIndex);
      } else if (customer.state === 'queuing') {
        const sale = this.economy.recordSale(customer.slotIndex);
        if (sale.ok) {
          this.world.triggerCustomerHappy(customer.id, `+$${sale.data.unitPrice}`);
          this.soundFX.playCoin();
          const stall = snap.stalls.find((s) => s.slotIndex === customer.slotIndex);
          const stallName = stall ? getStallById(stall.stallId).name : '攤位';
          this.pushLog(
            'sale',
            `攤位 #${customer.slotIndex + 1} ${stallName} 售出 1 份 (+$${sale.data.unitPrice})`,
          );
          this.renderHUD();
        }
        customer.state = 'happy';
        customer.timer = CUSTOMER_HAPPY_SEC;
      } else {
        completedIds.push(customer.id);
      }
    }

    for (const id of completedIds) {
      this.world.despawnCustomer(id);
      this.activeCustomers.delete(id);
    }
  }

  private updateCustomerSpawning(dt: number, snap: EconomySnapshot): void {
    if (snap.stalls.length === 0) {
      return;
    }

    const maxConcurrent = Math.min(
      18,
      4 + snap.stalls.length * 2 + snap.decorations.length,
    );

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) {
      return;
    }

    const spawnInterval = Math.max(
      0.65,
      Math.min(
        2.5,
        2.6 /
          (0.8 +
            snap.popularity * 0.35 +
            snap.stalls.length * 0.15 +
            snap.decorations.length * 0.15),
      ),
    );
    this.spawnTimer = spawnInterval;

    if (this.activeCustomers.size >= maxConcurrent) {
      return;
    }

    const targetStall = this.pickWeightedStall(snap.stalls);
    const customerId = this.world.spawnCustomer(targetStall.slotIndex);
    this.activeCustomers.set(customerId, {
      id: customerId,
      slotIndex: targetStall.slotIndex,
      state: 'walking',
      timer: CUSTOMER_WALK_BASE_SEC + Math.random() * CUSTOMER_WALK_JITTER_SEC,
    });
  }

  private updateTips(dt: number, snap: EconomySnapshot): void {
    const expiredSlots: number[] = [];
    for (const [slotIndex, remaining] of this.activeTips.entries()) {
      const next = remaining - dt;
      if (next <= 0) {
        expiredSlots.push(slotIndex);
      } else {
        this.activeTips.set(slotIndex, next);
      }
    }
    for (const slotIndex of expiredSlots) {
      this.activeTips.delete(slotIndex);
      this.world.hideTipIcon(slotIndex);
    }

    if (snap.stalls.length === 0) {
      return;
    }

    this.tipSpawnTimer -= dt;
    if (this.tipSpawnTimer > 0) {
      return;
    }
    this.tipSpawnTimer = TIP_SPAWN_INTERVAL_SEC;

    const eligible = snap.stalls.filter((s) => !this.activeTips.has(s.slotIndex));
    if (eligible.length === 0) {
      return;
    }

    const chosen = eligible[Math.floor(Math.random() * eligible.length)];
    this.activeTips.set(chosen.slotIndex, TIP_LIFETIME_SEC);
    this.world.showTipIcon(chosen.slotIndex);
  }

  private pickWeightedStall(stalls: readonly PlacedStall[]): PlacedStall {
    let totalWeight = 0;
    for (const stall of stalls) {
      totalWeight += getTrafficMultiplier(stall.pricingStrategy);
    }
    let roll = Math.random() * totalWeight;
    for (const stall of stalls) {
      roll -= getTrafficMultiplier(stall.pricingStrategy);
      if (roll <= 0) {
        return stall;
      }
    }
    return stalls[stalls.length - 1];
  }

  private clearActiveSimulationEntities(): void {
    for (const id of this.activeCustomers.keys()) {
      this.world.despawnCustomer(id);
    }
    this.activeCustomers.clear();

    for (const slotIndex of this.activeTips.keys()) {
      this.world.hideTipIcon(slotIndex);
    }
    this.activeTips.clear();
  }

  private renderHUD(snapshot?: EconomySnapshot): void {
    if (!this.hud) {
      return;
    }
    const snap = snapshot ?? this.economy.getSnapshot();
    this.hud.render(snap, this.buildLiveTelemetry(snap));
  }

  private pushLog(type: MarketLogEntry['type'], message: string): void {
    const snap = this.economy.getSnapshot();
    const clock = this.getSimulatedClock(snap);
    this.logSeq += 1;
    this.marketLogs.unshift({
      id: `log-${this.logSeq}`,
      timeLabel: clock.slice(0, 5),
      type,
      message,
    });
    if (this.marketLogs.length > 18) {
      this.marketLogs.length = 18;
    }
  }

  private getSimulatedClock(snap: EconomySnapshot): string {
    // Map prep to 17:45:00 and open phase (45s) to 18:00:00 -> 23:00:00
    if (snap.phase === 'prep') {
      return '17:45:00';
    }
    if (snap.phase === 'summary') {
      return '23:00:00';
    }
    const progress =
      1 - Math.max(0, Math.min(1, snap.timeRemainingSec / NIGHT_DURATION_SECONDS));
    const totalMinutes = 18 * 60 + Math.floor(progress * 300); // 18:00 to 23:00
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    const ss = String(Math.floor((progress * 300 * 60) % 60)).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  private buildLiveTelemetry(snap: EconomySnapshot): LiveTelemetry {
    const stallTelemetry: Record<number, StallTelemetry> = {};
    for (const stall of snap.stalls) {
      stallTelemetry[stall.slotIndex] = {
        slotIndex: stall.slotIndex,
        queueCount: 0,
        status: 'idle',
      };
    }

    for (const cust of this.activeCustomers.values()) {
      const entry = stallTelemetry[cust.slotIndex];
      if (entry) {
        entry.queueCount += 1;
        entry.status = entry.queueCount >= 2 ? 'busy' : 'serving';
      }
    }

    const satisfactionRate = Math.min(
      99.9,
      Math.max(70, 82 + snap.popularity * 3.4 + snap.decorations.length * 1.2),
    );
    const satisfactionDelta = Number(
      ((snap.popularity - 1) * 0.4 + snap.decorations.length * 0.3).toFixed(1),
    );
    const trafficMultiplier =
      1 + snap.popularity * 0.25 + snap.decorations.length * 0.15;

    const busyStalls = Object.values(stallTelemetry).filter((s) => s.queueCount > 0).length;
    const activeTrucks = Math.min(3, Math.max(1, Math.ceil(snap.stalls.length / 3)));
    const activeCleaners = Math.min(4, Math.max(1, busyStalls));

    return {
      simulatedClock: this.getSimulatedClock(snap),
      satisfactionRate,
      satisfactionDelta,
      trafficMultiplier,
      lightingMode: this.lightingMode,
      isFollowingCustomer:
        this.world.isFollowingCustomer?.() ?? this.isFollowingCustomer,
      weather: {
        wind: this.lightingMode === 'dusk' ? '185° 6kt' : '273° 10kt',
        visibility: '10 km',
        temp: this.lightingMode === 'dusk' ? '26°C' : '19°C',
        pressure: '1013 hPa',
      },
      gse: {
        supplyTrucks: [activeTrucks, 3],
        cleaners: [activeCleaners, 4],
        stallLights: [snap.stalls.length, 8],
      },
      timelineEvents: [
        { id: 'ev-open', label: '開張迎客', progress: 0.12, kind: 'rush' },
        { id: 'ev-vip', label: '美食團進場', progress: 0.38, kind: 'vip' },
        { id: 'ev-tip', label: '小費高峰', progress: 0.65, kind: 'tip' },
        { id: 'ev-close', label: '夜間結算', progress: 0.9, kind: 'rush' },
      ],
      stallTelemetry,
      logs: [...this.marketLogs],
    };
  }
}

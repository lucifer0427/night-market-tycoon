import {
  DECORATION_CATALOG,
  NIGHT_DURATION_SECONDS,
  PRICING_STRATEGIES,
  STALL_CATALOG,
  TOTAL_SLOTS,
  getStallById,
  getUnitPrice,
  getUnitProfit,
  getUpgradeCost,
} from '../data/stalls';
import type {
  EconomySnapshot,
  LiveTelemetry,
  PlacedStall,
  PricingStrategy,
  UIActions,
} from '../types/game';

export interface HUDCallbacks {
  onOpenEncyclopedia?: () => void;
  onOpenTutorial?: () => void;
  onOpenDecoDrawer?: () => void;
  onOpenGacha?: () => void;
  onSelectSlot?: (slotIndex: number) => void;
}

type DrawerMode =
  | { type: 'none' }
  | { type: 'slot'; slotIndex: number }
  | { type: 'deco' };

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function createBtn(
  className: string,
  text: string,
  onClick: () => void,
): HTMLButtonElement {
  const btn = createEl('button', className, text);
  btn.type = 'button';
  btn.addEventListener('click', onClick);
  return btn;
}

export class HUD {
  private static readonly MAX_TOASTS = 3;

  private readonly root: HTMLElement;
  private readonly actions: UIActions;
  private readonly callbacks: HUDCallbacks;

  private readonly shellEl: HTMLDivElement;
  private readonly topBarEl: HTMLDivElement;
  private readonly telemetryGridEl: HTMLDivElement;
  private readonly leftPanelEl: HTMLElement;
  private readonly rightPanelEl: HTMLElement;
  private readonly stallBoardBodyEl: HTMLDivElement;
  private readonly marketLogBodyEl: HTMLDivElement;
  private readonly satisfactionValueEl: HTMLDivElement;
  private readonly salesTodayEl: HTMLSpanElement;
  private readonly profitTodayEl: HTMLSpanElement;
  private readonly trafficValueEl: HTMLSpanElement;
  private readonly tipBonusValueEl: HTMLSpanElement;
  private readonly slotDotsEl: HTMLDivElement;
  private readonly decoDotsEl: HTMLDivElement;
  private readonly mobileTelemetryBtnEl: HTMLButtonElement;

  private readonly bottomBarEl: HTMLDivElement;
  private readonly timelineFillEl: HTMLDivElement;
  private readonly toastContainerEl: HTMLDivElement;
  private readonly drawerHostEl: HTMLDivElement;

  private readonly coinsValueEl: HTMLSpanElement;
  private readonly tokensValueEl: HTMLSpanElement;
  private readonly popValueEl: HTMLSpanElement;
  private readonly nightLabelEl: HTMLSpanElement;
  private readonly clockValueEl: HTMLSpanElement;
  private readonly clockPhaseBadgeEl: HTMLSpanElement;
  private readonly timerTextEl: HTMLSpanElement;
  private readonly timerTrackEl: HTMLDivElement;
  private readonly timerFillEl: HTMLDivElement;
  private readonly followBtnEl: HTMLButtonElement;
  private readonly lightingBtnEl: HTMLButtonElement;
  private readonly muteBtnEl: HTMLButtonElement;

  private readonly bottomHintEl: HTMLSpanElement;
  private readonly startBtnEl: HTMLButtonElement;

  private drawerMode: DrawerMode = { type: 'none' };
  private renderedDrawerKey: string | null = null;
  private lastSnapshot: EconomySnapshot | null = null;
  private mobilePanelsOpen = false;
  private escapeListener: ((event: KeyboardEvent) => void) | null = null;

  constructor(
    root: HTMLElement,
    actions: UIActions,
    callbacks: HUDCallbacks = {},
  ) {
    this.root = root;
    this.actions = actions;
    this.callbacks = callbacks;

    this.root.replaceChildren();

    this.shellEl = createEl('div', 'hud-shell');
    this.topBarEl = createEl('div', 'hud-top-bar');
    this.telemetryGridEl = createEl('div', 'hud-telemetry-grid');
    this.bottomBarEl = createEl('div', 'hud-bottom-bar');
    this.toastContainerEl = createEl('div', 'hud-toast-container');
    this.drawerHostEl = createEl('div');

    // Build top bar DOM once to preserve focus across 0.15s ticks
    const statsGroup = createEl('div', 'hud-stats-group');

    const brandPill = createEl('div', 'hud-brand-pill');
    brandPill.append(
      createEl('span', 'hud-brand-icon', '🏮'),
      createEl('div', 'hud-brand-text-wrap'),
    );
    const brandTextWrap = brandPill.lastElementChild as HTMLDivElement;
    brandTextWrap.append(
      createEl('span', 'hud-brand-title', '臺灣夜市大亨'),
      createEl('span', 'hud-brand-sub', 'NIGHT MARKET · TPE'),
    );

    const coinsPill = createEl('div', 'hud-stat-pill');
    this.coinsValueEl = createEl('span', 'hud-stat-value', '$0');
    coinsPill.append(createEl('span', undefined, '💰 金幣'), this.coinsValueEl);

    const tokensPill = createEl('div', 'hud-stat-pill');
    this.tokensValueEl = createEl('span', 'hud-stat-value', '0');
    tokensPill.append(createEl('span', undefined, '🪙 代幣'), this.tokensValueEl);

    const popPill = createEl('div', 'hud-stat-pill');
    this.popValueEl = createEl('span', 'hud-stat-value', '1.0');
    popPill.append(createEl('span', undefined, '⭐ 夜市人氣'), this.popValueEl);

    const nightPill = createEl('div', 'hud-stat-pill hud-night-pill');
    const nightRow = createEl('div', 'hud-night-row');
    this.nightLabelEl = createEl('span', undefined, '🌙 第 1 夜');
    this.timerTextEl = createEl('span', 'hud-timer-text', '');
    this.timerTextEl.style.display = 'none';
    nightRow.append(this.nightLabelEl, this.timerTextEl);

    this.timerTrackEl = createEl('div', 'hud-timer-track');
    this.timerFillEl = createEl('div', 'hud-timer-fill');
    this.timerTrackEl.append(this.timerFillEl);
    this.timerTrackEl.style.display = 'none';
    nightPill.append(nightRow, this.timerTrackEl);

    const clockPill = createEl('div', 'hud-clock-pill');
    this.clockValueEl = createEl('span', 'hud-clock-time', '17:45:00');
    this.clockPhaseBadgeEl = createEl('span', 'hud-clock-badge', '備料中');
    clockPill.append(this.clockValueEl, this.clockPhaseBadgeEl);

    statsGroup.append(brandPill, coinsPill, tokensPill, popPill, nightPill, clockPill);

    const actionsGroup = createEl('div', 'hud-actions-group');

    this.followBtnEl = createBtn('hud-btn hud-btn-telemetry', '🎥 跟拍顧客', () => {
      this.actions.onToggleFollowCamera?.();
    });
    this.followBtnEl.setAttribute('aria-pressed', 'false');

    this.lightingBtnEl = createBtn('hud-btn hud-btn-telemetry', '🌗 自動日夜', () => {
      this.actions.onToggleLighting?.();
    });

    const gachaBtn = createBtn('hud-btn hud-btn-gacha', '🎁 扭蛋機', () => {
      this.callbacks.onOpenGacha?.();
    });

    const decoBtn = createBtn('hud-btn hud-btn-accent', '🏮 街道裝飾', () => {
      if (this.callbacks.onOpenDecoDrawer) {
        this.callbacks.onOpenDecoDrawer();
      } else if (this.lastSnapshot) {
        this.openDecoDrawer(this.lastSnapshot);
      }
    });

    const encycBtn = createBtn('hud-btn', '📖 圖鑑', () => {
      this.callbacks.onOpenEncyclopedia?.();
    });

    this.muteBtnEl = createBtn('hud-btn', '🔊 音效', () => {
      this.actions.onToggleMute();
    });
    this.muteBtnEl.setAttribute('aria-pressed', 'false');

    const tutorialBtn = createBtn('hud-btn', '❓ 新手說明', () => {
      this.callbacks.onOpenTutorial?.();
    });

    this.mobileTelemetryBtnEl = createBtn('hud-btn hud-btn-mobile-toggle', '📊 戰情', () => {
      this.mobilePanelsOpen = !this.mobilePanelsOpen;
      this.telemetryGridEl.classList.toggle('is-mobile-open', this.mobilePanelsOpen);
      this.mobileTelemetryBtnEl.setAttribute('aria-pressed', String(this.mobilePanelsOpen));
    });
    this.mobileTelemetryBtnEl.setAttribute('aria-pressed', 'false');

    actionsGroup.append(
      this.followBtnEl,
      this.lightingBtnEl,
      gachaBtn,
      decoBtn,
      encycBtn,
      this.muteBtnEl,
      tutorialBtn,
      this.mobileTelemetryBtnEl,
    );
    this.topBarEl.append(statsGroup, actionsGroup);

    // Left Panel: Stall Board + Live Market Log
    this.leftPanelEl = createEl('aside', 'hud-side-panel hud-left-panel');
    const stallSection = createEl('div', 'telemetry-section');
    const stallHeader = createEl('div', 'telemetry-header');
    stallHeader.append(
      createEl('span', 'telemetry-title', '攤位看板 STALLS'),
      createEl('span', 'telemetry-live-dot', '● LIVE'),
    );
    this.stallBoardBodyEl = createEl('div', 'stall-board-list');
    stallSection.append(stallHeader, this.stallBoardBodyEl);

    const logSection = createEl('div', 'telemetry-section telemetry-log-section');
    const logHeader = createEl('div', 'telemetry-header');
    logHeader.append(
      createEl('span', 'telemetry-title', '夜市通訊 MARKET LOG'),
      createEl('span', 'telemetry-sub', 'ATC FEED'),
    );
    this.marketLogBodyEl = createEl('div', 'market-log-list');
    logSection.append(logHeader, this.marketLogBodyEl);

    this.leftPanelEl.append(stallSection, logSection);

    // Right Panel: Satisfaction + Traffic + Slots/Deco Matrix
    this.rightPanelEl = createEl('aside', 'hud-side-panel hud-right-panel');

    const kpiSection = createEl('div', 'telemetry-section');
    const kpiHeader = createEl('div', 'telemetry-header');
    kpiHeader.append(
      createEl('span', 'telemetry-title', '顧客滿意度 OTP'),
      createEl('span', 'telemetry-sub', '即時營運'),
    );
    this.satisfactionValueEl = createEl('div', 'telemetry-kpi-big', '85.4%');
    const kpiSubGrid = createEl('div', 'telemetry-kv-grid');
    this.salesTodayEl = createEl('span', 'telemetry-kv-val', '0 份');
    this.profitTodayEl = createEl('span', 'telemetry-kv-val', '$0');
    const salesRow = createEl('div', 'telemetry-kv-item');
    salesRow.append(createEl('span', 'telemetry-kv-label', '今日銷量'), this.salesTodayEl);
    const profitRow = createEl('div', 'telemetry-kv-item');
    profitRow.append(createEl('span', 'telemetry-kv-label', '預估淨利'), this.profitTodayEl);
    kpiSubGrid.append(salesRow, profitRow);
    kpiSection.append(kpiHeader, this.satisfactionValueEl, kpiSubGrid);

    const envSection = createEl('div', 'telemetry-section');
    const envHeader = createEl('div', 'telemetry-header');
    envHeader.append(
      createEl('span', 'telemetry-title', '環境氣象 METAR'),
      createEl('span', 'telemetry-sub', '22°C · 微風'),
    );
    const envGrid = createEl('div', 'telemetry-kv-grid');
    this.trafficValueEl = createEl('span', 'telemetry-kv-val', '1.3x');
    this.tipBonusValueEl = createEl('span', 'telemetry-kv-val', '+$0');
    const trafficItem = createEl('div', 'telemetry-kv-item');
    trafficItem.append(createEl('span', 'telemetry-kv-label', '人潮倍率'), this.trafficValueEl);
    const tipItem = createEl('div', 'telemetry-kv-item');
    tipItem.append(createEl('span', 'telemetry-kv-label', '小費加成'), this.tipBonusValueEl);
    envGrid.append(trafficItem, tipItem);
    envSection.append(envHeader, envGrid);

    const facilitySection = createEl('div', 'telemetry-section');
    const facilityHeader = createEl('div', 'telemetry-header');
    facilityHeader.append(
      createEl('span', 'telemetry-title', '攤位與設施 GSE'),
      createEl('span', 'telemetry-sub', '8 格位'),
    );
    this.slotDotsEl = createEl('div', 'telemetry-dots-row');
    this.decoDotsEl = createEl('div', 'telemetry-deco-row');
    facilitySection.append(facilityHeader, this.slotDotsEl, this.decoDotsEl);

    this.rightPanelEl.append(kpiSection, envSection, facilitySection);
    this.telemetryGridEl.append(this.leftPanelEl, this.rightPanelEl);

    // Build bottom bar DOM once (Timeline + CTA)
    const bottomCard = createEl('div', 'hud-bottom-card');
    const timelineWrap = createEl('div', 'hud-timeline-wrap');
    const timelineLabels = createEl('div', 'hud-timeline-labels');
    timelineLabels.append(
      createEl('span', undefined, '18:00 開張'),
      createEl('span', 'hud-timeline-now', 'NOW'),
      createEl('span', undefined, '23:00 打烊'),
    );
    const timelineTrack = createEl('div', 'hud-timeline-track');
    this.timelineFillEl = createEl('div', 'hud-timeline-fill');
    timelineTrack.append(this.timelineFillEl);
    this.bottomHintEl = createEl('span', 'hud-bottom-hint', '');
    timelineWrap.append(timelineLabels, timelineTrack, this.bottomHintEl);

    this.startBtnEl = createBtn('btn-primary-cta', '🌙 夜市開張！', () => {
      this.closeDrawer();
      this.actions.onStartNight();
    });
    bottomCard.append(timelineWrap, this.startBtnEl);
    this.bottomBarEl.append(bottomCard);

    this.shellEl.append(this.topBarEl, this.telemetryGridEl, this.bottomBarEl);
    this.root.append(this.shellEl, this.toastContainerEl, this.drawerHostEl);
  }

  public render(snapshot: EconomySnapshot, telemetry?: LiveTelemetry): void {
    this.lastSnapshot = snapshot;
    this.renderTopBar(snapshot, telemetry);
    this.renderTelemetryPanels(snapshot, telemetry);
    this.renderBottomBar(snapshot);

    if (this.drawerMode.type !== 'none') {
      const drawerKey =
        this.drawerMode.type === 'slot'
          ? `slot:${this.drawerMode.slotIndex}:${snapshot.phase}`
          : `deco:${snapshot.phase}`;
      if (
        snapshot.phase === 'open' &&
        this.drawerHostEl.childElementCount > 0 &&
        this.renderedDrawerKey === drawerKey
      ) {
        return;
      }

      if (this.drawerMode.type === 'slot') {
        this.renderSlotDrawer(this.drawerMode.slotIndex, snapshot);
      } else {
        this.renderDecoDrawer(snapshot);
      }
    }
  }

  public openSlotDrawer(slotIndex: number, snapshot: EconomySnapshot): void {
    this.lastSnapshot = snapshot;
    this.drawerMode = { type: 'slot', slotIndex };
    this.ensureEscapeListener();
    this.renderSlotDrawer(slotIndex, snapshot);
  }

  public openDecoDrawer(snapshot: EconomySnapshot): void {
    this.lastSnapshot = snapshot;
    this.drawerMode = { type: 'deco' };
    this.ensureEscapeListener();
    this.renderDecoDrawer(snapshot);
  }

  public closeDrawer(): void {
    this.removeEscapeListener();
    this.drawerMode = { type: 'none' };
    this.renderedDrawerKey = null;
    this.drawerHostEl.replaceChildren();
  }

  public showToast(message: string): void {
    while (this.toastContainerEl.childElementCount >= HUD.MAX_TOASTS) {
      this.toastContainerEl.firstElementChild?.remove();
    }
    const toast = createEl('div', 'hud-toast', message);
    toast.setAttribute('role', 'status');
    this.toastContainerEl.appendChild(toast);

    window.setTimeout(() => {
      toast.remove();
    }, 2800);
  }

  private renderTopBar(snapshot: EconomySnapshot, telemetry?: LiveTelemetry): void {
    this.coinsValueEl.textContent = `$${snapshot.coins}`;
    this.tokensValueEl.textContent = `${snapshot.gachaTokens}`;
    this.popValueEl.textContent = snapshot.popularity.toFixed(1);
    this.nightLabelEl.textContent = `🌙 第 ${snapshot.day} 夜`;

    const clockText =
      telemetry?.simulatedClock ??
      (snapshot.phase === 'open' ? '20:30:00' : snapshot.phase === 'summary' ? '23:00:00' : '17:45:00');
    this.clockValueEl.textContent = clockText;
    this.clockPhaseBadgeEl.textContent =
      snapshot.phase === 'open' ? 'LIVE 營業' : snapshot.phase === 'summary' ? '結算中' : '備料中';
    this.clockPhaseBadgeEl.className =
      snapshot.phase === 'open'
        ? 'hud-clock-badge is-live'
        : 'hud-clock-badge';

    const lightingMode = telemetry?.lightingMode ?? 'auto';
    this.lightingBtnEl.textContent =
      lightingMode === 'dusk' ? '🌇 黃昏視角' : lightingMode === 'night' ? '🌃 深夜燈火' : '🌗 自動日夜';

    const following = telemetry?.isFollowingCustomer ?? false;
    this.followBtnEl.setAttribute('aria-pressed', String(following));
    this.followBtnEl.classList.toggle('is-active', following);
    this.followBtnEl.textContent = following ? '🎯 跟拍中' : '🎥 跟拍顧客';

    if (snapshot.phase === 'open') {
      const sec = Math.max(0, Math.ceil(snapshot.timeRemainingSec));
      this.timerTextEl.textContent = `${sec} 秒`;
      this.timerTextEl.style.display = '';

      const pct = Math.max(
        0,
        Math.min(100, (snapshot.timeRemainingSec / NIGHT_DURATION_SECONDS) * 100),
      );
      this.timerFillEl.style.width = `${pct.toFixed(1)}%`;
      this.timerTrackEl.style.display = '';
    } else {
      this.timerTextEl.style.display = 'none';
      this.timerTrackEl.style.display = 'none';
    }

    const muteLabel = snapshot.soundMuted ? '🔇 靜音' : '🔊 音效';
    this.muteBtnEl.textContent = muteLabel;
    this.muteBtnEl.setAttribute('aria-pressed', String(snapshot.soundMuted));
  }

  private renderTelemetryPanels(
    snapshot: EconomySnapshot,
    telemetry?: LiveTelemetry,
  ): void {
    // 1. Stall Live Board (8 slots)
    const stallBySlot = new Map<number, PlacedStall>(
      snapshot.stalls.map((s) => [s.slotIndex, s]),
    );
    const stallRows: HTMLElement[] = [];
    for (let i = 0; i < TOTAL_SLOTS; i++) {
      const placed = stallBySlot.get(i);
      const row = createEl('button', placed ? 'stall-board-row' : 'stall-board-row is-empty');
      row.type = 'button';
      row.addEventListener('click', () => {
        this.callbacks.onSelectSlot?.(i);
      });

      const slotTag = createEl('span', 'stall-board-slot', `#${i + 1}`);
      if (placed) {
        const def = getStallById(placed.stallId);
        const nameEl = createEl('span', 'stall-board-name', `${def.icon} ${def.name}`);
        const lvEl = createEl('span', 'stall-board-lv', `Lv.${placed.level}`);
        const t = telemetry?.stallTelemetry[i];
        let badgeText = snapshot.phase === 'open' ? '待客中' : '備料中';
        let badgeClass = 'stall-status-badge';
        if (snapshot.phase === 'open' && t) {
          if (t.status === 'busy') {
            badgeText = `排隊 ${t.queueCount}`;
            badgeClass = 'stall-status-badge is-busy';
          } else if (t.status === 'serving') {
            badgeText = '熱賣中';
            badgeClass = 'stall-status-badge is-serving';
          }
        }
        row.append(slotTag, nameEl, lvEl, createEl('span', badgeClass, badgeText));
      } else {
        row.append(
          slotTag,
          createEl('span', 'stall-board-name', '空地待招租'),
          createEl('span', 'stall-board-lv', '--'),
          createEl('span', 'stall-status-badge is-empty', '可建造'),
        );
      }
      stallRows.push(row);
    }
    this.stallBoardBodyEl.replaceChildren(...stallRows);

    // 2. Market Live Log
    const logs = telemetry?.logs ?? [];
    if (logs.length === 0) {
      this.marketLogBodyEl.replaceChildren(
        createEl('div', 'market-log-empty', '等待夜市開張訊號...'),
      );
    } else {
      const logNodes = logs.slice(0, 8).map((entry) => {
        const item = createEl('div', `market-log-item is-${entry.type}`);
        item.append(
          createEl('span', 'market-log-time', entry.timeLabel),
          createEl('span', 'market-log-msg', entry.message),
        );
        return item;
      });
      this.marketLogBodyEl.replaceChildren(...logNodes);
    }

    // 3. Right Panel KPI & Facility Status
    const satisfaction = telemetry?.satisfactionRate ?? Math.min(99.9, 82 + snapshot.popularity * 3.4);
    this.satisfactionValueEl.textContent = `${satisfaction.toFixed(1)}%`;
    this.salesTodayEl.textContent = `${snapshot.currentLedger.totalSales} 份`;
    const estProfit =
      snapshot.currentLedger.totalRevenue +
      snapshot.currentLedger.bonusTips -
      snapshot.currentLedger.ingredientCost -
      snapshot.currentLedger.cleaningFee;
    this.profitTodayEl.textContent = `${estProfit >= 0 ? '+' : ''}$${estProfit}`;

    const traffic = telemetry?.trafficMultiplier ?? 1 + snapshot.popularity * 0.25;
    this.trafficValueEl.textContent = `${traffic.toFixed(1)}x`;
    const tipBonus = snapshot.decorations.reduce(
      (sum, id) => sum + (DECORATION_CATALOG.find((d) => d.id === id)?.tipBonus ?? 0),
      0,
    );
    this.tipBonusValueEl.textContent = `+$${tipBonus}`;

    const dotNodes: HTMLElement[] = [];
    for (let i = 0; i < TOTAL_SLOTS; i++) {
      const hasStall = stallBySlot.has(i);
      const dot = createEl('span', hasStall ? 'telemetry-slot-dot is-filled' : 'telemetry-slot-dot');
      dot.title = `攤位 #${i + 1}`;
      dotNodes.push(dot);
    }
    dotNodes.push(createEl('span', 'telemetry-dots-count', `${snapshot.stalls.length}/${TOTAL_SLOTS}`));
    this.slotDotsEl.replaceChildren(...dotNodes);

    const decoNodes = DECORATION_CATALOG.map((deco) => {
      const owned = snapshot.decorations.includes(deco.id);
      return createEl(
        'span',
        owned ? 'telemetry-deco-chip is-owned' : 'telemetry-deco-chip',
        `${deco.icon} ${deco.name}`,
      );
    });
    this.decoDotsEl.replaceChildren(...decoNodes);
  }

  private renderBottomBar(snapshot: EconomySnapshot): void {
    const progressPct =
      snapshot.phase === 'open'
        ? Math.max(
            0,
            Math.min(
              100,
              ((NIGHT_DURATION_SECONDS - snapshot.timeRemainingSec) /
                NIGHT_DURATION_SECONDS) *
                100,
            ),
          )
        : snapshot.phase === 'summary'
          ? 100
          : 0;
    this.timelineFillEl.style.width = `${progressPct.toFixed(1)}%`;

    if (snapshot.phase === 'prep') {
      this.bottomHintEl.textContent =
        snapshot.stalls.length === 0
          ? '👆 點擊發光空地擺出第一個攤位吧！'
          : '✨ 擺好攤位或裝飾街道後，就能開張迎客囉！';
      this.startBtnEl.style.display = '';
    } else if (snapshot.phase === 'open') {
      const sec = Math.max(0, Math.ceil(snapshot.timeRemainingSec));
      this.bottomHintEl.textContent = `⏰ 營業倒數 ${sec} 秒 ｜ ✨ 看到攤位上方冒出金幣氣泡時，快點擊收小費！`;
      this.startBtnEl.style.display = 'none';
    } else {
      this.bottomHintEl.textContent = '📊 今日營業結束，來看看帳本吧！';
      this.startBtnEl.style.display = 'none';
    }
  }

  private renderSlotDrawer(slotIndex: number, snapshot: EconomySnapshot): void {
    const placed = snapshot.stalls.find((s) => s.slotIndex === slotIndex);
    const title = placed
      ? `${getStallById(placed.stallId).icon} ${getStallById(placed.stallId).name}（攤位 #${slotIndex + 1}）`
      : `✨ 空攤位 #${slotIndex + 1} — 選擇要擺設的攤位`;

    const { backdrop, body } = this.createDrawerShell(title);

    if (snapshot.phase !== 'prep') {
      body.append(
        createEl(
          'div',
          'drawer-notice',
          '⏰ 夜市營業中！為了不影響客人點餐，打烊後才能擺攤、升級或調整價格喔。',
        ),
      );
    }

    if (!placed) {
      const grid = createEl('div', 'catalog-grid');
      for (const stall of STALL_CATALOG) {
        const card = createEl('div', 'catalog-card');

        const head = createEl('div', 'catalog-card-head');
        head.append(createEl('span', 'catalog-icon', stall.icon));

        const info = createEl('div');
        const nameRow = createEl('div', 'catalog-name-row');
        nameRow.append(
          createEl('span', 'catalog-name', stall.name),
          createEl('span', 'catalog-badge', stall.categoryLabel),
        );

        const unitPrice = getUnitPrice(stall.id, 'standard');
        const unitProfit = getUnitProfit(stall.id, 'standard');
        const profitLine = createEl(
          'div',
          'catalog-profit',
          `售價 $${unitPrice} − 成本 $${stall.unitCost} = 每份賺 $${unitProfit}`,
        );
        info.append(nameRow, profitLine);
        head.append(info);

        const isPrep = snapshot.phase === 'prep';
        const missing = stall.buildCost - snapshot.coins;
        let btnLabel = `擺設攤位 $${stall.buildCost}`;
        let canClick = isPrep && missing <= 0;

        if (!isPrep) {
          btnLabel = '營業中暫停擺設';
        } else if (missing > 0) {
          btnLabel = `擺設 $${stall.buildCost}（還差 $${missing}）`;
        }

        const btn = createBtn(
          canClick ? 'btn-card-action' : 'btn-card-action is-disabled',
          btnLabel,
          () => {
            this.actions.onBuildStall(slotIndex, stall.id);
          },
        );
        btn.disabled = !canClick;

        card.append(head, btn);
        grid.append(card);
      }
      body.append(grid);
    } else {
      this.appendBuiltStallControls(body, placed, snapshot);
    }

    const prevScrollTop =
      this.drawerHostEl.querySelector<HTMLElement>('.drawer-body')?.scrollTop ?? 0;
    this.renderedDrawerKey = `slot:${slotIndex}:${snapshot.phase}`;
    this.drawerHostEl.replaceChildren(backdrop);
    body.scrollTop = prevScrollTop;
  }

  private appendBuiltStallControls(
    body: HTMLElement,
    placed: PlacedStall,
    snapshot: EconomySnapshot,
  ): void {
    const def = getStallById(placed.stallId);
    const isPrep = snapshot.phase === 'prep';

    // Interactive Mini-Game Section (Available in prep and open phases!)
    const miniGameSection = createEl('div', 'manage-section manage-minigame-section');
    miniGameSection.append(
      createEl(
        'h3',
        'manage-section-title',
        `🎮 親自顧攤玩「${def.name}」小遊戲（賺金幣 ＋ 🪙 扭蛋代幣！）`,
      ),
    );
    const playMiniGameBtn = createBtn(
      'btn-primary-cta btn-minigame-launch',
      `🎮 進入 ${def.icon} ${def.name} 小遊戲！`,
      () => {
        this.closeDrawer();
        this.actions.onPlayMiniGame?.(placed.slotIndex);
      },
    );
    miniGameSection.append(playMiniGameBtn);
    body.append(miniGameSection);

    // Level & Upgrade Section
    const upgradeSection = createEl('div', 'manage-section');
    upgradeSection.append(
      createEl(
        'h3',
        'manage-section-title',
        `⭐ 攤位等級：Lv.${placed.level} / 3（出餐速度提升、人氣 +${def.popularityBonuses[placed.level - 1].toFixed(2)}）`,
      ),
    );

    const upgradeCost = getUpgradeCost(placed.stallId, placed.level);
    if (upgradeCost === null) {
      upgradeSection.append(
        createEl('div', 'max-level-badge', '🌟 已滿級 (Lv.3) — 最高等級！'),
      );
    } else {
      const missing = upgradeCost - snapshot.coins;
      let btnLabel = `升級至 Lv.${placed.level + 1}（$${upgradeCost}）`;
      const canUpgrade = isPrep && missing <= 0;
      if (!isPrep) {
        btnLabel = `營業中無法升級（需 $${upgradeCost}）`;
      } else if (missing > 0) {
        btnLabel = `升級還差 $${missing}（需 $${upgradeCost}）`;
      }

      const upgradeBtn = createBtn(
        canUpgrade ? 'btn-card-action' : 'btn-card-action is-disabled',
        btnLabel,
        () => {
          this.actions.onUpgradeStall(placed.slotIndex);
        },
      );
      upgradeBtn.disabled = !canUpgrade;
      upgradeSection.append(upgradeBtn);
    }

    // Pricing Strategy Section
    const pricingSection = createEl('div', 'manage-section');
    pricingSection.append(
      createEl('h3', 'manage-section-title', '🏷️ 選擇定價策略（即時試算每份利潤）'),
    );

    const pillsWrap = createEl('div', 'pricing-pills');
    const strategies: readonly PricingStrategy[] = [
      'budget',
      'standard',
      'premium',
    ];

    for (const strategy of strategies) {
      const stratDef = PRICING_STRATEGIES[strategy];
      const isActive = placed.pricingStrategy === strategy;
      const unitPrice = getUnitPrice(placed.stallId, strategy);
      const unitProfit = getUnitProfit(placed.stallId, strategy);

      const pill = createEl(
        'button',
        isActive ? 'pricing-pill is-active' : 'pricing-pill',
      );
      pill.type = 'button';
      pill.disabled = !isPrep;
      pill.setAttribute('aria-pressed', String(isActive));

      pill.append(
        createEl('span', 'pricing-pill-label', stratDef.label),
        createEl('span', 'pricing-pill-meta', `售價 $${unitPrice}`),
        createEl('span', 'pricing-pill-meta', `每份賺 $${unitProfit}`),
      );

      pill.addEventListener('click', () => {
        this.actions.onSetPricing(placed.slotIndex, strategy);
      });
      pillsWrap.append(pill);
    }

    const activeDesc = PRICING_STRATEGIES[placed.pricingStrategy].description;
    pricingSection.append(
      pillsWrap,
      createEl('div', 'catalog-profit', `目前策略：${activeDesc}`),
    );

    body.append(upgradeSection, pricingSection);
  }

  private renderDecoDrawer(snapshot: EconomySnapshot): void {
    const { backdrop, body } = this.createDrawerShell('🏮 街道裝飾商店');

    if (snapshot.phase !== 'prep') {
      body.append(
        createEl(
          'div',
          'drawer-notice',
          '⏰ 夜市營業中！打烊後再來佈置街道裝飾吧。',
        ),
      );
    }

    const grid = createEl('div', 'catalog-grid');
    for (const deco of DECORATION_CATALOG) {
      const card = createEl('div', 'catalog-card');
      const head = createEl('div', 'catalog-card-head');
      head.append(createEl('span', 'catalog-icon', deco.icon));

      const info = createEl('div');
      const nameRow = createEl('div', 'catalog-name-row');
      nameRow.append(createEl('span', 'catalog-name', deco.name));

      const bonusText = `⭐ +${deco.popularityBonus.toFixed(1)} 人氣 ｜ 💰 小費 +$${deco.tipBonus}`;
      info.append(
        nameRow,
        createEl('div', 'catalog-profit', bonusText),
        createEl('div', 'catalog-profit', deco.description),
      );
      head.append(info);

      const isOwned = snapshot.decorations.includes(deco.id);
      const isPrep = snapshot.phase === 'prep';
      const missing = deco.cost - snapshot.coins;

      let btnClass = 'btn-card-action';
      let btnLabel = `購買裝飾 $${deco.cost}`;
      let disabled = false;

      if (isOwned) {
        btnClass = 'btn-card-action is-owned';
        btnLabel = '✅ 已購買';
        disabled = true;
      } else if (!isPrep) {
        btnClass = 'btn-card-action is-disabled';
        btnLabel = '營業中暫停購買';
        disabled = true;
      } else if (missing > 0) {
        btnClass = 'btn-card-action is-disabled';
        btnLabel = `還差 $${missing}`;
        disabled = true;
      }

      const btn = createBtn(btnClass, btnLabel, () => {
        this.actions.onBuyDecoration(deco.id);
      });
      btn.disabled = disabled;

      card.append(head, btn);
      grid.append(card);
    }

    body.append(grid);
    const prevScrollTop =
      this.drawerHostEl.querySelector<HTMLElement>('.drawer-body')?.scrollTop ?? 0;
    this.renderedDrawerKey = `deco:${snapshot.phase}`;
    this.drawerHostEl.replaceChildren(backdrop);
    body.scrollTop = prevScrollTop;
  }

  private ensureEscapeListener(): void {
    if (this.escapeListener) {
      return;
    }
    this.escapeListener = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented && this.drawerMode.type !== 'none') {
        this.closeDrawer();
      }
    };
    window.addEventListener('keydown', this.escapeListener);
  }

  private removeEscapeListener(): void {
    if (!this.escapeListener) {
      return;
    }
    window.removeEventListener('keydown', this.escapeListener);
    this.escapeListener = null;
  }

  private createDrawerShell(titleText: string): {
    backdrop: HTMLDivElement;
    body: HTMLDivElement;
  } {
    const backdrop = createEl('div', 'hud-drawer-backdrop');
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) {
        this.closeDrawer();
      }
    });

    const drawer = createEl('div', 'hud-drawer');
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-label', titleText);

    const header = createEl('div', 'drawer-header');
    const title = createEl('h2', 'drawer-title', titleText);
    const closeBtn = createBtn('btn-close-circle', '✕', () => {
      this.closeDrawer();
    });
    closeBtn.setAttribute('aria-label', '關閉面板');

    header.append(title, closeBtn);

    const body = createEl('div', 'drawer-body');
    drawer.append(header, body);
    backdrop.append(drawer);

    return { backdrop, body };
  }
}

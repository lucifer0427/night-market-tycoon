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
  private readonly laneMainStatusEl: HTMLSpanElement;
  private readonly laneLoopStatusEl: HTMLSpanElement;
  private readonly metarWindEl: HTMLSpanElement;
  private readonly metarVisEl: HTMLSpanElement;
  private readonly metarTempEl: HTMLSpanElement;
  private readonly metarPresEl: HTMLSpanElement;
  private readonly satisfactionValueEl: HTMLSpanElement;
  private readonly satisfactionDeltaEl: HTMLSpanElement;
  private readonly salesTodayEl: HTMLSpanElement;
  private readonly profitTodayEl: HTMLSpanElement;
  private readonly gseBodyEl: HTMLDivElement;

  private readonly bottomBarEl: HTMLDivElement;
  private readonly timelineTrackEl: HTMLDivElement;
  private readonly timelineFillEl: HTMLDivElement;
  private readonly timelineNowLineEl: HTMLDivElement;
  private readonly timelineEventsEl: HTMLDivElement;
  private readonly toastContainerEl: HTMLDivElement;
  private readonly drawerHostEl: HTMLDivElement;

  private readonly coinsValueEl: HTMLSpanElement;
  private readonly popValueEl: HTMLSpanElement;
  private readonly nightLabelEl: HTMLSpanElement;
  private readonly clockValueEl: HTMLSpanElement;
  private readonly clockSubEl: HTMLSpanElement;
  private readonly followBtnEl: HTMLButtonElement;
  private readonly lightingBtnEl: HTMLButtonElement;
  private readonly menuBtnEl: HTMLButtonElement;
  private readonly menuDropdownEl: HTMLDivElement;
  private readonly muteMenuBtnEl: HTMLButtonElement;
  private readonly mobileTelemetryMenuBtnEl: HTMLButtonElement;

  private readonly bottomHintEl: HTMLSpanElement;
  private readonly startBtnEl: HTMLButtonElement;

  private drawerMode: DrawerMode = { type: 'none' };
  private renderedDrawerKey: string | null = null;
  private lastSnapshot: EconomySnapshot | null = null;
  private menuOpen = false;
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

    // === 1. Ultra-Clean Single-Line Top Bar ===
    const leftGroup = createEl('div', 'hud-top-left');

    const brandPill = createEl('div', 'hud-brand-pill');
    brandPill.append(createEl('span', 'hud-brand-icon', '🏮'));
    const brandTextWrap = createEl('div', 'hud-brand-text-wrap');
    brandTextWrap.append(
      createEl('span', 'hud-brand-title', '臺灣夜市大亨'),
      createEl('span', 'hud-brand-sub', 'NIGHTMARKET · TPE'),
    );
    brandPill.append(brandTextWrap);

    const compactStats = createEl('div', 'hud-compact-stats');
    this.nightLabelEl = createEl('span', 'hud-compact-chip is-night', '第1夜');
    this.coinsValueEl = createEl('span', 'hud-compact-chip is-coins', '$0');
    this.popValueEl = createEl('span', 'hud-compact-chip is-pop', '★ 1.0');
    compactStats.append(this.nightLabelEl, this.coinsValueEl, this.popValueEl);

    leftGroup.append(brandPill, compactStats);

    const clockPill = createEl('div', 'hud-clock-pill');
    this.clockValueEl = createEl('span', 'hud-clock-time', '17:45:00');
    this.clockSubEl = createEl('span', 'hud-clock-sub', '本地時間\n夜間運行');
    clockPill.append(this.clockValueEl, this.clockSubEl);

    const actionsGroup = createEl('div', 'hud-actions-group');

    this.followBtnEl = createBtn('hud-btn hud-btn-telemetry', '🎥 跟拍巡街', () => {
      this.actions.onToggleFollowCamera?.();
    });
    this.followBtnEl.setAttribute('aria-pressed', 'false');

    this.lightingBtnEl = createBtn('hud-btn hud-btn-telemetry', '☀️ 切換白天', () => {
      this.actions.onToggleLighting?.();
    });

    const menuWrap = createEl('div', 'hud-menu-wrap');
    this.menuBtnEl = createBtn('hud-btn hud-btn-menu', '⚙️ 選單', () => {
      this.menuOpen = !this.menuOpen;
      this.menuDropdownEl.classList.toggle('is-open', this.menuOpen);
      this.menuBtnEl.setAttribute('aria-expanded', String(this.menuOpen));
    });
    this.menuBtnEl.setAttribute('aria-expanded', 'false');

    this.menuDropdownEl = createEl('div', 'hud-menu-dropdown');

    const gachaBtn = createBtn('hud-menu-item', '🎁 扭蛋機', () => {
      this.closeMenu();
      this.callbacks.onOpenGacha?.();
    });
    const decoBtn = createBtn('hud-menu-item', '🏮 街道裝飾', () => {
      this.closeMenu();
      if (this.callbacks.onOpenDecoDrawer) {
        this.callbacks.onOpenDecoDrawer();
      } else if (this.lastSnapshot) {
        this.openDecoDrawer(this.lastSnapshot);
      }
    });
    const encycBtn = createBtn('hud-menu-item', '📖 文化圖鑑', () => {
      this.closeMenu();
      this.callbacks.onOpenEncyclopedia?.();
    });
    this.muteMenuBtnEl = createBtn('hud-menu-item', '🔊 音效：開啟', () => {
      this.actions.onToggleMute();
    });
    const tutorialBtn = createBtn('hud-menu-item', '❓ 新手說明', () => {
      this.closeMenu();
      this.callbacks.onOpenTutorial?.();
    });
    this.mobileTelemetryMenuBtnEl = createBtn('hud-menu-item is-mobile-only', '📊 展開戰情面板', () => {
      this.closeMenu();
      this.mobilePanelsOpen = !this.mobilePanelsOpen;
      this.telemetryGridEl.classList.toggle('is-mobile-open', this.mobilePanelsOpen);
      this.mobileTelemetryMenuBtnEl.textContent = this.mobilePanelsOpen
        ? '📊 收合戰情面板'
        : '📊 展開戰情面板';
    });

    this.menuDropdownEl.append(
      this.mobileTelemetryMenuBtnEl,
      gachaBtn,
      decoBtn,
      encycBtn,
      this.muteMenuBtnEl,
      tutorialBtn,
    );
    menuWrap.append(this.menuBtnEl, this.menuDropdownEl);

    actionsGroup.append(this.followBtnEl, this.lightingBtnEl, menuWrap);
    this.topBarEl.append(leftGroup, clockPill, actionsGroup);

    // === 2. Left Panel: FIDS Stall Board + ATC Market Log ===
    this.leftPanelEl = createEl('aside', 'hud-side-panel hud-left-panel');
    const stallSection = createEl('div', 'telemetry-section');
    const stallHeader = createEl('div', 'telemetry-header');
    stallHeader.append(
      createEl('span', 'telemetry-title', '攤位看板 FIDS'),
      createEl('span', 'telemetry-live-dot', '● LIVE'),
    );
    this.stallBoardBodyEl = createEl('div', 'stall-board-list');
    stallSection.append(stallHeader, this.stallBoardBodyEl);

    const logSection = createEl('div', 'telemetry-section telemetry-log-section');
    const logHeader = createEl('div', 'telemetry-header');
    logHeader.append(
      createEl('span', 'telemetry-title', '夜市廣播 ATC'),
      createEl('span', 'telemetry-sub', 'LIVE'),
    );
    this.marketLogBodyEl = createEl('div', 'market-log-list');
    logSection.append(logHeader, this.marketLogBodyEl);

    this.leftPanelEl.append(stallSection, logSection);

    // === 3. Right Panel: LANE + METAR + OTP + GSE ===
    this.rightPanelEl = createEl('aside', 'hud-side-panel hud-right-panel');

    // LANE
    const laneSection = createEl('div', 'telemetry-section');
    const laneHeader = createEl('div', 'telemetry-header');
    laneHeader.append(
      createEl('span', 'telemetry-title', '動線狀態 LANE'),
      createEl('span', 'telemetry-sub', 'TPE-NM'),
    );
    const laneList = createEl('div', 'lane-status-list');
    this.laneMainStatusEl = createEl('span', 'lane-badge is-active', '● 待命');
    this.laneLoopStatusEl = createEl('span', 'lane-badge is-active', '● 運行中');
    const laneRow1 = createEl('div', 'lane-row');
    laneRow1.append(createEl('span', 'lane-code', 'M1'), createEl('span', 'lane-name', '主街人流'), this.laneMainStatusEl);
    const laneRow2 = createEl('div', 'lane-row');
    laneRow2.append(createEl('span', 'lane-code', 'R2'), createEl('span', 'lane-name', '外環補給'), this.laneLoopStatusEl);
    laneList.append(laneRow1, laneRow2);
    laneSection.append(laneHeader, laneList);

    // METAR
    const metarSection = createEl('div', 'telemetry-section');
    const metarHeader = createEl('div', 'telemetry-header');
    metarHeader.append(createEl('span', 'telemetry-title', '天氣 METAR'));
    const metarGrid = createEl('div', 'metar-grid');
    this.metarWindEl = createEl('span', 'metar-val', '273° 10kt');
    this.metarVisEl = createEl('span', 'metar-val', '10 km');
    this.metarTempEl = createEl('span', 'metar-val', '19°C');
    this.metarPresEl = createEl('span', 'metar-val', '1013 hPa');
    const m1 = createEl('div', 'metar-item');
    m1.append(createEl('span', 'metar-label', '風向風速'), this.metarWindEl);
    const m2 = createEl('div', 'metar-item');
    m2.append(createEl('span', 'metar-label', '能見度'), this.metarVisEl);
    const m3 = createEl('div', 'metar-item');
    m3.append(createEl('span', 'metar-label', '氣溫'), this.metarTempEl);
    const m4 = createEl('div', 'metar-item');
    m4.append(createEl('span', 'metar-label', '氣壓'), this.metarPresEl);
    metarGrid.append(m1, m2, m3, m4);
    metarSection.append(metarHeader, metarGrid);

    // OTP
    const kpiSection = createEl('div', 'telemetry-section');
    const kpiHeader = createEl('div', 'telemetry-header');
    kpiHeader.append(createEl('span', 'telemetry-title', '滿意度 OTP'));
    const otpRow = createEl('div', 'otp-hero-row');
    this.satisfactionValueEl = createEl('span', 'telemetry-kpi-big', '85.4%');
    this.satisfactionDeltaEl = createEl('span', 'otp-delta', '▲ 0.0');
    otpRow.append(this.satisfactionValueEl, this.satisfactionDeltaEl);
    const otpSub = createEl('div', 'otp-sub-rows');
    this.salesTodayEl = createEl('span', 'otp-sub-val', '0');
    this.profitTodayEl = createEl('span', 'otp-sub-val', '$0');
    const sub1 = createEl('div', 'otp-sub-row');
    sub1.append(createEl('span', 'otp-sub-label', '今日銷量'), this.salesTodayEl);
    const sub2 = createEl('div', 'otp-sub-row');
    sub2.append(createEl('span', 'otp-sub-label', '預估淨利'), this.profitTodayEl);
    otpSub.append(sub1, sub2);
    kpiSection.append(kpiHeader, otpRow, otpSub);

    // GSE
    const gseSection = createEl('div', 'telemetry-section');
    const gseHeader = createEl('div', 'telemetry-header');
    gseHeader.append(createEl('span', 'telemetry-title', '地勤車隊 GSE'));
    this.gseBodyEl = createEl('div', 'gse-list');
    gseSection.append(gseHeader, this.gseBodyEl);

    this.rightPanelEl.append(laneSection, metarSection, kpiSection, gseSection);
    this.telemetryGridEl.append(this.leftPanelEl, this.rightPanelEl);

    // === 4. Bottom Full-Width Timeline + CTA ===
    const bottomCard = createEl('div', 'hud-bottom-card');
    const timelineLegend = createEl('div', 'hud-timeline-legend');
    timelineLegend.append(
      createEl('span', 'timeline-legend-title', '時間軸'),
      createEl('span', 'timeline-legend-dot is-rush', '● 營業'),
      createEl('span', 'timeline-legend-dot is-vip', '● 美食團'),
    );

    const timelineWrap = createEl('div', 'hud-timeline-wrap');
    const timelineLabels = createEl('div', 'hud-timeline-labels');
    timelineLabels.append(
      createEl('span', undefined, '18:00'),
      createEl('span', undefined, '19:30'),
      createEl('span', 'hud-timeline-now', 'NOW'),
      createEl('span', undefined, '21:30'),
      createEl('span', undefined, '23:00'),
    );
    this.timelineTrackEl = createEl('div', 'hud-timeline-track');
    this.timelineFillEl = createEl('div', 'hud-timeline-fill');
    this.timelineNowLineEl = createEl('div', 'hud-timeline-now-line');
    this.timelineEventsEl = createEl('div', 'hud-timeline-events');
    this.timelineTrackEl.append(
      this.timelineFillEl,
      this.timelineEventsEl,
      this.timelineNowLineEl,
    );
    this.bottomHintEl = createEl('span', 'hud-bottom-hint', '');
    timelineWrap.append(timelineLabels, this.timelineTrackEl, this.bottomHintEl);

    this.startBtnEl = createBtn('btn-primary-cta', '🌙 夜市開張！', () => {
      this.closeDrawer();
      this.actions.onStartNight();
    });
    bottomCard.append(timelineLegend, timelineWrap, this.startBtnEl);
    this.bottomBarEl.append(bottomCard);

    this.shellEl.append(this.topBarEl, this.telemetryGridEl, this.bottomBarEl);
    this.root.append(this.shellEl, this.toastContainerEl, this.drawerHostEl);

    document.addEventListener('pointerdown', (event) => {
      if (this.menuOpen && !menuWrap.contains(event.target as Node)) {
        this.closeMenu();
      }
    });
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.menuOpen) {
        this.closeMenu();
      }
    });
  }

  private closeMenu(): void {
    this.menuOpen = false;
    this.menuDropdownEl.classList.remove('is-open');
    this.menuBtnEl.setAttribute('aria-expanded', 'false');
  }

  public render(snapshot: EconomySnapshot, telemetry?: LiveTelemetry): void {
    this.lastSnapshot = snapshot;
    this.renderTopBar(snapshot, telemetry);
    this.renderTelemetryPanels(snapshot, telemetry);
    this.renderBottomBar(snapshot, telemetry);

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
    this.popValueEl.textContent = `★ ${snapshot.popularity.toFixed(1)}`;
    this.nightLabelEl.textContent = `第${snapshot.day}夜`;

    const clockText =
      telemetry?.simulatedClock ??
      (snapshot.phase === 'open' ? '20:30:00' : snapshot.phase === 'summary' ? '23:00:00' : '17:45:00');
    this.clockValueEl.textContent = clockText;

    const lightingMode = telemetry?.lightingMode ?? 'night';
    const modeLabel = lightingMode === 'dusk' ? '日間模式' : '夜間運行';
    const phaseLabel =
      snapshot.phase === 'open' ? '營業中' : snapshot.phase === 'summary' ? '結算中' : '備料中';
    this.clockSubEl.textContent = `${phaseLabel}\n${modeLabel}`;

    this.lightingBtnEl.textContent =
      lightingMode === 'dusk' ? '🌙 切換夜間' : '☀️ 切換白天';

    const following = telemetry?.isFollowingCustomer ?? false;
    this.followBtnEl.setAttribute('aria-pressed', String(following));
    this.followBtnEl.classList.toggle('is-active', following);
    this.followBtnEl.textContent = following ? '🎯 跟拍中' : '🎥 跟拍巡街';

    const muteLabel = snapshot.soundMuted ? '🔇 音效：靜音' : '🔊 音效：開啟';
    this.muteMenuBtnEl.textContent = muteLabel;
    this.muteMenuBtnEl.setAttribute('aria-pressed', String(snapshot.soundMuted));
  }

  private renderTelemetryPanels(
    snapshot: EconomySnapshot,
    telemetry?: LiveTelemetry,
  ): void {
    // 1. FIDS Stall Board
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
        const lvEl = createEl('span', 'stall-board-lv', `Lv${placed.level}`);
        const t = telemetry?.stallTelemetry[i];
        let badgeText = snapshot.phase === 'open' ? '待客' : '備料';
        let badgeClass = 'stall-status-badge';
        if (snapshot.phase === 'open' && t) {
          if (t.status === 'busy') {
            badgeText = `排隊${t.queueCount}`;
            badgeClass = 'stall-status-badge is-busy';
          } else if (t.status === 'serving') {
            badgeText = '熱賣';
            badgeClass = 'stall-status-badge is-serving';
          }
        }
        row.append(slotTag, nameEl, lvEl, createEl('span', badgeClass, badgeText));
      } else {
        row.append(
          slotTag,
          createEl('span', 'stall-board-name', '空地待租'),
          createEl('span', 'stall-board-lv', '--'),
          createEl('span', 'stall-status-badge is-empty', '建造'),
        );
      }
      stallRows.push(row);
    }
    this.stallBoardBodyEl.replaceChildren(...stallRows);

    // 2. ATC Market Log
    const logs = telemetry?.logs ?? [];
    if (logs.length === 0) {
      this.marketLogBodyEl.replaceChildren(
        createEl('div', 'market-log-empty', '等待夜市開張訊號...'),
      );
    } else {
      const logNodes = logs.slice(0, 7).map((entry) => {
        const item = createEl('div', `market-log-item is-${entry.type}`);
        item.append(
          createEl('span', 'market-log-time', entry.timeLabel),
          createEl('span', 'market-log-msg', entry.message),
        );
        return item;
      });
      this.marketLogBodyEl.replaceChildren(...logNodes);
    }

    // 3. Right Panel: LANE + METAR + OTP + GSE
    this.laneMainStatusEl.textContent =
      snapshot.phase === 'open' ? '● 熱鬧擁擠' : '● 順暢待命';
    this.laneMainStatusEl.className =
      snapshot.phase === 'open' ? 'lane-badge is-busy' : 'lane-badge is-active';

    const w = telemetry?.weather ?? {
      wind: '273° 10kt',
      visibility: '10 km',
      temp: '19°C',
      pressure: '1013 hPa',
    };
    this.metarWindEl.textContent = w.wind;
    this.metarVisEl.textContent = w.visibility;
    this.metarTempEl.textContent = w.temp;
    this.metarPresEl.textContent = w.pressure;

    const satisfaction = telemetry?.satisfactionRate ?? Math.min(99.9, 82 + snapshot.popularity * 3.4);
    const delta = telemetry?.satisfactionDelta ?? 0.4;
    this.satisfactionValueEl.textContent = `${satisfaction.toFixed(1)}%`;
    this.satisfactionDeltaEl.textContent = `▲ ${delta.toFixed(1)}`;
    this.salesTodayEl.textContent = `${snapshot.currentLedger.totalSales}`;
    const estProfit =
      snapshot.currentLedger.totalRevenue +
      snapshot.currentLedger.bonusTips -
      snapshot.currentLedger.ingredientCost -
      snapshot.currentLedger.cleaningFee;
    this.profitTodayEl.textContent = `${estProfit >= 0 ? '+' : ''}$${estProfit}`;

    const gse = telemetry?.gse ?? {
      supplyTrucks: [1, 3],
      cleaners: [1, 4],
      stallLights: [snapshot.stalls.length, 8],
    };
    this.gseBodyEl.replaceChildren(
      this.createGseRow('補給車', gse.supplyTrucks[0], gse.supplyTrucks[1]),
      this.createGseRow('清潔隊', gse.cleaners[0], gse.cleaners[1]),
      this.createGseRow('攤位燈', gse.stallLights[0], gse.stallLights[1]),
    );
  }

  private createGseRow(label: string, active: number, total: number): HTMLElement {
    const row = createEl('div', 'gse-row');
    row.append(createEl('span', 'gse-label', label));
    const blocks = createEl('div', 'gse-blocks');
    for (let i = 0; i < total; i++) {
      blocks.append(createEl('span', i < active ? 'gse-block is-on' : 'gse-block'));
    }
    row.append(blocks, createEl('span', 'gse-count', `${active}/${total}`));
    return row;
  }

  private renderBottomBar(snapshot: EconomySnapshot, telemetry?: LiveTelemetry): void {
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
    this.timelineNowLineEl.style.left = `${progressPct.toFixed(1)}%`;

    const events = telemetry?.timelineEvents ?? [];
    const dotNodes = events.map((ev) => {
      const dot = createEl('span', `timeline-event-dot is-${ev.kind}`);
      dot.style.left = `${(ev.progress * 100).toFixed(1)}%`;
      dot.title = ev.label;
      dot.append(
        createEl('span', undefined, '●'),
        createEl('span', 'timeline-event-text', ` ${ev.label}`),
      );
      return dot;
    });
    this.timelineEventsEl.replaceChildren(...dotNodes);

    if (snapshot.phase === 'prep') {
      this.bottomHintEl.textContent =
        snapshot.stalls.length === 0
          ? '點擊發光空地擺出第一個攤位，或按右側「夜市開張」'
          : '擺好攤位與裝飾後，按右側即可開張迎客';
      this.startBtnEl.style.display = '';
    } else if (snapshot.phase === 'open') {
      const sec = Math.max(0, Math.ceil(snapshot.timeRemainingSec));
      this.bottomHintEl.textContent = `營業倒數 ${sec}s ｜ 點擊攤位上方金幣氣泡收小費`;
      this.startBtnEl.style.display = 'none';
    } else {
      this.bottomHintEl.textContent = '今日營業結束，請檢視結算帳本';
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

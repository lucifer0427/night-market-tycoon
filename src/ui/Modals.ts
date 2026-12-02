import {
  GACHA_CATALOG,
  GACHA_PULL_COST,
  type GachaItemDef,
} from '../data/gacha';
import { DECORATION_CATALOG, STALL_CATALOG } from '../data/stalls';
import type {
  ActionResult,
  DailyLedger,
  DecorationId,
  StallId,
  UIActions,
} from '../types/game';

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

export class Modals {
  private readonly root: HTMLElement;
  private readonly actions: UIActions;
  private escapeListener: ((event: KeyboardEvent) => void) | null = null;

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root;
    this.actions = actions;
  }

  public showSummary(ledger: DailyLedger, popularity: number): void {
    const { body, footer } = this.createModalShell(
      `🌙 今日營業成績單 — 第 ${ledger.day} 夜`,
      false,
    );

    const badgeText = this.getEncouragingComment(ledger.netProfit);
    body.append(createEl('div', 'summary-badge', badgeText));

    // Visual income vs expense bar comparison
    const totalIncome = ledger.totalRevenue + ledger.bonusTips;
    const totalExpense = ledger.ingredientCost + ledger.cleaningFee;
    const maxAmount = Math.max(1, totalIncome, totalExpense);

    const barsBox = createEl('div', 'summary-bars');
    barsBox.append(
      this.createBarRow(
        '💰 營業進帳',
        totalIncome,
        maxAmount,
        'summary-bar-fill-income',
      ),
      this.createBarRow(
        '🧾 營業支出',
        totalExpense,
        maxAmount,
        'summary-bar-fill-expense',
      ),
    );
    body.append(barsBox);

    // Kid-friendly arithmetic equation
    const eqBox = createEl('div', 'summary-equation');
    const eqText = createEl(
      'div',
      undefined,
      `總收入 $${ledger.totalRevenue} + 小費 $${ledger.bonusTips} − 進貨成本 $${ledger.ingredientCost} − 清潔費 $${ledger.cleaningFee} = `,
    );
    const netClass =
      ledger.netProfit >= 0 ? 'summary-net-positive' : 'summary-net-negative';
    const netSpan = createEl('span', netClass, `今日淨利 $${ledger.netProfit}`);
    eqText.append(netSpan);

    const statsLine = createEl(
      'div',
      'catalog-profit',
      `🛒 今日共賣出 ${ledger.totalSales} 份 ｜ ⭐ 目前夜市人氣 ${popularity.toFixed(1)}`,
    );
    eqBox.append(eqText, statsLine);
    body.append(eqBox);

    const nextBtn = createBtn('btn-primary-cta', '繼續準備下一夜', () => {
      this.close();
      this.actions.onNextDay();
    });
    footer.append(nextBtn);
  }

  public showEncyclopedia(
    unlockedIds: readonly StallId[],
    ownedDecos: readonly DecorationId[],
  ): void {
    const { body, footer } = this.createModalShell('📖 臺灣夜市文化圖鑑', true);

    const list = createEl('div', 'encyclopedia-list');

    for (const stall of STALL_CATALOG) {
      const isUnlocked = unlockedIds.includes(stall.id);
      const item = createEl(
        'div',
        isUnlocked ? 'encyclopedia-item' : 'encyclopedia-item is-locked',
      );

      const head = createEl('div', 'encyclopedia-head');
      head.append(
        createEl('span', undefined, isUnlocked ? stall.icon : '🔒'),
        createEl('span', undefined, `${stall.name}（${stall.categoryLabel}）`),
      );
      item.append(head);

      if (isUnlocked) {
        item.append(
          createEl('p', 'encyclopedia-story', stall.encyclopedia.story),
          createEl('p', 'encyclopedia-trivia', stall.encyclopedia.trivia),
        );
      } else {
        item.append(
          createEl(
            'p',
            'encyclopedia-story',
            `尚未解鎖！在空地上擺設「${stall.name}」（$${stall.buildCost}）即可閱讀夜市故事與冷知識。`,
          ),
        );
      }

      list.append(item);
    }

    for (const deco of DECORATION_CATALOG) {
      const isOwned = ownedDecos.includes(deco.id);
      const item = createEl(
        'div',
        isOwned ? 'encyclopedia-item' : 'encyclopedia-item is-locked',
      );

      const head = createEl('div', 'encyclopedia-head');
      head.append(
        createEl('span', undefined, isOwned ? deco.icon : '🔒'),
        createEl(
          'span',
          undefined,
          isOwned ? `${deco.name}（✅ 已佈置）` : `${deco.name}（街道裝飾）`,
        ),
      );
      item.append(head);

      if (isOwned) {
        item.append(
          createEl('p', 'encyclopedia-story', deco.description),
          createEl(
            'p',
            'encyclopedia-trivia',
            `裝飾效果：⭐ 人氣 +${deco.popularityBonus.toFixed(1)} ｜ 💰 每次小費 +$${deco.tipBonus}`,
          ),
        );
      } else {
        item.append(
          createEl(
            'p',
            'encyclopedia-story',
            `尚未擁有！在上方「🏮 街道裝飾」購買「${deco.name}」（$${deco.cost}）即可點亮夜市！`,
          ),
        );
      }

      list.append(item);
    }

    body.append(list);

    const closeBtn = createBtn('btn-primary-cta', '關閉圖鑑', () => {
      this.close();
    });
    footer.append(closeBtn);
  }

  public showGacha(
    initialTokens: number,
    initialCollectedIds: readonly string[],
    onPull: () => ActionResult<{ item: GachaItemDef; isNew: boolean }>,
  ): void {
    const { body, footer } = this.createModalShell(
      '🎁 夜市扭蛋機 & 臺灣味收藏櫃',
      true,
    );

    let tokens = initialTokens;
    let collected = [...initialCollectedIds];

    const machineBox = createEl('div', 'gacha-machine-box');
    const tokenLine = createEl(
      'div',
      'gacha-token-status',
      `🪙 目前代幣：${tokens} 枚（每次需 ${GACHA_PULL_COST} 枚｜玩攤位小遊戲就能賺代幣！）`,
    );
    const capsuleDisplay = createEl('div', 'gacha-capsule-stage', '🟡 準備好轉扭蛋了嗎？');
    const pullBtn = createBtn(
      tokens >= GACHA_PULL_COST ? 'btn-primary-cta' : 'btn-primary-cta is-disabled',
      `🎲 轉一次扭蛋！（${GACHA_PULL_COST} 枚代幣）`,
      () => {
        const res = onPull();
        if (!res.ok) {
          capsuleDisplay.textContent = '😅 代幣不夠囉！快去點擊攤位「🎮 親自顧攤」賺代幣吧！';
          return;
        }
        tokens -= GACHA_PULL_COST;
        if (res.data.isNew && !collected.includes(res.data.item.id)) {
          collected.push(res.data.item.id);
        }
        tokenLine.textContent = `🪙 目前代幣：${tokens} 枚（每次需 ${GACHA_PULL_COST} 枚｜玩攤位小遊戲就能賺代幣！）`;
        pullBtn.disabled = tokens < GACHA_PULL_COST;
        if (pullBtn.disabled) {
          pullBtn.classList.add('is-disabled');
        }
        const newTag = res.data.isNew ? ' ✨新收藏！' : '（重複收藏）';
        capsuleDisplay.replaceChildren(
          createEl('div', 'gacha-reveal-icon', res.data.item.icon),
          createEl(
            'div',
            'gacha-reveal-title',
            `[${res.data.item.rarityLabel}] ${res.data.item.name}${newTag}`,
          ),
          createEl('div', 'gacha-reveal-desc', res.data.item.description),
        );
        renderGrid();
      },
    );
    pullBtn.disabled = tokens < GACHA_PULL_COST;
    machineBox.append(tokenLine, capsuleDisplay, pullBtn);

    const collectionTitle = createEl('h3', 'manage-section-title', '');
    const grid = createEl('div', 'gacha-grid');

    const renderGrid = (): void => {
      collectionTitle.textContent = `🏆 我的臺灣味收藏（已收集 ${collected.length} / ${GACHA_CATALOG.length}）`;
      grid.replaceChildren();
      for (const item of GACHA_CATALOG) {
        const owned = collected.includes(item.id);
        const card = createEl(
          'div',
          owned ? `gacha-card is-owned rarity-${item.rarity}` : 'gacha-card is-locked',
        );
        card.append(
          createEl('div', 'gacha-card-icon', owned ? item.icon : '❓'),
          createEl('div', 'gacha-card-name', owned ? item.name : '尚未獲得'),
          createEl('div', 'gacha-card-rarity', item.rarityLabel),
        );
        if (owned) {
          card.title = item.description;
        }
        grid.append(card);
      }
    };

    renderGrid();
    body.append(machineBox, collectionTitle, grid);

    const closeBtn = createBtn('btn-secondary', '關閉扭蛋機', () => {
      this.close();
    });
    footer.append(closeBtn);
  }

  public showTutorial(): void {
    const { body, footer } = this.createModalShell(
      '❓ 歡迎來到臺灣夜市大亨！',
      true,
    );

    const stepsWrap = createEl('div', 'tutorial-steps');
    const steps = [
      {
        icon: '🏮',
        title: '步驟 1：擺攤與裝飾',
        desc: '點擊發光的空地選擇美食或童玩攤位，還能掛上紅燈籠、長椅吸引更多客人！',
      },
      {
        icon: '🌙',
        title: '步驟 2：開張營業收小費',
        desc: '按下「🌙 夜市開張！」後客人會陸續上門。看到攤位上方冒出金幣氣泡時，快點擊收小費！',
      },
      {
        icon: '📊',
        title: '步驟 3：看懂帳本學理財',
        desc: '打烊後會計算「總收入 + 小費 − 進貨成本 − 清潔費 = 今日淨利」，存錢升級攤位或調整定價吧！',
      },
    ];

    for (const step of steps) {
      const row = createEl('div', 'tutorial-step');
      row.append(createEl('span', 'tutorial-step-icon', step.icon));
      const textWrap = createEl('div');
      textWrap.append(
        createEl('h3', 'tutorial-step-title', step.title),
        createEl('p', 'tutorial-step-desc', step.desc),
      );
      row.append(textWrap);
      stepsWrap.append(row);
    }

    body.append(stepsWrap);

    // Two-step reset save confirmation
    const resetHost = createEl('div');
    const renderInitialReset = (): void => {
      const btn = createBtn('btn-secondary', '🗑️ 重設存檔', () => {
        renderConfirmReset();
      });
      resetHost.replaceChildren(btn);
    };

    const renderConfirmReset = (): void => {
      const box = createEl('div', 'reset-save-box');
      box.append(
        createEl(
          'div',
          'catalog-profit',
          '⚠️ 確定要清除所有金幣、攤位與圖鑑進度，從第 1 夜重新開始嗎？',
        ),
      );
      const actionsRow = createEl('div', 'reset-save-actions');
      const confirmBtn = createBtn('btn-danger', '確定重設存檔', () => {
        this.close();
        this.actions.onResetSave();
      });
      const cancelBtn = createBtn('btn-secondary', '取消', () => {
        renderInitialReset();
      });
      actionsRow.append(confirmBtn, cancelBtn);
      box.append(actionsRow);
      resetHost.replaceChildren(box);
    };

    renderInitialReset();
    body.append(resetHost);

    const startBtn = createBtn('btn-primary-cta', '我知道了！開始經營', () => {
      this.close();
      this.actions.onCompleteTutorial();
    });
    footer.append(startBtn);
  }

  public close(): void {
    this.removeEscapeListener();
    this.root.replaceChildren();
  }

  private removeEscapeListener(): void {
    if (!this.escapeListener) {
      return;
    }
    window.removeEventListener('keydown', this.escapeListener);
    this.escapeListener = null;
  }

  private createModalShell(
    titleText: string,
    dismissible: boolean,
  ): {
    body: HTMLDivElement;
    footer: HTMLDivElement;
  } {
    this.removeEscapeListener();
    this.root.replaceChildren();

    const backdrop = createEl('div', 'modal-backdrop');
    if (dismissible) {
      backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) {
          this.close();
        }
      });
      this.escapeListener = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') {
          event.preventDefault();
          this.close();
        }
      };
      window.addEventListener('keydown', this.escapeListener);
    }

    const card = createEl('div', 'modal-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', titleText);

    const header = createEl('div', 'modal-header');
    header.append(createEl('h2', 'modal-title', titleText));

    if (dismissible) {
      const closeBtn = createBtn('btn-close-circle', '✕', () => {
        this.close();
      });
      closeBtn.setAttribute('aria-label', '關閉視窗');
      header.append(closeBtn);
    }

    const body = createEl('div', 'modal-body');
    const footer = createEl('div', 'modal-footer');

    card.append(header, body, footer);
    backdrop.append(card);
    this.root.append(backdrop);

    return { body, footer };
  }

  private createBarRow(
    label: string,
    amount: number,
    maxAmount: number,
    fillClass: string,
  ): HTMLDivElement {
    const row = createEl('div', 'summary-bar-row');
    const labelRow = createEl('div', 'summary-bar-label');
    labelRow.append(
      createEl('span', undefined, label),
      createEl('span', undefined, `$${amount}`),
    );

    const track = createEl('div', 'summary-bar-track');
    const fill = createEl('div', fillClass);
    const pct = Math.max(4, Math.min(100, (amount / maxAmount) * 100));
    fill.style.width = `${pct.toFixed(1)}%`;
    track.append(fill);

    row.append(labelRow, track);
    return row;
  }

  private getEncouragingComment(netProfit: number): string {
    if (netProfit >= 200) {
      return '🏆 超級夜市大亨！今晚生意超級旺！';
    }
    if (netProfit >= 50) {
      return '🎉 做得太棒了！客人吃得超開心！';
    }
    if (netProfit >= 0) {
      return '👍 穩健經營！試著升級攤位或裝飾街道賺更多吧！';
    }
    return '💪 沒關係！明天試著調整定價或點擊小費氣泡試試看！';
  }
}

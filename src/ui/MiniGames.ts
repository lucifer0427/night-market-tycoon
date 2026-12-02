import type { ISoundFX, MiniGameResult, StallId } from '../types/game';
import { getStallById } from '../data/stalls';

interface MiniGameSession {
  cleanup: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function btn(
  className: string,
  text: string,
  onClick: () => void,
): HTMLButtonElement {
  const b = el('button', className, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

export class MiniGameOverlay {
  private readonly host: HTMLElement;
  private readonly soundFX: ISoundFX;
  private activeDialog: HTMLDialogElement | null = null;
  private activeSession: MiniGameSession | null = null;

  constructor(host: HTMLElement, soundFX: ISoundFX) {
    this.host = host;
    this.soundFX = soundFX;
  }

  public open(
    stallId: StallId,
    stallLevel: number,
    onComplete: (result: MiniGameResult) => void,
    onCancel?: () => void,
  ): void {
    this.close();

    const stall = getStallById(stallId);
    const dialog = el('dialog', 'minigame-dialog');
    dialog.setAttribute('aria-labelledby', 'minigame-title');

    const header = el('div', 'minigame-header');
    const title = el(
      'h1',
      'minigame-title',
      `${stall.icon} ${stall.name} — 親自顧攤小遊戲`,
    );
    title.id = 'minigame-title';
    const closeBtn = btn('drawer-close-btn', '✕', () => {
      this.close();
      onCancel?.();
    });
    closeBtn.setAttribute('aria-label', '離開小遊戲');
    header.append(title, closeBtn);

    const stage = el('div', 'minigame-stage');
    dialog.append(header, stage);

    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
      onCancel?.();
    });

    this.host.replaceChildren(dialog);
    this.activeDialog = dialog;
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }

    const finish = (result: MiniGameResult): void => {
      this.soundFX.playUpgrade();
      this.renderResultScreen(stage, result, () => {
        this.close();
        onComplete(result);
      });
    };

    if (stallId === 'fried_chicken') {
      this.activeSession = this.runTimingCookingGame(stage, stallId, stallLevel, {
        rounds: 3,
        itemName: '香酥鹽酥雞',
        step1Label: '步驟 1：沾地瓜粉（30%）',
        step1Action: '✨ 沾粉！',
        step2Label: '步驟 2：高溫油炸（70%）',
        step2Action: '🔥 起鍋！',
        visualEmoji: '🍗',
        finish,
      });
    } else if (stallId === 'bubble_tea') {
      this.activeSession = this.runBubbleTeaGame(stage, stallLevel, finish);
    } else if (stallId === 'oyster_omelet') {
      this.activeSession = this.runOysterOmeletGame(stage, stallLevel, finish);
    } else if (stallId === 'stinky_tofu') {
      this.activeSession = this.runTimingCookingGame(stage, stallId, stallLevel, {
        rounds: 3,
        itemName: '黃金臭豆腐',
        step1Label: '步驟 1：外酥內嫩油炸（60%）',
        step1Action: '🔥 起鍋！',
        step2Label: '步驟 2：夾上酸甜泡菜（40%）',
        step2Action: '🥬 夾泡菜！',
        visualEmoji: '🍢',
        finish,
      });
    } else if (stallId === 'goldfish_scoop') {
      this.activeSession = this.runGoldfishScoopGame(stage, stallLevel, finish);
    } else {
      this.activeSession = this.runRingTossGame(stage, stallLevel, finish);
    }
  }

  public close(): void {
    if (this.activeSession) {
      this.activeSession.cleanup();
      this.activeSession = null;
    }
    if (this.activeDialog) {
      if (this.activeDialog.open && typeof this.activeDialog.close === 'function') {
        this.activeDialog.close();
      }
      this.activeDialog.remove();
      this.activeDialog = null;
    }
  }

  private renderResultScreen(
    stage: HTMLElement,
    result: MiniGameResult,
    onClaim: () => void,
  ): void {
    stage.replaceChildren();
    const box = el('div', 'minigame-result');
    box.append(
      el('div', 'minigame-result-rank', result.rankLabel),
      el('div', 'minigame-result-score', result.scoreLabel),
      el(
        'div',
        'minigame-result-rewards',
        `💰 獲得 $${result.coinsEarned} 金幣　｜　🪙 獲得 ${result.tokensEarned} 枚扭蛋代幣`,
      ),
    );
    const claimBtn = btn('btn-primary-cta', '🎉 領取獎勵！', onClaim);
    claimBtn.autofocus = true;
    box.append(claimBtn);
    stage.append(box);
  }

  private computeRankAndRewards(
    stallId: StallId,
    scorePct: number,
    stallLevel: number,
  ): MiniGameResult {
    const levelBonus = 1 + (stallLevel - 1) * 0.25;
    const clamped = Math.max(0, Math.min(100, Math.round(scorePct)));
    const coinsEarned = Math.round((25 + clamped * 0.95) * levelBonus);
    const tokensEarned = clamped >= 80 ? 2 : clamped >= 40 ? 1 : 1;
    const rankLabel =
      clamped >= 85
        ? '🏆 金牌夜市小老闆！'
        : clamped >= 60
          ? '🥈 銀牌料理高手！'
          : '🥉 銅牌見習小幫手！';
    return {
      stallId,
      coinsEarned,
      tokensEarned,
      scoreLabel: `表現評分：${clamped} 分`,
      rankLabel,
    };
  }

  // =========================================================================
  // 1. 鹽酥雞 / 臭豆腐 雙階段時機條小遊戲
  // =========================================================================
  private runTimingCookingGame(
    stage: HTMLElement,
    stallId: StallId,
    stallLevel: number,
    cfg: {
      rounds: number;
      itemName: string;
      step1Label: string;
      step1Action: string;
      step2Label: string;
      step2Action: string;
      visualEmoji: string;
      finish: (r: MiniGameResult) => void;
    },
  ): MiniGameSession {
    let rafId = 0;
    let round = 1;
    let step: 1 | 2 = 1;
    let step1Score = 0;
    let totalScore = 0;
    let pos = 0.1;
    let dir = 1;
    let lastTime = performance.now();
    let destroyed = false;

    const statusEl = el('div', 'minigame-status', `第 1 / ${cfg.rounds} 份 ${cfg.itemName}`);
    const stepEl = el('div', 'minigame-subtitle', cfg.step1Label);
    const visualEl = el('div', 'minigame-big-emoji', cfg.visualEmoji);
    const feedbackEl = el('div', 'minigame-feedback', '抓準指標進入綠色「極佳」區間時點擊！');

    const meterWrap = el('div', 'timing-meter-wrap');
    const meterTrack = el('div', 'timing-meter-track');
    const sweetSpot = el('div', 'timing-meter-sweet');
    const cursor = el('div', 'timing-meter-cursor');
    meterTrack.append(sweetSpot, cursor);
    meterWrap.append(meterTrack);

    const actionBtn = btn('btn-primary-cta minigame-action-btn', cfg.step1Action, () => {
      if (destroyed) return;
      // Sweet spot is 0.38 .. 0.62 (center 0.50)
      const dist = Math.abs(pos - 0.5);
      const pts = dist <= 0.12 ? 100 : dist <= 0.24 ? 70 : 35;

      if (pts === 100) {
        this.soundFX.playCoin();
        feedbackEl.textContent = '✨ 超完美！極佳火候！';
      } else if (pts === 70) {
        this.soundFX.playClick();
        feedbackEl.textContent = '👍 不錯喔！差一點就滿分！';
      } else {
        this.soundFX.playClick();
        feedbackEl.textContent = '😅 有點偏掉囉，下一球加油！';
      }

      if (step === 1) {
        step1Score = pts;
        step = 2;
        stepEl.textContent = cfg.step2Label;
        actionBtn.textContent = cfg.step2Action;
      } else {
        const roundScore = step1Score * 0.4 + pts * 0.6;
        totalScore += roundScore;
        if (round >= cfg.rounds) {
          destroyed = true;
          cancelAnimationFrame(rafId);
          const avg = totalScore / cfg.rounds;
          cfg.finish(this.computeRankAndRewards(stallId, avg, stallLevel));
          return;
        }
        round += 1;
        step = 1;
        statusEl.textContent = `第 ${round} / ${cfg.rounds} 份 ${cfg.itemName}`;
        stepEl.textContent = cfg.step1Label;
        actionBtn.textContent = cfg.step1Action;
      }
    });
    actionBtn.autofocus = true;

    stage.replaceChildren(statusEl, stepEl, visualEl, meterWrap, feedbackEl, actionBtn);

    const tick = (now: number): void => {
      if (destroyed) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const speed = step === 1 ? 1.15 : 1.5;
      pos += dir * speed * dt;
      if (pos >= 1) {
        pos = 1;
        dir = -1;
      } else if (pos <= 0) {
        pos = 0;
        dir = 1;
      }
      cursor.style.left = `${(pos * 100).toFixed(1)}%`;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return {
      cleanup: () => {
        destroyed = true;
        cancelAnimationFrame(rafId);
      },
    };
  }

  // =========================================================================
  // 2. 珍珠奶茶打工（加料 + 搖晃時機條）
  // =========================================================================
  private runBubbleTeaGame(
    stage: HTMLElement,
    stallLevel: number,
    finish: (r: MiniGameResult) => void,
  ): MiniGameSession {
    let rafId = 0;
    let cup = 1;
    const totalCups = 3;
    let addedSteps = 0;
    let totalScore = 0;
    let pos = 0.1;
    let dir = 1;
    let lastTime = performance.now();
    let destroyed = false;

    const statusEl = el('div', 'minigame-status', `第 1 / ${totalCups} 杯珍珠奶茶`);
    const cupEmoji = el('div', 'minigame-big-emoji', '🥤');
    const feedbackEl = el('div', 'minigame-feedback', '請依序點選配料：1.珍珠 → 2.紅茶 → 3.鮮奶');

    const ingRow = el('div', 'minigame-ing-row');
    const ingredients = ['🧋 加珍珠', '🍵 倒紅茶', '🥛 加鮮奶'];
    const ingBtns: HTMLButtonElement[] = [];

    const meterWrap = el('div', 'timing-meter-wrap');
    const meterTrack = el('div', 'timing-meter-track');
    const sweetSpot = el('div', 'timing-meter-sweet');
    const cursor = el('div', 'timing-meter-cursor');
    meterTrack.append(sweetSpot, cursor);
    meterWrap.append(meterTrack);
    meterWrap.style.display = 'none';

    const shakeBtn = btn('btn-primary-cta minigame-action-btn', '✨ 搖勻飲料！', () => {
      if (destroyed || addedSteps < 3) return;
      const dist = Math.abs(pos - 0.5);
      const pts = dist <= 0.13 ? 100 : dist <= 0.25 ? 75 : 45;
      totalScore += pts;
      this.soundFX.playCoin();

      if (cup >= totalCups) {
        destroyed = true;
        cancelAnimationFrame(rafId);
        finish(this.computeRankAndRewards('bubble_tea', totalScore / totalCups, stallLevel));
        return;
      }

      cup += 1;
      addedSteps = 0;
      statusEl.textContent = `第 ${cup} / ${totalCups} 杯珍珠奶茶`;
      cupEmoji.textContent = '🥤';
      feedbackEl.textContent =
        pts === 100 ? '✨ 超好喝！繼續下一杯：1.珍珠 → 2.紅茶 → 3.鮮奶' : '👍 完成了！下一杯：1.珍珠 → 2.紅茶 → 3.鮮奶';
      meterWrap.style.display = 'none';
      shakeBtn.style.display = 'none';
      ingBtns.forEach((b) => {
        b.disabled = false;
        b.classList.remove('is-done');
      });
    });
    shakeBtn.style.display = 'none';

    ingredients.forEach((label, idx) => {
      const b = btn('hud-btn minigame-ing-btn', label, () => {
        if (destroyed) return;
        if (idx !== addedSteps) {
          feedbackEl.textContent = `小提醒：先點「${ingredients[addedSteps]}」喔！`;
          this.soundFX.playClick();
          return;
        }
        addedSteps += 1;
        b.disabled = true;
        b.classList.add('is-done');
        this.soundFX.playBuild();
        if (addedSteps === 3) {
          cupEmoji.textContent = '🧋';
          feedbackEl.textContent = '配料完成！抓準綠色「極佳」區間按下搖勻飲料！';
          meterWrap.style.display = '';
          shakeBtn.style.display = '';
        }
      });
      ingBtns.push(b);
      ingRow.append(b);
    });

    stage.replaceChildren(statusEl, cupEmoji, ingRow, meterWrap, feedbackEl, shakeBtn);

    const tick = (now: number): void => {
      if (destroyed) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (addedSteps === 3) {
        pos += dir * 1.45 * dt;
        if (pos >= 1) {
          pos = 1;
          dir = -1;
        } else if (pos <= 0) {
          pos = 0;
          dir = 1;
        }
        cursor.style.left = `${(pos * 100).toFixed(1)}%`;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return {
      cleanup: () => {
        destroyed = true;
        cancelAnimationFrame(rafId);
      },
    };
  }

  // =========================================================================
  // 3. 蚵仔煎打工（下料 + 鐵板翻面）
  // =========================================================================
  private runOysterOmeletGame(
    stage: HTMLElement,
    stallLevel: number,
    finish: (r: MiniGameResult) => void,
  ): MiniGameSession {
    let rafId = 0;
    let round = 1;
    const totalRounds = 3;
    let prepped = 0;
    let totalScore = 0;
    let pos = 0.1;
    let dir = 1;
    let lastTime = performance.now();
    let destroyed = false;

    const statusEl = el('div', 'minigame-status', `第 1 / ${totalRounds} 份蚵仔煎`);
    const visual = el('div', 'minigame-big-emoji', '🍳');
    const feedback = el('div', 'minigame-feedback', '先點選配料下鍋，再抓準時機翻面！');

    const stepBtnsRow = el('div', 'minigame-ing-row');
    const prepLabels = ['🦪 放鮮蚵青菜', '🥚 淋上蛋液'];
    const prepBtns: HTMLButtonElement[] = [];

    const meterWrap = el('div', 'timing-meter-wrap');
    const meterTrack = el('div', 'timing-meter-track');
    const sweetSpot = el('div', 'timing-meter-sweet');
    const cursor = el('div', 'timing-meter-cursor');
    meterTrack.append(sweetSpot, cursor);
    meterWrap.append(meterTrack);
    meterWrap.style.display = 'none';

    const flipBtn = btn('btn-primary-cta minigame-action-btn', '🍳 翻面起鍋！', () => {
      if (destroyed || prepped < 2) return;
      const dist = Math.abs(pos - 0.5);
      const pts = dist <= 0.13 ? 100 : dist <= 0.25 ? 75 : 45;
      totalScore += pts;
      this.soundFX.playCoin();

      if (round >= totalRounds) {
        destroyed = true;
        cancelAnimationFrame(rafId);
        finish(this.computeRankAndRewards('oyster_omelet', totalScore / totalRounds, stallLevel));
        return;
      }

      round += 1;
      prepped = 0;
      statusEl.textContent = `第 ${round} / ${totalRounds} 份蚵仔煎`;
      feedback.textContent = '香噴噴！繼續煎下一份蚵仔煎！';
      meterWrap.style.display = 'none';
      flipBtn.style.display = 'none';
      prepBtns.forEach((b) => {
        b.disabled = false;
        b.classList.remove('is-done');
      });
    });
    flipBtn.style.display = 'none';

    prepLabels.forEach((label, idx) => {
      const b = btn('hud-btn minigame-ing-btn', label, () => {
        if (destroyed || idx !== prepped) return;
        prepped += 1;
        b.disabled = true;
        b.classList.add('is-done');
        this.soundFX.playBuild();
        if (prepped === 2) {
          feedback.textContent = '滋滋作響！指針到綠色區間時按下翻面！';
          meterWrap.style.display = '';
          flipBtn.style.display = '';
        }
      });
      prepBtns.push(b);
      stepBtnsRow.append(b);
    });

    stage.replaceChildren(statusEl, visual, stepBtnsRow, meterWrap, feedback, flipBtn);

    const tick = (now: number): void => {
      if (destroyed) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (prepped === 2) {
        pos += dir * 1.4 * dt;
        if (pos >= 1) {
          pos = 1;
          dir = -1;
        } else if (pos <= 0) {
          pos = 0;
          dir = 1;
        }
        cursor.style.left = `${(pos * 100).toFixed(1)}%`;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return {
      cleanup: () => {
        destroyed = true;
        cancelAnimationFrame(rafId);
      },
    };
  }

  // =========================================================================
  // 4. 撈金魚 Canvas 互動遊戲
  // =========================================================================
  private runGoldfishScoopGame(
    stage: HTMLElement,
    stallLevel: number,
    finish: (r: MiniGameResult) => void,
  ): MiniGameSession {
    const W = 440;
    const H = 280;
    const BOWL_X = W - 56;
    const BOWL_Y = 52;
    const BOWL_R = 36;

    const statusEl = el(
      'div',
      'minigame-status',
      '⏱️ 剩餘 25 秒 ｜ 🐟 已撈 0 隻 ｜ 🕸️ 紙網耐久 100%',
    );
    const hintEl = el(
      'div',
      'minigame-feedback',
      '按住水池移動紙網到金魚下方，轉滿圈圈後拖到右上角「水碗」放開！',
    );

    const canvas = el('canvas', 'minigame-canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    stage.replaceChildren(statusEl, canvas, hintEl);

    interface Fish {
      x: number;
      y: number;
      vx: number;
      vy: number;
      isGold: boolean;
      caught: boolean;
      phase: number;
    }

    const fishes: Fish[] = Array.from({ length: 10 }, (_, i) => ({
      x: 50 + Math.random() * (W - 130),
      y: 60 + Math.random() * (H - 90),
      vx: (Math.random() - 0.5) * 70,
      vy: (Math.random() - 0.5) * 50,
      isGold: i < 2,
      caught: false,
      phase: Math.random() * Math.PI * 2,
    }));

    let timeLeft = 25;
    let durability = 100;
    let scorePoints = 0;
    let fishCount = 0;
    let pointerDown = false;
    let netX = W / 2;
    let netY = H / 2;
    let prevNetX = netX;
    let prevNetY = netY;
    let targetFish: Fish | null = null;
    let catchProgress = 0;
    let carryingFish: Fish | null = null;
    let destroyed = false;
    let rafId = 0;
    let lastTime = performance.now();

    const toCanvasCoords = (e: PointerEvent): { x: number; y: number } => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * W,
        y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * H,
      };
    };

    const onDown = (e: PointerEvent): void => {
      if (destroyed) return;
      canvas.setPointerCapture?.(e.pointerId);
      const pt = toCanvasCoords(e);
      netX = pt.x;
      netY = pt.y;
      prevNetX = pt.x;
      prevNetY = pt.y;
      pointerDown = true;
    };

    const onMove = (e: PointerEvent): void => {
      if (!pointerDown || destroyed) return;
      const pt = toCanvasCoords(e);
      netX = pt.x;
      netY = pt.y;
    };

    const onUp = (): void => {
      if (!pointerDown || destroyed) return;
      pointerDown = false;
      if (carryingFish) {
        const distBowl = Math.hypot(netX - BOWL_X, netY - BOWL_Y);
        if (distBowl <= BOWL_R + 24) {
          fishCount += 1;
          scorePoints += carryingFish.isGold ? 2 : 1;
          this.soundFX.playCoin();
          hintEl.textContent = carryingFish.isGold
            ? '✨ 太神啦！撈到雙倍分數的黃金金魚！'
            : '🐟 成功放進水碗！繼續撈下一隻！';
          // Respawn a new fish so the pool stays lively
          carryingFish.x = 40 + Math.random() * (W - 140);
          carryingFish.y = 70 + Math.random() * (H - 100);
          carryingFish.caught = false;
        } else {
          carryingFish.caught = false;
          hintEl.textContent = '💦 放太早了，金魚溜回水裡囉！';
        }
        carryingFish = null;
      }
      targetFish = null;
      catchProgress = 0;
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);

    const endGame = (): void => {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(rafId);
      const pct = Math.min(100, scorePoints * 12);
      const result = this.computeRankAndRewards('goldfish_scoop', pct, stallLevel);
      result.scoreLabel = `共撈到 ${fishCount} 隻金魚（積分 ${scorePoints} 分）`;
      finish(result);
    };

    const tick = (now: number): void => {
      if (destroyed) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      timeLeft = Math.max(0, timeLeft - dt);

      if (pointerDown) {
        const moveDist = Math.hypot(netX - prevNetX, netY - prevNetY);
        prevNetX = netX;
        prevNetY = netY;
        const speedPenalty = moveDist > 18 ? (moveDist - 18) * 0.25 : 0;
        durability = Math.max(0, durability - (4.5 * dt + speedPenalty));
      }

      if (timeLeft <= 0 || durability <= 0) {
        endGame();
        return;
      }

      // Move free fishes
      for (const f of fishes) {
        if (f.caught) continue;
        f.phase += dt * 4;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.x < 28 || f.x > W - 32) f.vx *= -1;
        if (f.y < 32 || f.y > H - 28) f.vy *= -1;
        f.x = Math.max(28, Math.min(W - 32, f.x));
        f.y = Math.max(32, Math.min(H - 28, f.y));
      }

      // Catch logic
      if (pointerDown && !carryingFish) {
        let nearest: Fish | null = null;
        let bestDist = 34;
        for (const f of fishes) {
          if (f.caught) continue;
          const d = Math.hypot(f.x - netX, f.y - netY);
          if (d < bestDist) {
            bestDist = d;
            nearest = f;
          }
        }
        if (nearest && nearest === targetFish) {
          catchProgress = Math.min(1, catchProgress + dt * 1.45);
          if (catchProgress >= 1) {
            nearest.caught = true;
            carryingFish = nearest;
            targetFish = null;
            catchProgress = 0;
            this.soundFX.playClick();
            hintEl.textContent = '🥣 快！按住拖到右上角「水碗」放開！';
          }
        } else {
          targetFish = nearest;
          catchProgress = nearest ? 0.1 : 0;
        }
      } else if (carryingFish) {
        carryingFish.x = netX;
        carryingFish.y = netY;
      }

      statusEl.textContent = `⏱️ 剩餘 ${Math.ceil(timeLeft)} 秒 ｜ 🐟 已撈 ${fishCount} 隻 ｜ 🕸️ 紙網耐久 ${Math.ceil(durability)}%`;

      // Render 2D pool
      if (ctx) {
        ctx.clearRect(0, 0, W, H);
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, '#4fc3f7');
        grad.addColorStop(1, '#0288d1');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // Bowl
        ctx.save();
        ctx.beginPath();
        ctx.arc(BOWL_X, BOWL_Y, BOWL_R, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#ff7043';
        ctx.stroke();
        ctx.fillStyle = '#37474f';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🥣 水碗', BOWL_X, BOWL_Y + 4);
        ctx.restore();

        // Fishes
        for (const f of fishes) {
          if (f.caught && f !== carryingFish) continue;
          ctx.save();
          ctx.translate(f.x, f.y);
          const angle = Math.atan2(f.vy, f.vx);
          ctx.rotate(angle);
          ctx.fillStyle = f.isGold ? '#ffd54f' : '#ff6f00';
          ctx.beginPath();
          ctx.ellipse(0, 0, 14, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-12, 0);
          ctx.lineTo(-21, -7 + Math.sin(f.phase) * 2);
          ctx.lineTo(-21, 7 + Math.sin(f.phase) * 2);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#212121';
          ctx.beginPath();
          ctx.arc(7, -2, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Paper net
        if (pointerDown) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(netX, netY, 26, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#ff5252';
          ctx.stroke();

          if (catchProgress > 0) {
            ctx.beginPath();
            ctx.arc(
              netX,
              netY,
              31,
              -Math.PI / 2,
              -Math.PI / 2 + Math.PI * 2 * catchProgress,
            );
            ctx.lineWidth = 5;
            ctx.strokeStyle = '#69f0ae';
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return {
      cleanup: () => {
        destroyed = true;
        cancelAnimationFrame(rafId);
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
      },
    };
  }

  // =========================================================================
  // 5. 套圈圈 Canvas 互動遊戲
  // =========================================================================
  private runRingTossGame(
    stage: HTMLElement,
    stallLevel: number,
    finish: (r: MiniGameResult) => void,
  ): MiniGameSession {
    const W = 440;
    const H = 260;

    const statusEl = el('div', 'minigame-status', '⭕ 剩餘 8 個圈圈 ｜ 🏆 目前得分：0 分');
    const feedbackEl = el(
      'div',
      'minigame-feedback',
      '在畫面上左右滑動瞄準，再「按住」下方按鈕蓄力、放開拋出圈圈！',
    );
    const canvas = el('canvas', 'minigame-canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    interface Peg {
      x: number;
      y: number;
      points: number;
      emoji: string;
      ringed: boolean;
    }

    const pegs: Peg[] = [
      { x: 95, y: 170, points: 10, emoji: '🥤', ringed: false },
      { x: 220, y: 170, points: 10, emoji: '🥤', ringed: false },
      { x: 345, y: 170, points: 10, emoji: '🥤', ringed: false },
      { x: 145, y: 112, points: 20, emoji: '🧸', ringed: false },
      { x: 295, y: 112, points: 20, emoji: '🧸', ringed: false },
      { x: 220, y: 58, points: 40, emoji: '🏆', ringed: false },
    ];

    let ringsLeft = 8;
    let score = 0;
    let aimX = W / 2;
    let charging = false;
    let power = 0;
    let powerDir = 1;
    let destroyed = false;
    let rafId = 0;
    let lastTime = performance.now();

    let flyingRing: {
      startX: number;
      startY: number;
      targetX: number;
      targetY: number;
      t: number;
    } | null = null;

    const tossBtn = btn('btn-primary-cta minigame-action-btn', '⭕ 按住蓄力，放開拋出！', () => {
      // Handled via pointerdown/pointerup for charge control
    });

    const releaseThrow = (): void => {
      if (!charging || destroyed || flyingRing || ringsLeft <= 0) return;
      charging = false;
      ringsLeft -= 1;
      const targetY = 215 - power * 175;
      flyingRing = {
        startX: aimX,
        startY: H - 22,
        targetX: aimX,
        targetY,
        t: 0,
      };
      this.soundFX.playClick();
    };

    const onTossDown = (e: PointerEvent): void => {
      if (destroyed || flyingRing || ringsLeft <= 0) return;
      e.preventDefault();
      charging = true;
      power = 0;
      powerDir = 1;
    };

    tossBtn.addEventListener('pointerdown', onTossDown);
    tossBtn.addEventListener('pointerup', releaseThrow);
    tossBtn.addEventListener('pointercancel', releaseThrow);

    const onAimMove = (e: PointerEvent): void => {
      if (destroyed) return;
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
      aimX = Math.max(40, Math.min(W - 40, x));
    };

    canvas.addEventListener('pointerdown', onAimMove);
    canvas.addEventListener('pointermove', onAimMove);

    stage.replaceChildren(statusEl, canvas, feedbackEl, tossBtn);

    const tick = (now: number): void => {
      if (destroyed) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (charging) {
        power += powerDir * 1.45 * dt;
        if (power >= 1) {
          power = 1;
          powerDir = -1;
        } else if (power <= 0) {
          power = 0;
          powerDir = 1;
        }
      }

      if (flyingRing) {
        flyingRing.t = Math.min(1, flyingRing.t + dt * 2.4);
        if (flyingRing.t >= 1) {
          let hit: Peg | null = null;
          for (const peg of pegs) {
            const dist = Math.hypot(
              peg.x - flyingRing.targetX,
              peg.y - flyingRing.targetY,
            );
            if (dist <= 28) {
              hit = peg;
              break;
            }
          }
          if (hit) {
            hit.ringed = true;
            score += hit.points;
            this.soundFX.playCoin();
            feedbackEl.textContent = `🎯 套中 ${hit.emoji}！獲得 +${hit.points} 分！`;
          } else {
            feedbackEl.textContent = '💨 差一點點！調整左右位置再試一次！';
          }
          flyingRing = null;
          statusEl.textContent = `⭕ 剩餘 ${ringsLeft} 個圈圈 ｜ 🏆 目前得分：${score} 分`;

          if (ringsLeft <= 0) {
            destroyed = true;
            cancelAnimationFrame(rafId);
            const pct = Math.min(100, score);
            const res = this.computeRankAndRewards('ring_toss', pct, stallLevel);
            res.scoreLabel = `套圈圈總分：${score} 分`;
            finish(res);
            return;
          }
        }
      }

      if (ctx) {
        ctx.clearRect(0, 0, W, H);
        const bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#4a148c');
        bg.addColorStop(1, '#880e4f');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        // Pegs / Prizes
        for (const p of pegs) {
          ctx.save();
          ctx.fillStyle = p.ringed ? '#ffd54f' : 'rgba(255,255,255,0.22)';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + 12, 22, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = '26px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(p.emoji, p.x, p.y + 6);
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 11px sans-serif';
          ctx.fillText(`+${p.points}`, p.x, p.y + 26);
          ctx.restore();
        }

        // Aim guide & power indicator
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(aimX, H - 20);
        ctx.lineTo(aimX, 36);
        ctx.stroke();

        // Ring at launcher
        ctx.setLineDash([]);
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#ffeb3b';
        ctx.beginPath();
        ctx.ellipse(aimX, H - 18, 16, 7, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Power bar on left
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(14, 30, 14, H - 60);
        const fillH = (H - 60) * power;
        ctx.fillStyle = '#69f0ae';
        ctx.fillRect(14, H - 30 - fillH, 14, fillH);

        // Flying ring
        if (flyingRing) {
          const t = flyingRing.t;
          const rx =
            flyingRing.startX + (flyingRing.targetX - flyingRing.startX) * t;
          const ry =
            flyingRing.startY +
            (flyingRing.targetY - flyingRing.startY) * t -
            Math.sin(t * Math.PI) * 45;
          const scale = 1 - t * 0.28;
          ctx.lineWidth = 5;
          ctx.strokeStyle = '#ffeb3b';
          ctx.beginPath();
          ctx.ellipse(rx, ry, 18 * scale, 8 * scale, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return {
      cleanup: () => {
        destroyed = true;
        cancelAnimationFrame(rafId);
        tossBtn.removeEventListener('pointerdown', onTossDown);
        tossBtn.removeEventListener('pointerup', releaseThrow);
        tossBtn.removeEventListener('pointercancel', releaseThrow);
        canvas.removeEventListener('pointerdown', onAimMove);
        canvas.removeEventListener('pointermove', onAimMove);
      },
    };
  }
}

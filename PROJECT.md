# Project: 臺灣夜市大亨 (Taiwan Night Market Tycoon)

## Overview
A kid-friendly (elementary school students / 國小學童) 3D night market simulation web game built with **Vite + TypeScript + Three.js**, featuring zero external binary assets (procedural 3D geometry + Web Audio API SFX), basic financial literacy (cost, selling price, net profit, upgrades), a Taiwan night market culture encyclopedia, and GitHub Actions deployment to GitHub Pages (`base: '/night-market-tycoon/'`).

## Code Layout
```
/home/antigravity/lucifer0427/night-market-tycoon/
├── .github/workflows/deploy.yml   # CI: Node 22, npm ci, npm test, npm run build, GitHub Pages deploy
├── .gitignore
├── index.html                     # Traditional Chinese entry (lang="zh-Hant")
├── package.json                   # three, typescript, vite, @types/three, vitest
├── tsconfig.json                  # strict: true, target: ES2022, moduleResolution: bundler
├── vite.config.ts                 # base: '/night-market-tycoon/'
├── src/
│   ├── main.ts                    # Composition root & animation loop
│   ├── types/
│   │   └── game.ts                # Layer 0: shared TypeScript types & interfaces
│   ├── data/
│   │   ├── gacha.ts               # Layer 1: Taiwan collectible gacha catalog
│   │   └── stalls.ts              # Layer 1: 6 stalls, 3 decorations, pricing & upgrade helpers
│   ├── game/
│   │   ├── Economy.ts             # Layer 2: coins, popularity, pricing, daily ledger, upgrades
│   │   ├── SaveManager.ts         # Layer 2: localStorage persistence, schema validation, reset
│   │   ├── SoundFX.ts             # Layer 3: Web Audio API procedural SFX, iOS unlock & pentatonic BGM
│   │   ├── WorldScene.ts          # Layer 3: Three.js diorama, Bloom, Day/Night, Follow Camera
│   │   ├── GameEngine.ts          # Layer 4: Prep -> Open -> Summary loop, LiveTelemetry & logs
│   │   └── models/
│   │       ├── DioramaBuilder.ts  # Layer 3: procedural wet asphalt, curtain-wall shophouses & vehicles
│   │       ├── StallBuilder.ts    # Layer 3: procedural 3D stalls, decorations, plots, Lv1-3
│   │       └── CustomerAgent.ts   # Layer 3: Q-version 3D customers & projected HTML overlays
│   └── ui/
│       ├── style.css              # Dark Glassmorphism telemetry theme, >=44px touch targets, responsive
│       ├── HUD.ts                 # Single-line top bar, FIDS/ATC/METAR/OTP/GSE panels, event timeline
│       ├── MiniGames.ts           # Interactive stall mini-games
│       └── Modals.ts              # Settlement report card, Culture Encyclopedia, Gacha, Tutorial
├── tests/
│   └── economy.test.ts            # Vitest unit tests for Economy, stalls & SaveManager
└── e2e/                           # Opaque-box E2E test suite (owned by E2E Testing Track)
```

## Architecture
5-Layer DAG (strictly acyclic):
- **Layer 0**: `src/types/game.ts` — pure types/interfaces, zero imports.
- **Layer 1**: `src/data/stalls.ts` — static stall/decoration catalog & pure pricing/upgrade math.
- **Layer 2**: `src/game/Economy.ts`, `src/game/SaveManager.ts` — pure TS state & persistence (100% Vitest-testable without DOM/Three.js).
- **Layer 3**: `src/game/models/*`, `src/game/WorldScene.ts`, `src/game/SoundFX.ts`, `src/ui/*` — independent presentation/audio modules.
- **Layer 4**: `src/game/GameEngine.ts`, `src/main.ts` — central coordinator & composition root.

## Feature Inventory
Every Survey feature assigned a milestone (none unassigned):
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| F1 | Project Setup & CI/CD | Vite (`base: '/night-market-tycoon/'`), TS strict, Vitest, `.github/workflows/deploy.yml` | M1 | Survey 1 |
| F2 | Stalls & Decorations Data | 6 stalls (珍珠奶茶 $100/$15/$35, 鹽酥雞 $180/$25/$55, 蚵仔煎 $260/$35/$70, 臭豆腐 $340/$30/$65, 套圈圈 $220/$10/$40, 撈金魚 $300/$12/$50) + 3 decorations | M1 | Survey 2 |
| F3 | Economy & Financial Literacy | 3 pricing strategies (`budget` 0.8x, `standard` 1.0x, `premium` 1.3x), `netProfit = totalRevenue + bonusTips - ingredientCost - cleaningFee`, validation | M1 | Survey 2 |
| F4 | Stall Upgrades | `Lv.1 → Lv.2 → Lv.3` speed/popularity upgrades & visual progression | M1 (logic), M2 (3D) | Survey 2 & 3 |
| F5 | SaveManager | `localStorage` auto-save (`night-market-tycoon-save-v1`), schema validation, reset | M1 | Survey 2 |
| F6 | 3D Night Market Scene & Camera | Asphalt street, 8 stall plots (4L/4R), `臺灣夜市` archway, red lanterns, trees/benches, dusk/night lighting, clamped `OrbitControls` | M2 | Survey 3 |
| F7 | Procedural 3D Stalls & Customers | `StallBuilder` 6 stalls + 3 decorations + plot highlights; `CustomerAgent` walking/queuing/happy + projected `+$XX` HTML overlay | M2 | Survey 3 |
| F8 | Raycaster & Bonus Tip Interaction | `< 8px` click-vs-drag threshold, `touch-action: none`, clickable tip/greet icons during open phase | M2 (raycast), M4 (loop) | Survey 3 |
| F9 | Web Audio API SoundFX | Synthesized coin, build, upgrade, tip, settlement chimes + mute toggle + lazy `AudioContext.resume()` | M3 | Survey 3 |
| F10 | Kid-Friendly HUD & Drawer | Traditional Chinese, rounded font fallbacks, `>=44px` touch targets, top bar, build/manage drawer with `售價 − 成本` profit preview, responsive `390x844` & `1280x800` | M3 | Survey 3 |
| F11 | Modals (Report, Encyclopedia, Tutorial) | Daily settlement report card with visual bar & arithmetic equation, Culture Encyclopedia (6 stalls + 3 decos), 3-step onboarding tutorial | M3 | Survey 3 |
| F12 | GameEngine Day/Night Loop | `prep` → `open` (~45s) → `summary` state machine, customer spawning/queuing/service, real-time coin/popularity sync, soft-lock rescue | M4 | Survey 2 & 3 |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Scaffolding & Core Economy/Save | `package.json`, `vite.config.ts`, `tsconfig.json`, `.gitignore`, `.github/workflows/deploy.yml`, `src/types/game.ts`, `src/data/stalls.ts`, `src/game/Economy.ts`, `src/game/SaveManager.ts`, `tests/economy.test.ts` | none | DONE |
| M2 | 3D World & Procedural Models | `src/game/models/StallBuilder.ts`, `src/game/models/CustomerAgent.ts`, `src/game/WorldScene.ts` | M1 | DONE |
| M3 | Kid-Friendly UI, Modals & SoundFX | `index.html`, `src/ui/style.css`, `src/ui/HUD.ts`, `src/ui/Modals.ts`, `src/game/SoundFX.ts` | M1 | DONE |
| M4 | GameEngine Integration & Entry | `src/game/GameEngine.ts`, `src/main.ts`, integration tests | M1, M2, M3 | DONE |
| M5 | Final Milestone (E2E Tiers 1-4 + Tier 5) | Pass 100% E2E suite (`TEST_READY.md`) + Tier 5 adversarial hardening | M4, E2E Track | DONE |
| E2E | E2E Testing Track | `TEST_INFRA.md`, `e2e/` opaque-box Playwright suite (Tiers 1-4), `TEST_READY.md` | none (runs against M4/vite preview) | DONE |

## Interface Contracts

### `src/types/game.ts`
- `StallId`: `'bubble_tea' | 'fried_chicken' | 'oyster_omelet' | 'stinky_tofu' | 'ring_toss' | 'goldfish_scoop'`
- `DecorationId`: `'red_lanterns' | 'wooden_bench' | 'lucky_tree'`
- `PricingStrategy`: `'budget' | 'standard' | 'premium'`
- `StallLevel`: `1 | 2 | 3`
- `GamePhase`: `'prep' | 'open' | 'summary'`
- `PlacedStall`: `{ slotIndex: number; stallId: StallId; level: StallLevel; pricingStrategy: PricingStrategy }`
- `DailyLedger`: `{ day: number; totalRevenue: number; ingredientCost: number; cleaningFee: number; bonusTips: number; netProfit: number; totalSales: number; salesByStall: Record<StallId, number> }`
- `EconomySnapshot`: `{ day: number; phase: GamePhase; coins: number; popularity: number; timeRemainingSec: number; stalls: readonly PlacedStall[]; decorations: readonly DecorationId[]; unlockedEncyclopedia: readonly StallId[]; currentLedger: DailyLedger; soundMuted: boolean; tutorialCompleted: boolean }`

### `WorldScene` ↔ `GameEngine`
- `WorldScene` accepts `WorldSceneCallbacks`: `{ onSlotSelected(slotIndex: number): void; onTipClicked(slotIndex: number): void }`
- `WorldScene` exposes: `setCallbacks()`, `setPhase(phase)`, `syncStalls(stalls)`, `syncDecorations(decorations)`, `setSelectedSlot(slotIndex | null)`, `showTipIcon(slotIndex)`, `hideTipIcon(slotIndex)`, `spawnCustomer(targetSlotIndex | null): string`, `moveCustomerToQueue(customerId, slotIndex)`, `triggerCustomerHappy(customerId, text)`, `despawnCustomer(customerId)`, `update(dt)`, `dispose()`

### `UI (HUD & Modals)` ↔ `GameEngine`
- `UIActions`: `{ onStartNight(): void; onBuildStall(slotIndex: number, stallId: StallId): void; onUpgradeStall(slotIndex: number): void; onSetPricing(slotIndex: number, strategy: PricingStrategy): void; onBuyDecoration(decoId: DecorationId): void; onNextDay(): void; onToggleMute(): void; onResetSave(): void; onCompleteTutorial(): void }`
- `HUD`: `render(snapshot: EconomySnapshot)`, `openSlotDrawer(slotIndex: number, snapshot: EconomySnapshot)`, `openDecoDrawer(snapshot: EconomySnapshot)`, `closeDrawer()`, `showToast(message: string)`
- `Modals`: `showSummary(ledger: DailyLedger, popularity: number)`, `showEncyclopedia(unlockedIds: readonly StallId[], ownedDecos: readonly DecorationId[])`, `showTutorial()`

### `SoundFX` ↔ `GameEngine`
- `ISoundFX`: `unlock()`, `setMuted(muted)`, `isMuted()`, `playClick()`, `playBuild()`, `playUpgrade()`, `playCoin()`, `playTip()`, `playSettlement()`

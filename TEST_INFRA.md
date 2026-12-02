# E2E Test Infrastructure — 臺灣夜市大亨 (Taiwan Night Market Tycoon)

## 1. Environment & Browser Configuration
- **App Under Test**: Production build served via `npm run preview` at `http://localhost:4173/night-market-tycoon/`
- **E2E Framework**: Python `3.x` + `playwright` (`1.65.2`, `playwright.sync_api`) + standard library `unittest` (also `pytest`-discoverable)
- **Browser Binary**: `/usr/bin/google-chrome` (`headless=True`)
- **Required Launch Flags**: `args=["--no-sandbox", "--enable-unsafe-swiftshader"]` (required for headless software WebGL2 rendering in this environment)
- **Viewports Tested**:
  - Desktop: `1280x800`
  - Mobile / Tablet: `390x844`

## 2. Opaque-Box Testing Contract
1. **Zero Source Imports**: Tests in `e2e/` MUST NOT import from `src/` or inspect internal Three.js scene objects directly.
2. **User-Facing Selectors**: Interact through visible Traditional Chinese labels, ARIA roles/buttons, canvas bounding-box pointer events (`< 8px` click vs `> 20px` drag), and observable DOM overlays.
3. **Storage Boundary**: `localStorage` key `night-market-tycoon-save-v1` may only be cleared before test isolation, read to verify persistence across page reload, or corrupted intentionally in Tier 2 resilience tests.
4. **Zero Console/Page Errors**: Every test attaches `pageerror` and `console` error listeners and asserts no uncaught runtime exceptions.

## 3. Feature Coverage Matrix (F1–F12)
| Feature | Description | Test Tier(s) | Verification Method |
|---|---|---|---|
| **F1** | Project Setup & CI/CD | Tier 1 | App loads cleanly at `/night-market-tycoon/` subpath with `<html lang="zh-Hant">`, zero 404s, non-empty `<canvas>` |
| **F2** | Stalls & Decorations Data | Tier 1, Tier 4 | Open build drawer & verify all 6 stalls (珍珠奶茶 `$100/$15/$35`, 鹽酥雞 `$180/$25/$55`, 蚵仔煎 `$260/$35/$70`, 臭豆腐 `$340/$30/$65`, 套圈圈 `$220/$10/$40`, 撈金魚 `$300/$12/$50`) and 3 decorations |
| **F3** | Economy & Financial Literacy | Tier 1, Tier 2, Tier 3 | Verify `售價 − 成本` profit preview, 3 pricing strategies (`薄利多銷`, `經典定價`, `豪華特調`), and daily net profit formula (`總收入 + 小費 - 進貨成本 - 清潔費`) |
| **F4** | Stall Upgrades | Tier 1, Tier 2, Tier 4 | Upgrade placed stall `Lv.1 → Lv.2 → Lv.3`, verify coin deduction and max-level guard at `Lv.3` |
| **F5** | SaveManager | Tier 1, Tier 2, Tier 3, Tier 4 | Verify `night-market-tycoon-save-v1` persists across `page.reload()`, recovers from corrupted JSON, and resets cleanly |
| **F6** | 3D Night Market Scene & Camera | Tier 1 | Verify WebGL2 context active on `<canvas>`, non-blank rendered frame, and camera orbit drag (`> 20px`) does not crash or trigger slot selection |
| **F7** | Procedural 3D Stalls & Customers | Tier 1, Tier 3 | Build stall, start night, verify customer floating `+$XX` HTML overlay appears during `open` phase |
| **F8** | Raycaster & Bonus Tip Interaction | Tier 1, Tier 3 | Click empty plot (`< 8px` threshold) to open build drawer; drag (`> 20px`) does not open drawer; click tip/greet icon during `open` phase increases tips/coins |
| **F9** | Web Audio API SoundFX | Tier 1 | Toggle mute button (`🔊` / `🔇`), verify state toggles without AudioContext errors |
| **F10** | Kid-Friendly HUD & Drawer | Tier 1, Tier 2 | Verify top bar (coins, popularity, night counter, encyclopedia, mute, help), `>= 44px` touch targets, and responsive layout at `390x844` and `1280x800` |
| **F11** | Modals (Report, Encyclopedia, Tutorial) | Tier 1, Tier 3 | Complete/skip 3-step tutorial, open Culture Encyclopedia & verify unlocked stall info, verify Daily Settlement Report Card after night ends |
| **F12** | GameEngine Day/Night Loop | Tier 1, Tier 2, Tier 3, Tier 4 | Verify `prep` → `open` (~45s) → `summary` → next day `prep`, real-time coin/popularity updates, and soft-lock rescue on negative net profit / 0 coins |

## 4. Test Suite Structure (`e2e/`)
- `e2e/__init__.py`
- `e2e/helpers.py` — Browser/page factory (`1280x800` & `390x844`), `npm run preview` lifecycle helper, tutorial dismissal, canvas plot click/drag helpers, save state helpers, console/pageerror collector.
- `e2e/test_tier1_features.py` — Self-contained tests covering F1–F12.
- `e2e/test_tier2_boundaries.py` — Insufficient coins, max level Lv.3, 0 stalls night, negative net profit / soft-lock rescue, corrupted `localStorage`, mobile `390x844` & desktop `1280x800` touch target & overflow checks.
- `e2e/test_tier3_combinations.py` — End-to-end flows: build stall -> set pricing -> open night -> collect tip / serve customers -> settle -> verify coins/encyclopedia/localStorage persistence across reload.
- `e2e/test_tier4_scenarios.py` — Multi-night progression, upgrading stalls, buying decorations, resetting save.

## 5. Execution Command
```bash
# Start preview server (or let suite auto-manage via helper if E2E_BASE_URL is not set)
npm run preview -- --port 4173 --strictPort &
python3 -m unittest discover -s e2e -v
```

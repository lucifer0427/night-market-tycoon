# E2E Test Suite Ready — 臺灣夜市大亨 (Taiwan Night Market Tycoon)

**Status:** READY FOR M5 VERIFICATION
**Test Framework:** Python `unittest` + Playwright (`1.65.2`) + `/usr/bin/google-chrome` (`headless=True`, `args=["--no-sandbox", "--enable-unsafe-swiftshader"]`)
**Target URL:** `http://localhost:4173/night-market-tycoon/` (`npm run preview`)

## Suite Inventory (19 Opaque-Box Tests)
- `e2e/__init__.py`
- `e2e/helpers.py` — Browser/page factory (`1280x800` & `390x844`), tutorial dismissal, HUD-safe `<canvas>` `elementFromPoint` click/drag helpers, scoped HUD/drawer/modal helpers, `localStorage` isolation & inspection.
- `e2e/test_tier1_features.py` (**11 tests**) — Self-contained feature coverage for **F1–F12**:
  - F1: Subpath `/night-market-tycoon/`, `lang="zh-Hant"`, zero 404/console errors, `<canvas>`
  - F2: All 6 stalls + 3 decorations + profit preview
  - F3: Pricing strategies (`薄利多銷`, `經典定價`, `豪華特調`)
  - F4: Stall upgrade (`Lv.1 → Lv.2`)
  - F5: `localStorage` (`night-market-tycoon-save-v1`) persistence across reload
  - F6: WebGL2 active + `> 20px` drag orbit does not open build drawer
  - F7 & F8: `< 8px` canvas plot click, stall build, open-phase customer feedback & tip interaction
  - F9: Mute toggle (`🔊` / `🔇`)
  - F10: Top HUD bar & `>= 44px` touch targets
  - F11: Tutorial, Culture Encyclopedia (`圖鑑`), and Daily Settlement Report Card (`今日營業成績單`)
  - F12: `prep → open → summary → next day prep` loop
- `e2e/test_tier2_boundaries.py` (**6 tests**) — Boundary & corner cases:
  - Insufficient coins guard (`coins == 50`, `臭豆腐` `$340` blocked, `stalls == []`)
  - Max level `Lv.3` guard
  - 0-stall night completion
  - Negative net profit & soft-lock rescue (`coins == 0` -> rescue to `>= 100`)
  - Corrupted `localStorage` JSON/schema recovery
  - Responsive viewports (`390x844` mobile & `1280x800` desktop): zero horizontal overflow (including open build drawer on `390x844`) & `>= 44x44` touch targets
- `e2e/test_tier3_combinations.py` (**1 test**) — Cross-feature E2E combination:
  - Build `珍珠奶茶` -> set `薄利多銷` -> open night -> collect tip -> settle -> verify `rev > 0` and exact arithmetic (`總收入 + 小費 - 進貨成本 - 清潔費 = 淨利`) -> verify Encyclopedia unlock -> reload & verify day/coins/stall/`pricingStrategy`/`unlockedEncyclopedia` persistence
- `e2e/test_tier4_scenarios.py` (**1 test**) — Real-world multi-night scenario:
  - Day 1 -> Day 2 -> Day 3 progression, upgrading stall to `Lv.2`, buying decoration, resetting save

## Verification Gate (Iteration 2)
- **Forensic Auditor**: `PASS` (`python3 -m py_compile e2e/*.py` exit 0; `unittest` discovery = `19` tests, exit 0; zero integrity violations)
- **Reviewers 1 & 2**: `APPROVE`
- **Challengers 1 & 2**: `CONFIRM`

## How to Run Against Built App (M5)
```bash
npm run build
npm run preview -- --port 4173 --strictPort &
python3 -m unittest discover -s e2e -v
```

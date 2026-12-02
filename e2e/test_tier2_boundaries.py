"""Tier 2 E2E tests: Boundary conditions, guards, resilience, and responsive layout."""

from __future__ import annotations

import re
import unittest

from playwright.sync_api import sync_playwright

from e2e.helpers import (
    assert_no_errors,
    click_stall_build_button,
    close_settlement_modal,
    create_page,
    dismiss_tutorial_if_present,
    get_coins,
    get_day,
    get_save_data,
    launch_browser,
    open_build_drawer_from_canvas,
    open_stall_drawer_from_canvas,
    set_save_data,
    start_night,
    wait_for_night_settlement,
)


class TestTier2Boundaries(unittest.TestCase):
    """Boundary, error-handling, and responsive viewport tests."""

    @classmethod
    def setUpClass(cls) -> None:
        cls._pw = sync_playwright().start()
        cls.browser = launch_browser(cls._pw)

    @classmethod
    def tearDownClass(cls) -> None:
        cls.browser.close()
        cls._pw.stop()

    def test_insufficient_coins_guard_blocks_expensive_stall(self) -> None:
        """Building 臭豆腐 ($340) when coins == 50 is blocked and coins/stalls stay unchanged."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            # Seed exact low-coin state ($50) via localStorage and reload
            save = get_save_data(page) or {}
            save.update(
                {
                    "day": 1,
                    "coins": 50,
                    "popularity": 1.0,
                    "stalls": [],
                    "tutorialCompleted": True,
                }
            )
            set_save_data(page, save)
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(400)

            coins_before = get_coins(page)
            self.assertEqual(coins_before, 50)

            open_build_drawer_from_canvas(page)

            tofu_btn = page.get_by_role("button", name=re.compile(r"臭豆腐"))
            if tofu_btn.count() == 0 or not tofu_btn.first.is_visible():
                drawer_sel = (
                    'aside, [role="dialog"], [role="region"], .drawer, [class*="drawer"], [class*="panel"]'
                )
                tofu_cards = (
                    page.locator(drawer_sel)
                    .locator("li, article, section, [role='listitem'], [role='region'], div")
                    .filter(has_text="臭豆腐")
                )
                for i in range(tofu_cards.count() - 1, -1, -1):
                    card = tofu_cards.nth(i)
                    if not card.is_visible():
                        continue
                    card_btn = card.get_by_role("button")
                    if card_btn.count() == 1 and card_btn.first.is_visible():
                        tofu_btn = card_btn
                        break

            self.assertGreater(tofu_btn.count(), 0)
            btn = tofu_btn.first
            if btn.is_disabled():
                self.assertTrue(btn.is_disabled())
            else:
                btn.click()
                page.wait_for_timeout(200)

            self.assertEqual(
                get_coins(page),
                50,
                "Coins must remain 50 when insufficient funds block building",
            )
            save_after = get_save_data(page)
            self.assertIsNotNone(save_after)
            self.assertEqual(
                len(save_after.get("stalls", [])),
                0,
                "No stall should be built when coins are insufficient",
            )
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_max_level_lv3_guard(self) -> None:
        """Upgrading a stall to Lv.3 disables or blocks any further upgrades."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            # Seed plenty of coins so we can upgrade Lv.1 -> Lv.2 -> Lv.3
            save = get_save_data(page) or {}
            save.update(
                {
                    "day": 1,
                    "coins": 2000,
                    "popularity": 2.0,
                    "stalls": [],
                    "tutorialCompleted": True,
                }
            )
            set_save_data(page, save)
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(400)

            coords = open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")

            open_stall_drawer_from_canvas(page, hint_coords=coords)

            # Upgrade Lv.1 -> Lv.2 -> Lv.3
            for target_lv in ("Lv.2", "Lv.3"):
                up_btn = page.get_by_role("button", name=re.compile(r"升級"))
                self.assertGreater(up_btn.count(), 0)
                self.assertTrue(up_btn.first.is_enabled())
                up_btn.first.click()
                page.wait_for_timeout(250)
                self.assertIn(target_lv, page.locator("body").inner_text())

            # At Lv.3, upgrade button should be disabled or replaced by 滿級/最高/MAX indicator
            coins_at_lv3 = get_coins(page)
            up_btn = page.get_by_role("button", name=re.compile(r"升級"))
            if up_btn.count() > 0 and up_btn.first.is_visible():
                self.assertTrue(
                    up_btn.first.is_disabled(),
                    "Upgrade button at Lv.3 should be disabled",
                )
                self.assertEqual(get_coins(page), coins_at_lv3)
            else:
                body_text = page.locator("body").inner_text()
                self.assertRegex(body_text, r"滿級|最高|MAX")
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_zero_stalls_night_completes_cleanly(self) -> None:
        """Clicking start night with 0 stalls triggers the 0-stall guard toast and stays in prep."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)
            self.assertEqual(get_day(page), 1)

            start_night(page)
            page.wait_for_timeout(300)
            self.assertIn("請先蓋至少一個攤位喔！", page.locator("body").inner_text())
            self.assertEqual(get_day(page), 1)
            cta = page.get_by_role("button", name=re.compile(r"夜市開張"))
            self.assertTrue(cta.first.is_visible())
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_negative_net_profit_and_soft_lock_rescue(self) -> None:
        """Soft-lock state (0 coins, 0 stalls) triggers rescue grant >= 100 coins on start night."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            # Seed 0 coins and 0 stalls so player cannot afford cheapest $100 stall
            save = get_save_data(page) or {}
            save.update(
                {
                    "day": 1,
                    "coins": 0,
                    "popularity": 1.0,
                    "stalls": [],
                    "tutorialCompleted": True,
                }
            )
            set_save_data(page, save)
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(400)

            self.assertEqual(get_coins(page), 0)

            start_night(page)
            page.wait_for_timeout(300)

            # Soft-lock rescue should grant rescue funds (>= 100) so player can build a stall
            coins_after = get_coins(page)
            self.assertGreaterEqual(
                coins_after,
                100,
                f"Expected soft-lock rescue to grant >= 100 coins, got {coins_after}",
            )
            self.assertEqual(get_day(page), 1)
            cta = page.get_by_role("button", name=re.compile(r"夜市開張"))
            self.assertTrue(cta.first.is_visible())
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_corrupted_local_storage_recovers_cleanly(self) -> None:
        """Corrupted JSON or invalid schema in localStorage recovers to valid initial state."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            # 1. Corrupt JSON string
            set_save_data(page, "{corrupted_json")
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(400)

            dismiss_tutorial_if_present(page)
            self.assertEqual(get_day(page), 1)
            self.assertGreater(get_coins(page), 0)

            # 2. Invalid schema object
            set_save_data(page, {"day": -99, "coins": "NaN", "stalls": "invalid"})
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(400)

            dismiss_tutorial_if_present(page)
            self.assertGreaterEqual(get_day(page), 1)
            self.assertGreaterEqual(get_coins(page), 0)
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_responsive_viewports_mobile_and_desktop(self) -> None:
        """390x844 (mobile) & 1280x800 (desktop) have no overflow and >=44px touch targets."""
        for vp in ({"width": 390, "height": 844}, {"width": 1280, "height": 800}):
            with self.subTest(viewport=vp):
                context, page, page_errors, console_errors = create_page(
                    self.browser, viewport=vp
                )
                try:
                    dismiss_tutorial_if_present(page)
                    overflow = page.evaluate(
                        "() => document.documentElement.scrollWidth > window.innerWidth"
                    )
                    self.assertFalse(
                        overflow,
                        f"Horizontal overflow detected at {vp['width']}x{vp['height']}",
                    )

                    for pattern in [r"圖鑑", r"🔊|🔇|音效", r"❓|說明|教學", r"夜市開張"]:
                        btn = page.get_by_role("button", name=re.compile(pattern)).first
                        self.assertTrue(btn.is_visible(), f"{pattern} not visible at {vp}")
                        box = btn.bounding_box()
                        self.assertIsNotNone(box)
                        self.assertGreaterEqual(box["height"], 44, f"{pattern} height < 44 at {vp}")
                        self.assertGreaterEqual(box["width"], 44, f"{pattern} width < 44 at {vp}")

                    if vp["width"] == 390:
                        open_build_drawer_from_canvas(page)
                        drawer_overflow = page.evaluate(
                            "() => document.documentElement.scrollWidth > window.innerWidth"
                        )
                        self.assertFalse(
                            drawer_overflow,
                            "Horizontal overflow detected at 390x844 with build drawer open",
                        )

                    assert_no_errors(page_errors, console_errors)
                finally:
                    context.close()


if __name__ == "__main__":
    unittest.main()

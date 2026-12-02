"""Tier 1 E2E tests: Self-contained feature verification for F1–F12."""

from __future__ import annotations

import re
import unittest

from playwright.sync_api import sync_playwright

from e2e.helpers import (
    BASE_URL,
    SAVE_KEY,
    assert_no_errors,
    click_stall_build_button,
    close_drawer_if_open,
    close_settlement_modal,
    create_page,
    dismiss_tutorial_if_present,
    drag_canvas,
    find_tip_button,
    get_coins,
    get_day,
    get_popularity,
    get_save_data,
    launch_browser,
    open_build_drawer_from_canvas,
    open_stall_drawer_from_canvas,
    start_night,
    wait_for_night_settlement,
)

ALL_STALLS = [
    ("珍珠奶茶", "100"),
    ("鹽酥雞", "180"),
    ("蚵仔煎", "260"),
    ("臭豆腐", "340"),
    ("套圈圈", "220"),
    ("撈金魚", "300"),
]


class TestTier1Features(unittest.TestCase):
    """Verify each core feature F1–F12 in isolation."""

    @classmethod
    def setUpClass(cls) -> None:
        cls._pw = sync_playwright().start()
        cls.browser = launch_browser(cls._pw)

    @classmethod
    def tearDownClass(cls) -> None:
        cls.browser.close()
        cls._pw.stop()

    def test_f1_subpath_lang_no_404_and_canvas(self) -> None:
        """F1: App loads at /night-market-tycoon/ with lang='zh-Hant', zero 404s, and <canvas>."""
        context = self.browser.new_context(viewport={"width": 1280, "height": 800})
        page = context.new_page()
        page_errors: list[str] = []
        console_errors: list[str] = []
        failed_responses: list[tuple[str, int]] = []

        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "console",
            lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
        )
        page.on(
            "response",
            lambda res: failed_responses.append((res.url, res.status))
            if res.status >= 400
            else None,
        )

        try:
            page.goto(BASE_URL, wait_until="networkidle")
            self.assertIn("/night-market-tycoon/", page.url)

            lang = page.evaluate("() => document.documentElement.lang")
            self.assertEqual(lang, "zh-Hant")

            canvas = page.locator("canvas").first
            self.assertTrue(canvas.is_visible())
            box = canvas.bounding_box()
            self.assertIsNotNone(box)
            self.assertGreater(box["width"], 0)
            self.assertGreater(box["height"], 0)

            self.assertEqual(
                failed_responses, [], f"HTTP >= 400 responses: {failed_responses}"
            )
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f2_build_drawer_lists_all_6_stalls_and_3_decorations(self) -> None:
        """F2: Build drawer displays all 6 stalls with cost/profit preview and 3 decorations."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)
            open_build_drawer_from_canvas(page)

            drawer_text = page.locator("body").inner_text()
            for stall_name, cost in ALL_STALLS:
                self.assertIn(stall_name, drawer_text)
                self.assertIn(cost, drawer_text)

            # Profit preview (售價 - 成本 or 利潤)
            self.assertTrue(
                any(k in drawer_text for k in ["利潤", "售價", "成本"]),
                f"Expected profit/cost preview in drawer text: {drawer_text[:300]}",
            )

            # Check 3 decorations (either in same drawer or via 裝飾 tab/button)
            deco_tab = page.get_by_role("button", name=re.compile(r"裝飾"))
            if deco_tab.count() > 0 and deco_tab.first.is_visible():
                deco_tab.first.click()
                page.wait_for_timeout(200)
                drawer_text = page.locator("body").inner_text()

            # Look for the 3 decoration themes (燈籠, 長椅, 樹)
            self.assertRegex(drawer_text, r"燈籠")
            self.assertRegex(drawer_text, r"長椅")
            self.assertRegex(drawer_text, r"樹")
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f3_pricing_strategies_update_displayed_price_and_profit(self) -> None:
        """F3: Selecting 薄利多銷 / 經典定價 / 豪華特調 updates displayed price/profit."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)
            coords = open_build_drawer_from_canvas(page)

            click_stall_build_button(page, "珍珠奶茶")
            open_stall_drawer_from_canvas(page, hint_coords=coords)

            budget_btn = page.get_by_role("button", name=re.compile(r"薄利多銷"))
            standard_btn = page.get_by_role("button", name=re.compile(r"經典定價"))
            premium_btn = page.get_by_role("button", name=re.compile(r"豪華特調"))

            self.assertTrue(budget_btn.first.is_visible())
            self.assertTrue(standard_btn.first.is_visible())
            self.assertTrue(premium_btn.first.is_visible())

            budget_btn.first.click()
            page.wait_for_timeout(150)
            budget_text = page.locator("body").inner_text()

            premium_btn.first.click()
            page.wait_for_timeout(150)
            premium_text = page.locator("body").inner_text()

            self.assertNotEqual(
                budget_text,
                premium_text,
                "Switching pricing strategy should update displayed price/profit",
            )
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f4_stall_upgrade_lv1_to_lv2(self) -> None:
        """F4: Upgrading a placed stall from Lv.1 to Lv.2 deducts coins and updates level."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)
            coords = open_build_drawer_from_canvas(page)

            click_stall_build_button(page, "珍珠奶茶")
            open_stall_drawer_from_canvas(page, hint_coords=coords)
            self.assertIn("Lv.1", page.locator("body").inner_text())

            coins_before = get_coins(page)
            upgrade_btn = page.get_by_role("button", name=re.compile(r"升級"))
            self.assertTrue(upgrade_btn.first.is_visible())
            upgrade_btn.first.click()
            page.wait_for_timeout(300)

            coins_after = get_coins(page)
            self.assertLess(coins_after, coins_before, "Upgrade must deduct coins")
            self.assertIn("Lv.2", page.locator("body").inner_text())
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f5_local_storage_save_and_reload_persistence(self) -> None:
        """F5: localStorage key night-market-tycoon-save-v1 is written and restored on reload."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)
            open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")

            coins_before_reload = get_coins(page)
            save_data = get_save_data(page)
            self.assertIsNotNone(save_data, f"{SAVE_KEY} should exist in localStorage")
            self.assertGreaterEqual(len(save_data.get("stalls", [])), 1)

            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(400)

            self.assertEqual(get_coins(page), coins_before_reload)
            save_after = get_save_data(page)
            self.assertIsNotNone(save_after)
            self.assertEqual(
                len(save_after.get("stalls", [])),
                len(save_data.get("stalls", [])),
            )
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f6_webgl2_active_and_drag_does_not_open_drawer(self) -> None:
        """F6: WebGL2 context is active on <canvas> and >20px drag orbits without opening drawer."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            canvas_info = page.evaluate(
                """() => {
                    const c = document.querySelector('canvas');
                    if (!c) return null;
                    const gl = c.getContext('webgl2') || c.getContext('webgl');
                    return {
                        width: c.width,
                        height: c.height,
                        hasGL: !!gl
                    };
                }"""
            )
            self.assertIsNotNone(canvas_info)
            self.assertGreater(canvas_info["width"], 0)
            self.assertGreater(canvas_info["height"], 0)
            self.assertTrue(canvas_info["hasGL"], "WebGL/WebGL2 context must be active")

            drag_canvas(page, dx=140, dy=50)
            # Build drawer should NOT open after dragging > 20px
            bbt = page.get_by_text("珍珠奶茶")
            self.assertFalse(
                bbt.count() > 0 and bbt.first.is_visible(),
                "Dragging >20px must not open the build drawer",
            )
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f7_f8_build_stall_open_phase_and_customer_feedback(self) -> None:
        """F7 & F8: Click plot opens drawer, build 珍珠奶茶, start night, see +$ feedback or tip."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)
            open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")
            close_drawer_if_open(page)

            coins_at_start = get_coins(page)
            start_night(page)

            # Poll during open phase for floating +$XX overlay, tip icon, or coin increase
            saw_feedback = False
            for _ in range(45):
                page.wait_for_timeout(1000)
                body_text = page.locator("body").inner_text()
                if re.search(r"\+\$\d+", body_text):
                    saw_feedback = True
                    break
                tip_btn = find_tip_button(page)
                if tip_btn is not None:
                    tip_btn.click()
                    saw_feedback = True
                    break
                if get_coins(page) > coins_at_start:
                    saw_feedback = True
                    break

            self.assertTrue(
                saw_feedback,
                "Expected +$XX customer overlay, tip icon, or coin increase during open phase",
            )
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f9_mute_toggle(self) -> None:
        """F9: Mute toggle (🔊 / 🔇) toggles state without errors."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            mute_btn = page.get_by_role("button", name=re.compile(r"🔊|🔇|音效|靜音"))
            self.assertGreater(mute_btn.count(), 0, "Mute toggle button not found")
            btn = mute_btn.first
            self.assertTrue(btn.is_visible())

            initial_text = btn.inner_text()
            btn.click()
            page.wait_for_timeout(150)
            toggled_text = btn.inner_text()

            self.assertNotEqual(
                initial_text,
                toggled_text,
                "Clicking mute toggle should change icon/label between 🔊 and 🔇",
            )
            btn.click()
            page.wait_for_timeout(150)
            self.assertEqual(btn.inner_text(), initial_text)
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f10_hud_elements_and_touch_targets(self) -> None:
        """F10: Top HUD shows coins, popularity, day, encyclopedia, mute, help; >= 44px targets."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            self.assertIsInstance(get_coins(page), int)
            self.assertIsInstance(get_popularity(page), int)
            self.assertEqual(get_day(page), 1)

            for pattern in [r"圖鑑", r"🔊|🔇|音效", r"❓|說明|教學", r"夜市開張"]:
                btn = page.get_by_role("button", name=re.compile(pattern))
                self.assertGreater(btn.count(), 0, f"Missing HUD button: {pattern}")
                self.assertTrue(btn.first.is_visible())
                box = btn.first.bounding_box()
                self.assertIsNotNone(box)
                self.assertGreaterEqual(
                    box["height"],
                    44,
                    f"Button {pattern} height {box['height']}px < 44px",
                )
                self.assertGreaterEqual(
                    box["width"],
                    44,
                    f"Button {pattern} width {box['width']}px < 44px",
                )
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f11_modals_tutorial_encyclopedia_and_settlement(self) -> None:
        """F11: Tutorial modal (via ❓), Culture Encyclopedia (📖 圖鑑), and Settlement modal."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            # 1. Tutorial modal via ❓ button
            dismiss_tutorial_if_present(page)
            help_btn = page.get_by_role("button", name=re.compile(r"❓|說明|教學"))
            help_btn.first.click()
            page.wait_for_timeout(200)

            modal_loc = page.locator('[role="dialog"], [aria-modal="true"], .modal, [class*="modal"], [class*="tutorial"]')
            self.assertGreater(modal_loc.count(), 0, "Tutorial modal did not open after clicking ❓")
            tut_text = modal_loc.first.inner_text()
            self.assertRegex(
                tut_text,
                r"步驟|教學|歡迎|夜市|點選空地|開張",
                f"Expected tutorial content inside modal, got: {tut_text[:200]}",
            )
            dismiss_tutorial_if_present(page)

            # 2. Culture Encyclopedia modal
            enc_btn = page.get_by_role("button", name=re.compile(r"圖鑑"))
            enc_btn.first.click()
            page.wait_for_timeout(200)
            enc_modal = page.locator('[role="dialog"], [aria-modal="true"], .modal, [class*="modal"]')
            self.assertGreater(enc_modal.count(), 0, "Encyclopedia modal did not open")
            enc_text = enc_modal.first.inner_text()
            self.assertRegex(
                enc_text,
                r"文化圖鑑|珍珠奶茶|尚未解鎖|未解鎖",
                f"Expected encyclopedia entries inside modal, got: {enc_text[:200]}",
            )
            close_drawer_if_open(page)

            # 3. Settlement modal after night ends
            open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")
            close_drawer_if_open(page)
            start_night(page)
            wait_for_night_settlement(page, timeout_ms=65000)
            report_text = page.locator("body").inner_text()
            self.assertIn("今日營業成績單", report_text)
            self.assertRegex(report_text, r"總收入|收入")
            self.assertRegex(report_text, r"淨利")
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_f12_full_day_night_cycle_prep_open_summary_next_prep(self) -> None:
        """F12: Full prep -> open -> summary -> next day prep transition."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)
            self.assertEqual(get_day(page), 1)

            open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")
            close_drawer_if_open(page)
            start_night(page)
            wait_for_night_settlement(page, timeout_ms=65000)
            close_settlement_modal(page)

            self.assertEqual(get_day(page), 2)
            # Start button should be available again in Day 2 prep phase
            cta = page.get_by_role("button", name=re.compile(r"夜市開張"))
            self.assertTrue(cta.first.is_visible())
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()


if __name__ == "__main__":
    unittest.main()

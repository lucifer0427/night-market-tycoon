"""Tier 5 E2E tests: Adversarial UI, focus/scroll preservation, 3D tip click, and budget pricing."""

from __future__ import annotations

import re
import unittest

from playwright.sync_api import sync_playwright

from e2e.helpers import (
    _is_canvas_at_point,
    assert_no_errors,
    click_stall_build_button,
    close_drawer_if_open,
    create_page,
    dismiss_tutorial_if_present,
    get_coins,
    get_save_data,
    launch_browser,
    open_build_drawer_from_canvas,
    open_stall_drawer_from_canvas,
    start_night,
    wait_for_night_settlement,
)


class TestTier5Adversarial(unittest.TestCase):
    """Adversarial E2E coverage for M5 Phase 2."""

    @classmethod
    def setUpClass(cls) -> None:
        cls._pw = sync_playwright().start()
        cls.browser = launch_browser(cls._pw)

    @classmethod
    def tearDownClass(cls) -> None:
        cls.browser.close()
        cls._pw.stop()

    def test_mute_persistence_and_reset_cancel_preserves_save(self) -> None:
        """Mute state persists across reload; two-step reset -> cancel preserves save; Escape closes modal."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            # Build a bubble_tea stall so save has non-default state (coins: 250 -> 150)
            open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")
            close_drawer_if_open(page)
            self.assertEqual(get_coins(page), 150)

            # Toggle mute on
            mute_btn = page.get_by_role("button", name=re.compile(r"音效|靜音")).first
            self.assertEqual(mute_btn.get_attribute("aria-pressed"), "false")
            mute_btn.click()
            page.wait_for_timeout(150)
            self.assertEqual(mute_btn.get_attribute("aria-pressed"), "true")

            # Reload and verify mute persists
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(400)

            mute_after = page.get_by_role("button", name=re.compile(r"音效|靜音")).first
            self.assertEqual(mute_after.get_attribute("aria-pressed"), "true")
            save_before = get_save_data(page)
            self.assertIsNotNone(save_before)
            self.assertTrue(save_before["soundMuted"])
            self.assertEqual(save_before["coins"], 150)

            # Open tutorial -> click 重設存檔 -> click 取消 -> Escape closes modal
            page.get_by_role("button", name=re.compile(r"新手說明")).first.click()
            page.wait_for_timeout(150)
            page.get_by_role("button", name=re.compile(r"重設存檔")).first.click()
            page.wait_for_timeout(150)
            page.get_by_role("button", name=re.compile(r"^取消$")).first.click()
            page.wait_for_timeout(150)

            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            self.assertEqual(page.locator(".modal-card").count(), 0)

            # Verify save was preserved
            self.assertEqual(get_coins(page), 150)
            save_after = get_save_data(page)
            self.assertIsNotNone(save_after)
            self.assertEqual(save_after["coins"], 150)
            self.assertEqual(len(save_after["stalls"]), 1)
            self.assertTrue(save_after["soundMuted"])

            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_open_phase_focus_preservation_and_drawer_closes_on_settle(self) -> None:
        """Keyboard focus survives >400ms HUD ticks in open phase, and open drawer closes on settleNight."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")
            close_drawer_if_open(page)

            start_night(page)

            # Focus the mute button in top bar and verify it stays the exact same DOM node across >400ms ticks
            mute_btn = page.get_by_role("button", name=re.compile(r"音效|靜音")).first
            mute_btn.focus()
            page.evaluate("() => { window.__focusedBtn = document.activeElement; }")
            page.wait_for_timeout(600)
            same_focus = page.evaluate("() => document.activeElement === window.__focusedBtn")
            self.assertTrue(same_focus, "Top-bar button lost focus during open-phase HUD ticks")

            # Open decoration drawer during open phase and verify it stays open across ticks, then closes on settle
            page.get_by_role("button", name=re.compile(r"街道裝飾")).first.click()
            page.wait_for_timeout(200)
            self.assertTrue(page.locator(".hud-drawer").first.is_visible())

            drawer_close_btn = page.locator(".hud-drawer").get_by_role("button", name="關閉面板")
            drawer_close_btn.focus()
            page.evaluate("() => { window.__drawerFocused = document.activeElement; }")
            page.wait_for_timeout(600)
            same_drawer_focus = page.evaluate(
                "() => document.activeElement === window.__drawerFocused"
            )
            self.assertTrue(
                same_drawer_focus,
                "Open drawer button lost focus during open-phase HUD ticks",
            )

            # Wait for night settlement and confirm drawer closed automatically behind modal
            wait_for_night_settlement(page, timeout_ms=65000)
            self.assertEqual(
                page.locator(".hud-drawer").count(),
                0,
                "Open HUD drawer must close automatically when night settles",
            )

            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_3d_tip_click_and_budget_pricing_in_settlement(self) -> None:
        """Select 薄利多銷 ($28), click 3D tip icon on <canvas> during night, and verify settlement math."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            # Build bubble_tea and switch pricing to 薄利多銷 ($28)
            coords = open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")
            close_drawer_if_open(page)

            open_stall_drawer_from_canvas(page, hint_coords=coords)
            budget_btn = page.get_by_role("button", name=re.compile(r"薄利多銷")).first
            budget_btn.click()
            page.wait_for_timeout(200)
            self.assertIn("售價 $28", page.locator(".hud-drawer").inner_text())
            close_drawer_if_open(page)

            start_night(page)

            # Wait until simulation time >= 5s (countdown <= 40s) so tip icon (4.0s delay) has spawned
            page.wait_for_function(
                """() => {
                    const m = document.body.innerText.match(/營業倒數\\s*(\\d+)\\s*秒/);
                    return m ? Number(m[1]) <= 40 : false;
                }""",
                timeout=15000,
            )

            # Probe above the stall's canvas coordinates to hit the floating 3D tip coin.
            # Retry across tip windows (4.0..10.5s, 11.5..18.0s, 19.0..25.5s) in case the
            # rotating coin is momentarily edge-on or between spawn intervals.
            canvas = page.locator("canvas").first
            box = canvas.bounding_box()
            assert box is not None
            tip_clicked = False
            dy_offsets = (-0.14, -0.11, -0.17, -0.08, -0.20)
            dx_offsets = (0.0, -0.025, 0.025, -0.05, 0.05)

            for _attempt in range(10):
                remaining = page.evaluate(
                    """() => {
                        const m = document.body.innerText.match(/營業倒數\\s*(\\d+)\\s*秒/);
                        return m ? Number(m[1]) : 0;
                    }"""
                )
                if remaining < 15:
                    break

                for dy in dy_offsets:
                    for dx in dx_offsets:
                        rx = min(0.95, max(0.05, coords[0] + dx))
                        ry = min(0.85, max(0.10, coords[1] + dy))
                        px = box["x"] + box["width"] * rx
                        py = box["y"] + box["height"] * ry
                        page.mouse.move(px, py)
                        is_pointer = canvas.evaluate("el => el.style.cursor === 'pointer'")
                        if not is_pointer or not _is_canvas_at_point(page, px, py):
                            continue
                        page.mouse.down()
                        page.mouse.up()
                        page.wait_for_timeout(40)
                        if "獲得小費" in page.locator("body").inner_text():
                            tip_clicked = True
                            break
                        if page.locator(".hud-drawer").count() > 0:
                            close_drawer_if_open(page)
                    if tip_clicked:
                        break
                if tip_clicked:
                    break
                page.wait_for_timeout(350)

            self.assertTrue(tip_clicked, "Failed to click floating 3D tip icon on <canvas>")

            wait_for_night_settlement(page, timeout_ms=65000)

            summary_text = page.locator(".modal-card").inner_text()
            m = re.search(
                r"總收入\s*\$(\d+)\s*\+\s*小費\s*\$(\d+)\s*[−-]\s*進貨成本\s*\$(\d+)\s*[−-]\s*清潔費\s*\$(\d+)\s*=\s*今日淨利\s*\$(-?\d+)",
                summary_text,
            )
            self.assertIsNotNone(m, f"Could not parse settlement equation from: {summary_text}")
            assert m is not None
            total_rev = int(m.group(1))
            bonus_tips = int(m.group(2))
            ing_cost = int(m.group(3))
            cleaning_fee = int(m.group(4))
            net_profit = int(m.group(5))

            self.assertGreater(total_rev, 0)
            self.assertEqual(total_rev % 28, 0, f"Expected $28 multiple for budget bubble_tea, got {total_rev}")
            self.assertGreaterEqual(bonus_tips, 15)
            self.assertEqual(cleaning_fee, 10)
            self.assertEqual(net_profit, total_rev + bonus_tips - ing_cost - cleaning_fee)

            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()


if __name__ == "__main__":
    unittest.main()

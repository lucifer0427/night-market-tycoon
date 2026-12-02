"""Tier 4 E2E tests: Multi-night progression, decorations, upgrades, and save reset."""

from __future__ import annotations

import re
import unittest

from playwright.sync_api import sync_playwright

from e2e.helpers import (
    assert_no_errors,
    click_stall_build_button,
    close_drawer_if_open,
    close_settlement_modal,
    create_page,
    dismiss_tutorial_if_present,
    get_coins,
    get_day,
    get_save_data,
    launch_browser,
    open_build_drawer_from_canvas,
    open_stall_drawer_from_canvas,
    start_night,
    wait_for_night_settlement,
)


class TestTier4Scenarios(unittest.TestCase):
    """Long-horizon multi-night scenarios and full reset verification."""

    @classmethod
    def setUpClass(cls) -> None:
        cls._pw = sync_playwright().start()
        cls.browser = launch_browser(cls._pw)

    @classmethod
    def tearDownClass(cls) -> None:
        cls.browser.close()
        cls._pw.stop()

    def test_multi_night_progression_upgrade_decoration_and_reset(self) -> None:
        """Day 1 -> Day 2 -> Day 3 with stall upgrade, decoration purchase, and save reset."""
        context, page, page_errors, console_errors = create_page(self.browser)
        page.on("dialog", lambda dialog: dialog.accept())
        try:
            dismiss_tutorial_if_present(page)
            self.assertEqual(get_day(page), 1)

            # Day 1: Build 珍珠奶茶 and complete Night 1
            coords = open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")
            close_drawer_if_open(page)

            start_night(page)
            wait_for_night_settlement(page, timeout_ms=65000)
            close_settlement_modal(page)
            self.assertEqual(get_day(page), 2)

            # Day 2: Unconditionally upgrade stall to Lv.2
            open_stall_drawer_from_canvas(page, hint_coords=coords)
            up_btn = page.get_by_role("button", name=re.compile(r"升級"))
            self.assertGreater(up_btn.count(), 0, "Upgrade button not found on Day 2")
            self.assertTrue(up_btn.first.is_visible(), "Upgrade button must be visible")
            self.assertTrue(up_btn.first.is_enabled(), "Upgrade button must be enabled on Day 2")

            coins_before_upgrade = get_coins(page)
            up_btn.first.click()
            page.wait_for_timeout(250)
            self.assertIn("Lv.2", page.locator("body").inner_text())
            self.assertLess(
                get_coins(page),
                coins_before_upgrade,
                "Coins must strictly decrease after upgrading to Lv.2",
            )
            close_drawer_if_open(page)

            # Day 2: Open decoration drawer/tab and unconditionally buy a decoration
            deco_btn = page.get_by_role("button", name=re.compile(r"裝飾"))
            if deco_btn.count() > 0 and deco_btn.first.is_visible():
                deco_btn.first.click()
            else:
                open_build_drawer_from_canvas(page)
                tab = page.get_by_role("button", name=re.compile(r"裝飾"))
                self.assertGreater(tab.count(), 0, "Decoration tab not found in drawer")
                tab.first.click()
            page.wait_for_timeout(200)

            drawer_sel = (
                'aside, [role="dialog"], [role="region"], .drawer, [class*="drawer"], [class*="panel"]'
            )
            buy_deco = page.locator(drawer_sel).get_by_role(
                "button", name=re.compile(r"燈籠|長椅|樹|購買")
            )
            self.assertGreater(buy_deco.count(), 0, "No decoration purchase button found")
            self.assertTrue(buy_deco.first.is_visible(), "Decoration button must be visible")
            self.assertTrue(buy_deco.first.is_enabled(), "Decoration button must be enabled")

            coins_before_deco = get_coins(page)
            buy_deco.first.click()
            page.wait_for_timeout(250)
            self.assertLess(
                get_coins(page),
                coins_before_deco,
                "Coins must strictly decrease after buying a decoration",
            )
            save_after_deco = get_save_data(page)
            self.assertIsNotNone(save_after_deco)
            self.assertGreaterEqual(
                len(save_after_deco.get("decorations", [])),
                1,
                "At least 1 decoration must be persisted in save data",
            )
            close_drawer_if_open(page)

            # Complete Night 2 -> Day 3
            start_night(page)
            wait_for_night_settlement(page, timeout_ms=65000)
            close_settlement_modal(page)
            self.assertEqual(get_day(page), 3)

            # Reset save (could be in settings/help modal or top bar)
            reset_btn = page.get_by_role("button", name=re.compile(r"重設|重新開始|清除存檔"))
            if reset_btn.count() == 0 or not reset_btn.first.is_visible():
                help_btn = page.get_by_role("button", name=re.compile(r"❓|說明|設定"))
                if help_btn.count() > 0 and help_btn.first.is_visible():
                    help_btn.first.click()
                    page.wait_for_timeout(200)
                reset_btn = page.get_by_role("button", name=re.compile(r"重設|重新開始|清除存檔"))

            self.assertGreater(reset_btn.count(), 0, "Reset save button not found")
            reset_btn.first.click()
            page.wait_for_timeout(250)

            # Handle optional in-page confirmation modal
            confirm_btn = page.get_by_role("button", name=re.compile(r"確定重設|確認|確定"))
            if confirm_btn.count() > 0 and confirm_btn.first.is_visible():
                confirm_btn.first.click()
                page.wait_for_timeout(300)

            dismiss_tutorial_if_present(page)
            self.assertEqual(get_day(page), 1, "Day must reset to 1 after resetting save")
            save_after_reset = get_save_data(page)
            if save_after_reset is not None:
                self.assertEqual(len(save_after_reset.get("stalls", [])), 0)
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()


if __name__ == "__main__":
    unittest.main()

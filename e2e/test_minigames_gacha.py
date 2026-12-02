"""E2E tests for interactive stall mini-games and Taiwan gacha collectibles."""

from __future__ import annotations

import re
import unittest

from playwright.sync_api import sync_playwright

from e2e.helpers import (
    assert_no_errors,
    click_stall_build_button,
    create_page,
    dismiss_tutorial_if_present,
    get_coins,
    launch_browser,
    open_build_drawer_from_canvas,
    open_stall_drawer_from_canvas,
)


class TestMiniGamesAndGacha(unittest.TestCase):
    """Verify interactive mini-games and gacha machine in real WebGL2 Chrome."""

    @classmethod
    def setUpClass(cls) -> None:
        cls._pw = sync_playwright().start()
        cls.browser = launch_browser(cls._pw)

    @classmethod
    def tearDownClass(cls) -> None:
        cls.browser.close()
        cls._pw.stop()

    def test_gacha_machine_pull_and_collection(self) -> None:
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            page.get_by_role("button", name=re.compile(r"扭蛋機")).click()
            dialog = page.get_by_role("dialog")
            dialog.wait_for(state="visible", timeout=5000)

            self.assertIn("目前代幣：2 枚", dialog.inner_text())
            self.assertIn("已收集 0 / 12", dialog.inner_text())

            pull_btn = dialog.get_by_role("button", name=re.compile(r"轉一次扭蛋"))
            pull_btn.click()

            self.assertIn("目前代幣：0 枚", dialog.inner_text())
            self.assertIn("已收集 1 / 12", dialog.inner_text())
            self.assertIn("新收藏", dialog.inner_text())
            self.assertTrue(pull_btn.is_disabled())

            dialog.get_by_role("button", name=re.compile(r"關閉扭蛋機")).click()
            dialog.wait_for(state="hidden", timeout=5000)

            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()

    def test_fried_chicken_minigame_earns_coins_and_tokens(self) -> None:
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            pt = open_build_drawer_from_canvas(page)
            self.assertIsNotNone(pt, "Expected to open build drawer from 3D canvas")
            click_stall_build_button(page, "鹽酥雞")
            coins_after_build = get_coins(page)
            self.assertEqual(coins_after_build, 70)

            # Re-open built stall drawer and launch mini-game
            open_stall_drawer_from_canvas(page, pt)  # type: ignore[arg-type]
            page.get_by_role("button", name=re.compile(r"進入 .*鹽酥雞.*小遊戲")).click()

            mg_dialog = page.locator("dialog.minigame-dialog")
            mg_dialog.wait_for(state="visible", timeout=5000)

            # Complete 3 rounds x 2 steps (6 clicks on action button)
            action_btn = mg_dialog.locator("button.minigame-action-btn")
            for _ in range(6):
                action_btn.wait_for(state="visible", timeout=3000)
                action_btn.click()
                page.wait_for_timeout(80)

            claim_btn = mg_dialog.get_by_role("button", name=re.compile(r"領取獎勵"))
            claim_btn.wait_for(state="visible", timeout=5000)
            claim_btn.click()
            mg_dialog.wait_for(state="hidden", timeout=5000)

            self.assertGreater(get_coins(page), coins_after_build)

            # Confirm gacha tokens increased (> 2)
            page.get_by_role("button", name=re.compile(r"扭蛋機")).click()
            gacha_dialog = page.get_by_role("dialog")
            gacha_dialog.wait_for(state="visible", timeout=5000)
            text = gacha_dialog.inner_text()
            self.assertRegex(text, r"目前代幣：[3-9]\d* 枚")

            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()


if __name__ == "__main__":
    unittest.main()

"""Tier 3 E2E tests: End-to-end multi-feature combination workflows."""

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
    find_tip_button,
    get_coins,
    get_day,
    get_save_data,
    launch_browser,
    open_build_drawer_from_canvas,
    open_stall_drawer_from_canvas,
    start_night,
    wait_for_night_settlement,
)


def _extract_signed_amount(text: str, label_pattern: str) -> int | None:
    """Extract a currency amount following a label pattern, avoiding count suffixes like (3份)."""
    # Prefer explicit $ amount on the same line
    m = re.search(
        rf"{label_pattern}[^\n\r$]*?([+\-]?\s*\$\s*\d[\d,]*)",
        text,
    )
    if not m:
        # Fallback: signed or plain integer not immediately followed by 份/次/個
        m = re.search(
            rf"{label_pattern}[^\n\r\d+\-]*([+\-]?\s*\d[\d,]*)(?!\s*[份次個])",
            text,
        )
    if not m:
        return None
    raw = m.group(1).replace("$", "").replace(",", "").replace(" ", "")
    return int(raw)


class TestTier3Combinations(unittest.TestCase):
    """End-to-end combination tests across UI, 3D world, Economy, Encyclopedia, and Save."""

    @classmethod
    def setUpClass(cls) -> None:
        cls._pw = sync_playwright().start()
        cls.browser = launch_browser(cls._pw)

    @classmethod
    def tearDownClass(cls) -> None:
        cls.browser.close()
        cls._pw.stop()

    def test_full_day_workflow_build_price_serve_settle_encyclopedia_persist(self) -> None:
        """Build 珍珠奶茶 -> set pricing -> open night -> collect tip -> settle -> verify math -> encyclopedia -> reload."""
        context, page, page_errors, console_errors = create_page(self.browser)
        try:
            dismiss_tutorial_if_present(page)

            # 1. Build 珍珠奶茶
            coords = open_build_drawer_from_canvas(page)
            click_stall_build_button(page, "珍珠奶茶")

            # 2. Reopen stall drawer & set pricing strategy to 薄利多銷
            open_stall_drawer_from_canvas(page, hint_coords=coords)
            budget_btn = page.get_by_role("button", name=re.compile(r"薄利多銷"))
            self.assertTrue(budget_btn.first.is_visible())
            budget_btn.first.click()
            page.wait_for_timeout(150)
            close_drawer_if_open(page)

            # 3. Start night
            start_night(page)

            # 4. During open phase, click tip/greet icon if one appears (excluding header HUD)
            for _ in range(30):
                if (
                    page.get_by_text("今日營業成績單").count() > 0
                    and page.get_by_text("今日營業成績單").first.is_visible()
                ):
                    break
                tip_btn = find_tip_button(page)
                if tip_btn is not None:
                    tip_btn.click()
                page.wait_for_timeout(1000)

            # 5. Wait for settlement modal
            wait_for_night_settlement(page, timeout_ms=65000)
            report_text = page.locator("body").inner_text()
            self.assertIn("今日營業成績單", report_text)

            # 6. Unconditionally verify net profit arithmetic & positive sales revenue
            rev = _extract_signed_amount(report_text, r"總收入")
            tips = _extract_signed_amount(report_text, r"小費") or 0
            ing = _extract_signed_amount(report_text, r"進貨成本")
            clean = _extract_signed_amount(report_text, r"清潔(?:維護)?費")
            net = _extract_signed_amount(report_text, r"(?:今日)?淨利")

            self.assertIsNotNone(rev, f"Missing 總收入 in report: {report_text[:300]}")
            self.assertIsNotNone(ing, f"Missing 進貨成本 in report: {report_text[:300]}")
            self.assertIsNotNone(clean, f"Missing 清潔費 in report: {report_text[:300]}")
            self.assertIsNotNone(net, f"Missing 淨利 in report: {report_text[:300]}")
            self.assertGreater(rev, 0, f"Expected rev > 0 with active stall, got {rev}")

            expected_net = rev + tips - abs(ing) - abs(clean)
            self.assertEqual(
                net,
                expected_net,
                f"Net profit mismatch: {rev} + {tips} - {abs(ing)} - {abs(clean)} != {net}",
            )

            close_settlement_modal(page)
            self.assertEqual(get_day(page), 2)
            coins_day2 = get_coins(page)

            # 7. Open Culture Encyclopedia & verify 珍珠奶茶 is unlocked
            enc_btn = page.get_by_role("button", name=re.compile(r"圖鑑"))
            enc_btn.first.click()
            page.wait_for_timeout(200)
            enc_modal = page.locator('[role="dialog"], [aria-modal="true"], .modal, [class*="modal"]')
            self.assertGreater(enc_modal.count(), 0)
            enc_text = enc_modal.first.inner_text()
            self.assertIn("珍珠奶茶", enc_text)
            close_drawer_if_open(page)

            # 8. Reload & verify persistence in both HUD and localStorage
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(400)

            self.assertEqual(get_day(page), 2)
            self.assertEqual(get_coins(page), coins_day2)

            save_data = get_save_data(page)
            self.assertIsNotNone(save_data)
            self.assertEqual(save_data.get("day"), 2)
            self.assertEqual(save_data.get("coins"), coins_day2)

            bubble_stalls = [
                s for s in save_data.get("stalls", []) if s.get("stallId") == "bubble_tea"
            ]
            self.assertEqual(
                len(bubble_stalls),
                1,
                f"Expected bubble_tea in saved stalls: {save_data.get('stalls')}",
            )
            self.assertEqual(
                bubble_stalls[0].get("pricingStrategy"),
                "budget",
                f"Expected pricingStrategy 'budget' persisted, got {bubble_stalls[0]}",
            )
            self.assertIn(
                "bubble_tea",
                save_data.get("unlockedEncyclopedia", []),
                f"Expected 'bubble_tea' in unlockedEncyclopedia: {save_data.get('unlockedEncyclopedia')}",
            )
            assert_no_errors(page_errors, console_errors)
        finally:
            context.close()


if __name__ == "__main__":
    unittest.main()

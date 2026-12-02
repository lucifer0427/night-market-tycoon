"""Shared opaque-box Playwright helpers for Night Market Tycoon E2E tests."""

from __future__ import annotations

import json
import os
import re
from typing import Any, Iterable, Optional

from playwright.sync_api import Browser, BrowserContext, Locator, Page, Playwright

BASE_URL = os.environ.get(
    "E2E_BASE_URL", "http://localhost:4173/night-market-tycoon/"
)
CHROME_PATH = "/usr/bin/google-chrome"
SAVE_KEY = "night-market-tycoon-save-v1"


def launch_browser(playwright: Playwright) -> Browser:
    """Launch headless Google Chrome with software WebGL2 enabled."""
    return playwright.chromium.launch(
        executable_path=CHROME_PATH,
        headless=True,
        args=["--no-sandbox", "--enable-unsafe-swiftshader"],
    )


def create_page(
    browser: Browser,
    viewport: dict[str, int] | None = None,
    clear_storage: bool = True,
) -> tuple[BrowserContext, Page, list[str], list[str]]:
    """Create a browser context & page with error listeners and optional storage reset.

    Returns (context, page, page_errors, console_errors).
    """
    if viewport is None:
        viewport = {"width": 1280, "height": 800}

    context = browser.new_context(viewport=viewport)
    page = context.new_page()

    page_errors: list[str] = []
    console_errors: list[str] = []

    page.on("pageerror", lambda err: page_errors.append(str(err)))

    def _on_console(msg: Any) -> None:
        if msg.type == "error":
            console_errors.append(msg.text)

    page.on("console", _on_console)

    page.goto(BASE_URL, wait_until="domcontentloaded")
    page.wait_for_selector("canvas", timeout=15000)

    if clear_storage:
        page.evaluate(f"() => localStorage.removeItem({json.dumps(SAVE_KEY)})")
        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector("canvas", timeout=15000)

    # Give Three.js and initial HUD render a brief moment to settle
    page.wait_for_timeout(400)
    return context, page, page_errors, console_errors


def assert_no_errors(page_errors: list[str], console_errors: list[str]) -> None:
    """Assert that no uncaught page errors or console errors occurred."""
    assert not page_errors, f"Uncaught page errors: {page_errors}"
    assert not console_errors, f"Console errors: {console_errors}"


def _click_first_visible(
    root: Page | Locator,
    patterns: Iterable[str],
    timeout_ms: int = 15000,
) -> bool:
    """Click the first visible and enabled button matching any regex pattern."""
    for pat in patterns:
        loc = root.get_by_role("button", name=re.compile(pat))
        count = loc.count()
        for i in range(count):
            btn = loc.nth(i)
            if btn.is_visible() and btn.is_enabled():
                btn.click(timeout=timeout_ms)
                return True
    return False


def dismiss_tutorial_if_present(page: Page) -> None:
    """Click through or skip the 3-step onboarding tutorial if it is visible."""
    skip_patterns = [r"跳過", r"略過", r"跳過教學"]
    next_patterns = [
        r"下一步",
        r"下一個",
        r"繼續",
        r"知道了",
        r"我知道了",
        r"好的",
        r"開始擺攤",
        r"進入夜市",
        r"開始經營",
        r"開始營業",
        r"開始遊戲",
        r"完成",
        r"出發",
        r"關閉",
        r"^✕$",
        r"^×$",
    ]
    modal_selector = '[role="dialog"], [aria-modal="true"]'
    page.wait_for_timeout(200)
    for _ in range(6):
        modal = page.locator(modal_selector)
        if modal.count() == 0:
            modal = page.locator(".modal-card")
        visible_modal: Locator | None = None
        for i in range(modal.count()):
            m = modal.nth(i)
            if m.is_visible():
                visible_modal = m
                break
        if visible_modal is None:
            break
        if _click_first_visible(visible_modal, skip_patterns):
            page.wait_for_timeout(200)
            continue
        if _click_first_visible(visible_modal, next_patterns):
            page.wait_for_timeout(200)
            continue
        break


def _is_canvas_at_point(page: Page, x: float, y: float) -> bool:
    """Return True if document.elementFromPoint(x, y) resolves to the <canvas>."""
    return bool(
        page.evaluate(
            """([px, py]) => {
                const el = document.elementFromPoint(px, py);
                return !!el && el.tagName.toLowerCase() === 'canvas';
            }""",
            [x, y],
        )
    )


def click_canvas_point(page: Page, rx: float, ry: float) -> None:
    """Click a relative (rx, ry) point inside the <canvas> bounding box (< 8px movement)."""
    canvas = page.locator("canvas").first
    box = canvas.bounding_box()
    assert box is not None and box["width"] > 0 and box["height"] > 0, "Canvas bounding box missing"
    x = box["x"] + box["width"] * rx
    y = box["y"] + box["height"] * ry
    assert _is_canvas_at_point(page, x, y), (
        f"Point ({x:.1f}, {y:.1f}) is intercepted by a non-canvas overlay"
    )
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.up()


def drag_canvas(page: Page, dx: float = 120, dy: float = 40) -> None:
    """Drag across the <canvas> (> 20px) to orbit the camera without triggering plot click."""
    canvas = page.locator("canvas").first
    box = canvas.bounding_box()
    assert box is not None and box["width"] > 0 and box["height"] > 0, "Canvas bounding box missing"
    start_x = box["x"] + box["width"] * 0.5
    start_y = box["y"] + box["height"] * 0.5
    page.mouse.move(start_x, start_y)
    page.mouse.down()
    page.mouse.move(start_x + dx, start_y + dy, steps=10)
    page.mouse.up()
    page.wait_for_timeout(200)


def close_drawer_if_open(page: Page) -> None:
    """Close the build/manage drawer or modal if a close button is visible."""
    drawer_or_modal = page.locator(
        'aside, [role="dialog"], [aria-modal="true"], [role="region"], .drawer, [class*="drawer"], [class*="panel"], .modal, [class*="modal"]'
    )
    for i in range(drawer_or_modal.count()):
        container = drawer_or_modal.nth(i)
        if container.is_visible():
            if _click_first_visible(container, [r"^✕$", r"^×$", r"關閉", r"收起"]):
                page.wait_for_timeout(150)
                return
    _click_first_visible(page, [r"^✕$", r"^×$", r"關閉", r"收起"])
    page.wait_for_timeout(150)


def _drawer_has_any_text(page: Page, expected_texts: list[str]) -> bool:
    """Check whether an open drawer/panel/aside/dialog contains any expected_texts."""
    drawer_sel = (
        'aside, [role="dialog"], [role="region"], .drawer, [class*="drawer"], [class*="panel"]'
    )
    containers = page.locator(drawer_sel)
    for i in range(containers.count()):
        c = containers.nth(i)
        if not c.is_visible():
            continue
        text = c.inner_text()
        if any(t in text for t in expected_texts):
            return True
    return False


def _probe_canvas_for_text(
    page: Page,
    expected_texts: list[str],
) -> Optional[tuple[float, float]]:
    """Probe <canvas> with < 8px clicks until a drawer containing expected_texts opens."""
    canvas = page.locator("canvas").first
    box = canvas.bounding_box()
    assert box is not None and box["width"] > 0 and box["height"] > 0, "Canvas bounding box missing"

    probe_points = [
        (0.30, 0.50),
        (0.70, 0.50),
        (0.35, 0.60),
        (0.65, 0.60),
        (0.25, 0.45),
        (0.75, 0.45),
        (0.40, 0.68),
        (0.60, 0.68),
        (0.22, 0.58),
        (0.78, 0.58),
        (0.32, 0.40),
        (0.68, 0.40),
        (0.42, 0.52),
        (0.58, 0.52),
        (0.20, 0.70),
        (0.80, 0.70),
    ]
    for rx, ry in probe_points:
        x = box["x"] + box["width"] * rx
        y = box["y"] + box["height"] * ry
        if not _is_canvas_at_point(page, x, y):
            continue
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.up()
        page.wait_for_timeout(200)
        if _drawer_has_any_text(page, expected_texts):
            return (rx, ry)
    return None


def open_build_drawer_from_canvas(page: Page) -> tuple[float, float]:
    """Probe <canvas> bounding box until the build drawer (with '珍珠奶茶') opens.

    Returns the relative (rx, ry) coordinates that opened the empty plot drawer.
    """
    close_drawer_if_open(page)
    coords = _probe_canvas_for_text(page, ["珍珠奶茶"])
    assert coords is not None, "Could not open build drawer by clicking any canvas plot"
    return coords


def open_stall_drawer_from_canvas(
    page: Page,
    hint_coords: tuple[float, float] | None = None,
) -> tuple[float, float]:
    """Open the manage drawer for a placed stall (shows pricing/upgrade controls)."""
    close_drawer_if_open(page)
    markers = ["薄利多銷", "經典定價", "升級"]
    if hint_coords is not None:
        click_canvas_point(page, hint_coords[0], hint_coords[1])
        page.wait_for_timeout(250)
        if _drawer_has_any_text(page, markers):
            return hint_coords

    coords = _probe_canvas_for_text(page, markers)
    assert coords is not None, "Could not open placed stall manage drawer from canvas"
    return coords


def click_stall_build_button(page: Page, stall_name: str) -> None:
    """Click the build/select button for a stall inside the build drawer without fragile '..' traversal."""
    btn = page.get_by_role("button", name=re.compile(stall_name))
    if btn.count() > 0 and btn.first.is_visible():
        btn.first.click()
        page.wait_for_timeout(300)
        return

    drawer_sel = (
        'aside, [role="dialog"], [role="region"], .drawer, [class*="drawer"], [class*="panel"]'
    )
    card_sel = "li, article, section, [role='listitem'], [role='region'], div"
    cards = page.locator(drawer_sel).locator(card_sel).filter(has_text=stall_name)
    # Iterate from innermost to outermost so we click the specific stall card's button
    count = cards.count()
    for i in range(count - 1, -1, -1):
        card = cards.nth(i)
        if not card.is_visible():
            continue
        card_btn = card.get_by_role("button")
        if card_btn.count() == 1 and card_btn.first.is_visible():
            card_btn.first.click()
            page.wait_for_timeout(300)
            return
        build_action = card.get_by_role("button", name=re.compile(r"建造|購買|擺攤|\$"))
        if build_action.count() > 0 and build_action.first.is_visible():
            build_action.first.click()
            page.wait_for_timeout(300)
            return

    raise AssertionError(f"Could not find build button for stall {stall_name!r}")


def find_tip_button(page: Page) -> Locator | None:
    """Find a visible tip/greet button outside the top <header> HUD."""
    non_header = page.locator("body > :not(header)")
    btn = non_header.get_by_role("button", name=re.compile(r"小費|招呼|💰"))
    for i in range(btn.count()):
        if btn.nth(i).is_visible():
            return btn.nth(i)
    return None


def _extract_hud_number(page: Page, icon_or_label: str) -> int:
    """Find a visible HUD element containing icon_or_label inside <header> (or fallback) and parse its integer."""
    header = page.locator("header, [role='banner'], .hud, [class*='hud'], [class*='top-bar']")
    scope: Page | Locator = header.first if header.count() > 0 and header.first.is_visible() else page

    loc = scope.locator(f"text={icon_or_label}")
    count = loc.count()
    for i in range(count):
        el = loc.nth(i)
        if not el.is_visible():
            continue
        text = el.inner_text()
        m = re.search(r"(-?\d[\d,]*)", text)
        if m:
            return int(m.group(1).replace(",", ""))
        parent_text = el.evaluate("node => node.parentElement ? node.parentElement.innerText : ''")
        m = re.search(r"(-?\d[\d,]*)", parent_text)
        if m:
            return int(m.group(1).replace(",", ""))
    raise AssertionError(f"Could not find visible HUD number for {icon_or_label!r}")


def get_coins(page: Page) -> int:
    """Parse current coin count from visible HUD."""
    return _extract_hud_number(page, "💰")


def get_popularity(page: Page) -> int:
    """Parse current popularity count from visible HUD."""
    return _extract_hud_number(page, "⭐")


def get_day(page: Page) -> int:
    """Parse current night/day number from visible HUD (e.g. '第 1 夜')."""
    header = page.locator("header, [role='banner'], .hud, [class*='hud'], [class*='top-bar']")
    text = (
        header.first.inner_text()
        if header.count() > 0 and header.first.is_visible()
        else page.locator("body").inner_text()
    )
    m = re.search(r"第\s*(\d+)\s*夜", text)
    assert m is not None, f"Could not find '第 N 夜' in HUD text: {text[:200]}"
    return int(m.group(1))


def start_night(page: Page) -> None:
    """Click the '夜市開張' CTA button to transition from prep to open phase."""
    btn = page.get_by_role("button", name=re.compile(r"夜市開張"))
    assert btn.count() > 0 and btn.first.is_visible(), "'夜市開張' button not visible"
    btn.first.click()
    page.wait_for_timeout(300)


def wait_for_night_settlement(page: Page, timeout_ms: int = 65000) -> None:
    """Wait for the Daily Settlement Report Card ('今日營業成績單') modal to appear."""
    page.get_by_text("今日營業成績單").wait_for(state="visible", timeout=timeout_ms)


def close_settlement_modal(page: Page) -> None:
    """Advance from the settlement modal to the next day's prep phase."""
    clicked = _click_first_visible(
        page,
        [r"下一夜", r"明天繼續", r"準備下一夜", r"繼續", r"確定", r"收下", r"關閉"],
        timeout_ms=15000,
    )
    assert clicked, "Could not find action button to close settlement modal"
    page.wait_for_timeout(300)


def get_save_data(page: Page) -> dict[str, Any] | None:
    """Read and parse night-market-tycoon-save-v1 from localStorage."""
    raw = page.evaluate(f"() => localStorage.getItem({json.dumps(SAVE_KEY)})")
    if raw is None:
        return None
    return json.loads(raw)


def set_save_data(page: Page, data: Any) -> None:
    """Write save data (dict or raw string) to localStorage."""
    payload = data if isinstance(data, str) else json.dumps(data)
    page.evaluate(
        "([k, v]) => localStorage.setItem(k, v)",
        [SAVE_KEY, payload],
    )

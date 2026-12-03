"""Layout of the settings page, measured in a real browser.

These are the claims a CSS parser cannot check: where the boxes actually land.
Only relative geometry is asserted (rows line up, a pair sits side by side, a
column takes most of the page), never absolute pixels or fonts, so the suite
gives the same answer on Linux, macOS and Windows.
"""
from playwright.sync_api import Page, expect

from page_objects.settings_page import SettingsPage


def _panel(page: Page, width: int, tab: str) -> SettingsPage:
    """Open the settings page at a viewport width with one tab selected."""
    page.set_viewport_size({"width": width, "height": 900})
    settings = SettingsPage(page)
    settings.goto()
    settings.select_tab(tab)
    return settings


def _box(locator) -> dict:
    box = locator.bounding_box()
    assert box, f"no bounding box for {locator}"
    return box


def _center_y(box: dict) -> float:
    return box["y"] + box["height"] / 2


def _right(box: dict) -> float:
    return box["x"] + box["width"]


def _bottom(box: dict) -> float:
    return box["y"] + box["height"]


def _first_row(page: Page):
    """The first dashboard-tab order row, once the async list has filled it."""
    row = page.locator("#dashboard-tab-order .dashboard-tab-order-item[data-provider]").first
    expect(row).to_be_visible()
    return row


def test_tab_order_row_is_horizontal(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1280, "providers").page
    row = _first_row(page)

    key = _box(row.locator(".dashboard-tab-order-key"))
    input_box = _box(row.locator("input.dashboard-tab-order-label"))
    move = _box(row.locator(".dashboard-tab-order-move"))

    assert abs(_center_y(key) - _center_y(input_box)) < 3
    assert abs(_center_y(move) - _center_y(input_box)) < 3
    assert move["x"] >= _right(input_box)


def test_tab_order_arrows_are_side_by_side(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1280, "providers").page
    buttons = _first_row(page).locator(".dashboard-tab-order-move button")
    expect(buttons).to_have_count(2)

    up = _box(buttons.nth(0))
    down = _box(buttons.nth(1))

    assert abs(_center_y(up) - _center_y(down)) < 2
    assert down["x"] >= _right(up)


def test_tab_order_rows_restack_on_narrow_viewports(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 640, "providers").page
    row = _first_row(page)

    row_box = _box(row)
    key = _box(row.locator(".dashboard-tab-order-key"))
    input_box = _box(row.locator("input.dashboard-tab-order-label"))
    move = _box(row.locator(".dashboard-tab-order-move"))

    # The rename input drops to its own line and takes the row's width rather
    # than being crushed into a column.
    assert input_box["y"] >= _bottom(key) - 1
    assert input_box["width"] > 0.8 * row_box["width"]
    # The arrows keep a line of their own below it (they follow the full-width
    # rename in the row), so neither they nor the input are squeezed.
    assert move["y"] >= _bottom(input_box) - 1
    assert move["x"] >= row_box["x"] and _right(move) <= _right(row_box)


def test_providers_panel_puts_its_sections_side_by_side(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1280, "providers").page
    sections = page.locator("#panel-providers > .settings-section")
    assert sections.count() >= 2

    first = _box(sections.nth(0))
    second = _box(sections.nth(1))

    assert abs(first["y"] - second["y"]) < 4
    assert second["x"] >= _right(first)


def test_providers_panel_collapses_to_one_column(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1000, "providers").page
    sections = page.locator("#panel-providers > .settings-section")
    assert sections.count() >= 2

    first = _box(sections.nth(0))
    second = _box(sections.nth(1))

    assert second["y"] >= _bottom(first) - 1
    assert abs(second["x"] - first["x"]) < 2


def test_short_checkbox_lists_pair_into_two_columns(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1280, "notifications").page
    section = page.locator(".settings-section", has=page.locator("#notify-warning"))
    rows = section.locator(".settings-checkbox-row-compact")
    assert rows.count() >= 3

    warning = _box(rows.nth(0))
    critical = _box(rows.nth(1))
    third = _box(rows.nth(2))

    assert abs(_center_y(warning) - _center_y(critical)) < 4
    assert critical["x"] >= _right(warning)
    assert third["y"] >= _bottom(warning) - 1


def test_short_checkbox_lists_stack_on_narrow_viewports(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 640, "notifications").page
    section = page.locator(".settings-section", has=page.locator("#notify-warning"))
    rows = section.locator(".settings-checkbox-row-compact")
    assert rows.count() >= 3

    warning = _box(rows.nth(0))
    critical = _box(rows.nth(1))

    assert critical["y"] >= _bottom(warning) - 1


def test_provider_card_toggle_columns_are_aligned(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1280, "providers").page
    # The cards' own rows: the unconfigured providers' disclosure insets its rows
    # and codex sub-profiles hang inside their section, so neither is a card row.
    rows = page.locator("#provider-toggles > .settings-toggle-row")
    expect(rows.first).to_be_visible()

    lefts: list[float] = []
    with_gear_button = False
    with_gear_slot = False
    for index in range(rows.count()):
        row = rows.nth(index)
        if not row.is_visible():
            continue
        item = row.locator(".settings-toggle-item").first
        if not item.count():
            continue
        lefts.append(_box(item)["x"])
        with_gear_button = with_gear_button or row.locator(".provider-settings-btn").count() > 0
        with_gear_slot = with_gear_slot or row.locator(".settings-toggle-gear-slot").count() > 0

    # A card with a gear button and one without both have to be measured, or the
    # alignment could hold for one kind of card and be wrong for the other.
    assert len(lefts) >= 4
    assert with_gear_button
    assert with_gear_slot
    assert max(lefts) - min(lefts) <= 2


def test_settings_main_uses_the_page_width(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1000, "general").page
    narrow = _box(page.locator("main.settings-main"))["width"]

    page = _panel(authenticated_page, 1600, "general").page
    wide = _box(page.locator("main.settings-main"))["width"]
    page_width = _box(page.locator(".settings-page"))["width"]

    # The old 760px pin would leave under half the page as margin and would not
    # grow between the two widths.
    assert wide > 0.6 * page_width
    assert wide > narrow + 100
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


def _overlaps(first: dict, second: dict) -> bool:
    return (
        first["x"] < _right(second)
        and second["x"] < _right(first)
        and first["y"] < second["y"] + second["height"]
        and second["y"] < first["y"] + first["height"]
    )


def _first_row(page: Page):
    """The first dashboard-tab order row, once the async list has filled it."""
    row = page.locator("#dashboard-tab-order .dashboard-tab-order-item[data-provider]").first
    expect(row).to_be_visible()
    return row


def test_tab_order_row_is_horizontal(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1280, "providers").page
    row = _first_row(page)

    row_box = _box(row)
    key = _box(row.locator(".dashboard-tab-order-key"))
    input_box = _box(row.locator("input.dashboard-tab-order-label"))
    move = _box(row.locator(".dashboard-tab-order-move"))

    assert abs(_center_y(key) - _center_y(input_box)) < 3
    assert abs(_center_y(move) - _center_y(input_box)) < 3
    assert move["x"] >= _right(input_box)
    # Sharing the line is not enough: the rename input has to stay wide enough to
    # type a tab name in, and the arrows have to stay inside the row.
    assert input_box["width"] > 0.3 * row_box["width"]
    assert _right(move) <= _right(row_box)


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
    # The arrows have to stay inside the row and off the input. Where exactly they
    # land is not pinned: they follow the full-width rename onto a line of their
    # own today, and a stylesheet that puts them beside the name instead is just
    # as good.
    assert move["x"] >= row_box["x"] and _right(move) <= _right(row_box)
    assert _bottom(move) <= _bottom(row_box)
    assert not _overlaps(move, input_box)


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
    # Selected by the checkbox each row holds, not by its position among the
    # compact rows: a row that loses the compact class must still be measured.
    warning = _box(page.locator("label:has(#notify-warning)"))
    critical = _box(page.locator("label:has(#notify-critical)"))
    reset = _box(page.locator("label:has(#notify-reset)"))

    assert abs(_center_y(warning) - _center_y(critical)) < 4
    assert critical["x"] >= _right(warning)
    assert reset["y"] >= _bottom(warning) - 1


def test_short_checkbox_lists_stack_on_narrow_viewports(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 640, "notifications").page
    warning = _box(page.locator("label:has(#notify-warning)"))
    critical = _box(page.locator("label:has(#notify-critical)"))

    assert critical["y"] >= _bottom(warning) - 1


def test_webhook_event_options_pair_into_two_columns(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1280, "notifications").page
    # The event options sit behind the webhook channel toggle, which discloses the
    # section through syncWebhookConfigVisibility (a local hide, no save). The
    # checkbox itself is a zero-size control painted by its label, so the label is
    # what a user clicks.
    page.locator("label.settings-toggle:has(#channel-webhook)").click()
    section = page.locator("#webhook-config-section")
    expect(section).to_be_visible()

    warning = _box(section.locator("label:has(#webhook-event-warning)"))
    critical = _box(section.locator("label:has(#webhook-event-critical)"))
    reset = _box(section.locator("label:has(#webhook-event-reset)"))

    assert abs(_center_y(warning) - _center_y(critical)) < 4
    assert critical["x"] >= _right(warning)
    assert reset["y"] >= _bottom(warning) - 1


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


def _apply_density(page: Page, density: str) -> None:
    """Set the body's layout class the way setLayoutDensity does, then measure."""
    page.evaluate(
        """density => {
            document.body.classList.remove('layout-compact', 'layout-normal', 'layout-default', 'layout-wide');
            document.body.classList.add(`layout-${density}`);
        }""",
        density,
    )


def _layout_max_width(page: Page) -> float:
    """The px cap the body's layout class gives the page (compact has none)."""
    value = page.evaluate("() => getComputedStyle(document.body).getPropertyValue('--layout-max-width').trim()")
    assert value.endswith("px"), value
    return float(value.removesuffix("px"))


def test_settings_main_uses_the_page_width(authenticated_page: Page) -> None:
    page = _panel(authenticated_page, 1000, "general").page
    narrow = _box(page.locator("main.settings-main"))["width"]

    page = _panel(authenticated_page, 1600, "general").page
    main = page.locator("main.settings-main")

    wide = _box(main)["width"]
    page_width = _box(page.locator(".settings-page"))["width"]

    # The old 760px pin would leave under half the page as margin and would not
    # grow between the two widths.
    assert wide > 0.6 * page_width
    assert wide > narrow + 100

    # And it follows the density preference instead of a pin of its own: each of
    # the classes style.css defines has to move the column, which a hard
    # max-width would not. The expected width is the class's own
    # --layout-max-width, read from the page, so the test does not pin the
    # number the design currently uses; the viewport is wider than every cap.
    page = _panel(authenticated_page, 2200, "general").page
    main = page.locator("main.settings-main")
    capped = {}
    for density in ("wide", "normal", "default"):
        _apply_density(page, density)
        cap = _layout_max_width(page)
        assert abs(_box(main)["width"] - cap) <= 4, density
        capped[density] = cap
    assert capped["wide"] < capped["normal"]
    _apply_density(page, "compact")
    compact = _box(main)["width"]
    # Re-read the page: a scrollbar that comes or goes with the density would
    # change it, and the comparison is against this density's page.
    assert compact >= 0.95 * _box(page.locator(".settings-page"))["width"]

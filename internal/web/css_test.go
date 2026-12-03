package web

import (
	"regexp"
	"strings"
	"testing"
)

// readCSS reads one of the embedded stylesheets, named as it sits under static/.
func readCSS(t *testing.T, name string) string {
	t.Helper()
	data, err := staticFS.ReadFile("static/" + name)
	if err != nil {
		t.Fatalf("read static/%s: %v", name, err)
	}
	return string(data)
}

// cssRule returns the declaration block for the first rule whose selector list
// has the given selector as one of its own selectors, so assertions do not
// accidentally match a neighbouring rule that happens to share a property. A
// rule that only ends with the selector (".provider-unconfigured >
// .settings-toggle-row") is a different rule and does not count.
func cssRule(t *testing.T, css, selector string) string {
	t.Helper()
	re := regexp.MustCompile(`(?m)^\s*(?:[^@{},]+,)*\s*\Q` + selector + `\E\s*(?:,[^{}]*)?\{([^}]*)\}`)
	m := re.FindStringSubmatch(css)
	if m == nil {
		t.Fatalf("no CSS rule found for %s", selector)
	}
	return m[1]
}

// cssBlock returns the body of the first block whose prelude is the given
// selector or at-rule, so a whole block (an @media query, a theme root) is read
// instead of sliced by hand. The prelude must name the block's own start: a
// query used by several blocks needs cssBlocks.
func cssBlock(t *testing.T, css, prelude string) string {
	t.Helper()
	bodies := cssBlocks(t, css, prelude)
	if len(bodies) == 0 {
		t.Fatalf("no CSS block opens after %q", prelude)
	}
	return bodies[0]
}

// cssBlocks returns the body of every block whose prelude is the given selector
// or at-rule. A width is not unique: "@media (max-width: 720px)" is used by
// several blocks, so a check has to name the one it means by its contents.
func cssBlocks(t *testing.T, css, prelude string) []string {
	t.Helper()
	var bodies []string
	for offset := 0; ; {
		i := strings.Index(css[offset:], prelude)
		if i < 0 {
			return bodies
		}
		start := offset + i + len(prelude)
		open := strings.Index(css[start:], "{")
		if open < 0 {
			t.Fatalf("no CSS block opens after %q", prelude)
		}
		body, end := cssBlockBody(t, css, start+open)
		bodies = append(bodies, body)
		offset = end
	}
}

// cssBlockBody returns the text between the braces that start at open, and the
// offset just past the closing one.
func cssBlockBody(t *testing.T, css string, open int) (string, int) {
	t.Helper()
	depth := 0
	for i := open; i < len(css); i++ {
		switch css[i] {
		case '{':
			depth++
		case '}':
			depth--
			if depth == 0 {
				return css[open+1 : i], i + 1
			}
		}
	}
	t.Fatalf("unterminated CSS block at offset %d", open)
	return "", len(css)
}

// The tab order list is one row per provider and onWatch ships 16 providers, so
// a row that stacks its label and input vertically turns this section into
// roughly 1,900px of scrolling. Each row must lay its columns out horizontally.
func TestCSS_DashboardTabOrderRowIsHorizontal(t *testing.T) {
	t.Parallel()

	css := readCSS(t, "style.css")
	rule := cssRule(t, css, ".dashboard-tab-order-item")

	if !strings.Contains(rule, "display: grid") {
		t.Error(".dashboard-tab-order-item must use a grid so name, input and controls share one row")
	}
	if !strings.Contains(rule, "grid-template-columns") {
		t.Error(".dashboard-tab-order-item must declare grid-template-columns to align rows into columns")
	}

	fields := cssRule(t, css, ".dashboard-tab-order-fields")
	if strings.Contains(fields, "flex-direction: column") {
		t.Error(".dashboard-tab-order-fields must not stack its children vertically")
	}
}

// Stacking the two reorder arrows vertically forces the row taller than its
// text content needs.
func TestCSS_DashboardTabOrderArrowsAreSideBySide(t *testing.T) {
	t.Parallel()

	css := readCSS(t, "style.css")
	rule := cssRule(t, css, ".dashboard-tab-order-move")

	if strings.Contains(rule, "flex-direction: column") {
		t.Error(".dashboard-tab-order-move must lay the arrows out side by side, not stacked")
	}
}

// The grid only makes sense while there is room for it; narrow viewports must
// fall back to the stacked layout rather than crushing the rename input.
func TestCSS_DashboardTabOrderStacksOnNarrowViewports(t *testing.T) {
	t.Parallel()

	css := readCSS(t, "style.css")

	// Other sections share this width, so the block that restacks the tab order
	// has to be found by what it contains.
	var restacks bool
	for _, block := range cssBlocks(t, css, "@media (max-width: 720px)") {
		if strings.Contains(block, ".dashboard-tab-order-item") {
			restacks = true
		}
	}
	if !restacks {
		t.Error("expected a narrow-viewport breakpoint that restacks the tab order rows")
	}
}

// Density is the point of the change, so pin the paddings that drive row height.
func TestCSS_SettingsSectionsAreCompact(t *testing.T) {
	t.Parallel()

	css := readCSS(t, "style.css")

	section := cssRule(t, css, ".settings-section")
	if strings.Contains(section, "padding: 24px") {
		t.Error(".settings-section still uses the original 24px padding")
	}

	desc := cssRule(t, css, ".settings-section-desc")
	if strings.Contains(desc, "margin: 0 0 20px") {
		t.Error(".settings-section-desc still reserves a 20px gap under every description")
	}

	toggleRow := cssRule(t, css, ".settings-toggle-row")
	if strings.Contains(toggleRow, "padding: 14px 16px") {
		t.Error(".settings-toggle-row still uses the original 14px padding")
	}
}

// Short checkbox labels waste half the row when forced full width.
func TestCSS_ShortCheckboxListsUseTwoColumns(t *testing.T) {
	t.Parallel()

	// The compact variant has to exist, and the short options have to use it.
	cssRule(t, readCSS(t, "style.css"), ".settings-checkbox-row-compact")

	html := readTemplate(t, "settings.html")
	if !strings.Contains(html, "settings-checkbox-row settings-checkbox-row-compact") {
		t.Error("the short webhook event and notification type options should use the compact variant")
	}
}

// Cards without a gear button let the toggle group slide right, so the
// Telemetry and Dashboard columns landed at a different x on almost every card.
// Fixed-width toggle slots plus a reserved gear slot keep the columns straight.
func TestCSS_ProviderCardToggleColumnsAreAligned(t *testing.T) {
	t.Parallel()

	css := readCSS(t, "style.css")
	item := cssRule(t, css, ".settings-toggle-item")
	if !strings.Contains(item, "width:") {
		t.Error(".settings-toggle-item needs a fixed width so the columns align across cards")
	}

	// The rule that reserves the gear's width has to exist for that to hold.
	cssRule(t, css, ".settings-toggle-gear-slot")
}

// The settings column was pinned to 760px while the dashboard already scales to
// var(--layout-max-width), so on a wide window more than half the page was empty
// margin. Settings now follows the same width (and the same density preference).
func TestCSS_SettingsMainUsesFullPageWidth(t *testing.T) {
	t.Parallel()

	css := readCSS(t, "style.css")
	rule := cssRule(t, css, ".settings-main")

	if strings.Contains(rule, "max-width: 760px") {
		t.Error(".settings-main still pins the settings column to 760px")
	}
	if !strings.Contains(rule, "var(--layout-max-width") {
		t.Error(".settings-main should follow --layout-max-width like the dashboard does")
	}
}

// With the full page width available, the Providers tab puts the tab-order list
// and the provider controls side by side instead of stacking them into one very
// long column.
func TestCSS_ProvidersPanelIsTwoColumns(t *testing.T) {
	t.Parallel()

	css := readCSS(t, "style.css")
	rule := cssRule(t, css, "#panel-providers.settings-panel.active")

	if !strings.Contains(rule, "display: grid") {
		t.Error("the Providers panel should lay its two sections out side by side")
	}
	if !strings.Contains(rule, "grid-template-columns") {
		t.Error("the Providers panel needs a column template")
	}

	var collapses bool
	for _, block := range cssBlocks(t, css, "@media (max-width: 1100px)") {
		if strings.Contains(block, "#panel-providers.settings-panel.active") {
			collapses = true
		}
	}
	if !collapses {
		t.Error("the side-by-side layout must collapse back to one column on narrow windows")
	}
}

// The attention dot and the tooltip must be defined for both themes: the
// variables the rules read have to exist under the default (dark) root and
// under the light override, and the tooltip needs a light-surface shadow.
func TestMenubarAttentionDotThemeCoverage(t *testing.T) {
	css := readCSS(t, "menubar.css")

	darkRoot := cssBlock(t, css, ":root")
	lightRoot := cssBlock(t, css, `:root[data-theme="light"]`)

	for _, variable := range []string{"--attention:", "--attention-halo:"} {
		if !strings.Contains(darkRoot, variable) {
			t.Errorf("dark theme is missing %s", variable)
		}
		if !strings.Contains(lightRoot, variable) {
			t.Errorf("light theme is missing %s", variable)
		}
	}

	// The rules that read those variables have to exist, and the tooltip needs
	// its own light-theme override.
	cssRule(t, css, ".provider-status-dot.status-attention")
	cssRule(t, css, ".provider-status-tip")
	cssRule(t, css, `:root[data-theme="light"] .provider-status-tip`)
}

// The attention state must not replace the dot's severity fill. A paused
// account at 100% still reads red, with attention carried by a ring that adds
// an amber halo rather than a background of its own. The markup side of this
// (which classes a card's dot gets) is covered by the vitest tests.
func TestMenubarAttentionRuleKeepsSeverityFill(t *testing.T) {
	css := readCSS(t, "menubar.css")

	rule := cssRule(t, css, ".provider-status-dot.status-attention")
	if strings.Contains(rule, "background:") {
		t.Fatalf("the attention rule must not override the severity background:\n%s", rule)
	}
	if !strings.Contains(rule, "box-shadow") {
		t.Fatalf("the attention rule must add a ring:\n%s", rule)
	}
	if !strings.Contains(rule, "var(--attention)") || !strings.Contains(rule, "var(--attention-halo)") {
		t.Fatalf("the attention ring must use the themed attention variables:\n%s", rule)
	}
}

// The popover icon map falls through to the OpenAI icon for unknown providers,
// so the Zenmux rule has to be styled with Zenmux's own icon.
func TestCSS_MenubarZenmuxIcon(t *testing.T) {
	css := readCSS(t, "menubar.css")

	assertIconMask(t, cssRule(t, css, ".provider-icon-zenmux"), "zenmux")
}

// The dashboard reads its grid by element id (that is a template check) and the
// popover its icon by class, so the class has to carry Command Code's own icon.
func TestCSS_MenubarCommandCodeIcon(t *testing.T) {
	css := readCSS(t, "menubar.css")

	assertIconMask(t, cssRule(t, css, ".provider-icon-commandcode"), "commandcode")
}

// assertIconMask checks both mask declarations, not just one of them: WebKit
// needs the prefixed property and a rule that kept the prefix right while the
// standard one drifted is still the wrong icon in Firefox. The property is
// anchored to the start of a declaration because "mask-image" is a substring of
// "-webkit-mask-image".
func assertIconMask(t *testing.T, rule, provider string) {
	t.Helper()
	for _, property := range []string{"-webkit-mask-image", "mask-image"} {
		decl := regexp.MustCompile(`(?m)^\s*` + regexp.QuoteMeta(property) + `:\s*url\("/static/icons/` + regexp.QuoteMeta(provider) + `.svg"\)`)
		if !decl.MatchString(rule) {
			t.Fatalf("the %s mask rule must point at its own icon with %s:\n%s", provider, property, rule)
		}
	}
}

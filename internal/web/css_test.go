package web

import (
	"regexp"
	"strings"
	"testing"
)

// readCSS reads one of the embedded stylesheets, named as it sits under static/,
// with its /* */ comments stripped: a commented-out declaration must not satisfy
// a check, and a comment holding a brace must not misplace one.
func readCSS(t *testing.T, name string) string {
	t.Helper()
	data, err := staticFS.ReadFile("static/" + name)
	if err != nil {
		t.Fatalf("read static/%s: %v", name, err)
	}
	return cssComment.ReplaceAllString(string(data), "")
}

var cssComment = regexp.MustCompile(`(?s)/\*.*?\*/`)

// cssRuleText is one top-level rule: its prelude (the selector list or at-rule)
// and its declaration body.
type cssRuleText struct {
	prelude string
	body    string
}

// topLevelRules returns every top-level rule in file order. A rule nested in an
// at-rule is not top-level: a check on a narrow viewport has to name the query it
// belongs to, so it takes the query's block and reads the rule out of that. It
// does not understand quoted strings or parentheses, which the sheets here do not
// need (a brace inside a value or a url() would need a real parser).
func topLevelRules(t *testing.T, css string) []cssRuleText {
	t.Helper()
	var rules []cssRuleText
	for offset := 0; ; {
		open := strings.Index(css[offset:], "{")
		if open < 0 {
			return rules
		}
		open += offset
		prelude := css[offset:open]
		// A statement such as @charset ends with ';' and belongs to no rule.
		if i := strings.LastIndex(prelude, ";"); i >= 0 {
			prelude = prelude[i+1:]
		}
		body, end := cssBlockBody(t, css, open)
		rules = append(rules, cssRuleText{prelude: strings.TrimSpace(prelude), body: body})
		offset = end
	}
}

// cssRuleBody returns the body of the first top-level rule whose selector list
// names the selector as a standalone entry, so a rule that merely ends with it
// (".provider-unconfigured > .settings-toggle-row") and one nested in an @media
// block are not mistaken for it. It is the first match: a later duplicate that
// overrides this one is not seen.
func cssRuleBody(t *testing.T, css, selector string) (string, bool) {
	t.Helper()
	for _, rule := range topLevelRules(t, css) {
		if listsSelector(rule.prelude, selector) {
			return rule.body, true
		}
	}
	return "", false
}

// listsSelector reports whether the selector list has the selector as one of its
// own entries.
func listsSelector(prelude, selector string) bool {
	for _, entry := range strings.Split(prelude, ",") {
		if strings.TrimSpace(entry) == selector {
			return true
		}
	}
	return false
}

// cssRule returns the body of the first top-level rule for the selector, failing
// when there is none.
func cssRule(t *testing.T, css, selector string) string {
	t.Helper()
	body, ok := cssRuleBody(t, css, selector)
	if !ok {
		t.Fatalf("no top-level CSS rule found for %s", selector)
	}
	return body
}

// declaration returns the value the rule body sets for the property. It is
// anchored to a declaration, so "max-width:" cannot answer for "width:".
func declaration(body, property string) (string, bool) {
	for _, part := range strings.Split(body, ";") {
		name, value, ok := strings.Cut(part, ":")
		if ok && strings.TrimSpace(name) == property {
			return strings.TrimSpace(value), true
		}
	}
	return "", false
}

// cssBlock returns the body of the block whose prelude is exactly the given
// selector or at-rule, so a whole block (an @media query, a theme root) is read
// instead of sliced by hand. A query used by several blocks needs cssBlocks.
func cssBlock(t *testing.T, css, prelude string) string {
	t.Helper()
	bodies := cssBlocks(t, css, prelude)
	if len(bodies) == 0 {
		t.Fatalf("no CSS block for %q", prelude)
	}
	return bodies[0]
}

// cssBlocks returns the body of every top-level block whose prelude is exactly
// the given selector or at-rule. Exact, so a stray ":root[data-theme=\"light\"]
// .zz" is not taken for the light root and "@media (max-width: 720px) and (...)"
// is not taken for the plain query. A width is not unique, so a check names the
// block it means by what it contains.
func cssBlocks(t *testing.T, css, prelude string) []string {
	t.Helper()
	var bodies []string
	for _, rule := range topLevelRules(t, css) {
		if rule.prelude == prelude {
			bodies = append(bodies, rule.body)
		}
	}
	return bodies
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
	// has to be found by its declaration, not by the query alone.
	var restacks bool
	for _, block := range cssBlocks(t, css, "@media (max-width: 720px)") {
		rule, ok := cssRuleBody(t, block, ".dashboard-tab-order-item")
		if !ok {
			continue
		}
		if columns, ok := declaration(rule, "grid-template-columns"); ok && columns == "auto minmax(0, 1fr) auto" {
			restacks = true
		}
	}
	if !restacks {
		t.Error("a narrow-viewport breakpoint must restack the tab order rows into three columns")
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
	if _, ok := declaration(item, "width"); !ok {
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
		rule, ok := cssRuleBody(t, block, "#panel-providers.settings-panel.active")
		if !ok {
			continue
		}
		if columns, ok := declaration(rule, "grid-template-columns"); ok && columns == "minmax(0, 1fr)" {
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
// standard one drifted is still the wrong icon in Firefox.
func assertIconMask(t *testing.T, rule, provider string) {
	t.Helper()
	want := `url("/static/icons/` + provider + `.svg")`
	for _, property := range []string{"-webkit-mask-image", "mask-image"} {
		value, ok := declaration(rule, property)
		if !ok || value != want {
			t.Fatalf("%s must be %s, got %q:\n%s", property, want, value, rule)
		}
	}
}

// Every icon a stylesheet masks has to be embedded: a renamed file would leave
// the rule painting nothing, and neither the dashboard nor the popover would say
// why. A ?query or #fragment is dropped the way the template check drops ?v=. The
// floor is what the two sheets carry today, so a quoting change that stops the
// pattern matching cannot turn this into a pass that checks nothing.
func TestCSS_StaticURLsExist(t *testing.T) {
	t.Parallel()

	ref := regexp.MustCompile(`url\(\s*["']?((?:\{\{\.BasePath\}\})?/static/[^"'\s)]*)["']?\s*\)`)
	found := 0
	for _, name := range []string{"style.css", "menubar.css"} {
		for _, match := range ref.FindAllStringSubmatch(readCSS(t, name), -1) {
			found++
			path := strings.TrimPrefix(match[1], "{{.BasePath}}")
			path = strings.TrimPrefix(path, "/")
			if q := strings.IndexAny(path, "?#"); q >= 0 {
				path = path[:q]
			}
			if _, err := staticFS.ReadFile(path); err != nil {
				t.Errorf("%s references %s, which is not in staticFS: %v", name, match[1], err)
			}
		}
	}
	// The floor is the number of urls these two sheets carry today. Each icon the
	// popover masks is declared twice, once for the prefixed property and once for
	// the standard one.
	if found < 38 {
		t.Errorf("only %d /static urls found in the stylesheets, want at least 38", found)
	}
}

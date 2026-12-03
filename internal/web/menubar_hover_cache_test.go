package web

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// readMenubarCSS loads the popover stylesheet, which the page links instead of
// carrying it inline.
func readMenubarCSS(t *testing.T) string {
	t.Helper()
	css, err := staticFS.ReadFile("static/menubar.css")
	if err != nil {
		t.Fatal(err)
	}
	return string(css)
}

// readMenubarJS loads the popover script's source, which is where the card
// markup and the fetch and cache logic live now that the page links it.
func readMenubarJS(t *testing.T) string {
	t.Helper()
	src, err := menubarSource()
	if err != nil {
		t.Fatal(err)
	}
	return string(src)
}

// menubarSlice returns the text between two anchors, failing when either is
// missing.
func menubarSlice(t *testing.T, html, start, end string) string {
	t.Helper()
	startIndex := strings.Index(html, start)
	if startIndex < 0 {
		t.Fatalf("the menubar page is missing %q", start)
	}
	endIndex := strings.Index(html[startIndex:], end)
	if endIndex < 0 {
		t.Fatalf("the menubar page is missing %q after %q", end, start)
	}
	return html[startIndex : startIndex+endIndex]
}

// The attention dot and the tooltip must be defined for both themes: the
// variables the rules read have to exist under the default (dark) root and
// under the light override, and the tooltip needs a light-surface shadow.
func TestMenubarAttentionDotThemeCoverage(t *testing.T) {
	css := readMenubarCSS(t)

	darkRoot := menubarSlice(t, css, ":root {", ":root[data-theme=\"light\"] {")
	lightRoot := menubarSlice(t, css, ":root[data-theme=\"light\"] {", "* {")

	for _, variable := range []string{"--attention:", "--attention-halo:"} {
		if !strings.Contains(darkRoot, variable) {
			t.Errorf("dark theme is missing %s", variable)
		}
		if !strings.Contains(lightRoot, variable) {
			t.Errorf("light theme is missing %s", variable)
		}
	}

	if !strings.Contains(css, ".provider-status-dot.status-attention") {
		t.Error("the attention dot rule is missing")
	}
	if !strings.Contains(css, ".provider-status-tip") {
		t.Error("the tooltip rule is missing")
	}
	if !strings.Contains(css, ":root[data-theme=\"light\"] .provider-status-tip") {
		t.Error("the tooltip has no light-theme rule")
	}
}

// init() runs before the first fetch and its first render, so every binding
// the render and snapshot-restore paths read must already be initialized.
// Calling init() from the middle of the script (above the snapshot generation
// counters) threw a temporal-dead-zone ReferenceError and left the popover
// stuck on "Loading" with no provider cards. The script therefore does not
// start itself: the entry module imports it, which finishes evaluating it, and
// only then calls init().
func TestMenubarInitRunsAfterTopLevelBindings(t *testing.T) {
	js := readMenubarJS(t)
	entry, err := os.ReadFile(filepath.Join("frontend", "menubar", "main.js"))
	if err != nil {
		t.Fatal(err)
	}

	topLevelInitCall := regexp.MustCompile(`(?m)^\s*(void\s+)?init\s*\(`)
	if topLevelInitCall.MatchString(js) {
		t.Fatal("legacy.js must leave init() to the entry module; calling it here runs it before the bindings below it exist")
	}
	// The script hands init to the entry, so it has to export it.
	if !regexp.MustCompile(`(?s)export\s*\{[^}]*\binit\b[^}]*\}`).MatchString(js) {
		t.Fatal("legacy.js must export init for the entry module")
	}
	// Line-anchored: a commented-out call must not pass for a real one.
	entrySource := string(entry)
	importCall := strings.Index(entrySource, `from './legacy.js'`)
	initCall := regexp.MustCompile(`(?m)^init\(\);`).FindStringIndex(entrySource)
	if importCall < 0 || initCall == nil || importCall > initCall[0] {
		t.Fatalf("the entry module must import legacy.js and then call init(), got: %s", entrySource)
	}
}

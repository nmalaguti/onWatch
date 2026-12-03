package web

import (
	"strings"
	"testing"
)

// The attention state must not replace the dot's severity fill. A paused
// account at 100% still reads red, with attention carried by a ring that adds
// an amber halo rather than a background of its own. The markup side of this
// (which classes a card's dot gets) is covered by the vitest tests.
func TestMenubarAttentionRuleKeepsSeverityFill(t *testing.T) {
	css := readMenubarCSS(t)

	rule := menubarSlice(t, css, ".provider-status-dot.status-attention {", "}")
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

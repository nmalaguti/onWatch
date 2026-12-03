package web

import (
	"strings"
	"testing"
)

// The per-row "Tab name" caption repeated the section description 16 times and
// cost a whole line of height in every row. The input keeps its accessible name
// through aria-label instead.
func TestAppJS_DashboardTabRowHasNoRedundantCaption(t *testing.T) {
	t.Parallel()

	appJS := readStaticAppJS(t)

	if strings.Contains(appJS, "dashboard-tab-rename-label") {
		t.Error("the per-row 'Tab name' caption should be gone; the aria-label carries the accessible name")
	}
	if !strings.Contains(appJS, `aria-label="Rename tab for`) {
		t.Error("the rename input must keep an aria-label so it stays reachable without a visible caption")
	}
	if !strings.Contains(appJS, `placeholder="${escapeHTML(placeholder)}"`) {
		t.Error("the rename input must keep showing the default name as its placeholder")
	}
}

// Reordering is the primary action in this list, so the drag handle and both
// arrow buttons must survive the layout change.
func TestAppJS_DashboardTabRowKeepsReorderControls(t *testing.T) {
	t.Parallel()

	appJS := readStaticAppJS(t)

	for _, needle := range []string{
		`class="menubar-order-handle"`,
		`data-dashboard-move="up"`,
		`data-dashboard-move="down"`,
		`draggable="true"`,
	} {
		if !strings.Contains(appJS, needle) {
			t.Errorf("dashboard tab row lost %s", needle)
		}
	}
}

// The Telemetry and Dashboard hints were identical on all 17 provider cards, so
// they cost a line of height per card to say the same two things over and over.
// The meaning moves to the toggle's tooltip instead.
func TestAppJS_ProviderToggleHintsAreNotRepeatedPerCard(t *testing.T) {
	t.Parallel()

	appJS := readStaticAppJS(t)

	if strings.Contains(appJS, "settings-toggle-item-hint") {
		t.Error("per-card Telemetry/Dashboard hint text should be gone; use the toggle tooltip")
	}
	if !strings.Contains(appJS, "Track usage data in background") {
		t.Error("the Telemetry explanation must survive as a tooltip")
	}
	if !strings.Contains(appJS, "Show as individual tab") {
		t.Error("the Dashboard explanation must survive as a tooltip")
	}
}

// The webhook configuration block is the tallest thing on the Notifications
// tab, and it was rendering at full height even with the channel switched off.
// The template's half of this (the section's id) is a template check; the script
// has to disclose the section with the channel toggle.
func TestAppJS_WebhookConfigSectionSyncsWithToggle(t *testing.T) {
	t.Parallel()

	appJS := readStaticAppJS(t)
	if !strings.Contains(appJS, "syncWebhookConfigVisibility") {
		t.Error("app.js must sync the webhook config section with the channel toggle")
	}
	if !strings.Contains(appJS, "syncWebhookConfigVisibility();") {
		t.Error("syncWebhookConfigVisibility is never called")
	}
}

// Cards without a gear button let the toggle group slide right, so the
// Telemetry and Dashboard columns landed at a different x on almost every card.
// The CSS keeps the columns straight by reserving the gear's width; the cards
// have to render that reserved slot.
func TestAppJS_ProviderCardsRenderGearSlot(t *testing.T) {
	t.Parallel()

	appJS := readStaticAppJS(t)
	if !strings.Contains(appJS, "settings-toggle-gear-slot") {
		t.Error("provider cards must render the reserved gear slot")
	}
}

// Providers that are not set up dominated the list without being actionable, so
// they collapse into a disclosure that keeps them reachable.
func TestAppJS_UnconfiguredProvidersAreCollapsed(t *testing.T) {
	t.Parallel()

	appJS := readStaticAppJS(t)

	if !strings.Contains(appJS, "provider-unconfigured") {
		t.Error("unconfigured providers should render into their own collapsed group")
	}
	if !strings.Contains(appJS, "Not configured (") {
		t.Error("the disclosure should say how many providers are hidden")
	}
	// They must stay reachable: a <details> keeps them in the DOM and expandable.
	if !strings.Contains(appJS, `document.createElement('details')`) {
		t.Error("use a <details> so the hidden providers can still be expanded and enabled")
	}
	if !strings.Contains(appJS, "unconfiguredGroup.className = 'provider-unconfigured'") {
		t.Error("the disclosure needs the provider-unconfigured class for styling")
	}
}

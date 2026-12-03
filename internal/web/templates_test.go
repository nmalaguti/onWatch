package web

import (
	"io/fs"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/onllm-dev/onwatch/v2/internal/config"
)

// readTemplate reads one of the embedded page templates, named as it sits under
// templates/.
func readTemplate(t *testing.T, name string) string {
	t.Helper()
	data, err := templatesFS.ReadFile("templates/" + name)
	if err != nil {
		t.Fatalf("read templates/%s: %v", name, err)
	}
	return string(data)
}

// servedSettingsPage renders the settings page through its handler, so a check
// on an id proves the page a browser receives carries it and not just that the
// template text does.
func servedSettingsPage(t *testing.T) string {
	t.Helper()
	h := NewHandler(nil, nil, nil, nil, createTestConfigWithSynthetic())
	rec := httptest.NewRecorder()
	h.SettingsPage(rec, httptest.NewRequest(http.MethodGet, "/settings", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("settings page status = %d", rec.Code)
	}
	return rec.Body.String()
}

// Every /static file a template names has to be embedded: a renamed asset would
// 404 in a browser and nothing else would notice. A value may be single- or
// double-quoted and may carry the BasePath prefix in any spacing; an absolute URL
// is somebody else's asset and is skipped, while a local /static reference this
// test cannot read is an error rather than a pass, so an unreadable form cannot
// hide. Provider tab icons name their file with a template variable in
// dashboard.html, so they are not literal URLs here and are skipped by their
// /static/icons/{{ prefix alone (TestTemplates_ProviderTabIconsExist renders
// the page and covers them).
func TestTemplates_StaticReferencesExist(t *testing.T) {
	t.Parallel()

	value := regexp.MustCompile(`(?:src|href)=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`)
	basePath := regexp.MustCompile(`^\{\{\s*\$?\.BasePath\s*\}\}`)
	found := 0
	for _, name := range templateNames(t) {
		for _, match := range value.FindAllStringSubmatch(readTemplate(t, name), -1) {
			// The value may be quoted with " or ' or left bare; whichever form a
			// template uses, a /static reference in it has to be seen.
			ref := match[1] + match[2] + match[3]
			if !strings.Contains(ref, "/static/") {
				continue
			}
			if strings.Contains(ref, "://") || strings.HasPrefix(ref, "//") {
				continue
			}
			ref = basePath.ReplaceAllString(ref, "")
			if strings.HasPrefix(ref, "/static/icons/{{") {
				continue
			}
			if !strings.HasPrefix(ref, "/static/") {
				t.Errorf("%s has a /static reference this test cannot read: %q", name, match[0])
				continue
			}
			found++
			path := strings.TrimPrefix(ref, "/")
			if q := strings.IndexAny(path, "?#"); q >= 0 {
				path = path[:q]
			}
			if _, err := staticFS.ReadFile(path); err != nil {
				t.Errorf("%s references %s, which is not in staticFS: %v", name, ref, err)
			}
		}
	}
	// The floor sits below what layout.html and menubar.html carry today, so a
	// quoting change that stops the pattern matching cannot turn this into a
	// pass that checks nothing.
	if found < 15 {
		t.Errorf("only %d /static references found in the templates, want at least 15", found)
	}
}

// templateNames lists the embedded page templates, so a template added later is
// checked without touching this test.
func templateNames(t *testing.T) []string {
	t.Helper()
	entries, err := fs.ReadDir(templatesFS, "templates")
	if err != nil {
		t.Fatalf("list templates: %v", err)
	}
	names := make([]string, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".html") {
			continue
		}
		names = append(names, entry.Name())
	}
	return names
}

// The dashboard's provider tabs are the one place a provider key becomes an icon
// file, and the template renames two of them, so the check renders the real page:
// a rename added there, a provider with no icon, or a tab that renders no icon at
// all all show up here.
func TestTemplates_ProviderTabIconsExist(t *testing.T) {
	t.Parallel()

	cfg := providerTabFixture()
	h := NewHandler(nil, nil, nil, nil, cfg)
	rec := httptest.NewRecorder()
	h.Dashboard(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("dashboard status = %d", rec.Code)
	}

	icon := regexp.MustCompile(`<img[^>]*src="[^"]*(/static/icons/[^"]*\.svg)"`)
	icons := icon.FindAllStringSubmatch(rec.Body.String(), -1)
	providers := cfg.AvailableProviders()
	if len(icons) < len(providers) {
		t.Fatalf("%d providers but only %d tab icons rendered", len(providers), len(icons))
	}
	for _, match := range icons {
		path := strings.TrimPrefix(match[1], "/")
		if _, err := staticFS.ReadFile(path); err != nil {
			t.Errorf("the dashboard renders a tab icon for %s, which is not in staticFS: %v", match[1], err)
		}
	}
}

// providerTabFixture configures every provider, so the dashboard renders a tab
// with an icon for each of them.
func providerTabFixture() *config.Config {
	return &config.Config{
		AnthropicToken:         "synthetic",
		SyntheticAPIKey:        "synthetic",
		ZaiAPIKey:              "synthetic",
		CopilotToken:           "synthetic",
		CodexToken:             "synthetic",
		AntigravityEnabled:     true,
		MiniMaxAPIKey:          "synthetic",
		OpenRouterAPIKey:       "synthetic",
		MoonshotAPIKey:         "synthetic",
		DeepSeekAPIKey:         "synthetic",
		GeminiEnabled:          true,
		CursorToken:            "synthetic",
		GrokToken:              "synthetic",
		KimiToken:              "synthetic",
		OpenCodeGoAPIKey:       "synthetic",
		OllamaAPIKey:           "synthetic",
		MuseEnabled:            true,
		CommandCodeAPIKey:      "synthetic",
		MistralEnabled:         true,
		AlibabaEnabled:         true,
		ZenmuxManagementAPIKey: "synthetic-test-value",
	}
}

func TestSettingsTemplate_HasWebhookChannelAndConfig(t *testing.T) {
	t.Parallel()

	html := servedSettingsPage(t)

	for _, id := range []string{
		`id="channel-webhook"`,
		`id="webhook-url"`,
		`id="webhook-token"`,
		`id="webhook-headers"`,
		`id="webhook-timeout"`,
		`id="webhook-retries"`,
		`id="webhook-test-btn"`,
		`id="webhook-test-result"`,
	} {
		if !strings.Contains(html, id) {
			t.Errorf("settings page is missing %s", id)
		}
	}

	for _, id := range []string{
		`id="webhook-event-warning"`,
		`id="webhook-event-critical"`,
		`id="webhook-event-reset"`,
		`id="webhook-event-auth-error"`,
		`id="webhook-event-starter-success"`,
		`id="webhook-event-starter-failure"`,
	} {
		if !strings.Contains(html, id) {
			t.Errorf("settings page is missing the per-event toggle %s", id)
		}
	}
}

func TestSettingsTemplateHasRepeatToggle(t *testing.T) {
	if !strings.Contains(servedSettingsPage(t), `id="notify-repeat"`) {
		t.Error("settings page is missing the repeat-alerts toggle")
	}
}

// The webhook configuration block is disclosed by the channel toggle, so it
// needs an id the script can find.
func TestSettingsTemplate_HasWebhookConfigSection(t *testing.T) {
	t.Parallel()

	if !strings.Contains(servedSettingsPage(t), `id="webhook-config-section"`) {
		t.Error("the Webhook Configuration section needs an id so the channel toggle can disclose it")
	}
}

// The dashboard reads the grid by element id, so a rename in the template
// without a matching script change would silently blank the tab.
func TestTemplates_HaveCommandCodeQuotaGrid(t *testing.T) {
	t.Parallel()

	if !strings.Contains(readTemplate(t, "dashboard.html"), `id="quota-grid-commandcode"`) {
		t.Error("dashboard.html is missing the commandcode grid")
	}
}

// The dashboard and the popover must load the shared peak-hours helper.
func TestTemplatesLoadPeakHoursHelper(t *testing.T) {
	t.Parallel()

	for _, name := range []string{"layout.html", "menubar.html"} {
		if !strings.Contains(readTemplate(t, name), "/static/peak-hours.js?v=") {
			t.Errorf("%s must load peak-hours.js", name)
		}
	}
}

// The popover's icon is an embedded asset, not a remote or generated file, so
// it has to be inside staticFS for the mask rule to be able to point at it.
func TestZenmuxProviderIconEmbedded(t *testing.T) {
	icon, err := staticFS.ReadFile("static/icons/zenmux.svg")
	if err != nil || !strings.Contains(string(icon), "<svg") {
		t.Fatalf("Zenmux provider icon not embedded: %v", err)
	}
}

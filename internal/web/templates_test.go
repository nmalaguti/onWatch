package web

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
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
// 404 in a browser and nothing else would notice. The URL drops the BasePath
// prefix it may carry and the ?v= cache buster. Provider icons are built by a
// printf in dashboard.html, so they are not literal URLs here; the icon files
// are checked where they are embedded (TestZenmuxProviderIconEmbedded).
func TestTemplates_StaticReferencesExist(t *testing.T) {
	t.Parallel()

	ref := regexp.MustCompile(`(?:src|href)="([^"]+)"`)
	for _, name := range []string{"layout.html", "dashboard.html", "login.html", "menubar.html", "settings.html"} {
		for _, match := range ref.FindAllStringSubmatch(readTemplate(t, name), -1) {
			i := strings.Index(match[1], "/static/")
			if i < 0 {
				continue
			}
			path := match[1][i+1:]
			if q := strings.Index(path, "?"); q >= 0 {
				path = path[:q]
			}
			if _, err := staticFS.ReadFile(path); err != nil {
				t.Errorf("%s references %s, which is not in staticFS: %v", name, match[1], err)
			}
		}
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

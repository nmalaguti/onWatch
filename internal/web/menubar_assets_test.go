package web

import (
	"regexp"
	"strings"
	"testing"

	"github.com/onllm-dev/onwatch/v2/internal/menubar"
)

var sha256Hex = regexp.MustCompile(`^[0-9a-f]{64}$`)

// The popover's stylesheet and script are served immutable, so their URLs must
// carry a fingerprint of their own contents: a rebuild that keeps the release
// version would otherwise leave a cached copy in place after they changed.
func TestMenubarPageVersionsItsAssetsByContent(t *testing.T) {
	page := renderMenubarPage(t, "", menubar.DefaultSettings())

	if !sha256Hex.MatchString(menubarAssetVersion) {
		t.Fatalf("asset version %q is not a sha256 hex digest", menubarAssetVersion)
	}
	for _, want := range []string{
		"/static/menubar.css?v=" + menubarAssetVersion,
		"/static/menubar.js?v=" + menubarAssetVersion,
	} {
		if !strings.Contains(page, want) {
			t.Fatalf("the page does not link %q", want)
		}
	}
}

// The fingerprint must cover both files, in the order the page links them, so an
// edit to either one changes the URL and evicts the cached copy.
func TestMenubarAssetFingerprintCoversBothFiles(t *testing.T) {
	css := []byte(":root { --attention: #f59e0b; }")
	js := []byte("(() => { init(); })();")
	base := fingerprint(css, js)

	if !sha256Hex.MatchString(base) {
		t.Fatalf("fingerprint %q is not a sha256 hex digest", base)
	}
	if same := fingerprint(css, js); same != base {
		t.Fatalf("the fingerprint is not stable: %q then %q", base, same)
	}
	if got := fingerprint([]byte(":root { --attention: #fbbf24; }"), js); got == base {
		t.Fatal("changing the stylesheet must change the fingerprint")
	}
	if got := fingerprint(css, []byte("(() => { init(); })(); ")); got == base {
		t.Fatal("changing the script must change the fingerprint")
	}
	if got := fingerprint(js, css); got == base {
		t.Fatal("the parts must be fingerprinted in order")
	}
	if fingerprint([]byte("ab"), []byte("c")) == fingerprint([]byte("a"), []byte("bc")) {
		t.Fatal("moving a byte from one part to the next must change the fingerprint")
	}
}

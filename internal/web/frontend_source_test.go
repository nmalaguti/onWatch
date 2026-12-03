package web

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
)

// frontendSource returns the dashboard's JavaScript source, not the generated
// static/app.js: the tests assert on the source's exact text, and esbuild
// reprints it (quotes, numbers, no comments). The entry module main.js only
// holds imports, so it is left out; the rest is concatenated, which is what the
// tests that run the script in Node need as well.
func frontendSource() ([]byte, error) {
	files, err := filepath.Glob(filepath.Join("frontend", "*.js"))
	if err != nil {
		return nil, err
	}
	sort.Strings(files)
	var out []byte
	for _, f := range files {
		if filepath.Base(f) == "main.js" {
			continue
		}
		data, err := os.ReadFile(f)
		if err != nil {
			return nil, err
		}
		out = append(out, data...)
		out = append(out, '\n')
	}
	return out, nil
}

// menubarSource returns the menubar page's JavaScript source, not the generated
// static/menubar.js: the tests assert on the source's exact text, and esbuild
// reprints it. It lives in a subdirectory so frontendSource's glob, whose files
// the dashboard tests run as one script, never picks up the page's init(). The
// entry module only holds imports, so it is left out for the same reason.
func menubarSource() ([]byte, error) {
	files, err := filepath.Glob(filepath.Join("frontend", "menubar", "*.js"))
	if err != nil {
		return nil, err
	}
	sort.Strings(files)
	var out []byte
	for _, f := range files {
		if filepath.Base(f) == "main.js" {
			continue
		}
		data, err := os.ReadFile(f)
		if err != nil {
			return nil, err
		}
		out = append(out, data...)
		out = append(out, '\n')
	}
	return out, nil
}

// readStaticAppJS reads the dashboard's script from its source files.
func readStaticAppJS(t *testing.T) string {
	t.Helper()
	data, err := frontendSource()
	if err != nil {
		t.Fatalf("read static/app.js: %v", err)
	}
	// Normalize CRLF: a Windows checkout writes the asset with CRLF, and tests
	// that slice on "\n" (or match multi-line needles) would otherwise fail
	// only there.
	return strings.ReplaceAll(string(data), "\r\n", "\n")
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

// readStaticFile reads an embedded dashboard asset for static wiring checks.
// Templates and static assets live in two separate embed.FS values.
func readStaticFile(t *testing.T, name string) string {
	t.Helper()
	fsys := staticFS
	if strings.HasPrefix(name, "templates/") {
		fsys = templatesFS
	}
	var data []byte
	var err error
	if name == "static/app.js" {
		data, err = frontendSource()
	} else if name == "static/menubar.js" {
		data, err = menubarSource()
	} else {
		data, err = fsys.ReadFile(name)
	}
	if err != nil {
		t.Fatalf("read %s: %v", name, err)
	}
	// Normalize CRLF so multi-line needles match on a Windows checkout, where
	// the working tree (and thus the embedded asset) has CRLF line endings.
	return strings.ReplaceAll(string(data), "\r\n", "\n")
}

package web

import (
	"crypto/sha256"
	"encoding/binary"
	"fmt"
	"html/template"
)

// menubarAssetVersion fingerprints the popover's stylesheet and script. Both
// are linked with this fingerprint rather than the app version, because the
// static handler serves them immutable and a local rebuild keeps the release
// version: a cached copy would otherwise outlive the build that replaced it.
var menubarAssetVersion = func() string {
	var parts [][]byte
	for _, name := range []string{"static/menubar.css", "static/menubar.js"} {
		data, err := staticFS.ReadFile(name)
		if err != nil {
			panic(err)
		}
		parts = append(parts, data)
	}
	return fingerprint(parts...)
}()

// menubarTemplateFuncs exposes the asset version to the menubar page.
var menubarTemplateFuncs = template.FuncMap{
	"menubarVersion": func() string { return menubarAssetVersion },
}

// fingerprint is the SHA-256 hex digest of the parts, in order. Each part is
// written after its own length, so moving a byte across a part boundary changes
// the digest instead of leaving the same stream.
func fingerprint(parts ...[]byte) string {
	digest := sha256.New()
	for _, part := range parts {
		var length [8]byte
		binary.BigEndian.PutUint64(length[:], uint64(len(part)))
		digest.Write(length[:])
		digest.Write(part)
	}
	return fmt.Sprintf("%x", digest.Sum(nil))
}

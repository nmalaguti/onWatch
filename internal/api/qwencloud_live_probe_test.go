package api

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"
)

// TestQwenCloudLivePoll polls the real QwenCloud console. It is skipped unless
// QWENCLOUD_LIVE=1, and QWENCLOUD_LIVE_COOKIES names a file holding a Cookie
// header (or a Netscape export) from a logged-in home.qwencloud.com session.
func TestQwenCloudLivePoll(t *testing.T) {
	if os.Getenv("QWENCLOUD_LIVE") != "1" {
		t.Skip("set QWENCLOUD_LIVE=1 and QWENCLOUD_LIVE_COOKIES to run the live QwenCloud poll")
	}
	path := os.Getenv("QWENCLOUD_LIVE_COOKIES")
	if path == "" {
		t.Fatal("QWENCLOUD_LIVE_COOKIES must point at a cookie file")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("cookies file: %v", err)
	}
	c := NewAlibabaClient(strings.TrimSpace(string(raw)), nil, WithAlibabaSite(AlibabaSiteQwenCloud))
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	snap, err := c.FetchSnapshot(ctx)
	if err != nil {
		t.Fatalf("FetchSnapshot: %v", err)
	}
	if len(snap.Quotas) == 0 {
		t.Fatalf("expected at least one quota window, got %+v", snap)
	}
	t.Logf("quotas=%d spec=%s status=%s days=%d instance=%q", len(snap.Quotas), snap.SpecCode, snap.Status, snap.RemainingDays, snap.InstanceID)
	for _, q := range snap.Quotas {
		resets := "-"
		if q.ResetsAt != nil {
			resets = q.ResetsAt.UTC().Format(time.RFC3339)
		}
		t.Logf("  %s util=%.4f resets=%s", q.Name, q.Utilization, resets)
	}
}

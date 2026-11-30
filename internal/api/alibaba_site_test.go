package api

import (
	"strings"
	"testing"
)

func TestAlibabaSiteByName(t *testing.T) {
	cases := []struct {
		in     string
		want   string
		wantOK bool
	}{
		{"", "alibaba", true},
		{"alibaba", "alibaba", true},
		{" QwenCloud ", "qwencloud", true},
		{"qwen", "qwencloud", true},
		{"bogus", "", false},
	}
	for _, tc := range cases {
		got, ok := AlibabaSiteByName(tc.in)
		if ok != tc.wantOK || (ok && got.Name != tc.want) {
			t.Errorf("AlibabaSiteByName(%q) = %q, %v; want %q, %v", tc.in, got.Name, ok, tc.want, tc.wantOK)
		}
	}
}

func TestAlibabaSiteHostAllowed(t *testing.T) {
	site := AlibabaSiteQwenCloud
	for host, want := range map[string]bool{
		"home.qwencloud.com":                   true,
		"ap-southeast-1-cs-data.qwencloud.com": true,
		"qwencloud.com":                        true,
		"evilqwencloud.com":                    false,
		"qwencloud.com.evil.example":           false,
		"modelstudio.console.alibabacloud.com": false,
	} {
		if got := site.hostAllowed(host); got != want {
			t.Errorf("hostAllowed(%q) = %v, want %v", host, got, want)
		}
	}
}

func TestFilterAlibabaCookiesForSiteKeepsOnlyItsDomain(t *testing.T) {
	export := strings.Join([]string{
		"# Netscape HTTP Cookie File",
		".qwencloud.com\tTRUE\t/\tTRUE\t0\tlogin_qwencloud_ticket\tq",
		".alibabacloud.com\tTRUE\t/\tTRUE\t0\tlogin_aliyunid_ticket\ta",
		".example.org\tTRUE\t/\tTRUE\t0\tother\to",
	}, "\n")

	got, err := FilterAlibabaCookiesForSite(AlibabaSiteQwenCloud, export)
	if err != nil {
		t.Fatalf("qwencloud filter: %v", err)
	}
	if !strings.Contains(got, "login_qwencloud_ticket") || strings.Contains(got, "login_aliyunid_ticket") || strings.Contains(got, "other") {
		t.Errorf("qwencloud filter kept the wrong cookies: %q", got)
	}

	got, err = FilterAlibabaCookies(export)
	if err != nil {
		t.Fatalf("model studio filter: %v", err)
	}
	if !strings.Contains(got, "login_aliyunid_ticket") || strings.Contains(got, "login_qwencloud_ticket") {
		t.Errorf("model studio filter kept the wrong cookies: %q", got)
	}

	if _, err := FilterAlibabaCookiesForSite(AlibabaSiteQwenCloud, ".alibabacloud.com\tTRUE\t/\tTRUE\t0\ta\tb"); err == nil {
		t.Error("expected an error when the export has no qwencloud.com cookies")
	}
}

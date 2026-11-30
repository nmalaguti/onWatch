package api

import (
	"net/url"
	"strings"

	"github.com/google/uuid"
)

// AlibabaSite describes one storefront for the Token Plan (Personal) console.
//
// Alibaba Cloud Model Studio and QwenCloud sell the same plan on the same
// backend: both answer the same zeldaHttp.apikeyMgr usage and subscription APIs
// through the same gateway action, behind a browser session plus a SEC_TOKEN
// read from a console page. Only the hosts, the cookie domain and the
// cornerstoneParam differ, so everything else (client, store, tracker, agent,
// dashboard) is shared and an account just picks a site.
type AlibabaSite struct {
	Name string
	// Label names the console in user-facing messages.
	Label string
	// CookieDomain limits which cookies are stored and which redirect hosts
	// are followed (the domain and its subdomains).
	CookieDomain string
	// ConsoleOrigin is sent as the Origin header.
	ConsoleOrigin string
	// PageURL is the console page whose HTML carries the SEC_TOKEN.
	PageURL func(region string) string
	// ZeldaGateway is the data/api.json URL that serves the zeldaHttp APIs.
	ZeldaGateway func(region string) string
	// POPGateway serves the optional BSS instance lookup; empty skips it.
	POPGateway string
	// Cornerstone builds the cornerstoneParam the console sends with each call.
	Cornerstone func(pageURL string) map[string]string
	// QuotaConfig fetches the plan's credit allowances (the quota-config API)
	// so windows can show credits, not only a percentage.
	QuotaConfig bool
}

// hostAllowed reports whether host is the site's cookie domain or a subdomain.
// Matching is exact or dot-prefixed, so "evilqwencloud.com" does not pass.
func (s AlibabaSite) hostAllowed(host string) bool {
	host = strings.ToLower(strings.TrimSpace(host))
	return host == s.CookieDomain || strings.HasSuffix(host, "."+s.CookieDomain)
}

// AlibabaSiteModelStudio is the Alibaba Cloud Model Studio international console.
var AlibabaSiteModelStudio = AlibabaSite{
	Name:          "alibaba",
	Label:         "Alibaba console",
	CookieDomain:  "alibabacloud.com",
	ConsoleOrigin: alibabaConsoleOrigin,
	PageURL:       alibabaPageURL,
	ZeldaGateway:  func(string) string { return alibabaZeldaGateway },
	POPGateway:    alibabaPOPGateway,
	Cornerstone: func(pageURL string) map[string]string {
		return map[string]string{"feTraceId": uuid.NewString(), "feURL": pageURL}
	},
}

const qwenCloudConsoleHost = "home.qwencloud.com"

// AlibabaSiteQwenCloud is the QwenCloud console (qwencloud.com). Its Token Plan
// needs no BSS lookup, and its gateway host is per region.
var AlibabaSiteQwenCloud = AlibabaSite{
	Name:          "qwencloud",
	Label:         "QwenCloud console",
	CookieDomain:  "qwencloud.com",
	ConsoleOrigin: "https://" + qwenCloudConsoleHost,
	PageURL: func(region string) string {
		return "https://" + qwenCloudConsoleHost + "/analytics/token-plan/individual?region=" + url.QueryEscape(region)
	},
	ZeldaGateway: func(region string) string {
		return "https://" + region + "-cs-data.qwencloud.com/data/api.json"
	},
	QuotaConfig: true,
	Cornerstone: func(string) map[string]string {
		return map[string]string{
			"domain":      qwenCloudConsoleHost,
			"consoleSite": "QWENCLOUD",
			"console":     "ONE_CONSOLE",
			"xsp_lang":    "en-US",
			"protocol":    "V2",
			"productCode": "p_efm",
		}
	},
}

// AlibabaSiteByName returns the site registered under name (case-insensitive);
// an empty name means Model Studio.
func AlibabaSiteByName(name string) (AlibabaSite, bool) {
	switch strings.ToLower(strings.TrimSpace(name)) {
	case "", "alibaba", "modelstudio":
		return AlibabaSiteModelStudio, true
	case "qwencloud", "qwen":
		return AlibabaSiteQwenCloud, true
	}
	return AlibabaSite{}, false
}

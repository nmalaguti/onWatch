package api

import (
	"context"
	"encoding/json"
	"fmt"
	"time"
)

const (
	alibabaQuotaConfigAPI = "zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/quota-config"
	// The allowances only change when the plan does, so one fetch serves many polls.
	alibabaQuotaConfigTTL = 6 * time.Hour
)

// alibabaQuotaConfig maps a plan spec code to its credit allowance per window
// name (five_hour, weekly, monthly).
type alibabaQuotaConfig map[string]map[string]float64

// parseAlibabaQuotaConfig reads the quota-config payload:
//
//	{"standard":{"five_hour":3000,"monthly":80000}, "pro":{...},
//	 "addon_quota":{"extrabundle":20000}}
//
// Every top-level object of numbers becomes an entry; anything else is skipped.
// addon_quota rides along harmlessly, as no plan has that spec code.
func parseAlibabaQuotaConfig(raw []byte) (alibabaQuotaConfig, error) {
	var top map[string]json.RawMessage
	if err := json.Unmarshal(raw, &top); err != nil {
		return nil, fmt.Errorf("%w: quota config: %v", ErrAlibabaInvalidResponse, err)
	}
	cfg := make(alibabaQuotaConfig, len(top))
	for spec, body := range top {
		var windows map[string]float64
		if json.Unmarshal(body, &windows) == nil && len(windows) > 0 {
			cfg[spec] = windows
		}
	}
	if len(cfg) == 0 {
		return nil, fmt.Errorf("%w: quota config is empty", ErrAlibabaInvalidResponse)
	}
	return cfg, nil
}

// applyQuotaConfig sets each quota's credit allowance from the plan's spec
// code. Plan metadata only: a failure leaves the percentages untouched.
func (c *AlibabaClient) applyQuotaConfig(ctx context.Context, snap *AlibabaSnapshot, secToken string) {
	cfg, err := c.quotaConfig(ctx, secToken)
	if err != nil {
		c.logger.Warn("Alibaba quota config lookup failed", "error", err)
		return
	}
	windows := cfg[snap.SpecCode]
	for i := range snap.Quotas {
		if total, ok := windows[snap.Quotas[i].Name]; ok && total > 0 {
			t := total
			snap.Quotas[i].TotalCredits = &t
		}
	}
}

func (c *AlibabaClient) quotaConfig(ctx context.Context, secToken string) (alibabaQuotaConfig, error) {
	if c.quotaCfg != nil && c.now().Sub(c.quotaCfgAt) < alibabaQuotaConfigTTL {
		return c.quotaCfg, nil
	}
	raw, err := c.zeldaCall(ctx, alibabaQuotaConfigAPI, secToken)
	if err != nil {
		return nil, err
	}
	cfg, err := parseAlibabaQuotaConfig(raw)
	if err != nil {
		return nil, err
	}
	c.quotaCfg, c.quotaCfgAt = cfg, c.now()
	return cfg, nil
}

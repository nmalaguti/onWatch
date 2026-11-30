package api

import "testing"

func TestParseAlibabaQuotaConfig(t *testing.T) {
	raw := []byte(`{
		"standard":{"five_hour":3000,"monthly":80000},
		"pro":{"five_hour":12000,"monthly":200000},
		"addon_quota":{"extrabundle":20000},
		"note":"not an object"
	}`)
	cfg, err := parseAlibabaQuotaConfig(raw)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got := cfg["standard"]["monthly"]; got != 80000 {
		t.Errorf("standard monthly = %v, want 80000", got)
	}
	if got := cfg["standard"]["five_hour"]; got != 3000 {
		t.Errorf("standard five_hour = %v, want 3000", got)
	}
	if _, ok := cfg["note"]; ok {
		t.Error("a non-object entry must be skipped")
	}
}

func TestParseAlibabaQuotaConfigRejectsEmpty(t *testing.T) {
	for _, raw := range []string{`{}`, `{"x":"y"}`, `[]`, `nope`} {
		if _, err := parseAlibabaQuotaConfig([]byte(raw)); err == nil {
			t.Errorf("parse(%q) succeeded, want an error", raw)
		}
	}
}

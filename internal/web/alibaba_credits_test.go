package web

import "testing"

func TestFormatAlibabaCredits(t *testing.T) {
	for in, want := range map[float64]string{
		0:          "0",
		999:        "999",
		1000:       "1,000",
		18473.4:    "18,473",
		80000:      "80,000",
		1234567.89: "1,234,568",
	} {
		if got := formatAlibabaCredits(in); got != want {
			t.Errorf("formatAlibabaCredits(%v) = %q, want %q", in, got, want)
		}
	}
}

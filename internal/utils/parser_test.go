package utils

import "testing"

func TestParseByteSize(t *testing.T) {
	tests := []struct {
		input   string
		want    int64
		wantErr bool
	}{
		{input: "1024", want: 1024},
		{input: "10K", want: 10 * 1024},
		{input: "10kb", want: 10 * 1024},
		{input: "256M", want: 256 * 1024 * 1024},
		{input: "256mb", want: 256 * 1024 * 1024},
		{input: "2G", want: 2 * 1024 * 1024 * 1024},
		{input: "1GB", want: 1024 * 1024 * 1024},
		{input: "512B", want: 512},
		{input: " 128M ", want: 128 * 1024 * 1024},
		{input: "", wantErr: true},
		{input: "-10M", wantErr: true},
		{input: "abc", wantErr: true},
	}

	for _, tc := range tests {
		got, err := ParseByteSize(tc.input)
		if tc.wantErr {
			if err == nil {
				t.Errorf("ParseByteSize(%q) expected error, got %d", tc.input, got)
			}
			continue
		}
		if err != nil {
			t.Errorf("ParseByteSize(%q) unexpected error: %v", tc.input, err)
			continue
		}
		if got != tc.want {
			t.Errorf("ParseByteSize(%q) = %d, want %d", tc.input, got, tc.want)
		}
	}
}

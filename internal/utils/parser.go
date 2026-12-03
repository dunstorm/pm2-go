package utils

import (
	"fmt"
	"strconv"
	"strings"
)

func ParseBool(str string) bool {
	return str == "true"
}

func ParseInt(str string) int {
	i, err := strconv.Atoi(str)
	if err != nil {
		panic(err)
	}
	return i
}

// ParseByteSize parses human-readable byte sizes such as "10K", "256M", "1G", "512KB", or raw byte integers.
func ParseByteSize(str string) (int64, error) {
	trimmed := strings.TrimSpace(strings.ToUpper(str))
	if trimmed == "" {
		return 0, fmt.Errorf("byte size cannot be empty")
	}

	multiplier := int64(1)
	switch {
	case strings.HasSuffix(trimmed, "GB"):
		multiplier = 1024 * 1024 * 1024
		trimmed = strings.TrimSuffix(trimmed, "GB")
	case strings.HasSuffix(trimmed, "G"):
		multiplier = 1024 * 1024 * 1024
		trimmed = strings.TrimSuffix(trimmed, "G")
	case strings.HasSuffix(trimmed, "MB"):
		multiplier = 1024 * 1024
		trimmed = strings.TrimSuffix(trimmed, "MB")
	case strings.HasSuffix(trimmed, "M"):
		multiplier = 1024 * 1024
		trimmed = strings.TrimSuffix(trimmed, "M")
	case strings.HasSuffix(trimmed, "KB"):
		multiplier = 1024
		trimmed = strings.TrimSuffix(trimmed, "KB")
	case strings.HasSuffix(trimmed, "K"):
		multiplier = 1024
		trimmed = strings.TrimSuffix(trimmed, "K")
	case strings.HasSuffix(trimmed, "B"):
		trimmed = strings.TrimSuffix(trimmed, "B")
	}

	trimmed = strings.TrimSpace(trimmed)
	value, err := strconv.ParseInt(trimmed, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("invalid byte size %q: %w", str, err)
	}
	if value < 0 {
		return 0, fmt.Errorf("byte size must be non-negative: %q", str)
	}
	return value * multiplier, nil
}

// 10K, 10M, 1G
func ParseSize(str string) int {
	size, err := ParseByteSize(str)
	if err != nil {
		panic(err)
	}
	return int(size)
}

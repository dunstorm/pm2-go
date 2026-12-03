package app

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestDataUnmarshalPM2Compatibility(t *testing.T) {
	raw := `{
		"apps": [
			{
				"name": "api",
				"script": "server.py",
				"interpreter": "python3",
				"args": "--port 8080 --workers 4",
				"autorestart": true,
				"max_memory_restart": "256M",
				"env": {"APP_ENV": "development"},
				"env_production": {"APP_ENV": "production"}
			},
			{
				"script": "/usr/local/bin/my-service",
				"interpreter": "none",
				"args": ["--verbose"],
				"max_memory_restart": 104857600
			}
		]
	}`

	var apps []Data
	if err := tryToParseApps([]byte(raw), &apps); err != nil {
		t.Fatalf("tryToParseApps failed: %v", err)
	}
	if len(apps) != 2 {
		t.Fatalf("expected 2 apps, got %d", len(apps))
	}

	first := apps[0]
	if first.Name != "api" {
		t.Errorf("first.Name = %q, want api", first.Name)
	}
	if first.ExecutablePath != "python3" {
		t.Errorf("first.ExecutablePath = %q, want python3", first.ExecutablePath)
	}
	wantArgs := []string{"server.py", "--port", "8080", "--workers", "4"}
	if !reflect.DeepEqual(first.Args, wantArgs) {
		t.Errorf("first.Args = %v, want %v", first.Args, wantArgs)
	}
	if first.MaxMemoryRestart != 256*1024*1024 {
		t.Errorf("first.MaxMemoryRestart = %d, want %d", first.MaxMemoryRestart, 256*1024*1024)
	}
	if first.EnvProfiles["production"]["APP_ENV"] != "production" {
		t.Errorf("expected production env profile, got %v", first.EnvProfiles)
	}

	second := apps[1]
	if second.Name != "my-service" {
		t.Errorf("second.Name = %q, want my-service", second.Name)
	}
	if second.ExecutablePath != "/usr/local/bin/my-service" {
		t.Errorf("second.ExecutablePath = %q, want /usr/local/bin/my-service", second.ExecutablePath)
	}
	if !reflect.DeepEqual(second.Args, []string{"--verbose"}) {
		t.Errorf("second.Args = %v, want [--verbose]", second.Args)
	}
	if second.MaxMemoryRestart != 104857600 {
		t.Errorf("second.MaxMemoryRestart = %d, want 104857600", second.MaxMemoryRestart)
	}
}

func TestDataUnmarshalInvalidMemoryLimit(t *testing.T) {
	var d Data
	err := json.Unmarshal([]byte(`{"name":"bad","executable_path":"sleep","max_memory_restart":"not-a-size"}`), &d)
	if err == nil {
		t.Fatal("expected error for invalid max_memory_restart string")
	}
}

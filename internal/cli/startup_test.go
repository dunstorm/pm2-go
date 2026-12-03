package cli

import (
	"runtime"
	"strings"
	"testing"
)

func TestLaunchdPlist(t *testing.T) {
	plist, err := launchdPlist("pm2-go")
	if err != nil {
		t.Fatalf("launchdPlist failed: %v", err)
	}
	for _, want := range []string{
		"<string>com.pm2-go.pm2-go</string>",
		"<string>-d</string>",
		"<key>PM2_GO_HOME</key>",
		"<key>RunAtLoad</key>",
		"<key>AbandonProcessGroup</key>",
	} {
		if !strings.Contains(plist, want) {
			t.Errorf("expected plist to contain %q, got:\n%s", want, plist)
		}
	}

	custom, err := launchdPlist("io.example.pm2")
	if err != nil {
		t.Fatalf("launchdPlist custom failed: %v", err)
	}
	if !strings.Contains(custom, "<string>io.example.pm2</string>") {
		t.Errorf("expected custom label to be preserved, got:\n%s", custom)
	}
}

func TestResolveStartupPlatform(t *testing.T) {
	got, err := resolveStartupPlatform("systemd")
	if err != nil || got != "systemd" {
		t.Fatalf("expected systemd, got %q (err=%v)", got, err)
	}

	got, err = resolveStartupPlatform("launchd")
	if err != nil || got != "launchd" {
		t.Fatalf("expected launchd, got %q (err=%v)", got, err)
	}

	got, err = resolveStartupPlatform("auto")
	wantAuto := "systemd"
	if runtime.GOOS == "darwin" {
		wantAuto = "launchd"
	}
	if err != nil || got != wantAuto {
		t.Fatalf("expected %q for auto, got %q (err=%v)", wantAuto, got, err)
	}

	if _, err := resolveStartupPlatform("windows"); err == nil {
		t.Fatal("expected error for unsupported platform")
	}
}

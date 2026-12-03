package cli

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/dunstorm/pm2-go/internal/utils"
	"github.com/spf13/cobra"
)

func systemdUnit(unitName string, userMode bool) (string, error) {
	executable, err := os.Executable()
	if err != nil {
		return "", err
	}
	executable, err = filepath.Abs(executable)
	if err != nil {
		return "", err
	}

	wantedBy := "multi-user.target"
	if userMode {
		wantedBy = "default.target"
	}

	return fmt.Sprintf(`[Unit]
Description=PM2-GO process manager (%s)
After=network.target

[Service]
Type=forking
Environment=PM2_GO_HOME=%s
ExecStart=%s -d
ExecStop=%s kill
Restart=on-failure

[Install]
WantedBy=%s
`, unitName, utils.GetMainDirectory(), executable, executable, wantedBy), nil
}

func launchdPlist(unitName string) (string, error) {
	executable, err := os.Executable()
	if err != nil {
		return "", err
	}
	executable, err = filepath.Abs(executable)
	if err != nil {
		return "", err
	}

	label := unitName
	if !strings.Contains(label, ".") {
		label = "com.pm2-go." + label
	}
	mainDir := utils.GetMainDirectory()

	return fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>%s</string>
	<key>ProgramArguments</key>
	<array>
		<string>%s</string>
		<string>-d</string>
	</array>
	<key>EnvironmentVariables</key>
	<dict>
		<key>PM2_GO_HOME</key>
		<string>%s</string>
	</dict>
	<key>RunAtLoad</key>
	<true/>
	<key>AbandonProcessGroup</key>
	<true/>
	<key>StandardOutPath</key>
	<string>%s</string>
	<key>StandardErrorPath</key>
	<string>%s</string>
</dict>
</plist>
`, label, executable, mainDir, filepath.Join(mainDir, "daemon-out.log"), filepath.Join(mainDir, "daemon-err.log")), nil
}

func resolveStartupPlatform(platform string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(platform)) {
	case "", "systemd":
		return "systemd", nil
	case "launchd":
		return "launchd", nil
	case "auto":
		if runtime.GOOS == "darwin" {
			return "launchd", nil
		}
		return "systemd", nil
	default:
		return "", fmt.Errorf("unsupported startup platform %q (expected systemd, launchd, or auto)", platform)
	}
}

var startupCmd = &cobra.Command{
	Use:   "startup",
	Short: "Generate a systemd unit or macOS launchd plist for pm2-go",
	Long:  `Generate a systemd unit (Linux) or launchd plist (macOS) for pm2-go daemon startup`,
	Run: func(cmd *cobra.Command, args []string) {
		logger := master.GetLogger()
		unitName, err := cmd.Flags().GetString("unit-name")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}
		output, err := cmd.Flags().GetString("output")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}
		userMode, err := cmd.Flags().GetBool("user")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}
		platformFlag, err := cmd.Flags().GetString("platform")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}

		platform, err := resolveStartupPlatform(platformFlag)
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}

		var content string
		switch platform {
		case "launchd":
			content, err = launchdPlist(unitName)
		default:
			content, err = systemdUnit(unitName, userMode)
		}
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}
		if output == "" {
			fmt.Print(content)
			return
		}
		if err := os.WriteFile(output, []byte(content), 0644); err != nil {
			logger.Fatal().Msg(err.Error())
		}
		logger.Info().Msgf("Wrote %s startup config to %s", platform, output)
	},
}

func init() {
	rootCmd.AddCommand(startupCmd)
	startupCmd.Flags().String("unit-name", "pm2-go", "Name or label used in the generated startup config")
	startupCmd.Flags().String("output", "", "Write the generated startup config to a file instead of stdout")
	startupCmd.Flags().Bool("user", false, "Generate a user service unit (systemd)")
	startupCmd.Flags().String("platform", "systemd", "Startup platform to generate (systemd, launchd, or auto)")
}

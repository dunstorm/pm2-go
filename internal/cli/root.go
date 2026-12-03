package cli

import (
	"fmt"
	"os"

	app "github.com/dunstorm/pm2-go/internal/app"
	"github.com/spf13/cobra"
)

// Version is set at build time via -ldflags.
var Version = "dev"

var master = app.New()

// rootCmd represents the base command when called without any subcommands
var rootCmd = &cobra.Command{
	Use:   "pm2-go",
	Short: "Fast, single-binary process manager written in Go",
	Long: `PM2-GO is a fast, lightweight, single-binary process manager written in Go.
It runs a local daemon to keep applications alive, rotate logs, run health checks,
auto-restart on crashes or memory limits, and monitor everything from the CLI or built-in web dashboard.`,
	Run: func(cmd *cobra.Command, args []string) {
		if daemon, _ := cmd.PersistentFlags().GetBool("daemon"); daemon {
			master.SpawnDaemon()
			return
		}
		if version, _ := cmd.PersistentFlags().GetBool("version"); version {
			fmt.Println(Version)
			return
		}
		cmd.Usage()
	},
}

// Execute adds all child commands to the root command and sets flags appropriately.
// This is called by main.main(). It only needs to happen once to the rootCmd.
func Execute() {
	err := rootCmd.Execute()
	if err != nil {
		os.Exit(1)
	}
}

func init() {
	rootCmd.PersistentFlags().BoolP("daemon", "d", false, "Run as daemon")
	rootCmd.PersistentFlags().BoolP("version", "v", false, "Print pm2-go version")
	logsCmd.PersistentFlags().IntP("lines", "l", 15, "Number of lines to tail")
}

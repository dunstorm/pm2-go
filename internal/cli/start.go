package cli

import (
	"os"

	"github.com/dunstorm/pm2-go/internal/app"
	"github.com/dunstorm/pm2-go/internal/utils"
	"github.com/spf13/cobra"
)

// startCmd represents the start command
var startCmd = &cobra.Command{
	Use:   "start [options] [name|namespace|file|ecosystem|id...]",
	Short: "Start and daemonize an app",
	Long:  `Start and daemonize an app`,
	Run: func(cmd *cobra.Command, args []string) {
		master.SpawnDaemon()
		if len(args) < 1 {
			cmd.Usage()
			return
		}

		logger := master.GetLogger()
		envName, err := cmd.Flags().GetString("env")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}

		if args[0] == "all" {
			db := master.ListProcess()
			if len(db) == 0 {
				logger.Warn().Msg("No processes found")
				return
			}
			for _, process := range db {
				master.GetLogger().Info().Msgf("Applying action restartProcessId on app [%d](pid: [ %d ])", process.Id, process.Pid)
				master.RestartProcess(process)
			}
			renderProcessList()
			return
		}

		// check if args[0] is a file
		// get file extension
		// if it's a json file, parse it and start the app
		if isJSONFilePath(args[0]) {
			err = master.StartFileWithOptions(args[0], app.StartFileOptions{EnvName: envName, UseCurrentEnv: true})
			if err == nil {
				renderProcessList()
			} else {
				logger.Fatal().Msg(err.Error())
			}
			return
		}

		// if you can find the app in the database, start it
		process := master.FindProcess(args[0])
		if process != nil {
			master.GetLogger().Info().Msgf("Applying action startProcessId on app [%d](pid: [ %d ])", process.Id, process.Pid)
			master.RestartProcess(process)
			renderProcessList()
			return
		}

		// add process to the database
		name, err := cmd.Flags().GetString("name")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}
		cwd, err := cmd.Flags().GetString("cwd")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}
		if cwd == "" {
			cwd, err = os.Getwd()
			if err != nil {
				logger.Fatal().Msg(err.Error())
			}
		}
		autoRestart, err := cmd.Flags().GetBool("autorestart")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}
		cronRestart, err := cmd.Flags().GetString("cron-restart")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}
		maxMemoryStr, err := cmd.Flags().GetString("max-memory-restart")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}
		var maxMemoryBytes int64
		if maxMemoryStr != "" {
			maxMemoryBytes, err = utils.ParseByteSize(maxMemoryStr)
			if err != nil {
				logger.Fatal().Msg(err.Error())
			}
		}
		watch, err := cmd.Flags().GetBool("watch")
		if err != nil {
			logger.Fatal().Msg(err.Error())
		}

		master.SpawnProcess(app.SpawnParams{
			Name:             name,
			ExecutablePath:   args[0],
			Args:             args[1:],
			Cwd:              cwd,
			AutoRestart:      autoRestart,
			CronRestart:      cronRestart,
			MaxMemoryRestart: maxMemoryBytes,
			Watch:            watch,
			Env:              utils.EnvironmentMap(os.Environ()),
		})

		renderProcessList()
	},
}

func init() {
	rootCmd.AddCommand(startCmd)

	startCmd.Flags().String("env", "", "Use env_<name> values from an ecosystem file")
	startCmd.Flags().StringP("name", "n", "", "Set a custom process name for a direct command")
	startCmd.Flags().String("cwd", "", "Set working directory for a direct command")
	startCmd.Flags().Bool("autorestart", false, "Automatically restart the process if it crashes")
	startCmd.Flags().String("cron-restart", "", "Restart the process on a 5-field cron schedule")
	startCmd.Flags().String("max-memory-restart", "", "Restart the process when RSS exceeds size (e.g. 256M, 1G)")
	startCmd.Flags().Bool("watch", false, "Watch working directory and restart on file changes")
}

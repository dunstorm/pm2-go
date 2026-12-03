package app

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/dunstorm/pm2-go/internal/utils"
	pb "github.com/dunstorm/pm2-go/proto"
)

type Data struct {
	Name                     string                       `json:"name"`
	Args                     []string                     `json:"args"`
	ExecutablePath           string                       `json:"executable_path"`
	Script                   string                       `json:"script"`
	Interpreter              string                       `json:"interpreter"`
	AutoRestart              bool                         `json:"autorestart"`
	Cwd                      string                       `json:"cwd"`
	Env                      map[string]string            `json:"env"`
	Scripts                  []string                     `json:"scripts"`
	CronRestart              string                       `json:"cron_restart"`
	MaxRestarts              int32                        `json:"max_restarts"`
	MinUptimeMS              int32                        `json:"min_uptime"`
	RestartDelayMS           int32                        `json:"restart_delay"`
	ExpBackoffRestartDelayMS int32                        `json:"exp_backoff_restart_delay"`
	MaxMemoryRestart         int64                        `json:"max_memory_restart"`
	HealthCheckURL           string                       `json:"health_check_url"`
	HealthCheckIntervalMS    int32                        `json:"health_check_interval"`
	HealthCheckTimeoutMS     int32                        `json:"health_check_timeout"`
	Watch                    bool                         `json:"watch"`
	WatchPaths               []string                     `json:"watch_paths"`
	WatchIntervalMS          int32                        `json:"watch_interval"`
	EnvProfiles              map[string]map[string]string `json:"-"`
}

func (data *Data) UnmarshalJSON(content []byte) error {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(content, &raw); err != nil {
		return err
	}

	type dataAlias struct {
		Name                     string            `json:"name"`
		ExecutablePath           string            `json:"executable_path"`
		Script                   string            `json:"script"`
		Interpreter              string            `json:"interpreter"`
		AutoRestart              bool              `json:"autorestart"`
		Cwd                      string            `json:"cwd"`
		Env                      map[string]string `json:"env"`
		Scripts                  []string          `json:"scripts"`
		CronRestart              string            `json:"cron_restart"`
		MaxRestarts              int32             `json:"max_restarts"`
		MinUptimeMS              int32             `json:"min_uptime"`
		RestartDelayMS           int32             `json:"restart_delay"`
		ExpBackoffRestartDelayMS int32             `json:"exp_backoff_restart_delay"`
		HealthCheckURL           string            `json:"health_check_url"`
		HealthCheckIntervalMS    int32             `json:"health_check_interval"`
		HealthCheckTimeoutMS     int32             `json:"health_check_timeout"`
		Watch                    bool              `json:"watch"`
		WatchPaths               []string          `json:"watch_paths"`
		WatchIntervalMS          int32             `json:"watch_interval"`
	}

	var decoded dataAlias
	if err := json.Unmarshal(content, &decoded); err != nil {
		return err
	}

	*data = Data{
		Name:                     decoded.Name,
		ExecutablePath:           decoded.ExecutablePath,
		Script:                   decoded.Script,
		Interpreter:              decoded.Interpreter,
		AutoRestart:              decoded.AutoRestart,
		Cwd:                      decoded.Cwd,
		Env:                      decoded.Env,
		Scripts:                  decoded.Scripts,
		CronRestart:              decoded.CronRestart,
		MaxRestarts:              decoded.MaxRestarts,
		MinUptimeMS:              decoded.MinUptimeMS,
		RestartDelayMS:           decoded.RestartDelayMS,
		ExpBackoffRestartDelayMS: decoded.ExpBackoffRestartDelayMS,
		HealthCheckURL:           decoded.HealthCheckURL,
		HealthCheckIntervalMS:    decoded.HealthCheckIntervalMS,
		HealthCheckTimeoutMS:     decoded.HealthCheckTimeoutMS,
		Watch:                    decoded.Watch,
		WatchPaths:               decoded.WatchPaths,
		WatchIntervalMS:          decoded.WatchIntervalMS,
	}

	// Support PM2-style "args" as either string array or whitespace-delimited string.
	if argsRaw, ok := raw["args"]; ok && string(argsRaw) != "null" {
		var argsSlice []string
		if err := json.Unmarshal(argsRaw, &argsSlice); err == nil {
			data.Args = argsSlice
		} else {
			var argsStr string
			if err := json.Unmarshal(argsRaw, &argsStr); err != nil {
				return fmt.Errorf("invalid args field: expected string or array of strings")
			}
			data.Args = strings.Fields(argsStr)
		}
	}

	// Support PM2-style "max_memory_restart" as either integer bytes or size string (e.g. "256M", "1G").
	if memRaw, ok := raw["max_memory_restart"]; ok && string(memRaw) != "null" {
		var memBytes int64
		if err := json.Unmarshal(memRaw, &memBytes); err == nil {
			data.MaxMemoryRestart = memBytes
		} else {
			var memStr string
			if err := json.Unmarshal(memRaw, &memStr); err != nil {
				return fmt.Errorf("invalid max_memory_restart field: expected integer bytes or size string")
			}
			parsed, err := utils.ParseByteSize(memStr)
			if err != nil {
				return fmt.Errorf("invalid max_memory_restart %q: %w", memStr, err)
			}
			data.MaxMemoryRestart = parsed
		}
	}

	// Support PM2-style "script" and optional "interpreter" aliases when executable_path is omitted.
	if data.ExecutablePath == "" && data.Script != "" {
		interp := strings.TrimSpace(data.Interpreter)
		if interp != "" && !strings.EqualFold(interp, "none") {
			data.ExecutablePath = interp
			data.Args = append([]string{data.Script}, data.Args...)
		} else {
			data.ExecutablePath = data.Script
		}
	}

	if data.Name == "" {
		if data.Script != "" {
			data.Name = filepath.Base(data.Script)
		} else if data.ExecutablePath != "" {
			data.Name = filepath.Base(data.ExecutablePath)
		}
	}

	for key, value := range raw {
		if !strings.HasPrefix(key, "env_") {
			continue
		}
		var env map[string]string
		if err := json.Unmarshal(value, &env); err != nil {
			return err
		}
		if data.EnvProfiles == nil {
			data.EnvProfiles = make(map[string]map[string]string)
		}
		data.EnvProfiles[strings.TrimPrefix(key, "env_")] = env
	}
	return nil
}

type StartFileOptions struct {
	Env           map[string]string
	EnvName       string
	UseCurrentEnv bool
	Graceful      bool
	Signal        string
	KillTimeoutMS int32
}

func readFileJson(filePath string) ([]Data, error) {
	// read file
	content, err := os.ReadFile(filePath)
	if err != nil {
		return nil, err
	}

	var payload []Data
	err = tryToParseApps(content, &payload)
	if err != nil {
		return nil, err
	}
	return payload, nil
}

func (app *App) StartFile(filePath string) error {
	return app.StartFileWithOptions(filePath, StartFileOptions{UseCurrentEnv: true})
}

func (app *App) StartFileWithOptions(filePath string, options StartFileOptions) error {
	payload, err := readFileJson(filePath)
	if err != nil {
		return err
	}

	for _, p := range payload {
		process := app.FindProcess(p.Name)
		baseEnv := options.Env
		if baseEnv == nil {
			if process != nil && !options.UseCurrentEnv {
				baseEnv = process.Env
			} else {
				baseEnv = utils.EnvironmentMap(os.Environ())
			}
		}
		env := utils.MergeStringMaps(baseEnv, p.Env)
		if options.EnvName != "" {
			env = utils.MergeStringMaps(env, p.EnvProfiles[options.EnvName])
		}
		if process == nil {
			app.SpawnProcess(SpawnParams{
				Name:                     p.Name,
				Args:                     p.Args,
				ExecutablePath:           p.ExecutablePath,
				AutoRestart:              p.AutoRestart,
				Cwd:                      p.Cwd,
				CronRestart:              p.CronRestart,
				Env:                      env,
				MaxRestarts:              p.MaxRestarts,
				MinUptimeMS:              p.MinUptimeMS,
				RestartDelayMS:           p.RestartDelayMS,
				ExpBackoffRestartDelayMS: p.ExpBackoffRestartDelayMS,
				MaxMemoryRestart:         p.MaxMemoryRestart,
				HealthCheckURL:           p.HealthCheckURL,
				HealthCheckIntervalMS:    p.HealthCheckIntervalMS,
				HealthCheckTimeoutMS:     p.HealthCheckTimeoutMS,
				Watch:                    p.Watch,
				WatchPaths:               p.WatchPaths,
				WatchIntervalMS:          p.WatchIntervalMS,
			})
		} else {
			restartProcess := processFromData(process.Id, p, env)
			if process.ProcStatus != nil && isRunningStatus(process.ProcStatus.Status) {
				app.logger.Info().Msgf("Applying action restartProcessId on app [%s](pid: [ %d ])", process.Name, process.Pid)
				app.RestartProcessWithOptions(restartProcess, RestartOptions{
					Graceful:      options.Graceful,
					Signal:        options.Signal,
					KillTimeoutMS: options.KillTimeoutMS,
				})
			} else {
				app.logger.Info().Msgf("Applying action startProcessId on app [%s]", process.Name)
				app.RestartProcessWithOptions(restartProcess, RestartOptions{
					Graceful:      options.Graceful,
					Signal:        options.Signal,
					KillTimeoutMS: options.KillTimeoutMS,
				})
			}
		}
	}
	return nil
}

func (app *App) StopFile(filePath string) error {
	payload, err := readFileJson(filePath)
	if err != nil {
		return err
	}

	for _, p := range payload {
		var process *pb.Process = app.FindProcess(p.Name)
		if process == nil {
			app.logger.Warn().Msgf("App [%s] not found", p.Name)
		} else {
			if process.ProcStatus != nil && isRunningStatus(process.ProcStatus.Status) {
				app.logger.Info().Msgf("Applying action stopProcessId on app [%s](pid: [ %d ])", process.Name, process.Pid)
				app.StopProcess(process.Id)
			} else {
				app.logger.Warn().Msgf("App [%s] is not running", p.Name)
			}
		}
	}
	return nil
}

func (app *App) DeleteFile(filePath string) error {
	payload, err := readFileJson(filePath)
	if err != nil {
		return err
	}

	for _, p := range payload {
		var process *pb.Process = app.FindProcess(p.Name)
		if process == nil {
			app.logger.Warn().Msgf("App [%s] not found", p.Name)
		} else {
			if process.ProcStatus != nil && isRunningStatus(process.ProcStatus.Status) {
				app.logger.Info().Msgf("Applying action stopProcessId on app [%s](pid: [ %d ])", process.Name, process.Pid)
				app.StopProcess(process.Id)
			}
			app.logger.Info().Msgf("Applying action deleteProcessId on app [%s]", process.Name)
			app.DeleteProcess(process)

			app.logger.Info().Msgf("[%s] ✓", p.Name)
		}
	}
	return nil
}

func (app *App) FlushFile(filePath string, flushProcess func(process *pb.Process)) error {
	payload, err := readFileJson(filePath)
	if err != nil {
		return err
	}

	for _, p := range payload {
		var process *pb.Process = app.FindProcess(p.Name)
		if process == nil || process.ProcStatus == nil {
			app.logger.Warn().Msgf("App [%s] not found", p.Name)
		} else {
			flushProcess(process)
		}
	}
	return nil
}

func (app *App) RestoreProcess(allProcesses []*pb.Process) {
	for _, p := range allProcesses {
		process := app.FindProcess(p.Name)
		if process == nil || process.ProcStatus == nil {
			app.SpawnProcess(SpawnParams{
				Name:                     p.Name,
				Args:                     p.Args,
				ExecutablePath:           p.ExecutablePath,
				AutoRestart:              p.AutoRestart,
				Cwd:                      p.Cwd,
				CronRestart:              p.CronRestart,
				Env:                      p.Env,
				MaxRestarts:              p.MaxRestarts,
				MinUptimeMS:              p.MinUptimeMs,
				RestartDelayMS:           p.RestartDelayMs,
				ExpBackoffRestartDelayMS: p.ExpBackoffRestartDelayMs,
				MaxMemoryRestart:         p.MaxMemoryRestart,
				HealthCheckURL:           p.HealthCheckUrl,
				HealthCheckIntervalMS:    p.HealthCheckIntervalMs,
				HealthCheckTimeoutMS:     p.HealthCheckTimeoutMs,
				Watch:                    p.Watch,
				WatchPaths:               p.WatchPaths,
				WatchIntervalMS:          p.WatchIntervalMs,
			})
		} else {
			if process.ProcStatus != nil && isRunningStatus(process.ProcStatus.Status) {
				app.logger.Info().Msgf("Applying action restartProcessId on app [%s](pid: [ %d ])", process.Name, process.Pid)
			} else {
				app.logger.Info().Msgf("Applying action startProcessId on app [%s]", process.Name)
			}
			p.Id = process.Id
			app.RestartProcess(&pb.Process{
				Id:                       p.Id,
				Name:                     p.Name,
				Args:                     p.Args,
				ExecutablePath:           p.ExecutablePath,
				AutoRestart:              p.AutoRestart,
				Cwd:                      p.Cwd,
				CronRestart:              p.CronRestart,
				Env:                      p.Env,
				MaxRestarts:              p.MaxRestarts,
				MinUptimeMs:              p.MinUptimeMs,
				RestartDelayMs:           p.RestartDelayMs,
				ExpBackoffRestartDelayMs: p.ExpBackoffRestartDelayMs,
				MaxMemoryRestart:         p.MaxMemoryRestart,
				HealthCheckUrl:           p.HealthCheckUrl,
				HealthCheckIntervalMs:    p.HealthCheckIntervalMs,
				HealthCheckTimeoutMs:     p.HealthCheckTimeoutMs,
				Watch:                    p.Watch,
				WatchPaths:               p.WatchPaths,
				WatchIntervalMs:          p.WatchIntervalMs,
			})
		}
	}
}

func isRunningStatus(status string) bool {
	return status == "online" || status == "unhealthy"
}

func processFromData(id int32, data Data, env map[string]string) *pb.Process {
	return &pb.Process{
		Id:                       id,
		Name:                     data.Name,
		Args:                     data.Args,
		ExecutablePath:           data.ExecutablePath,
		AutoRestart:              data.AutoRestart,
		Cwd:                      data.Cwd,
		CronRestart:              data.CronRestart,
		Env:                      env,
		MaxRestarts:              data.MaxRestarts,
		MinUptimeMs:              data.MinUptimeMS,
		RestartDelayMs:           data.RestartDelayMS,
		ExpBackoffRestartDelayMs: data.ExpBackoffRestartDelayMS,
		MaxMemoryRestart:         data.MaxMemoryRestart,
		HealthCheckUrl:           data.HealthCheckURL,
		HealthCheckIntervalMs:    data.HealthCheckIntervalMS,
		HealthCheckTimeoutMs:     data.HealthCheckTimeoutMS,
		Watch:                    data.Watch,
		WatchPaths:               data.WatchPaths,
		WatchIntervalMs:          data.WatchIntervalMS,
	}
}

type WithAppsField struct {
	Apps []Data `json:"apps"`
}

func tryToParseApps(content []byte, payload *[]Data) error {
	var withAppsField WithAppsField
	err := json.Unmarshal(content, &withAppsField)
	if err != nil {
		return json.Unmarshal(content, payload)
	}
	*payload = withAppsField.Apps
	return nil
}

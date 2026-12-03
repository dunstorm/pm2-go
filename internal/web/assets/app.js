const MAX_LIVE_POINTS = 120;

const state = {
  processes: [],
  events: [],
  session: {},
  selectedId: null,
  selectedProcess: null,
  metrics: [],
  clusterHistory: [],
  liveMetricsById: new Map(),
  timeRange: "live",
  refreshIntervalMs: 1000,
  refreshTimerId: null,
  sortKey: "memory",
  sortDir: "desc",
  activeView: "overview",
  detailTab: "settings",
  filter: "all",
  query: "",
  envQuery: "",
  readOnly: false,
  logStream: "both",
  logOffsets: { out: 0, err: 0, both: 0 },
  logFileIds: { out: "", err: "", both: "" },
  logLines: { out: [], err: [], both: [] },
  logFallbackActive: false,
  logLive: true,
  logQuery: "",
  pendingAction: "",
  pendingProcessId: null,
  inFlightActions: new Set(),
  toastTimer: null,
  chartTimer: null,
  chartMeta: new Map(),
  processRefreshPromise: null,
  processRefreshQueued: false,
  logRequestPromise: null,
  logRequestQueued: false,
  processRequestSeq: 0,
  detailRequestSeq: 0,
  logRequestSeq: 0,
};

const viewMeta = {
  overview: {
    title: "Operations overview",
    copy: "Live process health, resource usage, and recent control activity.",
  },
  processes: {
    title: "Process inventory",
    copy: "Filter, inspect, and control every process managed by the daemon.",
  },
  logs: {
    title: "Log console",
    copy: "Tail stdout and stderr for the selected process with live refresh.",
  },
  events: {
    title: "Event timeline",
    copy: "Recent web dashboard actions and process status changes.",
  },
  settings: {
    title: "Dashboard settings",
    copy: "Runtime mode, bind posture, session settings, and admin guardrails.",
  },
};

function icon(name, className = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("icon");
  if (className) {
    svg.classList.add(...className.split(" ").filter(Boolean));
  }
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#icon-${name}`);
  svg.append(use);
  return svg;
}

function label(text) {
  const span = document.createElement("span");
  span.textContent = text;
  return span;
}

function setIconLabel(element, iconName, text) {
  element.replaceChildren(icon(iconName), label(text));
}

const els = {
  panels: document.querySelectorAll(".view-panel"),
  navButtons: document.querySelectorAll("[data-view]"),
  navProcCount: document.querySelector("#nav-proc-count"),
  viewTitle: document.querySelector("#view-title"),
  viewCopy: document.querySelector("#view-copy"),
  error: document.querySelector("#error"),
  refresh: document.querySelector("#refresh"),
  autoRefresh: document.querySelector("#auto-refresh"),
  refreshRate: document.querySelector("#refresh-rate"),
  updated: document.querySelector("#last-updated"),
  themeToggle: document.querySelector("#theme-toggle"),
  readOnlyBadge: document.querySelector("#read-only-badge"),
  railSummary: document.querySelector("#rail-summary"),
  railMode: document.querySelector("#rail-mode"),
  railBind: document.querySelector("#rail-bind"),
  search: document.querySelector("#search"),
  rows: document.querySelector("#process-rows"),
  empty: document.querySelector("#empty"),
  overviewProcesses: document.querySelector("#overview-processes"),
  overviewEvents: document.querySelector("#overview-events"),
  overviewCPUMeta: document.querySelector("#overview-cpu-meta"),
  overviewMemMeta: document.querySelector("#overview-mem-meta"),
  overviewCPULegend: document.querySelector("#overview-cpu-legend"),
  overviewMemLegend: document.querySelector("#overview-memory-legend"),
  detailEmpty: document.querySelector("#detail-empty"),
  detailContent: document.querySelector("#detail-content"),
  detailName: document.querySelector("#detail-name"),
  detailCommand: document.querySelector("#detail-command"),
  detailStatus: document.querySelector("#detail-status"),
  selectedCPU: document.querySelector("#selected-cpu"),
  selectedMemory: document.querySelector("#selected-memory"),
  selectedUptime: document.querySelector("#selected-uptime"),
  metricCount: document.querySelector("#metric-count"),
  cpuChartStats: document.querySelector("#cpu-chart-stats"),
  memoryChartStats: document.querySelector("#memory-chart-stats"),
  settingsList: document.querySelector("#settings-list"),
  pathsList: document.querySelector("#paths-list"),
  envSearch: document.querySelector("#env-search"),
  envCount: document.querySelector("#env-count"),
  envKeyList: document.querySelector("#env-key-list"),
  copyConfig: document.querySelector("#copy-config"),
  processSelect: document.querySelector("#process-select"),
  logProcessName: document.querySelector("#log-process-name"),
  logLineCount: document.querySelector("#log-line-count"),
  logStream: document.querySelector("#log-stream"),
  logLive: document.querySelector("#log-live"),
  logAutoscroll: document.querySelector("#log-autoscroll"),
  logSearch: document.querySelector("#log-search"),
  logViewer: document.querySelector("#log-viewer"),
  logCopy: document.querySelector("#log-copy"),
  logMaximize: document.querySelector("#log-maximize"),
  logsModal: document.querySelector("#logs-modal"),
  modalLogViewer: document.querySelector("#modal-log-viewer"),
  closeLogsModal: document.querySelector("#close-logs-modal"),
  modalTitle: document.querySelector(".modal-title-text"),
  eventList: document.querySelector("#event-list"),
  eventsRefresh: document.querySelector("#events-refresh"),
  adminSettings: document.querySelector("#admin-settings-list"),
  settingsModePill: document.querySelector("#settings-mode-pill"),
  securityNotice: document.querySelector("#security-notice"),
  confirmModal: document.querySelector("#confirm-modal"),
  confirmTitle: document.querySelector("#confirm-title"),
  confirmCopy: document.querySelector("#confirm-copy"),
  confirmCancel: document.querySelector("#confirm-cancel"),
  confirmRun: document.querySelector("#confirm-run"),
  tooltip: document.querySelector("#chart-tooltip"),
  toast: document.querySelector("#toast"),
};

function bindEvents() {
  els.refresh.addEventListener("click", refreshAll);
  els.themeToggle.addEventListener("click", toggleTheme);
  if (els.refreshRate) {
    els.refreshRate.addEventListener("change", () => {
      state.refreshIntervalMs = Number(els.refreshRate.value) || 1000;
      restartRefreshTimer();
    });
  }
  document.querySelectorAll("[data-time-range]").forEach((button) => {
    button.addEventListener("click", () => {
      state.timeRange = button.dataset.timeRange;
      document.querySelectorAll("[data-time-range]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.timeRange === state.timeRange);
      });
      renderCharts();
    });
  });
  document.querySelectorAll("th[data-sort]").forEach((header) => {
    header.addEventListener("click", () => {
      const key = header.dataset.sort;
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      } else {
        state.sortKey = key;
        state.sortDir = key === "name" || key === "status" ? "asc" : "desc";
      }
      renderSortHeaders();
      renderProcessInventory();
    });
  });
  els.search.addEventListener("input", (event) => {
    state.query = event.target.value.trim().toLowerCase();
    renderProcessInventory();
  });
  els.copyConfig.addEventListener("click", copySelectedConfig);
  els.envSearch.addEventListener("input", (event) => {
    state.envQuery = event.target.value.trim().toLowerCase();
    renderEnvKeys(currentProcessDetail()?.env_keys || []);
  });
  els.processSelect.addEventListener("change", () => {
    const id = Number(els.processSelect.value);
    if (isProcessId(id)) selectProcess(id);
  });
  els.logStream.addEventListener("change", () => {
    state.logStream = els.logStream.value;
    state.logRequestSeq += 1;
    loadLogs(true);
  });
  els.logLive.addEventListener("change", () => {
    state.logLive = els.logLive.checked;
  });
  els.logSearch.addEventListener("input", (event) => {
    state.logQuery = event.target.value.trim().toLowerCase();
    renderLogs();
  });
  els.logCopy.addEventListener("click", copyVisibleLogs);
  els.logMaximize.addEventListener("click", openLogsModal);
  els.closeLogsModal.addEventListener("click", closeLogsModal);
  els.eventsRefresh.addEventListener("click", loadEvents);
  els.confirmCancel.addEventListener("click", closeConfirm);
  els.confirmRun.addEventListener("click", () => performAction());
  els.confirmModal.addEventListener("click", (event) => {
    if (event.target === els.confirmModal) closeConfirm();
  });
  els.logsModal.addEventListener("click", (event) => {
    if (event.target === els.logsModal) closeLogsModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeConfirm();
      closeLogsModal();
    }
  });
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.view));
  });
  document.querySelectorAll("[data-view-jump]").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.viewJump));
  });
  document.querySelectorAll("[data-filter-shortcut]").forEach((button) => {
    button.addEventListener("click", () => {
      const shouldJump = button.classList.contains("stat-tile");
      setFilter(button.dataset.filterShortcut, shouldJump);
    });
  });
  document.querySelectorAll("[data-detail-tab]").forEach((button) => {
    button.addEventListener("click", () => setDetailTab(button.dataset.detailTab));
  });
  document.querySelectorAll(".action-strip [data-action]").forEach((button) => {
    button.addEventListener("click", () => runAction(button.dataset.action));
  });
  window.addEventListener("resize", () => {
    window.clearTimeout(state.chartTimer);
    state.chartTimer = window.setTimeout(renderCharts, 100);
  });

  bindChartHover("#overview-cpu-chart");
  bindChartHover("#overview-memory-chart");
  bindChartHover("#cpu-chart");
  bindChartHover("#memory-chart");
}

function initTheme() {
  const theme = window.localStorage.getItem("pm2-go-theme") || "dark";
  document.documentElement.setAttribute("data-theme", theme);
  renderThemeButton(theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  window.localStorage.setItem("pm2-go-theme", next);
  renderThemeButton(next);
  renderCharts();
}

function renderThemeButton(theme) {
  setIconLabel(els.themeToggle, theme === "dark" ? "sun" : "moon", theme === "dark" ? "Light" : "Dark");
}

function restartRefreshTimer() {
  if (state.refreshTimerId) {
    window.clearInterval(state.refreshTimerId);
  }
  state.refreshTimerId = window.setInterval(() => {
    if (els.autoRefresh.checked) refreshAll();
  }, state.refreshIntervalMs);
}

function switchView(view) {
  if (!viewMeta[view]) return;
  state.activeView = view;
  els.panels.forEach((panel) => {
    panel.hidden = panel.id !== `${view}-view`;
  });
  els.navButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  els.viewTitle.textContent = viewMeta[view].title;
  els.viewCopy.textContent = viewMeta[view].copy;
  hideTooltip();
  if (view === "logs") loadLogs(false);
  if (view === "events") loadEvents();
  if (view === "overview" || view === "processes") {
    window.requestAnimationFrame(renderCharts);
  }
}

async function loadSession() {
  const response = await fetchJSON("/api/session");
  state.session = response;
  state.readOnly = Boolean(response.read_only);
  renderSession();
  updateReadOnlyState();
}

async function refreshAll() {
  if (state.processRefreshPromise) {
    state.processRefreshQueued = true;
    return state.processRefreshPromise;
  }
  const refreshPromise = runRefreshAll().finally(() => {
    if (state.processRefreshPromise === refreshPromise) {
      state.processRefreshPromise = null;
    }
    if (state.processRefreshQueued) {
      state.processRefreshQueued = false;
      window.setTimeout(() => {
        refreshAll();
      }, 0);
    }
  });
  state.processRefreshPromise = refreshPromise;
  return refreshPromise;
}

async function runRefreshAll() {
  const loaded = await loadProcesses();
  if (!loaded) return;
  if (isProcessId(state.selectedId)) {
    await loadSelectedDetails({ includeLogs: state.logLive });
  }
}

function recordLiveTelemetry(processes) {
  const now = new Date().toISOString();
  let totalCPU = 0;
  let totalMemoryMB = 0;
  const seen = new Set();

  for (const process of processes) {
    seen.add(process.id);
    const cpu = parsePercent(process.cpu);
    const memoryMB = parseMemoryMB(process.memory);
    totalCPU += cpu;
    totalMemoryMB += memoryMB;

    let series = state.liveMetricsById.get(process.id);
    if (!series) {
      series = [];
      state.liveMetricsById.set(process.id, series);
    }
    series.push({ timestamp: now, cpu, memory_mb: memoryMB });
    if (series.length > MAX_LIVE_POINTS) {
      series.splice(0, series.length - MAX_LIVE_POINTS);
    }
  }

  for (const id of state.liveMetricsById.keys()) {
    if (!seen.has(id)) state.liveMetricsById.delete(id);
  }

  state.clusterHistory.push({
    timestamp: now,
    cpu: Number(totalCPU.toFixed(2)),
    memory_mb: Number(totalMemoryMB.toFixed(2)),
  });
  if (state.clusterHistory.length > MAX_LIVE_POINTS) {
    state.clusterHistory.splice(0, state.clusterHistory.length - MAX_LIVE_POINTS);
  }
}

async function loadProcesses() {
  const requestSeq = ++state.processRequestSeq;
  setError("");
  try {
    const data = await fetchJSON("/api/processes");
    if (!isCurrentProcessRequest(requestSeq)) return false;
    state.processes = Array.isArray(data.processes) ? data.processes : [];
    state.events = Array.isArray(data.events) ? data.events : state.events;
    recordLiveTelemetry(state.processes);

    if (!isProcessId(state.selectedId) && state.processes.length > 0) {
      state.selectedId = state.processes[0].id;
      state.detailRequestSeq += 1;
      state.logRequestSeq += 1;
    }
    if (isProcessId(state.selectedId) && !state.processes.some((process) => process.id === state.selectedId)) {
      state.selectedId = state.processes[0]?.id ?? null;
      state.selectedProcess = null;
      state.detailRequestSeq += 1;
      state.logRequestSeq += 1;
      resetLogs();
    }

    els.updated.textContent = new Date().toLocaleTimeString([], { hour12: false });
    renderAll();
    renderCharts();
    return true;
  } catch (error) {
    if (!isCurrentProcessRequest(requestSeq)) return false;
    state.processes = [];
    state.selectedId = null;
    state.selectedProcess = null;
    state.detailRequestSeq += 1;
    state.logRequestSeq += 1;
    setError(error.message);
    renderAll();
    return false;
  }
}

async function loadSelectedDetails({ includeLogs = true } = {}) {
  if (!isProcessId(state.selectedId)) {
    state.selectedProcess = null;
    state.metrics = [];
    renderSelectedProcess();
    renderLogs();
    return;
  }
  const requestedId = state.selectedId;
  const requestSeq = ++state.detailRequestSeq;
  try {
    const data = await fetchJSON(`/api/processes/${requestedId}`);
    if (!isCurrentDetailRequest(requestedId, requestSeq)) return;
    state.selectedProcess = data.process;
    state.metrics = Array.isArray(data.metrics) ? data.metrics : [];
    renderSelectedProcess();
    renderCharts();
    if (includeLogs) {
      await loadLogs(false, requestedId);
    } else {
      renderLogs();
    }
  } catch (error) {
    if (!isCurrentDetailRequest(requestedId, requestSeq)) return;
    setError(error.message);
  }
}

async function loadEvents() {
  try {
    const data = await fetchJSON("/api/events");
    state.events = Array.isArray(data.events) ? data.events : [];
    renderEvents();
  } catch (error) {
    setError(error.message);
  }
}

async function loadLogs(reset, processId = state.selectedId, stream = state.logStream) {
  if (state.logRequestPromise) {
    if (reset) resetLogs(false);
    state.logRequestQueued = true;
    return state.logRequestPromise;
  }
  const logPromise = runLoadLogs(reset, processId, stream).finally(() => {
    if (state.logRequestPromise === logPromise) {
      state.logRequestPromise = null;
    }
    if (state.logRequestQueued) {
      state.logRequestQueued = false;
      window.setTimeout(() => {
        if (isProcessId(state.selectedId)) loadLogs(false);
      }, 0);
    }
  });
  state.logRequestPromise = logPromise;
  return logPromise;
}

async function runLoadLogs(reset, processId = state.selectedId, stream = state.logStream) {
  if (!isProcessId(processId) || state.selectedId !== processId) {
    renderLogs();
    return;
  }
  const request = { processId, stream, seq: ++state.logRequestSeq };
  if (reset) resetLogs(false);

  try {
    if (stream === "both") {
      await loadBothStreams(request, reset);
    } else {
      await loadOneStream(request, reset);
    }
  } catch (error) {
    if (!isCurrentLogRequest(request)) return;
    state.logLines[stream] = [`Failed to read logs: ${error.message}`];
  }
  if (!isCurrentLogRequest(request)) return;
  renderLogs();
}

async function loadBothStreams(request, reset) {
  try {
    const data = await fetchLogStream(request.processId, "both", 360);
    if (!isCurrentLogRequest(request)) return;
    const wasFallbackActive = state.logFallbackActive;
    const rotated = updateLogCursor("both", data);
    state.logOffsets.both = data.offset || 0;
    state.logFallbackActive = false;
    const incoming = Array.isArray(data.lines) ? data.lines : [];
    if (reset || rotated || wasFallbackActive) {
      state.logLines.both = incoming;
    } else if (incoming.length > 0) {
      state.logLines.both = state.logLines.both.concat(incoming).slice(-1200);
    }
    return;
  } catch (_error) {
    if (!isCurrentLogRequest(request)) return;
  }

  const [outResult, errResult] = await Promise.allSettled([
    fetchLogStream(request.processId, "out", 180),
    fetchLogStream(request.processId, "err", 180),
  ]);
  if (!isCurrentLogRequest(request)) return;
  const incoming = [];
  state.logFallbackActive = true;
  state.logOffsets.both = 0;
  state.logFileIds.both = "";

  if (outResult.status === "fulfilled") {
    const rotated = updateLogCursor("out", outResult.value);
    state.logOffsets.out = outResult.value.offset || 0;
    incoming.push(...(outResult.value.lines || []).map((line) => `[stdout] ${line}`));
    if (rotated) reset = true;
  } else if (reset) {
    incoming.push(`[stdout] unavailable: ${outResult.reason.message}`);
  }

  if (errResult.status === "fulfilled") {
    const rotated = updateLogCursor("err", errResult.value);
    state.logOffsets.err = errResult.value.offset || 0;
    incoming.push(...(errResult.value.lines || []).map((line) => `[stderr] ${line}`));
    if (rotated) reset = true;
  } else if (reset) {
    incoming.push(`[stderr] unavailable: ${errResult.reason.message}`);
  }

  if (reset) {
    state.logLines.both = incoming;
  } else if (incoming.length > 0) {
    state.logLines.both = state.logLines.both.concat(incoming).slice(-1200);
  }
}

async function loadOneStream(request, reset) {
  const stream = request.stream;
  const data = await fetchLogStream(request.processId, stream, 360);
  if (!isCurrentLogRequest(request)) return;
  const rotated = updateLogCursor(stream, data);
  state.logOffsets[stream] = data.offset || 0;
  const incoming = Array.isArray(data.lines) ? data.lines : [];
  if (reset || rotated) {
    state.logLines[stream] = incoming;
  } else if (incoming.length > 0) {
    state.logLines[stream] = state.logLines[stream].concat(incoming).slice(-1200);
  }
}

function fetchLogStream(processId, stream, tail) {
  const params = new URLSearchParams({
    stream,
    offset: String(state.logOffsets[stream] || 0),
    fileId: state.logFileIds[stream] || "",
    tail: String(tail),
  });
  return fetchJSON(`/api/processes/${processId}/logs?${params}`);
}

function updateLogCursor(stream, data) {
  const nextFileId = data.fileId || "";
  const previousFileId = state.logFileIds[stream] || "";
  state.logFileIds[stream] = nextFileId;
  return Boolean(previousFileId && nextFileId && previousFileId !== nextFileId);
}

function isCurrentDetailRequest(processId, seq) {
  return state.selectedId === processId && state.detailRequestSeq === seq;
}

function isCurrentProcessRequest(seq) {
  return state.processRequestSeq === seq;
}

function isCurrentLogRequest(request) {
  return state.selectedId === request.processId
    && state.logStream === request.stream
    && state.logRequestSeq === request.seq;
}

function renderAll() {
  renderSummary();
  renderOverview();
  renderProcessInventory();
  renderProcessSelect();
  renderSelectedProcess();
  renderEvents();
  renderAdminSettings();
}

function renderSession() {
  const readOnly = Boolean(state.session.read_only);
  const remote = Boolean(state.session.allow_remote);
  const modeText = readOnly ? "Read-only" : "Read-write";
  els.railMode.textContent = modeText;
  setIconLabel(els.railBind, remote ? "activity" : "shield", remote ? "remote bind" : "loopback");
  setIconLabel(els.readOnlyBadge, readOnly ? "shield" : "key", modeText);
  setIconLabel(els.settingsModePill, readOnly ? "shield" : "key", modeText);
  els.readOnlyBadge.className = `mode-badge ${readOnly ? "mode-read-only" : "mode-read-write"}`;
  els.settingsModePill.className = els.readOnlyBadge.className;
}

function renderSummary() {
  const counts = state.processes.reduce(
    (acc, process) => {
      acc.total += 1;
      const status = normalizeStatus(process.status);
      if (status === "online") acc.online += 1;
      if (status === "unhealthy") acc.unhealthy += 1;
      if (status === "stopped" || status === "errored") acc.stopped += 1;
      acc.cpu += parsePercent(process.cpu);
      acc.memory += parseMemoryMB(process.memory);
      acc.restarts += Number(process.restarts || 0);
      return acc;
    },
    { total: 0, online: 0, unhealthy: 0, stopped: 0, cpu: 0, memory: 0, restarts: 0 },
  );
  document.querySelector("#total-count").textContent = counts.total;
  document.querySelector("#online-count").textContent = counts.online;
  document.querySelector("#unhealthy-count").textContent = counts.unhealthy;
  document.querySelector("#stopped-count").textContent = counts.stopped;
  document.querySelector("#aggregate-cpu").textContent = `${counts.cpu.toFixed(1)}%`;
  document.querySelector("#aggregate-memory").textContent = formatMemory(counts.memory);
  document.querySelector("#aggregate-restarts").textContent = String(counts.restarts);
  els.railSummary.textContent = `${counts.online}/${counts.total} online`;
  if (els.navProcCount) {
    els.navProcCount.textContent = String(counts.total);
  }

  const title = document.querySelector("#daemon-health-title");
  const pill = document.querySelector("#daemon-health-pill");
  if (counts.total === 0) {
    title.textContent = "No managed processes";
    replacePill(pill, "unknown");
  } else if (counts.unhealthy > 0 || counts.stopped > 0) {
    const attention = counts.unhealthy + counts.stopped;
    title.textContent = `${attention} process${attention === 1 ? "" : "es"} need attention`;
    replacePill(pill, counts.unhealthy > 0 ? "unhealthy" : "stopped");
  } else {
    title.textContent = "All processes healthy";
    replacePill(pill, "online");
  }
}

function renderOverview() {
  const sorted = [...state.processes].sort((a, b) => {
    const prio = processPriority(a) - processPriority(b);
    if (prio !== 0) return prio;
    return parseMemoryMB(b.memory) - parseMemoryMB(a.memory);
  });
  const topProcesses = sorted.slice(0, 8);
  const maxMem = Math.max(1, ...topProcesses.map((p) => parseMemoryMB(p.memory)));

  if (topProcesses.length === 0) {
    els.overviewProcesses.replaceChildren(emptyText("No processes registered."));
  } else {
    els.overviewProcesses.replaceChildren(...topProcesses.map((p) => gaugeRow(p, maxMem)));
  }
  renderHealthBreakdown();
}

function renderHealthBreakdown() {
  const counts = {
    autorestart: state.processes.filter((process) => process.auto_restart).length,
    health: state.processes.filter((process) => process.health_configured).length,
    watch: state.processes.filter((process) => process.watch).length,
    delayed: state.processes.filter((process) => process.next_start_at).length,
  };
  const rows = [
    ["rotate-cw", "Auto restart", counts.autorestart],
    ["activity", "Health checks", counts.health],
    ["refresh-cw", "File watch", counts.watch],
    ["history", "Cron / delayed", counts.delayed],
  ].map(([iconName, text, value]) => {
    const row = document.createElement("div");
    row.className = "health-row";
    const name = document.createElement("span");
    name.className = "icon-label";
    name.append(icon(iconName), label(text));
    const count = document.createElement("strong");
    count.textContent = String(value);
    row.append(name, count);
    return row;
  });
  document.querySelector("#health-breakdown").replaceChildren(...rows);
}

function gaugeRow(process, maxMem) {
  const row = document.createElement("button");
  row.className = "gauge-row";
  row.type = "button";
  row.addEventListener("click", () => selectProcess(process.id, "processes"));

  const status = normalizeStatus(process.status);
  const memMB = parseMemoryMB(process.memory);
  const pct = Math.max(3, Math.min(100, (memMB / maxMem) * 100));

  const top = document.createElement("div");
  top.className = "gauge-top";

  const name = document.createElement("span");
  name.className = "gauge-name";
  const dot = document.createElement("span");
  dot.className = `status-dot status-dot-${status}`;
  const strong = document.createElement("strong");
  strong.textContent = process.name || `process-${process.id}`;
  name.append(dot, strong);

  const metrics = document.createElement("span");
  metrics.className = "gauge-metrics";
  const cpuSpan = document.createElement("span");
  cpuSpan.textContent = `CPU ${process.cpu || "0.0%"}`;
  const memSpan = document.createElement("span");
  memSpan.textContent = `RSS ${process.memory || "0.0MB"}`;
  metrics.append(cpuSpan, memSpan, statusPill(process.status));

  top.append(name, metrics);

  const track = document.createElement("div");
  track.className = "gauge-track";
  const fill = document.createElement("div");
  fill.className = "gauge-fill";
  fill.style.width = `${pct.toFixed(1)}%`;
  track.append(fill);

  row.append(top, track);
  return row;
}

function renderSortHeaders() {
  document.querySelectorAll("th[data-sort]").forEach((header) => {
    header.classList.remove("sort-asc", "sort-desc");
    if (header.dataset.sort === state.sortKey) {
      header.classList.add(state.sortDir === "asc" ? "sort-asc" : "sort-desc");
    }
  });
}

function sortProcesses(list) {
  const dir = state.sortDir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    switch (state.sortKey) {
      case "name":
        return (a.name || "").localeCompare(b.name || "") * dir;
      case "status":
        return (processPriority(a) - processPriority(b)) * dir;
      case "pid":
        return ((a.pid || 0) - (b.pid || 0)) * dir;
      case "cpu":
        return (parsePercent(a.cpu) - parsePercent(b.cpu)) * dir;
      case "restarts":
        return ((a.restarts || 0) - (b.restarts || 0)) * dir;
      case "memory":
      default:
        return (parseMemoryMB(a.memory) - parseMemoryMB(b.memory)) * dir;
    }
  });
}

function renderProcessInventory() {
  const filtered = sortProcesses(visibleProcesses());
  const maxMem = Math.max(1, ...state.processes.map((p) => parseMemoryMB(p.memory)));
  const maxCPU = Math.max(5, ...state.processes.map((p) => parsePercent(p.cpu)));

  els.rows.replaceChildren(...filtered.map((p) => processTableRow(p, maxCPU, maxMem)));
  els.empty.hidden = filtered.length !== 0 || Boolean(els.error.textContent);
  renderSortHeaders();
  updateReadOnlyState();
}

function processTableRow(process, maxCPU, maxMem) {
  const row = document.createElement("tr");
  row.tabIndex = 0;
  row.className = process.id === state.selectedId ? "selected" : "";
  row.addEventListener("click", () => selectProcess(process.id));
  row.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectProcess(process.id);
    }
  });

  const name = document.createElement("td");
  const nameWrap = document.createElement("div");
  nameWrap.className = "process-name";
  const nameHeader = document.createElement("span");
  nameHeader.className = "row-title";
  const title = document.createElement("strong");
  title.textContent = process.name || `process-${process.id}`;
  nameHeader.append(processIcon(process), title);
  const subline = document.createElement("span");
  subline.className = "process-subline";
  subline.textContent = commandText(process) || process.cwd || "No command";
  nameWrap.append(nameHeader, subline);
  name.append(nameWrap);

  const status = document.createElement("td");
  status.append(statusPill(process.status));

  const pid = textCell(process.pid || "-", "num-cell");
  const cpu = barCell(process.cpu || "0.0%", (parsePercent(process.cpu) / maxCPU) * 100, "cell-bar-cpu");
  const memory = barCell(process.memory || "0.0MB", (parseMemoryMB(process.memory) / maxMem) * 100, "cell-bar-mem");
  const uptime = textCell(process.uptime || "0s", "num-cell");
  const restarts = textCell(String(process.restarts || 0), "num-cell");

  const policy = document.createElement("td");
  policy.append(policyTags(process));

  row.append(name, status, pid, cpu, memory, uptime, restarts, policy);
  return row;
}

function barCell(text, pct, fillClass) {
  const td = document.createElement("td");
  td.className = "num-cell";
  const wrap = document.createElement("div");
  wrap.className = "cell-bar-wrap";
  const value = document.createElement("span");
  value.textContent = text;
  const bar = document.createElement("div");
  bar.className = "cell-bar";
  const fill = document.createElement("div");
  fill.className = `cell-bar-fill ${fillClass}`;
  fill.style.width = `${Math.max(4, Math.min(100, pct)).toFixed(1)}%`;
  bar.append(fill);
  wrap.append(value, bar);
  td.append(wrap);
  return td;
}

function visibleProcesses() {
  return state.processes.filter((process) => {
    const status = normalizeStatus(process.status);
    const matchesFilter = state.filter === "all" || status === state.filter || (state.filter === "stopped" && status === "errored");
    const haystack = [
      process.name,
      process.executable_path,
      process.cwd,
      ...(process.args || []),
    ].join(" ").toLowerCase();
    return matchesFilter && haystack.includes(state.query);
  });
}

function setFilter(filter, jumpToProcesses) {
  state.filter = filter;
  document.querySelectorAll("[data-filter-shortcut]").forEach((button) => {
    button.classList.toggle("active", button.dataset.filterShortcut === filter);
  });
  renderProcessInventory();
  if (jumpToProcesses) switchView("processes");
}

async function selectProcess(id, view) {
  if (!isProcessId(id)) return;
  if (view) switchView(view);
  if (state.selectedId !== id) {
    state.selectedId = id;
    state.selectedProcess = null;
    state.metrics = [];
    state.envQuery = "";
    els.envSearch.value = "";
    state.detailRequestSeq += 1;
    state.logRequestSeq += 1;
    resetLogs(false);
  }
  renderProcessInventory();
  renderProcessSelect();
  renderSelectedProcess();
  await loadSelectedDetails();
}

function renderProcessSelect() {
  els.processSelect.replaceChildren();
  if (state.processes.length === 0) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No processes";
    els.processSelect.append(option);
    return;
  }
  state.processes.forEach((process) => {
    const option = document.createElement("option");
    option.value = String(process.id);
    option.textContent = process.name || `process-${process.id}`;
    els.processSelect.append(option);
  });
  if (isProcessId(state.selectedId)) {
    els.processSelect.value = String(state.selectedId);
  }
}

function activeProcessSeries() {
  const live = isProcessId(state.selectedId) ? (state.liveMetricsById.get(state.selectedId) || []) : [];
  if (state.timeRange === "1h") {
    return state.metrics.length > 0 ? state.metrics : live;
  }
  return live.length >= 2 ? live : (state.metrics.length > 0 ? state.metrics : live);
}

function renderSelectedProcess() {
  const process = currentProcessDetail();
  if (!process) {
    els.detailEmpty.hidden = false;
    els.detailContent.hidden = true;
    els.logProcessName.textContent = "No process selected";
    state.metrics = [];
    clearCharts();
    return;
  }

  els.detailEmpty.hidden = true;
  els.detailContent.hidden = false;
  els.detailName.textContent = process.name || `process-${process.id}`;
  els.detailCommand.textContent = commandText(process) || process.cwd || "No command";
  replacePill(els.detailStatus, process.status);
  els.selectedCPU.textContent = process.cpu || "0.0%";
  els.selectedMemory.textContent = process.memory || "0.0MB";
  els.selectedUptime.textContent = process.uptime || "0s";
  const series = activeProcessSeries();
  els.metricCount.textContent = `${series.length} pts (${state.timeRange === "1h" ? "1h" : "live"})`;
  els.logProcessName.textContent = process.name || `process-${process.id}`;

  renderSettings(process);
  renderPathSettings(process);
  renderEnvKeys(process.env_keys || []);
  renderDetailTabs();
  updateReadOnlyState();
}

function currentProcessDetail() {
  return state.selectedProcess || state.processes.find((process) => process.id === state.selectedId) || null;
}

function renderSettings(process) {
  const settings = [
    ["ID", process.id],
    ["PID", process.pid || "-"],
    ["Parent PID", process.parent_pid || "-"],
    ["Status", normalizeStatus(process.status)],
    ["Auto restart", yesNo(process.auto_restart)],
    ["Cron restart", process.cron_restart || "-"],
    ["Max restarts", process.max_restarts || "-"],
    ["Min uptime", formatDurationMs(process.min_uptime_ms)],
    ["Restart delay", formatDurationMs(process.restart_delay_ms)],
    ["Backoff delay", formatDurationMs(process.exp_backoff_restart_delay_ms)],
    ["Max memory", formatBytes(process.max_memory_restart)],
    ["Health URL", process.health_check_url || "-"],
    ["Health interval", formatDurationMs(process.health_check_interval_ms)],
    ["Health timeout", formatDurationMs(process.health_check_timeout_ms)],
    ["Watch", yesNo(process.watch)],
    ["Watch interval", formatDurationMs(process.watch_interval_ms)],
    ["Next start", process.next_start_at || "-"],
    ["Last health", process.last_health_check_at || "-"],
    ["Last watch", process.last_watch_check_at || "-"],
  ];
  fillDefinitionList(els.settingsList, settings);
}

function renderPathSettings(process) {
  const paths = [
    ["Executable", process.executable_path || "-"],
    ["Arguments", (process.args || []).join(" ") || "-"],
    ["Working dir", process.cwd || "-"],
    ["Watch paths", (process.watch_paths || []).join(", ") || "-"],
    ["Stdout log", process.log_file_path || "-"],
    ["Stderr log", process.err_file_path || "-"],
  ];
  fillDefinitionList(els.pathsList, paths);
}

function renderEnvKeys(keys) {
  const filtered = keys.filter((key) => key.toLowerCase().includes(state.envQuery));
  els.envCount.textContent = `${filtered.length} key${filtered.length === 1 ? "" : "s"}`;
  if (filtered.length === 0) {
    els.envKeyList.replaceChildren(emptyText(state.envQuery ? "No matching keys." : "No environment keys."));
    return;
  }
  els.envKeyList.replaceChildren(
    ...filtered.map((key) => {
      const chip = document.createElement("span");
      chip.className = "key-chip";
      chip.textContent = key;
      chip.title = key;
      return chip;
    }),
  );
}

function setDetailTab(tab) {
  state.detailTab = tab;
  renderDetailTabs();
}

function renderDetailTabs() {
  document.querySelectorAll("[data-detail-tab]").forEach((button) => {
    button.classList.toggle("active", button.dataset.detailTab === state.detailTab);
  });
  ["settings", "env", "paths"].forEach((tab) => {
    document.querySelector(`#${tab}-tab`).hidden = tab !== state.detailTab;
  });
}

function renderEvents() {
  fillEventList(els.eventList, state.events, 80);
  fillEventList(els.overviewEvents, state.events, 5);
}

function fillEventList(list, events, limit) {
  const visible = events.slice(0, limit);
  if (visible.length === 0) {
    list.replaceChildren(eventItem({ type: "system", message: "Daemon telemetry connected. Waiting for lifecycle events.", timestamp: "" }));
    return;
  }
  list.replaceChildren(...visible.map(eventItem));
}

function eventItem(event) {
  const item = document.createElement("li");
  const eventIcon = icon(event.type === "action" ? "activity" : "history", "event-icon");
  const title = document.createElement("strong");
  title.textContent = [event.process_name, event.type].filter(Boolean).join(" / ") || event.type || "event";
  const body = document.createElement("span");
  body.textContent = `${formatTime(event.timestamp)}  ${event.message || ""}`;
  item.append(eventIcon, title, body);
  return item;
}

function renderAdminSettings() {
  const session = state.session || {};
  const values = [
    ["Access mode", session.read_only ? "read-only" : "read-write"],
    ["Bind host", session.host || "-"],
    ["Bind port", session.port || "-"],
    ["Remote binding allowed", yesNo(session.allow_remote)],
    ["Secure cookies forced", yesNo(session.secure_cookies)],
    ["Session TTL", formatDurationSeconds(session.session_ttl_seconds)],
    ["Generated token", yesNo(session.token_generated)],
    ["Dev assets", yesNo(session.dev_assets)],
    ["Dev reload", yesNo(session.dev_reload)],
  ];
  fillDefinitionList(els.adminSettings, values);

  const items = [
    {
      title: session.read_only ? "Lifecycle controls are locked" : "Lifecycle controls are enabled",
      body: session.read_only
        ? "Start, stop, restart, reload, and delete requests are rejected by the server."
        : "Authenticated users can run process lifecycle actions from the dashboard.",
    },
    {
      title: session.allow_remote ? "Remote binding is allowed" : "Loopback binding is enforced",
      body: session.allow_remote
        ? "Expose this only behind trusted network controls or a TLS reverse proxy."
        : "The dashboard accepts local access unless the host flag is changed explicitly.",
    },
    {
      title: session.secure_cookies ? "Secure cookies are forced" : "Secure cookies follow request TLS",
      body: session.secure_cookies
        ? "Session cookies are always marked Secure for TLS-terminated proxies."
        : "Session cookies are marked Secure automatically when served over TLS.",
    },
    {
      title: session.token_generated ? "Ephemeral token is active" : "Configured token is active",
      body: session.token_generated
        ? "A one-time token was generated at startup; copy it from terminal output if needed."
        : "Authentication is backed by PM2_GO_WEB_TOKEN or the --token flag.",
    },
    {
      title: session.dev_reload ? "Development reload is active" : "Embedded static assets active",
      body: session.dev_reload
        ? "Asset fingerprint polling is enabled for local UI development."
        : "Serving zero-dependency assets embedded inside the pm2-go binary.",
    },
  ];
  els.securityNotice.replaceChildren(
    ...items.map((entry) => {
      const item = document.createElement("div");
      item.className = "posture-item";
      const itemIcon = icon(postureIcon(entry.title), "posture-icon");
      const title = document.createElement("strong");
      title.textContent = entry.title;
      const body = document.createElement("p");
      body.className = "muted-line";
      body.textContent = entry.body;
      item.append(itemIcon, title, body);
      return item;
    }),
  );
}

/* ---------- Grafana-Grade Time-Series Canvas Engine ---------- */

function themeColors() {
  const styles = window.getComputedStyle(document.documentElement);
  return {
    cpu: styles.getPropertyValue("--series-cpu").trim() || "#5794f2",
    mem: styles.getPropertyValue("--series-mem").trim() || "#73bf69",
    grid: document.documentElement.getAttribute("data-theme") === "dark"
      ? "rgba(255, 255, 255, 0.065)"
      : "rgba(15, 23, 42, 0.08)",
    axis: document.documentElement.getAttribute("data-theme") === "dark"
      ? "rgba(216, 217, 218, 0.56)"
      : "rgba(20, 23, 28, 0.56)",
    crosshair: document.documentElement.getAttribute("data-theme") === "dark"
      ? "rgba(255, 120, 10, 0.65)"
      : "rgba(217, 93, 0, 0.65)",
  };
}

function seriesStats(points, key) {
  if (!points || points.length === 0) {
    return { last: 0, avg: 0, max: 0, count: 0 };
  }
  const vals = points.map((p) => Number(p[key] || 0));
  const last = vals[vals.length - 1];
  const max = Math.max(...vals);
  const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
  return { last, avg, max, count: vals.length };
}

function renderOverviewLegend(container, seriesLabel, swatchClass, stats, suffix) {
  if (!container) return;
  const decimals = suffix === "%" ? 1 : 1;
  container.replaceChildren();

  const left = document.createElement("span");
  left.className = "legend-series";
  const sw = document.createElement("span");
  sw.className = `series-swatch ${swatchClass}`;
  left.append(sw, label(seriesLabel));

  const right = document.createElement("span");
  right.className = "legend-stats";
  [
    ["Last", `${stats.last.toFixed(decimals)}${suffix}`],
    ["Avg", `${stats.avg.toFixed(decimals)}${suffix}`],
    ["Max", `${stats.max.toFixed(decimals)}${suffix}`],
  ].forEach(([name, val]) => {
    const item = document.createElement("span");
    item.append(document.createTextNode(name));
    const strong = document.createElement("strong");
    strong.textContent = val;
    item.append(strong);
    right.append(item);
  });

  container.append(left, right);
}

function renderCharts() {
  const colors = themeColors();

  // Overview cluster charts
  const clusterPoints = state.clusterHistory;
  const cpuStats = seriesStats(clusterPoints, "cpu");
  const memStats = seriesStats(clusterPoints, "memory_mb");

  if (els.overviewCPUMeta) {
    els.overviewCPUMeta.textContent = `${clusterPoints.length} pts · ${state.refreshIntervalMs / 1000}s`;
  }
  if (els.overviewMemMeta) {
    els.overviewMemMeta.textContent = `${clusterPoints.length} pts · ${state.refreshIntervalMs / 1000}s`;
  }
  renderOverviewLegend(els.overviewCPULegend, "cluster.cpu", "swatch-cpu", cpuStats, "%");
  renderOverviewLegend(els.overviewMemLegend, "cluster.rss", "swatch-mem", memStats, "MB");

  drawTimeSeries(document.querySelector("#overview-cpu-chart"), clusterPoints, "cpu", colors.cpu, "%", "Cluster CPU");
  drawTimeSeries(document.querySelector("#overview-memory-chart"), clusterPoints, "memory_mb", colors.mem, "MB", "Cluster Memory");

  // Inspector per-process charts
  const procPoints = activeProcessSeries();
  const procCPU = seriesStats(procPoints, "cpu");
  const procMem = seriesStats(procPoints, "memory_mb");
  if (els.metricCount) {
    els.metricCount.textContent = `${procPoints.length} pts (${state.timeRange === "1h" ? "1h" : "live"})`;
  }
  if (els.cpuChartStats) {
    els.cpuChartStats.textContent = `last ${procCPU.last.toFixed(1)}% · max ${procCPU.max.toFixed(1)}%`;
  }
  if (els.memoryChartStats) {
    els.memoryChartStats.textContent = `last ${procMem.last.toFixed(1)}MB · max ${procMem.max.toFixed(1)}MB`;
  }

  drawTimeSeries(document.querySelector("#cpu-chart"), procPoints, "cpu", colors.cpu, "%", "CPU");
  drawTimeSeries(document.querySelector("#memory-chart"), procPoints, "memory_mb", colors.mem, "MB", "Memory");
}

function clearCharts() {
  const colors = themeColors();
  drawTimeSeries(document.querySelector("#cpu-chart"), [], "cpu", colors.cpu, "%", "CPU");
  drawTimeSeries(document.querySelector("#memory-chart"), [], "memory_mb", colors.mem, "MB", "Memory");
}

function niceUpperBound(rawMax, isCPU) {
  if (isCPU) {
    if (rawMax <= 1) return 2;
    if (rawMax <= 5) return 5;
    if (rawMax <= 10) return 10;
    if (rawMax <= 25) return 25;
    if (rawMax <= 50) return 50;
    return Math.ceil(rawMax / 25) * 25;
  }
  if (rawMax <= 10) return 16;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const scaled = rawMax / magnitude;
  if (scaled <= 1.2) return 1.2 * magnitude;
  if (scaled <= 2) return 2 * magnitude;
  if (scaled <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

function drawTimeSeries(canvas, points, key, color, suffix, seriesName, hoverIndex = -1) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const context = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(120, rect.width);
  const height = Math.max(100, rect.height);
  canvas.width = Math.floor(width * ratio);
  canvas.height = Math.floor(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  const colors = themeColors();
  const pad = { left: 48, right: 12, top: 12, bottom: 22 };
  const plotW = Math.max(20, width - pad.left - pad.right);
  const plotH = Math.max(20, height - pad.top - pad.bottom);

  const values = points.map((point) => Number(point[key] || 0));
  const rawMax = values.length > 0 ? Math.max(...values) : 1;
  const upper = niceUpperBound(rawMax, key === "cpu");

  // Horizontal dashed gridlines + Y-axis labels
  const ticks = 4;
  context.font = "10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.textBaseline = "middle";
  context.textAlign = "right";

  for (let i = 0; i <= ticks; i += 1) {
    const frac = i / ticks;
    const y = pad.top + plotH * (1 - frac);
    const val = upper * frac;

    context.save();
    context.strokeStyle = colors.grid;
    context.lineWidth = 1;
    if (i > 0) context.setLineDash([2, 3]);
    context.beginPath();
    context.moveTo(pad.left, Math.round(y) + 0.5);
    context.lineTo(width - pad.right, Math.round(y) + 0.5);
    context.stroke();
    context.restore();

    context.fillStyle = colors.axis;
    const tickText = key === "cpu"
      ? `${val < 10 && val % 1 !== 0 ? val.toFixed(1) : Math.round(val)}%`
      : `${val >= 100 ? Math.round(val) : val.toFixed(0)}M`;
    context.fillText(tickText, pad.left - 6, y);
  }

  if (values.length === 0) {
    context.textAlign = "center";
    context.fillStyle = colors.axis;
    context.fillText("Collecting samples...", pad.left + plotW / 2, pad.top + plotH / 2);
    state.chartMeta.set(canvas.id, { points: [], coords: [], key, color, suffix, seriesName, pad, plotW, plotH });
    return;
  }

  // X-axis time labels
  context.textAlign = "center";
  context.textBaseline = "top";
  context.fillStyle = colors.axis;
  const xTickIndices = values.length <= 2
    ? [0, values.length - 1]
    : [0, Math.floor((values.length - 1) / 2), values.length - 1];
  const uniqueTicks = [...new Set(xTickIndices)];
  uniqueTicks.forEach((idx) => {
    const x = values.length === 1
      ? pad.left + plotW
      : pad.left + (idx / (values.length - 1)) * plotW;
    const labelText = shortTime(points[idx]?.timestamp);
    context.textAlign = idx === 0 ? "left" : (idx === values.length - 1 ? "right" : "center");
    context.fillText(labelText, x, pad.top + plotH + 6);
  });

  // Compute coordinates
  const coords = values.map((value, index) => {
    const x = values.length === 1
      ? pad.left + plotW
      : pad.left + (index / (values.length - 1)) * plotW;
    const clamped = Math.max(0, Math.min(upper, value));
    const y = pad.top + plotH - (clamped / upper) * plotH;
    return { x, y, value, timestamp: points[index]?.timestamp };
  });

  // Area fill
  context.beginPath();
  coords.forEach((pt, index) => {
    if (index === 0) context.moveTo(pt.x, pt.y);
    else context.lineTo(pt.x, pt.y);
  });
  context.lineTo(coords[coords.length - 1].x, pad.top + plotH);
  context.lineTo(coords[0].x, pad.top + plotH);
  context.closePath();
  const gradient = context.createLinearGradient(0, pad.top, 0, pad.top + plotH);
  gradient.addColorStop(0, hexToRgba(color, 0.24));
  gradient.addColorStop(1, hexToRgba(color, 0.01));
  context.fillStyle = gradient;
  context.fill();

  // Line stroke
  context.beginPath();
  coords.forEach((pt, index) => {
    if (index === 0) context.moveTo(pt.x, pt.y);
    else context.lineTo(pt.x, pt.y);
  });
  context.strokeStyle = color;
  context.lineWidth = 1.9;
  context.lineJoin = "round";
  context.stroke();

  // Active point dot (trailing or hovered)
  const activeIdx = hoverIndex >= 0 && hoverIndex < coords.length ? hoverIndex : coords.length - 1;
  const active = coords[activeIdx];

  if (hoverIndex >= 0 && hoverIndex < coords.length) {
    context.save();
    context.strokeStyle = colors.crosshair;
    context.lineWidth = 1;
    context.setLineDash([3, 3]);
    context.beginPath();
    context.moveTo(Math.round(active.x) + 0.5, pad.top);
    context.lineTo(Math.round(active.x) + 0.5, pad.top + plotH);
    context.stroke();
    context.restore();
  }

  context.beginPath();
  context.arc(active.x, active.y, hoverIndex >= 0 ? 4 : 3, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();

  state.chartMeta.set(canvas.id, { points, coords, key, color, suffix, seriesName, pad, plotW, plotH });
}

function bindChartHover(selector) {
  const canvas = document.querySelector(selector);
  if (!canvas) return;
  canvas.addEventListener("mousemove", (event) => {
    const meta = state.chartMeta.get(canvas.id);
    if (!meta || !meta.coords || meta.coords.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    let nearest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < meta.coords.length; i += 1) {
      const dist = Math.abs(meta.coords[i].x - mouseX);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = i;
      }
    }
    drawTimeSeries(canvas, meta.points, meta.key, meta.color, meta.suffix, meta.seriesName, nearest);
    showTooltip(event.clientX, event.clientY, meta.seriesName, meta.color, meta.coords[nearest], meta.suffix);
  });
  canvas.addEventListener("mouseleave", () => {
    const meta = state.chartMeta.get(canvas.id);
    if (meta && meta.points) {
      drawTimeSeries(canvas, meta.points, meta.key, meta.color, meta.suffix, meta.seriesName, -1);
    }
    hideTooltip();
  });
}

function showTooltip(clientX, clientY, seriesName, color, point, suffix) {
  if (!els.tooltip || !point) return;
  els.tooltip.replaceChildren();
  const timeEl = document.createElement("div");
  timeEl.className = "tooltip-time";
  timeEl.textContent = shortTime(point.timestamp);

  const row = document.createElement("div");
  row.className = "tooltip-row";
  const lbl = document.createElement("span");
  lbl.className = "tooltip-label";
  const dot = document.createElement("span");
  dot.className = "series-swatch";
  dot.style.background = color;
  lbl.append(dot, label(seriesName));

  const val = document.createElement("strong");
  val.textContent = `${point.value.toFixed(1)}${suffix}`;
  row.append(lbl, val);

  els.tooltip.append(timeEl, row);
  els.tooltip.hidden = false;

  const offset = 14;
  const maxX = window.innerWidth - els.tooltip.offsetWidth - 12;
  const maxY = window.innerHeight - els.tooltip.offsetHeight - 12;
  els.tooltip.style.left = `${Math.min(maxX, clientX + offset)}px`;
  els.tooltip.style.top = `${Math.min(maxY, clientY + offset)}px`;
}

function hideTooltip() {
  if (els.tooltip) els.tooltip.hidden = true;
}

/* ---------- Loki-Style Log Renderer ---------- */

function renderLogs() {
  const process = currentProcessDetail();
  if (!process) {
    els.logViewer.innerHTML = `<div class="log-empty">Select a process to stream logs.</div>`;
    if (els.logLineCount) els.logLineCount.textContent = "0 lines";
    if (!els.logsModal.hidden) els.modalLogViewer.innerHTML = els.logViewer.innerHTML;
    return;
  }
  const stream = state.logStream;
  const lines = state.logLines[stream] || [];
  const filtered = state.logQuery ? lines.filter((line) => line.toLowerCase().includes(state.logQuery)) : lines;
  if (els.logLineCount) {
    els.logLineCount.textContent = `${filtered.length} line${filtered.length === 1 ? "" : "s"}`;
  }
  const content = filtered.length
    ? filtered.map((line) => formatLogLine(line, state.logQuery)).join("")
    : `<div class="log-empty">No matching log lines.</div>`;

  const inlineWasBottom = isNearBottom(els.logViewer);
  els.logViewer.innerHTML = content;
  if (els.logAutoscroll.checked && inlineWasBottom) {
    els.logViewer.scrollTop = els.logViewer.scrollHeight;
  }

  if (!els.logsModal.hidden) {
    const modalWasBottom = isNearBottom(els.modalLogViewer);
    els.modalLogViewer.innerHTML = content;
    if (els.logAutoscroll.checked && modalWasBottom) {
      els.modalLogViewer.scrollTop = els.modalLogViewer.scrollHeight;
    }
  }
}

function resetLogs(render = true) {
  state.logOffsets = { out: 0, err: 0, both: 0 };
  state.logFileIds = { out: "", err: "", both: "" };
  state.logLines = { out: [], err: [], both: [] };
  state.logFallbackActive = false;
  if (render) renderLogs();
}

function isProcessId(id) {
  return Number.isInteger(id) && id >= 0;
}

function runAction(action, id = state.selectedId) {
  if (!isProcessId(id)) return;
  if (state.readOnly) {
    showToast("Dashboard is read-only.");
    return;
  }
  if (hasInFlightAction(id)) {
    showToast("Action already pending for this process.");
    return;
  }
  if (state.selectedId !== id) {
    state.selectedId = id;
    state.selectedProcess = null;
    state.metrics = [];
    state.detailRequestSeq += 1;
    state.logRequestSeq += 1;
    resetLogs(false);
  }
  const process = state.processes.find((item) => item.id === id) || currentProcessDetail();
  if (action === "delete" || action === "stop") {
    openConfirm(action, id, process);
    return;
  }
  performAction(action, id);
}

function openConfirm(action, id, process) {
  state.pendingAction = action;
  state.pendingProcessId = id;
  const name = process?.name || `process-${id}`;
  els.confirmTitle.textContent = `${actionLabel(action)} ${name}?`;
  els.confirmCopy.textContent = action === "delete"
    ? "This removes the process from pm2-go daemon management."
    : "This stops the live process until it is started again.";
  setIconLabel(els.confirmRun, action === "delete" ? "trash" : "square", actionLabel(action));
  els.confirmRun.classList.toggle("button-danger", action === "delete");
  els.confirmModal.hidden = false;
  document.body.classList.add("modal-open");
}

async function performAction(action = state.pendingAction, id = state.pendingProcessId ?? state.selectedId) {
  if (!action || !isProcessId(id)) return;
  if (hasInFlightAction(id)) return;
  const requestKey = actionRequestKey(action, id);
  state.inFlightActions.add(requestKey);
  updateReadOnlyState();
  try {
    await fetchJSON(`/api/processes/${id}/actions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken(),
      },
      body: JSON.stringify({ action }),
    });
    closeConfirm();
    resetLogs(false);
    showToast(`${actionLabel(action)} requested.`);
    await refreshAll();
    await loadEvents();
  } catch (error) {
    closeConfirm();
    setError(error.message);
    showToast(error.message);
  } finally {
    state.inFlightActions.delete(requestKey);
    updateReadOnlyState();
  }
}

function closeConfirm() {
  state.pendingAction = "";
  state.pendingProcessId = null;
  els.confirmModal.hidden = true;
  document.body.classList.remove("modal-open");
}

function openLogsModal() {
  const process = currentProcessDetail();
  if (!process) return;
  els.modalTitle.textContent = `${process.name || process.id} logs`;
  els.logsModal.hidden = false;
  document.body.classList.add("modal-open");
  renderLogs();
}

function closeLogsModal() {
  els.logsModal.hidden = true;
  document.body.classList.remove("modal-open");
}

function updateReadOnlyState() {
  const selectedActionPending = hasInFlightAction(state.selectedId);
  document.querySelectorAll("[data-action]").forEach((control) => {
    control.disabled = state.readOnly || selectedActionPending;
  });
  els.confirmRun.disabled = state.readOnly || hasInFlightAction(state.pendingProcessId);
}

function actionRequestKey(action, id) {
  return `${id}:${action}`;
}

function hasInFlightAction(id) {
  if (!isProcessId(id)) return false;
  const prefix = `${id}:`;
  for (const key of state.inFlightActions) {
    if (key.startsWith(prefix)) return true;
  }
  return false;
}

function setError(message) {
  els.error.textContent = message;
  els.error.hidden = !message;
}

async function fetchJSON(url, options = {}) {
  const response = await fetch(url, { credentials: "same-origin", ...options });
  if (response.status === 401) {
    window.location.href = "/login";
    throw new Error("authentication required");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `request failed with ${response.status}`);
  }
  return data;
}

function fillDefinitionList(list, entries) {
  list.replaceChildren(
    ...entries.flatMap(([key, value]) => {
      const dt = document.createElement("dt");
      dt.textContent = key;
      const dd = document.createElement("dd");
      dd.textContent = String(value);
      return [dt, dd];
    }),
  );
}

function policyTags(process) {
  const wrap = document.createElement("div");
  wrap.className = "policy-tags";
  const tags = [];
  if (process.auto_restart) tags.push(["rotate-cw", "auto", "good"]);
  if (process.health_configured) tags.push(["activity", "health", "good"]);
  if (process.watch) tags.push(["refresh-cw", "watch", "warn"]);
  if (process.cron_restart) tags.push(["history", "cron", "warn"]);
  if (process.max_memory_restart) tags.push(["database", "mem cap", "warn"]);
  if (tags.length === 0) tags.push(["square", "manual", ""]);

  tags.forEach(([iconName, text, tone]) => {
    const tag = document.createElement("span");
    tag.className = `policy-tag ${tone}`;
    tag.append(icon(iconName), label(text));
    wrap.append(tag);
  });
  return wrap;
}

function statusPill(status) {
  const pill = document.createElement("span");
  const normalized = normalizeStatus(status);
  pill.className = `status-pill status-${normalized}`;
  pill.append(icon(statusIcon(normalized)), label(normalized));
  return pill;
}

function replacePill(current, status) {
  if (!current) return;
  const pill = statusPill(status);
  pill.id = current.id;
  current.replaceWith(pill);
  if (pill.id === "detail-status") els.detailStatus = pill;
}

function textCell(text, className = "") {
  const cell = document.createElement("td");
  if (className) cell.className = className;
  cell.textContent = text;
  return cell;
}

function emptyText(text) {
  const item = document.createElement("span");
  item.className = "muted-line icon-label";
  item.append(icon("server"), label(text));
  return item;
}

function copySelectedConfig() {
  const process = currentProcessDetail();
  if (!process || !navigator.clipboard) return;
  navigator.clipboard.writeText(JSON.stringify(process, null, 2)).then(
    () => showToast("Process JSON copied."),
    () => showToast("Clipboard copy failed."),
  );
}

function copyVisibleLogs() {
  if (!navigator.clipboard) return;
  const stream = state.logStream;
  const lines = state.logLines[stream] || [];
  const filtered = state.logQuery ? lines.filter((line) => line.toLowerCase().includes(state.logQuery)) : lines;
  navigator.clipboard.writeText(filtered.join("\n")).then(
    () => showToast("Logs copied."),
    () => showToast("Clipboard copy failed."),
  );
}

function showToast(message) {
  window.clearTimeout(state.toastTimer);
  els.toast.textContent = message;
  els.toast.hidden = false;
  state.toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 2600);
}

function csrfToken() {
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("pm2_go_web_csrf="));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : "";
}

function commandText(process) {
  return [process.executable_path, ...(process.args || [])].filter(Boolean).join(" ");
}

function normalizeStatus(status) {
  return (status || "unknown").toLowerCase();
}

function processPriority(process) {
  const status = normalizeStatus(process.status);
  if (status === "unhealthy") return 0;
  if (status === "errored") return 1;
  if (status === "stopped") return 2;
  if (status === "unknown") return 3;
  return 4;
}

function processIcon(process) {
  const haystack = `${process.name || ""} ${process.executable_path || ""} ${(process.args || []).join(" ")}`.toLowerCase();
  if (haystack.includes("python") || haystack.includes(".py")) return icon("file-code", "process-glyph");
  if (haystack.includes("node") || haystack.includes("npm") || haystack.includes(".js")) return icon("terminal", "process-glyph");
  if (haystack.includes("go")) return icon("server", "process-glyph");
  if (haystack.includes("sh") || haystack.includes("bash") || haystack.includes("zsh")) return icon("terminal", "process-glyph");
  return icon("server", "process-glyph");
}

function statusIcon(status) {
  if (status === "online") return "check-circle";
  if (status === "unhealthy") return "alert-triangle";
  if (status === "stopped" || status === "errored") return "square";
  return "activity";
}

function postureIcon(title) {
  const value = title.toLowerCase();
  if (value.includes("locked") || value.includes("enabled")) return "shield";
  if (value.includes("binding")) return "server";
  if (value.includes("token")) return "key";
  if (value.includes("reload") || value.includes("embedded")) return "refresh-cw";
  return "settings";
}

function parsePercent(value) {
  const parsed = Number(String(value || "0").replace("%", "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseMemoryMB(value) {
  const raw = String(value || "0").trim().toUpperCase();
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) return 0;
  if (raw.endsWith("GB")) return parsed * 1024;
  if (raw.endsWith("KB")) return parsed / 1024;
  if (raw.endsWith("B") && !raw.endsWith("MB")) return parsed / (1024 * 1024);
  return parsed;
}

function formatMemory(value) {
  if (value >= 1024) return `${(value / 1024).toFixed(1)}GB`;
  return `${value.toFixed(1)}MB`;
}

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (!bytes) return "-";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)}GB`;
  if (mb >= 1) return `${mb.toFixed(1)}MB`;
  return `${bytes} bytes`;
}

function formatDurationMs(value) {
  const ms = Number(value || 0);
  if (!ms) return "-";
  if (ms >= 60000) return `${Math.round(ms / 60000)}m`;
  if (ms >= 1000) return `${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)}s`;
  return `${ms}ms`;
}

function formatDurationSeconds(value) {
  const seconds = Number(value || 0);
  if (!seconds) return "-";
  if (seconds >= 86400) return `${Math.round(seconds / 86400)}d`;
  if (seconds >= 3600) return `${Math.round(seconds / 3600)}h`;
  if (seconds >= 60) return `${Math.round(seconds / 60)}m`;
  return `${seconds}s`;
}

function formatTime(value) {
  if (!value) return "now";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString([], { hour12: false });
}

function shortTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour12: false });
}

function yesNo(value) {
  return value ? "yes" : "no";
}

function actionLabel(action) {
  return action.charAt(0).toUpperCase() + action.slice(1);
}

function escapeHTML(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function highlightQuery(escapedText, query) {
  if (!query) return escapedText;
  const safe = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return escapedText.replace(new RegExp(`(${safe})`, "gi"), `<mark class="log-mark">$1</mark>`);
}

function formatLogLine(line, query) {
  let badge = "";
  let body = line;
  let lineClass = "log-line-out";

  if (line.startsWith("[stdout] ")) {
    badge = `<span class="log-prefix log-stdout">out</span>`;
    body = line.slice(9);
  } else if (line.startsWith("[stderr] ")) {
    badge = `<span class="log-prefix log-stderr">err</span>`;
    body = line.slice(9);
    lineClass = "log-line-err";
  }

  const upper = body.toUpperCase();
  if (lineClass !== "log-line-err" && (upper.includes("WARN") || upper.includes("RETRY"))) {
    lineClass = "log-line-warn";
  } else if (upper.includes("ERROR") || upper.includes("FATAL") || upper.includes("PANIC")) {
    lineClass = "log-line-err";
  }

  const safeBody = highlightQuery(escapeHTML(body), query);
  return `<div class="log-line ${lineClass}">${badge}<span class="log-body">${safeBody}</span></div>`;
}

function isNearBottom(element) {
  return element.scrollHeight - element.scrollTop <= element.clientHeight + 40;
}

function hexToRgba(hex, alpha) {
  const normalized = hex.replace("#", "").trim();
  const value = normalized.length === 3
    ? normalized.split("").map((char) => char + char).join("")
    : normalized;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(87, 148, 242, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

async function bootstrap() {
  bindEvents();
  initTheme();
  switchView("overview");
  await loadSession();
  await refreshAll();
  restartRefreshTimer();
  window.setInterval(() => {
    if (state.logLive && isProcessId(state.selectedId)) loadLogs(false);
  }, 2000);
}

bootstrap().catch((error) => setError(error.message));

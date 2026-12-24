// Go Usage Pin: a pinned OpenCode Go limits bar (5h / weekly / monthly), with
// hide/restore and notifications whenever usage crosses a 10% threshold.

const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

const WINDOWS = [
  { key: "rolling", nameKey: "meter.rolling", shortKey: "meter.rolling.short", alertKey: "alert.limit.rolling" },
  { key: "weekly", nameKey: "meter.weekly", shortKey: "meter.weekly.short", alertKey: "alert.limit.weekly" },
  { key: "monthly", nameKey: "meter.monthly", shortKey: "meter.monthly.short", alertKey: "alert.limit.monthly" },
];

const REFRESH_SECONDS = 60;
const FAST_REFRESH_SECONDS = 30;
const HIDDEN_REFRESH_SECONDS = 300;
const REQUEST_TIMEOUT_S = 15;
const ALERT_CLAIM_TTL_MS = 7 * 86400 * 1000;
const MAX_ALERT_CLAIMS = 128;
const PROVIDER_RPC_ID = "goUsagePin";
const PROVIDER_RPC_METHOD = "getLimits";
// Exact official pages the user can open themselves. Provider responses never supply these URLs.
const OFFICIAL_LINKS = {
  openai: { url: "https://chatgpt.com/settings/usage", labelKey: "action.openaiUsage" },
  commandcode: { url: "https://commandcode.ai/docs/resources/usage-limits", labelKey: "action.commandCodeUsage" },
};

module.exports = plugin.defineWindow((ctx) => {
  const I18n = ctx.GetService("I18n");
  const Server = ctx.GetService("Server");
  const Composer = ctx.GetService("Composer");
  const Store = ctx.GetService("Store");
  const Toast = ctx.GetService("Toast");
  const Notifications = ctx.GetService("Notifications");
  const Dialog = ctx.GetService("Dialog");
  const Commands = ctx.GetService("Commands");
  const Theme = ctx.GetService("Theme");
  const App = ctx.GetService("App");
  const System = ctx.GetService("System");

  const visible = Store.Value("visible", true);
  const alertsEnabled = Store.Value("alertsEnabled", true);
  const alerts = Store.Value("alerts", {});
  const selectedProvider = Store.Value("selectedProvider", "opencode-go");
  // Shared across windows: an event id is claimed once, so only one window fires
  // its Toast and system notification (the system id also deduplicates itself).
  const alertClaims = Store.Value("alertClaims", {});
  const changed = ctx.CreateSignal();

  const state = {
    info: null,
    signedOut: false,
    error: "",
    loading: false,
    updatedAt: 0,
    providers: [],
    providersUpdatedAt: 0,
    providersError: "",
  };

  let inFlight = false;
  let pendingManual = false;
  let pollHandle = null;
  let disposed = false;
  let consecutiveErrors = 0;
  let windowShown = true;

  // ---------- helpers ----------

  function now() {
    return System.Now();
  }

  function money(value) {
    const n = Number(value) || 0;
    const s = Math.abs(n - Math.round(n)) < 0.005 ? String(Math.round(n)) : n.toFixed(2);
    return "$" + s;
  }

  function percentText(value) {
    return Math.floor(Number(value) || 0) + "%";
  }

  function percentLeftText(value) {
    const left = Math.max(0, Math.min(100, Number(value) || 0));
    return Math.ceil(left) + "%";
  }

  function clampPercent(value) {
    return Math.max(0, Math.min(100, Number(value) || 0));
  }

  // A zero limit has no defined percentage: return null instead of pretending 0%.
  function budgetPercent(budget) {
    if (!budget || typeof budget.limit !== "number" || !Number.isFinite(budget.limit) || budget.limit <= 0) return null;
    const spent = Number(budget.spent);
    if (!Number.isFinite(spent)) return null;
    return (spent / budget.limit) * 100;
  }

  function durationText(ms) {
    const mins = Math.max(1, Math.floor(ms / 60000));
    if (mins >= 1440) {
      return I18n.T("time.daysHours", { days: Math.floor(mins / 1440), hours: Math.floor((mins % 1440) / 60) });
    }
    if (mins >= 60) {
      return I18n.T("time.hoursMinutes", { hours: Math.floor(mins / 60), minutes: mins % 60 });
    }
    return I18n.T("time.minutes", { minutes: mins });
  }

  // "через 2 ч 5 мин" / "меньше чем через минуту" / "уже скоро"
  function untilText(ms) {
    if (!(ms > 0)) return I18n.T("time.due");
    if (ms < 60000) return I18n.T("time.underMinute");
    return I18n.T("time.in", { duration: durationText(ms) });
  }

  function isAllowedConsoleUrl(value) {
    if (typeof value !== "string") return false;
    const raw = value.trim();
    if (!/^https:\/\//i.test(raw)) return false;
    let url;
    try {
      url = new URL(raw);
    } catch {
      return false;
    }
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return host === "opencode.ai" || host.endsWith(".opencode.ai");
  }

  function meterTone(m) {
    if (!m) return "neutral";
    if (m.limited || m.percent >= 100) return "danger";
    if (m.percent >= 80) return "warning";
    return "accent";
  }

  function meterInk(m) {
    return m && (m.limited || m.percent >= 100) ? "status-danger" : "text-chrome";
  }

  function triggerChange() {
    if (!disposed) changed.Fire();
  }

  // ---------- fetching ----------

  function pickDirectory() {
    try {
      const dir = Composer.Directory();
      return typeof dir === "string" && dir ? dir : null;
    } catch {
      return null;
    }
  }

  function usagePath() {
    const dir = pickDirectory();
    return dir
      ? "/api/experimental/usage/limits?location%5Bdirectory%5D=" + Server.EncodeUri(dir)
      : "/api/experimental/usage/limits";
  }

  function parseMeter(m) {
    if (!m || typeof m !== "object") return null;
    if (typeof m.percent !== "number" || !Number.isFinite(m.percent)) return null;
    if (m.percent < 0 || m.percent > 100) return null;
    if (typeof m.resetsAt !== "number" || !Number.isFinite(m.resetsAt) || m.resetsAt <= 0) return null;
    return {
      percent: m.percent,
      limited: m.limited === true,
      resetsAt: Math.floor(m.resetsAt),
    };
  }

  // RPC meters may omit resetsAt (for example CommandCode's derived monthly window).
  function parseRpcMeter(m) {
    if (!m || typeof m !== "object") return null;
    if (typeof m.percent !== "number" || !Number.isFinite(m.percent)) return null;
    if (m.percent < 0 || m.percent > 100) return null;
    const resetsAt =
      typeof m.resetsAt === "number" && Number.isFinite(m.resetsAt) && m.resetsAt > 0
        ? Math.floor(m.resetsAt)
        : null;
    return {
      percent: m.percent,
      limited: m.limited === true,
      resetsAt,
    };
  }

  function parseRpcMeters(raw) {
    if (!raw || typeof raw !== "object") return null;
    const meters = {};
    for (const w of WINDOWS) {
      if (raw[w.key] == null) continue;
      const m = parseRpcMeter(raw[w.key]);
      if (!m) return null;
      meters[w.key] = m;
    }
    return Object.keys(meters).length > 0 ? meters : null;
  }

  function unwrapRpc(json) {
    if (!json || typeof json !== "object") return undefined;
    if (Object.prototype.hasOwnProperty.call(json, "output")) return json.output;
    if (json.data && typeof json.data === "object" && Object.prototype.hasOwnProperty.call(json.data, "output")) {
      return json.data.output;
    }
    return json;
  }

  function parseServerLimits(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.providers)) return null;
    const providers = [];
    for (const item of raw.providers) {
      if (!item || typeof item !== "object") continue;
      if (typeof item.id !== "string" || !/^[a-z0-9_-]{1,64}$/i.test(item.id)) continue;
      if (typeof item.status !== "string") continue;
      if (!["ok", "error", "unavailable", "missing"].includes(item.status)) continue;
      const id = item.id;
      const label =
        typeof item.label === "string" && item.label.trim() ? item.label.trim().slice(0, 64) : id;
      if (item.status === "ok") {
        const meters = parseRpcMeters(item.meters);
        if (!meters) continue;
        providers.push({ id, label, status: "ok", meters, stale: false, error: "" });
      } else if (item.status === "error") {
        const error =
          typeof item.error === "string" && item.error ? item.error.slice(0, 160) : I18n.T("status.error");
        providers.push({ id, label, status: "error", meters: null, stale: false, error });
      } else if (item.status === "unavailable") {
        const reason =
          typeof item.error === "string" && item.error ? item.error.slice(0, 160) : "no_official_usage_api";
        providers.push({ id, label, status: "unavailable", meters: null, stale: false, error: reason });
      } else {
        providers.push({ id, label, status: item.status, meters: null, stale: false, error: "" });
      }
    }
    return { providers };
  }

  // Keep the last good data of a provider if a later refresh fails, but drop it
  // when the connection is gone or does not report subscription limits.
  function mergeServerProviders(prev, next) {
    const prevById = new Map();
    for (const p of prev || []) {
      if (p && p.id && p.meters) prevById.set(p.id, p);
    }
    const out = [];
    const seen = new Set();
    for (const p of next || []) {
      if (!p || seen.has(p.id)) continue;
      seen.add(p.id);
      if (p.status === "ok" && p.meters) {
        out.push({ id: p.id, label: p.label, status: "ok", meters: p.meters, stale: false, error: "" });
      } else if (p.status === "error") {
        const old = prevById.get(p.id);
        if (old) {
          out.push({
            id: p.id,
            label: p.label || old.label,
            status: "error",
            meters: old.meters,
            stale: true,
            error: p.error || I18n.T("status.error"),
          });
        }
      } else if (p.status === "unavailable") {
        out.push({
          id: p.id,
          label: p.label,
          status: "unavailable",
          meters: null,
          stale: false,
          error: p.error || "no_official_usage_api",
        });
      }
    }
    return out;
  }

  function parseInfo(raw) {
    if (!raw || typeof raw !== "object") return null;
    const v = raw.workspace == null && raw.data && typeof raw.data === "object" ? raw.data : raw;
    const w = v.workspace;
    if (!w || typeof w !== "object") return null;

    let go = null;
    if (v.go != null) {
      if (typeof v.go !== "object") return null;
      const rolling = parseMeter(v.go.rolling);
      const weekly = parseMeter(v.go.weekly);
      const monthly = parseMeter(v.go.monthly);
      // A present but malformed "go" section is a broken payload, not "no Go plan".
      if (!rolling || !weekly || !monthly) return null;
      go = { rolling, weekly, monthly };
    }

    const budgets = [];
    if (Array.isArray(v.budgets)) {
      for (const b of v.budgets) {
        if (!b || typeof b !== "object") continue;
        if (typeof b.limit !== "number" || !Number.isFinite(b.limit) || b.limit < 0) continue;
        if (typeof b.spent !== "number" || !Number.isFinite(b.spent) || b.spent < 0) continue;
        if (typeof b.resetsAt !== "number" || !Number.isFinite(b.resetsAt) || b.resetsAt <= 0) continue;
        budgets.push({
          limit: b.limit,
          spent: b.spent,
          resetsAt: Math.floor(b.resetsAt),
          picked: b.picked === true,
          shared: b.shared === true,
        });
      }
    }

    const rawUrl = typeof w.usageURL === "string" ? w.usageURL : typeof w.usageUrl === "string" ? w.usageUrl : "";
    const name = typeof w.name === "string" ? w.name : "";
    const workspaceId = typeof w.id === "string" && w.id ? w.id : name || "default";

    return {
      workspace: {
        id: workspaceId,
        name,
        usageUrl: isAllowedConsoleUrl(rawUrl) ? rawUrl.trim() : "",
      },
      go,
      budgets,
    };
  }

  function primaryBudget(info) {
    if (!info || !Array.isArray(info.budgets) || info.budgets.length === 0) return null;
    return info.budgets.find((b) => b.picked) || info.budgets[0];
  }

  function isSignedOutResponse(res) {
    if (!res || !res.ok) return false;
    const text = typeof res.text === "string" ? res.text.trim() : "";
    if (text === "null") return true;
    if (res.json && typeof res.json === "object" && res.json.workspace == null && res.json.data == null) {
      return /"data"\s*:\s*null/.test(text);
    }
    return false;
  }

  function fetchServerProviders(manual) {
    if (typeof Server.RpcAsync !== "function") return Promise.resolve();
    return (async () => {
      try {
        if (typeof Server.IsLive === "function" && !Server.IsLive()) {
          state.providersError = I18n.T("error.offline");
          return;
        }
        const res = await Server.RpcAsync(
          PROVIDER_RPC_ID,
          PROVIDER_RPC_METHOD,
          { refresh: manual === true },
          { timeout: REQUEST_TIMEOUT_S },
        );
        if (disposed) return;
        if (!res || !res.ok) {
          state.providersError =
            res && typeof res.error === "string" && res.error ? res.error : I18n.T("error.request");
          return;
        }
        const parsed = parseServerLimits(unwrapRpc(res.json));
        if (!parsed) {
          state.providersError = I18n.T("error.parse");
          return;
        }
        state.providers = mergeServerProviders(state.providers, parsed.providers);
        state.providersUpdatedAt = now();
        state.providersError = "";
      } catch (e) {
        if (disposed) return;
        state.providersError = e && e.message ? String(e.message) : I18n.T("error.request");
      }
    })();
  }

  function fetchUsage(manual) {
    if (disposed) return;
    if (manual) {
      state.loading = true;
      triggerChange();
    }
    if (inFlight) {
      if (manual) pendingManual = true;
      return;
    }
    inFlight = true;
    task.spawn(async () => {
      let nextInfo = null;
      let nextSignedOut = false;
      let nextError = "";
      let ok = false;
      let stamp = 0;
      const providersPromise = fetchServerProviders(manual);

      try {
        if (!Server.IsLive()) {
          nextError = I18n.T("error.offline");
        } else {
          const res = await Server.RequestAsync("GET", usagePath(), null, { timeout: REQUEST_TIMEOUT_S });
          if (res && res.ok) {
            if (isSignedOutResponse(res)) {
              nextSignedOut = true;
            } else {
              const parsed = parseInfo(res.json);
              if (parsed) {
                nextInfo = parsed;
                ok = true;
                stamp = now();
              } else {
                nextError = I18n.T("error.parse");
              }
            }
          } else {
            nextError = res && typeof res.error === "string" && res.error ? res.error : I18n.T("error.request");
          }
        }
      } catch (e) {
        nextError = e && e.message ? String(e.message) : I18n.T("error.request");
      }

      await providersPromise;
      inFlight = false;
      if (disposed) return;

      state.loading = false;
      if (ok) {
        consecutiveErrors = 0;
        state.info = nextInfo;
        state.signedOut = false;
        state.error = "";
        state.updatedAt = stamp;
        processAlerts(nextInfo);
      } else if (nextSignedOut) {
        consecutiveErrors = 0;
        state.info = null;
        state.signedOut = true;
        state.error = "";
      } else {
        consecutiveErrors = Math.min(consecutiveErrors + 1, 8);
        state.error = nextError || I18n.T("error.request");
      }

      if (disposed) return;

      if (pendingManual) {
        pendingManual = false;
        fetchUsage(true);
        return;
      }
      triggerChange();
      schedulePoll();
    });
  }

  function pollDelaySeconds() {
    if (!windowShown) return HIDDEN_REFRESH_SECONDS;
    if (consecutiveErrors > 0) {
      const backoff = REFRESH_SECONDS * Math.pow(2, Math.min(consecutiveErrors, 3));
      return Math.min(HIDDEN_REFRESH_SECONDS, backoff);
    }
    for (const provider of providerList()) {
      if (!provider.meters) continue;
      let top = 0;
      let limited = false;
      for (const w of WINDOWS) {
        const m = provider.meters[w.key];
        if (!m) continue;
        top = Math.max(top, m.percent);
        if (m.limited) limited = true;
      }
      if (top >= 90 || limited) return FAST_REFRESH_SECONDS;
    }
    return REFRESH_SECONDS;
  }

  function schedulePoll() {
    if (disposed) return;
    if (pollHandle != null) {
      try {
        task.cancel(pollHandle);
      } catch {
        // already settled
      }
      pollHandle = null;
    }
    const delay = pollDelaySeconds();
    pollHandle = task.delay(delay, () => {
      pollHandle = null;
      if (disposed) return;
      fetchUsage(false);
    });
  }

  // ---------- 10% threshold alerts ----------

  function thresholdStep(percent) {
    const p = Number(percent) || 0;
    if (p < 10) return 0;
    return Math.min(100, Math.floor(p / 10) * 10);
  }

  function claimAlert(eventId) {
    const nowMs = now();
    const raw = alertClaims.Get();
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const claims = {};
    for (const key of Object.keys(source)) {
      const at = source[key];
      if (typeof at === "number" && Number.isFinite(at) && at > nowMs - ALERT_CLAIM_TTL_MS) claims[key] = at;
    }
    if (Object.prototype.hasOwnProperty.call(claims, eventId)) return false;
    claims[eventId] = nowMs;
    const keys = Object.keys(claims);
    if (keys.length > MAX_ALERT_CLAIMS) {
      keys.sort((a, b) => claims[a] - claims[b]);
      for (const drop of keys.slice(0, keys.length - MAX_ALERT_CLAIMS)) delete claims[drop];
    }
    alertClaims.Set(claims);
    return true;
  }

  function fireAlert(w, ev) {
    if (disposed) return;
    const eventId =
      "go-usage-pin:" + (ev.workspaceId || "default") + ":" + w.key + ":" + ev.step + ":" + ev.resetsAt;
    if (!claimAlert(eventId)) return;
    const percent = percentText(ev.percent);
    const limitName = I18n.T(w.alertKey);
    const resetText = I18n.T("alert.reset", { when: untilText(ev.resetsAt - now()) });
    const exhausted = ev.exhausted === true || (ev.limited && ev.step >= 100);

    let title;
    let body;
    if (exhausted) {
      title = I18n.T("alert.titleExhausted", { limit: limitName });
      body = I18n.T("alert.body", { percent, reason: I18n.T("alert.exhausted"), reset: resetText });
    } else {
      title = I18n.T("alert.title", { limit: limitName, percent });
      const thresholds = [];
      for (let s = ev.prev + 10; s <= ev.step; s += 10) thresholds.push(String(s));
      const reason =
        thresholds.length === 1
          ? I18n.T("alert.thresholdOne", { threshold: thresholds[0] })
          : I18n.T("alert.thresholdMany", { thresholds: thresholds.join(", ") });
      body = I18n.T("alert.body", { percent, reason, reset: resetText });
    }

    try {
      Toast.Show({
        title,
        description: body,
        variant: "default",
        icon: exhausted ? "warning" : "info",
        duration: 10,
        actions: [{ label: I18n.T("action.details"), run: () => openUsage() }],
      });
    } catch {
      // toast is best-effort
    }

    try {
      Notifications.Notify({
        id: eventId,
        title,
        body,
        sound: true,
        onClick: () => openUsage(),
      });
    } catch {
      // system notifications follow user settings and may be unavailable
    }
  }

  function processAlerts(info) {
    if (disposed || !info || !info.go) return;
    const workspaceId = info.workspace.id || "default";
    const current = alerts.Get();
    const currentObj = current && typeof current === "object" && !Array.isArray(current) ? current : null;
    const workspaces = {};
    if (
      currentObj &&
      currentObj.workspaces &&
      typeof currentObj.workspaces === "object" &&
      !Array.isArray(currentObj.workspaces)
    ) {
      for (const key of Object.keys(currentObj.workspaces)) {
        const value = currentObj.workspaces[key];
        if (value && typeof value === "object" && !Array.isArray(value)) workspaces[key] = value;
      }
    } else if (
      currentObj &&
      typeof currentObj.workspaceId === "string" &&
      currentObj.windows &&
      typeof currentObj.windows === "object" &&
      !Array.isArray(currentObj.windows)
    ) {
      // Migrate the legacy single-workspace record into the per-workspace map.
      workspaces["w:" + currentObj.workspaceId] = currentObj.windows;
    }
    const mapKey = "w:" + workspaceId;
    const hadWorkspace = Object.prototype.hasOwnProperty.call(workspaces, mapKey);
    const storedMap =
      currentObj && currentObj.workspaces && typeof currentObj.workspaces === "object" && !Array.isArray(currentObj.workspaces);
    let dirty = !(storedMap && currentObj.workspaceId === workspaceId && hadWorkspace);
    const base = hadWorkspace ? workspaces[mapKey] : {};
    const windows = {};
    const enabled = alertsEnabled.Get() !== false;
    const pending = [];

    for (const w of WINDOWS) {
      const m = info.go[w.key];
      if (!m) continue;
      const step = thresholdStep(m.percent);
      const rec = base[w.key];
      const evBase = {
        step,
        percent: m.percent,
        limited: m.limited,
        resetsAt: m.resetsAt,
        workspaceId,
      };

      if (
        !rec ||
        typeof rec !== "object" ||
        typeof rec.step !== "number" ||
        typeof rec.reset !== "number" ||
        typeof rec.lastPercent !== "number"
      ) {
        // First run for this workspace/window: remember the current step, but still
        // report a limit the server already marks as exhausted.
        windows[w.key] = { step, reset: m.resetsAt, lastPercent: m.percent, limited: m.limited };
        dirty = true;
        if (m.limited) pending.push({ w, ev: { ...evBase, prev: step, exhausted: true } });
        continue;
      }

      const wasLimited = rec.limited === true;
      const newlyLimited = m.limited && !wasLimited;
      const resetChanged = rec.reset !== m.resetsAt;
      const dropped = m.percent < rec.lastPercent || step < rec.step;

      // Weekly and monthly windows have fixed reset boundaries: a moved resetsAt
      // starts a new period, so rebaseline silently even if usage is already higher.
      // The rolling window can shift resetsAt as jitter while usage keeps growing, so
      // there only a moved reset together with falling usage is a new cycle.
      const newPeriod = resetChanged && (w.key !== "rolling" || dropped);
      if (newPeriod) {
        windows[w.key] = { step, reset: m.resetsAt, lastPercent: m.percent, limited: m.limited };
        dirty = true;
        if (newlyLimited) pending.push({ w, ev: { ...evBase, prev: rec.step, exhausted: true } });
        continue;
      }

      // Becoming limited is one alert regardless of percent or a simultaneous threshold
      // crossing; it replaces the threshold alert for this update so nothing duplicates.
      if (newlyLimited) {
        windows[w.key] = { step, reset: m.resetsAt, lastPercent: m.percent, limited: true };
        dirty = true;
        pending.push({ w, ev: { ...evBase, prev: rec.step, exhausted: true } });
        continue;
      }

      // Threshold alerts only while the server has not marked the limit as reached.
      if (!m.limited && step > rec.step) {
        windows[w.key] = { step, reset: m.resetsAt, lastPercent: m.percent, limited: false };
        dirty = true;
        pending.push({ w, ev: { ...evBase, prev: rec.step, exhausted: false } });
        continue;
      }

      // No alert: keep the high-water step within the cycle (so noise or recovery does
      // not re-alert the same threshold), follow metric changes and reset jitter.
      const keepStep = Math.max(rec.step, step);
      const nextRecord = {
        step: keepStep,
        reset: m.resetsAt,
        lastPercent: m.percent,
        limited: m.limited,
      };
      if (
        nextRecord.step !== rec.step ||
        nextRecord.reset !== rec.reset ||
        nextRecord.lastPercent !== rec.lastPercent ||
        nextRecord.limited !== wasLimited
      ) {
        windows[w.key] = nextRecord;
        dirty = true;
      } else {
        windows[w.key] = rec;
      }
    }

    if (dirty) {
      workspaces[mapKey] = windows;
      alerts.Set({ workspaceId, windows, workspaces });
    }
    if (enabled) {
      for (const item of pending) fireAlert(item.w, item.ev);
    }
  }

  function resetLine(m) {
    if (typeof m.resetsAt !== "number" || !Number.isFinite(m.resetsAt) || m.resetsAt <= 0) {
      return I18n.T("tip.noReset");
    }
    return I18n.T("tip.reset", {
      at: I18n.Date(m.resetsAt, "dateTime"),
      when: untilText(m.resetsAt - now()),
    });
  }

  // ---------- provider list and selection ----------

  function goProvider() {
    const info = state.info;
    if (!info || !info.go) return null;
    return {
      id: "opencode-go",
      kind: "go",
      label: "OpenCode Go",
      status: "ok",
      stale: false,
      error: "",
      meters: info.go,
      budgets: info.budgets,
      workspace: info.workspace,
    };
  }

  function goPlaceholder() {
    return {
      id: "opencode-go",
      kind: "go",
      label: "OpenCode Go",
      status: state.signedOut ? "signed-out" : state.error ? "error" : "loading",
      stale: false,
      error: state.error || "",
      meters: null,
      budgets: [],
      workspace: null,
    };
  }

  function providerList() {
    const list = [];
    const go = goProvider();
    if (go) list.push(go);
    for (const p of state.providers) {
      if (!p) continue;
      if (p.meters) {
        list.push({
          id: p.id,
          kind: "server",
          label: p.label || p.id,
          status: "ok",
          stale: p.stale === true,
          error: p.error || "",
          meters: p.meters,
          budgets: [],
          workspace: null,
        });
      } else if (p.status === "unavailable") {
        list.push({
          id: p.id,
          kind: "server",
          label: p.label || p.id,
          status: "unavailable",
          stale: false,
          error: p.error || "no_official_usage_api",
          meters: null,
          budgets: [],
          workspace: null,
        });
      }
    }
    if (list.length === 0) list.push(goPlaceholder());
    return list;
  }

  function activeProvider() {
    const providers = providerList();
    const wanted = selectedProvider.Get();
    return providers.find((p) => p.id === wanted) || providers[0];
  }

  // ---------- actions ----------

  function openUsage() {
    fetchUsage(true);
    let opened = false;
    const active = activeProvider();
    if (active && active.kind === "go") {
      try {
        opened = Commands.Run("usage.view") === true;
      } catch {
        opened = false;
      }
    }
    if (!opened) Dialog.Open("details");
  }

  function toggleVisible() {
    visible.Set(!visible.Get());
    triggerChange();
  }

  function restoreBar() {
    if (!visible.Get()) visible.Set(true);
    if (!state.info && !state.loading) fetchUsage(false);
    triggerChange();
  }

  // ---------- rendering ----------

  function uiVersion() {
    const theme = Theme.Current();
    return (
      changed.Version() +
      ":" +
      visible.Version() +
      ":" +
      alertsEnabled.Version() +
      ":" +
      selectedProvider.Version() +
      ":" +
      theme.id +
      ":" +
      theme.scheme +
      ":" +
      I18n.Locale().id
    );
  }

  function meterTooltipContent(w, m) {
    return ui.col({ gap: 2, maxW: 300 }, [
      ui.text(I18n.T(w.nameKey), { size: 12, weight: "semibold", color: "text-strong" }),
      ui.text(I18n.T("tip.used", { percent: percentText(m.percent), left: percentLeftText(100 - m.percent) }), {
        size: 12,
        color: "text-base",
      }),
      ui.text(resetLine(m), {
        size: 12,
        color: "text-weak",
      }),
      ui.text(m.limited ? I18n.T("tip.limited") : I18n.T("tip.click"), {
        size: 11,
        color: m.limited ? "status-danger" : "text-weaker",
      }),
    ]);
  }

  function meterNode(view, w, m) {
    const tone = meterTone(m);
    const trigger = ui.row(
      {
        key: "meter-" + w.key,
        h: 24,
        px: 6,
        gap: 6,
        align: "center",
        radius: 4,
        hover: "surface-hover",
        hoverTransition: "instant",
        cursor: "pointer",
        onPress: view.Handler(() => openUsage()),
      },
      [
        ui.text(I18n.T(w.shortKey), { size: 12, color: "text-muted", noWrap: true }),
        ui.text(percentText(m.percent), {
          size: 12,
          weight: "semibold",
          color: meterInk(m),
          tabular: true,
          noWrap: true,
        }),
        ui.progressBar({
          value: clampPercent(m.percent),
          max: 100,
          tone,
          height: 4,
          w: 64,
          label: I18n.T(w.nameKey),
        }),
      ],
    );
    return ui.tooltip({ side: "bottom", align: "start", gap: 6 }, [trigger, meterTooltipContent(w, m)]);
  }

  function budgetNode(view, budget) {
    const percent = budgetPercent(budget);
    const known = percent != null;
    const left = Math.max(0, budget.limit - budget.spent);
    const tone = !known ? "neutral" : percent >= 100 ? "danger" : percent >= 80 ? "warning" : "accent";
    const trigger = ui.row(
      {
        key: "budget",
        h: 24,
        px: 6,
        gap: 6,
        align: "center",
        radius: 4,
        hover: "surface-hover",
        hoverTransition: "instant",
        cursor: "pointer",
        onPress: view.Handler(() => openUsage()),
      },
      [
        ui.text(I18n.T("meter.budget"), { size: 12, color: "text-muted", noWrap: true }),
        ui.text(money(budget.spent) + " / " + money(budget.limit), {
          size: 12,
          weight: "semibold",
          color: "text-chrome",
          tabular: true,
          noWrap: true,
        }),
        known
          ? ui.progressBar({
              value: clampPercent(percent),
              max: 100,
              tone,
              height: 4,
              w: 48,
              label: I18n.T("meter.budget"),
            })
          : ui.text("—", {
              size: 12,
              weight: "semibold",
              color: "text-faint",
              tabular: true,
              noWrap: true,
            }),
      ],
    );
    const tip = ui.col({ gap: 2, maxW: 300 }, [
      ui.text(I18n.T("meter.budget"), { size: 12, weight: "semibold", color: "text-strong" }),
      ui.text(
        known
          ? I18n.T("tip.budget", { spent: money(budget.spent), limit: money(budget.limit), left: money(left) })
          : I18n.T("tip.budgetZero", { spent: money(budget.spent) }),
        {
          size: 12,
          color: "text-base",
        },
      ),
      ui.text(
        I18n.T("tip.reset", {
          at: I18n.Date(budget.resetsAt, "dateTime"),
          when: untilText(budget.resetsAt - now()),
        }),
        { size: 12, color: "text-weak" },
      ),
      ui.text(I18n.T("tip.click"), { size: 11, color: "text-weaker" }),
    ]);
    return ui.tooltip({ side: "bottom", align: "start", gap: 6 }, [trigger, tip]);
  }

  function providerSwitcher(view, providers, active, key) {
    return ui.tabs({
      key,
      items: providers.map((p) => ({ id: p.id, label: p.label })),
      value: active ? active.id : "",
      variant: "pill",
      size: "small",
      onChange: view.Handler((ev) => {
        const id = ev && typeof ev.value === "string" ? ev.value : "";
        if (!id) return;
        selectedProvider.Set(id);
        triggerChange();
      }),
    });
  }

  function renderBar(view) {
    if (!visible.Get()) return null;

    const providers = providerList();
    const active = activeProvider();
    const multi = providers.length > 1;
    const signature = providers
      .map((p) => p.id + ":" + p.label + ":" + (p.stale ? "s" : "o"))
      .concat([(active && active.id) || "", (active && active.error) || ""])
      .join("|");
    const version = uiVersion() + ":" + (state.loading ? "1" : "0") + ":" + signature;

    return view.Memo("go-usage-pin:bar", version, () => {
      const items = [];

      if (multi) {
        items.push(providerSwitcher(view, providers, active, "go-usage-pin:bar-providers"));
      } else {
        const brand = ui.row(
          {
            key: "brand",
            h: 24,
            px: 4,
            gap: 6,
            align: "center",
            radius: 4,
            hover: "surface-hover",
            hoverTransition: "instant",
            cursor: "pointer",
            onPress: view.Handler(() => openUsage()),
          },
          [
            ui.icon("clock", { size: 14, color: "icon-weak" }),
            ui.text(active ? active.label : "OpenCode Go", {
              size: 12,
              weight: "semibold",
              color: "text-chrome",
              noWrap: true,
            }),
          ],
        );
        items.push(brand);
      }

      if (active && active.meters) {
        for (const w of WINDOWS) {
          const m = active.meters[w.key];
          if (m) items.push(meterNode(view, w, m));
        }
        const budget = active.kind === "go" ? primaryBudget(active) : null;
        if (budget) items.push(budgetNode(view, budget));
      } else if (active && active.kind === "go" && state.signedOut) {
        items.push(ui.text(I18n.T("status.signedOut"), { size: 12, color: "text-muted", noWrap: true, truncate: true, shrink: true, minW: 0 }));
      } else if (active && active.kind === "go" && state.error) {
        items.push(ui.text(I18n.T("status.error"), { size: 12, color: "status-danger", noWrap: true, truncate: true, shrink: true, minW: 0 }));
      } else if (active && active.status === "unavailable") {
        items.push(
          ui.row(
            {
              key: "unavailable-status",
              h: 24,
              px: 6,
              gap: 6,
              align: "center",
              radius: 4,
              hover: "surface-hover",
              hoverTransition: "instant",
              cursor: "pointer",
              onPress: view.Handler(() => openUsage()),
            },
            [
              ui.text(I18n.T("status.noOfficialApi"), {
                size: 12,
                color: "text-muted",
                noWrap: true,
              }),
            ],
          ),
        );
      } else {
        items.push(ui.text(I18n.T("status.loading"), { size: 12, color: "text-muted", noWrap: true }));
      }

      items.push(ui.spacer({ grow: 1 }));

      if (active && active.kind === "go" && state.info && !state.info.go) {
        items.push(ui.text(I18n.T("status.partial"), { size: 12, color: "text-muted", noWrap: true }));
      }

      let updatedAt = 0;
      let hasError = false;
      if (active && active.kind === "go") {
        updatedAt = state.updatedAt;
        hasError = !!state.error;
      } else if (active && active.meters) {
        updatedAt = state.providersUpdatedAt;
        hasError = active.stale === true || !!state.providersError;
      }

      if (state.loading) {
        items.push(ui.text(I18n.T("status.refreshing"), { size: 11, color: "text-faint", noWrap: true }));
      } else if (updatedAt > 0) {
        const key = hasError ? "status.stale" : "status.updated";
        items.push(
          ui.text(I18n.T(key, { time: I18n.Date(updatedAt, "time") }), {
            size: 11,
            color: hasError ? "status-danger" : "text-faint",
            noWrap: true,
          }),
        );
      }

      items.push(
        ui.iconButton({
          key: "refresh",
          icon: "refresh",
          label: I18n.T("action.refresh"),
          size: "small",
          variant: "ghost",
          onPress: view.Handler(() => fetchUsage(true)),
        }),
      );
      items.push(
        ui.iconButton({
          key: "hide",
          icon: "close",
          label: I18n.T("action.hide"),
          size: "small",
          variant: "ghost",
          onPress: view.Handler(() => {
            visible.Set(false);
            triggerChange();
          }),
        }),
      );

      return ui.frame(
        {
          direction: "row",
          w: "full",
          h: 34,
          px: 12,
          gap: 10,
          align: "center",
          fill: "surface-1",
          border: "border-weak",
          borderWidth: 1,
        },
        items,
      );
    });
  }

  function detailMeter(w, m) {
    const resetText = resetLine(m);
    return ui.col({ w: "full", gap: 8, px: 16, py: 12 }, [
      ui.row({ w: "full", gap: 12, align: "center", justify: "between" }, [
        ui.text(I18n.T(w.nameKey), { size: 13, weight: "medium", color: "text-chrome", noWrap: true }),
        ui.text(percentText(m.percent), {
          size: 13,
          weight: "semibold",
          color: meterInk(m),
          tabular: true,
          noWrap: true,
        }),
      ]),
      ui.progressBar({
        value: clampPercent(m.percent),
        max: 100,
        tone: meterTone(m),
        height: 6,
        w: "full",
        label: I18n.T(w.nameKey),
      }),
      ui.text(m.limited ? I18n.T("tip.limited") + " · " + resetText : resetText, {
        size: 12,
        color: m.limited ? "status-danger" : "text-weak",
      }),
    ]);
  }

  function detailBudget(index, b) {
    const percent = budgetPercent(b);
    const known = percent != null;
    const left = Math.max(0, b.limit - b.spent);
    const label = index === 0 ? I18n.T("meter.budget") : I18n.T("meter.budgetN", { n: index + 1 });
    const resetLine = I18n.T("details.budgetReset", {
      at: I18n.Date(b.resetsAt, "dateTime"),
      when: untilText(b.resetsAt - now()),
    });
    return ui.col({ w: "full", gap: 8, pad: 16 }, [
      ui.row({ w: "full", gap: 12, align: "center", justify: "between" }, [
        ui.text(label, { size: 13, weight: "medium", color: "text-chrome" }),
        ui.text(money(b.spent) + " / " + money(b.limit), {
          size: 13,
          weight: "semibold",
          color: "text-chrome",
          tabular: true,
        }),
      ]),
      known
        ? ui.progressBar({
            value: clampPercent(percent),
            max: 100,
            tone: percent >= 100 ? "danger" : percent >= 80 ? "warning" : "accent",
            height: 6,
            w: "full",
            label,
          })
        : ui.text("—", { size: 12, color: "text-weak", tabular: true }),
      ui.text(
        known
          ? I18n.T("details.budgetLine", { spent: money(b.spent), limit: money(b.limit), left: money(left) })
          : I18n.T("details.budgetZero", { spent: money(b.spent) }),
        {
          size: 12,
          color: "text-weak",
        },
      ),
      ui.text(resetLine, { size: 12, color: "text-weak" }),
    ]);
  }

  function renderDetails(view) {
    const providers = providerList();
    const active = activeProvider();
    const multi = providers.length > 1;
    const signature = providers
      .map((p) => p.id + ":" + p.label + ":" + (p.stale ? "s" : "o"))
      .concat([(active && active.id) || "", (active && active.error) || ""])
      .join("|");
    const version = uiVersion() + ":" + (state.loading ? "1" : "0") + ":" + signature;
    return view.Memo("go-usage-pin:details", version, () => {
      const info = state.info;
      const content = [];

      if (multi) {
        content.push(providerSwitcher(view, providers, active, "go-usage-pin:details-providers"));
      }

      if (active && active.kind === "go") {
        if (!info) {
          if (state.signedOut) {
            content.push(ui.text(I18n.T("status.signedOut"), { size: 13, color: "text-weak" }));
          } else if (state.error) {
            content.push(ui.text(state.error, { size: 13, color: "status-danger", w: "full", wrap: true }));
          } else {
            content.push(ui.text(I18n.T("status.loading"), { size: 13, color: "text-weak" }));
          }
        } else {
          if (info.workspace.name) {
            content.push(ui.text(I18n.T("details.workspace", { name: info.workspace.name }), { size: 12, color: "text-muted", w: "full", wrap: true }));
          }

          if (info.go) {
            const meters = [];
            for (let i = 0; i < WINDOWS.length; i++) {
              const w = WINDOWS[i];
              if (i > 0) meters.push(ui.divider({}));
              meters.push(detailMeter(w, info.go[w.key]));
            }
            content.push(
              ui.col({ w: "full", gap: 8 }, [
                ui.text(I18n.T("details.goTitle"), { size: 12, color: "text-muted" }),
                ui.col(
                  {
                    w: "full",
                    gap: 0,
                    fill: "bg-base",
                    border: "border-weak",
                    borderWidth: 1,
                    radius: 8,
                    clip: 8,
                  },
                  meters,
                ),
              ]),
            );
          } else {
            content.push(ui.text(I18n.T("details.noGo"), { size: 13, color: "text-weak", w: "full", wrap: true }));
          }

          if (info.budgets.length > 0) {
            const blocks = [];
            for (let i = 0; i < info.budgets.length; i++) {
              if (i > 0) blocks.push(ui.divider({}));
              blocks.push(detailBudget(i, info.budgets[i]));
            }
            content.push(
              ui.col({ w: "full", gap: 8 }, [
                ui.text(I18n.T("details.budgetTitle") + (info.workspace.name ? " · " + info.workspace.name : ""), {
                  size: 12,
                  color: "text-muted",
                }),
                ui.col(
                  {
                    w: "full",
                    gap: 0,
                    fill: "bg-base",
                    border: "border-weak",
                    borderWidth: 1,
                    radius: 8,
                    clip: 8,
                  },
                  blocks,
                ),
              ]),
            );
          }

          content.push(ui.text(I18n.T("details.alertNote"), { size: 11, color: "text-faint", w: "full", wrap: true }));
          if (state.updatedAt > 0) {
            content.push(
              ui.text(I18n.T("details.updated", { time: I18n.Date(state.updatedAt, "dateTime") }), {
                size: 11,
                color: "text-faint",
              }),
            );
          }
          if (!visible.Get()) {
            content.push(ui.text(I18n.T("details.hiddenHint"), { size: 11, color: "text-faint", w: "full", wrap: true }));
          }
        }
      } else if (active && active.status === "unavailable") {
        content.push(ui.text(active.label, { size: 12, color: "text-muted" }));
        const reasonKey =
          active.id === "openai"
            ? "details.chatgptNoOfficialApi"
            : active.id === "commandcode"
              ? "details.commandCodeNoOfficialApi"
              : "details.providerNoOfficialApi";
        content.push(ui.text(I18n.T(reasonKey), { size: 13, color: "text-base", w: "full", wrap: true }));
        content.push(ui.text(I18n.T("details.whiteOnlyNote"), { size: 11, color: "text-faint", w: "full", wrap: true }));
        if (state.providersUpdatedAt > 0) {
          content.push(
            ui.text(I18n.T("details.updated", { time: I18n.Date(state.providersUpdatedAt, "dateTime") }), {
              size: 11,
              color: "text-faint",
            }),
          );
        }
        if (!visible.Get()) {
          content.push(ui.text(I18n.T("details.hiddenHint"), { size: 11, color: "text-faint", w: "full", wrap: true }));
        }
      } else if (active && active.meters) {
        content.push(ui.text(active.label, { size: 12, color: "text-muted" }));
        const meters = [];
        for (let i = 0; i < WINDOWS.length; i++) {
          const w = WINDOWS[i];
          const m = active.meters[w.key];
          if (!m) continue;
          if (meters.length > 0) meters.push(ui.divider({}));
          meters.push(detailMeter(w, m));
        }
        if (meters.length > 0) {
          content.push(
            ui.col(
              {
                w: "full",
                gap: 0,
                fill: "bg-base",
                border: "border-weak",
                borderWidth: 1,
                radius: 8,
                clip: 8,
              },
              meters,
            ),
          );
        }
        if (active.stale) {
          content.push(ui.text(I18n.T("details.providerStale"), { size: 11, color: "status-danger", w: "full", wrap: true }));
        }
        content.push(ui.text(I18n.T("details.goOnlyAlerts"), { size: 11, color: "text-faint", w: "full", wrap: true }));
        if (state.providersUpdatedAt > 0) {
          content.push(
            ui.text(I18n.T("details.updated", { time: I18n.Date(state.providersUpdatedAt, "dateTime") }), {
              size: 11,
              color: "text-faint",
            }),
          );
        }
        if (!visible.Get()) {
          content.push(ui.text(I18n.T("details.hiddenHint"), { size: 11, color: "text-faint", w: "full", wrap: true }));
        }
      }

      const actions = [
        ui.button({
          text: I18n.T("action.refresh"),
          icon: "refresh",
          variant: "outline",
          size: "small",
          loading: state.loading,
          onPress: view.Handler(() => fetchUsage(true)),
        }),
      ];
      if (active && active.kind === "go" && info && isAllowedConsoleUrl(info.workspace.usageUrl)) {
        const usageUrl = info.workspace.usageUrl;
        actions.push(
          ui.button({
            text: I18n.T("action.console"),
            icon: "globe",
            variant: "ghost",
            size: "small",
            onPress: view.Handler(() => {
              if (isAllowedConsoleUrl(usageUrl)) System.OpenExternal(usageUrl);
            }),
          }),
        );
      }
      if (active && active.kind === "server" && active.status === "unavailable") {
        const link = OFFICIAL_LINKS[active.id];
        if (link) {
          actions.push(
            ui.button({
              text: I18n.T(link.labelKey),
              icon: "globe",
              variant: "ghost",
              size: "small",
              onPress: view.Handler(() => {
                System.OpenExternal(link.url);
              }),
            }),
          );
        }
      }
      actions.push(ui.spacer({ grow: 1 }));
      actions.push(
        ui.button({
          text: visible.Get() ? I18n.T("action.hide") : I18n.T("action.show"),
          icon: visible.Get() ? "close" : "clock",
          variant: "ghost",
          size: "small",
          onPress: view.Handler(() => {
            visible.Set(!visible.Get());
            triggerChange();
          }),
        }),
      );
      actions.push(
        ui.button({
          text: I18n.T("action.close"),
          variant: "primary",
          size: "small",
          onPress: view.Handler(() => Dialog.Close()),
        }),
      );

      return ui.col({ w: "full" }, [
        ui.dialogHeader({
          title: I18n.T("details.title"),
          closeLabel: I18n.T("action.close"),
          wrapTitle: false,
        }),
        ui.col({ w: "full", gap: 12, px: 16, pb: 12 }, content),
        ui.row({ w: "full", gap: 8, align: "center", wrap: true, pad: 16 }, actions),
      ]);
    });
  }

  // ---------- contributions ----------

  ctx.AddSlot({ id: "bar", at: "window.top", order: 0, render: (view) => renderBar(view) });

  function summaryText() {
    const active = activeProvider();
    if (!active || !active.meters) return "";
    const parts = [];
    for (const w of WINDOWS) {
      const m = active.meters[w.key];
      if (m) parts.push(percentText(m.percent));
    }
    return parts.join("·");
  }

  ctx.AddTitlebarItem({
    id: "restore",
    alwaysInTitlebar: true,
    show: () => {
      if (visible.Get()) return null;
      const summary = summaryText();
      return {
        icon: "clock",
        label: summary ? I18n.T("titlebar.label", { summary }) : I18n.T("titlebar.labelEmpty"),
        title: I18n.T("titlebar.title"),
      };
    },
    run: () => restoreBar(),
  });

  try {
    if (typeof ctx.AddComposerPill === "function") {
      ctx.AddComposerPill({
        id: "restore-pill",
        order: 0,
        show: () => {
          if (visible.Get()) return null;
          const summary = summaryText();
          return {
            label: summary ? I18n.T("titlebar.label", { summary }) : I18n.T("titlebar.labelEmpty"),
            icon: "clock",
            tone: "accent",
            title: I18n.T("titlebar.title"),
          };
        },
        run: () => restoreBar(),
      });
    }
  } catch {
    // older hosts without composer pills still have the titlebar button and /golimits
  }

  ctx.AddDialog({
    id: "details",
    title: I18n.T("details.title"),
    size: "normal",
    layer: "standard",
    radius: 12,
    render: (view) => renderDetails(view),
  });

  ctx.AddCommand({
    id: "toggle",
    title: I18n.T("command.toggle"),
    description: I18n.T("command.toggle.description"),
    keywords: "go limits usage лимиты скрыть показать панель",
    slash: { name: "golimits" },
    run: () => toggleVisible(),
  });

  ctx.AddCommand({
    id: "refresh",
    title: I18n.T("command.refresh"),
    description: I18n.T("command.refresh.description"),
    keywords: "go limits usage refresh лимиты обновить",
    run: () => fetchUsage(true),
  });

  ctx.AddCommand({
    id: "open",
    title: I18n.T("command.open"),
    description: I18n.T("command.open.description"),
    keywords: "go limits usage details лимиты подробности",
    run: () => openUsage(),
  });

  // ---------- lifecycle ----------

  visible.Changed.Connect(() => triggerChange());
  alertsEnabled.Changed.Connect(() => triggerChange());
  selectedProvider.Changed.Connect(() => triggerChange());
  I18n.Changed.Connect(() => triggerChange());
  Theme.Changed.Connect(() => triggerChange());
  Server.Connected.Connect((up) => {
    if (up) fetchUsage(false);
  });
  App.VisibilityChanged.Connect((shown) => {
    if (disposed) return;
    windowShown = shown !== false;
    if (windowShown) fetchUsage(false);
    schedulePoll();
  });

  ctx.Disposing.Connect(() => {
    disposed = true;
    pendingManual = false;
    if (pollHandle != null) {
      try {
        task.cancel(pollHandle);
      } catch {
        // already settled
      }
      pollHandle = null;
    }
  });

  task.defer(() => {
    fetchUsage(false);
  });
});

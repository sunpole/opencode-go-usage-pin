// Provider limit adapters used by the server part of Go Usage Pin.
//
// - CommandCode: uses the CLI billing API (/alpha/...) with the active OpenCode commandcode key.
// - ChatGPT: uses the locally installed official Codex CLI app-server (`account/rateLimits/read`);
//   this plugin never reads local token files or talks to ChatGPT backend endpoints directly.
// - OpenCode Go: handled by the GUI through OpenCode's own /api/experimental/usage/limits.
// Tokens/credentials are never returned or logged.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export const COMMAND_CODE_API_BASE = "https://api.commandcode.ai";
export const USER_AGENT = "opencode-go-usage-pin";
export const DEFAULT_TIMEOUT_MS = 15000;
export const DEFAULT_CACHE_MS = 30000;

function asRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}

function asString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asFiniteNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, value));
}

function parseResetMs(value) {
  const n = asFiniteNumber(value);
  if (n === undefined || n <= 0) return undefined;
  return Math.floor(n);
}

function meter(percent, limited, resetsAt) {
  const out = { percent: clampPercent(percent), limited: limited === true };
  if (resetsAt !== undefined) out.resetsAt = resetsAt;
  return out;
}

export function unwrapCredential(credential) {
  const rec = asRecord(credential);
  if (!rec) return credential;
  return asRecord(rec.value) ?? rec;
}

export function tokenFromCredential(credential) {
  if (typeof credential === "string" && credential.trim()) return credential.trim();
  const c = asRecord(unwrapCredential(credential));
  if (!c) return undefined;
  return asString(c.key) ?? asString(c.access) ?? asString(c.token);
}

// ---------- Command Code ----------

export function parseCommandCodeWhoami(body) {
  const root = asRecord(body);
  if (!root) return null;
  if (root.success === false) return null;
  const data = asRecord(root.data);
  if (data && data.success === false) return null;
  const scope = data ?? root;
  const org = scope.org ?? scope.organization;
  if (org !== undefined && org !== null) {
    if (typeof org === "string") {
      const id = asString(org);
      return id ? { orgId: id } : null;
    }
    const rec = asRecord(org);
    const id = rec ? asString(rec.id) : undefined;
    return id ? { orgId: id } : null;
  }
  const user = asRecord(scope.user);
  const userId = user ? asString(user.id) : undefined;
  return userId ? {} : null;
}

function commandCodeWindow(value) {
  const rec = asRecord(value);
  if (!rec) return null;
  const used = asFiniteNumber(rec.used);
  const cap = asFiniteNumber(rec.cap);
  if (used === undefined || cap === undefined || used < 0 || cap <= 0) return null;
  const percent = clampPercent((used / cap) * 100);
  return meter(percent, used >= cap, parseResetMs(rec.resetAt));
}

function summarySpent(body) {
  const rec = asRecord(body);
  if (!rec) return undefined;
  const spent = asFiniteNumber(rec.totalCredits ?? rec.totalCost);
  return spent !== undefined && spent >= 0 ? spent : undefined;
}

export function parseCommandCodeLimits(creditsBody, summaryBody) {
  const payload = asRecord(creditsBody);
  if (!payload) return null;
  const limits = asRecord(payload.windowLimits);
  if (!limits) return null;

  const meters = {};
  const rolling = commandCodeWindow(limits.fiveHour);
  const weekly = commandCodeWindow(limits.weekly);
  if (rolling) meters.rolling = rolling;
  if (weekly) meters.weekly = weekly;

  const credits = asRecord(payload.credits);
  const spent = summarySpent(summaryBody);
  if (credits && spent !== undefined) {
    const monthly = asFiniteNumber(credits.monthlyCredits);
    const purchased = asFiniteNumber(credits.purchasedCredits);
    const free = asFiniteNumber(credits.freeCredits);
    if (
      monthly !== undefined &&
      purchased !== undefined &&
      free !== undefined &&
      monthly >= 0 &&
      purchased >= 0 &&
      free >= 0
    ) {
      const total = monthly + purchased + free + spent;
      if (total > 0) {
        meters.monthly = meter((spent / total) * 100, spent >= total);
      }
    }
  }

  return Object.keys(meters).length > 0 ? meters : null;
}

// ---------- ChatGPT via official Codex CLI app-server ----------

export function classifyCodexWindowMinutes(minutes) {
  if (minutes === undefined || !(minutes > 0)) return undefined;
  if (minutes === 300) return "rolling";
  if (minutes === 10080) return "weekly";
  return minutes <= 1440 ? "rolling" : "weekly";
}

function codexWindow(value, now) {
  const rec = asRecord(value);
  if (!rec) return null;
  const percent = asFiniteNumber(rec.usedPercent ?? rec.used_percent ?? rec.percent);
  if (percent === undefined) return null;
  const minutes = asFiniteNumber(rec.windowDurationMins ?? rec.window_duration_mins ?? rec.limitWindowMinutes);
  let resetsAt;
  const rawReset = asFiniteNumber(rec.resetsAt ?? rec.reset_at);
  if (rawReset !== undefined && rawReset > 0) {
    resetsAt = Math.floor(rawReset >= 1e12 ? rawReset : rawReset * 1000);
  } else {
    const after = asFiniteNumber(rec.resetAfterSeconds);
    if (after !== undefined && after >= 0) resetsAt = Math.floor(now + after * 1000);
  }
  return { percent: clampPercent(percent), minutes, resetsAt };
}

export function parseCodexRateLimitsResponse(response, now = Date.now()) {
  const root = asRecord(response);
  if (!root) return null;
  let snapshot = asRecord(root.rateLimits);
  const byId = asRecord(root.rateLimitsByLimitId);
  if (byId) {
    const codex = asRecord(byId.codex);
    if (codex) snapshot = codex;
    else {
      for (const value of Object.values(byId)) {
        const rec = asRecord(value);
        if (rec) {
          snapshot = rec;
          break;
        }
      }
    }
  }
  if (!snapshot) return null;

  const primary = codexWindow(snapshot.primary, now);
  const secondary = codexWindow(snapshot.secondary, now);
  const primaryKind = primary ? classifyCodexWindowMinutes(primary.minutes) ?? "rolling" : undefined;
  const secondaryKind = secondary ? classifyCodexWindowMinutes(secondary.minutes) ?? "weekly" : undefined;

  let rolling;
  let weekly;
  if (primaryKind && secondaryKind && primaryKind === secondaryKind) {
    rolling = primary;
    weekly = secondary;
  } else {
    if (primaryKind === "rolling") rolling = primary;
    else if (primaryKind === "weekly") weekly = primary;
    if (secondaryKind === "rolling") rolling = rolling ?? secondary;
    else if (secondaryKind === "weekly") weekly = weekly ?? secondary;
  }

  const blocked =
    root.ordinaryUsageAllowed === false ||
    snapshot.rateLimitReachedType != null ||
    snapshot.spendControlReached === true;
  const meters = {};
  if (rolling) meters.rolling = meter(rolling.percent, blocked || rolling.percent >= 100, rolling.resetsAt);
  if (weekly) meters.weekly = meter(weekly.percent, blocked || weekly.percent >= 100, weekly.resetsAt);
  return Object.keys(meters).length > 0 ? meters : null;
}

function findCodexCommand() {
  const explicit = asString(process.env.GO_USAGE_PIN_CODEX_BIN);
  if (explicit) {
    return { command: explicit, args: ["app-server", "--listen", "stdio://"], shell: false };
  }
  if (process.platform === "win32" && process.env.APPDATA) {
    const arm = process.arch === "arm64";
    const exe = path.join(
      process.env.APPDATA,
      "npm",
      "node_modules",
      "@openai",
      "codex",
      "node_modules",
      "@openai",
      arm ? "codex-win32-arm64" : "codex-win32-x64",
      "vendor",
      arm ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc",
      "bin",
      "codex.exe",
    );
    if (existsSync(exe)) {
      return { command: exe, args: ["app-server", "--listen", "stdio://"], shell: false };
    }
    return { command: "codex app-server --listen stdio://", args: [], shell: true };
  }
  return { command: "codex", args: ["app-server", "--listen", "stdio://"], shell: false };
}

export function readCodexLimitsViaCli(deps, externalSignal) {
  return new Promise((resolve) => {
    let launched;
    try {
      launched = findCodexCommand();
    } catch {
      resolve({ error: "codex_cli_unavailable" });
      return;
    }
    let child;
    try {
      child = spawn(launched.command, launched.args, {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
        shell: launched.shell === true,
      });
    } catch {
      resolve({ error: "codex_cli_unavailable" });
      return;
    }

    let settled = false;
    let buffer = "";
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener("abort", onAbort);
      try {
        child.stdin.end();
      } catch {
        // already closed
      }
      try {
        child.kill();
      } catch {
        // already exited
      }
      resolve(result);
    };
    const onAbort = () => finish({ error: "timeout" });
    if (externalSignal) {
      if (externalSignal.aborted) {
        finish({ error: "timeout" });
        return;
      }
      externalSignal.addEventListener("abort", onAbort, { once: true });
    }
    timer = setTimeout(() => finish({ error: "timeout" }), deps.timeoutMs);
    const send = (message) => {
      try {
        child.stdin.write(JSON.stringify(message) + "\n");
      } catch {
        finish({ error: "codex_cli_unavailable" });
      }
    };

    child.on("error", () => finish({ error: "codex_cli_unavailable" }));
    child.on("exit", () => finish({ error: "codex_cli_unavailable" }));
    child.stderr.on("data", () => {
      // Discard CLI diagnostics; never log them because they may mention account details.
    });
    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let idx;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (!message || typeof message !== "object") continue;
        if (message.id === 1) {
          if (message.error) {
            finish({ error: "codex_cli_unavailable" });
            return;
          }
          send({ jsonrpc: "2.0", id: 2, method: "account/rateLimits/read", params: {} });
        } else if (message.id === 2) {
          if (message.error) {
            finish({ error: "codex_cli_error" });
            return;
          }
          const meters = parseCodexRateLimitsResponse(message.result, deps.now());
          if (!meters) {
            finish({ error: "unrecognized payload" });
            return;
          }
          finish({ meters });
          return;
        }
      }
    });

    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { clientInfo: { name: "opencode-go-usage-pin", title: "Go Usage Pin", version: "1.1.2" } },
    });
  });
}

// ---------- HTTP + service ----------

function httpError(status) {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 429) return "rate limited";
  return `HTTP ${status}`;
}

function safeError(error) {
  const name = error && error.name ? String(error.name) : "";
  const message = error && error.message ? String(error.message) : "";
  if (name === "AbortError" || /abort|timeout/i.test(message)) return "timeout";
  return "network error";
}

async function requestJson(fetchImpl, url, token, extraHeaders, deps, externalSignal) {
  if (typeof fetchImpl !== "function") throw new Error("fetch unavailable");
  const headers = {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
    "User-Agent": USER_AGENT,
    ...(extraHeaders || {}),
  };
  const controller = new AbortController();
  const timeoutMs = deps.timeoutMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers,
      signal: controller.signal,
      redirect: "error",
    });
    const status = typeof response.status === "number" ? response.status : 0;
    let body = null;
    try {
      if (typeof response.json === "function") body = await response.json();
      else if (typeof response.text === "function") {
        const text = await response.text();
        body = text ? JSON.parse(text) : null;
      }
    } catch {
      body = null;
    }
    return { status, body };
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onAbort);
  }
}

async function activeCredential(ctx, integrationID) {
  try {
    const integration = ctx && ctx.integration;
    const connection = integration && integration.connection;
    if (!connection || typeof connection.active !== "function" || typeof connection.resolve !== "function") {
      return { state: "missing" };
    }
    const active = await connection.active(integrationID);
    if (!active) return { state: "missing" };
    const credential = await connection.resolve(active);
    return { state: "ok", credential };
  } catch {
    return { state: "error", error: "credential unavailable" };
  }
}

async function hasActiveConnection(ctx, integrationID) {
  try {
    const integration = ctx && ctx.integration;
    const connection = integration && integration.connection;
    if (!connection || typeof connection.active !== "function") return false;
    return Boolean(await connection.active(integrationID));
  } catch {
    return false;
  }
}

async function loadCommandCode(ctx, deps, signal) {
  const base = { id: "commandcode", label: "CommandCode" };
  const auth = await activeCredential(ctx, "commandcode");
  if (auth.state === "missing") return { ...base, status: "missing" };
  if (auth.state === "error") return { ...base, status: "error", error: auth.error };
  const token = tokenFromCredential(auth.credential);
  if (!token) return { ...base, status: "error", error: "missing credential" };

  try {
    const whoami = await requestJson(
      deps.fetchImpl,
      `${COMMAND_CODE_API_BASE}/alpha/whoami?limits=1`,
      token,
      null,
      deps,
      signal,
    );
    if (whoami.status < 200 || whoami.status >= 300) {
      return { ...base, status: "error", error: httpError(whoami.status) };
    }
    const identity = parseCommandCodeWhoami(whoami.body);
    if (!identity) return { ...base, status: "error", error: "unrecognized payload" };

    const query = identity.orgId ? `?orgId=${encodeURIComponent(identity.orgId)}` : "";
    const creditsPromise = requestJson(
      deps.fetchImpl,
      `${COMMAND_CODE_API_BASE}/alpha/billing/credits${query}`,
      token,
      null,
      deps,
      signal,
    );
    const summaryPromise = requestJson(
      deps.fetchImpl,
      `${COMMAND_CODE_API_BASE}/alpha/usage/summary${query}`,
      token,
      null,
      deps,
      signal,
    ).catch(() => null);
    const credits = await creditsPromise;
    if (credits.status < 200 || credits.status >= 300) {
      return { ...base, status: "error", error: httpError(credits.status) };
    }
    const summary = await summaryPromise;
    const summaryBody = summary && summary.status >= 200 && summary.status < 300 ? summary.body : null;
    const meters = parseCommandCodeLimits(credits.body, summaryBody);
    if (!meters) return { ...base, status: "error", error: "unrecognized payload" };
    return { ...base, status: "ok", meters };
  } catch (error) {
    return { ...base, status: "error", error: safeError(error) };
  }
}

async function loadOpenAI(ctx, deps, signal) {
  const base = { id: "openai", label: "ChatGPT" };
  let result;
  try {
    result = await deps.readCodexLimits(deps, signal);
  } catch (error) {
    result = { error: safeError(error) };
  }
  if (result && result.meters) {
    return { ...base, status: "ok", meters: result.meters };
  }
  const connected = await hasActiveConnection(ctx, "openai");
  if (!connected) return { ...base, status: "missing" };
  const reason = result && typeof result.error === "string" && result.error ? result.error : "codex_cli_unavailable";
  return { ...base, status: "unavailable", error: reason };
}

export function createLimitsService(ctx, options = {}) {
  const deps = {
    fetchImpl: options.fetchImpl ?? (typeof fetch === "function" ? fetch : null),
    now: options.now ?? Date.now,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    cacheMs: options.cacheMs ?? DEFAULT_CACHE_MS,
    readCodexLimits: options.readCodexLimits ?? readCodexLimitsViaCli,
  };
  let cache = null;
  let cacheAt = 0;
  let inflight = null;

  async function load(signal) {
    const [commandcode, openai] = await Promise.all([
      loadCommandCode(ctx, deps, signal),
      loadOpenAI(ctx, deps, signal),
    ]);
    return { fetchedAt: deps.now(), providers: [commandcode, openai] };
  }

  function getLimits(input, signal) {
    const refresh = Boolean(input && input.refresh === true);
    if (!refresh && cache && deps.now() - cacheAt < deps.cacheMs) {
      return Promise.resolve(cache);
    }
    if (inflight) return inflight;
    const promise = (async () => {
      try {
        const snapshot = await load(signal);
        cache = snapshot;
        cacheAt = deps.now();
        return snapshot;
      } finally {
        if (inflight === promise) inflight = null;
      }
    })();
    inflight = promise;
    return promise;
  }

  return { getLimits };
}

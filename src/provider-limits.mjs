// Provider limit adapters used by the server part of Go Usage Pin.
// Pure parsing/normalization lives here so it can be tested without the OpenCode SDK.
// Tokens are only sent to the official provider hosts and are never returned or logged.

export const COMMAND_CODE_API_BASE = "https://api.commandcode.ai";
export const OPENAI_USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";
export const USER_AGENT = "opencode-go-usage-pin";
export const DEFAULT_TIMEOUT_MS = 15000;
export const DEFAULT_CACHE_MS = 30000;

const OPENAI_ACCOUNT_KEYS = [
  "accountId",
  "accountID",
  "account_id",
  "chatgpt_account_id",
  "chatgptAccountId",
  "chatgptAccountID",
];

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

// ---------- OpenCode connection credentials ----------

export function unwrapCredential(credential) {
  const rec = asRecord(credential);
  if (!rec) return credential;
  return asRecord(rec.value) ?? rec;
}

export function credentialKind(credential) {
  if (typeof credential === "string" && credential.trim()) return "oauth";
  const c = asRecord(unwrapCredential(credential));
  if (!c) return "unknown";
  if (c.type === "key" || c.type === "oauth" || c.type === "external") return c.type;
  if (asString(c.access)) return "oauth";
  if (asString(c.key)) return "key";
  return "unknown";
}

export function tokenFromCredential(credential) {
  if (typeof credential === "string" && credential.trim()) return credential.trim();
  const c = asRecord(unwrapCredential(credential));
  if (!c) return undefined;
  return asString(c.key) ?? asString(c.access) ?? asString(c.token);
}

function pickAccountId(scope) {
  if (!scope) return undefined;
  for (const key of OPENAI_ACCOUNT_KEYS) {
    const id = asString(scope[key]);
    if (id) return id;
  }
  return undefined;
}

function decodeJwtPayload(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3 || !parts[1]) return undefined;
  try {
    const json = Buffer.from(parts[1], "base64url").toString("utf8");
    return asRecord(JSON.parse(json));
  } catch {
    return undefined;
  }
}

function accountIdFromJwt(token) {
  const payload = decodeJwtPayload(token);
  if (!payload) return undefined;
  const auth = asRecord(payload["https://api.openai.com/auth"]);
  return (
    pickAccountId(auth) ??
    asString(payload.chatgpt_account_id) ??
    asString(payload.account_id)
  );
}

export function accountIdFromCredential(credential) {
  if (typeof credential === "string") return accountIdFromJwt(credential);
  const rec = asRecord(credential);
  if (!rec) return undefined;
  const nested = asRecord(rec.value) ?? rec;
  const scopes = [nested, asRecord(nested.metadata)];
  if (nested !== rec) scopes.push(rec, asRecord(rec.metadata));
  for (const scope of scopes) {
    const id = pickAccountId(scope);
    if (id) return id;
  }
  const access = asString(nested.access);
  if (access) return accountIdFromJwt(access);
  return undefined;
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

// ---------- OpenAI / ChatGPT ----------

export const OPENAI_SESSION_WINDOW_SECONDS = 18000;
export const OPENAI_WEEKLY_WINDOW_SECONDS = 604800;

function openAIWindow(value, now) {
  const rec = asRecord(value);
  if (!rec) return {};
  const percent = asFiniteNumber(rec.used_percent ?? rec.utilization ?? rec.percent);
  const seconds = asFiniteNumber(rec.limit_window_seconds ?? rec.limitWindowSeconds);
  let resetsAt;
  const resetAt = asFiniteNumber(rec.reset_at ?? rec.resetAt);
  if (resetAt !== undefined && resetAt > 0) {
    resetsAt = Math.floor(resetAt * 1000);
  } else {
    const after = asFiniteNumber(rec.reset_after_seconds ?? rec.resetAfterSeconds);
    if (after !== undefined && after >= 0) {
      resetsAt = Math.floor(now + after * 1000);
    } else {
      const text = asString(rec.resetsAt);
      if (text) {
        const parsed = Date.parse(text);
        if (Number.isFinite(parsed) && parsed > 0) resetsAt = parsed;
      }
    }
  }
  if (percent === undefined) return {};
  return { percent, seconds, resetsAt };
}

function classifyOpenAIWindow(seconds) {
  if (seconds === undefined || !(seconds > 0)) return undefined;
  if (seconds === OPENAI_SESSION_WINDOW_SECONDS) return "rolling";
  if (seconds === OPENAI_WEEKLY_WINDOW_SECONDS) return "weekly";
  return seconds <= 86400 ? "rolling" : "weekly";
}

export function parseOpenAIUsage(body, now = Date.now()) {
  const root = asRecord(body);
  const rateLimit = asRecord(root && root.rate_limit);
  if (!root || !rateLimit) return null;
  const primary = openAIWindow(rateLimit.primary_window, now);
  const secondary = openAIWindow(rateLimit.secondary_window, now);
  const primaryKind = primary.percent !== undefined ? classifyOpenAIWindow(primary.seconds) ?? "rolling" : undefined;
  const secondaryKind = secondary.percent !== undefined ? classifyOpenAIWindow(secondary.seconds) ?? "weekly" : undefined;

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

  const blocked = rateLimit.allowed === false;
  const meters = {};
  if (rolling && rolling.percent !== undefined) {
    meters.rolling = meter(rolling.percent, blocked || rolling.percent >= 100, rolling.resetsAt);
  }
  if (weekly && weekly.percent !== undefined) {
    meters.weekly = meter(weekly.percent, blocked || weekly.percent >= 100, weekly.resetsAt);
  }
  if (Object.keys(meters).length === 0) return null;
  return meters;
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

function isOpenAIAccessEnforcement(body) {
  const root = asRecord(body);
  const err = asRecord(root && root.error);
  return Boolean(err && (err.type === "rejected_by_access_enforcement" || err.code === "no_matching_rule"));
}

async function loadOpenAI(ctx, deps, signal) {
  const base = { id: "openai", label: "ChatGPT" };
  const auth = await activeCredential(ctx, "openai");
  if (auth.state === "missing") return { ...base, status: "missing" };
  if (auth.state === "error") return { ...base, status: "error", error: auth.error };
  const kind = credentialKind(auth.credential);
  if (kind === "key" || kind === "external") {
    return { ...base, status: "unavailable", error: "credential does not report subscription limits" };
  }
  if (kind !== "oauth") return { ...base, status: "error", error: "missing credential" };
  const cred = asRecord(unwrapCredential(auth.credential));
  const methodID = cred && typeof cred.methodID === "string" ? cred.methodID : "";
  // "Sign in with ChatGPT" (chatgpt-token-sharing) tokens are admitted only on the Responses route.
  // OpenAI refuses chatgpt.com/backend-api/wham/usage for them and publishes no usage endpoint for this flow.
  if (methodID === "chatgpt-token-sharing") {
    return { ...base, status: "unavailable", error: "openai sign-in method does not expose usage limits" };
  }
  const token = tokenFromCredential(auth.credential);
  if (!token) return { ...base, status: "error", error: "missing credential" };
  const accountId = accountIdFromCredential(auth.credential);
  if (!accountId) {
    return { ...base, status: "unavailable", error: "missing ChatGPT account id" };
  }

  try {
    const headers = { "ChatGPT-Account-Id": accountId };
    const response = await requestJson(deps.fetchImpl, OPENAI_USAGE_URL, token, headers, deps, signal);
    if (response.status < 200 || response.status >= 300) {
      if (response.status === 401 && isOpenAIAccessEnforcement(response.body)) {
        return { ...base, status: "unavailable", error: "openai sign-in method does not expose usage limits" };
      }
      return { ...base, status: "error", error: httpError(response.status) };
    }
    const meters = parseOpenAIUsage(response.body, deps.now());
    if (!meters) return { ...base, status: "error", error: "unrecognized payload" };
    return { ...base, status: "ok", meters };
  } catch (error) {
    return { ...base, status: "error", error: safeError(error) };
  }
}

export function createLimitsService(ctx, options = {}) {
  const deps = {
    fetchImpl: options.fetchImpl ?? (typeof fetch === "function" ? fetch : null),
    now: options.now ?? Date.now,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    cacheMs: options.cacheMs ?? DEFAULT_CACHE_MS,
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

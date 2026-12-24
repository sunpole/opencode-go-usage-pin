// White-only provider availability for the Go Usage Pin server part.
//
// This module only inspects the LOCAL OpenCode integration connections so the GUI can
// list connected providers honestly. It never calls provider APIs, never resolves
// credentials (tokens), never reads token files and never logs or returns secrets.
// Automatic usage polling remains on OpenCode's documented experimental endpoint
// (/api/experimental/usage/limits) used by the GUI for OpenCode Go.

export const DEFAULT_CACHE_MS = 30000;
export const UNAVAILABLE_REASON = "no_official_usage_api";

const PROVIDERS = [
  { id: "commandcode", label: "CommandCode" },
  { id: "openai", label: "ChatGPT" },
];

export function createLimitsService(ctx, options = {}) {
  const now = options.now ?? Date.now;
  const cacheMs = options.cacheMs ?? DEFAULT_CACHE_MS;
  let cache = null;
  let cacheAt = 0;
  let inflight = null;

  async function isConnected(integrationID) {
    try {
      const connection = ctx && ctx.integration && ctx.integration.connection;
      if (!connection || typeof connection.active !== "function") return false;
      return Boolean(await connection.active(integrationID));
    } catch {
      return false;
    }
  }

  async function load() {
    const connected = await Promise.all(PROVIDERS.map((p) => isConnected(p.id)));
    const providers = [];
    for (let i = 0; i < PROVIDERS.length; i++) {
      if (!connected[i]) continue;
      providers.push({
        id: PROVIDERS[i].id,
        label: PROVIDERS[i].label,
        status: "unavailable",
        error: UNAVAILABLE_REASON,
      });
    }
    return { fetchedAt: now(), providers };
  }

  function getLimits(input) {
    const refresh = Boolean(input && input.refresh === true);
    if (!refresh && cache && now() - cacheAt < cacheMs) {
      return Promise.resolve(cache);
    }
    if (inflight) return inflight;
    const promise = (async () => {
      try {
        const snapshot = await load();
        cache = snapshot;
        cacheAt = now();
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

const assert = require("assert");
const fs = require("fs");
const Module = require("module");
const { spawnSync } = require("child_process");
const { pathToFileURL } = require("url");

const path = require("path");
const PLUGIN = path.join(__dirname, "gui", "init.js");
const locales = {
  ru: require("./gui/locales/ru.json"),
  en: require("./gui/locales/en.json"),
};

function makeSignal() {
  const cbs = [];
  return {
    cbs,
    Connect(fn) { cbs.push(fn); return () => {}; },
    Fire(v) { for (const f of cbs.slice()) f(v); },
  };
}

const ui = new Proxy({}, {
  get(_t, name) {
    if (name === "hex") return (c) => c;
    return (...args) => ({ __ui: String(name), args });
  },
});

const plugin = { defineWindow(setup) { return { setup }; } };
const origLoad = Module._load;
Module._load = function (request) {
  if (request === "@opencode/plugin") return plugin;
  if (request === "@opencode/ui") return ui;
  return origLoad.apply(this, arguments);
};

const BASE_NOW = 1797849000000;
let failures = [];

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function createInstance(options = {}) {
  const locale = options.locale || "ru";
  function T(key, args) {
    let s = locales[locale][key] !== undefined ? locales[locale][key] : locales.en[key] !== undefined ? locales.en[key] : key;
    if (args) for (const [k, v] of Object.entries(args)) s = s.replaceAll("{{" + k + "}}", String(v));
    return s;
  }

  let currentNow = options.now || BASE_NOW;
  const stores = {};
  const sharedStores = options.sharedStores || {};
  const sharedStoreNames = new Set(options.sharedStoreNames || []);
  const calls = { toast: [], notify: [], dialogs: [], external: [], commands: [], rpc: [], delayed: [], cancelled: [] };
  const signals = {};
  let changeCount = 0;

  let response = options.response || {
    ok: true,
    text: "",
    json: {
      workspace: { id: "org_test", name: "test@example.com", usageURL: "https://opencode.ai/console/org_test/activity/overview" },
      go: {
        rolling: { percent: 15, limited: false, resetsAt: currentNow + 2 * 3600 * 1000 },
        weekly: { percent: 8, limited: false, resetsAt: currentNow + 6 * 86400 * 1000 },
        monthly: { percent: 40, limited: false, resetsAt: currentNow + 26 * 86400 * 1000 },
      },
      budgets: [{ id: "rule_1", limit: 10, spent: 0, resetsAt: currentNow + 11 * 86400 * 1000, shared: true, picked: true }],
    },
  };

  let requestCount = 0;
  const pendingRequests = [];
  let deferRequests = !!options.deferRequests;

  const contributions = { slots: [], titlebar: [], dialogs: [], commands: [], composerPills: [] };
  let disposed = false;

  const ctx = {
    id: "go-usage-pin",
    contract: "1.22",
    options: {},
    CreateSignal() {
      const s = makeSignal();
      return {
        Version: () => changeCount,
        Fire: (x) => { if (!disposed) { changeCount++; s.Fire(x); } },
        Connect: s.Connect, Once() {}, Wait() {},
      };
    },
    GetService(name) {
      switch (name) {
        case "I18n": {
          const sig = makeSignal(); signals.i18n = sig;
          return { T, Locale: () => ({ id: locale, direction: "ltr" }), Date: (ms) => new Date(ms).toLocaleString("ru-RU"), Changed: sig };
        }
        case "Server": {
          const sig = makeSignal(); signals.serverConnected = sig;
          const service = {
            IsLive: () => true,
            RequestAsync: async () => {
              requestCount++;
              if (deferRequests) {
                const d = deferred();
                pendingRequests.push(d);
                await d.promise;
              }
              return JSON.parse(JSON.stringify(response));
            },
            EncodeUri: (s) => encodeURIComponent(s),
            Connected: sig,
          };
          if (typeof options.rpc === "function") {
            service.RpcAsync = async (rpcId, method, input, rpcOptions) => {
              calls.rpc.push({ rpcId, method, input, options: rpcOptions });
              return JSON.parse(JSON.stringify(await options.rpc(rpcId, method, input, rpcOptions)));
            };
          }
          return service;
        }
        case "Composer": return { Directory: () => "C:\\work" };
        case "Store": return {
          Value: (name, def) => {
            const bag = sharedStoreNames.has(name) ? sharedStores : stores;
            if (!(name in bag)) bag[name] = options.initialStores && name in options.initialStores ? options.initialStores[name] : def;
            const sig = makeSignal();
            return {
              Get: () => bag[name],
              Set: (v) => { bag[name] = v; sig.Fire(v); },
              Version: () => 0,
              Changed: sig,
            };
          },
        };
        case "Toast": return { Show: (spec) => calls.toast.push(spec), Info() {}, Success() {}, Error() {} };
        case "Notifications": return { Notify: (spec) => calls.notify.push(spec) };
        case "Dialog": return {
          Open: (id) => calls.dialogs.push(["open", id]),
          Close: () => calls.dialogs.push(["close"]),
        };
        case "Commands": return { Run: (id) => { calls.commands.push(id); return false; } };
        case "Theme": { const sig = makeSignal(); signals.theme = sig; return { Current: () => ({ id: "oc-2", scheme: "dark" }), Changed: sig }; }
        case "App": { const sig = makeSignal(); signals.visibility = sig; return { VisibilityChanged: sig, Locale: () => locale }; }
        case "System": return { Now: () => currentNow, OpenExternal: (u) => calls.external.push(u) };
        default: throw new Error("Unknown service " + name);
      }
    },
    AddSlot(spec) { contributions.slots.push(spec); return { Withdraw() {} }; },
    AddTitlebarItem(spec) { contributions.titlebar.push(spec); return { Withdraw() {} }; },
    AddDialog(spec) { contributions.dialogs.push(spec); return { Withdraw() {} }; },
    AddCommand(spec) { contributions.commands.push(spec); return { Withdraw() {} }; },
    AddComposerPill(spec) { contributions.composerPills.push(spec); return { Withdraw() {} }; },
    Disposing: (() => { const s = makeSignal(); signals.disposing = s; return s; })(),
  };

  global.task = {
    spawn(fn) {
      const p = Promise.resolve().then(fn);
      p.catch((e) => failures.push(e));
      return { promise: p };
    },
    defer(fn) { fn(); return {}; },
    delay(seconds, fn) {
      const h = { seconds, fn, cancelled: false };
      calls.delayed.push(h);
      return h;
    },
    cancel(h) { if (h) { h.cancelled = true; calls.cancelled.push(h); } },
    wait: async () => {},
  };

  delete require.cache[require.resolve(PLUGIN)];
  const mod = require(PLUGIN);
  mod.setup(ctx);

  const view = { Handler: (fn) => fn, Memo: (key, version, build) => build(), dark: true, reducedMotion: false };

  function fireVisibility(shown) {
    signals.visibility.Fire(shown);
  }

  function dispose() {
    disposed = true;
    signals.disposing.Fire();
  }

  function collect(node, out = []) {
    if (node == null) return out;
    if (Array.isArray(node)) { node.forEach((n) => collect(n, out)); return out; }
    if (typeof node !== "object") return out;
    if (node.__ui) {
      out.push(node);
      for (const a of node.args) if (a && typeof a === "object") collect(a, out);
    }
    return out;
  }

  function allTexts(node) {
    return collect(node).filter((n) => n.__ui === "text" && typeof n.args[0] === "string").map((n) => n.args[0]);
  }

  return {
    stores, calls, signals, contributions, view, collect, allTexts,
    get state() { return stores; },
    get requestCount() { return requestCount; },
    get pendingRequests() { return pendingRequests; },
    get deferRequests() { return deferRequests; },
    set deferRequests(v) { deferRequests = v; },
    setResponse(r) { response = r; },
    getResponse() { return response; },
    setNow(v) { currentNow = v; },
    getChangeCount() { return changeCount; },
    fireVisibility, dispose,
    slot: contributions.slots.find((s) => s.id === "bar"),
    dialog: contributions.dialogs.find((d) => d.id === "details"),
    command: (id) => contributions.commands.find((c) => c.id === id),
    titlebar: contributions.titlebar[0],
  };
}

const tick = (ms = 15) => new Promise((r) => setTimeout(r, ms));
const getMonth = (inst) => inst.stores.alerts.windows.monthly;

function makeResponse(overrides = {}) {
  const now = overrides.now || BASE_NOW;
  const go = overrides.go || {
    rolling: { percent: 15, limited: false, resetsAt: now + 2 * 3600 * 1000 },
    weekly: { percent: 8, limited: false, resetsAt: now + 6 * 86400 * 1000 },
    monthly: { percent: 40, limited: false, resetsAt: now + 26 * 86400 * 1000 },
  };
  const workspace = overrides.workspace || { id: "org_test", name: "test@example.com", usageURL: "https://opencode.ai/console/org_test/activity/overview" };
  const budgets = overrides.budgets || [{ id: "rule_1", limit: 10, spent: 0, resetsAt: now + 11 * 86400 * 1000, shared: true, picked: true }];
  return { ok: true, text: "", json: { workspace, go, budgets } };
}

async function run() {
  const providerLimits = await import(pathToFileURL(path.join(__dirname, "src", "provider-limits.mjs")).href);
  // 1. Basic baseline, no alerts on first run
  {
    const inst = createInstance();
    await tick();
    assert.equal(inst.requestCount, 1);
    assert.deepEqual(inst.stores.alerts, {
      workspaceId: "org_test",
      windows: {
        rolling: { step: 10, reset: BASE_NOW + 2 * 3600 * 1000, lastPercent: 15, limited: false },
        weekly: { step: 0, reset: BASE_NOW + 6 * 86400 * 1000, lastPercent: 8, limited: false },
        monthly: { step: 40, reset: BASE_NOW + 26 * 86400 * 1000, lastPercent: 40, limited: false },
      },
      workspaces: {
        "w:org_test": {
          rolling: { step: 10, reset: BASE_NOW + 2 * 3600 * 1000, lastPercent: 15, limited: false },
          weekly: { step: 0, reset: BASE_NOW + 6 * 86400 * 1000, lastPercent: 8, limited: false },
          monthly: { step: 40, reset: BASE_NOW + 26 * 86400 * 1000, lastPercent: 40, limited: false },
        },
      },
    });
    assert.equal(inst.calls.toast.length, 0);
    assert.equal(inst.calls.delayed[inst.calls.delayed.length - 1].seconds, 60);
    const texts = inst.allTexts(inst.slot.render(inst.view, {}));
    for (const t of ["OpenCode Go", "5ч", "15%", "Нед", "8%", "Мес", "40%", "Бюджет", "$0 / $10"]) {
      assert(texts.includes(t), "bar should include " + t + " got " + JSON.stringify(texts));
    }
    console.log("PASS 1 basic baseline + bar + 60s poll");
  }

  // 2. Crossing thresholds, multiple steps in one jump, and no duplicates
  {
    const inst = createInstance();
    await tick();
    inst.setResponse(makeResponse({ go: {
      rolling: { percent: 21, limited: false, resetsAt: BASE_NOW + 2 * 3600 * 1000 },
      weekly: { percent: 8, limited: false, resetsAt: BASE_NOW + 6 * 86400 * 1000 },
      monthly: { percent: 53, limited: false, resetsAt: BASE_NOW + 26 * 86400 * 1000 },
    } }));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 2);
    assert(inst.calls.toast.some((t) => t.title.includes("Скользящий") && t.description.includes("20%")));
    assert(inst.calls.toast.some((t) => t.title.includes("Месячный") && t.description.includes("порог 50%")));
    assert.equal(getMonth(inst).step, 50);
    assert.equal(getMonth(inst).lastPercent, 53);
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 2, "repeat fetch must not duplicate alerts");
    console.log("PASS 2 threshold crossing without duplicates");
  }

  // 3. Reset jitter must not re-alert; real reset and next threshold must
  {
    const inst = createInstance({ response: makeResponse({ go: {
      rolling: { percent: 5, limited: false, resetsAt: BASE_NOW + 3600 * 1000 },
      weekly: { percent: 5, limited: false, resetsAt: BASE_NOW + 5 * 86400 * 1000 },
      monthly: { percent: 51, limited: false, resetsAt: BASE_NOW + 20 * 86400 * 1000 },
    } }) });
    await tick();
    assert.equal(inst.calls.toast.length, 0);
    // jitter: resetsAt moved later, usage grew slightly, same threshold
    inst.setResponse(makeResponse({ go: {
      rolling: { percent: 5, limited: false, resetsAt: BASE_NOW + 3600 * 1000 },
      weekly: { percent: 5, limited: false, resetsAt: BASE_NOW + 5 * 86400 * 1000 },
      monthly: { percent: 54, limited: false, resetsAt: BASE_NOW + 20 * 86400 * 1000 + 5000 },
    } }));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 0, "reset jitter must not alert");
    // real reset: later resetAt and usage dropped to 12% — rebaseline silently (no alert)
    inst.setResponse(makeResponse({ go: {
      rolling: { percent: 5, limited: false, resetsAt: BASE_NOW + 3600 * 1000 },
      weekly: { percent: 5, limited: false, resetsAt: BASE_NOW + 5 * 86400 * 1000 },
      monthly: { percent: 12, limited: false, resetsAt: BASE_NOW + 30 * 86400 * 1000 },
    } }));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 0, "reset transition must not alert");
    assert.equal(getMonth(inst).step, 10);
    assert.equal(getMonth(inst).lastPercent, 12);
    // then 22% same cycle -> alert 20
    inst.setResponse(makeResponse({ go: {
      rolling: { percent: 5, limited: false, resetsAt: BASE_NOW + 3600 * 1000 },
      weekly: { percent: 5, limited: false, resetsAt: BASE_NOW + 5 * 86400 * 1000 },
      monthly: { percent: 22, limited: false, resetsAt: BASE_NOW + 30 * 86400 * 1000 },
    } }));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 1);
    assert(inst.calls.toast[0].description.includes("порог 20%"));
    console.log("PASS 3 reset jitter, silent real reset and next threshold");
  }

  // 4. Invalid payload keeps previous good data and sets error
  {
    const inst = createInstance();
    await tick();
    const before = inst.slot.render(inst.view, {});
    const goodReset = getMonth(inst).reset;
    inst.setResponse(makeResponse({ go: {
      rolling: { percent: 15, limited: false, resetsAt: BASE_NOW + 1000 },
      weekly: { percent: 8, limited: false, resetsAt: BASE_NOW + 1000 },
      monthly: { percent: NaN, limited: false, resetsAt: BASE_NOW + 1000 },
    } }));
    await inst.command("refresh").run();
    await tick();
    const texts = inst.allTexts(inst.slot.render(inst.view, {}));
    assert(texts.some((t) => t.includes("ошибка обновления")), "stale indicator expected: " + JSON.stringify(texts));
    assert(texts.includes("40%"), "old good percentage should stay: " + JSON.stringify(texts));
    assert.equal(getMonth(inst).reset, goodReset);
    // invalid URL should be stripped
    inst.setResponse(makeResponse({ workspace: { id: "org_test", name: "x", usageURL: "javascript:alert(1)" } }));
    await inst.command("refresh").run();
    await tick();
    const details = inst.dialog.render(inst.view, {});
    const buttons = inst.collect(details).filter((n) => n.__ui === "button").map((n) => n.args[0].text);
    assert(!buttons.includes("Открыть Console"), "javascript URL must not produce Console button");
    assert.equal(inst.calls.external.length, 0);
    console.log("PASS 4 validation, stale data and URL check");
  }

  // 5. Single-flight: concurrent manual refreshes queue one extra request
  {
    const inst = createInstance({ deferRequests: true });
    await tick();
    assert.equal(inst.requestCount, 1);
    await inst.command("refresh").run();
    await inst.command("refresh").run();
    assert.equal(inst.requestCount, 1, "must not start parallel requests");
    inst.fireVisibility(true); // also in-flight; must not start parallel
    assert.equal(inst.requestCount, 1);
    inst.pendingRequests.shift().resolve();
    await tick();
    assert.equal(inst.requestCount, 2, "one queued manual refresh should run after the first completes");
    inst.pendingRequests.shift().resolve();
    await tick();
    assert.equal(inst.requestCount, 2);
    assert.equal(inst.calls.toast.length, 0);
    console.log("PASS 5 single-flight + queued manual refresh");
  }

  // 6. Dispose while a request is in flight: no state update, no alerts, no redraw
  {
    const inst = createInstance({ deferRequests: true });
    await tick();
    assert.equal(inst.requestCount, 1);
    inst.dispose();
    const changes = inst.getChangeCount();
    inst.pendingRequests.shift().resolve();
    await tick();
    assert.equal(inst.getChangeCount(), changes, "no redraw after dispose");
    assert.equal(inst.calls.toast.length, 0);
    assert.equal(inst.calls.notify.length, 0);
    // no poll scheduled after dispose
    assert(!inst.calls.delayed.some((h) => !h.cancelled), "no active poll after dispose");
    console.log("PASS 6 dispose during in-flight request");
  }

  // 7. Adaptive polling: hidden=300, >=90%=30, error backoff=120
  {
    const inst = createInstance();
    await tick();
    assert.equal(inst.calls.delayed[inst.calls.delayed.length - 1].seconds, 60);
    inst.fireVisibility(false);
    assert.equal(inst.calls.delayed[inst.calls.delayed.length - 1].seconds, 300);
    inst.fireVisibility(true);
    await tick();
    assert.equal(inst.calls.delayed[inst.calls.delayed.length - 1].seconds, 60);
    inst.setResponse(makeResponse({ go: {
      rolling: { percent: 95, limited: false, resetsAt: BASE_NOW + 1000 },
      weekly: { percent: 8, limited: false, resetsAt: BASE_NOW + 1000 },
      monthly: { percent: 40, limited: false, resetsAt: BASE_NOW + 1000 },
    } }));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.delayed[inst.calls.delayed.length - 1].seconds, 30);
    inst.setResponse({ ok: false, error: "boom" });
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.delayed[inst.calls.delayed.length - 1].seconds, 120);
    console.log("PASS 7 adaptive polling and error backoff");
  }

  // 8. Multiple budgets: picked one in bar, all in details
  {
    const budgets = [
      { id: "b1", limit: 5, spent: 1, resetsAt: BASE_NOW + 100000, shared: false, picked: false },
      { id: "b2", limit: 10, spent: 2, resetsAt: BASE_NOW + 200000, shared: true, picked: true },
    ];
    const inst = createInstance({ response: makeResponse({ budgets }) });
    await tick();
    const barTexts = inst.allTexts(inst.slot.render(inst.view, {}));
    assert(barTexts.includes("$2 / $10"), "bar uses picked budget: " + JSON.stringify(barTexts));
    const detailTexts = inst.allTexts(inst.dialog.render(inst.view, {}));
    assert(detailTexts.includes("$1 / $5") && detailTexts.includes("$2 / $10"), "details show all budgets: " + JSON.stringify(detailTexts));
    assert(detailTexts.includes("Бюджет 2"));
    console.log("PASS 8 multiple budgets");
  }

  // 9. Time text: under a minute / due
  {
    let now = BASE_NOW;
    const inst = createInstance({ response: makeResponse({ go: {
      rolling: { percent: 15, limited: false, resetsAt: now + 30000 },
      weekly: { percent: 8, limited: false, resetsAt: now },
      monthly: { percent: 40, limited: false, resetsAt: now + 26 * 86400 * 1000 },
    } }) });
    await tick();
    const texts = inst.allTexts(inst.slot.render(inst.view, {}));
    assert(texts.some((t) => t.includes("меньше чем через минуту")), "underMinute text: " + JSON.stringify(texts));
    assert(texts.some((t) => t.includes("уже скоро")), "due text: " + JSON.stringify(texts));
    console.log("PASS 9 under-minute and due reset text");
  }

  // 10. Alerts scoped by workspace: changing workspace resets silently
  {
    const inst = createInstance();
    await tick();
    inst.setResponse(makeResponse({ workspace: { id: "org_other", name: "other", usageURL: "https://opencode.ai/x" }, go: {
      rolling: { percent: 55, limited: false, resetsAt: BASE_NOW + 1000 },
      weekly: { percent: 55, limited: false, resetsAt: BASE_NOW + 1000 },
      monthly: { percent: 55, limited: false, resetsAt: BASE_NOW + 1000 },
    } }));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 0, "workspace change must baseline silently");
    assert.equal(inst.stores.alerts.workspaceId, "org_other");
    assert.equal(inst.stores.alerts.windows.monthly.step, 50);
    console.log("PASS 10 workspace-scoped alerts");
  }

  // 11. Constant resetsAt changes while usage rises must not suppress threshold alerts
  {
    const base = (percent, resetOffset) => makeResponse({ go: {
      rolling: { percent, limited: false, resetsAt: BASE_NOW + resetOffset },
      weekly: { percent: 5, limited: false, resetsAt: BASE_NOW + 5 * 86400 * 1000 },
      monthly: { percent: 5, limited: false, resetsAt: BASE_NOW + 20 * 86400 * 1000 },
    } });
    const inst = createInstance({ response: base(15, 100000) });
    await tick();
    for (const [pct, off, expectTotal] of [[21, 101000, 1], [26, 102000, 1], [31, 103000, 2], [35, 104000, 2], [41, 105000, 3]]) {
      inst.setResponse(base(pct, off));
      await inst.command("refresh").run();
      await tick();
      assert.equal(inst.calls.toast.length, expectTotal, `at ${pct}% expected ${expectTotal} alerts`);
      assert.equal(inst.stores.alerts.windows.rolling.step, Math.floor(pct / 10) * 10);
      assert.equal(inst.stores.alerts.windows.rolling.reset, BASE_NOW + off);
    }
    const titles = inst.calls.toast.map((t) => t.title);
    assert(titles.some((t) => t.includes("Скользящий") && t.includes("21%")));
    assert(titles.some((t) => t.includes("Скользящий") && t.includes("31%")));
    assert(titles.some((t) => t.includes("Скользящий") && t.includes("41%")));
    console.log("PASS 11 constantly changing resetsAt does not suppress threshold alerts");
  }

  // 12. limited:true below 100% and simultaneous threshold crossing: exactly one exhaustion alert
  {
    const resp = (pct, limited) => makeResponse({ go: {
      rolling: { percent: 5, limited: false, resetsAt: BASE_NOW + 3600 * 1000 },
      weekly: { percent: 5, limited: false, resetsAt: BASE_NOW + 5 * 86400 * 1000 },
      monthly: { percent: pct, limited, resetsAt: BASE_NOW + 20 * 86400 * 1000 },
    } });
    const inst = createInstance({ response: resp(60, false) });
    await tick();
    inst.setResponse(resp(72, true)); // crosses 70 and becomes limited at once
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 1, "one alert for simultaneous threshold + limited");
    assert(inst.calls.toast[0].title.includes("исчерпан"), "exhaustion title: " + inst.calls.toast[0].title);
    assert(inst.calls.toast[0].description.includes("72%"));
    assert(inst.calls.notify.length === 1 && inst.calls.notify[0].title.includes("исчерпан"));
    assert.equal(getMonth(inst).limited, true);
    assert.equal(getMonth(inst).step, 70);
    inst.setResponse(resp(72, true));
    await inst.command("refresh").run(); await tick();
    assert.equal(inst.calls.toast.length, 1);
    inst.setResponse(resp(82, true));
    await inst.command("refresh").run(); await tick();
    assert.equal(inst.calls.toast.length, 1);
    assert.equal(getMonth(inst).step, 80);
    inst.setResponse(resp(82, false));
    await inst.command("refresh").run(); await tick();
    assert.equal(inst.calls.toast.length, 1);
    assert.equal(getMonth(inst).limited, false);
    inst.setResponse(resp(92, false));
    await inst.command("refresh").run(); await tick();
    assert.equal(inst.calls.toast.length, 2);
    assert(inst.calls.toast[1].description.includes("порог 90%"));
    // limited flips at the same threshold step
    const inst2 = createInstance({ response: resp(40, false) });
    await tick();
    inst2.setResponse(resp(45, true));
    await inst2.command("refresh").run(); await tick();
    assert.equal(inst2.calls.toast.length, 1);
    assert(inst2.calls.toast[0].title.includes("исчерпан"));
    assert(inst2.calls.toast[0].description.includes("45%"));
    console.log("PASS 12 limited below 100% and no duplicate with threshold crossing");
  }

  // 13. Restart with saved store: hidden state persists, no duplicate alerts
  {
    const now = BASE_NOW;
    const savedAlerts = { workspaceId: "org_test", windows: {
      rolling: { step: 10, reset: now + 2 * 3600 * 1000, lastPercent: 15, limited: false },
      weekly: { step: 0, reset: now + 6 * 86400 * 1000, lastPercent: 8, limited: false },
      monthly: { step: 40, reset: now + 26 * 86400 * 1000, lastPercent: 40, limited: false },
    } };
    const inst = createInstance({ response: makeResponse(), initialStores: { visible: false, alertsEnabled: true, alerts: savedAlerts } });
    await tick();
    assert.equal(inst.stores.visible, false);
    assert.equal(inst.slot.render(inst.view, {}), null);
    assert.equal(inst.calls.toast.length, 0, "restart must not repeat alerts");
    const item = inst.titlebar.show();
    assert(item && item.label.includes("15%·8%·40%"));
    inst.command("toggle").run();
    assert.equal(inst.stores.visible, true);
    // legacy alerts entries without the limited field remain compatible
    const legacy = { workspaceId: "org_test", windows: {
      rolling: { step: 10, reset: now + 2 * 3600 * 1000, lastPercent: 15 },
      weekly: { step: 0, reset: now + 6 * 86400 * 1000, lastPercent: 8 },
      monthly: { step: 40, reset: now + 26 * 86400 * 1000, lastPercent: 40 },
    } };
    const inst3 = createInstance({ response: makeResponse(), initialStores: { alerts: legacy } });
    await tick();
    assert.equal(inst3.calls.toast.length, 0);
    console.log("PASS 13 restart persistence, hidden state and legacy alerts");
  }

  // 14. Rolling decrease with moved resetsAt must not false-alert
  {
    const goAt = (rollingPct, resetOffset) => makeResponse({ go: {
      rolling: { percent: rollingPct, limited: false, resetsAt: BASE_NOW + resetOffset },
      weekly: { percent: 5, limited: false, resetsAt: BASE_NOW + 5 * 86400 * 1000 },
      monthly: { percent: 5, limited: false, resetsAt: BASE_NOW + 20 * 86400 * 1000 },
    } });
    const inst = createInstance({ response: goAt(55, 18000000) });
    await tick();
    assert.equal(inst.calls.toast.length, 0);
    inst.setResponse(goAt(45, 18100000));
    await inst.command("refresh").run(); await tick();
    assert.equal(inst.calls.toast.length, 0, "rolling decrease with moved resetsAt must stay silent");
    assert.equal(inst.stores.alerts.windows.rolling.step, 40);
    assert.equal(inst.stores.alerts.windows.rolling.reset, BASE_NOW + 18100000);
    inst.setResponse(goAt(51, 18100000));
    await inst.command("refresh").run(); await tick();
    assert.equal(inst.calls.toast.length, 1);
    assert(inst.calls.toast[0].description.includes("порог 50%"));
    console.log("PASS 14 rolling decrease with moved resetsAt");
  }

  // 15. Weekly/monthly reset change is a new period even when usage grows: silent rebaseline
  {
    const resp = (weeklyPct, weeklyReset, monthlyPct, monthlyReset) => makeResponse({ go: {
      rolling: { percent: 5, limited: false, resetsAt: BASE_NOW + 3600 * 1000 },
      weekly: { percent: weeklyPct, limited: false, resetsAt: weeklyReset },
      monthly: { percent: monthlyPct, limited: false, resetsAt: monthlyReset },
    } });
    const inst = createInstance({ response: resp(35, BASE_NOW + 6 * 86400 * 1000, 40, BASE_NOW + 26 * 86400 * 1000) });
    await tick();
    assert.equal(inst.calls.toast.length, 0);
    // New weekly/monthly periods started while away; usage is already higher than before.
    inst.setResponse(resp(72, BASE_NOW + 13 * 86400 * 1000, 64, BASE_NOW + 31 * 86400 * 1000));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 0, "new weekly/monthly period must rebaseline silently");
    assert.equal(inst.stores.alerts.windows.weekly.step, 70);
    assert.equal(inst.stores.alerts.windows.monthly.step, 60);
    // Same period, usage grows further -> normal threshold alerts.
    inst.setResponse(resp(81, BASE_NOW + 13 * 86400 * 1000, 71, BASE_NOW + 31 * 86400 * 1000));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 2, "same-period growth must still alert");
    assert(inst.calls.toast.some((t) => t.description.includes("порог 80%")));
    assert(inst.calls.toast.some((t) => t.description.includes("порог 70%")));
    console.log("PASS 15 weekly/monthly new period with growing usage");
  }

  // 16. First run with an already exhausted limit fires one exhaustion alert, then stays quiet
  {
    const resp = makeResponse({ go: {
      rolling: { percent: 15, limited: false, resetsAt: BASE_NOW + 2 * 3600 * 1000 },
      weekly: { percent: 8, limited: false, resetsAt: BASE_NOW + 6 * 86400 * 1000 },
      monthly: { percent: 72, limited: true, resetsAt: BASE_NOW + 20 * 86400 * 1000 },
    } });
    const inst = createInstance({ response: resp });
    await tick();
    assert.equal(inst.calls.toast.length, 1, "first run with limited:true must alert once");
    assert(inst.calls.toast[0].title.includes("исчерпан"), "exhaustion title: " + inst.calls.toast[0].title);
    assert.equal(inst.calls.notify.length, 1);
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 1, "repeated fetch must not duplicate the exhaustion alert");
    console.log("PASS 16 first run with exhausted limit");
  }

  // 17. Workspace A -> B -> A keeps independent per-workspace alert history
  {
    const ws = (id) => ({ id, name: id, usageURL: "https://opencode.ai/console/" + id });
    const resp = (id, pct) => makeResponse({ workspace: ws(id), go: {
      rolling: { percent: 5, limited: false, resetsAt: BASE_NOW + 3600 * 1000 },
      weekly: { percent: 5, limited: false, resetsAt: BASE_NOW + 5 * 86400 * 1000 },
      monthly: { percent: pct, limited: false, resetsAt: BASE_NOW + 20 * 86400 * 1000 },
    } });
    const inst = createInstance({ response: resp("org_a", 55) });
    await tick();
    assert.equal(inst.calls.toast.length, 0);
    inst.setResponse(resp("org_b", 12));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 0, "switching to B baselines silently");
    assert.equal(inst.stores.alerts.workspaceId, "org_b");
    inst.setResponse(resp("org_a", 62));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 1, "A history must survive A -> B -> A");
    assert(inst.calls.toast[0].description.includes("порог 60%"));
    assert.equal(inst.stores.alerts.workspaceId, "org_a");
    assert.equal(inst.stores.alerts.windows.monthly.step, 60);
    inst.setResponse(resp("org_b", 25));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 2, "B history must survive too");
    assert(inst.calls.toast[1].description.includes("порог 20%"));
    assert.equal(inst.stores.alerts.windows.monthly.step, 20);
    console.log("PASS 17 workspace A -> B -> A history");
  }

  // 18. Console link: only https URLs on opencode.ai (or subdomains) are allowed
  {
    const withUrl = (usageURL) => makeResponse({ workspace: { id: "org_test", name: "x", usageURL } });
    const consoleButton = (inst) => {
      const details = inst.dialog.render(inst.view, {});
      return inst.collect(details).filter((n) => n.__ui === "button").find((n) => n.args[0].text === "Открыть Console");
    };
    const inst = createInstance({ response: withUrl("https://evil.example/console/org_test") });
    await tick();
    assert.equal(consoleButton(inst), undefined, "third-party domain must not produce Console button");
    inst.setResponse(withUrl("https://opencode.ai.evil.example/console"));
    await inst.command("refresh").run();
    await tick();
    assert.equal(consoleButton(inst), undefined, "lookalike domain must not produce Console button");
    inst.setResponse(withUrl("http://opencode.ai/console/org_test"));
    await inst.command("refresh").run();
    await tick();
    assert.equal(consoleButton(inst), undefined, "plain http must not produce Console button");
    inst.setResponse(withUrl("https://console.opencode.ai/activity/overview"));
    await inst.command("refresh").run();
    await tick();
    const ok = consoleButton(inst);
    assert(ok, "valid https opencode.ai subdomain must produce Console button");
    ok.args[0].onPress();
    assert.equal(inst.calls.external.length, 1);
    assert.equal(inst.calls.external[0], "https://console.opencode.ai/activity/overview");
    console.log("PASS 18 console URL allowlist");
  }

  // 19. Percent display uses the same floor as threshold steps: 99.6% is 99%, not 100%
  {
    const resp = (pct, limited = false) => makeResponse({ go: {
      rolling: { percent: pct, limited, resetsAt: BASE_NOW + 2 * 3600 * 1000 },
      weekly: { percent: 8, limited: false, resetsAt: BASE_NOW + 6 * 86400 * 1000 },
      monthly: { percent: 40, limited: false, resetsAt: BASE_NOW + 26 * 86400 * 1000 },
    } });
    const inst = createInstance({ response: resp(99.6) });
    await tick();
    const texts = inst.allTexts(inst.slot.render(inst.view, {}));
    assert(texts.includes("99%"), "99.6% must display as 99%, got " + JSON.stringify(texts));
    assert(!texts.includes("100%"), "99.6% must not display as 100%");
    assert(texts.includes("Использовано 99% · осталось 1%"), "tooltip must show 99% used / 1% left: " + JSON.stringify(texts));
    assert.equal(inst.calls.toast.length, 0, "99.6% must not fire the 100% threshold alert");
    assert.equal(inst.stores.alerts.windows.rolling.step, 90);
    inst.setResponse(resp(100));
    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.toast.length, 1, "100% must fire the 100% threshold alert");
    assert(inst.calls.toast[0].description.includes("порог 100%"));

    const low = createInstance({ response: resp(9.6) });
    await tick();
    const lowTexts = low.allTexts(low.slot.render(low.view, {}));
    assert(lowTexts.includes("9%"), "9.6% must display as 9%, got " + JSON.stringify(lowTexts));
    assert(!lowTexts.includes("10%"), "9.6% must not display as 10%");
    assert.equal(low.calls.toast.length, 0);
    low.setResponse(resp(10));
    await low.command("refresh").run();
    await tick();
    assert.equal(low.calls.toast.length, 1, "10% must fire the 10% threshold alert");
    console.log("PASS 19 percent display matches threshold floor");
  }

  // 20. @opencode/plugin dependency is pinned to an exact version
  {
    const pkg = require("./package.json");
    const dep = pkg.dependencies && pkg.dependencies["@opencode/plugin"];
    assert.match(String(dep), /^\d+\.\d+\.\d+$/, "SDK dependency must be pinned, got " + dep);
    console.log("PASS 20 pinned SDK dependency");
  }

  // 21. GUI padding uses the documented `pad` prop, never the ignored `p` prop.
  {
    const guiText = fs.readFileSync(PLUGIN, "utf8");
    assert.equal(/(?:^|[{,\s])p\s*:\s*\d/.test(guiText), false, "gui/init.js must use `pad`, not the unknown `p` prop");
    assert.ok(guiText.includes("pad: 16"), "details padding should use pad: 16");
    console.log("PASS 21 GUI padding uses pad instead of unknown p prop");
  }

  // 22. A zero-limit budget shows raw amounts and an unknown percentage, never a fake 0%.
  {
    const inst = createInstance({ response: makeResponse({ budgets: [
      { id: "zero", limit: 0, spent: 3, resetsAt: BASE_NOW + 100000, shared: true, picked: true },
    ] }) });
    await tick();
    const tree = inst.slot.render(inst.view, {});
    const texts = inst.allTexts(tree);
    assert.ok(texts.includes("Бюджет"), "budget label present");
    assert.ok(texts.includes("$3 / $0"), "raw amounts shown: " + JSON.stringify(texts));
    assert.ok(texts.includes("—"), "unknown percent marker shown: " + JSON.stringify(texts));
    const bars = inst.collect(tree).filter((n) => n.__ui === "progressBar");
    assert.equal(bars.length, 3, "zero budget must not draw a 0% progress bar");
    assert.ok(texts.includes("Лимит 0: израсходовано $3, процент не определяется"), "zero-limit tooltip: " + JSON.stringify(texts));
    const detailTexts = inst.allTexts(inst.dialog.render(inst.view, {}));
    assert.ok(detailTexts.includes("Лимит 0: израсходовано $3, остаток и процент не определяются"), "zero-limit details: " + JSON.stringify(detailTexts));
    assert.ok(!detailTexts.some((t) => t.includes("из $0 · осталось $0")), "must not claim a meaningful $0 left");
    console.log("PASS 22 zero-limit budget shows no fake 0%");
  }

  // 23. Two windows sharing the Store claim one alert id once (no duplicate toast/notification).
  {
    const resetRolling = BASE_NOW + 2 * 3600 * 1000;
    const resetWeekly = BASE_NOW + 6 * 86400 * 1000;
    const resetMonthly = BASE_NOW + 26 * 86400 * 1000;
    const wins = {
      rolling: { step: 10, reset: resetRolling, lastPercent: 15, limited: false },
      weekly: { step: 0, reset: resetWeekly, lastPercent: 8, limited: false },
      monthly: { step: 50, reset: resetMonthly, lastPercent: 52, limited: false },
    };
    const makeAlerts = () => ({ workspaceId: "org_test", windows: JSON.parse(JSON.stringify(wins)), workspaces: { "w:org_test": JSON.parse(JSON.stringify(wins)) } });
    const crossing = makeResponse({ go: {
      rolling: { percent: 15, limited: false, resetsAt: resetRolling },
      weekly: { percent: 8, limited: false, resetsAt: resetWeekly },
      monthly: { percent: 63, limited: false, resetsAt: resetMonthly },
    } });
    const sharedStores = {};
    const a = createInstance({ response: crossing, initialStores: { alerts: makeAlerts() }, sharedStores, sharedStoreNames: ["alertClaims"] });
    const b = createInstance({ response: crossing, initialStores: { alerts: makeAlerts() }, sharedStores, sharedStoreNames: ["alertClaims"] });
    await tick();
    assert.equal(a.calls.toast.length + b.calls.toast.length, 1, "the same threshold must show one toast across two windows");
    assert.equal(a.calls.notify.length + b.calls.notify.length, 1, "the same threshold must send one system notification");
    assert.ok(Object.keys(sharedStores.alertClaims || {}).some((id) => id.includes(":monthly:60:")), "shared claim id recorded");
    console.log("PASS 23 shared alert claims prevent cross-window duplicate alerts");
  }

  // 24. ChatGPT via Codex CLI payload parsing: duration-based windows, resets, blocked flags
  {
    const NOW = Date.parse("2026-09-01T12:00:00.000Z");
    const snapshot = {
      planType: "plus",
      primary: { usedPercent: 15, windowDurationMins: 300, resetsAt: 1798147301 },
      secondary: { usedPercent: 31, windowDurationMins: 10080, resetsAt: 1798335930 },
      rateLimitReachedType: null,
      spendControlReached: false,
    };
    const parsed = providerLimits.parseCodexRateLimitsResponse(
      { ordinaryUsageAllowed: true, rateLimits: snapshot, rateLimitsByLimitId: { codex: snapshot } },
      NOW,
    );
    assert.equal(parsed.rolling.percent, 15);
    assert.equal(parsed.rolling.resetsAt, 1798147301 * 1000);
    assert.equal(parsed.rolling.limited, false);
    assert.equal(parsed.weekly.percent, 31);
    assert.equal(parsed.weekly.resetsAt, 1798335930 * 1000);
    assert.equal(parsed.weekly.limited, false);

    const weeklyOnly = providerLimits.parseCodexRateLimitsResponse(
      {
        ordinaryUsageAllowed: true,
        rateLimits: {
          primary: { usedPercent: 66, windowDurationMins: 10080, resetsAt: 1798335930 },
          secondary: null,
        },
      },
      NOW,
    );
    assert.equal(weeklyOnly.rolling, undefined, "Pro weekly-only plan must not mislabel weekly as rolling");
    assert.equal(weeklyOnly.weekly.percent, 66);

    const reordered = providerLimits.parseCodexRateLimitsResponse(
      {
        rateLimits: {
          primary: { usedPercent: 41, windowDurationMins: 10080 },
          secondary: { usedPercent: 7, windowDurationMins: 300 },
        },
      },
      NOW,
    );
    assert.equal(reordered.rolling.percent, 7);
    assert.equal(reordered.weekly.percent, 41);

    const byIdOnly = providerLimits.parseCodexRateLimitsResponse(
      { rateLimitsByLimitId: { other: null, codex: { primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: 1798147301 } } } },
      NOW,
    );
    assert.equal(byIdOnly.rolling.percent, 12);
    assert.equal(byIdOnly.weekly, undefined);

    const blocked = providerLimits.parseCodexRateLimitsResponse(
      {
        ordinaryUsageAllowed: false,
        rateLimits: { primary: { usedPercent: 150, windowDurationMins: 300 }, rateLimitReachedType: "rate_limit_reached" },
      },
      NOW,
    );
    assert.equal(blocked.rolling.percent, 100);
    assert.equal(blocked.rolling.limited, true);
    assert.equal(providerLimits.parseCodexRateLimitsResponse({}, NOW), null);
    assert.equal(providerLimits.parseCodexRateLimitsResponse({ rateLimits: { primary: { windowDurationMins: 300 } } }, NOW), null);
    console.log("PASS 24 ChatGPT Codex CLI payload parsing and window classification");
  }

  // 25. Server service: CommandCode CLI API and ChatGPT via local official Codex CLI app-server
  {
    const T1 = BASE_NOW + 5 * 3600 * 1000;
    const T2 = BASE_NOW + 6 * 86400 * 1000;
    const fetchCalls = [];
    const response = (status, body) => ({ status, json: async () => body });
    const resolveCalls = [];
    const ctx = {
      integration: {
        connection: {
          active: async (id) => {
            if (id === "commandcode") return { type: "credential", id: "c1", method: "key" };
            if (id === "openai") return { type: "credential", id: "o1", method: "oauth" };
            return undefined;
          },
          resolve: async (conn) => {
            resolveCalls.push(conn.id);
            if (conn.id === "c1") return { type: "key", key: "cc-secret-token" };
            throw new Error("OpenAI credential must not be resolved");
          },
        },
      },
    };
    const fetchImpl = async (url, opts) => {
      fetchCalls.push({ url, method: opts.method, headers: { ...opts.headers }, redirect: opts.redirect });
      if (url === "https://api.commandcode.ai/alpha/whoami?limits=1") {
        return response(200, { success: true, data: { org: { id: "org_abc" } } });
      }
      if (url === "https://api.commandcode.ai/alpha/billing/credits?orgId=org_abc") {
        return response(200, {
          windowLimits: { fiveHour: { used: 40, cap: 100, resetAt: T1 }, weekly: { used: 20, cap: 100, resetAt: T2 } },
          credits: { monthlyCredits: 30, purchasedCredits: 0, freeCredits: 10 },
        });
      }
      if (url === "https://api.commandcode.ai/alpha/usage/summary?orgId=org_abc") {
        return response(200, { totalCredits: 10 });
      }
      throw new Error("unexpected url " + url);
    };
    const codexCalls = [];
    let codexResult = { meters: { rolling: { percent: 15, limited: false, resetsAt: T1 }, weekly: { percent: 31, limited: false, resetsAt: T2 } } };
    const readCodexLimits = async (deps) => {
      codexCalls.push(deps.timeoutMs);
      return codexResult;
    };
    let fakeNow = 1000000;
    const service = providerLimits.createLimitsService(ctx, {
      fetchImpl,
      readCodexLimits,
      now: () => fakeNow,
      timeoutMs: 1000,
    });
    const snap = await service.getLimits({ refresh: false });
    assert.equal(typeof snap.fetchedAt, "number");
    const cc = snap.providers.find((p) => p.id === "commandcode");
    const oa = snap.providers.find((p) => p.id === "openai");
    assert.equal(cc.status, "ok");
    assert.equal(cc.meters.rolling.percent, 40);
    assert.equal(cc.meters.weekly.percent, 20);
    assert.equal(cc.meters.monthly.percent, 20);
    assert.equal(oa.status, "ok");
    assert.equal(oa.meters.rolling.percent, 15);
    assert.equal(oa.meters.weekly.percent, 31);
    assert.equal(fetchCalls.length, 3, "only CommandCode is queried over HTTP");
    assert.ok(fetchCalls.every((c) => c.url.startsWith("https://api.commandcode.ai/")));
    assert.ok(fetchCalls.every((c) => c.headers.Authorization === "Bearer cc-secret-token"));
    assert.ok(fetchCalls.every((c) => c.redirect === "error"));
    assert.equal(codexCalls.length, 1, "ChatGPT limits come from the Codex CLI dependency");
    assert.deepEqual(resolveCalls, ["c1"], "only the CommandCode key is resolved; OpenAI credential is never touched");
    assert.ok(!JSON.stringify(snap).includes("cc-secret-token"));

    await service.getLimits({ refresh: false });
    assert.equal(fetchCalls.length, 3, "second non-refresh call uses the cache");
    fakeNow += 30000;
    await service.getLimits({ refresh: false });
    assert.equal(fetchCalls.length, 6, "cache expires after 30 seconds");
    await service.getLimits({ refresh: true });
    assert.equal(fetchCalls.length, 9, "refresh bypasses the cache");
    assert.equal(codexCalls.length, 3, "Codex CLI is called on initial load, cache expiry and refresh");
    console.log("PASS 25 service combines CommandCode CLI API with ChatGPT Codex CLI app-server");
  }

  // 26. GUI unavailable provider tabs and exact official links
  {
    const rpcPayload = {
      fetchedAt: BASE_NOW,
      providers: [
        { id: "commandcode", label: "CommandCode", status: "unavailable", error: "HTTP 500" },
        { id: "openai", label: "ChatGPT", status: "unavailable", error: "codex_cli_unavailable" },
      ],
    };
    const inst = createInstance({ rpc: async () => ({ ok: true, json: { output: rpcPayload } }) });
    await tick();
    let tree = inst.slot.render(inst.view, {});
    let tabs = inst.collect(tree).filter((n) => n.__ui === "tabs");
    assert.equal(tabs.length, 1);
    assert.deepEqual(
      tabs[0].args[0].items.map((i) => i.id),
      ["opencode-go", "commandcode", "openai"],
    );
    assert.deepEqual(
      tabs[0].args[0].items.map((i) => i.label),
      ["OpenCode Go", "CommandCode", "ChatGPT"],
    );
    tabs[0].args[0].onChange({ value: "commandcode" });
    assert.equal(inst.stores.selectedProvider, "commandcode");
    tree = inst.slot.render(inst.view, {});
    let texts = inst.allTexts(tree);
    assert.ok(
      texts.includes("Лимиты сейчас недоступны"),
      "bar must state limits are not available right now: " + JSON.stringify(texts),
    );
    assert(!texts.includes("$0 / $10"), "Go Console budget is not shown for CommandCode");
    const ccDetails = inst.dialog.render(inst.view, {});
    const ccTexts = inst.allTexts(ccDetails);
    assert.ok(ccTexts.some((t) => t.includes("Лимиты CommandCode читаются через CLI-API CommandCode")));
    assert.ok(ccTexts.some((t) => t.includes("не читает файлы токенов")));
    const reasonNode = inst
      .collect(ccDetails)
      .find((n) => n.__ui === "text" && n.args[0].includes("Лимиты CommandCode читаются"));
    assert.equal(reasonNode.args[1].wrap, true, "long explanations must wrap");
    assert.equal(reasonNode.args[1].w, "full", "long explanations must use the full dialog width");
    const ccLink = inst
      .collect(ccDetails)
      .filter((n) => n.__ui === "button")
      .find((b) => b.args[0].text === "Открыть документацию CommandCode");
    assert.ok(ccLink, "CommandCode docs button expected");
    ccLink.args[0].onPress();
    assert.equal(inst.calls.external[0], "https://commandcode.ai/docs/resources/usage-limits");

    const openAiTab = inst.collect(tree).filter((n) => n.__ui === "tabs")[0].args[0];
    openAiTab.onChange({ value: "openai" });
    assert.equal(inst.stores.selectedProvider, "openai");
    const oaDetails = inst.dialog.render(inst.view, {});
    const oaTexts = inst.allTexts(oaDetails);
    assert.ok(oaTexts.some((t) => t.includes("Лимиты ChatGPT берутся из локального официального Codex CLI")));
    const oaLink = inst
      .collect(oaDetails)
      .filter((n) => n.__ui === "button")
      .find((b) => b.args[0].text === "Открыть ChatGPT → Использование");
    assert.ok(oaLink, "ChatGPT official usage link expected");
    oaLink.args[0].onPress();
    assert.equal(inst.calls.external[1], "https://chatgpt.com/settings/usage");
    const oaBar = inst.allTexts(inst.slot.render(inst.view, {}));
    assert.ok(oaBar.includes("Лимиты сейчас недоступны"));
    assert.equal(inst.calls.toast.length, 0);

    const persisted = createInstance({
      rpc: async () => ({ ok: true, json: { output: rpcPayload } }),
      initialStores: { visible: true, alertsEnabled: true, alerts: {}, selectedProvider: "openai" },
    });
    await tick();
    const pTabs = persisted.collect(persisted.slot.render(persisted.view, {})).filter((n) => n.__ui === "tabs");
    assert.equal(pTabs[0].args[0].value, "openai", "unavailable provider selection persists in Store");
    console.log("PASS 26 GUI unavailable provider tabs, wrapping and exact official links");
  }

  // 27. Provider source guard: ChatGPT only through Codex CLI, no token files or direct ChatGPT URLs
  {
    const providerText = fs.readFileSync(path.join(__dirname, "src", "provider-limits.mjs"), "utf8");
    for (const forbidden of [
      "wham/usage",
      "chatgpt.com/backend-api",
      ".codex/auth.json",
      "auth.json",
      "OPENAI_API_KEY",
      "refresh_token",
      "readFile",
    ]) {
      assert.equal(providerText.includes(forbidden), false, "provider source must not contain " + forbidden);
    }
    assert.ok(providerText.includes("app-server"), "ChatGPT uses the official Codex CLI app-server");
    assert.ok(providerText.includes("account/rateLimits/read"));
    assert.ok(providerText.includes("api.commandcode.ai"));
    assert.ok(providerText.includes("/alpha/whoami"));
    const guiText = fs.readFileSync(PLUGIN, "utf8");
    assert.ok(guiText.includes('"https://chatgpt.com/settings/usage"'));
    assert.ok(guiText.includes('"https://commandcode.ai/docs/resources/usage-limits"'));
    assert.ok(guiText.includes("isAllowedConsoleUrl"));
    const rpcText = fs.readFileSync(path.join(__dirname, "src", "rpc.mjs"), "utf8");
    assert.ok(rpcText.includes('"unavailable"'));
    console.log("PASS 27 provider source guard: Codex CLI only for ChatGPT, no token-file reads");
  }

  // 28. GUI provider switcher: tabs, selection persistence, RPC refresh and provider-specific details
  {
    const rpcPayload = {
      fetchedAt: BASE_NOW,
      providers: [
        {
          id: "commandcode",
          label: "CommandCode",
          status: "ok",
          meters: {
            rolling: { percent: 63, limited: false, resetsAt: BASE_NOW + 2 * 3600 * 1000 },
            weekly: { percent: 41, limited: false, resetsAt: BASE_NOW + 5 * 86400 * 1000 },
            monthly: { percent: 27, limited: false },
          },
        },
        {
          id: "openai",
          label: "ChatGPT",
          status: "ok",
          meters: {
            rolling: { percent: 12, limited: false, resetsAt: BASE_NOW + 3 * 3600 * 1000 },
            weekly: { percent: 38, limited: false, resetsAt: BASE_NOW + 6 * 86400 * 1000 },
          },
        },
        { id: "ignored", label: "Ignored", status: "missing" },
      ],
    };
    let rpcResponse = rpcPayload;
    const inst = createInstance({ rpc: async () => ({ ok: true, json: { output: rpcResponse } }) });
    await tick();
    assert.equal(inst.calls.rpc.length, 1);
    assert.equal(inst.calls.rpc[0].rpcId, "goUsagePin");
    assert.equal(inst.calls.rpc[0].method, "getLimits");
    assert.equal(inst.calls.rpc[0].input.refresh, false);
    assert.equal(inst.stores.selectedProvider, "opencode-go", "OpenCode Go stays the default provider");

    let tree = inst.slot.render(inst.view, {});
    let tabs = inst.collect(tree).filter((n) => n.__ui === "tabs");
    assert.equal(tabs.length, 1, "multiple providers render one switcher");
    assert.deepEqual(tabs[0].args[0].items.map((i) => i.id), ["opencode-go", "commandcode", "openai"]);
    assert.deepEqual(tabs[0].args[0].items.map((i) => i.label), ["OpenCode Go", "CommandCode", "ChatGPT"]);
    assert.equal(tabs[0].args[0].value, "opencode-go");
    let texts = inst.allTexts(tree);
    for (const t of ["15%", "8%", "40%", "$0 / $10"]) {
      assert(texts.includes(t), "Go bar with switcher should include " + t + ": " + JSON.stringify(texts));
    }

    tabs[0].args[0].onChange({ value: "commandcode" });
    assert.equal(inst.stores.selectedProvider, "commandcode");
    tree = inst.slot.render(inst.view, {});
    tabs = inst.collect(tree).filter((n) => n.__ui === "tabs");
    assert.equal(tabs[0].args[0].value, "commandcode");
    texts = inst.allTexts(tree);
    for (const t of ["63%", "41%", "27%"]) {
      assert(texts.includes(t), "CommandCode bar should include " + t + ": " + JSON.stringify(texts));
    }
    assert(!texts.includes("$0 / $10"), "Go Console budget is not shown for CommandCode");
    const details = inst.dialog.render(inst.view, {});
    const detailTexts = inst.allTexts(details);
    assert.ok(detailTexts.includes("Время сброса не сообщается"), "monthly without reset time shows honest note");
    assert.ok(detailTexts.some((t) => t.includes("пока поддерживаются только для OpenCode Go")));
    const actions = inst.collect(details).filter((n) => n.__ui === "button").map((n) => n.args[0].text);
    assert(!actions.includes("Открыть Console"), "Console button belongs to OpenCode Go only");

    const detailTabs = inst.collect(details).filter((n) => n.__ui === "tabs")[0];
    detailTabs.args[0].onChange({ value: "openai" });
    assert.equal(inst.stores.selectedProvider, "openai");
    tree = inst.slot.render(inst.view, {});
    texts = inst.allTexts(tree);
    for (const t of ["12%", "38%"]) assert(texts.includes(t), "ChatGPT bar should include " + t + ": " + JSON.stringify(texts));
    const openaiTab = inst.collect(tree).filter((n) => n.__ui === "tabs")[0].args[0];
    assert.equal(openaiTab.items.find((i) => i.id === "openai").label, "ChatGPT");

    await inst.command("refresh").run();
    await tick();
    assert.equal(inst.calls.rpc[inst.calls.rpc.length - 1].input.refresh, true, "manual refresh asks RPC for fresh limits");

    const persisted = createInstance({
      rpc: async () => ({ ok: true, json: { output: rpcPayload } }),
      initialStores: { visible: true, alertsEnabled: true, alerts: {}, selectedProvider: "commandcode" },
    });
    await tick();
    tree = persisted.slot.render(persisted.view, {});
    tabs = persisted.collect(tree).filter((n) => n.__ui === "tabs");
    assert.equal(tabs[0].args[0].value, "commandcode", "selected provider persists in Store");
    const fallback = createInstance({
      rpc: async () => ({ ok: true, json: { output: rpcPayload } }),
      initialStores: { visible: true, alertsEnabled: true, alerts: {}, selectedProvider: "gone-provider" },
    });
    await tick();
    tree = fallback.slot.render(fallback.view, {});
    tabs = fallback.collect(tree).filter((n) => n.__ui === "tabs");
    assert.equal(tabs[0].args[0].value, "opencode-go", "missing saved provider falls back to the first available");
    console.log("PASS 28 GUI provider tabs, selection, persistence, RPC refresh and details");
  }

  // 29. GUI stale provider data, removed connection fallback and RPC failure isolation
  {
    let rpcPayload = {
      fetchedAt: BASE_NOW,
      providers: [
        {
          id: "commandcode",
          label: "CommandCode",
          status: "ok",
          meters: { rolling: { percent: 55, limited: false, resetsAt: BASE_NOW + 3600000 } },
        },
      ],
    };
    const inst = createInstance({
      rpc: async () => ({ ok: true, json: { output: rpcPayload } }),
      initialStores: { visible: true, alertsEnabled: true, alerts: {}, selectedProvider: "commandcode" },
    });
    await tick();
    let texts = inst.allTexts(inst.slot.render(inst.view, {}));
    assert(texts.includes("55%"));
    rpcPayload = {
      fetchedAt: BASE_NOW + 1000,
      providers: [{ id: "commandcode", label: "CommandCode", status: "error", error: "HTTP 500" }],
    };
    await inst.command("refresh").run();
    await tick();
    texts = inst.allTexts(inst.slot.render(inst.view, {}));
    assert.ok(texts.includes("55%"), "last good provider data stays visible on refresh error");
    assert.ok(texts.some((t) => t.includes("ошибка обновления")), "stale indicator expected: " + JSON.stringify(texts));
    let detailTexts = inst.allTexts(inst.dialog.render(inst.view, {}));
    assert.ok(detailTexts.some((t) => t.includes("показаны последние полученные данные")));

    rpcPayload = {
      fetchedAt: BASE_NOW + 2000,
      providers: [{ id: "commandcode", label: "CommandCode", status: "missing" }],
    };
    await inst.command("refresh").run();
    await tick();
    texts = inst.allTexts(inst.slot.render(inst.view, {}));
    assert.ok(texts.includes("15%"), "removed connection falls back to Go: " + JSON.stringify(texts));
    assert.ok(!inst.collect(inst.slot.render(inst.view, {})).some((n) => n.__ui === "tabs"), "single available provider hides tabs");

    const isolated = createInstance({
      rpc: async () => ({ ok: false, error: "rpc unavailable" }),
      initialStores: { visible: true, alertsEnabled: true, alerts: {}, selectedProvider: "opencode-go" },
    });
    await tick();
    isolated.setResponse(makeResponse({ go: {
      rolling: { percent: 21, limited: false, resetsAt: BASE_NOW + 2 * 3600 * 1000 },
      weekly: { percent: 8, limited: false, resetsAt: BASE_NOW + 6 * 86400 * 1000 },
      monthly: { percent: 40, limited: false, resetsAt: BASE_NOW + 26 * 86400 * 1000 },
    } }));
    await isolated.command("refresh").run();
    await tick();
    texts = isolated.allTexts(isolated.slot.render(isolated.view, {}));
    assert(texts.includes("21%"), "Go limits still refresh when the provider RPC fails");
    assert.equal(isolated.calls.toast.length, 1, "Go threshold alerts are unaffected by a failing provider RPC");
    console.log("PASS 29 stale provider data, removed connection fallback and RPC failure isolation");
  }

  // 30. Package server/RPC/GUI wiring, capabilities and module syntax
  {
    const pkg = require("./package.json");
    assert.equal(pkg.exports["."], "./src/server.mjs");
    assert.equal(pkg.exports["./rpc"], "./src/rpc.mjs");
    assert.equal(pkg.exports["./gui-experimental"], "./gui/plugin.toml");
    assert.ok(pkg.files.includes("src"), "server sources must be packed");
    const toml = fs.readFileSync(path.join(__dirname, "gui", "plugin.toml"), "utf8");
    assert.ok(/capabilities\s*=\s*\[[^\]]*"server-rpc"/.test(toml), "GUI must declare server-rpc capability");
    assert.ok(/name\s*=\s*"selectedProvider"/.test(toml), "selectedProvider store must be declared");
    const serverText = fs.readFileSync(path.join(__dirname, "src", "server.mjs"), "utf8");
    assert.ok(serverText.includes("Plugin.define") && serverText.includes("ctx.rpc.register"));
    assert.ok(serverText.includes('id: "go-usage-pin"'));
    const rpcText = fs.readFileSync(path.join(__dirname, "src", "rpc.mjs"), "utf8");
    assert.ok(rpcText.includes('id: "goUsagePin"') && rpcText.includes("getLimits"));
    assert.ok(rpcText.includes('"ok"') && rpcText.includes('"unavailable"'));
    for (const file of ["src/provider-limits.mjs", "src/rpc.mjs", "src/server.mjs"]) {
      const checked = spawnSync(process.execPath, ["--check", path.join(__dirname, file)], { encoding: "utf8" });
      assert.equal(checked.status, 0, file + " syntax error: " + checked.stderr);
    }
    console.log("PASS 30 package exports, server-rpc capability, store declaration and module syntax");
  }

  if (failures.length) throw failures[0];
  console.log("ALL TESTS PASSED");
}

run().catch((e) => { console.error("TEST FAILED", e); process.exit(1); });

// An in-memory stand-in for exactly the Chrome APIs extension/background.js
// uses, so the service worker can be driven from Node like the browser would.
// Shared by the background tests.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// Files resolve the way tools/build.js lays them out: the edition's own files,
// then core's. The build refuses a name present in both, so the order is safe.
const ROOT = path.join(__dirname, "..", "..");
const SOURCES = [path.join(ROOT, "company", "extension"), path.join(ROOT, "core", "extension")];
function source(file) {
  for (const dir of SOURCES) { const p = path.join(dir, file); if (fs.existsSync(p)) return p; }
  throw new Error("no such extension file: " + file);
}

const DASHBOARD = { url: "chrome-extension://test/dashboard.html" };
const WEB_PAGE = { url: "https://gemini.google.com/app", tab: { url: "https://gemini.google.com/app" } };

function area() {
  const store = {};
  return {
    store,
    async get(keys) { const ks = Array.isArray(keys) ? keys : [keys]; return Object.fromEntries(ks.filter((k) => k in store).map((k) => [k, structuredClone(store[k])])); },
    async set(o) { Object.assign(store, structuredClone(o)); },
    async remove(keys) { [].concat(keys).forEach((k) => delete store[k]); },
  };
}

// `policy` is what IT has pushed to managed storage before the browser starts.
// `incognitoAllowed` is the "Allow in Incognito" switch; Chrome's default is off.
function boot({ policy, incognitoAllowed = false } = {}) {
  const local = area(), session = area(), managed = area();
  if (policy) Object.assign(managed.store, structuredClone(policy));
  let rules = [], scripts = [], optionsOpened = 0;
  const state = { incognitoAllowed };
  const tabs = new Map();                    // tabId -> { incognito }
  const on = { msg: [], nav: [], installed: [], changed: [] };
  const listener = (arr) => ({ addListener: (f) => arr.push(f) });
  const chrome = {
    storage: { local, session, managed, onChanged: listener(on.changed) },
    declarativeNetRequest: {
      async getDynamicRules() { return rules; },
      async updateDynamicRules({ removeRuleIds, addRules }) { rules = rules.filter((r) => !removeRuleIds.includes(r.id)).concat(addRules); },
    },
    scripting: {
      async getRegisteredContentScripts({ ids }) { return scripts.filter((s) => ids.includes(s.id)); },
      async unregisterContentScripts({ ids }) { scripts = scripts.filter((s) => !ids.includes(s.id)); },
      async registerContentScripts(list) { scripts.push(...list); },
    },
    webNavigation: { onBeforeNavigate: listener(on.nav) },
    runtime: {
      id: "test", getURL: (p) => "chrome-extension://test/" + p, openOptionsPage: () => { optionsOpened++; },
      onMessage: listener(on.msg), onInstalled: listener(on.installed), onStartup: listener([]),
    },
    downloads: { onDeterminingFilename: listener([]) },
    extension: { async isAllowedIncognitoAccess() { return state.incognitoAllowed; } },
    tabs: { async get(id) { if (!tabs.has(id)) throw new Error("No tab with id: " + id); return { id, ...tabs.get(id) }; } },
  };
  // Each boot gets its own sandbox, like a fresh service worker: scripts loaded
  // into it share their top-level bindings (as importScripts does in Chrome),
  // and nothing leaks between boots.
  const startWorker = () => {
    const sandbox = vm.createContext({ chrome, console, crypto: globalThis.crypto, TextEncoder, structuredClone, setTimeout, clearTimeout, URL });
    sandbox.self = sandbox;
    const run = (file) => vm.runInContext(fs.readFileSync(source(file), "utf8"), sandbox, { filename: file });
    sandbox.importScripts = (...files) => files.forEach(run);
    run("background.js");
  };
  startWorker();

  const b = {
    token: "",
    // Sends as the dashboard by default, carrying the current session token.
    send(msg, sender = DASHBOARD) {
      return new Promise((resolve) => {
        let async = false;
        for (const l of on.msg) if (l({ token: b.token, ...msg }, sender, resolve) === true) async = true;
        if (!async) setTimeout(() => resolve(undefined), 20);   // listener declined to answer
      });
    },
    async signIn(passcode = "correct horse battery") {
      const r = await b.send({ type: "SET_PASSCODE", passcode });
      b.token = r.token;
      return r;
    },
    async navigate(url, frameId = 0, tabId = -1) { for (const l of on.nav) await l({ url, frameId, tabId }); await new Promise((r) => setTimeout(r, 20)); },
    openTab(id, { incognito = false } = {}) { tabs.set(id, { incognito }); },
    // Chrome restarts the service worker - e.g. after "Allow in Incognito" is
    // flipped. Storage survives; the old worker's listeners do not.
    async restart({ incognitoAllowed } = {}) {
      await new Promise((r) => setTimeout(r, 30));          // the old worker finishes what it started
      if (incognitoAllowed !== undefined) state.incognitoAllowed = incognitoAllowed;
      for (const k of Object.keys(on)) on[k].length = 0;
      startWorker();
      await new Promise((r) => setTimeout(r, 30));
    },
    async lastAction() { await new Promise((r) => setTimeout(r, 20)); return ((await local.get("ai")).ai || [])[0]; },
    async install(reason = "install") { await Promise.all(on.installed.map((l) => l({ reason }))); },
    // IT pushes a new policy (or removes it with null) while the browser runs.
    async setPolicy(next) {
      for (const k of Object.keys(managed.store)) delete managed.store[k];
      if (next) Object.assign(managed.store, structuredClone(next));
      on.changed.forEach((l) => l({}, "managed"));
      await new Promise((r) => setTimeout(r, 30));
    },
    local, session, managed,
    rules: () => rules, scripts: () => scripts, optionsOpened: () => optionsOpened,
  };
  return b;
}

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log("pass  " + name); }
  catch (e) { fail++; console.log("FAIL  " + name + "\n      " + e.message); }
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
function done() { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }

module.exports = { boot, test, ok, done, DASHBOARD, WEB_PAGE };

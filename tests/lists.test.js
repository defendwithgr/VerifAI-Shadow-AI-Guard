// Tests for the approved/blocked list logic in extension/background.js.
//   node tests/lists.test.js
//
// background.js is a service worker that talks to Chrome APIs, so this runs it
// against a small in-memory fake of exactly the APIs it uses, then drives it
// through messages and navigations the way the browser would.
const fs = require("fs");
const path = require("path");
const ext = path.join(__dirname, "..", "extension");

function boot() {
  const store = {};
  let rules = [], scripts = [];
  const on = { msg: [], nav: [] };
  const listener = (arr) => ({ addListener: (f) => arr.push(f) });
  const chrome = {
    storage: { local: {
      async get(keys) { const ks = Array.isArray(keys) ? keys : [keys]; return Object.fromEntries(ks.filter((k) => k in store).map((k) => [k, structuredClone(store[k])])); },
      async set(o) { Object.assign(store, structuredClone(o)); },
      async remove(keys) { [].concat(keys).forEach((k) => delete store[k]); },
    } },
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
    runtime: { id: "test", getURL: (p) => "chrome-extension://test/" + p,
      onMessage: listener(on.msg), onInstalled: listener([]), onStartup: listener([]) },
    downloads: { onDeterminingFilename: listener([]) },
  };
  globalThis.self = globalThis;
  const importScripts = (...files) => files.forEach((f) => new Function(fs.readFileSync(path.join(ext, f), "utf8"))());
  new Function("chrome", "importScripts", fs.readFileSync(path.join(ext, "background.js"), "utf8"))(chrome, importScripts);

  const DASHBOARD = { url: "chrome-extension://test/dashboard.html" };
  const send = (msg, sender = DASHBOARD) => new Promise((resolve) => {
    let async = false;
    for (const l of on.msg) if (l(msg, sender, resolve) === true) async = true;
    if (!async) setTimeout(() => resolve(undefined), 20);   // listener declined to answer
  });
  const navigate = async (url, frameId = 0) => { for (const l of on.nav) await l({ url, frameId }); await new Promise((r) => setTimeout(r, 20)); };
  const lastAction = async () => ((await chrome.storage.local.get("ai")).ai || [])[0];
  return { send, navigate, lastAction, rules: () => rules, scripts: () => scripts };
}

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log("pass  " + name); }
  catch (e) { fail++; console.log("FAIL  " + name + "\n      " + e.message); }
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const hosts = (rules, type) => rules.filter((r) => r.action.type === type).map((r) => r.condition.urlFilter.slice(2));

(async () => {
  await test("defaults: Gemini approved, ChatGPT blocked", async () => {
    const b = boot();
    const l = await b.send({ type: "GET_LISTS" });
    ok(l.allowed.includes("gemini.google.com"), "gemini not approved");
    ok(l.blocked.includes("chatgpt.com"), "chatgpt not blocked");
  });

  await test("approving a blocked tool moves it, with no block rule left behind", async () => {
    const b = boot();
    const l = await b.send({ type: "ADD_ALLOW", domain: "https://www.ChatGPT.com/c/abc" });
    ok(l.allowed.includes("chatgpt.com"), "URL not cleaned to a domain, or not approved");
    ok(!l.blocked.includes("chatgpt.com"), "still on the blocked list");
    ok(!hosts(b.rules(), "redirect").includes("chatgpt.com"), "redirect rule still present");
    ok(!hosts(b.rules(), "block").includes("chatgpt.com"), "block rule still present");
  });

  await test("an approved tool gets the PII monitor injected", async () => {
    const b = boot();
    await b.send({ type: "ADD_ALLOW", domain: "chatgpt.com" });
    const m = b.scripts().find((s) => s.id === "verifai-monitor");
    ok(m, "no monitor registered");
    ok(m.matches.includes("https://chatgpt.com/*") && m.matches.includes("https://*.chatgpt.com/*"), "monitor does not cover chatgpt.com");
    ok(m.js.join() === "pii.js,monitor.js", "wrong scripts injected");
  });

  await test("removing an approved tool stops the monitor there", async () => {
    const b = boot();
    await b.send({ type: "REMOVE_ALLOW", domain: "gemini.google.com" });
    const m = b.scripts().find((s) => s.id === "verifai-monitor");
    ok(!m || !m.matches.some((x) => x.includes("gemini")), "still injected into Gemini");
  });

  await test("approved subdomain of a blocked parent: approval wins at the network layer", async () => {
    const b = boot();
    await b.send({ type: "ADD_ALLOW", domain: "chat.openai.com" });
    const allow = b.rules().find((r) => r.action.type === "allow" && r.condition.urlFilter === "||chat.openai.com");
    const block = b.rules().find((r) => r.action.type === "redirect" && r.condition.urlFilter === "||openai.com");
    ok(allow && block, "expected both an allow rule and the parent's redirect rule");
    ok(allow.priority > block.priority, "allow rule does not outrank the parent block");
  });

  await test("approved subdomain of a blocked parent: logged as a visit, not a block", async () => {
    const b = boot();
    await b.send({ type: "ADD_ALLOW", domain: "chat.openai.com" });
    await b.navigate("https://chat.openai.com/");
    ok((await b.lastAction()).action === "ALLOWED_VISIT", "approved subdomain logged as " + (await b.lastAction()).action);
    await b.navigate("https://openai.com/");
    ok((await b.lastAction()).action === "BLOCKED", "blocked parent not logged as BLOCKED");
  });

  await test("blocking an approved tool moves it the other way", async () => {
    const b = boot();
    const l = await b.send({ type: "ADD_BLOCK", domain: "lovable.dev" });
    ok(l.blocked.includes("lovable.dev") && !l.allowed.includes("lovable.dev"), "not moved to blocked");
  });

  await test("invalid input is refused", async () => {
    const b = boot();
    for (const bad of ["", "not a domain", "localhost", "javascript:alert(1)"]) {
      const r = await b.send({ type: "ADD_ALLOW", domain: bad });
      ok(r && r.error, `accepted ${JSON.stringify(bad)}`);
    }
  });

  await test("policy changes are refused from a content script inside a web page", async () => {
    const b = boot();
    const page = { url: "https://gemini.google.com/app", tab: { url: "https://gemini.google.com/app" } };
    ok((await b.send({ type: "REMOVE_BLOCK", domain: "chatgpt.com" }, page)) === undefined, "page could unblock ChatGPT");
    ok((await b.send({ type: "GET_LOGS" }, page)) === undefined, "page could read the logs");
    ok((await b.send({ type: "GET_LISTS" })).blocked.includes("chatgpt.com"), "ChatGPT was unblocked anyway");
  });

  await test("reset restores both defaults", async () => {
    const b = boot();
    await b.send({ type: "ADD_ALLOW", domain: "chatgpt.com" });
    await b.send({ type: "REMOVE_ALLOW", domain: "gemini.google.com" });
    const l = await b.send({ type: "RESET_LISTS" });
    ok(l.allowed.includes("gemini.google.com") && l.blocked.includes("chatgpt.com"), "defaults not restored");
    ok(!l.allowed.includes("chatgpt.com"), "added entry survived reset");
  });

  await test("every list change is logged for audit", async () => {
    const b = boot();
    await b.send({ type: "ADD_ALLOW", domain: "chatgpt.com" });
    await new Promise((r) => setTimeout(r, 20));
    const a = await b.lastAction();
    ok(a.action === "ALLOWLIST_ADD" && a.tool === "chatgpt.com", "no ALLOWLIST_ADD entry");
  });

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();

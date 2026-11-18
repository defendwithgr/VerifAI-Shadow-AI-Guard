// VerifAI engine, shared by every edition: the approved and blocked lists, the
// network rules that enforce them, the PII monitor's injection, navigation
// logging, and the activity log itself.
//
// Loaded into an edition's service worker with importScripts, after pii.js and
// exporters.js. Classic scripts in one worker share their top-level bindings, so
// the edition's background.js uses these lists and functions directly.

// Two user-managed lists, edited from the dashboard's Settings tab.
//   Approved: traffic allowed, and the PII monitor runs on every page.
//   Blocked:  redirected to the block page, and every attempt logged.
// Each is defaults - removed + added. A domain is on one list or neither; adding
// it to one takes it off the other. Where they overlap by subdomain (approved
// chat.example.com, blocked example.com), approval wins, at every layer.
const DEFAULT_ALLOWED = ["gemini.google.com", "aistudio.google.com", "lovable.dev"];
const DEFAULT_BLOCKED = [
  "chatgpt.com", "chat.openai.com", "openai.com", "claude.ai", "anthropic.com",
  "copilot.microsoft.com", "bing.com/chat", "perplexity.ai", "poe.com", "character.ai",
  "you.com", "huggingface.co", "deepseek.com", "chat.deepseek.com", "mistral.ai",
  "grok.com", "x.ai", "meta.ai", "pi.ai", "jasper.ai", "writesonic.com", "copy.ai",
  "quillbot.com", "chatsonic.com", "phind.com", "cursor.com", "v0.dev", "bolt.new",
  "replit.com", "codeium.com", "tabnine.com", "kimi.moonshot.cn", "qwen.ai", "chat.qwen.ai",
];
// Logs live only in chrome.storage.local now, so the cap is the retention policy.
const MAX_LOG = 50000;
const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ""; } };
const match = (host, list) => list.some((d) => { const h = d.split("/")[0]; return host === h || host.endsWith("." + h); });
// An entry may carry a path ("bing.com/chat") to cover one part of a site. The
// host must match, subdomains included, and when a path is given the page's path
// must start with it - so blocking Bing's chat leaves Bing search alone.
const splitEntry = (d) => { const i = d.indexOf("/"); return i < 0 ? [d, ""] : [d.slice(0, i), d.slice(i)]; };
const matchUrl = (url, list) => {
  let u;
  try { u = new URL(url); } catch { return false; }
  return list.some((d) => {
    const [h, p] = splitEntry(d);
    return (u.hostname === h || u.hostname.endsWith("." + h)) && (!p || u.pathname.startsWith(p));
  });
};
const cleanDomain = (d) => String(d || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[\/?#]/)[0];
const VALID_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const LIST_KEYS = ["al_added", "al_removed", "bl_added", "bl_removed"];
const ALLOW = ["al_added", "al_removed", DEFAULT_ALLOWED];
const BLOCK = ["bl_added", "bl_removed", DEFAULT_BLOCKED];
let ALLOWED = DEFAULT_ALLOWED.slice(), BLOCKED = DEFAULT_BLOCKED.slice();

// Where the lists come from. By default they are edited on this computer. An
// edition can supply a policy source instead - the company edition reads its
// IT's Chrome policy - and while that source returns a policy, it owns BOTH
// lists outright and local editing is refused. One owner means a local approval
// can never override a block set by policy.
//   source() -> null                           not managed
//   source() -> { allowed?: [], blocked?: [] }  managed; an omitted list is the default
let policySource = async () => null;
function setPolicySource(fn) { policySource = fn; }
let POLICY = null;                             // the policy in force, or null

// A policy's entries are cleaned and checked like typed input; bad ones are
// dropped rather than trusted, and counted so the drop can be logged.
function fromPolicy(list, fallback) {
  if (!Array.isArray(list)) return { list: fallback, dropped: 0 };
  const clean = list.map(cleanDomain).filter((d) => VALID_DOMAIN.test(d));
  return { list: [...new Set(clean)], dropped: list.length - clean.length };
}

// Reads can overlap - a policy often arrives while the startup read is still in
// flight - and they take different paths, so an older read can finish after a
// newer one. Only the most recently started read may update the shared lists;
// a read that has been overtaken discards its result instead of writing it.
let listGeneration = 0;
async function getLists() {
  const mine = ++listGeneration;
  let policy = null, allowed, blocked;
  try { policy = await policySource(); } catch { policy = null; }
  if (policy) {
    const a = fromPolicy(policy.allowed, DEFAULT_ALLOWED), b = fromPolicy(policy.blocked, DEFAULT_BLOCKED);
    allowed = a.list;
    blocked = b.list.filter((d) => !match(d.split("/")[0], allowed));
    policy.dropped = a.dropped + b.dropped;
  } else {
    const s = await chrome.storage.local.get(LIST_KEYS);
    const effective = (defs, added = [], removed = []) => [...new Set([...defs.filter((d) => !removed.includes(d)), ...added])];
    allowed = effective(DEFAULT_ALLOWED, s.al_added, s.al_removed);
    blocked = effective(DEFAULT_BLOCKED, s.bl_added, s.bl_removed).filter((d) => !match(d.split("/")[0], allowed));
  }
  if (mine === listGeneration) { POLICY = policy; ALLOWED = allowed; BLOCKED = blocked; }
  return { allowed, blocked, managed: !!policy, defaults: { allowed: DEFAULT_ALLOWED, blocked: DEFAULT_BLOCKED } };
}
// The service worker is restarted often and starts with the defaults in memory,
// so anything that reads the lists awaits this first. It starts when the edition
// calls startEngine(), after it has chosen its policy source.
let ready = Promise.resolve();
function startEngine() { ready = getLists(); incognitoChecked = checkIncognitoCoverage(); return ready; }

// Incognito. Chrome runs an extension in incognito windows only if "Allow in
// Incognito" is on for it. When it is off, VerifAI cannot see those windows at
// all - blocked sites open, nothing is redacted, nothing is logged - and it
// cannot record that they were used. What it CAN see is whether it is allowed
// there, so it reports that, and logs every change to it, the next time the
// service worker starts (Chrome restarts the extension when the switch flips).
// On company computers the real fix is policy that turns incognito off.
let INCOGNITO_COVERED = null;                 // true, false, or null if unknown
let incognitoChecked = Promise.resolve();
async function checkIncognitoCoverage() {
  let covered = null;
  try { covered = !!(await chrome.extension.isAllowedIncognitoAccess()); } catch { covered = null; }
  INCOGNITO_COVERED = covered;
  if (covered === null) return covered;       // the browser would not say; claim nothing
  const { incognito_covered: before } = await chrome.storage.local.get("incognito_covered");
  if (before === covered) return covered;
  await chrome.storage.local.set({ incognito_covered: covered });
  if (covered) {
    logActivity({ action: "INCOGNITO_COVERED", tool: "browser", detail: "Allow in Incognito is on: incognito windows are blocked, redacted and logged too" });
  } else {
    logActivity({ action: "INCOGNITO_NOT_COVERED", tool: "browser", detail: before === true
      ? "Allow in Incognito was switched off: incognito windows are no longer monitored"
      : "Incognito windows are not monitored on this computer" });
  }
  return covered;
}

// Whether a tab is an incognito one, for marking its log rows.
async function tabIncognito(tabId) {
  if (typeof tabId !== "number" || tabId < 0) return false;
  try { return !!(await chrome.tabs.get(tabId)).incognito; } catch { return false; }
}

const MANAGED_REFUSAL = { error: "These lists are set by your organization's IT policy and can't be changed here." };

const include = (lists, [add, rem, defs], d) => {
  lists[rem] = lists[rem].filter((x) => x !== d);
  if (!defs.includes(d) && !lists[add].includes(d)) lists[add].push(d);
};
const exclude = (lists, [add, rem, defs], d) => {
  lists[add] = lists[add].filter((x) => x !== d);
  if (defs.includes(d) && !lists[rem].includes(d)) lists[rem].push(d);
};

async function changeList(which, op, raw) {
  await ready;
  if (POLICY) return MANAGED_REFUSAL;
  const d = cleanDomain(raw);
  if (!VALID_DOMAIN.test(d)) return { error: "Enter a valid website, e.g. example-ai.com" };
  const stored = await chrome.storage.local.get(LIST_KEYS);
  const lists = Object.fromEntries(LIST_KEYS.map((k) => [k, stored[k] || []]));
  const [target, other] = which === "allow" ? [ALLOW, BLOCK] : [BLOCK, ALLOW];
  if (op === "add") { include(lists, target, d); exclude(lists, other, d); } else exclude(lists, target, d);
  await chrome.storage.local.set(lists);
  await applyLists();
  const action = (which === "allow" ? "ALLOWLIST_" : "BLOCKLIST_") + (op === "add" ? "ADD" : "REMOVE");
  const detail = `${op === "add" ? "Added to" : "Removed from"} ${which === "allow" ? "approved" : "blocked"} AI agents`;
  logActivity({ url: "https://" + d, action, tool: d, detail });
  return getLists();
}

async function resetLists() {
  await ready;
  if (POLICY) return MANAGED_REFUSAL;
  await chrome.storage.local.remove(LIST_KEYS);
  await applyLists();
  logActivity({ action: "SETTINGS_RESET", tool: "settings", detail: "Approved and blocked lists reset to defaults" });
  return getLists();
}

async function applyLists() {
  ready = getLists();
  await ready;
  await setupRules();
  await registerMonitors();
}

async function setupRules() {
  await ready;
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  // urlFilter "||bing.com/chat" anchors on the domain and keeps the path, so a
  // path entry blocks only that part of the site.
  const host = (d) => d;
  const rules = [];
  let id = 1;
  for (const d of BLOCKED) {
    rules.push({ id: id++, priority: 1, action: { type: "redirect", redirect: { extensionPath: "/blocked.html" } },
      condition: { urlFilter: `||${host(d)}`, resourceTypes: ["main_frame", "sub_frame"] } });
    rules.push({ id: id++, priority: 1, action: { type: "block" },
      condition: { urlFilter: `||${host(d)}`, resourceTypes: ["xmlhttprequest", "websocket", "script"] } });
  }
  // Approval outranks blocking, so approving chat.example.com works even while
  // example.com is blocked - which a bare block rule on ||example.com would stop.
  for (const d of ALLOWED) {
    rules.push({ id: id++, priority: 2, action: { type: "allow" },
      condition: { urlFilter: `||${host(d)}`, resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest", "websocket", "script"] } });
  }
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules: rules });
}

// The PII monitor follows the approved list. manifest.json content_scripts are
// fixed at install time, so with a static list a user could approve a new AI
// tool and leave it with no redaction at all - worse than blocking it. The
// injection targets are registered at runtime from the list instead.
const MONITOR_ID = "verifai-monitor";
async function registerMonitors() {
  await ready;
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [MONITOR_ID] });
  if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [MONITOR_ID] });
  const matches = ALLOWED.flatMap((d) => [`https://${d}/*`, `https://*.${d}/*`]);
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([{
    id: MONITOR_ID, matches, js: ["pii.js", "monitor.js"], runAt: "document_idle", persistAcrossSessions: true,
  }]);
}

async function push(key, entry) {
  const total = key + "_total";
  const data = await chrome.storage.local.get([key, total]);
  const list = data[key] || [];
  list.unshift(entry);
  await chrome.storage.local.set({ [key]: list.slice(0, MAX_LOG), [total]: (data[total] || 0) + 1 });
}

// Serialize writes so no activity is lost when several arrive at once.
let chain = Promise.resolve();
function logActivity(a) { const p = chain.then(() => _log(a)); chain = p.catch(() => {}); return p; }

// The content script redacts in the page and sends the result, so the raw text
// never reaches here. Anything logged from the background itself (navigations,
// block-list changes) passes `prompt` instead and is redacted on the spot.
async function _log({ url = "", action, tool, detail = "", prompt = "", redacted = null, findings = null, incognito = false }) {
  const ts = new Date().toISOString();
  const id = crypto.randomUUID();
  const pre = typeof redacted === "string" && Array.isArray(findings);
  if (!pre) ({ redacted, findings } = ShadowPII.redact(prompt));
  incognito = !!incognito;
  await push("ai", { id, timestamp: ts, tool, incognito, url: String(url).split("?")[0], action, detail, prompt_redacted: redacted, pii_found: findings.length });
  for (const f of findings) {
    await push("pii", { id: crypto.randomUUID(), activity_id: id, timestamp: ts, tool, incognito, pii_type: f.type, laws: f.laws, original_length: f.length, redacted_text: redacted });
  }
  return { redacted, findings };
}

// Approval is checked first, matching the network rules: an approved subdomain
// of a blocked parent is a visit, not a block.
chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
  if (d.frameId !== 0) return;
  await ready;
  const h = hostOf(d.url);
  const action = matchUrl(d.url, ALLOWED) ? "ALLOWED_VISIT" : matchUrl(d.url, BLOCKED) ? "BLOCKED" : null;
  if (!action) return;
  const detail = action === "BLOCKED" ? "Unapproved AI agent" : "Approved AI agent";
  logActivity({ url: d.url, action, tool: h, detail, incognito: await tabIncognito(d.tabId) });
});
// Blocked AI calls embedded inside other pages (iframes, scripts, API requests).
chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
  if (d.frameId === 0) return;
  await ready;
  const h = hostOf(d.url);
  if (!matchUrl(d.url, ALLOWED) && matchUrl(d.url, BLOCKED)) {
    logActivity({ url: d.url, action: "BLOCKED_EMBED", tool: h, detail: "Embedded unapproved AI frame", incognito: await tabIncognito(d.tabId) });
  }
});

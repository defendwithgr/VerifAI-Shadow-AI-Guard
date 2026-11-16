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
const cleanDomain = (d) => String(d || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[\/?#]/)[0];
const VALID_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const LIST_KEYS = ["al_added", "al_removed", "bl_added", "bl_removed"];
const ALLOW = ["al_added", "al_removed", DEFAULT_ALLOWED];
const BLOCK = ["bl_added", "bl_removed", DEFAULT_BLOCKED];
let ALLOWED = DEFAULT_ALLOWED.slice(), BLOCKED = DEFAULT_BLOCKED.slice();

async function getLists() {
  const s = await chrome.storage.local.get(LIST_KEYS);
  const effective = (defs, added = [], removed = []) => [...new Set([...defs.filter((d) => !removed.includes(d)), ...added])];
  ALLOWED = effective(DEFAULT_ALLOWED, s.al_added, s.al_removed);
  BLOCKED = effective(DEFAULT_BLOCKED, s.bl_added, s.bl_removed).filter((d) => !match(d.split("/")[0], ALLOWED));
  return { allowed: ALLOWED, blocked: BLOCKED, defaults: { allowed: DEFAULT_ALLOWED, blocked: DEFAULT_BLOCKED } };
}
// The service worker is restarted often and starts with the defaults in memory,
// so anything that reads the lists awaits this first.
let ready = getLists();

const include = (lists, [add, rem, defs], d) => {
  lists[rem] = lists[rem].filter((x) => x !== d);
  if (!defs.includes(d) && !lists[add].includes(d)) lists[add].push(d);
};
const exclude = (lists, [add, rem, defs], d) => {
  lists[add] = lists[add].filter((x) => x !== d);
  if (defs.includes(d) && !lists[rem].includes(d)) lists[rem].push(d);
};

async function changeList(which, op, raw) {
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
  const host = (d) => d.split("/")[0];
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
async function _log({ url = "", action, tool, detail = "", prompt = "", redacted = null, findings = null }) {
  const ts = new Date().toISOString();
  const id = crypto.randomUUID();
  const pre = typeof redacted === "string" && Array.isArray(findings);
  if (!pre) ({ redacted, findings } = ShadowPII.redact(prompt));
  await push("ai", { id, timestamp: ts, tool, url: String(url).split("?")[0], action, detail, prompt_redacted: redacted, pii_found: findings.length });
  for (const f of findings) {
    await push("pii", { id: crypto.randomUUID(), activity_id: id, timestamp: ts, tool, pii_type: f.type, laws: f.laws, original_length: f.length, redacted_text: redacted });
  }
  return { redacted, findings };
}

// Approval is checked first, matching the network rules: an approved subdomain
// of a blocked parent is a visit, not a block.
chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
  if (d.frameId !== 0) return;
  await ready;
  const h = hostOf(d.url);
  if (match(h, ALLOWED)) logActivity({ url: d.url, action: "ALLOWED_VISIT", tool: h, detail: "Approved AI agent" });
  else if (match(h, BLOCKED)) logActivity({ url: d.url, action: "BLOCKED", tool: h, detail: "Unapproved AI agent" });
});
// Blocked AI calls embedded inside other pages (iframes, scripts, API requests).
chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
  if (d.frameId === 0) return;
  await ready;
  const h = hostOf(d.url);
  if (!match(h, ALLOWED) && match(h, BLOCKED)) logActivity({ url: d.url, action: "BLOCKED_EMBED", tool: h, detail: "Embedded unapproved AI frame" });
});

importScripts("pii.js", "exporters.js");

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

// ---------------------------------------------------------------------------
// Admin access
//
// The dashboard and settings are for administrators only. Enforcement lives
// HERE, not in the dashboard: a locked screen alone would be bypassed by sending
// the admin messages straight from the page's developer console. Every admin
// message must carry a session token, issued only after the passcode checks out.
//
// The passcode itself is never stored - only a PBKDF2-SHA256 hash with a random
// salt, slow enough that a copy of storage does not give it away. Wrong guesses
// back off exponentially and are logged.
//
// Limit, stated plainly: anyone who can use Developer mode can remove and
// reinstall the extension, or edit its storage. Only enterprise policy
// (force-install, developer mode off) closes that. This gate stops casual access.
// ---------------------------------------------------------------------------
const PBKDF2_ITERATIONS = 600000;            // OWASP 2023 guidance for PBKDF2-HMAC-SHA256
const SESSION_IDLE_MS = 30 * 60 * 1000;      // admin is signed out after 30 idle minutes
const FREE_ATTEMPTS = 5;                     // wrong passcodes before backoff starts
const MIN_PASSCODE = 8;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
// Compare without bailing at the first difference, so timing reveals nothing.
const sameHex = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

async function derive(passcode, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(passcode), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(salt), iterations }, key, 256));
}
async function storePasscode(passcode) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  await chrome.storage.local.set({ admin: { salt, iterations: PBKDF2_ITERATIONS, hash: await derive(passcode, salt, PBKDF2_ITERATIONS) } });
}
async function passcodeMatches(passcode) {
  const { admin } = await chrome.storage.local.get("admin");
  if (!admin || typeof passcode !== "string") return false;
  return sameHex(await derive(passcode, admin.salt, admin.iterations), admin.hash);
}
const tooWeak = (p) => (typeof p !== "string" || p.length < MIN_PASSCODE ? `Use at least ${MIN_PASSCODE} characters.` : "");

// Sessions live in chrome.storage.session: it survives the service worker being
// restarted, is cleared when the browser closes, and content scripts cannot read it.
async function sessions() { return (await chrome.storage.session.get("sessions")).sessions || {}; }
async function newSession() {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const all = await sessions(), now = Date.now();
  for (const [t, exp] of Object.entries(all)) if (exp < now) delete all[t];
  all[token] = now + SESSION_IDLE_MS;
  await chrome.storage.session.set({ sessions: all });
  return token;
}
async function sessionValid(token) {
  if (typeof token !== "string" || !token) return false;
  const all = await sessions();
  if (!all[token] || all[token] < Date.now()) return false;
  all[token] = Date.now() + SESSION_IDLE_MS;   // idle timeout slides with use
  await chrome.storage.session.set({ sessions: all });
  return true;
}
async function endSession(token) {
  const all = await sessions();
  delete all[token];
  await chrome.storage.session.set({ sessions: all });
}

async function failures() { return (await chrome.storage.local.get("admin_failures")).admin_failures || { count: 0, lockedUntil: 0 }; }

async function adminStatus(token) {
  const { admin } = await chrome.storage.local.get("admin");
  return { configured: !!admin, unlocked: await sessionValid(token), lockedUntil: (await failures()).lockedUntil };
}

async function setPasscode(passcode) {
  if ((await chrome.storage.local.get("admin")).admin) return { error: "An admin passcode is already set." };
  const weak = tooWeak(passcode);
  if (weak) return { error: weak };
  await storePasscode(passcode);
  logActivity({ action: "ADMIN_PASSCODE_SET", tool: "dashboard", detail: "Admin passcode created" });
  return { token: await newSession() };
}

async function unlock(passcode) {
  const f = await failures();
  if (Date.now() < f.lockedUntil) {
    return { error: `Too many wrong attempts. Try again in ${Math.ceil((f.lockedUntil - Date.now()) / 1000)} seconds.`, lockedUntil: f.lockedUntil };
  }
  if (!(await passcodeMatches(passcode))) {
    const count = f.count + 1;
    // 30 s after the 5th miss, then doubling, capped at an hour.
    const lockedUntil = count >= FREE_ATTEMPTS ? Date.now() + Math.min(3600e3, 30e3 * 2 ** (count - FREE_ATTEMPTS)) : 0;
    await chrome.storage.local.set({ admin_failures: { count, lockedUntil } });
    logActivity({ action: "ADMIN_UNLOCK_FAILED", tool: "dashboard", detail: `Wrong admin passcode (attempt ${count})` });
    return { error: lockedUntil ? "Wrong passcode. Sign-in is paused for a while." : "Wrong passcode.", lockedUntil };
  }
  await chrome.storage.local.set({ admin_failures: { count: 0, lockedUntil: 0 } });
  logActivity({ action: "ADMIN_UNLOCK", tool: "dashboard", detail: "Admin signed in" });
  return { token: await newSession() };
}

async function changePasscode(current, next) {
  if (!(await passcodeMatches(current))) return { error: "The current passcode is not right." };
  const weak = tooWeak(next);
  if (weak) return { error: weak };
  await storePasscode(next);
  await chrome.storage.session.set({ sessions: {} });   // every other session ends
  logActivity({ action: "ADMIN_PASSCODE_CHANGED", tool: "dashboard", detail: "Admin passcode changed" });
  return { token: await newSession() };
}

// Three kinds of message, from the least trusted sender to the most:
//   CAPTURE - from the monitor running inside an approved AI site's page.
//   PUBLIC  - from the extension's own pages, needing no sign-in: the block page,
//             the employee-facing popup, and the sign-in itself.
//   ADMIN   - from the extension's own pages, with a valid session token.
// Anything else from a content script is ignored.
const CAPTURE = new Set(["PROMPT", "PASTE", "FILE_UPLOAD"]);
const PUBLIC = new Set(["GET_APPROVED", "ADMIN_STATUS", "SET_PASSCODE", "UNLOCK", "LOCK"]);
const ADMIN = new Set(["GET_LOGS", "CLEAR", "GET_LISTS", "ADD_ALLOW", "REMOVE_ALLOW", "ADD_BLOCK",
  "REMOVE_BLOCK", "RESET_LISTS", "CHANGE_PASSCODE"]);
const fromExtensionPage = (sender) => String(sender.url || "").startsWith(chrome.runtime.getURL(""));

function handleCapture(msg, sender) {
  const url = sender.tab?.url || msg.url || "";
  if (msg.type === "PROMPT") return logActivity({ url, action: "PROMPT_SUBMITTED", tool: hostOf(url), redacted: msg.redacted, findings: msg.findings });
  if (msg.type === "PASTE") return logActivity({ url, action: "PASTE", tool: hostOf(url), detail: "Text pasted into AI prompt", redacted: msg.redacted, findings: msg.findings });
  return logActivity({ url, action: "FILE_UPLOAD", tool: hostOf(url), detail: msg.detail || "File attached" });
}

async function handlePublic(msg) {
  if (msg.type === "GET_APPROVED") { await ready; return { allowed: ALLOWED }; }
  if (msg.type === "ADMIN_STATUS") return adminStatus(msg.token);
  if (msg.type === "SET_PASSCODE") return setPasscode(msg.passcode);
  if (msg.type === "UNLOCK") return unlock(msg.passcode);
  if (msg.type === "LOCK") { await endSession(msg.token); return true; }
}

async function handleAdmin(msg) {
  if (msg.type === "GET_LISTS") { await ready; return getLists(); }
  if (msg.type === "ADD_ALLOW") return changeList("allow", "add", msg.domain);
  if (msg.type === "REMOVE_ALLOW") return changeList("allow", "remove", msg.domain);
  if (msg.type === "ADD_BLOCK") return changeList("block", "add", msg.domain);
  if (msg.type === "REMOVE_BLOCK") return changeList("block", "remove", msg.domain);
  if (msg.type === "RESET_LISTS") return resetLists();
  if (msg.type === "CHANGE_PASSCODE") return changePasscode(msg.current, msg.next);
  if (msg.type === "GET_LOGS") {
    const d = await chrome.storage.local.get(["ai", "pii", "ai_total", "pii_total"]);
    return { ai: d.ai || [], pii: d.pii || [], totals: { ai: d.ai_total || 0, pii: d.pii_total || 0 }, max: MAX_LOG };
  }
  if (msg.type === "CLEAR") {
    await chrome.storage.local.set({ ai: [], pii: [], ai_total: 0, pii_total: 0 });
    logActivity({ action: "LOGS_CLEARED", tool: "dashboard", detail: "Admin cleared all logs" });
    return true;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg.type !== "string") return;
  if (CAPTURE.has(msg.type)) { handleCapture(msg, sender).then(reply); return true; }
  if (!fromExtensionPage(sender)) return;
  if (PUBLIC.has(msg.type)) { handlePublic(msg).then(reply); return true; }
  if (ADMIN.has(msg.type)) {
    sessionValid(msg.token).then((ok) => (ok ? handleAdmin(msg) : { error: "LOCKED" })).then(reply);
    return true;
  }
});

// Names the user-initiated CSV/JSON/PDF downloads the dashboard requests.
const pending = new Map();
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  const f = pending.get(item.url) || pending.get(item.finalUrl);
  if (f) { pending.delete(item.url); suggest({ filename: f, conflictAction: "overwrite" }); } else suggest();
});
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.type === "NAMED_DOWNLOAD" && fromExtensionPage(sender)) pending.set(msg.url, msg.filename);
});


// On a fresh install the dashboard opens by itself, so whoever installs the
// extension - the administrator - sets the passcode before anyone else can.
chrome.runtime.onInstalled.addListener((details) => {
  applyLists();
  if (details && details.reason === "install") chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(() => applyLists());

// VerifAI company edition: service worker.
// The shared engine (lists, blocking, injection, logging) comes from core/; this
// file adds what is specific to the company edition - admin access, the message
// router, downloads, and install behaviour.
importScripts("pii.js", "exporters.js", "engine.js");

// ---------------------------------------------------------------------------
// Managed mode
//
// When IT deploys VerifAI through Google Admin, Intune or Chrome Enterprise
// Core, it can push settings to managed storage (see managed_schema.json). Those
// settings cannot be changed by anyone at the computer. While any are present:
//   - the approved and blocked lists come from the policy, and only from it;
//   - the dashboard on this computer is off unless IT sets localDashboard to
//     "enabled", because admins work centrally, not at each employee's desk.
// ---------------------------------------------------------------------------
const POLICY_KEYS = ["allowedAgents", "blockedAgents", "localDashboard", "organizationName"];
async function readPolicy() {
  const p = await chrome.storage.managed.get(POLICY_KEYS);
  if (!POLICY_KEYS.some((k) => k in p)) return null;
  return {
    allowed: p.allowedAgents,
    blocked: p.blockedAgents,
    dashboard: p.localDashboard === "enabled" ? "enabled" : "disabled",
    organization: typeof p.organizationName === "string" ? p.organizationName.trim().slice(0, 80) : "",
  };
}
setPolicySource(readPolicy);
startEngine();

const dashboardAllowed = () => !POLICY || POLICY.dashboard === "enabled";
const MANAGED_DASHBOARD = { error: "MANAGED" };

// IT changed the policy: apply it at once, and record that it happened. If the
// dashboard was just switched off, any open admin session ends with it.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "managed") return;
  applyLists().then(async () => {
    if (!dashboardAllowed()) await chrome.storage.session.set({ sessions: {} });
    const detail = POLICY
      ? `IT policy applied: ${ALLOWED.length} approved, ${BLOCKED.length} blocked`
        + (POLICY.dropped ? `, ${POLICY.dropped} invalid entr${POLICY.dropped === 1 ? "y" : "ies"} ignored` : "")
      : "IT policy removed; this computer's own settings apply again";
    logActivity({ action: "POLICY_UPDATED", tool: "policy", detail });
  });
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
  await ready;
  const { admin } = await chrome.storage.local.get("admin");
  return {
    configured: !!admin,
    unlocked: dashboardAllowed() && (await sessionValid(token)),
    lockedUntil: (await failures()).lockedUntil,
    managed: !!POLICY,
    dashboard: dashboardAllowed() ? "enabled" : "disabled",
    organization: (POLICY && POLICY.organization) || "",
    incognito: (await incognitoChecked, INCOGNITO_COVERED),
  };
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
  const incognito = !!(sender.tab && sender.tab.incognito);
  if (msg.type === "PROMPT") return logActivity({ url, action: "PROMPT_SUBMITTED", tool: hostOf(url), redacted: msg.redacted, findings: msg.findings, incognito });
  if (msg.type === "PASTE") return logActivity({ url, action: "PASTE", tool: hostOf(url), detail: "Text pasted into AI prompt", redacted: msg.redacted, findings: msg.findings, incognito });
  return logActivity({ url, action: "FILE_UPLOAD", tool: hostOf(url), detail: msg.detail || "File attached", incognito });
}

async function handlePublic(msg) {
  if (msg.type === "GET_APPROVED") { await ready; return { allowed: ALLOWED }; }
  if (msg.type === "ADMIN_STATUS") return adminStatus(msg.token);
  if (msg.type === "SET_PASSCODE" || msg.type === "UNLOCK") {
    await ready;
    if (!dashboardAllowed()) return MANAGED_DASHBOARD;
    return msg.type === "SET_PASSCODE" ? setPasscode(msg.passcode) : unlock(msg.passcode);
  }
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

// A dashboard switched off by policy refuses everything, valid session or not.
async function guardAdmin(msg) {
  await ready;
  if (!dashboardAllowed()) return MANAGED_DASHBOARD;
  return (await sessionValid(msg.token)) ? handleAdmin(msg) : { error: "LOCKED" };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg.type !== "string") return;
  if (CAPTURE.has(msg.type)) { handleCapture(msg, sender).then(reply); return true; }
  if (!fromExtensionPage(sender)) return;
  if (PUBLIC.has(msg.type)) { handlePublic(msg).then(reply); return true; }
  if (ADMIN.has(msg.type)) { guardAdmin(msg).then(reply); return true; }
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
// Not on a managed computer with the dashboard off: there is nothing to set up,
// and an employee should not be greeted by an admin screen.
chrome.runtime.onInstalled.addListener((details) => applyLists().then(() => {
  if (details && details.reason === "install" && dashboardAllowed()) chrome.runtime.openOptionsPage();
}));
chrome.runtime.onStartup.addListener(() => applyLists());

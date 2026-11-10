importScripts("pii.js", "exporters.js");

const ALLOWED = ["gemini.google.com", "aistudio.google.com", "lovable.dev", "lovable.app"];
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

// Effective block list = defaults - removed + added (managed from the dashboard "Block AI" tab).
let BLOCKED = DEFAULT_BLOCKED.slice();
const cleanDomain = (d) => String(d || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[\/?#]/)[0];
async function getBlocklist() {
  const { bl_added = [], bl_removed = [] } = await chrome.storage.local.get(["bl_added", "bl_removed"]);
  BLOCKED = [...new Set([...DEFAULT_BLOCKED.filter((d) => !bl_removed.includes(d)), ...bl_added])];
  return BLOCKED;
}
async function addBlock(raw) {
  const d = cleanDomain(raw);
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) return { error: "Enter a valid website, e.g. example-ai.com" };
  if (match(d, ALLOWED)) return { error: `${d} is an approved AI agent and cannot be blocked` };
  const s = await chrome.storage.local.get(["bl_added", "bl_removed"]);
  const added = s.bl_added || [], removed = (s.bl_removed || []).filter((x) => x !== d);
  if (!DEFAULT_BLOCKED.includes(d) && !added.includes(d)) added.push(d);
  await chrome.storage.local.set({ bl_added: added, bl_removed: removed });
  await setupRules();
  logActivity({ url: "https://" + d, action: "BLOCKLIST_ADD", tool: d, detail: "Added to block list" });
  return { list: BLOCKED };
}
async function removeBlock(raw) {
  const d = cleanDomain(raw);
  const s = await chrome.storage.local.get(["bl_added", "bl_removed"]);
  const added = (s.bl_added || []).filter((x) => x !== d), removed = s.bl_removed || [];
  if (DEFAULT_BLOCKED.includes(d) && !removed.includes(d)) removed.push(d);
  await chrome.storage.local.set({ bl_added: added, bl_removed: removed });
  await setupRules();
  logActivity({ url: "https://" + d, action: "BLOCKLIST_REMOVE", tool: d, detail: "Removed from block list" });
  return { list: BLOCKED };
}

async function setupRules() {
  await getBlocklist();
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  const rules = BLOCKED.map((d, i) => ({
    id: i + 1,
    priority: 1,
    action: { type: "redirect", redirect: { extensionPath: "/blocked.html" } },
    condition: { urlFilter: `||${d.split("/")[0]}`, resourceTypes: ["main_frame", "sub_frame"] },
  }));
  rules.push(...BLOCKED.map((d, i) => ({
    id: 1000 + i, priority: 1, action: { type: "block" },
    condition: { urlFilter: `||${d.split("/")[0]}`, resourceTypes: ["xmlhttprequest", "websocket", "script"] },
  })));
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules: rules });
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

chrome.webNavigation.onBeforeNavigate.addListener((d) => {
  if (d.frameId !== 0) return;
  const h = hostOf(d.url);
  if (match(h, BLOCKED)) logActivity({ url: d.url, action: "BLOCKED", tool: h, detail: "Unapproved AI agent" });
  else if (match(h, ALLOWED)) logActivity({ url: d.url, action: "ALLOWED_VISIT", tool: h, detail: "Approved AI agent" });
});
// Blocked AI calls embedded inside other pages (iframes, scripts, API requests).
chrome.webNavigation.onBeforeNavigate.addListener((d) => {
  if (d.frameId === 0) return;
  const h = hostOf(d.url);
  if (match(h, BLOCKED)) logActivity({ url: d.url, action: "BLOCKED_EMBED", tool: h, detail: "Embedded unapproved AI frame" });
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const url = sender.tab?.url || msg.url || "";
  if (msg.type === "PROMPT") {
    logActivity({ url, action: "PROMPT_SUBMITTED", tool: hostOf(url), redacted: msg.redacted, findings: msg.findings }).then(reply);
    return true;
  }
  if (msg.type === "PASTE") {
    logActivity({ url, action: "PASTE", tool: hostOf(url), detail: "Text pasted into AI prompt", redacted: msg.redacted, findings: msg.findings }).then(reply);
    return true;
  }
  if (msg.type === "FILE_UPLOAD") {
    logActivity({ url, action: "FILE_UPLOAD", tool: hostOf(url), detail: msg.detail || "File attached" }).then(reply);
    return true;
  }
  if (msg.type === "GET_BLOCKLIST") { getBlocklist().then((list) => reply({ list })); return true; }
  if (msg.type === "ADD_BLOCK") { addBlock(msg.domain).then(reply); return true; }
  if (msg.type === "REMOVE_BLOCK") { removeBlock(msg.domain).then(reply); return true; }
  if (msg.type === "GET_LOGS") {
    chrome.storage.local.get(["ai", "pii", "ai_total", "pii_total"]).then((d) =>
      reply({ ai: d.ai || [], pii: d.pii || [], totals: { ai: d.ai_total || 0, pii: d.pii_total || 0 }, max: MAX_LOG }));
    return true;
  }
  if (msg.type === "CLEAR") { chrome.storage.local.set({ ai: [], pii: [], ai_total: 0, pii_total: 0 }).then(() => reply(true)); return true; }
});

// Names the user-initiated CSV/JSON/PDF downloads the dashboard requests.
const pending = new Map();
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  const f = pending.get(item.url) || pending.get(item.finalUrl);
  if (f) { pending.delete(item.url); suggest({ filename: f, conflictAction: "overwrite" }); } else suggest();
});
chrome.runtime.onMessage.addListener((msg) => { if (msg.type === "NAMED_DOWNLOAD") pending.set(msg.url, msg.filename); });


getBlocklist();
chrome.runtime.onInstalled.addListener(() => setupRules());
chrome.runtime.onStartup.addListener(() => setupRules());

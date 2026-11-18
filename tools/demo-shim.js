// Only used by the generated single-file dashboard (dist/verifai-dashboard.html).
//
// In a real extension context this does nothing at all: chrome.runtime.id only
// exists there, and the page then talks to the service worker as usual. Opened
// from disk there is no extension, so this stands in for the APIs and generates
// sample rows through the REAL redaction rules, and marks the page as a demo so
// nobody mistakes it for live data.
(function () {
  const inExtension = typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id;
  if (inExtension) return;

  const TOOLS = ["gemini.google.com", "chatgpt.com", "claude.ai", "lovable.dev", "perplexity.ai",
    "copilot.microsoft.com", "deepseek.com", "poe.com", "grok.com"];
  const ACTIONS = ["PROMPT_SUBMITTED", "BLOCKED", "ALLOWED_VISIT", "PASTE", "BLOCKED_EMBED",
    "FILE_UPLOAD", "BLOCKLIST_ADD"];
  // Synthetic records only - reserved 555 numbers, example.* domains, test card
  // numbers. These describe no real person.
  const SAMPLES = [
    "my email is jeanluc.tremblay@example.ca and my sin is 046-581-209",
    "Patient: Priya Raman, Type 2 diabetes; Metformin 500 mg BID",
    "call me on +1-416-555-0248 after 5pm",
    "card 4111 1111 1111 1111 expires next year",
    "summarise this quarter's revenue by region",
    "MRN 4471982, Hypertension; Lisinopril 10 mg daily",
    "77 Bellwood Avenue, Toronto, ON, M4S 1T9",
    "ask Elena Vasquez to review the deployment plan",
  ];
  const pick = (a) => a[Math.floor(Math.pow(Math.random(), 1.8) * a.length)];

  const ai = [], pii = [];
  for (let i = 0; i < 420; i++) {
    const d = new Date();
    d.setDate(d.getDate() - Math.floor(Math.pow(Math.random(), 1.4) * 14));
    d.setHours(Math.floor(Math.random() * 24), Math.floor(Math.random() * 60));
    if (d > Date.now()) d.setTime(Date.now() - Math.random() * 6 * 3600e3);   // never in the future
    const id = "demo" + i, action = pick(ACTIONS), tool = pick(TOOLS), ts = d.toISOString();
    const typed = action === "PROMPT_SUBMITTED" || action === "PASTE";
    const text = typed ? SAMPLES[i % SAMPLES.length] : "";
    const { redacted, findings } = typed ? ShadowPII.redact(text) : { redacted: "", findings: [] };
    ai.push({ id, timestamp: ts, tool, url: "https://" + tool + "/chat", action,
      detail: action === "FILE_UPLOAD" ? "File attached" : "", prompt_redacted: redacted,
      pii_found: findings.length });
    findings.forEach((f, j) => pii.push({ id: id + "p" + j, activity_id: id, timestamp: ts, tool,
      pii_type: f.type, laws: f.laws, original_length: f.length, redacted_text: redacted }));
  }

  const DEFAULTS = { allowed: ["gemini.google.com", "aistudio.google.com", "lovable.dev"],
    blocked: ["chatgpt.com", "claude.ai", "perplexity.ai", "poe.com", "deepseek.com", "grok.com"] };
  let lists = structuredClone(DEFAULTS);
  const listsReply = () => ({ ...structuredClone(lists), defaults: DEFAULTS });
  const VALID = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
  const move = (domain, into, from) => {
    const d = String(domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[\/?#]/)[0];
    if (!VALID.test(d)) return { error: "Enter a valid website, e.g. example-ai.com" };
    lists[into] = [...new Set([...lists[into], d])];
    lists[from] = lists[from].filter((x) => x !== d);
    return listsReply();
  };
  globalThis.chrome = {
    runtime: {
      openOptionsPage() {},
      sendMessage(msg, reply) {
        if (!reply) return;
        if (msg.type === "GET_LOGS") return reply({ ai, pii, totals: { ai: ai.length, pii: pii.length }, max: 50000 });
        // The demo has no admin to protect: report a signed-in session so the
        // sample dashboard opens straight away.
        if (msg.type === "ADMIN_STATUS") return reply({ configured: true, unlocked: true, lockedUntil: 0, managed: false, dashboard: "enabled", organization: "", incognito: true });
        if (msg.type === "UNLOCK" || msg.type === "SET_PASSCODE" || msg.type === "CHANGE_PASSCODE") return reply({ token: "demo" });
        if (msg.type === "LOCK") return reply(true);
        if (msg.type === "GET_APPROVED") return reply({ allowed: lists.allowed });
        if (msg.type === "GET_LISTS") return reply(listsReply());
        if (msg.type === "ADD_ALLOW") return reply(move(msg.domain, "allowed", "blocked"));
        if (msg.type === "ADD_BLOCK") return reply(move(msg.domain, "blocked", "allowed"));
        if (msg.type === "REMOVE_ALLOW") { lists.allowed = lists.allowed.filter((x) => x !== msg.domain); return reply(listsReply()); }
        if (msg.type === "REMOVE_BLOCK") { lists.blocked = lists.blocked.filter((x) => x !== msg.domain); return reply(listsReply()); }
        if (msg.type === "RESET_LISTS") { lists = structuredClone(DEFAULTS); return reply(listsReply()); }
        if (msg.type === "CLEAR") { ai.length = 0; pii.length = 0; return reply(true); }
        return reply(true);
      },
    },
    // Real downloads, so the export buttons work in the demo too.
    downloads: {
      download({ url, filename }) {
        const a = document.createElement("a");
        a.href = url;
        a.download = String(filename).split("/").pop();
        a.click();
      },
    },
  };

  addEventListener("DOMContentLoaded", () => {
    const b = document.createElement("div");
    b.textContent = "DEMO — synthetic sample data. Your real logs are in the VerifAI extension: click its shield icon, then Open dashboard.";
    b.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:100;background:#f59e0b;color:#111;"
      + "font:600 12px system-ui;text-align:center;padding:5px";
    document.body.appendChild(b);
    document.body.style.paddingTop = "26px";
  });
})();

// Runs on approved AI sites. Redacts PII in the input field BEFORE it is sent,
// and logs a redacted copy of what was submitted.
//
// Interception is best-effort by nature: this script competes with the page's
// own JavaScript, and a send path we do not recognise is a send we do not clean.
// So we cover several paths, and treat "the field lost the user's attention" as
// reason enough to redact, rather than waiting to be sure it is a send.
(function () {
  const isField = (el) => el && (el.tagName === "TEXTAREA" || el.isContentEditable || (el.tagName === "INPUT" && el.type === "text"));
  const getText = (el) => (el.tagName === "TEXTAREA" || el.tagName === "INPUT" ? el.value : el.innerText);

  function setText(el, t) {
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      // Go through the prototype setter so frameworks (React et al) see the change.
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, t);
    } else el.innerText = t;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  // Track the last field touched, falling back to whatever has focus now, since
  // a page can move focus without us seeing a focusin on the field we want.
  let last = null;
  document.addEventListener("focusin", (e) => { if (isField(e.target)) last = e.target; }, true);
  const field = (el) => (isField(el) ? el : isField(document.activeElement) ? document.activeElement : last);

  // Strip PII from the field in place. Returns what the field now holds.
  function sanitize(el) {
    if (!el) return null;
    const text = getText(el);
    if (!text || !text.trim()) return null;
    const { redacted, findings } = ShadowPII.redact(text);
    if (findings.length) {
      setText(el, redacted);
      toast(`${findings.length} PII item(s) redacted: ${[...new Set(findings.map((f) => f.type))].join(", ")}`);
    }
    return { redacted, findings };
  }

  // Don't log the same submission twice when two paths fire (Enter, then click).
  let lastLogged = "";
  function capture(el) {
    const r = sanitize(field(el));
    if (!r || r.redacted === lastLogged) return;
    lastLogged = r.redacted;
    // Only the redacted text and the finding metadata leave this page - the raw
    // PII is never put on the message channel.
    chrome.runtime.sendMessage({ type: "PROMPT", redacted: r.redacted, findings: r.findings, url: location.href });
  }

  // Enter, and the Ctrl/Cmd+Enter that several chat UIs use to send.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    if (!isField(e.target)) return;
    if (!e.shiftKey || e.ctrlKey || e.metaKey) capture(e.target);
  }, true);

  // Any click outside the field itself may be a send, and a button label is too
  // fragile a thing to rely on. Clicks inside the field mean the user is still
  // editing, so those are left alone.
  document.addEventListener("click", (e) => {
    const f = field(null);
    if (!f || f.contains(e.target)) return;
    const b = e.target.closest && e.target.closest('button, [role="button"]');
    const looksLikeSend = b && /send|submit|run|arrow|prompt/i.test((b.getAttribute("aria-label") || "") + b.className + b.innerText);
    looksLikeSend ? capture(f) : sanitize(f);
  }, true);

  // Form submission, which bypasses both the Enter and click paths.
  document.addEventListener("submit", (e) => capture(field(e.target && e.target.querySelector && e.target.querySelector("textarea, input[type=text], [contenteditable]"))), true);

  document.addEventListener("paste", (e) => {
    const t = e.clipboardData && e.clipboardData.getData("text");
    if (!t) return;
    const { redacted, findings } = ShadowPII.redact(t);
    chrome.runtime.sendMessage({ type: "PASTE", redacted, findings, url: location.href });
    if (findings.length && isField(e.target)) {
      e.preventDefault();
      // Deprecated, but still the only reliable way to insert into a
      // contenteditable while keeping the page's undo history intact.
      document.execCommand("insertText", false, redacted);
      toast(`Pasted text: ${findings.length} PII item(s) redacted`);
    }
  }, true);

  // Dragged-and-dropped text was previously an uncovered way in.
  document.addEventListener("drop", (e) => {
    const t = e.dataTransfer && e.dataTransfer.getData("text");
    if (!t || !isField(e.target)) return;
    const { redacted, findings } = ShadowPII.redact(t);
    if (!findings.length) return;
    e.preventDefault();
    setText(e.target, (getText(e.target) || "") + redacted);
    chrome.runtime.sendMessage({ type: "PASTE", redacted, findings, url: location.href });
    toast(`Dropped text: ${findings.length} PII item(s) redacted`);
  }, true);

  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el && el.tagName === "INPUT" && el.type === "file" && el.files && el.files.length) {
      const names = [...el.files].map((f) => `${f.name} (${f.size} bytes)`).join("; ");
      chrome.runtime.sendMessage({ type: "FILE_UPLOAD", detail: ShadowPII.redact(names).redacted, url: location.href });
    }
  }, true);

  function toast(msg) {
    const d = document.createElement("div");
    d.textContent = "VerifAI Security Operations Center — " + msg;
    d.style.cssText = "position:fixed;z-index:2147483647;bottom:20px;right:20px;background:#111827;color:#fbbf24;padding:12px 16px;border-radius:8px;font:13px system-ui;box-shadow:0 8px 24px rgba(0,0,0,.4)";
    document.documentElement.appendChild(d);
    setTimeout(() => d.remove(), 5000);
  }
})();

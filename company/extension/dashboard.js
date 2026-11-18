let tab = "ov", data = { ai: [], pii: [], totals: { ai: 0, pii: 0 }, max: 0 };
let lists = { allowed: [], blocked: [], defaults: { allowed: [], blocked: [] } };
let sort = { col: "timestamp", dir: -1 };
const expanded = new Set();                   // ids of rows expanded to full detail
// A drill-down from the Overview: one column restricted to a set of values. It
// is shown as a removable chip, so the table is never filtered invisibly.
let drill = null;                             // { tab, col, vals, label }
const COLS = {
  ai: ["timestamp", "tool", "incognito", "action", "detail", "prompt_redacted", "pii_found", "url"],
  pii: ["timestamp", "tool", "incognito", "pii_type", "laws", "original_length", "redacted_text"],
};
const $ = (id) => document.getElementById(id);

// The admin session token. The service worker refuses every admin message
// without a valid one, so this page holds no secret of its own - it only
// remembers the token for this tab, so a reload does not sign the admin out.
let token = "";
try { token = sessionStorage.getItem("verifai_token") || ""; } catch {}
function keepToken(t) {
  token = t || "";
  try { token ? sessionStorage.setItem("verifai_token", token) : sessionStorage.removeItem("verifai_token"); } catch {}
}
// Every admin request goes through here. A LOCKED answer means the session has
// expired or never existed, and puts the sign-in screen back.
function admin(type, extra, cb) {
  chrome.runtime.sendMessage({ type, token, ...extra }, (res) => {
    if (res && res.error === "LOCKED") { keepToken(""); return showLock(); }
    if (res && res.error === "MANAGED") { keepToken(""); return showLock(); }
    if (cb) cb(res);
  });
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// What the analyst is actually looking at: search + action + date range, then sort.
function visible() {
  const q = $("q").value.trim().toLowerCase(), act = $("act").value, from = $("from").value, to = $("to").value;
  const cols = COLS[tab];
  const rows = data[tab].filter((r) => {
    if (tab === "ai" && act && r.action !== act) return false;
    if (drill && drill.tab === tab && !drill.vals.includes(r[drill.col])) return false;
    const day = dayOf(r);
    if (from && day < from) return false;
    if (to && day > to) return false;
    return !q || cols.some((c) => String(r[c] ?? "").toLowerCase().includes(q));
  });
  const { col, dir } = sort;
  return rows.sort((a, b) => {
    const x = a[col], y = b[col];
    const n = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""));
    return n * dir;
  });
}

// Keep the action filter in step with the actions actually present, without losing the selection.
function syncActions() {
  const seen = [...new Set(data.ai.map((r) => r.action).filter(Boolean))].sort();
  const sel = $("act");
  if (sel.dataset.seen === seen.join()) return;
  sel.dataset.seen = seen.join();
  const cur = sel.value;
  sel.innerHTML = '<option value="">All actions</option>' + seen.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join("");
  sel.value = seen.includes(cur) ? cur : "";
}

function render() {
  const logs = tab === "ai" || tab === "pii";
  $("tools").hidden = tab === "set";
  $("out").hidden = !logs;
  $("ret").hidden = !logs;
  $("setpane").hidden = tab !== "set";
  $("ovpane").hidden = tab !== "ov";
  // The search box, exports and Clear only make sense against a table of rows.
  document.querySelectorAll("[data-hide-ov]").forEach((n) => { n.style.display = tab === "ov" ? "none" : ""; });
  // Set after that loop, which would otherwise un-hide it on the PII tab.
  $("act").style.display = tab === "ai" ? "" : "none";
  const blocked = data.ai.filter((r) => r.action === "BLOCKED" || r.action === "BLOCKED_EMBED").length;
  $("sum").textContent = `${data.ai.length} activities · ${blocked} blocked · ${data.pii.length} PII redactions`;
  if (tab === "ov") return renderOverview();
  if (tab === "set") return renderLists();
  syncActions();
  renderDrillChip();

  // Logs live only in storage now, so say plainly when older entries have been dropped.
  const held = data[tab].length, total = Math.max(data.totals[tab] || 0, held), rows = visible();
  const trimmed = total - held;
  $("ret").innerHTML = `Showing <b>${rows.length}</b> of ${held} stored row${held === 1 ? "" : "s"}`
    + (trimmed > 0 ? ` · <b>${trimmed}</b> older entr${trimmed === 1 ? "y" : "ies"} dropped (cap ${data.max || "?"})` : "")
    + ` · nothing is written to disk unless you click a download button`;

  const out = $("out");
  if (!rows.length) { out.innerHTML = '<div class="empty">No entries match the current filters.</div>'; return; }
  const cols = COLS[tab], arrow = (c) => (sort.col === c ? (sort.dir < 0 ? " ▼" : " ▲") : "");
  const head = cols.map((c) => `<th data-c="${c}">${c}${arrow(c)}</th>`).join("");
  const body = rows.map((r) => {
    // Timestamps display in local time to match the day filters; the stored and
    // exported value stays ISO UTC, and is on hover.
    const cell = (c) => c === "timestamp"
      ? `<td class="clip" title="${esc(r[c])}">${esc(localStamp(r[c]))}</td>`
      : c === "incognito"
        ? `<td>${r[c] ? '<span class="incog">incognito</span>' : ""}</td>`
        : `<td class="${c === "action" ? esc(r[c]) : "clip"}">${esc(r[c])}</td>`;
    const cells = cols.map(cell).join("");
    const det = expanded.has(r.id)
      ? `<tr class="det"><td colspan="${cols.length}"><pre>${esc(JSON.stringify(r, null, 2))}</pre></td></tr>`
      : "";
    return `<tr class="row" data-id="${esc(r.id)}">${cells}</tr>${det}`;
  }).join("");
  out.innerHTML = `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;

  out.querySelectorAll("thead th").forEach((th) => th.onclick = () => {
    const c = th.dataset.c;
    sort = { col: c, dir: sort.col === c ? -sort.dir : -1 };
    render();
  });
  out.querySelectorAll("tr.row").forEach((tr) => tr.onclick = () => {
    const id = tr.dataset.id;
    expanded.has(id) ? expanded.delete(id) : expanded.add(id);
    render();
  });
}

// ---------------------------------------------------------------------------
// Overview tab. Headline counts as stat tiles, then one ranked breakdown per
// question. Single series each, so one hue and no legend: the card title names
// what the bars are, and the figure sits beside every bar.
// ---------------------------------------------------------------------------
const DAYS = 14;
const fmt = (n) => (n >= 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "K" : n.toLocaleString());
// Days are the viewer's local calendar days. Timestamps are stored in UTC, so a
// raw slice of the ISO string would put an evening event on the next day.
const pad2 = (n) => String(n).padStart(2, "0");
const localDay = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const dayOf = (r) => (r.timestamp ? localDay(new Date(r.timestamp)) : "");
const localStamp = (ts) => {
  const d = new Date(ts);
  return isNaN(d) ? String(ts ?? "") : `${localDay(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};

function inDateRange(r) {
  const day = dayOf(r), from = $("from").value, to = $("to").value;
  return !((from && day < from) || (to && day > to));
}

function tally(rows, key) {
  const m = new Map();
  for (const r of rows) { const k = key(r); if (k) m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

// Past the 7th slot the tail stops being readable, so it folds into "Other"
// rather than growing the chart.
function topN(pairs, n = 7) {
  if (pairs.length <= n) return pairs;
  const rest = pairs.slice(n - 1);
  const tail = rest.reduce((sum, [, c]) => sum + c, 0);
  return [...pairs.slice(0, n - 1), ["Other", tail, rest.map(([name]) => name)]];
}

// `target` says which tab and column a bar drills into, and what to call it.
function bars(id, pairs, noun, target) {
  const total = pairs.reduce((sum, [, c]) => sum + c, 0);
  if (!total) { $(id).innerHTML = '<p class="empty sm">Nothing recorded yet.</p>'; return; }
  const max = Math.max(...pairs.map(([, c]) => c));
  $(id).innerHTML = '<ul class="bars">' + pairs.map(([name, c, folded]) => {
    const share = Math.round((c / total) * 100), tip = `${name} · ${c} ${noun} · ${share}% · click for the rows`;
    const vals = folded || [name];
    const label = folded ? `${target.label}: ${folded.length} others` : `${target.label}: ${name}`;
    const spec = { tab: target.tab, col: target.col, vals, label };
    return `<li tabindex="0" role="button" aria-label="${esc(tip)}" data-tip="${esc(tip)}" data-drill="${esc(JSON.stringify(spec))}">`
      + `<span class="bl">${esc(name)}</span>`
      + `<span class="bw"><i style="width:${((c / max) * 100).toFixed(1)}%"></i></span>`
      + `<b class="bv">${fmt(c)}</b></li>`;
  }).join("") + "</ul>";
}

function columns(id, rows) {
  const byDay = new Map();
  for (const r of rows) { const d = dayOf(r); byDay.set(d, (byDay.get(d) || 0) + 1); }
  // Key and label come from the same local date, so a column always opens the
  // day it is labelled with.
  const series = [];
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i);
    const key = localDay(d);
    series.push([String(d.getDate()), byDay.get(key) || 0, key]);
  }
  const max = Math.max(1, ...series.map(([, c]) => c));
  $(id).innerHTML = '<div class="cols">' + series.map(([label, c, key]) => {
    const tip = `${key} · ${c} activit${c === 1 ? "y" : "ies"} · click for the rows`;
    const spec = { tab: "ai", day: key };
    return `<div class="col" tabindex="0" role="button" aria-label="${esc(tip)}" data-tip="${esc(tip)}" data-drill="${esc(JSON.stringify(spec))}">`
      + `<i style="height:${((c / max) * 100).toFixed(1)}%"></i><span>${label}</span></div>`;
  }).join("") + "</div>";
}

// Every mark gets a tooltip on hover AND on keyboard focus, so the detail is
// not mouse-only.
function wireTips(root) {
  root.querySelectorAll("[data-tip]").forEach((n) => {
    const show = (e) => {
      const t = $("tip");
      t.textContent = n.dataset.tip;
      t.hidden = false;
      const r = n.getBoundingClientRect();
      const x = e.clientX || r.left + r.width / 2;
      t.style.left = Math.max(8, Math.min(window.innerWidth - t.offsetWidth - 8, x - t.offsetWidth / 2)) + "px";
      t.style.top = Math.max(8, r.top - t.offsetHeight - 8) + "px";
    };
    const hide = () => { $("tip").hidden = true; };
    n.onmouseenter = show; n.onmousemove = show; n.onfocus = show;
    n.onmouseleave = hide; n.onblur = hide;
  });
}

function renderOverview() {
  // Incognito is only worth a warning when the browser has said it is NOT
  // covered; an unknown answer is not shown as a problem.
  $("incogwarn").hidden = !(adminInfo && adminInfo.incognito === false);
  const ai = data.ai.filter(inDateRange), pii = data.pii.filter(inDateRange);
  const count = (...actions) => ai.filter((r) => actions.includes(r.action)).length;
  const tiles = [
    ["Activities", ai.length, { tab: "ai" }],
    ["Blocked attempts", count("BLOCKED", "BLOCKED_EMBED"),
      { tab: "ai", col: "action", vals: ["BLOCKED", "BLOCKED_EMBED"], label: "Action: blocked attempts" }],
    ["Prompts submitted", count("PROMPT_SUBMITTED"),
      { tab: "ai", col: "action", vals: ["PROMPT_SUBMITTED"], label: "Action: PROMPT_SUBMITTED" }],
    ["PII items redacted", pii.length, { tab: "pii" }],
  ];
  $("kpis").innerHTML = tiles.map(([k, v, spec]) =>
    `<div class="kpi" tabindex="0" role="button" aria-label="${esc(`${k}: ${v}. Click for the rows`)}" data-drill="${esc(JSON.stringify(spec))}">`
    + `<div class="k">${esc(k)}</div><div class="v">${fmt(v)}</div></div>`).join("");

  columns("chDay", ai);
  bars("chTool", topN(tally(ai, (r) => r.tool)), "activities", { tab: "ai", col: "tool", label: "Tool" });
  bars("chPii", topN(tally(pii, (r) => r.pii_type)), "redactions", { tab: "pii", col: "pii_type", label: "PII type" });
  bars("chAct", topN(tally(ai, (r) => r.action)), "activities", { tab: "ai", col: "action", label: "Action" });
  wireTips($("ovpane"));
  wireDrills($("ovpane"));
}

// Clicking (or Enter/Space on) any mark opens its tab showing exactly the rows
// it counted: same date range, same exact match. The free-text search and the
// action menu are cleared, since either would silently shrink the result.
function wireDrills(root) {
  root.querySelectorAll("[data-drill]").forEach((n) => {
    const go = () => {
      const spec = JSON.parse(n.dataset.drill);
      $("tip").hidden = true;
      $("q").value = "";
      $("act").value = "";
      if (spec.day) { $("from").value = spec.day; $("to").value = spec.day; }
      drill = spec.col ? { tab: spec.tab, col: spec.col, vals: spec.vals, label: spec.label } : null;
      showTab(spec.tab);
    };
    n.onclick = go;
    n.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
  });
}

function renderDrillChip() {
  const on = drill && drill.tab === tab, chip = $("drill");
  chip.hidden = !on;
  if (!on) return;
  chip.innerHTML = `${esc(drill.label)} <button aria-label="Remove this filter">&times;</button>`;
  chip.querySelector("button").onclick = () => { drill = null; render(); };
}

function renderLists() {
  // Defaults are marked, so it is clear what "Reset" brings back.
  const row = (d, defs, removeType) => `<li><span>${esc(d)}${defs.includes(d) ? '<span class="tag">default</span>' : ""}</span>`
    + `<button data-d="${esc(d)}" data-t="${removeType}">Remove</button></li>`;
  const fill = (id, items, defs, removeType, empty) => {
    $(id).innerHTML = items.length ? [...items].sort().map((d) => row(d, defs, removeType)).join("") : `<li><span>${empty}</span></li>`;
  };
  fill("alist", lists.allowed, lists.defaults.allowed, "REMOVE_ALLOW",
    "No approved AI agents. Every AI site not blocked is simply unmonitored.");
  fill("bllist", lists.blocked, lists.defaults.blocked, "REMOVE_BLOCK", "No sites blocked.");
  $("acount").textContent = `(${lists.allowed.length})`;
  $("bcount").textContent = `(${lists.blocked.length})`;
  // Under an IT policy the lists are shown but cannot be edited here; the
  // service worker refuses changes anyway, so this only keeps the page honest.
  const managed = !!lists.managed;
  $("policynote").hidden = !managed;
  $("listhint").hidden = managed;
  document.querySelectorAll("#setpane .add, #resetlists").forEach((n) => { n.hidden = managed; });
  document.querySelectorAll("#setpane button[data-d]").forEach((b) => { b.hidden = managed; });
  document.querySelectorAll("#setpane button[data-d]").forEach((b) => b.onclick = () => {
    const errId = b.dataset.t === "REMOVE_ALLOW" ? "aerr" : "err";
    send(b.dataset.t, b.dataset.d, errId, null);
  });
}

function send(type, domain, errId, inputId) {
  admin(type, { domain }, (res) => {
    $("aerr").textContent = "";
    $("err").textContent = "";
    if (res && res.error) { $(errId).textContent = res.error; return; }
    if (res && res.allowed) { lists = res; renderLists(); }
    if (inputId) $(inputId).value = "";
  });
}

let sig = null;
function load(force) {
  admin("GET_LOGS", {}, (d) => {
    if (!d || !d.ai) return;
    const s = `${d.ai.length}|${d.pii.length}|${(d.ai[0] || {}).id}|${(d.pii[0] || {}).id}`;
    data = d;
    if (force || s !== sig) { sig = s; render(); }
  });
  if (tab === "set") admin("GET_LISTS", {}, (res) => { if (res && res.allowed) { lists = res; renderLists(); } });
}

function showTab(t) {
  tab = t;
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x.dataset.t === t));
  sort = { col: "timestamp", dir: -1 };
  expanded.clear();
  load(true);
  scrollTo(0, 0);
}
// Picking a tab by hand starts clean, rather than carrying a drill-down along.
document.querySelectorAll(".tab").forEach((b) => b.onclick = () => { drill = null; showTab(b.dataset.t); });
["q", "act", "from", "to"].forEach((id) => $(id).oninput = render);
$("reset").onclick = () => { ["q", "from", "to"].forEach((id) => $(id).value = ""); $("act").value = ""; drill = null; render(); };
$("adda").onclick = () => send("ADD_ALLOW", $("adom").value, "aerr", "adom");
$("adom").onkeydown = (e) => { if (e.key === "Enter") $("adda").click(); };
$("addb").onclick = () => send("ADD_BLOCK", $("dom").value, "err", "dom");
$("dom").onkeydown = (e) => { if (e.key === "Enter") $("addb").click(); };
$("resetlists").onclick = () => confirm("Reset both lists to the defaults? Every site you added or removed is undone.")
  && send("RESET_LISTS", "", "err", "dom");

// Downloads are user-initiated only, and export exactly the rows on screen.
document.querySelectorAll("[data-f]").forEach((b) => b.onclick = () => {
  const n = ShadowExport.names(), base = tab === "ai" ? n.ai : n.pii, rows = visible(), f = b.dataset.f;
  const title = tab === "ai" ? "AI Activity Logs" : "Redacted PII Activity Logs";
  const body = f === "csv" ? ShadowExport.toCSV(rows) : f === "json" ? JSON.stringify(rows, null, 2) : ShadowExport.toPDF(title, rows);
  const mime = { csv: "text/csv", json: "application/json", pdf: "application/pdf" }[f];
  const url = ShadowExport.dataUrl(mime, body), filename = `${n.folder}/${base}.${f}`;
  chrome.runtime.sendMessage({ type: "NAMED_DOWNLOAD", url, filename }, () => chrome.downloads.download({ url, filename, conflictAction: "overwrite" }));
});
$("clear").onclick = () => confirm("Clear all logs? They are not saved to disk, so this cannot be undone.")
  && admin("CLEAR", {}, () => load(true));

// ---------------------------------------------------------------------------
// Sign-in. First run sets the passcode; after that it is asked for.
// ---------------------------------------------------------------------------
let lockMode = "unlock";
function showLock(status) {
  const paint = (st) => {
    if (st && st.managed && st.dashboard === "disabled") return paintManaged(st);
    for (const id of ["pc1", "lockgo", "lockerr"]) $(id).hidden = false;
    lockMode = st && st.configured === false ? "setup" : "unlock";
    const setup = lockMode === "setup";
    $("locktitle").textContent = setup ? "Set the admin passcode" : "Admin sign-in";
    $("lockhint").textContent = setup
      ? "This passcode protects the dashboard and the AI settings. People using this browser will not be able to "
        + "open either without it. Keep it safe: there is no recovery, short of removing the extension, which deletes its logs."
      : "This dashboard is for administrators. Enter the admin passcode to continue.";
    $("pc1").placeholder = setup ? "New passcode (8+ characters)" : "Admin passcode";
    $("pc1").autocomplete = setup ? "new-password" : "current-password";
    $("pc2").hidden = !setup;
    $("lockgo").textContent = setup ? "Set passcode" : "Unlock";
    $("lockerr").textContent = st && st.lockedUntil > Date.now()
      ? `Too many wrong attempts. Try again in ${Math.ceil((st.lockedUntil - Date.now()) / 1000)} seconds.` : "";
    $("lock").hidden = false;
    $("pc1").focus();
  };
  if (status) paint(status);
  else chrome.runtime.sendMessage({ type: "ADMIN_STATUS", token }, paint);
}

// On a computer managed by IT with the dashboard off, there is nothing to sign
// in to: activity and settings are handled centrally. Say so, with no form.
function paintManaged(st) {
  lockMode = "managed";
  const org = (st && st.organization) || "your organization";
  $("locktitle").textContent = `Managed by ${org}`;
  $("lockhint").textContent = `VerifAI on this computer is managed by ${org}'s IT team. `
    + "AI activity and settings are handled centrally, so there is no dashboard on this computer.";
  for (const id of ["pc1", "pc2", "lockgo", "lockerr"]) $(id).hidden = true;
  $("lock").hidden = false;
}

$("lockform").onsubmit = (e) => {
  e.preventDefault();
  if (lockMode === "managed") return;
  const p1 = $("pc1").value, p2 = $("pc2").value;
  if (lockMode === "setup" && p1 !== p2) { $("lockerr").textContent = "The two passcodes do not match."; return; }
  $("lockgo").disabled = true;
  $("lockerr").textContent = "";
  const type = lockMode === "setup" ? "SET_PASSCODE" : "UNLOCK";
  chrome.runtime.sendMessage({ type, passcode: p1 }, (res) => {
    $("lockgo").disabled = false;
    $("pc1").value = ""; $("pc2").value = "";
    if (res && res.error === "MANAGED") return showLock();
    if (!res || !res.token) { $("lockerr").textContent = (res && res.error) || "Something went wrong."; $("pc1").focus(); return; }
    keepToken(res.token);
    $("lock").hidden = true;
    chrome.runtime.sendMessage({ type: "ADMIN_STATUS", token }, (st) => { adminInfo = st; load(true); });
  });
};

// Reload after signing out, so nothing from the session stays in the page.
$("signout").onclick = () => chrome.runtime.sendMessage({ type: "LOCK", token }, () => { keepToken(""); location.reload(); });

$("pcform").onsubmit = (e) => {
  e.preventDefault();
  $("pcerr").textContent = ""; $("pcok").textContent = "";
  if ($("pcnew").value !== $("pcnew2").value) { $("pcerr").textContent = "The two new passcodes do not match."; return; }
  admin("CHANGE_PASSCODE", { current: $("pccur").value, next: $("pcnew").value }, (res) => {
    ["pccur", "pcnew", "pcnew2"].forEach((id) => $(id).value = "");
    if (!res || !res.token) { $("pcerr").textContent = (res && res.error) || "Something went wrong."; return; }
    keepToken(res.token);
    $("pcok").textContent = "Passcode changed. Other admin sessions have been signed out.";
  });
};

// What the service worker reports about this computer, e.g. incognito coverage.
let adminInfo = null;
$("incogfix").onclick = () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });

chrome.runtime.sendMessage({ type: "ADMIN_STATUS", token }, (st) => {
  adminInfo = st;
  if (st && st.unlocked) { $("lock").hidden = true; load(true); } else showLock(st);
});
// Refresh while signed in; nothing is requested while the sign-in screen is up.
setInterval(() => { if ($("lock").hidden) load(); }, 3000);

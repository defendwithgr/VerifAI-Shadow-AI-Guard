let tab = "ov", data = { ai: [], pii: [], totals: { ai: 0, pii: 0 }, max: 0 };
let lists = { allowed: [], blocked: [], defaults: { allowed: [], blocked: [] } };
let sort = { col: "timestamp", dir: -1 };
const expanded = new Set();                   // ids of rows expanded to full detail
const COLS = {
  ai: ["timestamp", "tool", "action", "detail", "prompt_redacted", "pii_found", "url"],
  pii: ["timestamp", "tool", "pii_type", "laws", "original_length", "redacted_text"],
};
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// What the analyst is actually looking at: search + action + date range, then sort.
function visible() {
  const q = $("q").value.trim().toLowerCase(), act = $("act").value, from = $("from").value, to = $("to").value;
  const cols = COLS[tab];
  const rows = data[tab].filter((r) => {
    if (tab === "ai" && act && r.action !== act) return false;
    const day = String(r.timestamp || "").slice(0, 10);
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
    const cells = cols.map((c) => `<td class="${c === "action" ? esc(r[c]) : "clip"}">${esc(r[c])}</td>`).join("");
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
const dayOf = (r) => String(r.timestamp || "").slice(0, 10);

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
  const tail = pairs.slice(n - 1).reduce((sum, [, c]) => sum + c, 0);
  return [...pairs.slice(0, n - 1), ["Other", tail]];
}

function bars(id, pairs, noun) {
  const total = pairs.reduce((sum, [, c]) => sum + c, 0);
  if (!total) { $(id).innerHTML = '<p class="empty sm">Nothing recorded yet.</p>'; return; }
  const max = Math.max(...pairs.map(([, c]) => c));
  $(id).innerHTML = '<ul class="bars">' + pairs.map(([name, c]) => {
    const share = Math.round((c / total) * 100), tip = `${name} · ${c} ${noun} · ${share}%`;
    return `<li tabindex="0" aria-label="${esc(tip)}" data-tip="${esc(tip)}">`
      + `<span class="bl">${esc(name)}</span>`
      + `<span class="bw"><i style="width:${((c / max) * 100).toFixed(1)}%"></i></span>`
      + `<b class="bv">${fmt(c)}</b></li>`;
  }).join("") + "</ul>";
}

function columns(id, rows) {
  const byDay = new Map();
  for (const r of rows) { const d = dayOf(r); byDay.set(d, (byDay.get(d) || 0) + 1); }
  const series = [];
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    series.push([String(d.getDate()), byDay.get(key) || 0, key]);
  }
  const max = Math.max(1, ...series.map(([, c]) => c));
  $(id).innerHTML = '<div class="cols">' + series.map(([label, c, key]) => {
    const tip = `${key} · ${c} activit${c === 1 ? "y" : "ies"}`;
    return `<div class="col" tabindex="0" aria-label="${esc(tip)}" data-tip="${esc(tip)}">`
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
  const ai = data.ai.filter(inDateRange), pii = data.pii.filter(inDateRange);
  const count = (...actions) => ai.filter((r) => actions.includes(r.action)).length;
  const tiles = [
    ["Activities", ai.length],
    ["Blocked attempts", count("BLOCKED", "BLOCKED_EMBED")],
    ["Prompts submitted", count("PROMPT_SUBMITTED")],
    ["PII items redacted", pii.length],
  ];
  $("kpis").innerHTML = tiles.map(([k, v]) =>
    `<div class="kpi"><div class="k">${esc(k)}</div><div class="v">${fmt(v)}</div></div>`).join("");

  columns("chDay", ai);
  bars("chTool", topN(tally(ai, (r) => r.tool)), "activities");
  bars("chPii", topN(tally(pii, (r) => r.pii_type)), "redactions");
  bars("chAct", topN(tally(ai, (r) => r.action)), "activities");
  wireTips($("ovpane"));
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
  document.querySelectorAll("#setpane button[data-d]").forEach((b) => b.onclick = () => {
    const errId = b.dataset.t === "REMOVE_ALLOW" ? "aerr" : "err";
    send(b.dataset.t, b.dataset.d, errId, null);
  });
}

function send(type, domain, errId, inputId) {
  chrome.runtime.sendMessage({ type, domain }, (res) => {
    $("aerr").textContent = "";
    $("err").textContent = "";
    if (res && res.error) { $(errId).textContent = res.error; return; }
    if (res && res.allowed) { lists = res; renderLists(); }
    if (inputId) $(inputId).value = "";
  });
}

let sig = null;
function load(force) {
  chrome.runtime.sendMessage({ type: "GET_LOGS" }, (d) => {
    const s = `${d.ai.length}|${d.pii.length}|${(d.ai[0] || {}).id}|${(d.pii[0] || {}).id}`;
    data = d;
    if (force || s !== sig) { sig = s; render(); }
  });
  if (tab === "set") chrome.runtime.sendMessage({ type: "GET_LISTS" }, (res) => { if (res) { lists = res; renderLists(); } });
}

document.querySelectorAll(".tab").forEach((b) => b.onclick = () => {
  tab = b.dataset.t;
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x === b));
  sort = { col: "timestamp", dir: -1 };
  expanded.clear();
  load(true);
});
["q", "act", "from", "to"].forEach((id) => $(id).oninput = render);
$("reset").onclick = () => { ["q", "from", "to"].forEach((id) => $(id).value = ""); $("act").value = ""; render(); };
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
  && chrome.runtime.sendMessage({ type: "CLEAR" }, load);

load(); setInterval(load, 3000);

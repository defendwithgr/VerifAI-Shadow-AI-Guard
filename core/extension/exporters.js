// CSV / JSON / PDF builders + daily file naming. Shared by background & dashboard.
(function (root) {
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const pad = (n) => String(n).padStart(2, "0");
  function names(d = new Date()) {
    const dd = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
    return {
      folder: `${MONTHS[d.getMonth()]}${d.getFullYear()}`,
      ai: `AI_Activity_Logs${dd}`,
      pii: `Redacted_Pii_Activity_Logs_${dd}`,
    };
  }
  function toCSV(rows) {
    if (!rows.length) return "";
    // Columns from every row, in first-seen order: rows logged before a field
    // existed (e.g. incognito) must not drop or shift it.
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  }
  // Minimal dependency-free PDF (Helvetica, auto-paginated text lines).
  function toPDF(title, rows) {
    const lines = [title, `Generated ${new Date().toISOString()}`, ""];
    rows.forEach((r, i) => {
      const s = `${i + 1}. ` + Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(" | ");
      for (let j = 0; j < s.length; j += 110) lines.push(s.slice(j, j + 110));
    });
    const esc = (s) => s.replace(/[^\x20-\x7E]/g, "?").replace(/([\\()])/g, "\\$1");
    const perPage = 60, pages = [];
    for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
    if (!pages.length) pages.push([title]);
    const objs = [];
    objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
    const kids = [];
    pages.forEach((pl, idx) => {
      const pageId = 4 + idx * 2, contId = pageId + 1;
      kids.push(`${pageId} 0 R`);
      const stream = "BT /F1 8 Tf 30 810 Td 11 TL " + pl.map((l) => `(${esc(l)}) '`).join(" ") + " ET";
      objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contId} 0 R >>`;
      objs[contId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    });
    objs[2] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;
    let pdf = "%PDF-1.4\n";
    const offs = [];
    for (let i = 1; i < objs.length; i++) { offs[i] = pdf.length; pdf += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
    const x = pdf.length;
    pdf += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + offs.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
    pdf += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
    return pdf;
  }
  function dataUrl(mime, text) {
    const b64 = btoa(unescape(encodeURIComponent(text)));
    return `data:${mime};base64,${b64}`;
  }
  root.ShadowExport = { names, toCSV, toPDF, dataUrl };
})(typeof self !== "undefined" ? self : window);

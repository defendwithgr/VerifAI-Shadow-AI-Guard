// Generates a portable single-file demo of the company dashboard from the
// extension's own sources.
//
//   node tools/build-dashboard.js
//
// Output: dist/verifai-company-dashboard.html - one file, no dependencies, opens from
// anywhere. It shows synthetic sample data from disk, and real logs if it is
// ever loaded inside the extension.
//
// company/extension/dashboard.html stays the source of truth and is what the extension
// actually ships, so the live export path has no second copy to drift from.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
// Same lookup order as tools/build.js: the edition's files, then core's.
const SOURCES = [path.join(root, "company", "extension"), path.join(root, "core", "extension")];
const locate = (f) => { for (const d of SOURCES) { const p = path.join(d, f); if (fs.existsSync(p)) return p; } throw new Error("not found: " + f); };
const readExt = (f) => fs.readFileSync(locate(f), "utf8");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");

let html = readExt("dashboard.html");

// The demo shim needs the real rules, and both must load before dashboard.js.
const preload = ["pii.js"].map(readExt).join("\n") + "\n" + read(__dirname, "demo-shim.js");

// Inline every <script src="..."> in place, injecting the preload ahead of
// dashboard.js so the fallback chrome object exists before it is used.
html = html.replace(/[ \t]*<script src="([^"]+)"><\/script>\n?/g, (m, src) => {
  const body = readExt(src);
  const before = src === "dashboard.js" ? `<script>\n${preload}\n</script>\n` : "";
  return `${before}<script>\n${body}\n</script>\n`;
});

// Inline the icon so the file carries no asset references.
html = html.replace(/src="(icons\/[^"]+)"/g, (m, src) => {
  const b64 = fs.readFileSync(locate(src)).toString("base64");
  const type = src.endsWith(".png") ? "image/png" : "image/jpeg";
  return `src="data:${type};base64,${b64}"`;
});

const left = html.match(/(?:src|href)="(?!data:)[^"]+"/g);
if (left) throw new Error("not self-contained, still references: " + left.join(", "));

fs.mkdirSync(path.join(root, "dist"), { recursive: true });
const out = path.join(root, "dist", "verifai-company-dashboard.html");
fs.writeFileSync(out, html);
console.log(`wrote ${path.relative(root, out)} (${(html.length / 1024).toFixed(0)} KB, self-contained)`);

// Assembles one edition into a single folder Chrome can load:
//   core/extension + <edition>/extension  ->  build/<edition>/
//
//   node tools/build.js company
//
// Chrome needs every file of an extension in one folder, so the shared core and
// the edition are copied together. A file present in both is an error rather
// than a silent override: an edition must never quietly replace a core file.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const EDITIONS = ["company", "household"];

function files(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === ".DS_Store") return [];
    const full = path.join(dir, e.name);
    return e.isDirectory() ? files(full, base) : [path.relative(base, full)];
  });
}

function build(edition) {
  const core = path.join(ROOT, "core", "extension");
  const own = path.join(ROOT, edition, "extension");
  if (!fs.existsSync(path.join(own, "manifest.json"))) throw new Error(`${edition}/extension/manifest.json not found`);
  const coreFiles = files(core), ownFiles = files(own);
  const clash = ownFiles.filter((f) => coreFiles.includes(f));
  if (clash.length) throw new Error(`in both core/ and ${edition}/: ${clash.join(", ")}`);

  const out = path.join(ROOT, "build", edition);
  fs.rmSync(out, { recursive: true, force: true });
  for (const [dir, list] of [[core, coreFiles], [own, ownFiles]]) {
    for (const f of list) {
      fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
      fs.copyFileSync(path.join(dir, f), path.join(out, f));
    }
  }
  return { out, count: coreFiles.length + ownFiles.length };
}

if (require.main === module) {
  const edition = process.argv[2];
  if (!EDITIONS.includes(edition)) { console.error(`usage: node tools/build.js <${EDITIONS.join("|")}>`); process.exit(2); }
  const { out, count } = build(edition);
  console.log(`built ${path.relative(ROOT, out)}/ (${count} files) - load this folder in chrome://extensions`);
}
module.exports = { build };

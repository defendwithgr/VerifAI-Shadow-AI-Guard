// Runs every test file in core/ and each edition, and fails if any fail.
//   node tools/run-tests.js
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
let failed = 0;
for (const area of ["core", "company", "household"]) {
  const dir = path.join(ROOT, area, "tests");
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".test.js")).sort()) {
    const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: "utf8" });
    const summary = (r.stdout.trim().split("\n").pop() || "").trim();
    console.log(`${r.status === 0 ? "ok  " : "FAIL"}  ${area}/tests/${f.padEnd(22)} ${summary}`);
    if (r.status !== 0) { failed++; process.stdout.write(r.stdout + r.stderr); }
  }
}
process.exit(failed ? 1 : 0);

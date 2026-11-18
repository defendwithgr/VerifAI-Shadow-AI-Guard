// Keeps the documentation in step with the code: every default site, PII type
// and log action the code knows about must be documented, and every link
// between the docs must point at a file that exists.
//   node company/tests/docs.test.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { test, ok, done } = require("./fake-chrome");

const ROOT = path.join(__dirname, "..", "..");
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");
const engine = read("core", "extension", "engine.js");
const list = (name) => vm.runInNewContext(engine.match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);`))[1]);

(async () => {
  await test("coverage.md names every default approved and blocked site", async () => {
    const doc = read("docs", "coverage.md");
    const missing = [...list("DEFAULT_ALLOWED"), ...list("DEFAULT_BLOCKED")].filter((d) => !doc.includes("`" + d + "`"));
    ok(!missing.length, "not in docs/coverage.md: " + missing.join(", "));
  });

  await test("coverage.md names every PII type the rules produce", async () => {
    const ctx = vm.createContext({ URL });
    ctx.self = ctx;
    vm.runInContext(read("core", "extension", "pii.js"), ctx);
    const types = [...new Set(ctx.ShadowPII.RULES.map((r) => r.type))];
    const doc = read("docs", "coverage.md");
    const missing = types.filter((t) => !doc.includes("`" + t + "`"));
    ok(!missing.length, "not in docs/coverage.md: " + missing.join(", "));
  });

  await test("admin-guide.md explains every log action the code writes", async () => {
    const src = ["core/extension/engine.js", "company/extension/background.js"].map((f) => read(f)).join("\n");
    const actions = new Set([...src.matchAll(/action: "([A-Z_]+)"/g)].map((m) => m[1]));
    ["ALLOWED_VISIT", "BLOCKED"].forEach((a) => actions.add(a));          // chosen by a ternary
    ["ALLOWLIST_ADD", "ALLOWLIST_REMOVE", "BLOCKLIST_ADD", "BLOCKLIST_REMOVE"].forEach((a) => actions.add(a)); // built from parts
    ok(src.includes('"ALLOWED_VISIT"') && src.includes('"ALLOWLIST_"'), "the hand-listed actions no longer match the code");
    const doc = read("docs", "admin-guide.md");
    const missing = [...actions].filter((a) => !doc.includes("`" + a + "`"));
    ok(!missing.length, "not in docs/admin-guide.md: " + missing.join(", "));
  });

  await test("links between the docs point at files that exist", async () => {
    const files = ["README.md", "CHANGELOG.md", "SECURITY-REVIEW.md", ...fs.readdirSync(path.join(ROOT, "docs")).map((f) => "docs/" + f)];
    const broken = [];
    for (const f of files.filter((x) => x.endsWith(".md"))) {
      for (const [, target] of read(f).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
        if (/^https?:/.test(target)) continue;
        if (!fs.existsSync(path.join(ROOT, path.dirname(f), target))) broken.push(`${f} -> ${target}`);
      }
    }
    ok(!broken.length, "broken links: " + broken.join(", "));
  });

  done();
})();

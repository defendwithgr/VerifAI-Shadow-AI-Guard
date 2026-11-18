// Tests for incognito coverage, and for blocking part of a site by path.
//   node company/tests/incognito.test.js
const { boot, test, ok, done } = require("./fake-chrome");
const PASS = "correct horse battery";
const actions = async (b) => ((await b.local.get("ai")).ai || []).map((r) => r.action);

(async () => {
  await test("incognito not allowed (Chrome's default): reported and logged once", async () => {
    const b = boot();
    await new Promise((r) => setTimeout(r, 30));
    ok((await b.send({ type: "ADMIN_STATUS" })).incognito === false, "not reported as uncovered");
    ok((await actions(b)).filter((a) => a === "INCOGNITO_NOT_COVERED").length === 1, "not logged exactly once");
    await b.restart();
    ok((await actions(b)).filter((a) => a === "INCOGNITO_NOT_COVERED").length === 1, "logged again on an unchanged restart");
  });

  await test("incognito allowed: reported as covered, no warning logged", async () => {
    const b = boot({ incognitoAllowed: true });
    await new Promise((r) => setTimeout(r, 30));
    ok((await b.send({ type: "ADMIN_STATUS" })).incognito === true, "not reported as covered");
    ok(!(await actions(b)).includes("INCOGNITO_NOT_COVERED"), "warned although covered");
  });

  await test("switching Allow in Incognito off is logged when Chrome restarts VerifAI", async () => {
    const b = boot({ incognitoAllowed: true });
    await b.restart({ incognitoAllowed: false });
    const a = await b.lastAction();
    ok(a.action === "INCOGNITO_NOT_COVERED" && /switched off/.test(a.detail), "the change was not logged: " + (a && a.detail));
  });

  await test("switching it on is logged too", async () => {
    const b = boot();
    await b.restart({ incognitoAllowed: true });
    ok((await b.lastAction()).action === "INCOGNITO_COVERED", "turning coverage on was not logged");
  });

  await test("a blocked visit in an incognito tab is marked incognito", async () => {
    const b = boot({ incognitoAllowed: true });
    b.openTab(7, { incognito: true });
    b.openTab(8, { incognito: false });
    await b.navigate("https://chatgpt.com/", 0, 7);
    ok((await b.lastAction()).incognito === true, "incognito visit not marked");
    await b.navigate("https://chatgpt.com/", 0, 8);
    ok((await b.lastAction()).incognito === false, "normal visit marked incognito");
  });

  await test("a prompt from an incognito tab is marked incognito, and so are its PII rows", async () => {
    const b = boot({ incognitoAllowed: true });
    const page = { url: "https://gemini.google.com/app", tab: { url: "https://gemini.google.com/app", incognito: true } };
    await b.send({ type: "PROMPT", redacted: "mail [REDACTED_EMAIL]", findings: [{ type: "EMAIL", laws: "GDPR", length: 13 }] }, page);
    await new Promise((r) => setTimeout(r, 30));
    const a = ((await b.local.get("ai")).ai || []).find((r) => r.action === "PROMPT_SUBMITTED");
    ok(a && a.incognito === true, "prompt not marked incognito");
    const pii = (await b.local.get("pii")).pii;
    ok(pii[0].incognito === true, "PII row not marked incognito");
  });

  await test("a path entry blocks only that path: Bing chat yes, Bing search no", async () => {
    const b = boot();
    await b.install("update");
    const filters = b.rules().filter((r) => r.action.type === "redirect").map((r) => r.condition.urlFilter);
    ok(filters.includes("||bing.com/chat"), "no rule for bing.com/chat");
    ok(!filters.includes("||bing.com"), "the whole of bing.com is blocked");
    await b.navigate("https://www.bing.com/search?q=weather");
    ok(!(await actions(b)).includes("BLOCKED"), "a Bing search was logged as a blocked AI visit");
    await b.navigate("https://www.bing.com/chat?form=x");
    ok((await b.lastAction()).action === "BLOCKED", "Bing chat was not logged as blocked");
  });

  await test("CSV export keeps a column that only newer rows have", async () => {
    globalThis.self = globalThis;
    new Function(require("fs").readFileSync(require("path").join(__dirname, "..", "..", "core", "extension", "exporters.js"), "utf8"))();
    const csv = globalThis.ShadowExport.toCSV([{ id: "old", tool: "a" }, { id: "new", tool: "b", incognito: true }]);
    const [head, , second] = csv.split("\n");
    ok(head === '"id","tool","incognito"'.replace(/"/g, "") || head === "id,tool,incognito", "header lost the column: " + head);
    ok(second.endsWith('"true"'), "value lost: " + second);
  });

  done();
})();

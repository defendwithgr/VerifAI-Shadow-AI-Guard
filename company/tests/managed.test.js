// Tests for managed mode: IT pushes settings through Chrome policy, and those
// settings outrank anything done at the computer.
//   node company/tests/managed.test.js
const { boot, test, ok, done, DASHBOARD } = require("./fake-chrome");
const PASS = "correct horse battery";
const POLICY = {
  allowedAgents: ["chatgpt.com", "copilot.microsoft.com"],
  blockedAgents: ["claude.ai", "gemini.google.com"],
  organizationName: "Acme Corp",
};
const hosts = (rules, type) => rules.filter((r) => r.action.type === type).map((r) => r.condition.urlFilter.slice(2));

(async () => {
  await test("no policy: standalone behaviour is unchanged", async () => {
    const b = boot();
    const s = await b.send({ type: "ADMIN_STATUS" });
    ok(s.managed === false && s.dashboard === "enabled", "reported as managed");
    await b.signIn(PASS);
    const l = await b.send({ type: "ADD_ALLOW", domain: "chatgpt.com" });
    ok(l.allowed.includes("chatgpt.com") && l.managed === false, "local editing does not work without a policy");
  });

  await test("policy lists replace the built-in ones entirely", async () => {
    const b = boot({ policy: { ...POLICY, localDashboard: "enabled" } });
    await b.signIn(PASS);
    const l = await b.send({ type: "GET_LISTS" });
    ok(l.managed === true, "not reported as managed");
    ok(JSON.stringify([...l.allowed].sort()) === JSON.stringify(["chatgpt.com", "copilot.microsoft.com"]), "approved list is not exactly the policy: " + l.allowed);
    ok(l.blocked.includes("gemini.google.com") && l.blocked.includes("claude.ai") && l.blocked.length === 2, "blocked list is not exactly the policy: " + l.blocked);
  });

  await test("policy lists drive the network rules and the PII monitor", async () => {
    const b = boot({ policy: POLICY });
    await b.install("update");
    ok(hosts(b.rules(), "redirect").includes("gemini.google.com"), "a policy-blocked site is not blocked");
    ok(!hosts(b.rules(), "redirect").includes("chatgpt.com"), "a policy-approved site is still blocked");
    const m = b.scripts().find((x) => x.id === "verifai-monitor");
    ok(m && m.matches.includes("https://chatgpt.com/*"), "redaction is not running on a policy-approved site");
    ok(!m.matches.some((x) => x.includes("gemini")), "redaction still runs on a site the policy blocks");
  });

  await test("a policy that sets only one list keeps the default for the other", async () => {
    const b = boot({ policy: { blockedAgents: ["newchatbot.ai"], localDashboard: "enabled" } });
    await b.signIn(PASS);
    const l = await b.send({ type: "GET_LISTS" });
    ok(l.allowed.includes("gemini.google.com"), "default approved list was lost");
    ok(JSON.stringify(l.blocked) === JSON.stringify(["newchatbot.ai"]), "blocked list is not the policy's");
  });

  await test("in managed mode, nobody at the computer can change the lists", async () => {
    const b = boot({ policy: { ...POLICY, localDashboard: "enabled" } });
    await b.signIn(PASS);
    for (const [type, domain] of [["ADD_ALLOW", "gemini.google.com"], ["REMOVE_BLOCK", "claude.ai"], ["ADD_BLOCK", "chatgpt.com"], ["REMOVE_ALLOW", "chatgpt.com"], ["RESET_LISTS", ""]]) {
      const r = await b.send({ type, domain });
      ok(r && r.error && /IT policy/.test(r.error), `${type} was not refused`);
    }
    const l = await b.send({ type: "GET_LISTS" });
    ok(l.blocked.includes("claude.ai") && !l.allowed.includes("gemini.google.com"), "the lists changed anyway");
  });

  await test("dashboard off by default: refused even with a valid session", async () => {
    const b = boot();
    await b.signIn(PASS);                                     // signed in before IT took over
    await b.setPolicy(POLICY);
    for (const type of ["GET_LOGS", "GET_LISTS", "CLEAR", "CHANGE_PASSCODE"]) {
      const r = await b.send({ type });
      ok(r && r.error === "MANAGED", `${type} answered: ${JSON.stringify(r).slice(0, 60)}`);
    }
    ok((await b.send({ type: "UNLOCK", passcode: PASS })).error === "MANAGED", "sign-in still possible");
    const s = await b.send({ type: "ADMIN_STATUS" });
    ok(s.managed && s.dashboard === "disabled" && s.organization === "Acme Corp" && s.unlocked === false, "status wrong: " + JSON.stringify(s));
  });

  await test("switching the dashboard off ends open admin sessions", async () => {
    const b = boot({ policy: { ...POLICY, localDashboard: "enabled" } });
    await b.signIn(PASS);
    ok(Array.isArray((await b.send({ type: "GET_LOGS" })).ai), "dashboard did not work while enabled");
    await b.setPolicy(POLICY);                                // IT turns it off
    await b.setPolicy({ ...POLICY, localDashboard: "enabled" }); // ...and on again
    ok((await b.send({ type: "GET_LOGS" })).error === "LOCKED", "the old session survived being switched off");
  });

  await test("managed fresh install does not pop an admin screen at the employee", async () => {
    const b = boot({ policy: POLICY });
    await b.install("install");
    ok(b.optionsOpened() === 0, "dashboard opened on a managed computer");
  });

  await test("a policy change applies at once and is logged", async () => {
    const b = boot();
    await b.setPolicy(POLICY);
    ok(hosts(b.rules(), "redirect").includes("gemini.google.com"), "new policy not applied");
    const a = await b.lastAction();
    ok(a.action === "POLICY_UPDATED" && /2 approved, 2 blocked/.test(a.detail), "no POLICY_UPDATED entry: " + (a && a.detail));
  });

  await test("a policy arriving during startup is not overwritten by the startup read", async () => {
    // The regression this guards: the first read (no policy yet) finished last
    // and replaced the policy lists with the built-in ones.
    for (let i = 0; i < 20; i++) {
      const b = boot();
      await b.setPolicy(POLICY);                           // lands while the startup read is in flight
      const redirects = hosts(b.rules(), "redirect");
      ok(redirects.includes("gemini.google.com") && !redirects.includes("chatgpt.com"), `run ${i}: stale lists won: ${redirects.slice(0, 4)}`);
    }
  });

  await test("removing the policy hands control back to the computer", async () => {
    const b = boot({ policy: POLICY });
    await b.setPolicy(null);
    const s = await b.send({ type: "ADMIN_STATUS" });
    ok(s.managed === false && s.dashboard === "enabled", "still managed after the policy was removed");
    ok(!hosts(b.rules(), "redirect").includes("gemini.google.com"), "policy block outlived the policy");
  });

  await test("invalid policy entries are ignored and counted", async () => {
    const b = boot();
    await b.setPolicy({ allowedAgents: ["https://www.ChatGPT.com/c/1", "not a domain", "javascript:alert(1)"], localDashboard: "enabled" });
    await b.signIn(PASS);
    const l = await b.send({ type: "GET_LISTS" });
    ok(JSON.stringify(l.allowed) === JSON.stringify(["chatgpt.com"]), "policy entries not cleaned: " + l.allowed);
    const logs = await b.send({ type: "GET_LOGS" });
    ok(logs.ai.some((r) => r.action === "POLICY_UPDATED" && /2 invalid entries ignored/.test(r.detail)), "dropped entries not reported");
  });

  await test("the block page still names approved tools under a policy", async () => {
    const b = boot({ policy: POLICY });
    const r = await b.send({ type: "GET_APPROVED" });
    ok(r.allowed.includes("chatgpt.com") && !r.allowed.includes("gemini.google.com"), "block page shows the wrong list");
  });

  done();
})();

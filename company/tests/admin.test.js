// Tests for admin access in extension/background.js: the dashboard and settings
// are admin-only, and that is enforced in the service worker, not the UI.
//   node tests/admin.test.js
const { boot, test, ok, done, WEB_PAGE } = require("./fake-chrome");
const PASS = "correct horse battery";

(async () => {
  await test("fresh install: no passcode yet, and the dashboard opens itself", async () => {
    const b = boot();
    await b.install("install");
    ok(b.optionsOpened() === 1, "dashboard did not open on install");
    const s = await b.send({ type: "ADMIN_STATUS" });
    ok(s.configured === false && s.unlocked === false, "reported as configured or unlocked");
  });

  await test("an update does not pop the dashboard open", async () => {
    const b = boot();
    await b.install("update");
    ok(b.optionsOpened() === 0, "dashboard opened on update");
  });

  await test("before sign-in, logs and settings are refused", async () => {
    const b = boot();
    await b.send({ type: "SET_PASSCODE", passcode: PASS });      // passcode set, but no token kept
    for (const type of ["GET_LOGS", "GET_LISTS", "ADD_ALLOW", "REMOVE_BLOCK", "RESET_LISTS", "CLEAR"]) {
      const r = await b.send({ type, domain: "chatgpt.com" });
      ok(r && r.error === "LOCKED", `${type} was not refused`);
    }
    ok((await b.send({ type: "GET_LISTS", token: "deadbeef" })).error === "LOCKED", "a made-up token was accepted");
  });

  await test("the passcode is stored only as a salted hash", async () => {
    const b = boot();
    await b.signIn(PASS);
    const stored = JSON.stringify(b.local.store);
    ok(!stored.includes(PASS), "passcode appears in storage");
    const a = b.local.store.admin;
    ok(a && a.salt.length === 32 && a.hash.length === 64 && a.iterations >= 600000, "not a salted PBKDF2 hash");
  });

  await test("a short passcode is refused", async () => {
    const b = boot();
    const r = await b.send({ type: "SET_PASSCODE", passcode: "1234" });
    ok(r.error && !r.token, "accepted a 4-character passcode");
  });

  await test("the passcode can only be set once", async () => {
    const b = boot();
    await b.signIn(PASS);
    const r = await b.send({ type: "SET_PASSCODE", passcode: "someone else's" });
    ok(r.error, "a second SET_PASSCODE replaced the admin's passcode");
  });

  await test("right passcode signs in, wrong one does not", async () => {
    const b = boot();
    await b.signIn(PASS);
    b.token = "";
    ok((await b.send({ type: "UNLOCK", passcode: "wrong guess!" })).error, "wrong passcode accepted");
    const r = await b.send({ type: "UNLOCK", passcode: PASS });
    ok(r.token, "right passcode refused");
    b.token = r.token;
    ok(Array.isArray((await b.send({ type: "GET_LOGS" })).ai), "signed-in admin could not read logs");
  });

  await test("signing out ends the session", async () => {
    const b = boot();
    await b.signIn(PASS);
    await b.send({ type: "LOCK" });
    ok((await b.send({ type: "GET_LOGS" })).error === "LOCKED", "token still worked after LOCK");
  });

  await test("an idle session expires", async () => {
    const b = boot();
    await b.signIn(PASS);
    const all = b.session.store.sessions;
    all[b.token] = Date.now() - 1;                               // 30 minutes have passed
    ok((await b.send({ type: "GET_LOGS" })).error === "LOCKED", "expired session still accepted");
  });

  await test("repeated wrong guesses lock sign-in out, even for the right passcode", async () => {
    const b = boot();
    await b.signIn(PASS);
    b.token = "";
    let last;
    for (let i = 0; i < 5; i++) last = await b.send({ type: "UNLOCK", passcode: "guess" + i });
    ok(last.lockedUntil > Date.now(), "no lockout after 5 wrong attempts");
    const r = await b.send({ type: "UNLOCK", passcode: PASS });
    ok(!r.token && r.error, "right passcode accepted during lockout");
  });

  await test("failed sign-ins are logged", async () => {
    const b = boot();
    await b.signIn(PASS);
    b.token = "";
    await b.send({ type: "UNLOCK", passcode: "not it at all" });
    const a = await b.lastAction();
    ok(a.action === "ADMIN_UNLOCK_FAILED", "no ADMIN_UNLOCK_FAILED entry, got " + (a && a.action));
  });

  await test("changing the passcode needs the current one, and ends other sessions", async () => {
    const b = boot();
    await b.signIn(PASS);
    const other = (await b.send({ type: "UNLOCK", passcode: PASS })).token;
    ok((await b.send({ type: "CHANGE_PASSCODE", current: "wrong one!", next: "new passcode 1" })).error, "changed without the current passcode");
    const r = await b.send({ type: "CHANGE_PASSCODE", current: PASS, next: "new passcode 1" });
    ok(r.token, "change refused");
    ok((await b.send({ type: "GET_LOGS", token: other })).error === "LOCKED", "an older session survived the change");
    b.token = "";
    ok((await b.send({ type: "UNLOCK", passcode: PASS })).error, "old passcode still works");
    ok((await b.send({ type: "UNLOCK", passcode: "new passcode 1" })).token, "new passcode does not work");
  });

  await test("a web page cannot sign in, guess, or read admin status", async () => {
    const b = boot();
    await b.signIn(PASS);
    for (const type of ["UNLOCK", "SET_PASSCODE", "ADMIN_STATUS", "GET_LOGS", "GET_LISTS"]) {
      ok((await b.send({ type, passcode: PASS }, WEB_PAGE)) === undefined, `a web page got an answer to ${type}`);
    }
  });

  await test("the block page can still name the approved tools without signing in", async () => {
    const b = boot();
    const r = await b.send({ type: "GET_APPROVED" });
    ok(r && r.allowed.includes("gemini.google.com"), "block page could not read the approved list");
    ok(!("blocked" in r), "the public answer leaks more than the approved list");
  });

  await test("prompt capture keeps working while the dashboard is locked", async () => {
    const b = boot();
    await b.signIn(PASS);
    b.token = "";
    await b.send({ type: "PROMPT", redacted: "my email is [REDACTED_EMAIL]", findings: [{ type: "EMAIL", laws: "GDPR", length: 16 }] }, WEB_PAGE);
    const a = await b.lastAction();
    ok(a.action === "PROMPT_SUBMITTED" && a.pii_found === 1, "capture was blocked by the admin gate");
  });

  done();
})();

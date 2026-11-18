# Developing VerifAI

## Layout

Two editions share one core. Anything that detects, redacts or blocks lives in
`core/` exactly once, so a fix there reaches every edition.

```
core/                       shared by every edition
  extension/
    pii.js                  the redaction rules
    monitor.js              content script: capture and redact in the page
    engine.js               lists, block rules, injection, incognito, logging
    exporters.js            CSV / JSON / dependency-free PDF writers
    icons/
  tests/                    redaction rule tests
company/                    company edition
  extension/
    manifest.json           permissions, name, version
    background.js           service worker: admin access, managed mode, routing
    dashboard.html/.js      options page: overview, logs, settings
    popup.html/.js          toolbar panel shown to employees
    blocked.html/.js        page shown in place of a blocked site
    managed_schema.json     the settings IT can push
  installer/                install scripts + README-INSTALL.txt
  tests/                    list, admin, managed-mode and incognito tests
household/                  household edition (not started; see its README)
docs/                       user, admin and developer documentation
tools/                      build, test and packaging scripts
build/                      generated, not committed: the folder to load
dist/                       installer zip + portable demo dashboard
```

## Build and load

A browser needs every file of an extension in one folder, so an edition is
assembled from `core/` + its own files:

```bash
node tools/build.js company       # -> build/company/
```

Load `build/company/` with **Load unpacked**. After changing any source file,
build again and click **Reload** on the extension card. The build refuses a file
that exists in both `core/` and the edition, so an edition can never silently
replace a core file.

## Tests

No dependencies and no install step:

```bash
node tools/run-tests.js                        # every suite
node core/tests/pii-rules.test.js --explain    # also show which rule claimed what
```

| Suite | Covers |
|---|---|
| `core/tests/pii-rules.test.js` | every redaction rule, realistic synthetic records, exact output, false-positive guards, and known gaps recorded as expect-nothing cases |
| `company/tests/lists.test.js` | approved and blocked lists, the network rules, injection |
| `company/tests/admin.test.js` | passcode, sessions, lockout, who may send which message |
| `company/tests/managed.test.js` | IT policy, including a startup race |
| `company/tests/incognito.test.js` | incognito coverage and marking, path entries, CSV columns |
| `company/tests/docs.test.js` | the docs name every default site, PII type and log action |

The company suites run the real service worker in a Node `vm` sandbox against
`company/tests/fake-chrome.js`, an in-memory stand-in for exactly the browser
APIs it uses. Each test gets a fresh sandbox; files loaded with `importScripts`
share their top-level bindings, as they do in the browser. The fake can also act
as IT (push a policy), flip *Allow in Incognito*, open incognito tabs, and
restart the service worker with its storage intact.

The fake mirrors the shape of the browser APIs; it is not a browser. The
dashboard has also been driven in headless Chrome during development, but the
extension itself has not been run in an automated browser, because current
Chrome no longer loads unpacked extensions from the command line.

## Releasing

```bash
bash tools/build-installer.sh     # dist/verifai-company-<version>.zip
node tools/build-dashboard.js     # dist/verifai-company-dashboard.html
```

The zip is named from `company/extension/manifest.json` and replaces the
previous one; older builds are in git history. It includes files by name, so
tests, tools and docs cannot reach users. Bump the manifest version and add a
[CHANGELOG](../CHANGELOG.md) entry for every release.

## The portable demo dashboard

`dist/verifai-company-dashboard.html` is the dashboard as one self-contained
file. Opened from disk it shows synthetic sample data, run through the real
redaction rules, and marks itself **DEMO**. It never shows real logs. Those live
only inside the installed extension.

## Conventions

- New detection, redaction or blocking logic goes in `core/`. Wording, admin
  flows and deployment go in the edition.
- Enforcement lives in the service worker, never only in a page.
- Messages are split by sender: capture (content scripts), public (extension
  pages, no sign-in) and admin (extension pages with a session token).
- Every change of policy or settings is logged.
- Security-relevant changes get an entry in [SECURITY-REVIEW.md](../SECURITY-REVIEW.md).

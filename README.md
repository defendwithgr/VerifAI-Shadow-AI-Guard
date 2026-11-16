# VerifAI — Shadow AI Guard

A Chromium browser extension that enforces an AI tool allow-list and strips
personal information out of prompts before they reach an approved AI vendor.

- **Configurable allow and deny lists.** Administrators choose which AI tools are
  approved and which are blocked, from the dashboard's Settings tab. Defaults:
  Gemini, AI Studio and Lovable approved; ~35 other AI services blocked. Every
  blocked attempt, and every change to either list, is logged.
  Blocking covers both navigation and background requests, so an AI API called
  from inside another page is stopped too.
- **Just-in-time PII redaction.** On approved sites, the prompt field is rewritten
  before submission: emails, phone numbers, SINs, SSNs, card numbers (Luhn-checked),
  IBANs, Ontario and Quebec health cards, passports, Canadian and UK postcodes,
  addresses, IPs and labelled dates of birth become `[REDACTED_<TYPE>]`. Also
  personal names, health conditions and medication (GDPR Article 9 special
  category), and label-anchored identifiers — medical record, bank account,
  routing number, UK sort code, Alberta and BC health numbers. Each rule carries
  the regulation it maps to (PIPEDA, Law 25, GDPR, CCPA, HIPAA, GLBA, PCI-DSS).
- **Admin-only access.** The dashboard and settings require an admin passcode, set
  on first run and enforced in the service worker, not just the page. Employees
  see a notice of monitoring and nothing else.
- **Audit dashboard.** Activity and redaction logs with search, action and date
  filters, sortable columns, an overview of counts and trends in which every tile,
  day and bar opens exactly the rows it counts, and CSV / JSON / PDF
  export. Logs stay in browser storage; nothing is written to disk unless exported.

## Status

Working build, **not yet verified in a browser.** The PII rules are unit-tested and
every file passes a syntax check, but the in-page capture paths and the dashboard
still need a manual pass. See the verification section of
[SECURITY-REVIEW.md](SECURITY-REVIEW.md).

Name detection is best-effort and will miss names it does not know — it is not a
reliable control on its own, and section 1.9 of the review explains why. Bulk
tabular data pasted wholesale is still the main gap (section 2.1). Read the review
before deploying this anywhere real.

## Layout

Two editions share one core. Anything that detects, redacts or blocks lives in
`core/` exactly once, so a fix there reaches every edition.

```
core/                     shared by every edition
  extension/
    pii.js                the redaction rules
    monitor.js            content script: capture and redact in the page
    engine.js             approved/blocked lists, block rules, injection, logging
    exporters.js          CSV / JSON / dependency-free PDF writers
    icons/
  tests/                  redaction rule tests
company/                  company edition
  extension/
    manifest.json         permissions and name
    background.js         service worker: admin access, message routing
    dashboard.html/.js    options page: overview, logs, settings
    popup.html/.js        toolbar panel shown to employees
    blocked.html/.js      interstitial shown on a blocked navigation
    managed_schema.json   the settings IT can push (managed mode)
  installer/              install scripts + README-INSTALL.txt
  tests/                  list, admin and managed-mode tests, against a fake Chrome
household/                household edition (not started; see its README)
tools/                    build, test and packaging scripts
build/                    generated, not committed: the folder to load in Chrome
dist/                     packaged installer zip + portable demo dashboard
SECURITY-REVIEW.md        code review, fixes applied, open findings
```

## Building and loading

Chrome needs an extension in a single folder, so an edition is assembled from
`core/` + its own files:

```bash
node tools/build.js company       # -> build/company/
```

Load `build/company/` in `chrome://extensions` (Developer mode → Load unpacked).
After changing any source file, run the build again and click **Reload** on the
extension card. The build refuses a file that exists in both `core/` and the
edition, so an edition can never silently replace a core file.

```bash
bash tools/build-installer.sh     # dist/verifai-company-<version>.zip
node tools/build-dashboard.js     # dist/verifai-company-dashboard.html
```

The installer zip is named from the manifest version and replaces the previous
one; earlier builds are in git history. It includes files by name, so tests,
tools and docs cannot end up in what users download.

## Running the tests

No dependencies, no install step:

```bash
node tools/run-tests.js                        # everything
node core/tests/pii-rules.test.js --explain    # also print which rule claimed what
```

The company tests run the real service worker code in a `vm` sandbox per test,
the way Chrome runs it: files loaded with `importScripts` share their top-level
bindings, and nothing carries over between tests.

## Managed mode (company edition)

When IT pushes VerifAI's settings through Chrome policy, the lists come from the
policy, employees can't change them, and the dashboard leaves employees'
computers. The settings and their JSON are in
`company/installer/README-INSTALL.txt`; the schema is
`company/extension/managed_schema.json`.

To try it on your own Mac without an IT department:

```bash
node tools/build.js company                        # then load build/company/ in Chrome
node tools/make-test-policy.js <extension-id> --org "Acme Corp"
open build/verifai-test-policy.mobileconfig       # approve in System Settings > Device Management
```

Then open `chrome://policy` and click **Reload policies**: the four VerifAI
settings should appear under the extension. Remove the profile in System
Settings when you are done.

## The portable dashboard

`dist/verifai-company-dashboard.html` is a single self-contained file — no
folder, no assets, no dependencies. Open it from anywhere, move it, or send it
to someone.

- **From disk** it generates synthetic sample rows through the real redaction
  rules and marks itself `DEMO` so it cannot be mistaken for live logs.
- **Inside the extension** (`chrome.runtime.id` present) the shim disables itself
  and the page reads the actual logs.

It is a build output; `company/extension/dashboard.html` is the source of truth.

## Installing for others

Unpack `dist/verifai-company-<version>.zip` and follow `README-INSTALL.txt`.

Chrome ignores `--load-extension` outside developer builds, so the installers'
auto-load is best-effort and Load unpacked is the reliable path. Deploying this
as an actual control requires enterprise policy (`ExtensionInstallForcelist`);
without it, a user can remove the extension or simply open a browser window that
was not started from the shortcut.

## Platform support

Chrome, Edge, Brave and Chromium on Windows, macOS and Linux. Firefox and Safari
are not supported — different extension engines.

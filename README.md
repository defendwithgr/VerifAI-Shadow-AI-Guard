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

```
extension/            the Manifest V3 extension
  manifest.json       permissions and injection scope
  background.js       service worker: block rules, logging, retention
  pii.js              the redaction rules
  monitor.js          content script: capture and redact in the page
  dashboard.html/.js  options page: overview, logs, settings
  popup.html/.js      toolbar panel
  exporters.js        CSV / JSON / dependency-free PDF writers
  blocked.html/.js    interstitial shown on a blocked navigation
tests/                unit tests: redaction rules, and list/policy logic
tools/                build scripts: installer zip, single-file dashboard
dist/                 packaged installer zip + portable single-file dashboard
install.sh            macOS / Linux installer
install-windows.ps1   Windows installer
README-INSTALL.txt    end-user install and verification guide
SECURITY-REVIEW.md    code review, fixes applied, open findings
```

## Running the tests

No dependencies, no install step:

```bash
node tests/pii-rules.test.js            # redaction rules
node tests/pii-rules.test.js --explain  # also print which rule claimed what
node tests/lists.test.js                # approved/blocked lists, against a fake Chrome
node tests/admin.test.js                # admin passcode, sessions, lockout
```

65 cases: one per rule, records drawn from realistic synthetic data, false-positive
guards for technical prose, and the known
gaps recorded as explicit expect-nothing cases — so if a future change starts
catching one of them, the test fails and asks to be updated.

## The portable dashboard

`dist/verifai-dashboard.html` is a single self-contained file — no folder, no
assets, no dependencies. Open it from anywhere, move it, or send it to someone.

- **From disk** it generates synthetic sample rows through the real redaction
  rules and marks itself `DEMO` so it cannot be mistaken for live logs.
- **Inside the extension** (`chrome.runtime.id` present) the shim disables itself
  and the page reads the actual logs.

Regenerate it after changing the dashboard, `exporters.js` or `pii.js`:

```bash
node tools/build-dashboard.js
```

`extension/dashboard.html` remains the source of truth and is what the extension
ships, so the live export path has no duplicate copy to drift from. The single
file is a build output.

## Building

```bash
bash tools/build-installer.sh     # dist/verifai-soc-installer-<version>.zip
node tools/build-dashboard.js     # dist/verifai-dashboard.html
```

The installer script names the zip from the manifest version and replaces the
previous one, so `dist/` only ever holds the current build; earlier builds are in
git history. It includes files by name, so dev material such as `tests/` and
`tools/` cannot end up in what users download.

## Installing for testing

Unpack `dist/verifai-soc-installer-<version>.zip` and follow `README-INSTALL.txt`, or load
the `extension/` folder directly via `chrome://extensions` → Developer mode →
Load unpacked.

Chrome ignores `--load-extension` outside developer builds, so the installers'
auto-load is best-effort and the manual path above is the reliable one. Deploying
this as an actual control requires enterprise policy
(`ExtensionInstallForcelist`); without it, a user can remove the extension or
simply open a browser window that was not started from the shortcut.

## Platform support

Chrome, Edge, Brave and Chromium on Windows, macOS and Linux. Firefox and Safari
are not supported — different extension engines.

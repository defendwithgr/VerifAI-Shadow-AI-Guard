# VerifAI — Shadow AI Guard

A Chromium browser extension that enforces an AI tool allow-list and strips
personal information out of prompts before they reach an approved AI vendor.

- **Allow-list enforcement.** Only Gemini, AI Studio and Lovable are permitted.
  ~35 other AI services are blocked by default, and every attempt is logged.
  Blocking covers both navigation and background requests, so an AI API called
  from inside another page is stopped too.
- **Just-in-time PII redaction.** On approved sites, the prompt field is rewritten
  before submission: emails, phone numbers, SINs, SSNs, card numbers (Luhn-checked),
  IBANs, Ontario and Quebec health cards, passports, Canadian and UK postcodes,
  addresses, IPs and labelled dates of birth become `[REDACTED_<TYPE>]`. Each rule
  carries the regulation it maps to (PIPEDA, Law 25, GDPR, CCPA, HIPAA, GLBA, PCI-DSS).
- **Audit dashboard.** Activity and redaction logs with search, action and date
  filters, sortable columns, an overview of counts and trends, and CSV / JSON / PDF
  export. Logs stay in browser storage; nothing is written to disk unless exported.

## Status

Working build, **not yet verified in a browser.** The PII rules are unit-tested and
every file passes a syntax check, but the in-page capture paths and the dashboard
still need a manual pass. See the verification section of
[SECURITY-REVIEW.md](SECURITY-REVIEW.md).

Known gaps, including personal names and health conditions, are listed in section 2
of that review. Read it before deploying this anywhere real.

## Layout

```
extension/            the Manifest V3 extension
  manifest.json       permissions and injection scope
  background.js       service worker: block rules, logging, retention
  pii.js              the redaction rules
  monitor.js          content script: capture and redact in the page
  dashboard.html/.js  options page: overview, logs, block list
  popup.html/.js      toolbar panel
  exporters.js        CSV / JSON / dependency-free PDF writers
  blocked.html        interstitial shown on a blocked navigation
tests/                unit tests for the redaction rules
dist/                 packaged installer zip
install.sh            macOS / Linux installer
install-windows.ps1   Windows installer
README-INSTALL.txt    end-user install and verification guide
SECURITY-REVIEW.md    code review, fixes applied, open findings
```

## Running the tests

No dependencies, no install step:

```bash
node tests/pii-rules.test.js            # assertions
node tests/pii-rules.test.js --explain  # also print which rule claimed what
```

41 cases: one per rule, records drawn from realistic synthetic data, and the known
gaps recorded as explicit expect-nothing cases — so if a future change starts
catching one of them, the test fails and asks to be updated.

## Installing for testing

Unpack `dist/verifai-soc-installer_v4.zip` and follow `README-INSTALL.txt`, or load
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

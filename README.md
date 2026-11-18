# VerifAI — Shadow AI Guard

A browser extension that controls which AI tools people can use at work, and
removes personal information from what they type into the approved ones before
it is sent.

*"Shadow AI"* is AI used without the organization knowing: an employee pasting a
customer list into a chatbot nobody approved. VerifAI makes that use visible,
blocks what isn't allowed, and keeps personal information out of what is.

## What it does

- **Blocks AI tools that aren't approved.** Visiting one shows a block page
  instead, and the attempt is logged. Other pages can't reach it in the
  background either.
- **Redacts personal information on approved AI tools.** Before text is sent,
  25 kinds of personal information are replaced with tags such as
  `[REDACTED_EMAIL]`: contact details, government and health ID numbers, bank
  details, addresses, names, health conditions and medication. Each is tagged
  with the laws that protect it (PIPEDA, Quebec Law 25, GDPR, HIPAA, CCPA,
  PCI-DSS and others).
- **Keeps an audit log** of every visit, prompt, paste, file attachment and
  settings change, with only the redacted text.
- **Admin dashboard** with an overview where every number and chart opens the
  rows behind it, searchable logs, and CSV, JSON and PDF downloads.
- **Admin-only.** The dashboard and settings are behind a passcode; employees see
  only a notice that AI use is monitored.
- **Managed mode for IT.** Companies push the approved and blocked lists through
  Google Admin, Intune or Chrome Enterprise Core; nobody at the computer can
  change them.
- **Warns about private windows.** If VerifAI isn't allowed in incognito, where it
  can't see anything, the dashboard says so and the gap is logged.

## Editions

| Edition | For | Status |
|---|---|---|
| **Company** | Organizations using Microsoft 365 or Google Workspace | Version 2.1.0, in `company/` |
| **Household** | Parents and individuals | Planned, in `household/` |

Both share one engine in `core/`, so every detection and blocking fix reaches
both.

## Documentation

| Read | To learn |
|---|---|
| [Installation](docs/installation.md) | How to install in Chrome, Edge, Brave and other browsers, and how IT deploys it |
| [Coverage](docs/coverage.md) | Which websites are approved and blocked, what personal information is removed, and **what is not covered** |
| [Admin guide](docs/admin-guide.md) | The passcode, the dashboard, the settings, and what each log entry means |
| [Development](docs/development.md) | Code layout, building, testing and releasing |
| [Changelog](CHANGELOG.md) | What changed in each version |
| [Security review](SECURITY-REVIEW.md) | Findings, fixes and open issues |

## Quick start

```bash
node tools/build.js company      # creates build/company/
```

In Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load
unpacked** and choose `build/company`. Set the admin passcode when the
dashboard opens. Full steps for each browser are in [installation](docs/installation.md).

## Status and limits

The redaction rules, lists, admin access, managed mode and incognito handling
are covered by 120+ automated tests, and the dashboard has been checked in a
real browser. The extension has been tried by hand in Chrome; Edge, Brave and a
real company policy deployment have not been tested yet, and it is not yet
published in the Chrome Web Store or Edge Add-ons.

VerifAI only sees what happens in a browser where it is installed and allowed.
**Private windows, phones, AI apps, other browsers, and AI built into the browser
itself are not covered.** Name detection is best effort. Read
[what VerifAI does not cover](docs/coverage.md#what-verifai-does-not-cover) before
relying on it.

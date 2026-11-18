# Changelog

Versions of the company edition. Dates are when each was committed.

## 2.1.0 — 2026-11-17

- **Incognito coverage.** VerifAI checks whether it is allowed in private
  windows and says so: a warning on the dashboard's Overview, with a button to
  the setting, and log entries when coverage is missing or changes. Rows from
  private windows are marked **incognito**.
- **IT policies for private windows**, guest mode and extra profiles documented
  alongside managed mode.
- **Fixed: the `bing.com/chat` entry blocked all of Bing**, search included.
  Entries with a path now block only that path.
- CSV downloads keep every column, including ones older rows lack.
- New documentation in `docs/`: installation per browser, what is and is not
  covered, the admin guide, and the developer guide.

## 2.0.0 — 2026-11-16

- **Managed mode.** IT can push the approved and blocked lists, switch off the
  dashboard on employees' computers, and name the organization, through Google
  Admin, Intune or Chrome Enterprise Core. Policy outranks the computer.
- **Restructure:** a shared `core/` and a `company/` edition, ready for a
  separate household edition. No behaviour change.
- Fixed a race where a policy arriving at startup could be overwritten by the
  built-in lists.
- `tools/make-test-policy.js` creates a macOS profile for trying managed mode.

## 1.6.0 — 2026-11-11

- **Admin-only dashboard and settings**, behind a passcode set on first run and
  enforced in the service worker. Lockout after repeated wrong attempts.
- The popup became an employee-facing notice of monitoring.

## 1.5.0 — 2026-11-11

- **Clickable Overview:** every number, day and bar opens the rows behind it.
- Days and times shown in local time.
- Fixed: card numbers swallowed the following space; passport and date-of-birth
  redaction removed their labels.
- `tools/build-installer.sh` replaces hand-built, numbered zips.

## Portable dashboard — 2026-11-11

- `dist/` gains a single-file demo of the dashboard.

## 1.4.0 — 2026-11-11

- **Configurable approved and blocked lists** in a Settings tab. Redaction
  follows the approved list; approval of a subdomain wins over a blocked parent.
- List and log access restricted to the extension's own pages.

## 1.3.0 — 2026-11-10

- **Redacts personal names, health conditions and medication**, and labelled
  identifiers: medical record, bank account, routing number, UK sort code,
  Alberta and BC health numbers.

## 1.2.0 — 2026-11-10

First version after the security review.

- **Removed the web-dashboard bridge**, through which any site on a shared host
  could read every logged prompt and change the block list.
- Redaction fixes: SINs with a failed check digit, phone numbers inside longer
  numbers, and others. Added Quebec health card, UK postcode and French-style
  addresses.
- More ways text can leave the page are caught: Ctrl/Cmd+Enter, form submit,
  drag-and-drop, and leaving the text box.
- Only redacted text leaves the page.
- Overview tab added to the dashboard.

## 1.1.0 — 2026-10-28

The original build, shared as `verifai-soc-installer_v3.zip`: blocking of
unapproved AI sites, regex-based redaction, and daily exports to Downloads.
Before 1.2.0 it was changed to keep logs only in the browser, and its dashboard
gained filters and a Block AI tab.

# Using VerifAI: the admin guide

For whoever looks after VerifAI on a computer: setting it up, reading the
dashboard, and changing what is allowed.

## First run

When VerifAI is installed, its dashboard opens by itself and asks for an
**admin passcode** of at least 8 characters. The dashboard and the settings are
behind that passcode; nobody else using the browser can open them.

- There is no recovery. If the passcode is lost, VerifAI has to be removed and
  installed again, which deletes its logs.
- After 5 wrong attempts, sign-in pauses for 30 seconds, then for longer each
  time, up to an hour. Every wrong attempt is logged.
- You are signed out after 30 idle minutes, or with the **Lock** button.

On a company computer in managed mode, there is no passcode and usually no
dashboard; see [managed mode](#managed-mode).

## What employees see

Clicking the VerifAI shield shows everyone a notice that AI use in the browser
is monitored, what is blocked, and that personal information is removed before
it is sent. It shows no log data. Telling people they are monitored is good
practice and in many places a legal requirement, for example Ontario's written
electronic-monitoring policy for employers with 25 or more employees, PIPEDA,
Quebec's Law 25 and GDPR.

## The dashboard

Open it from the shield icon → **Admin dashboard**. It has four tabs.

### Overview

- **Headline numbers**: activities, blocked attempts, prompts submitted and
  personal-information items removed.
- **Activity by day** for the last 14 days, in your local time.
- **Top AI tools**, **PII types redacted** and **Activity by action**.
- **Everything is clickable.** Click a number, a day or a bar to open the exact
  rows behind it. The filter shows as a tag with an ✕ to remove it.
- An **incognito warning** appears when VerifAI is not allowed in private
  windows, with a button that opens the setting.

The date range at the top applies to everything on the page.

### AI Activities and Redacted PII

The logs. You can:

- search every column, filter by action and by date
- sort by any column
- click a row to see its full record
- download what is on screen as **CSV**, **JSON** or **PDF**
- **Clear** all logs (asks first, and cannot be undone)

Rows from private windows are marked **incognito**. Times are shown in local
time; downloads keep exact UTC timestamps.

The log keeps the most recent **50,000** entries in the browser. Nothing is
written to disk unless you download it. When older entries have been dropped,
the page says so.

### Settings

- **Approved AI agents** and **Blocked AI agents**: add a website, or remove
  one. Adding a site to one list takes it off the other. Entries marked
  *default* come back with **Reset both lists**. Reload any open AI tab after a
  change, so redaction starts there.
- **Admin passcode**: change it. This signs out every other admin session.

What each list does is explained in [coverage](coverage.md).

## What the log records

| Action | Meaning |
|---|---|
| `BLOCKED` | Someone opened a blocked AI site |
| `BLOCKED_EMBED` | A page tried to load a blocked AI site inside it |
| `ALLOWED_VISIT` | Someone opened an approved AI site |
| `PROMPT_SUBMITTED` | Text was sent to an approved AI site (redacted copy logged) |
| `PASTE` | Text was pasted into an approved AI site |
| `FILE_UPLOAD` | A file was attached on an approved AI site (name only) |
| `ALLOWLIST_ADD`, `ALLOWLIST_REMOVE` | The approved list was changed |
| `BLOCKLIST_ADD`, `BLOCKLIST_REMOVE` | The blocked list was changed |
| `SETTINGS_RESET` | Both lists were reset to the defaults |
| `POLICY_UPDATED` | IT's policy was applied, changed or removed |
| `INCOGNITO_COVERED` | VerifAI was allowed in private windows |
| `INCOGNITO_NOT_COVERED` | VerifAI is not, or is no longer, allowed in private windows |
| `ADMIN_PASSCODE_SET` | The admin passcode was created |
| `ADMIN_UNLOCK` | An admin signed in |
| `ADMIN_UNLOCK_FAILED` | Someone entered a wrong admin passcode |
| `ADMIN_PASSCODE_CHANGED` | The admin passcode was changed |
| `LOGS_CLEARED` | An admin cleared the logs |

The logs never contain the original personal information, only the redacted
text.

## Managed mode

When IT deploys VerifAI with company policy (see
[installation](installation.md#3-company-deployment-managed-mode)):

- The lists come from IT. Settings shows them, marked as set by your
  organization, and they cannot be changed on the computer.
- By default there is **no dashboard** on employees' computers; it shows
  "Managed by *your organization*" instead. IT can switch the dashboard back on
  for troubleshooting.
- The popup names the organization.
- Every policy change is logged.

A central console for seeing every employee's activity in one place is planned
but not built yet.

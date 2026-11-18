# VerifAI SOC extension — code review and remediation

**Target:** the VerifAI extension (Manifest V3), now split into a shared `core/` and a `company/` edition, plus per-OS installers. Paths below that predate the split refer to files now in `core/extension/` (`pii.js`, `monitor.js`, `engine.js`) or `company/extension/` (`background.js`, the dashboard, popup and block page); tests moved to `core/tests/` and `company/tests/`.
**Date:** 2026-11-10.
**Method:** full read of every source file; a dependency-free unit harness for the
PII rules (`tests/pii-rules.test.js`); and a scan of the rules against the
synthetic records in `test-data/Sample_User_Details.docx`.

**Not done:** the extension was not loaded into a browser as part of this review.
Everything below is from reading the code and from unit-testing the parts that
run outside a browser. The changes to `monitor.js` in particular alter behaviour
inside live pages and still need a manual pass on an approved AI tool before release.

---

## 1. Findings fixed

### 1.1 Any Lovable-hosted page could read the full log and edit policy — Critical

`bridge.js` was injected into `https://*.lovable.app/*`, a shared host where
unrelated apps live, and relayed four commands to the extension with no check on
who was asking. Any page on that domain could request `GET_LOGS` — every captured
prompt and every PII finding — or `REMOVE_BLOCK` to quietly re-enable ChatGPT.

Worth stating plainly, because it shapes the fix: **an origin check could not have
closed this.** When a page messages itself, `event.origin` is the page's own
origin, so it identifies the page, not the script. Two scripts on one page are
indistinguishable to the browser, and a third-party library on the dashboard
would have passed any such check.

**Resolution:** the web dashboard was dropped from the product, so `bridge.js` was
deleted outright along with its `content_scripts` entry. The extension's own
options page already does everything the web dashboard did, over `chrome.runtime`,
which needs no page-facing relay. This also removed the `http://localhost/*`
injection, where any local process could have driven the extension.

Removing the surface is strictly better than guarding it: nothing to keep in sync,
and no way for a later change to reopen it.

### 1.2 SIN-shaped text was skipped when its check digit failed — High

The Luhn gate on `CA_SIN` was applied to every form of the number. Both SINs in
the sample data (`046-581-209`, `193-456-782`) are not Luhn-valid and were
therefore **not redacted at all**. A mistyped real SIN would leak the same way.

**Resolution:** separators now carry the evidence. `046-581-209` is SIN-shaped
enough to redact on sight; only the bare 9-digit form still requires Luhn, which
is what stops it flagging every 9-digit order number.

### 1.3 `PHONE` consumed 10 digits out of longer numbers — High

The phone pattern had no anchor against surrounding digits, so the 12-digit
account number `000123456789` was rewritten to `00[REDACTED_PHONE]` — corrupting
the value while still leaking its first two digits.

(This one was introduced during this review, by making the phone separators
optional. It is a good illustration of why the harness exists: the bug was
invisible in hand-written test strings and obvious the moment real records ran
through it.)

**Resolution:** `(?<!\d)` and `(?!\d)` boundaries, so the rule only matches a
digit run that is exactly phone-shaped.

### 1.4 The `PASSPORT` rule redacted its own label — Medium

`[A-Z0-9]{6,9}` under the `i` flag matched the word `Number`, so the bare table
header `Passport Number` was replaced with `[REDACTED_PASSPORT]`.

**Resolution:** a lookahead now requires the value to contain at least one digit.

### 1.5 Coverage gaps closed — Medium

| Gap | Change |
|---|---|
| Lowercase Ontario health cards | added the `i` flag |
| Lowercase street addresses (`123 main street`) | rule made case-insensitive |
| Unseparated SIN (`046454286`) | separators now optional, Luhn-gated |
| Unseparated phone (`4165550123`) | separators now optional |
| Quebec health insurance (RAMQ) | new `QC_HEALTH_CARD` rule |
| UK postcodes | new `UK_POSTCODE` rule |
| French/Quebec addresses (`420 Rue Maple`) | new pattern — the street type precedes the name, which the English suffix rule cannot express |
| `version 1.2.3.4` flagged as an IP | lookbehind excludes `v`/`version`, since prompts to AI coding tools are full of version strings |

### 1.6 Capture paths that bypassed redaction — Medium

`monitor.js` only intercepted Enter, a send-button click matched by a label
regex, and paste. Anything else reached the model unredacted.

**Resolution:** added `Ctrl`/`Cmd+Enter`, form `submit`, and drag-and-drop text.
The fragile label heuristic is no longer the only defence: **any** click outside
the input field now sanitises the field, on the principle that a field the user
has stopped editing should not still hold PII. Clicks inside the field are left
alone, so typing is undisturbed. Field tracking also falls back to
`document.activeElement` instead of relying solely on a remembered `focusin`.

### 1.7 Raw PII crossed the message channel — Low

`monitor.js` sent the original text to the service worker, which redacted it
there. The redaction is now done once, in the page, and only the redacted text
plus finding metadata is sent. `background.js` accepts pre-redacted input and
still redacts anything it logs itself.

### 1.8 Over-broad content-script injection — Low

`monitor.js` was injected into `https://*.lovable.app/*` — every app anyone has
published on Lovable. Those are user-built apps, not AI prompt surfaces, so the
redaction and its toast fired on unrelated sites. Narrowed to `lovable.dev` and
`*.lovable.dev`, the actual AI tool. The policy allow-list in `background.js` was
left untouched: whether Lovable is an approved tool is a policy decision, not a
code one.

### 1.9 Names, health information and label-anchored identifiers — added

The gaps recorded in 2.1 of the first revision are now largely closed, using
three techniques the original rule set did not have.

**Label-anchored identifiers.** MRN, bank account, routing number, UK sort code,
and Alberta and BC health numbers have no distinguishing shape — a bare 9-digit
number could be anything. These rules match the *label* and redact only the
*value*, using lookbehind so the label is never consumed. (Consuming it is what
made `Passport Number` redact itself; see 1.4.)

**Health information** — GDPR Article 9 special category, and PHI under HIPAA and
PHIPA — is detected three ways, because a condition or drug name has no shape to
match: a lexicon of ~110 conditions and treatments, a dose pattern
(`Metformin 500 mg BID`), a dose form (`Salbutamol inhaler PRN`), and distinctive
drug endings (`-formin`, `-pril`, `-statin`) for a mention with no dose.

**Personal names** work two ways. Labelled (`my name is …`, `Patient: …`) is
high-precision and is the realistic shape in a typed prompt. Unlabelled needs a
gazetteer of given names followed by a capitalised surname, and that carries two
honest limits: any such list is partial and culturally skewed, so a miss means
nothing at all; and a given name that is also a place over-redacts. Guards are in
place — a following street type, institution or all-caps token (`Victoria BC`,
`Amy API`) does not make a person — and the whole pass can be switched off with
`DETECT_UNLABELLED_NAMES` in `pii.js` if the over-redaction proves worse than the
leak. **It should not be treated as reliable name detection.** Doing that properly
needs named-entity recognition, which does not fit a regex content script.

### 1.10 Configurable approved and blocked lists — added

The approved list was hardcoded, so an organisation using anything other than
Gemini or Lovable could not adopt the tool. Both lists are now managed from the
dashboard's Settings tab. Four things had to be right for that to be safe:

- **Redaction follows approval.** The monitor's injection targets were a static
  `content_scripts` list in `manifest.json`, fixed at install time. Making the
  allow list editable on its own would have let a user approve a new tool and
  leave it with **no PII redaction at all** — worse than blocking it. Injection is
  now registered at runtime via `chrome.scripting.registerContentScripts`, from
  the live list, and the static entry is removed.
- **Approval wins over a blocked parent.** A block rule on `||openai.com` also
  matches `chat.openai.com`, so approving a subdomain would silently fail. Each
  approved domain now gets a `declarativeNetRequest` `allow` rule at a higher
  priority, and navigation logging checks approval first, so the same visit is
  not recorded as a block.
- **Policy changes are admin-only.** List changes, reading logs and clearing them
  are accepted only from the extension's own pages. A content script running
  inside a web page cannot change policy, whatever that page does — the lesson of
  1.1, applied to the new surface.
- **Every change is audited.** `ALLOWLIST_ADD`, `ALLOWLIST_REMOVE`,
  `BLOCKLIST_ADD`, `BLOCKLIST_REMOVE` and `SETTINGS_RESET` are logged like any
  other activity.

The block page now names the approved tools from the live settings rather than
a fixed list, and builds its links with DOM nodes, since the entries are
user-entered. `lovable.app` was dropped from the default approved list for the
reason given in 1.8. Covered by `tests/lists.test.js`.

Who can edit the lists is now restricted to the admin; see 1.12.

### 1.11 Redaction damaged the text around it — Low

Found by looking at rendered output rather than by any test, which is why the
harness now also checks exact output for a set of cases, not only which types
were found.

- The card rule allowed a separator after *every* digit, including the last, so
  it consumed the following space: `card 4111 … 1111 expires` became
  `card [REDACTED_CREDIT_CARD]expires`. Present since the original build.
  Separators are now allowed only between digits.
- The passport and date-of-birth rules consumed their labels (`Passport No:`
  vanished), unlike every later label rule. Both now use lookbehind, so the
  label stays and only the value is replaced.

The dashboard's day boundaries also moved from UTC to the viewer's local
calendar, with table timestamps displayed locally to match; stored and exported
values remain ISO UTC. Under UTC days, an evening event appeared on the next
day's column, and the chart's last column was tomorrow.

### 1.12 Dashboard and settings restricted to administrators — added

Anyone using the browser could open the dashboard, read every logged prompt and
change the approved and blocked lists. Both are now admin-only.

- **Enforced in the service worker.** Every admin message (`GET_LOGS`, `CLEAR`,
  `GET_LISTS`, every list change, `CHANGE_PASSCODE`) must carry a session token,
  issued only after a correct passcode. Locking the screen alone would be
  bypassed by sending those messages from the page's developer console.
- **The passcode is never stored**: only a PBKDF2-SHA256 hash, 600,000
  iterations, random 16-byte salt, compared in constant time.
- **Sessions** are 256-bit random tokens kept in `chrome.storage.session`, which
  content scripts cannot read and the browser clears on exit. 30-minute sliding
  idle timeout. Changing the passcode ends every other session.
- **Guessing is throttled and visible**: after five wrong attempts sign-in pauses
  for 30 s, doubling each time to an hour, and the right passcode is refused
  while paused. Every failure is logged as `ADMIN_UNLOCK_FAILED`.
- **First run**: the dashboard opens itself on a fresh install (not on updates),
  so the administrator sets the passcode before anyone else can.
- **Least privilege for public pages**: the block page uses `GET_APPROVED`, which
  needs no sign-in and returns the approved list only. The popup shows a notice
  of monitoring and no log data; telling employees they are monitored is good
  practice and, under PIPEDA and GDPR, frequently a legal requirement.
- Capture keeps logging while the dashboard is locked.

**The limit.** On an unmanaged machine, anyone who can switch on Developer mode
can remove and reinstall the extension (wiping the logs and setting a new
passcode), or open the service worker's developer tools and edit its storage.
This gate stops casual and curious access, not a determined local user with
browser admin rights. Closing that needs Chrome enterprise policy: force-install
(`ExtensionInstallForcelist`), developer mode off
(`ExtensionDeveloperModeSettings`), and extension devtools off
(`DeveloperToolsAvailability`). See 2.2.

Covered by `tests/admin.test.js` (15 cases), and the sign-in flow was driven end
to end in headless Chrome: setup, mismatched and short passcodes, expiry, wrong
passcode, recovery, and no log reads while locked (10 checks).

### 1.13 Managed mode — added

IT can now push VerifAI's settings through Chrome policy (managed storage,
declared in `company/extension/managed_schema.json`): the approved and blocked
lists, whether a dashboard exists on employees' computers, and the organization
name shown to them. Managed storage cannot be written by the extension or by
anyone at the computer.

- **One owner for the lists.** While a policy is present it owns both lists, and
  every local list change is refused in the service worker. Letting policy own
  one list and the computer the other was rejected: a local approval of a
  subdomain could then override a block set by policy.
- **No dashboard by default.** Admin, log and sign-in messages are refused with
  `MANAGED`, even with a valid session token, unless IT sets `localDashboard` to
  `enabled`. Switching the dashboard off ends every open admin session. A
  managed fresh install does not open the admin screen at the employee.
- **Policy entries are untrusted input**: cleaned and validated like typed
  domains, with invalid ones dropped and counted in the log.
- **Changes apply at once** via `storage.onChanged` and are logged as
  `POLICY_UPDATED`; removing the policy returns control to the computer.
- **Race fixed while building this.** The lists can be read twice at once, e.g.
  the startup read and a policy arriving moments later. The startup read takes
  an extra step, finished last, and replaced the policy lists with the built-in
  ones. Only the most recently started read may now update the lists. A test
  repeats the startup race 20 times.

The policy source is a small hook in the shared engine (`setPolicySource`), so
the household edition can supply its own later without touching core logic.

Managed mode protects settings, not the extension's presence: preventing
removal still needs force-install and developer mode off, set in the same
policy tool (see 2.2). Covered by `company/tests/managed.test.js` (13 cases); the
managed screens were also checked in headless Chrome (12 checks). Not yet
verified against a real Google Admin, Intune or Chrome Enterprise Core policy.

### 1.14 Private windows were an invisible gap — partly mitigated

Browsers run an extension in incognito, InPrivate or private windows only if the
user allows it, and VerifAI never asked. In such a window, blocked AI sites
opened, nothing was redacted, and nothing was logged. Worse, an extension that is
off in a window cannot see that window at all, so it cannot record that it was
used. Nothing in the extension or its documentation mentioned this.

VerifAI cannot close this itself; it can stop it from being silent:

- **Coverage is reported.** At every service worker start, VerifAI asks the
  browser whether it is allowed in private windows
  (`chrome.extension.isAllowedIncognitoAccess`) and shows a warning on the
  dashboard's Overview when it is not, with a button that opens the setting. An
  answer the browser won't give is reported as unknown, never as a problem.
- **Changes are logged.** `INCOGNITO_NOT_COVERED` is logged once when coverage is
  missing, and again if it is switched off later; `INCOGNITO_COVERED` when it is
  switched on. Browsers restart an extension when this setting changes, so the
  change is caught at the next start.
- **Private-window activity is marked.** When VerifAI is allowed there, every
  log row from a private window carries `incognito: true`, shown in the
  dashboard and kept in downloads.
- **The real fix is documented** for IT: `IncognitoModeAvailability` /
  `InPrivateModeAvailability` = 1, plus turning off guest mode and new profiles,
  which bypass VerifAI the same way.

Covered by `company/tests/incognito.test.js`. Open part: 2.6.

### 1.15 Blocking Bing's chat blocked all of Bing — Medium

The default blocked list contains `bing.com/chat`, but the network rules kept
only the host, so the rule became `||bing.com`: every Bing search showed the
block page, and was logged as an attempt to use an unapproved AI. Present since
the original build. Entries with a path now produce a rule with the path
(`||bing.com/chat`), and navigation logging checks the path too. A test confirms
Bing search is untouched and Bing chat is blocked.

---

## 2. Open findings

### 2.1 Bulk tabular data pasted wholesale — High

Label anchoring works on prose, which is how PII appears in a typed prompt
("my routing number is …"). It cannot work on a pasted table whose header row
sits far from its values. In `test-data/Sample_User_Details.docx` the following
are still not detected, for exactly that reason:

| Category | Example | Why |
|---|---|---|
| Unlabelled passport numbers | `DR514345`, `GBR884210` | two or three letters plus digits is the shape of countless product codes; matching it would redact half of any technical prompt |
| Bare bank account numbers | `000123456789` | a 10–17 digit run with no label. Matching it generally would hit Unix timestamps in ms, which appear constantly in prompts to an AI coding tool |
| Bare routing numbers | `999000192` | 9 digits, no label. The ABA checksum would qualify them, but the synthetic records fail it — the same trap as the SIN in 1.2, so a checksum must never be the only gate |

Chasing these with shape-only rules would make the tool unusable beside Lovable,
which is an approved AI coding tool. The better control for bulk data is not a
better regex: **the `PASTE` action is already logged with its finding count**, so
a policy could alert on, or block, a large paste into an AI prompt regardless of
what the rules recognise inside it. That is the recommended next feature.

### 2.2 Deployment is user-defeatable — High

`--load-extension` is deprecated and ignored by current Chrome outside developer
builds, which is why `README-INSTALL.txt` carries a manual "Load unpacked"
fallback. Any control installed this way can be removed by the user, and simply
opening a browser window that was not started from the shortcut bypasses it
entirely. For real enforcement this needs enterprise policy
(`ExtensionInstallForcelist`) pushed by whoever manages the fleet.

### 2.3 In-page redaction cannot be guaranteed — Medium

Interception races the page's own JavaScript: the field is rewritten and the site
is expected to read it afterwards. Manifest V3 removed blocking `webRequest`, so
inspecting and rewriting the outgoing request body — the one place interception
*would* be reliable — is no longer possible. In-page capture is the only door MV3
leaves open, and its limits are structural, not a defect in this code.

### 2.4 Each PII finding stores the whole prompt — Low

`_log` writes one `pii` row per finding, each holding the complete redacted
prompt in `redacted_text`. A prompt with five findings stores the text five
times. Harmless at small volumes; wasteful at the 50,000-row cap, and it makes
the Redacted PII table show whole messages rather than the item found.

### 2.5 Accepted over-redaction — Low

Bare 10-digit numbers are now treated as phone numbers, and a lowercase
three-word phrase ending in a street suffix as an address. Both over-redact. For
a DLP control that is the safer error — a false negative leaks real PII, a false
positive only alters the user's own prompt — but it is a deliberate trade, and
each is a one-line revert if it proves annoying in practice.

---

### 2.6 Private windows, guest windows and other profiles — High

VerifAI does nothing in a browser window where it is not running: a private
window it is not allowed in, a guest window, or a browser profile it is not
installed in. A user who knows this can avoid every control, and the activity
cannot be logged. 1.14 makes the gap visible on each computer; only browser
policy closes it (`IncognitoModeAvailability` or `InPrivateModeAvailability` = 1,
`BrowserGuestModeEnabled` = false, `BrowserAddPersonEnabled` or
`BrowserAddProfileEnabled` = false), and on unmanaged computers it stays open.
On children's computers, Google Family Link turns incognito off.

### 2.7 AI the extension cannot reach — Medium

Some AI use never passes through a web page VerifAI acts on: AI built into the
browser itself (Edge's Copilot sidebar, Gemini in Chrome), AI assistants inside
sites on neither list (for example in Google Docs or Office on the web), desktop
and phone AI apps, and any browser on a phone. These are listed for users in
`docs/coverage.md`. The controls for them are browser and device policy, and the
admin settings of Google Workspace and Microsoft 365.

## 3. Verification

`core/tests/pii-rules.test.js` covers 75 cases: one per rule, the real records from
the sample data, and the accepted gaps in 2.1 recorded as explicit
expect-nothing cases, so that if a future change starts catching them the test
fails and asks to be updated. It also carries false-positive guards — technical
prose such as `Victoria BC`, `the Jordan curve theorem`, `version 1.2.3.4` and
`set the timeout to 500 ms` must come through untouched.

```
node tools/run-tests.js                        # every suite
node core/tests/pii-rules.test.js --explain    # also prints which rule claimed what
```

All 75 pass, including 10 exact-output checks (1.11). The company edition's
suites run the real service worker in a `vm` sandbox against an in-memory fake
of the browser APIs it uses: lists (11 cases, 1.10), admin access (15, 1.12),
managed mode (13, 1.13) and incognito and path entries (8, 1.14–1.15). A docs
suite checks the documentation names every default site, PII type and log
action. All pass. Every extension file passes `node --check`, and
`manifest.json` parses.

The dashboard's Overview drill-down was exercised in headless Chrome against the
single-file build: every tile, day column and bar was clicked, and all 39 opened
exactly the number of rows they display; removing the filter chip restored the
full table. That covers the dashboard code, fed by demo data rather than by the
extension's service worker.

**Still unverified:** everything that needs the extension running inside a
browser — the capture paths in `monitor.js`, the Settings tab against the real
service worker, dynamic injection on a newly approved tool, and whether
redaction lands before the approved AI tool reads the field. Before release, work through the "CHECK THAT IT WORKS" section
of `README-INSTALL.txt` and add a drag-and-drop and a Ctrl+Enter case to it.

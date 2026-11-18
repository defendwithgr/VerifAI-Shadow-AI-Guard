# Installing VerifAI

VerifAI is a browser extension for **Chromium-based browsers**. There are three
ways to install it, depending on who you are:

| You are | Use |
|---|---|
| Trying it, or testing a change | [Load it unpacked](#1-load-unpacked-any-chromium-browser) |
| Setting up one or a few computers yourself | [The installer](#2-the-installer-one-computer-at-a-time) |
| An IT team rolling it out to a company | [Managed deployment](#3-company-deployment-managed-mode) |

## Supported browsers

| Browser | Status | Extensions page | Private-window switch |
|---|---|---|---|
| Google Chrome | Supported, the browser VerifAI is tested in | `chrome://extensions` | *Allow in Incognito* |
| Microsoft Edge | Supported (same engine); not yet tested in Edge | `edge://extensions` | *Allow in InPrivate* |
| Brave | Supported (same engine); not yet tested in Brave | `brave://extensions` | *Allow in Private* |
| Chromium | Supported (same engine) | `chrome://extensions` | *Allow in Incognito* |
| Opera, Vivaldi, Arc | Chromium-based and likely to work; untested | — | — |
| Firefox, Safari | **Not supported**: different extension systems | — | — |
| Any browser on a phone or tablet | **Not supported**: mobile browsers do not run these extensions | — | — |

## 1. Load unpacked (any Chromium browser)

The quickest way, and the one to use while VerifAI is being developed.

1. Build the extension folder (see [development](development.md)):
   ```bash
   node tools/build.js company
   ```
   This creates `build/company/`.
2. Open the browser's extensions page from the table above.
3. Turn on **Developer mode** (top right in Chrome and Brave; in the left-hand
   panel in Edge).
4. Click **Load unpacked** and choose the `build/company` folder.
5. Check the VerifAI card shows the version you expect.
6. Pin it: click the puzzle-piece icon in the toolbar and pin
   **VerifAI Security Operations Center**.
7. The dashboard opens and asks you to **set the admin passcode**. Do this
   before anyone else uses the browser.
8. Turn on the private-window switch from the table above (see
   [Incognito](#incognito-and-private-windows)).

To update after a code change: run the build again and click **Reload** on the
VerifAI card. To remove it: click **Remove** on the card. Removing deletes its
logs and its passcode.

## 2. The installer (one computer at a time)

`dist/verifai-company-<version>.zip` contains the extension plus installer
scripts for Windows, macOS and Linux. Unzip it and follow the
`README-INSTALL.txt` inside. In short:

| System | Run |
|---|---|
| Windows | `Install-ShadowAIGuard.bat` (if Windows warns, choose *More info* → *Run anyway*) |
| macOS | right-click `Install-ShadowAIGuard.command` → *Open* |
| Linux | `bash install.sh` |

The installer copies the extension to a fixed place on the computer
(`%LOCALAPPDATA%\ShadowAIGuard\extension` on Windows,
`~/.shadow-ai-guard/extension` on macOS and Linux) and opens the browser's
extensions page. Current browsers no longer load extensions automatically, so
finish with **Load unpacked** on that folder, as in section 1.

This route suits a few personal computers. It cannot stop anyone at the
computer from removing VerifAI.

## 3. Company deployment (managed mode)

For a company, IT pushes VerifAI and its settings with the tools it already
uses, so it installs itself on every computer and cannot be removed or edited.

| Company uses | Tool |
|---|---|
| Google Workspace | Google Admin console → Chrome browser → Apps & extensions |
| Microsoft 365 with Intune | Intune settings catalog (Edge and Chrome) |
| Microsoft 365 without Intune | Chrome Enterprise Core (free) for Chrome |

> **Not ready for this yet.** A force-installed extension must come from the
> Chrome Web Store or Edge Add-ons, and VerifAI has not been published yet. Until
> it is, managed mode can be tried on one Mac with the test profile below.
> Step-by-step guides for each tool will follow publication.

### Settings IT can push to VerifAI

| Setting | Values | Effect |
|---|---|---|
| `allowedAgents` | list of websites | Replaces the approved list |
| `blockedAgents` | list of websites | Replaces the blocked list |
| `localDashboard` | `disabled` (default) or `enabled` | Whether employees' computers have a dashboard at all |
| `organizationName` | text | Shown to employees in the VerifAI popup |

As JSON, the form Google Admin and Intune accept:

```json
{
  "allowedAgents":    { "Value": ["gemini.google.com", "chatgpt.com"] },
  "blockedAgents":    { "Value": ["claude.ai", "perplexity.ai", "deepseek.com"] },
  "localDashboard":   { "Value": "disabled" },
  "organizationName": { "Value": "Acme Corp" }
}
```

While any of these is set, the lists come only from IT, nobody at the computer
can change them, and every change IT makes is logged.

### Browser policies to set alongside

VerifAI's own settings protect its lists. These browser policies, set in the
same tool, protect VerifAI itself:

| Purpose | Chrome policy | Edge policy |
|---|---|---|
| Install VerifAI and stop its removal | `ExtensionInstallForcelist` | `ExtensionInstallForcelist` |
| Stop Developer mode, which can remove or edit extensions | `ExtensionDeveloperModeSettings` = `1` | check Microsoft's Edge policy list for your version |
| **Turn off incognito / InPrivate** | `IncognitoModeAvailability` = `1` | `InPrivateModeAvailability` = `1` |
| Turn off guest mode | `BrowserGuestModeEnabled` = `false` | `BrowserGuestModeEnabled` = `false` |
| Stop new browser profiles | `BrowserAddPersonEnabled` = `false` | `BrowserAddProfileEnabled` = `false` |

Without the last three, a private window, a guest window or a second profile
runs without VerifAI. See [what VerifAI covers](coverage.md#what-verifai-does-not-cover).

### Trying managed mode on your own Mac

```bash
node tools/build.js company      # then Load unpacked build/company, and copy its ID
node tools/make-test-policy.js <extension-id> --org "Acme Corp"
open build/verifai-test-policy.mobileconfig
```

Approve the profile in **System Settings → General → Device Management**. Then
open `chrome://policy`, click **Reload policies**, and check the four VerifAI
settings appear under the extension. The test policy swaps two sites on purpose
(it approves `chatgpt.com` and blocks `claude.ai`), so it is easy to see that the
policy is in force. Remove the profile in Device Management when you are done.

## Incognito and private windows

Browsers switch extensions **off** in private windows unless you allow them. In
a private window without VerifAI, blocked AI sites open, nothing is redacted, and
nothing is logged. VerifAI cannot record that this happened.

- **Company computers:** turn private windows off with the policies above. This
  is the only reliable fix.
- **Your own computer:** extensions page → VerifAI → **Details** → turn on the
  private-window switch from the browser table. Anyone at the computer can turn
  it off again; VerifAI logs when that happens the next time it starts.
- **Children's computers:** Google Family Link turns incognito off for supervised
  accounts.

When VerifAI is not allowed in private windows, its dashboard shows a warning on
the Overview tab with a button that opens the right settings page.

## Check that it works

1. Visit `chatgpt.com` → the VerifAI block page appears.
2. Visit `bing.com` and search → works normally (only `bing.com/chat` is blocked).
3. On `gemini.google.com`, type `my email is test@example.com` and press Enter →
   the email becomes `[REDACTED_EMAIL]` and a notice appears.
4. Try the other ways text leaves the page: Ctrl/Cmd+Enter, clicking outside the
   box, pasting, and dragging text in.
5. Open the dashboard (shield icon → **Admin dashboard**) and find each action in
   **AI Activities**.
6. If you allowed private windows, repeat step 1 in one; the row is marked
   **incognito**.

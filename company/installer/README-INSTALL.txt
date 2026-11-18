VERIFAI SECURITY OPERATIONS CENTER - EASY INSTALL GUIDE
Shadow AI and Redacted PII Monitoring Tool

What it does
- Lets you choose which AI tools are approved and which are blocked, from the
  dashboard's Settings tab. Out of the box, Google Gemini, AI Studio and Lovable
  are approved, and about 35 others (ChatGPT, Claude, Copilot, Perplexity,
  DeepSeek, Grok, etc.) are blocked. Every blocked attempt is logged.
- Hides personal information (email, phone, SIN, SSN, card numbers, IBAN,
  Ontario and Quebec health cards, passport, date of birth, Canadian and UK
  postcodes, address, IP) BEFORE it is sent to any approved AI tool. Rules follow
  PIPEDA/Law 25 (Canada), GDPR (EU/UK), CCPA/HIPAA/GLBA (USA) and PCI-DSS.
- Hides personal names, health conditions and medication, and labelled
  identifiers (medical record, bank account, routing number, UK sort code,
  Alberta and BC health numbers). Name detection is best-effort: it will miss
  names it does not know. See SECURITY-REVIEW.md before relying on it.
- Keeps a log of every activity inside the browser. Nothing is written to disk
  unless you click a download button, and then it goes to:
    Downloads/<Month><Year>/AI_Activity_Logs<dd.mm.yyyy>.csv / .json / .pdf
    Downloads/<Month><Year>/Redacted_Pii_Activity_Logs_<dd.mm.yyyy>.csv / .json / .pdf
  The log holds up to 50,000 entries; the dashboard says so when older ones
  have been dropped.

Works with: Google Chrome, Microsoft Edge, Brave, Chromium (Windows, Mac, Linux).
Not supported: Firefox, Safari.

-------------------------------------
FIRST RUN - FOR THE ADMINISTRATOR
-------------------------------------
The dashboard and the AI settings are for administrators only. When the
extension is installed, the dashboard opens by itself and asks you to set an
ADMIN PASSCODE (8 characters or more). Set it straight away, before handing
the browser to anyone else.
- Keep it safe. There is no recovery: if it is lost, the extension has to be
  removed and installed again, which deletes its logs.
- After 5 wrong attempts, sign-in pauses for 30 seconds, then longer each
  time. Every failed attempt is logged.
- The admin is signed out after 30 idle minutes, or with the "Lock" button.
- Everyone else who clicks the shield icon sees a notice that AI use is
  monitored, and an "Admin dashboard" button that asks for the passcode.
Note: on a personal or unmanaged computer, anyone who can turn on Chrome's
Developer mode can remove the extension. To stop that in an organization,
install it through Chrome enterprise policy.

-------------------------------------
FOR IT: MANAGED MODE
-------------------------------------
When you deploy VerifAI through Google Admin, Microsoft Intune or Chrome
Enterprise Core, you can also push its settings. Employees cannot change them.
While any setting below is present, VerifAI is in MANAGED MODE:
- The approved and blocked lists come only from your policy.
- The dashboard is removed from employees' computers (unless you enable it),
  so there is no admin passcode to set and no admin screen on their machines.
- The popup tells employees which organization monitors AI use.
- Every policy change is applied at once and logged.

Settings (the extension's policy, as JSON):

  {
    "allowedAgents":    { "Value": ["gemini.google.com", "chatgpt.com"] },
    "blockedAgents":    { "Value": ["claude.ai", "perplexity.ai", "deepseek.com"] },
    "localDashboard":   { "Value": "disabled" },
    "organizationName": { "Value": "Acme Corp" }
  }

- allowedAgents / blockedAgents: websites, subdomains included. A list you
  leave out keeps the built-in default. Invalid entries are ignored, and the
  number ignored is logged.
- localDashboard: "disabled" (default) or "enabled". Enabled keeps the
  dashboard on each computer, behind the admin passcode, for troubleshooting.
  The lists stay read-only either way.
- organizationName: shown to employees in the popup.

Also set these browser policies, or VerifAI can be avoided:
- Force-install VerifAI:   ExtensionInstallForcelist
- No Developer mode:       ExtensionDeveloperModeSettings = 1 (Chrome)
- No private windows:      IncognitoModeAvailability = 1 (Chrome)
                           InPrivateModeAvailability = 1 (Edge)
- No guest windows:        BrowserGuestModeEnabled = false
- No new profiles:         BrowserAddPersonEnabled = false (Chrome)
                           BrowserAddProfileEnabled = false (Edge)
In a private window, a guest window or another profile, VerifAI is not
running: blocked sites open and nothing is redacted or logged.
Step-by-step guides per tool are in docs/installation.md.

-------------------------------------
WINDOWS
-------------------------------------
1. Right-click the downloaded ZIP file > "Extract All" > "Extract".
2. Open the extracted folder.
3. Double-click "Install-ShadowAIGuard.bat".
   If a blue "Windows protected your PC" box appears: click "More info",
   then "Run anyway".
4. Wait for green [OK] lines. Your browsers open by themselves with the
   extension, and a desktop shortcut is made for each browser.
   TIP: always open the browser from that new desktop shortcut.
5. ONLY IF you don't see "VerifAI Security Operations Center" on the extensions page:
   a. Turn ON "Developer mode" (switch in the top-right corner).
   b. Click "Load unpacked".
   c. Press Ctrl+V (the folder path is already copied for you) and click
      "Select Folder".

-------------------------------------
MAC
-------------------------------------
1. Double-click the downloaded ZIP file to unzip it.
2. Right-click "Install-ShadowAIGuard.command" > "Open" > "Open".
3. ONLY IF the extension is missing: do step 5 above, and choose the folder
   ".shadow-ai-guard/extension" in your home folder
   (press Cmd + Shift + . to show hidden folders).

-------------------------------------
LINUX
-------------------------------------
1. Unzip, open a terminal in the folder, run:  bash install.sh

-------------------------------------
INCOGNITO / PRIVATE WINDOWS
-------------------------------------
Browsers switch extensions off in private windows unless you allow them. If
you install by hand, open the extensions page > VerifAI > Details and turn on
"Allow in Incognito" (Chrome), "Allow in InPrivate" (Edge) or "Allow in
Private" (Brave). Otherwise, VerifAI does nothing in private windows. The
dashboard warns you when this is the case.

-------------------------------------
CHECK THAT IT WORKS (1 minute)
-------------------------------------
1. Go to chatgpt.com  -> you see "AI agent blocked".
2. Go to gemini.google.com, type:  my email is test@example.com  and press Enter
   -> the email changes to [REDACTED_EMAIL] and a small yellow notice appears.
3. Click the puzzle icon in the toolbar > pin "VerifAI Security Operations Center" > click the
   shield > "Admin dashboard", and enter the admin passcode. You will see four tabs:
   "Overview", "AI Activities", "Redacted PII" and "Settings".
   "Overview" opens first: headline counts, activity over the last 14 days,
   and the top AI tools, PII types and actions. Click any number, day or bar
   to open exactly the rows behind it; the filter shows as a tag with an x to
   remove it. The two log tabs have search,
   action and date filters, sortable columns, click a row for the raw entry,
   and CSV / JSON / PDF download of whatever rows are on screen.
4. Still on gemini.google.com, check the other ways text can go out:
   a. Type a phone number, then press Ctrl+Enter (Cmd+Enter on Mac).
   b. Type a SIN like 046-581-209, then click anywhere outside the box.
   c. Drag selected text containing an email into the prompt box.
   Each should be redacted, with the yellow notice naming what was found.

-------------------------------------
CHOOSE WHICH AI TOOLS ARE APPROVED OR BLOCKED
-------------------------------------
1. Open the dashboard (shield icon > "Admin dashboard", then the passcode) and
   click "Settings". The admin passcode can also be changed there.
2. "Approved AI agents": type a website (for example chatgpt.com) and click
   "Approve". It is allowed, and everything typed or pasted into it goes
   through PII redaction.
3. "Blocked AI agents": type a website (for example newchatbot.ai) and click
   "Block". Visits redirect to the VerifAI block page and are logged.
4. Adding a site to one list takes it off the other. "Remove" takes a site off
   a list without putting it on the other one - it is then simply not
   monitored. Entries marked "default" come back with "Reset both lists".
5. Reload any AI tab that was already open, so redaction starts there.
Every change to either list is itself logged, in the AI Activities tab.

# What VerifAI covers

This page lists which websites VerifAI acts on, what it does on each, what
personal information it removes, and, as importantly, what it does **not**
cover. Read the last section before relying on VerifAI as a control.

## Three kinds of website

Every website falls into one of three groups. The lists are set in the
dashboard's **Settings** tab, or by IT policy on company-managed computers.

| Group | What happens |
|---|---|
| **Approved** AI sites | The site works normally. Everything typed, pasted or dropped into it is checked, and personal information is replaced with a tag such as `[REDACTED_EMAIL]` **before** it is sent. A redacted copy is logged. |
| **Blocked** AI sites | Visiting the site shows the VerifAI block page instead, and the attempt is logged. The site's background traffic from other pages (embedded frames, scripts, API calls) is blocked too. |
| **Everything else** | VerifAI does nothing and records nothing. An AI site that is on neither list is **not** monitored, so add new AI services to one list or the other. |

Subdomains are included: blocking `openai.com` also blocks `chat.openai.com`.
If a site's subdomain is approved while the parent is blocked, the approval
wins. An entry with a path, such as `bing.com/chat`, covers only that part of
the site.

### Approved by default

| Site |
|---|
| `gemini.google.com` |
| `aistudio.google.com` |
| `lovable.dev` |

### Blocked by default

| Site | Note |
|---|---|
| `chatgpt.com` |  |
| `chat.openai.com` |  |
| `openai.com` |  |
| `claude.ai` |  |
| `anthropic.com` |  |
| `copilot.microsoft.com` |  |
| `bing.com/chat` | only this path; the rest of the site is not affected |
| `perplexity.ai` |  |
| `poe.com` |  |
| `character.ai` |  |
| `you.com` |  |
| `huggingface.co` |  |
| `deepseek.com` |  |
| `chat.deepseek.com` |  |
| `mistral.ai` |  |
| `grok.com` |  |
| `x.ai` |  |
| `meta.ai` |  |
| `pi.ai` |  |
| `jasper.ai` |  |
| `writesonic.com` |  |
| `copy.ai` |  |
| `quillbot.com` |  |
| `chatsonic.com` |  |
| `phind.com` |  |
| `cursor.com` |  |
| `v0.dev` |  |
| `bolt.new` |  |
| `replit.com` |  |
| `codeium.com` |  |
| `tabnine.com` |  |
| `kimi.moonshot.cn` |  |
| `qwen.ai` |  |
| `chat.qwen.ai` |  |

These are starting points. Lists change over time, and new AI services appear
every month; review them regularly.

## What happens on an approved site

VerifAI checks text at every point where it can leave the page:

- pressing **Enter**, or **Ctrl+Enter** / **Cmd+Enter**
- clicking a send button
- clicking **anywhere outside the text box** (the box is cleaned as soon as you
  leave it, rather than waiting to recognise the send button)
- submitting a form
- **pasting** text
- **dragging and dropping** text into the box
- **attaching a file**: the file *name* is checked and logged

A small notice appears whenever something is redacted, naming what was found.

## Personal information removed

25 kinds of personal information, each tagged with the laws that
protect it. All examples are synthetic.

| Removed as | Example | How it is recognised | Laws |
|---|---|---|---|
| `EMAIL` | `jane.doe@example.com` | address shape | PIPEDA, GDPR, CCPA |
| `IBAN` | `GB82 WEST 1234 5698 7654 32` | country code + check digits + account | GDPR, PSD2 |
| `CREDIT_CARD` | `4111 1111 1111 1111` | 13–19 digits that pass the Luhn check | PCI-DSS, GLBA, PIPEDA |
| `ON_HEALTH_CARD` | `1234-567-890-AB` | Ontario format | PHIPA (Ontario), PIPEDA |
| `QC_HEALTH_CARD` | `TREJ 8507 1412` | Quebec RAMQ format | Law 25 (Quebec), PIPEDA |
| `US_SSN` | `123-45-6789` | 3-2-4 digits, invalid ranges excluded | CCPA, GLBA, HIPAA |
| `CA_SIN` | `046-454-286` | 3-3-3 digits; unseparated only if Luhn-valid | PIPEDA, Law 25 |
| `UK_NINO` | `AB 12 34 56 C` | UK format, invalid prefixes excluded | UK GDPR, DPA 2018 |
| `PASSPORT` | `Passport No: DR514345` | needs the word *passport* before it | GDPR, PIPEDA, CCPA |
| `PHONE` | `+1 416-555-0123`, `4165550123` | North American shape, with or without separators | PIPEDA, GDPR, CCPA, TCPA |
| `IP_ADDRESS` | `192.168.1.1` | IPv4; not after *v* or *version* | GDPR (online identifier), CCPA |
| `DATE_OF_BIRTH` | `DOB: 1990-05-12` | needs *DOB*, *date of birth* or *born* before it | HIPAA, GDPR, PIPEDA |
| `CA_POSTAL_CODE` | `K1A 0B1` | Canadian format | PIPEDA |
| `UK_POSTCODE` | `M3 2PW` | UK format | UK GDPR, DPA 2018 |
| `US_ZIP` | `90210-1234` | ZIP+4 only; a bare 5-digit number is too common to flag | HIPAA (geo identifier) |
| `MEDICAL_RECORD_NUMBER` | `MRN 4471982` | needs *MRN* or *medical record number* before it | HIPAA, PHIPA |
| `BANK_ACCOUNT` | `account no 000123456789` | needs *account* before it | GLBA, PIPEDA, PSD2 |
| `ROUTING_NUMBER` | `routing number 999000192` | needs *routing* or *ABA* before it | GLBA, PCI-DSS |
| `UK_SORT_CODE` | `sort code 04-00-75` | needs *sort code* before it | UK GDPR, PSD2 |
| `AB_HEALTH_CARD` | `AHCIP 61820 4473` | needs *AHCIP* or *PHN* before it | HIA (Alberta), PIPEDA |
| `BC_HEALTH_CARD` | `PHN 9875 012 447` | needs *PHN* or *personal health number* before it | FIPPA (BC), PIPEDA |
| `STREET_ADDRESS` | `77 Bellwood Avenue`, `420 Rue Maple` | number + name + street type, English or French order | PIPEDA, GDPR, CCPA |
| `HEALTH_CONDITION` | `Type 2 diabetes`, `asthma` | a list of about 110 conditions and treatments | HIPAA, PHIPA, GDPR Art.9 |
| `MEDICATION` | `Metformin 500 mg BID`, `Salbutamol inhaler` | a dose, a dose form, or a typical drug-name ending | HIPAA, PHIPA, GDPR Art.9 |
| `PERSON_NAME` | `my name is Jean-Luc Tremblay`, `Marcus Webb` | a label, or a known first name + surname — best effort | PIPEDA, GDPR, CCPA |

Tags such as `[REDACTED_PHONE]` replace only the value; labels such as
*Passport No:* or *MRN* are kept so the sentence still makes sense.

Where a rule has to choose, it **over-redacts**: a false alarm only changes your
own prompt, while a miss sends real personal information to an AI company. For
example, any bare 10-digit number is treated as a phone number.

## What VerifAI does NOT cover

These are real gaps. Each one is a way that AI can be used, or personal
information can leave, without VerifAI seeing it.

### Browsers and windows

| Gap | Why | What closes it |
|---|---|---|
| **Incognito / InPrivate / private windows** | Browsers switch extensions off there unless *Allow in Incognito* is turned on. VerifAI then sees nothing, so it can neither block nor log. The dashboard warns when this is the case. | Company: turn incognito off by policy. Home: turn on *Allow in Incognito* for VerifAI, or use Google Family Link for children. See [installation](installation.md#incognito-and-private-windows). |
| **Guest mode and other browser profiles** | VerifAI is installed per profile. | Company: turn guest mode and new profiles off by policy. |
| **Firefox and Safari** | Different extension systems; VerifAI is built for Chromium browsers. | Company: allow only managed browsers. |
| **Phones and tablets** | Chrome on Android and iPhone does not run extensions. | Not covered. |
| **AI apps** | The ChatGPT, Claude or Copilot desktop and phone apps never go through the browser. | Not covered; block or allow apps with your device management tool. |
| **AI built into the browser itself** | Edge's Copilot sidebar and Gemini in Chrome are part of the browser, not web pages, so extensions cannot reach them. | Company: switch those features off by browser policy. |
| **AI inside other websites** | AI assistants built into sites that are on neither list, e.g. the Gemini panel in Google Docs or Copilot in Office on the web, are not monitored. | Add those sites to a list deliberately, or switch the features off in Google Workspace or Microsoft 365. |
| **Removing or disabling the extension** | Anyone with Developer mode can remove it. | Company: force-install and turn Developer mode off by policy. |

### Content

| Gap | Detail |
|---|---|
| **File contents** | Only a file's *name* is checked. Its contents are sent as they are. |
| **Images and screenshots** | Text inside a picture is not read. |
| **Voice input** | Speech sent by a site's microphone button is not seen. |
| **Names** | Best effort. Labelled names (*my name is…*, *Patient:*) are reliable; unlabelled names are caught only when the first name is on VerifAI's list, which is partial and culturally skewed. A missed name means nothing. |
| **Pasted tables** | Values such as bare account numbers, routing numbers and passport numbers are caught only next to their label. In a pasted table the label is often in a header row far away. |
| **Unlisted formats** | Formats from other countries, and identifiers VerifAI has no rule for, are not recognised. |

The full reasoning behind each of these is in
[SECURITY-REVIEW.md](../SECURITY-REVIEW.md), section 2.

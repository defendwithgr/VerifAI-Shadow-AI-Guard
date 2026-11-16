# VerifAI household edition

Not started. Planned as the family edition: a parent signs in with a personal
Microsoft or Google account, pairs each child's browser with a short code, and
sees which AI tools each child used. It reuses `core/` (redaction, blocking,
logging) and keeps its own extension, wording and console, separate from the
company edition.

Design notes so far:
- No hidden or covert mode. The "VerifAI is active" notice always shows.
- Monitoring is for children and for yourself; another adult is monitored only
  with their own sign-in and consent.
- By default it records which AI tools were used; saving prompt text is an
  option the parent turns on, and the child is told.

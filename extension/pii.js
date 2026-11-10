// Regex-based PII redaction aligned with PIPEDA / Quebec Law 25 (Canada),
// GDPR (EU/UK), CCPA/CPRA, HIPAA, GLBA (USA) and other common regimes.
// Order matters: more specific patterns run first, because each rule rewrites
// the text before the next one sees it.
//
// This is a DLP control, so the two kinds of error are not equal: a false
// negative leaks real PII to an AI vendor, a false positive only over-redacts
// the user's own prompt. Where the choice is close, we over-redact.
//
// Covered by tests/pii-rules.test.js - run it after changing anything here.
(function (root) {
  const digitsOf = (s) => s.replace(/\D/g, "");

  // Luhn check digit, used by credit cards AND Canadian SINs. Length is checked
  // separately per rule so each can set its own, rather than being baked in here.
  function luhn(num) {
    const d = digitsOf(num);
    if (!d) return false;
    let sum = 0, alt = false;
    for (let i = d.length - 1; i >= 0; i--) {
      let n = +d[i];
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n; alt = !alt;
    }
    return sum % 10 === 0;
  }
  const isCard = (m) => { const n = digitsOf(m).length; return n >= 13 && n <= 19 && luhn(m); };
  // A separated SIN ("046-581-209") is already SIN-shaped enough to redact: a
  // mistyped or synthetic one must not slip through on a failed check digit.
  // Only the bare 9-digit form leans on Luhn, to avoid flagging every ID number.
  const isSin = (m) => (/[- ]/.test(m) ? true : digitsOf(m).length === 9 && luhn(m));

  const RULES = [
    { type: "EMAIL", laws: "PIPEDA, GDPR, CCPA", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
    { type: "IBAN", laws: "GDPR, PSD2", re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g },
    { type: "CREDIT_CARD", laws: "PCI-DSS, GLBA, PIPEDA", re: /\b(?:\d[ -]?){13,19}\b/g, check: isCard },
    { type: "ON_HEALTH_CARD", laws: "PHIPA (Ontario), PIPEDA", re: /\b\d{4}[- ]\d{3}[- ]\d{3}[- ]?[A-Z]{2}\b/gi },
    { type: "QC_HEALTH_CARD", laws: "Law 25 (Quebec), PIPEDA", re: /\b[A-Z]{4}\s?\d{4}\s?\d{4}\b/g },
    { type: "US_SSN", laws: "CCPA, GLBA, HIPAA", re: /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g },
    // Separators optional, so an unspaced SIN is caught too. A real SIN passes
    // Luhn, which is what keeps this from flagging every 9-digit order number.
    { type: "CA_SIN", laws: "PIPEDA, Law 25", re: /\b\d{3}[- ]?\d{3}[- ]?\d{3}\b/g, check: isSin },
    { type: "UK_NINO", laws: "UK GDPR, DPA 2018", re: /\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/g },
    { type: "PASSPORT", laws: "GDPR, PIPEDA, CCPA", re: /\b(?:passport(?:\s*(?:no|number|#))?[:\s#]*)(?=[A-Z0-9]*\d)[A-Z0-9]{6,9}\b/gi },
    // Separators optional: a pasted "4165550123" is as much PII as "416-555-0123".
    // This does flag bare 10-digit numbers, which we accept as over-redaction.
    { type: "PHONE", laws: "PIPEDA, GDPR, CCPA, TCPA", re: /(?<!\d)(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g },
    // Not preceded by "v" or "version", so semantic version numbers such as
    // "version 1.2.3.4" survive. Prompts to AI coding tools are full of them.
    { type: "IP_ADDRESS", laws: "GDPR (online identifier), CCPA", re: /(?<!\bv)(?<!\bversion\s)\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g },
    { type: "DATE_OF_BIRTH", laws: "HIPAA, GDPR, PIPEDA", re: /\b(?:dob|date of birth|born)[:\s]*\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4}\b/gi },
    { type: "CA_POSTAL_CODE", laws: "PIPEDA", re: /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi },
    { type: "UK_POSTCODE", laws: "UK GDPR, DPA 2018", re: /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/g },
    { type: "US_ZIP", laws: "HIPAA (geo identifier)", re: /\b\d{5}-\d{4}\b/g },
    // Case-insensitive, so "123 main street" is caught as well as "123 Main Street".
    { type: "STREET_ADDRESS", laws: "PIPEDA, GDPR, CCPA", re: /\b\d{1,5}\s+(?:[A-Za-z]+\s){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Way|Crescent|Cres)\b\.?/gi },
    // French/Quebec form, where the street type precedes the name.
    { type: "STREET_ADDRESS", laws: "Law 25 (Quebec), PIPEDA", re: /\b\d{1,5}\s+(?:rue|av|avenue|boul|boulevard|chemin|ch|place|c\u00f4te|croissant)\s+[A-Za-z\u00c0-\u00ff'-]+(?:\s+[A-Za-z\u00c0-\u00ff'-]+){0,2}\b/gi },
  ];

  function redact(text) {
    let out = String(text || "");
    const findings = [];
    for (const r of RULES) {
      out = out.replace(r.re, (m) => {
        if (r.check && !r.check(m)) return m;
        findings.push({ type: r.type, laws: r.laws, length: m.length });
        return `[REDACTED_${r.type}]`;
      });
    }
    return { redacted: out, findings };
  }

  root.ShadowPII = { redact, RULES };
})(typeof self !== "undefined" ? self : window);

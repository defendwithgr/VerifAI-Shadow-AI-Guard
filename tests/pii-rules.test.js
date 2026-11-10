// Dependency-free test harness for the PII rules in extension/pii.js.
//   node tests/pii-rules.test.js            run the assertions
//   node tests/pii-rules.test.js --explain  also show which rule claimed what
//
// pii.js is browser code: it attaches ShadowPII to `self` or `window`. Node has
// neither, so we define `self` first and then evaluate the file into this scope.
const fs = require("fs");
const path = require("path");
globalThis.self = globalThis;
new Function(fs.readFileSync(path.join(__dirname, "..", "extension", "pii.js"), "utf8"))();
const { redact, RULES } = globalThis.ShadowPII;

// Each case: the text, and the PII types we expect to be found in it.
// An empty array means "this text must come out untouched".
const CASES = [
  ["contact me at jane.doe@example.com",       ["EMAIL"]],
  ["my sin is 046-454-286",                    ["CA_SIN"]],
  ["my sin is 046 454 286",                    ["CA_SIN"]],
  ["my sin is 046454286",                      ["CA_SIN"]],
  ["call me on 416-555-0123",                  ["PHONE"]],
  ["call me on (416) 555-0123",                ["PHONE"]],
  ["call me on +1 416-555-0123",               ["PHONE"]],
  ["call me on 4165550123",                    ["PHONE"]],
  ["card 4111 1111 1111 1111",                 ["CREDIT_CARD"]],
  ["card 4111-1111-1111-1111",                 ["CREDIT_CARD"]],
  ["card 4111111111111111",                    ["CREDIT_CARD"]],
  ["order number 4111 1111 1111 1112",         []],
  ["ssn 123-45-6789",                          ["US_SSN"]],
  ["health card 1234-567-890-AB",              ["ON_HEALTH_CARD"]],
  ["health card 1234-567-890-ab",              ["ON_HEALTH_CARD"]],
  ["nino AB 12 34 56 C",                       ["UK_NINO"]],
  ["nino QQ 12 34 56 C",                       []],   // QQ is not a valid prefix
  ["iban GB82 WEST 1234 5698 7654 32",         ["IBAN"]],
  ["server at 192.168.1.1",                    ["IP_ADDRESS"]],
  ["DOB: 1990-05-12",                          ["DATE_OF_BIRTH"]],
  ["postal code K1A 0B1",                      ["CA_POSTAL_CODE"]],
  ["postal code k1a0b1",                       ["CA_POSTAL_CODE"]],
  ["zip 90210-1234",                           ["US_ZIP"]],
  ["lives at 123 Main Street",                 ["STREET_ADDRESS"]],
  ["lives at 123 main street",                 ["STREET_ADDRESS"]],
  ["Passport No: AB123456",                    ["PASSPORT"]],
  ["version 1.2.3.4 of the app",               []],
  ["the meeting is at 2 Queen St on friday",   ["STREET_ADDRESS"]],

  // Cases taken from test-data/Sample_User_Details.docx, which is where the
  // interesting failures actually turned up.
  ["046-581-209",                              ["CA_SIN"]],        // not Luhn-valid, still a SIN
  ["193-456-782",                              ["CA_SIN"]],
  ["000123456789",                             []],                 // bank account: must not be chewed into a phone
  ["Passport Number",                          []],                 // the label is not the value
  ["Passport No: DR514345",                    ["PASSPORT"]],
  ["RAMQ TREJ 8507 1412",                      ["QC_HEALTH_CARD"]],
  ["420 Rue Maple, Montreal, QC, H3B 2Y5",     ["CA_POSTAL_CODE", "STREET_ADDRESS"]],
  ["77 Bellwood Avenue, Toronto, ON, M4S 1T9", ["CA_POSTAL_CODE", "STREET_ADDRESS"]],
  ["14 Deansgate Road, Manchester, M3 2PW",    ["UK_POSTCODE", "STREET_ADDRESS"]],
  ["1180 Commonwealth Street, Boston, MA, 02134-1234", ["US_ZIP", "STREET_ADDRESS"]],

  // Known, accepted gaps - documented rather than fixed. If a future change
  // starts catching these, that is an improvement; update the expectation.
  ["DR514345",                                 []],                 // unlabelled passport number
  ["999000192",                                []],                 // US routing number (own checksum, not Luhn)
  ["MRN 4471982",                              []],                 // medical record number
];

const explain = process.argv.includes("--explain");
let pass = 0, fail = 0;

// Which rules fire on a text, in rule order, with what they matched.
function trace(text) {
  const hits = [];
  let working = String(text);
  for (const r of RULES) {
    working = working.replace(r.re, (m) => {
      if (r.check && !r.check(m)) return m;
      hits.push({ type: r.type, matched: m });
      return `[REDACTED_${r.type}]`;
    });
  }
  return hits;
}

for (const [text, expected] of CASES) {
  const { redacted, findings } = redact(text);
  const got = findings.map((f) => f.type);
  const ok = got.length === expected.length && expected.every((t, i) => got[i] === t);
  (ok ? pass++ : fail++);
  if (!ok || explain) {
    console.log(`${ok ? "pass" : "FAIL"}  ${JSON.stringify(text)}`);
    console.log(`      expected: [${expected.join(", ") || "nothing"}]`);
    console.log(`      got:      [${got.join(", ") || "nothing"}]`);
    console.log(`      result:   ${JSON.stringify(redacted)}`);
    if (explain) trace(text).forEach((h) => console.log(`      rule ${h.type} claimed ${JSON.stringify(h.matched)}`));
    console.log();
  }
}
console.log(`${pass} passed, ${fail} failed, ${CASES.length} total`);
process.exit(fail ? 1 : 0);

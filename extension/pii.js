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

  // Build one alternation from a word list. Lexicon rules are long lists of
  // terms, which read better as arrays than as a wall of pipes in a literal.
  const anyOf = (words) => words.join("|");
  // A separated SIN ("046-581-209") is already SIN-shaped enough to redact: a
  // mistyped or synthetic one must not slip through on a failed check digit.
  // Only the bare 9-digit form leans on Luhn, to avoid flagging every ID number.
  const isSin = (m) => (/[- ]/.test(m) ? true : digitsOf(m).length === 9 && luhn(m));

  // Unlabelled names need a list of given names, because a name has no shape a
  // regex can recognise. That has two honest limits: any such list is partial
  // and culturally skewed, so a miss means nothing; and a given name that is
  // also a place ("Victoria") over-redacts, which NOT_SURNAMES only blunts.
  // Set this to false if the over-redaction proves worse than the leak.
  const DETECT_UNLABELLED_NAMES = true;
  const GIVEN_NAMES = [
    "Aaliyah", "Aaron", "Abdul", "Abigail", "Adam", "Adrian", "Ahmed", "Aisha", "Ajay", "Akira", "Alan",
    "Albert", "Alex", "Alexander", "Alexandra", "Alice", "Alicia", "Amanda", "Amara", "Amelia", "Amir",
    "Amy", "Ana", "Anand", "Andrea", "Andrew", "Angela", "Anita", "Ann", "Anna", "Anne", "Anthony",
    "Antonio", "Arjun", "Arun", "Ashley", "Barbara", "Benjamin", "Bernard", "Beth", "Bianca", "Bilal",
    "Brandon", "Brenda", "Brian", "Bruce", "Camila", "Carlos", "Carmen", "Carol", "Caroline", "Catherine",
    "Charles", "Charlotte", "Chen", "Cheryl", "Chloe", "Chris", "Christian", "Christina", "Christine",
    "Christopher", "Claire", "Clara", "Claudia", "Colin", "Craig", "Daniel", "Danielle", "David", "Deborah",
    "Declan", "Denis", "Dennis", "Diana", "Diego", "Donald", "Donna", "Dorothy", "Douglas", "Edward",
    "Eileen", "Elaine", "Eleanor", "Elena", "Eli", "Elizabeth", "Emily", "Emma", "Eric", "Erica", "Esther",
    "Ethan", "Eva", "Evelyn", "Fatima", "Fernando", "Fiona", "Frances", "Francis", "Frank", "Gabriel",
    "Gabriela", "Gavin", "Gayathri", "George", "Gerald", "Gillian", "Grace", "Graham", "Gregory", "Hannah",
    "Harold", "Harry", "Hassan", "Heather", "Helen", "Henry", "Hiroshi", "Holly", "Hugo", "Ian", "Ibrahim",
    "Imran", "Irene", "Isaac", "Isabel", "Isabella", "Ivan", "Jack", "Jacob", "Jacqueline", "James", "Jane",
    "Janet", "Jason", "Javier", "Jean", "Jeffrey", "Jennifer", "Jeremy", "Jessica", "Jesus", "Jin", "Joan",
    "Joanne", "Joel", "John", "Jonathan", "Jordan", "Jose", "Joseph", "Joshua", "Joyce", "Juan", "Judith",
    "Julia", "Julian", "Julie", "Justin", "Kai", "Karen", "Katherine", "Kathleen", "Kathryn", "Keith",
    "Kelly", "Kenneth", "Kevin", "Khalid", "Kim", "Kiran", "Kyle", "Laura", "Lauren", "Lawrence", "Lee",
    "Leila", "Leo", "Leonard", "Li", "Liam", "Linda", "Lisa", "Liu", "Louise", "Lucas", "Lucy", "Luis",
    "Luke", "Madison", "Mahmoud", "Malik", "Manuel", "Marcus", "Margaret", "Maria", "Marie", "Marilyn",
    "Mario", "Mark", "Martin", "Mary", "Mateo", "Matthew", "Maureen", "Maya", "Megan", "Mei", "Melissa",
    "Michael", "Michelle", "Miguel", "Mohamed", "Mohammed", "Monica", "Nancy", "Naomi", "Natalie",
    "Nathan", "Neil", "Nicholas", "Nicole", "Nina", "Noah", "Norman", "Olga", "Oliver", "Olivia",
    "Oluwaseun", "Omar", "Oscar", "Owen", "Pamela", "Patricia", "Patrick", "Paul", "Paula", "Pedro",
    "Peter", "Philip", "Phillip", "Priya", "Rachel", "Rahul", "Raj", "Ramesh", "Raymond", "Rebecca",
    "Reza", "Ricardo", "Richard", "Rita", "Robert", "Roberto", "Robin", "Rodney", "Roger", "Ronald",
    "Rosa", "Rose", "Roy", "Russell", "Ruth", "Ryan", "Sabrina", "Sakura", "Salma", "Samantha", "Samuel",
    "Sandra", "Sanjay", "Sara", "Sarah", "Scott", "Sean", "Sergey", "Shannon", "Sharon", "Shirley",
    "Simon", "Siobhan", "Sofia", "Sonia", "Sophia", "Stephanie", "Stephen", "Steven", "Susan", "Sylvia",
    "Tanya", "Tara", "Teresa", "Terry", "Thabo", "Theresa", "Thomas", "Tiffany", "Timothy", "Tina",
    "Tracy", "Trevor", "Tyler", "Valerie", "Vanessa", "Victor", "Victoria", "Vijay", "Vincent", "Virginia",
    "Vivian", "Walter", "Wayne", "Wendy", "William", "Wei", "Xiao", "Yan", "Yasmin", "Yuki", "Yusuf",
    "Zachary", "Zainab", "Zara", "Zoe",
  ];
  // Capitalised words that follow a given name without making it a person:
  // place names, institutions and street types.
  const NOT_SURNAMES = [
    "Street", "St", "Avenue", "Ave", "Road", "Rd", "Drive", "Dr", "Lane", "Ln", "Boulevard", "Blvd",
    "Way", "Court", "Ct", "Crescent", "Cres", "Place", "Plaza", "Square", "Terrace", "Gardens", "Heights",
    "City", "Island", "Park", "Bay", "Harbour", "Harbor", "Beach", "Lake", "River", "Creek", "Falls",
    "Springs", "Valley", "Hill", "Junction", "Bridge", "Tower", "Mall", "Market", "County", "Province",
    "State", "Airport", "Station", "University", "College", "School", "Academy", "Institute", "Hospital",
    "Centre", "Center", "Church", "Cathedral", "Library", "Museum", "Theatre", "Theater", "Day", "Week",
  ];

  // Conditions, treatments and states that are health information on their own.
  // Not exhaustive and never will be - it covers the common cases, and section
  // 2.1 of SECURITY-REVIEW.md says what that does and does not buy you.
  const CONDITIONS = [
    "diabetes", "diabetic", "asthma", "asthmatic", "hypertension", "hypotension", "cancer", "carcinoma",
    "melanoma", "leukaemia", "leukemia", "lymphoma", "tumour", "tumor", "metastatic", "malignant", "benign",
    "remission", "chemotherapy", "radiotherapy", "immunotherapy", "hiv", "aids", "hepatitis", "tuberculosis",
    "epilepsy", "seizures?", "depression", "depressive", "anxiety disorder", "bipolar", "schizophrenia",
    "psychosis", "ptsd", "adhd", "autism", "autistic", "dementia", "alzheimer'?s?", "parkinson'?s?",
    "multiple sclerosis", "lupus", "arthritis", "osteoporosis", "fibromyalgia", "crohn'?s?", "colitis",
    "coeliac", "celiac", "irritable bowel", "gerd", "kidney disease", "renal failure", "dialysis", "cirrhosis",
    "copd", "emphysema", "bronchitis", "pneumonia", "sleep apnoea", "sleep apnea", "migraines?", "stroke",
    "heart failure", "angina", "arrhythmia", "atrial fibrillation", "myocardial infarction", "heart attack",
    "cholesterol", "hyperlipidaemia", "hyperlipidemia", "thyroid", "hypothyroidism", "hyperthyroidism",
    "anaemia", "anemia", "sickle cell", "thalassaemia", "thalassemia", "haemophilia", "hemophilia",
    "cystic fibrosis", "muscular dystrophy", "endometriosis", "pcos", "infertility", "miscarriage",
    "menopause", "eczema", "psoriasis", "rosacea", "vitiligo", "alopecia", "glaucoma", "cataracts?",
    "macular degeneration", "tinnitus", "obesity", "anorexia", "bulimia", "eating disorder", "addiction",
    "alcoholism", "substance abuse", "overdose", "self-harm", "suicidal", "transplant", "biopsy",
    "immunocompromised", "anaphylaxis", "long covid", "gluten-free", "lactose intolerant",
  ];
  // Endings distinctive enough to name a drug on their own.
  const DRUG_SUFFIXES = [
    "cillin", "mycin", "statin", "pril", "sartan", "olol", "prazole", "azole", "tidine", "caine",
    "codone", "formin", "terol", "tamol", "zepam", "zolam", "tinib", "cycline", "oxacin", "mab", "nib",
  ];

  const RULES = [
    { type: "EMAIL", laws: "PIPEDA, GDPR, CCPA", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
    { type: "IBAN", laws: "GDPR, PSD2", re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g },
    { type: "CREDIT_CARD", laws: "PCI-DSS, GLBA, PIPEDA", re: /\b\d(?:[ -]?\d){12,18}\b/g, check: isCard },
    { type: "ON_HEALTH_CARD", laws: "PHIPA (Ontario), PIPEDA", re: /\b\d{4}[- ]\d{3}[- ]\d{3}[- ]?[A-Z]{2}\b/gi },
    { type: "QC_HEALTH_CARD", laws: "Law 25 (Quebec), PIPEDA", re: /\b[A-Z]{4}\s?\d{4}\s?\d{4}\b/g },
    { type: "US_SSN", laws: "CCPA, GLBA, HIPAA", re: /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g },
    // Separators optional, so an unspaced SIN is caught too. A real SIN passes
    // Luhn, which is what keeps this from flagging every 9-digit order number.
    { type: "CA_SIN", laws: "PIPEDA, Law 25", re: /\b\d{3}[- ]?\d{3}[- ]?\d{3}\b/g, check: isSin },
    { type: "UK_NINO", laws: "UK GDPR, DPA 2018", re: /\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/g },
    { type: "PASSPORT", laws: "GDPR, PIPEDA, CCPA", re: /(?<=\bpassport(?:\s*(?:no|number|#))?[:\s#]{1,3})(?=[A-Z0-9]*\d)[A-Z0-9]{6,9}\b/gi },
    // Separators optional: a pasted "4165550123" is as much PII as "416-555-0123".
    // This does flag bare 10-digit numbers, which we accept as over-redaction.
    { type: "PHONE", laws: "PIPEDA, GDPR, CCPA, TCPA", re: /(?<!\d)(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g },
    // Not preceded by "v" or "version", so semantic version numbers such as
    // "version 1.2.3.4" survive. Prompts to AI coding tools are full of them.
    { type: "IP_ADDRESS", laws: "GDPR (online identifier), CCPA", re: /(?<!\bv)(?<!\bversion\s)\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g },
    { type: "DATE_OF_BIRTH", laws: "HIPAA, GDPR, PIPEDA", re: /(?<=\b(?:dob|date of birth|born)[:\s]{1,3})\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4}\b/gi },
    { type: "CA_POSTAL_CODE", laws: "PIPEDA", re: /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi },
    { type: "UK_POSTCODE", laws: "UK GDPR, DPA 2018", re: /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/g },
    { type: "US_ZIP", laws: "HIPAA (geo identifier)", re: /\b\d{5}-\d{4}\b/g },
    // Case-insensitive, so "123 main street" is caught as well as "123 Main Street".
    // --- Label-anchored identifiers ---------------------------------------
    // These values are too generic to match on shape, so the LABEL carries the
    // evidence. Lookbehind matches the label without consuming it, so only the
    // value is replaced - the mistake that once made "Passport Number" redact
    // itself. Works on prose ("my routing number is ..."); a table whose header
    // row sits far from its values is out of reach, by design.
    { type: "MEDICAL_RECORD_NUMBER", laws: "HIPAA, PHIPA", re: /(?<=\bmrn[:\s#]{0,3}|\bmedical record (?:no|number)[:\s#]{0,3})\d{4,12}\b/gi },
    { type: "BANK_ACCOUNT", laws: "GLBA, PIPEDA, PSD2", re: /(?<=\b(?:bank )?acc(?:oun)?t(?:\s*(?:no|number|#))?[:\s#]{0,3})\d{7,17}\b/gi },
    { type: "ROUTING_NUMBER", laws: "GLBA, PCI-DSS", re: /(?<=\brouting(?:\s*(?:no|number|#))?[:\s#]{0,3}|\baba[:\s#]{0,3})\d{9}\b/gi },
    { type: "UK_SORT_CODE", laws: "UK GDPR, PSD2", re: /(?<=\bsort\s?code[:\s#]{0,3})\d{2}[- ]?\d{2}[- ]?\d{2}\b/gi },
    { type: "AB_HEALTH_CARD", laws: "HIA (Alberta), PIPEDA", re: /(?<=\bahcip[:\s#]{0,3}|\bphn[:\s#]{0,3})\d{5}\s?\d{4}\b/gi },
    { type: "BC_HEALTH_CARD", laws: "FIPPA (BC), PIPEDA", re: /(?<=\bphn[:\s#]{0,3}|\bpersonal health (?:no|number)[:\s#]{0,3})\d{4}\s?\d{3}\s?\d{3}\b/gi },

    { type: "STREET_ADDRESS", laws: "PIPEDA, GDPR, CCPA", re: /\b\d{1,5}\s+(?:[A-Za-z]+\s){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Way|Crescent|Cres)\b\.?/gi },
    // French/Quebec form, where the street type precedes the name.
    { type: "STREET_ADDRESS", laws: "Law 25 (Quebec), PIPEDA", re: /\b\d{1,5}\s+(?:rue|av|avenue|boul|boulevard|chemin|ch|place|c\u00f4te|croissant)\s+[A-Za-z\u00c0-\u00ff'-]+(?:\s+[A-Za-z\u00c0-\u00ff'-]+){0,2}\b/gi },
    // --- Health information (GDPR Art.9 special category; HIPAA/PHIPA PHI) ---
    // Three signals, because a drug or condition name has no distinguishing
    // shape: a lexicon of conditions, a dose, and a dose form.
    { type: "HEALTH_CONDITION", laws: "HIPAA, PHIPA, GDPR Art.9", re: new RegExp("\\b(?:type\\s?[12]\\s+)?(?:" + anyOf(CONDITIONS) + ")\\b", "gi") },
    { type: "MEDICATION", laws: "HIPAA, PHIPA, GDPR Art.9", re: /\b[A-Za-z][A-Za-z-]{3,}\s+\d+(?:\.\d+)?\s*(?:mg|mcg|ug|g|ml|iu|units?)\b(?:\s*(?:bid|tid|qid|qd|od|bd|hs|prn|daily|nightly|weekly))?/gi },
    { type: "MEDICATION", laws: "HIPAA, PHIPA, GDPR Art.9", re: /\b[A-Z][a-z]{3,}\s+(?:inhaler|puffer|tablets?|capsules?|injection|syrup|ointment|patch|infusion|insulin|drops)\b(?:\s*(?:prn|bid|tid|qid|daily|nightly))?/g },
    // Drug names by their distinctive endings, for a mention with no dose.
    { type: "MEDICATION", laws: "HIPAA, PHIPA, GDPR Art.9", re: new RegExp("\\b[A-Z][a-z]*(?:" + anyOf(DRUG_SUFFIXES) + ")\\b", "g") },

    // --- Personal names ---------------------------------------------------
    // Labelled first: high precision, and the realistic shape in a typed prompt.
    { type: "PERSON_NAME", laws: "PIPEDA, GDPR, CCPA", re: /(?<=\b(?:my name is|full ?name|patient|client|employee|customer|contact)[:\s]{1,3})[A-Z][\w'-]+(?:\s+[A-Z][\w'-]+){1,2}\b/g },
    // Unlabelled: a known given name followed by a capitalised word that is not
    // a place or institution. Opt out with DETECT_UNLABELLED_NAMES above.
    { type: "PERSON_NAME", laws: "PIPEDA, GDPR, CCPA", flag: DETECT_UNLABELLED_NAMES,
      re: new RegExp("\\b(?:" + anyOf(GIVEN_NAMES) + ")(?:-[A-Z][a-z]+)?\\s+(?!(?:" + anyOf(NOT_SURNAMES) + ")\\b)[A-Z]'?[A-Z]?[a-z][A-Za-z'-]*\\b", "g") },
  ];

  // A rule with flag === false is switched off and never consulted.
  const ACTIVE = RULES.filter((r) => r.flag === undefined || r.flag);

  function redact(text) {
    let out = String(text || "");
    const findings = [];
    for (const r of ACTIVE) {
      out = out.replace(r.re, (m) => {
        if (r.check && !r.check(m)) return m;
        findings.push({ type: r.type, laws: r.laws, length: m.length });
        return `[REDACTED_${r.type}]`;
      });
    }
    return { redacted: out, findings };
  }

  root.ShadowPII = { redact, RULES: ACTIVE };
})(typeof self !== "undefined" ? self : window);

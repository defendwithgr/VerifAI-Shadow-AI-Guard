// Makes a macOS configuration profile that gives your own Chrome a VerifAI
// company policy, so managed mode can be tried without an IT department.
// For testing only: real deployments push the same settings from Google Admin,
// Intune or Chrome Enterprise Core.
//
//   node tools/make-test-policy.js <extension-id> [--org "Acme Corp"] [--dashboard enabled]
//
// The extension ID is on the VerifAI card in chrome://extensions. The profile is
// written to build/, which is not committed, because it is specific to your
// machine. Install it by double-clicking, then approve it in System Settings >
// General > Device Management. Remove it there when you are done.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const args = process.argv.slice(2);
const id = args[0];
if (!/^[a-p]{32}$/.test(id || "")) {
  console.error('usage: node tools/make-test-policy.js <extension-id> [--org "Acme Corp"] [--dashboard enabled]');
  console.error("The ID is 32 letters a-p, shown on the VerifAI card in chrome://extensions.");
  process.exit(2);
}
const flag = (name, dflt) => { const i = args.indexOf(name); return i > 0 && args[i + 1] ? args[i + 1] : dflt; };
const org = flag("--org", "Acme Corp (test)");
const dashboard = flag("--dashboard", "disabled") === "enabled" ? "enabled" : "disabled";

// The same settings an IT admin would push. Deliberately different from the
// built-in lists, so it is obvious when the policy is the one in force.
const policy = {
  allowedAgents: ["chatgpt.com", "gemini.google.com"],
  blockedAgents: ["claude.ai", "perplexity.ai", "deepseek.com", "grok.com", "character.ai"],
  localDashboard: dashboard,
  organizationName: org,
};

const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const value = (v) => Array.isArray(v)
  ? `<array>${v.map((x) => `<string>${xml(x)}</string>`).join("")}</array>`
  : `<string>${xml(v)}</string>`;
const settings = Object.entries(policy).map(([k, v]) => `<key>${k}</key>${value(v)}`).join("\n              ");
const domain = `com.google.Chrome.extensions.${id}`;

const profile = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>PayloadType</key><string>com.apple.ManagedClient.preferences</string>
      <key>PayloadVersion</key><integer>1</integer>
      <key>PayloadIdentifier</key><string>dev.verifai.testpolicy.chrome.${id}</string>
      <key>PayloadUUID</key><string>${crypto.randomUUID().toUpperCase()}</string>
      <key>PayloadDisplayName</key><string>VerifAI policy for Chrome</string>
      <key>PayloadContent</key>
      <dict>
        <key>${domain}</key>
        <dict>
          <key>Forced</key>
          <array>
            <dict>
              <key>mcx_preference_settings</key>
              <dict>
              ${settings}
              </dict>
            </dict>
          </array>
        </dict>
      </dict>
    </dict>
  </array>
  <key>PayloadDisplayName</key><string>VerifAI test policy (remove after testing)</string>
  <key>PayloadDescription</key><string>Makes this Mac's Chrome treat VerifAI as managed by "${xml(org)}". For testing managed mode only.</string>
  <key>PayloadIdentifier</key><string>dev.verifai.testpolicy.${id}</string>
  <key>PayloadType</key><string>Configuration</string>
  <key>PayloadUUID</key><string>${crypto.randomUUID().toUpperCase()}</string>
  <key>PayloadVersion</key><integer>1</integer>
  <key>PayloadRemovalDisallowed</key><false/>
</dict>
</plist>
`;

const out = path.join(__dirname, "..", "build", "verifai-test-policy.mobileconfig");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, profile);
console.log(`wrote build/verifai-test-policy.mobileconfig for extension ${id}`);
console.log(`policy: ${JSON.stringify(policy)}`);

// Run from the project root with node apps/web/setup-local.mjs.
// Local synthetic users only. Never pass these settings to a deploy command.
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const template = readFileSync(new URL(".dev.vars.example", import.meta.url), "utf8");
const local = template
  .replace("http://localhost:5173", "https://127.0.0.1:8787")
  .replace(/^([A-Z_]+)=REPLACE_WITH_.*$/gm, (_, key) => key + "=" + randomBytes(32).toString("hex"))
  .replace(/^LOCAL_LEARNER_AUTH_ENABLED=false/m, "LOCAL_LEARNER_AUTH_ENABLED=true")
  .replace(/^LOCAL_TEST_MAIL_ENABLED=false/m, "LOCAL_TEST_MAIL_ENABLED=true")
  .replace(/^ADMIN_TESTER_LOCAL=false/m, "ADMIN_TESTER_LOCAL=true")
  .replace(/^ADMIN_TESTER_IPS=\s*$/m, "ADMIN_TESTER_IPS=127.0.0.1,::1,localhost");
try {
  writeFileSync(new URL(".dev.vars", import.meta.url), local, { flag: "wx", mode: 0o600 });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.error("Existing apps/web/.dev.vars preserved. Review it against .dev.vars.example.");
  process.exit(1);
}
console.log(`Local authentication configured. Use Node 22.22+ from the repository root.
1. npm run db:migrate:local
2. npm run staff:provision -- --admins owner@example.test,deputy@example.test --manager editor@example.test --certification-slug synthetic-pilot
   Store the private enrolment tickets securely. Only provision once.
3. npm run build then node apps/web/start-local.mjs
4. Open https://127.0.0.1:8787/sign-in and register an @example.test address.
   Verify through /local-inbox. No real mail is sent.
5. Open /admin/sign-in in another browser profile, then /admin/mfa/enrol.
   Use the matching ticket and an authenticator app. Store the recovery codes.
Payments are disabled. Never publish .dev.vars or the local inbox.`);

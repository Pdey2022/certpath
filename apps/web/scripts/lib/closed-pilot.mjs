import { randomBytes } from "node:crypto";

// In-memory inputs for first provisioning only. Never print or persist the result.
export function closedPilotInputs({ recipient, site, secret }) {
  if (typeof recipient !== "string" || !/^[a-z0-9._+-]+@[a-z0-9.-]+[.][a-z]{2,}$/.test(recipient) ||
      typeof site !== "string" || !/^0x[A-Za-z0-9_-]{16,}$/.test(site) ||
      typeof secret !== "string" || !/^0x[A-Za-z0-9_-]{24,}$/.test(secret) || secret === site) {
    throw new Error("Invalid closed pilot configuration");
  }
  const generate = () => randomBytes(32).toString("hex");
  return {
    name: "certpath-pilot",
    workers_dev: false,
    preview_urls: false,
    vars: { PILOT_ENTRY_MODE: "closed", LEARNER_REGISTRATION: "false", LEARNER_RECOVERY: "false" },
    send_email: [{
      name: "PILOT_MAIL",
      destination_address: recipient,
      allowed_sender_addresses: ["recovery@certpath.uk"],
    }],
    secrets: {
      PILOT_EMAIL_RECIPIENT: recipient,
      PILOT_TURNSTILE_SITE: site,
      PILOT_TURNSTILE_SECRET: secret,
      CSRF_HMAC_SECRET: generate(),
      PILOT_EMAIL_KEY: generate(),
    },
  };
}

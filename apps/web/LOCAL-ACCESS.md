# CertPath local sign-in and Stripe sandbox

Use a private development machine with Node 22.22+ and npm 10+. Run these commands from the repository root. This build uses the local D1 emulator and synthetic accounts. The public catalogue and pilot stay separate.

## First run

```powershell
npm ci
node apps/web/setup-local.mjs
npm run db:migrate:local
npm run staff:provision -- --admins owner@example.test,deputy@example.test --manager editor@example.test --certification-slug synthetic-pilot
npm run build
node apps/web/start-local.mjs
```

Setup creates an ignored apps/web/.dev.vars with independent random secrets. If the file already exists, setup stops. Preserve existing keys. For the HTTPS launcher use PUBLIC_SITE_ORIGIN=https://127.0.0.1:8787, LOCAL_LEARNER_AUTH_ENABLED=true, LOCAL_TEST_MAIL_ENABLED=true, ADMIN_TESTER_LOCAL=true, ADMIN_TESTER_IPS=127.0.0.1,::1,localhost and STAFF_MFA_ALLOWED_METHODS=totp. Set a unique random STAFF_MFA_SEAL_KEY of at least 32 characters before enrolment. Changing it later prevents the enrolled authenticator secrets from being decrypted.

Provision once. Enter distinct test passwords, save the enrolment tickets privately and note the synthetic certification UUID. The individual tickets expire in 24 hours. The launcher checks the generated Worker and database configuration before binding to loopback. Wrangler uses a local development certificate. Use a trusted local certificate for this loopback address if required. Rebuild after code changes.

## Test the two roles

1. Visit https://127.0.0.1:8787/sign-in and choose Create account with a fresh @example.test address. Open /local-inbox with that address, follow the verification link, choose a password and sign in. Check /app/home. An empty dashboard is expected until access is granted.
2. Use a separate browser profile for /admin/sign-in. Learner and staff cookies can conflict in the same profile. Verify that /admin/question-editor requires sign-in and MFA. After password sign-in, open /admin/mfa/enrol with the matching ticket. Add the secret to your authenticator, confirm a code and save the recovery codes privately. Verify with a fresh code at /admin/mfa/verify.
3. Keep .dev.vars, the local inbox, D1 state, passwords and authenticator material private. Do not expose the development server through a tunnel.

## Optional Stripe test checkout

Use a dedicated Stripe sandbox. Sign in to the Stripe CLI for that sandbox and run the following in another terminal. The certificate exception is for the local self-signed listener only.

```powershell
stripe listen --events checkout.session.completed --forward-to https://127.0.0.1:8787/api/commerce/webhooks/stripe-test --skip-verify
```

In apps/web/.dev.vars replace the existing settings and add the missing ones. Use each name once. Store the actual values only in that ignored file.

```dotenv
COMMERCE_ENABLED=true
PAYMENT_PROVIDER=stripe-test
LOCAL_SANDBOX_EXAM=<synthetic certification UUID from provisioning>
STRIPE_TEST_KEY=<sandbox secret beginning sk_test_>
COMMERCE_WEBHOOK_SECRET=<whsec_ signing secret from this CLI listener>
LOCAL_COMMERCE_DEV_TOOLS=false
```

Restart the launcher. Sign in as the learner and open /app/home → Show test plans. Choose a fixed-term Standard plan. Check the USD total, use a Stripe test card and verify that the listener receives a 200 response. Refresh the dashboard after delivery. A return from Checkout alone never grants access. Cancellation leaves the pending order until expiry. Test in a disposable local database and do not switch providers with an outstanding order.

The sandbox supports card payments and paid checkout.session.completed events only. No automatic renewals, refunds, Pro purchases through this UI or live payments. Turn commerce off and remove the two Stripe secrets when finished. The independent smoke tests use simulated responses and signed fixtures. A real sandbox purchase must still be confirmed before release.

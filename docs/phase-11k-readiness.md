# Phase 11K | CISSP beta readiness

**Decision — keep public registration and redemption closed.** A green repository build checks software with fixtures. It gives no evidence of provisioned beta services or approved content.

## Repeatable checks

Run npm ci --include=optional and npm run verify from the repository root. The beta identity test uses SQLite, synthetic users, a mocked identity provider and a simulated Turnstile response. It covers sign-in, rejection before entitlement, one successful coupon claim, duplicate rejection, protected screen responses, practice session endpoints, free study, browser transfer and logout. HTTP success for a screen does not prove browser rendering or a usable question bank.

The final build step bundles the browser code and the separate Worker in memory and exercises a closed request. To produce an isolated module use `npm run build:beta --workspace @certpath/api -- /absolute/new/path/beta.mjs` with an existing parent directory. Deploying the TypeScript entry directly omits the embedded assets. No existing deployment should route public traffic to this module.

## Evidence required before opening

1. Provision a separate beta D1 database with the ordered base migrations and beta migrations 0001–0008. Verify a backup restore into another isolated database. Keep staging users, Stripe, staff endpoints and live traffic separate. Verify the admin deployment against beta D1 behind Access and staff MFA.
2. Configure the beta Worker for app.certpath.uk, secrets, all three rate limit bindings, scheduled cleanup, alerts and spending controls. Configure the real provider callback and Turnstile hostname. Verify email and Google flows, rejection of invalid callbacks, logout and the emergency pause with test identities.
3. Confirm the controller name, monitored privacy inbox, terms, processor disclosures and retention decisions. Exercise export, deletion and provider cleanup including Standard attempts. Keep optional measurement off until reviewed.
4. Review and publish the 35 free items. Independently verify the published CISSP Standard bank, eligible scopes and timed mock profile. BETA_STANDARD_ENABLED=true is an operator decision and does not check content availability. Keep it off until content is ready.
5. In a restricted rehearsal, use a fresh account on desktop and mobile. Verify the free path, then enable Standard and redemption with a test campaign. Confirm a single grant, real question delivery, saved answers, timer, resume, submission, results, device transfer, expiry and continued free access. Check the account cannot start another exam or Premium. Record redacted outcomes and remove test data before launch.
6. Obtain launch approval before starting the real 45-day offer window or publishing the code. Begin with 25 places. Monitor completion of first practice and return visits as well as registrations.

## Stop procedure

Pause intake and redemption first. Confirm new claims and registrations stop and existing access continues. Disable Standard separately if study delivery is unsafe. For a wider incident disable the beta Worker via BETA_ENABLED, preserve evidence and verify recovery privately before reopening.

# Phase 11J — privacy release checklist

## Before admitting anyone

The three public routes currently describe the closed preview. For the shared email learner release use [the controlled beta checklist](controlled-free-beta.md) and apps/web/app/lib/beta-notices.ts. The older isolated beta instructions below are separate.

1. Confirm the legal operator, establishment, monitored rights and complaints channels, representative or DPO if applicable, intended age group, launch countries, accessibility and eligibility. Assess the service if children are likely to access it.
2. Inventory actual public and beta cookies, storage, network requests, provider logs and transfers. Test with a clean browser before and after sign-in and withdrawal. Assess necessity separately for the browser cookie and Turnstile. Block non-essential storage until appropriate consent. Confirm processing agreements, regions, transfer safeguards, legitimate interests assessment and retention exceptions.
3. Approve and archive the combined notice version and replace the preview summaries with the reviewed documents. Verify all public links independently. Apply db/beta/0008_privacy.sql after 0007 on isolated beta only. Set BETA_POLICY and BETA_APPROVED_POLICY to the same approved version only after publication. A matching setting is an operator acknowledgement, not automatic legal verification. Existing users retain their recorded agreement version. Assess renewed acceptance before substantive changes.
4. Keep BETA_PRIVACY_ADMIN disabled outside the isolated staff service. Test scope, exports, case cancellation, provider deletion, backups, outage fallbacks and independent contact routes before admitting learners.

## Rights handling

Log the receipt date from any channel, verify proportionately, assign an owner and track the applicable deadline. Target a response within one calendar month and check current ICO guidance on exceptions. Do not require the in-app form as the sole channel. Arrange verified delivery for access requests covering provider, support, device, audit and other systems outside the self-service download. Do not send credentials or protected questions. The download is a convenience export of selected local records.

Only Global Admin with recent MFA can review and confirm local deletion. Check identity, scope, objections, lawful exceptions, processors and recipient notifications. Preserve a secure response channel before removing the identity mapping. Recheck for cancellation immediately before any external changes. Do not confirm local erasure until outside actions and exceptions are accounted for. The local transaction disables the user, revokes sessions, removes the provider mapping, randomises the address reference and deletes sample answers, flags, plans, feedback and linked analytics. It does not delete a Google account, an identity provider user, external logs, backups, protected course records or transaction history. Review residual pseudonymous references, grants, staff audits and session records separately. Do not promise irreversible anonymisation. Record any justified retention, communicate outcomes, explain complaint routes and repeat deletion after a backup restore before reconnecting.

## Retention inventory

| Data | Current handling | Outstanding decision |
| --- | --- | --- |
| Sign-in transactions | Ten-minute validity, consume once, daily cleanup | Verify scheduler and provider logs |
| Session and browser | One-hour session, one-year browser cookie | Approve server-side session and device record cleanup |
| Study and profile | Local purge after reviewed request | For the shared learner app see 15D27 below |
| Analytics and feedback | Twelve months, daily cleanup, stop collection on withdrawal | Verify actual job, legal basis for historical events and retention of consent evidence |
| Warning buckets | Seven days with daily cleanup | Validate thresholds |
| Access, audit, request and provider records | Separate review, no blanket purge | Set justified periods, owners, processor schedule and backup expiry |

Guidance for review

- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/the-right-to-be-informed/checklists/
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-erasure/
- https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/

## 15D27 shared learner app retention

The older beta_erasure flow uses a separate schema. Reuse the pilot session gate, credential tables and study engines for the shared email learner app. The protected rehearsal and public registration remain unchanged. No payment integration is enabled.

Apply migration 0035 before deploying the new learner Worker. Test a restored snapshot in isolation first. Existing email accounts start a fresh window at migration because historical page activity is incomplete. New identity creation, sign-in, password changes and authenticated learner routes advance the UTC clock. An unverified email request does not. The anniversary uses 12 calendar months (29 February rolls to 1 March). Staff, mixed identities, commerce records and unexpired sessions block removal.

For an approved public-mode Worker only, rehearse with LEARNER_REGISTRATION=false. Inspect SELECT count(*) FROM expired_learners before enabling LEARNER_RETENTION_ENABLED=true and cron 15 * * * *. Neither is configured by default. Each run handles up to five accounts in a single atomic statement. Monitor failed invocations and the pending count. Pause by disabling the flag and removing the schedule. Recheck after restores before reconnecting. A rollback of code cannot recover deleted rows.

Check removal of credentials, sessions, challenges tied to the user, plans, answers, trials, mocks and readiness. Verify unrelated learner data, devices and staff access. An opaque disabled user key, access grants, redemptions and independently retained audit records remain. Review separate security, mailbox challenge, backup and provider retention before publishing the notice. This job does not handle individual erasure requests.

# Phase 11J — privacy release checklist

## Before admitting anyone

The three public routes currently describe the closed preview. Draft beta text lives in apps/web/app/lib/beta-notices.ts. Do not use these drafts as a completed compliance assessment.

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
| Study and profile | Local purge after reviewed request | Confirm inactivity review interval |
| Analytics and feedback | Twelve months, daily cleanup, stop collection on withdrawal | Verify actual job, legal basis for historical events and retention of consent evidence |
| Warning buckets | Seven days with daily cleanup | Validate thresholds |
| Access, audit, request and provider records | Separate review, no blanket purge | Set justified periods, owners, processor schedule and backup expiry |

Guidance for review

- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/the-right-to-be-informed/checklists/
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-erasure/
- https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/

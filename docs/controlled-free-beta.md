# Controlled free beta release

**Status at preparation**  Public registration remains closed. Keep the existing owner Access application, two approved mailboxes, pilot grants and payment switches unchanged. This document does not authorise a deployment or intake.

## Release scope

Use the shared learner Worker, D1 schema, existing study permissions and email challenge service. The old isolated beta policy flags and database are a separate product path. The shared public site is D1-free. Review this checklist against the actual build before promotion.

| Stage | Evidence required to continue | Stop or rollback |
| --- | --- | --- |
| Baseline | Record approved SHA, previous Worker versions, Access configuration and aggregate registration and coupon counts. Verify anonymous pilot requests reach Access and the public site rejects registration. | Leave the owner pilot unchanged. |
| Privacy review | Review the exact rendered notices, operator details, mailbox handling, lawful bases and transfer safeguards. Archive the release copy privately. Confirm privacy and support inboxes are monitored. | Withhold the notice release switch. |
| Storage | Rehearse restoring a snapshot in isolation. Check ledger 0034, apply 0035 before the learner Worker, then verify integrity, activity tracking, expiry exclusions and pending count. Verify the actual hourly retention trigger and audit cleanup. | Keep intake off. Stop the schedule on cleanup errors. A code rollback cannot restore deleted records. |
| Email | Check the current sending quota, sender restrictions and delivery to an independent mailbox with permission. Rehearse registration, recovery, supersession, rate limits and provider failure. | Preserve the pilot recipient restriction. Do not reuse a public sender binding on the pilot. |
| Publication | After specific approval set the public site's runtime operator name and address first, then enable the matching notice version. Verify every policy by GET and HEAD, links, identity, no-store and version. | Pause intake before withdrawing notices. Keep an accessible archived copy for existing learners. |
| Closed candidate | Rehearse the approved public entry configuration separately from the Access pilot. Keep LEARNER_REGISTRATION=false. Verify sign-in, recovery, CSRF, Turnstile, device limits, history, expiry and account-level access. | Do not remove Access from the protected pilot. |
| First cohort | Only on explicit launch approval, enable registration on the reviewed public deployment. Use the existing 25-account ceiling including existing email identities. Confirm remaining capacity against live records. Reconcile website calls to action, campaign expiry and limits before invitations. | Set LEARNER_REGISTRATION=false immediately on auth, delivery, privacy or entitlement failures. Confirm no new signups and existing learner access. |

## Versioned notices and intake

The approved bundle identifier is free-beta-v1. The site Worker uses LEARNER_OPERATOR_NAME and LEARNER_OPERATOR_ADDRESS supplied at runtime and LEARNER_NOTICE_RELEASE matching the shared version. Never commit these personal values or include them in client configuration, build logs or workflow inputs. With no matching release the routes show preview summaries only. Publishing reveals the operator name and address to anyone. Do not publish until expressly authorised.

Public registration additionally requires the learner Worker to have the matching LEARNER_NOTICE_RELEASE, LEARNER_RETENTION_ENABLED=true and all existing public entry checks. A flag does not prove a cron is scheduled. Check the actual schedule and successful invocations. Registration start and confirmation independently require all three live HEAD responses to return 200 and the correct X-CertPath-Notice. There is no redirect fallback. Confirm cross-host fetches work from the deployed learner environment. Neither recovery nor ordinary sign-in depends on these requests. The Access-protected rehearsal remains separate.

## Operator checks

- Review the support and privacy mailbox workflow, account closure, identity checks, rights requests, complaint acknowledgement within 30 days and outcome tracking. Never request passwords or codes.
- Document why browser recognition, rate limiting and security events are necessary, assess less intrusive options and balance learner impact. Check actual cookies in a clean browser and reconfirm which qualify for an exemption. Keep optional tracking off.
- Verify the applicable Cloudflare agreement, subprocessors, transfer arrangements, actual log and backup retention and deletion after a restore. Reconcile separately held grants, redemption and support records. Review service suitability for children and applicable obligations before inviting learners.
- On a substantive change, archive the old text, issue a new version, review whether returning learners need to accept it and repeat the closed rehearsal. Do not silently change the recorded agreement.

## Reference material

- [ICO privacy information](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/the-right-to-be-informed/what-privacy-information-should-we-provide/)
- [ICO complaints](https://ico.org.uk/for-organisations/how-to-deal-with-data-protection-complaints/what-do-we-do-when-we-receive-a-complaint/)
- [UK electronic commerce disclosures](https://www.legislation.gov.uk/uksi/2002/2013/regulation/6)
- [Consumer terms](https://www.gov.uk/unfair-terms-in-sales-contracts/unfair-consumer-contracts)
- [Cloudflare processing terms](https://www.cloudflare.com/cloudflare-customer-dpa/) and [database recovery windows](https://developers.cloudflare.com/d1/platform/limits/)

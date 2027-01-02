# CertPath project handover

**Start every session with the [CertPath Constitution](../CONSTITUTION.md).** The pilot evolves into the production application. Carry forward beta improvements into shared modules. [14B](https://github.com/Pdey2022/certpath/pull/307) is in review. Check CI and the [recovery boundaries](../CERTPATH_BETA_MASTER_PLAN.md#14b--returning-learner-continuity) first. Password reset tests use synthetic local mail. Generated staging accounts have no recovery inbox. Verify private sign-in and saved progress before release. No deployment or public intake change. The numbered milestones below are historical where they conflict with the [current roadmap](../CERTPATH_BETA_MASTER_PLAN.md). No release or data change is implied.

## 15C.3E · Simulated Cloudflare Email Sending

#319 above #323. Only tests inject the Workers structured send adapter. Default API remains disabled. No new migration. The proposed sender recovery@certpath.uk is unverified. Preserve inbound routing. Before any live activation independently check the onboarded domain, exact sender allowlist and single destination restriction, verified private mailbox and signed subject. Do not store real recipients in Git. Consult [binding restrictions](https://developers.cloudflare.com/email-service/configuration/send-bindings/) and [Workers API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/).

The keyed recipient reference changes when the recipient or HMAC key changes. Stop and review bindings before either change. The challenge delivered flag means provider acceptance only. Monitor counts by purpose and outcome (accepted, refused, failed, timeout). Never record codes, recipients, provider errors or identifiers. Review bounces and actual receipt separately before release. An eight-second timeout leaves the code unusable even if mail arrives later. No automatic resend. On misdelivery disable the adapter, invalidate pending challenges and retain audit evidence. Live monitoring, retention, independent review and private acceptance remain open.

## 15C.3D · Private recovery interface

#319, stacked on #322. Reuse learner dashboard and sign-in, signed Access claims, staging CSRF and the 0033 service. Only synthetic tests inject the delivery configuration. The default API returns unavailable and the UI remains hidden. No provider, provisioning, migration or public access change. Revert this slice as a unit to disconnect the interface. Before any activation review recipient isolation, private browser behaviour, rollback and retention. See the candidate PR for CI evidence.

## 15C.3C · Simulated pilot recovery

#319. Reuse the generated credential verifier and existing sessions. Migration 0033 adds binding and challenge records. Only the isolated Worker tests construct the service. No registered HTTP route or live email. Tests supply synthetic verified identity and CSRF evidence. A live adapter must verify subject and issuer, enforce same-origin CSRF and explicit consent, and restrict the mailbox before activation. Never accept client-supplied proof. Review retention and cleanup before deployment. Keep the previous Worker available and leave additive tables intact on rollback. Check the candidate PR for CI evidence. No live migration approved.

## 15C.3A · Synthetic learner recovery

Follow #319 using the existing local-only password routes, synthetic inbox, shared sessions and D1 batch. Require the verified credential to match the local issuer, subject and user ID. Check status again when consuming a link. Test concurrent links, staff promotion, unrelated sessions, audit and existing grant and attempt continuity. No schema or interface changes. Roll back the local code together if required.

This rehearsal cannot verify remote mailbox ownership. Generated staging handles remain isolated and local inbox routes stay closed on staging. Private acceptance still requires a verified recovery identity, approved delivery and independent review. Public intake and charging remain closed.

## 27 December 2026 · Phase 15C.2

Feature freeze applies. #317 at 5d12ed8 passed [CI #520](https://github.com/Pdey2022/certpath/actions/runs/52165093157), including 652 API tests and 32 local migrations. #318 extends the staging publication restriction to retirement. Check the new PR head and CI before release. #319 remains open. Verify the remote ledger through 0032, previous Worker revision, recovery point and rollback before private acceptance. No deployment, publication, registration or live billing change.

## 27 December 2026 · Phase 15C

[PR #316](https://github.com/Pdey2022/certpath/pull/316) adds isolated Chrome tests above #315. Verify the latest CI result. The first concurrent run lost focus between frames, so widths now run sequentially. See [private acceptance](../CERTPATH_BETA_MASTER_PLAN.md#15c--private-acceptance). The next step is to verify the candidate on protected pilot staging after release authorisation. No live deployment, account, coupon or publication changes.

## 27 December 2026 · Phase 15B

[PR #315](https://github.com/Pdey2022/certpath/pull/315) builds on #314. See [offer and learner checks](../CERTPATH_BETA_MASTER_PLAN.md#15b--public-offer-and-learner-dashboard). No changes to access grants, pricing, registration or deployments. Next is private end-to-end acceptance in 15C. Keep launch closed pending evidence and approval.

## 27 December 2026 · Phase 15A

[PR #314](https://github.com/Pdey2022/certpath/pull/314) builds on #313. Public contacts and menu focus changes are in review. See [browser checks](../CERTPATH_BETA_MASTER_PLAN.md#15a--navigation-and-accessibility). Real device and signed-in staff acceptance remain pending. No release changes.

## 27 December 2026 · Phase 14H

[PR #313](https://github.com/Pdey2022/certpath/pull/313) adds synthetic staff alert denial and database recovery checks on top of #312. See [operational gates](../CERTPATH_BETA_MASTER_PLAN.md#14h--operations-and-recovery). Verify CI before merging. No deployment, mail, live restoration or registration change. Next development step is 15A across the public site, learner and staff navigation.

## 27 December 2026 · Phase 14G

[PR #312](https://github.com/Pdey2022/certpath/pull/312) integrates [private pilot commerce](../CERTPATH_BETA_MASTER_PLAN.md#14g--private-commerce-rehearsal) on #311. Check CI and rehearse 0031 and 0032 before deployment. No live database changes, code distribution, offer activation or public intake. Confirm the staging identity count before applying the proposed 25-account default. Verify the private dashboard and campaign console with synthetic learners. Next development step is 14H, operational safety and recovery.

## 27 December 2026 · Phase 14F

[PR #311](https://github.com/Pdey2022/certpath/pull/311) adds published coverage to the pilot editor. See the [bank review](../CERTPATH_BETA_MASTER_PLAN.md#14f--pilot-bank-review--27-december-2026). Staging checks were read-only. All 463 numbered records are medium. Resolve difficulty calibration, two additional records with separate provenance and 115 pending drafts before public release. Do not revive the retired deployment. Next development focus is 14G, sandbox commerce.

## 27 December 2026 · Phase 14E

[PR #310](https://github.com/Pdey2022/certpath/pull/310) extends the pilot student record and audit checks. See the [console access review](../CERTPATH_BETA_MASTER_PLAN.md#14e--pilot-console-access-review). Preserve the distinction between assigned-exam content management and individual support across exams. No staff provisioning, migration, release or private UI acceptance in this phase. Next development step is 14F, catalogue and question revision validation.

## 27 December 2026 · Phase 14D

[PR #309](https://github.com/Pdey2022/certpath/pull/309) builds on #308. Check its CI and the [assessment continuity matrix](../CERTPATH_BETA_MASTER_PLAN.md#14d--assessment-continuity). No rollout or live attempts. Keep the migration and private acceptance checks for 14C open. Next development focus is 14E, verifying the existing staff console with scoped access.

## 27 December 2026 · Phase 14C

Review the [study plan](../CERTPATH_BETA_MASTER_PLAN.md#14c--pilot-study-planning) on feature/14c-study-plan. No live changes. Test a new learner, save ratings, reload, complete a targeted practice check, confirm progress and resume after recovery. Check grace access and mobile navigation. These are short domain checks. A full eight-domain assessment is outside this implementation.

## 27 December 2026 · Phase 14A

The [integration map](../CERTPATH_BETA_MASTER_PLAN.md#14a--pilot-integration-map--27-december-2026) assigns each pilot journey to a phase with regression checks. Source mapping is complete. Pilot end-to-end testing remains outstanding. Keep public intake, publishing and live charging closed.

The owner authorised permanent retirement without backup. Cloudflare removed both beta Workers, their custom hostnames, the beta D1 database, the learner Turnstile widget and the staff beta Access application and unused policy. AWS confirmed deletion of the dedicated learner beta pool after its sole app client and test account were checked. Preserve pilot/staging, the public site, email and sandbox. Earlier beta deployment instructions are historical and must not be replayed.

Start 14B with a synthetic returning pilot learner. Compare identity, entitlements and attempt history before and after recovery. Check for stale links to retired services. Record gaps before editing authentication. No migration from the deleted database is possible.

## Historical deployment notes

## 13H.3 · Standard editor integration

[PR #305](https://github.com/Pdey2022/certpath/pull/305) adapts the pilot editor behind an off-by-default switch. Beta has no exam version or taxonomy yet. See [master plan](../CERTPATH_BETA_MASTER_PLAN.md) before provisioning anything. Twelve offline batches are placeholders only. No deployment, approval or question writes.

## 13H.2 · Offline editorial proposals

See the [master plan](../CERTPATH_BETA_MASTER_PLAN.md) and private CertPath-13H2-Review.xlsx. Start on Blind, then compare the Key and Feedback tabs. Reviewers must record decisions, source references and topic mapping before considering any import. No live changes. The separate free bank still awaits review.

## 13H.1 · 26 December

[Staging bank audit](phase-13h1-bank-validation.md) supersedes uncertainty about counts and rights below. 463 numbered items plus two excluded records. Owner confirms commercial rights for original 463. Review 115 flagged items first, then remaining candidates. Recheck tags before commissioning more content. Free review remains separate. No migration or deployment.

## 13G.1 and 13H · 26 December

[Consolidation audit](phase-13g1-consolidation.md) found a completed 463-item staging checkpoint and existing Standard integration. Remote counts and rights unconfirmed. [Blind review](13h-blind.md) prepared for 35 free proposals. No human decisions or live changes. Follow the [master plan](../CERTPATH_BETA_MASTER_PLAN.md) before any release.

## Phase 13F.1 and 13G · 26 December

Use the [master plan](../CERTPATH_BETA_MASTER_PLAN.md) for release gates. #299 records the audit. #300 changes ten proposals and adds matching learner coaching and regression checks. Development only. No question writes, deployment, migration or public intake. The 13E staff build still shows the earlier proposals. Check the latest CI run, then review the exact 13G content independently. Coordinate staff preview and learner compatibility before publication. Earlier “Resume here” instructions are historical.

## Phase 13F · Editorial review · 26 December

[Item worksheet](phase-13f-cissp-review.md) covers 35 proposals. All keys matched in the AI review. Revise P02, P08, P17, M01 and M08 before human sign-off. Mock lacks primary coverage of assets, architecture and networking. Next prepare offline edits and rehearse again. No live changes or approval.

## Phase 13E · Verified staff release · 26 December

CI 51963829604 passed for fe1bf32072a728fbdf669e492c4a8d4a5d4cd2a0. Staff-only run 51964399687 verified bindings before and after deployment. Live version 273f2254-518f-4d6e-8f97-9e3a7bc7f236, previous 79d26949-2491-4636-b35f-27ac7a9d5212. After authentication, all 35 V1 drafts offered Compare proposed revision. Practice 1 displayed the revised warehouse scenario, four options, key and explanation. Zero published, zero pending reports. No live saves or review actions. Next conduct independent editorial review before requesting draft writes. No learner rollout or public registration changes.

## Phase 13E · Staff integration · 26 December

This branch consolidates the development stack through #296 for verification. Keep main unchanged to avoid unrelated deployments. The owner approved only a tested staff Worker release preserving existing protections. The new SQLite rehearsal exercises 25 practice and 10 mock revisions, stale review rejection, review before publication, shuffled choices, scoring and feedback timing. All writes in this rehearsal are disposable. Check CI and deployment records before assuming live parity. Inspect the protected queue read-only after release. Human review, live revision writes, publication and opening registration remain separate decisions.

## 26 December · Global Admin MFA verified

D1 confirmed one TOTP credential, one consumed ticket and one unrevoked TOTP-authenticated session for the owner. The staff UI showed Global Admin. The generic question editor displayed Unavailable. The dedicated /admin/quality page loaded but reported the queue unavailable. All 25 practice and 10 mock items were drafts. None published. Keep quality writes off until approved. Next check recovery code storage and fresh sign-in, then address landing route and quality review access. No need to enrol again.

## 26 December · Pre-enrolment credential rotation

Owner completed replacement setup. Beta D1 confirmed the replacement password verifier, one revoked ticket, one unused replacement expiring 27 December 2026 at 14:26:39 UTC, unchanged active Global Admin and separate learner. This supersedes the original deadline. Authenticator enrolment still pending.

## Phase 13D · CISSP editorial proposals · 26 December

The 35 replacements in apps/api/src/beta-candidates.ts on feature/13d-cissp-editorial are staff-only proposals. Live V1 drafts, immutable sample fixtures, positions, answer keys and reflection prompts are unchanged. No approval, release or publication occurred. This replaces the wording described in 13C. The existing review interface proposes changes only for a matching, unmodified V1 draft.

### Review worksheet

| Primary domain | Practice positions | Mock positions |
| --- | --- | --- |
| Security and Risk Management | 1, 2, 10, 11, 25 | 2, 3 |
| Asset Security | 3, 4 | 8 |
| Security Architecture and Engineering | 13, 15, 16 | 6 |
| Communication and Network Security | 14 | 5 |
| Identity and Access Management | 5–9 | 4 |
| Security Assessment and Testing | 23 | 1, 10 |
| Security Operations | 12, 17–20, 24 | 7 |
| Software Development Security | 21, 22 | 9 |

Practice uses the existing topic map. Mock labels are editorial judgements only. Confirm mock 8 covers protection of archived data as well as exception governance, and mock 5 assesses a network device rather than general operations. Neither set reflects official exam weightings. Expand coverage of network security and assessment in a future version without changing saved answer semantics.

- Difficulty is an editorial estimate. Start with concept recognition (practice 8, 9, 15), compare related measures (10, 11, 25), then evaluate evidence and constraints (12, 20, mock 1, 2, 10). Collect actual response data before making difficulty claims.
- Unique longest correct option fell from 13 to 4 in practice and 9 to 1 in mock versus V1. Unique shortest counts are 4 and 2. These checks detect wording cues, not validity. Explanations discuss alternatives without relying on displayed letters.
- An independent reviewer should answer each item blind, then compare the proposed key, challenge the nearest alternative, check the rationale and reflection prompt, verify the domain and record an authoritative reference and decision per revision. Return ambiguous items for editing. Confirm the untouched V1 fallback, shuffle and delayed mock feedback on an isolated build.
- Obtain separate approval for release and draft writes. Do not use the disabled bootstrap settings for a live rollout. Keep review and publication separate.

## Phase 13C · Protected question review

Owner approved enabling the live BETA_QUALITY_ADMIN switch for inspection only. Cloudflare showed the beta staff flag and quality flag true. The signed-in page at https://staff-beta.certpath.uk/admin/quality showed 25 practice and 10 mock V1 drafts, zero published and no pending reports. The switch permits authorised mutations. No draft, review state, publication, learner or registration change was made.

The development branch feature/13c-quality-landing routes beta authentication through the normal MFA steps to quality. The old editor path is only a guarded GET redirect. No editor API is exposed. The live deployment still needs the direct quality URL. Preserve the live flags and secrets when deploying. The existing bootstrap workflow is pinned to a historical commit with disabled defaults.

### Editorial triage, no approval implied

- Compare the 35 proposals in apps/api/src/beta-candidates.ts with the current V1 drafts. The proposed correct option remains uniquely longest on practice 5, 7, 12, 17, 20 and 24 and mock 2, 8 and 10. Rebalance plausible alternatives where helpful.
- Practice 5 should use a payment approver with conflicting duties unless database privilege is intentional. Practice 8 should explicitly contrast two possession factors with a possession and knowledge pair. Practice 25 computes £7,000 correctly but tests subtraction alone. Ask for a risk treatment decision with an annual budget constraint.
- Mock 1 should define the denominator as all departing employees in the period. Mock 2 asks which evidence demonstrates recovery but gives actions. Use comparable evidence choices such as a timed exercise report and a contractual target. Mock 6 should distinguish independent failure zones from a requirement for another region.
- Next obtain approval before any draft edits. Recheck keys, explanations, domains and reviewer decisions by revision before any separate publication decision. Keep registration closed.

## Phase 13B · Staff sign-in enabled on 26 December 2026

Cloudflare confirmed one exact owner email allow rule on the beta staff application, a 15-minute application session, five encrypted Worker settings, STAFF_BETA_ENABLED true and BETA_QUALITY_ADMIN false. The approved IPv6 matched the staff host trace. TOTP freshness is 900 seconds. Unauthenticated sign-in redirected to the dedicated Access challenge. No learner or publication flag changes.

Next verify email PIN delivery, password and private TOTP enrolment before the ticket deadline, recovery code storage, fresh sign-in and logout. A changed IP requires an approved allowlist update. Preserve the MFA seal key. Do not redeploy disabled defaults accidentally. The quality feature remains off.

## Phase 13A · 26 December 2026 · Database provisioning verified

Owner approved the beta grant and catalogue. D1 readback confirmed one active Global Admin linked to admin@certpath.uk, one distinct learner, the CISSP root with the admin as creator, three audit events and one unused enrolment ticket expiring 27 December 2026 at 14:01:44 UTC. Do not repeat provisioning. Renew only the ticket if expired. No credentials belong in this repository.

Next configure restricted staff Access, approved IPs, Worker secrets and enabled sign-in with quality writes still off. Verify actual email delivery, private MFA enrolment, logout and expiry. No public registration, publication or payment changes.

## Phase 13A · Earlier staff preflight

The owner approved a single beta Global Admin for admin@certpath.uk with temporary forwarding to the existing personal destination. Cloudflare showed the new rule active. Delivery and mailbox MFA remain unverified. The inbox also receives support mail. Move to independent recovery before commercial launch.

Live beta D1 binding matched the staff Worker config. Preflight found one learner, zero active staff roles, zero staff credentials and no CISSP record. A recovery bookmark was obtained. No grants, secrets, policies or database records changed. A local offline credential preparation helper passed its self-test. Wait for private setup completion, recheck the target and recovery point, then provision only the approved operator with an audit record. Never commit verifiers or tickets. Keep registration and publication closed.

## Phase 11P.3 · Staff setup plan for admin@certpath.uk

The owner authorised planning only. Cloudflare routing inspection showed three active aliases (serve, privacy, support), no admin rule and a disabled catch-all. No email, grant or policy was changed.

1. Confirm a separate owner-only inbox protected by MFA and documented recovery. Avoid forwarding to the same mailbox used by the learner and public support. An alias alone does not provide an independent recovery path. Confirm destination and obtain approval before sending verification or adding a rule. Test delivery with a non-sensitive message.
2. Confirm the named operator and whether initial Global Admin authority is needed. Use an individual identity with a recorded owner, never shared credentials. Get explicit role approval. Keep the learner separate. Do not use the multi-user staging seed.
3. Confirm beta database ID and recovery point. Use an audited bootstrap for the approved operator, then create the immutable CISSP root with the real creator and unique operation ID. Verify one record and retain the audit reference.
4. Before enabling the Worker, configure separate secrets, the dedicated Access audience, approved IPs and a policy limited to the verified staff identity. Disable alternate ingress. Have the owner set credentials and enrol TOTP privately. Verify a fresh challenge, logout and session expiry. Check recovery through the separate operator process.
5. Keep question writes disabled during negative tests. Verify a learner, an unassigned manager and an unauthenticated browser cannot reach the queue. Enable the quality feature only after approval, compare counts, review each item, then publish individually. On failure restore default deny, disable both flags and revoke affected sessions.

## Phase 12A · Private diagnostic development

The proposed diagnostic uses 24 separate original items, three per domain, with progress, resume and a suggested study task. No pass estimate. One saved V1 attempt per learner. No changes to the sample allowance, mock or paid access. The feature is off by default. Review the content, apply the separate beta migration 0009 after backup and test privately before setting BETA_DIAGNOSTIC to preview. Public registration stays closed. Browser acceptance and live migration are pending.

## Phase 12B · Daily dashboard

Branch feature/12b-daily-dashboard builds on the private diagnostic in PR #284. This is development work, with no live deployment. The dashboard uses the current plan, UTC study-day marks and practice answers. The seven-day calendar begins at the plan anchor, rolls over weekly and ends before the target exam. It distinguishes planned minutes from self-reported completion. A completed day prompts a preview of tomorrow. Compare the most recent five practice answers against the preceding five only after ten responses. These counts are not a pass forecast.

For practice and mock, an unpublished next question replaces the action button with an explanation. Device claim and transfer for these modes recheck availability. Completed attempts can still be reviewed. Check the live learner dashboard after deployment at both phone and desktop widths. Regression cases include no plan, exam day, a partial final week, year boundary, completion, withheld content, first ten answers and a completed mock. The live 11O publication blocker remains open.

Phase 12C follows in the next section. Staff setup remains planning only. Follow the 11P.3 checklist before making any privileged changes.

## Phase 12C · Confidence, feedback and bookmarks

Branch feature/12c-confidence builds on #285. This is development work only. Apply db/beta/0010_confidence.sql after 0009 to a backed-up private test database before deploying code that reads these columns. Do not deploy this branch to an unmigrated database. Historic answers retain null confidence. No public registration or publishing change.

- Confidence is optional on practice and introductory mock answers. Practice shows feedback immediately. Mock feedback, bookmarks, counts and review remain hidden until the tenth answer is saved. The diagnostic is separate.
- Review saved questions lists high-confidence errors first, then other errors, guesses, uncertain answers and manual bookmarks. Removing a bookmark does not remove a mistake from this list. Reveal answer uses the saved item revision and does not change scoring. The 35 management prompts are tied to original sample positions. Check each against its approved revision before publishing or changing topics.
- Export includes confidence and bookmark state. Existing approved erasure removes the answer row. Test this alongside migration, device transfer, logout and return on the private beta before release.
- Phase 12D adds scheduling on its own branch. Phase 11P.3 still requires separate approval before live actions.

## Phase 12J · Pilot review

[Read the readiness decision](phase-12j-readiness.md). Hold public intake. Branch feature/12j-pilot-readiness follows #292 and fixes keyboard focus in the public sample. No deployment or live configuration change. The next dependency is 11P.3 staff authorisation and moderated question publication, then completion of 11O in private. Do not treat development checks as launch approval.

## Phase 12I · Public CISSP walkthrough

Development branch feature/12i-public-walkthrough on #291. The public site reuses the three illustrative samples. An example dashboard switches to visitor results after the first check, with explanations, review guidance and reset. Answers stay in component memory. No-JavaScript visitors can read all three examples and reasoning. The site shows the planned joining steps, support and privacy contacts and Free, Standard and Premium comparison. Premium is a public preview label only. No entitlement rename.

Registration, founding coupon, checkout and indexing remain closed. No deployment. The public release smoke test now checks the CISSP-only showcase instead of requiring CISM. Before release run the built Worker smoke test and check mobile, keyboard, resets, policy pages, offer dates and naming. Next is 12J, pilot readiness review.

## Phase 12H · Conversion insights

Development branch feature/12h-conversion-insights on #290. No deployment, migration, flag or checkout change. The existing protected beta insights JSON now includes funnel and interest. No new tracking identity or linkage between feedback and activity.

- Include observed opt-in registrations after the signup UTC date and next six dates have ended. Count a saved study event as activation, including plan completion, diagnostic answers and retries. Count complimentary Standard redemptions separately. Both can happen in either order. No claim does not prove abandonment or even offer exposure. Exact day 7 and 30 returns use separate mature denominators. Empty rates are null. Consent withdrawal stops new collection and can reduce measured return rates.
- Latest voluntary survey indicates interest separately. Optional fixed-choice decline reason is stored with the survey response. Staff and marked test accounts are excluded. Existing retention, export and erasure apply.
- Paid conversion and checkout abandonment remain null until an approved paid flow has verified purchase and checkout events. Verify consent, cohort boundaries, feedback and flags before launch. Next is 12I, public walkthrough and sample explanations.

## Phase 12G · Contextual plan comparison

Development only, feature/12g-plan-comparison stacks on #289. No change to billing, access, registration, data collection or campaign state. Free learners get feedback-linked guidance after five practice answers or a completed diagnostic. The comparison links to the existing 30-day coupon form only when rendered. Redemption still checks availability. No paid checkout.

The Premium label follows the beta UI. It does not rename Pro entitlements. Confirm public naming before sale. Only active Standard learners with two completed CISSP practice sessions of at least 10 questions each and a completed timed mock of at least 25 among the latest ten sessions get the adaptive suggestion. These are provisional exposure thresholds, unrelated to pass likelihood. Check campaign on/off, expiry and mobile navigation before release. Next is 12H, consent-aware funnel measurement.

## Phase 12F · Domain insights

Development branch feature/12f-domain-insights builds on #288. No new schema or release. Eight expandable domain cards combine distinct free practice positions with the completed 24-item diagnostic only when preview is enabled. Partial diagnostics, mocks, Standard history and retries do not contribute. Latest retry counts are separate.

Four answers unlock a study suggestion. Below 60% suggests review, 80% or more without uncertain correct practice answers suggests an early strength. These are provisional product heuristics. Never infer pass probability from this sample. Focus prioritises missed items, uncertain correct answers and then limited coverage. Free learners can jump to the existing Standard comparison. Check responsive layout, live content mapping and keyboard navigation before release. Next is 12G, contextual upgrade offers.

## Phase 12E · Study momentum

Development only on feature/12e-study-momentum, stacked on #287. No new migration or tracking. Requires beta schema through 0011. No release, registration, staff or publishing change.

- The dashboard derives private streaks, best run, four badges and a next milestone from distinct UTC dates with a plan completion, diagnostic or sample answer, or revision retry. Standard practice is outside this beta summary. The streak stays active through the day after the last session. A gap preserves the best run.
- A rolling three-in-seven challenge is independent of the existing anchored plan week and optional dashboard reminder. The 28-day calendar expands into daily counts without answer keys or mock scores.
- Before release check mobile layout, keyboard access, midnight rollover, accounts with and without a plan and erasure. Next is 12F, domain evidence and coverage with minimum sample thresholds.

## Phase 12D · Smart revision

Development branch feature/12d-smart-revision builds on #286. Apply beta 0011_smart_revision.sql after 0010 in an isolated test database before deploying this code. Review history belongs to the original answer and is included in exports and removed by cascade on erasure. No live change is included.

- The first review falls on the next UTC date after a practice answer or mock completion. Only missed, uncertain or bookmarked items qualify. An incomplete mock never contributes. The next review screen prioritises overdue items, then mistakes on the same date. It suggests the practice domain and shuffles the options per retry.
- One scored retry per due date per saved item. A miss resets the interval to one day. Consecutive correct retries schedule 3, 7, 14 and then 30 days. These are adjustable product defaults, not validated memory predictions. Removing a bookmark removes an otherwise confident, correct item from the queue. Prior attempts remain in the export.
- Compare the latest retry result for each reviewed question with the first score. Do not change first-attempt analytics or mock allowance. Withdrawn or superseded questions can be read in history but cannot be retried.
- Verify day boundaries, device transfer, incomplete mock suppression, privacy export and erasure, and retention after signing out in private before release. Next product phase is 12E, achievements and study consistency. The live publication and staff provisioning dependencies remain open.

## Resume here

Read this file, AGENTS.md, docs/product-design.md, docs/build-plan.md, docs/beta-quality.md and docs/phase-11k-readiness.md. Compare with current main and live settings before acting. Update this handover with each milestone, including evidence, remaining risks and the next step.

**First task** — follow Phase 13A above. It supersedes the previous grant deferral. Both live study modes stopped at the first question. Resolve the content issue before completing 11O. The 12A–12J branches are development work only. The owner approved recording practice answers and using the sole introductory mock attempt on the private test account. No public launch, payment activation or blanket content approval was requested.

## Phase 11P.2 deployed state

PRs #281 and #282 merged. [Deployment and verification](https://github.com/Pdey2022/certpath/actions/runs/51648212529) passed at beb5e11cec16aff3ece65b3963d935b604a7c092. The one-time staff deploy job does not run on ordinary merges. The disabled certpath-staff-beta Worker is connected to staff-beta.certpath.uk. Cloudflare Access application “CertPath beta staff” covers the whole host with a 15-minute session and no allow policy. A visit to /admin/quality redirected to the Cloudflare Access sign-in page. No authenticated staff session was tested. Cloudflare showed STAFF_BETA_ENABLED and BETA_QUALITY_ADMIN both false.

The owner approved the hostname, protected deployment and CISSP record but explicitly deferred the privileged account. Aggregate beta D1 inspection showed one user, one learner, zero active staff roles and zero CISSP records. The immutable certification requires a creator referencing users. Do not assign authorship to the learner. No beta records were written. After approved staff setup, create the catalogue entry with the real creator and operation ID. Complete secrets, Access allow policy and scoped tests before enabling any staff writes. Do not publish automatically.

## Phase 11P earlier inspection · 24 December 2026

Read-only Cloudflare D1 checks on certpath-learner-beta returned 25 practice drafts and 10 mock drafts in beta_current, zero reviewed and zero published. No CISSP row exists in certifications for slug cissp. Active staff_roles count is zero. The account listed six Workers with no dedicated beta staff Worker. No live changes were made.

### Phase 11P.1 · Dedicated staff console preparation

The console was initially prepared without a route. See the Phase 11P.2 update for current routing. The quality API also remains disabled. Use the separate staff build only. The defaults cannot accept traffic.

Build from a clean checkout with npm ci --include=optional and npm run verify. In a separate build directory or clean checkout set VITE_CERTPATH_STAFF_BETA=true for npm run build --workspace @certpath/web. Clear other VITE_CERTPATH target flags. Inspect the generated config for certpath-staff-beta and DB bound only to certpath-learner-beta. Never deploy a default or staging artefact here.

Planned gates are a dedicated Cloudflare Access application with a named staff policy, signed application JWT with the new audience, explicit ADMIN_TESTER_IPS, and existing application password and TOTP checks. Use the dedicated STAFF_ACCESS_AUD and new per-environment secrets. Keep the Access issuer pinned to the existing team. Check the staff security config for all required secrets and recovery procedures. The worker allows only sign-in, TOTP enrolment and verification, session exit, quality, capabilities and required UI assets. Recovery administration is outside this surface.

Before activation, test wrong audience, unapproved IP, stale MFA, missing CSRF, unassigned Manager, learner cookie, deep links, session expiry, logout and direct asset access. Confirm no learner or billing routes are accessible. Run a browser rehearsal with a controlled identity. If checks fail, disable staff traffic and quality writes, retain review history and return to the last known good staff artefact.

### Pending operator steps

1. Confirm the owner’s dedicated staff identity. Do not promote a learner. Get explicit approval before granting roles or connecting a new host.
2. Maintain the separate staff deployment behind Cloudflare Access and application MFA with a beta-only D1 binding. Use separate secrets. Keep the learner surface private. The existing tester provisioning script creates multiple synthetic staff and is unsuitable for this operation.
3. Provision the CISSP catalogue row and an authorised staff identity using a reviewed, auditable setup. Confirm database identity, backup and rollback first. Keep quality administration disabled until unauthenticated access, wrong scope and missing MFA have been tested.
4. Validate the staff queue against the live counts above, save proposed revisions selectively and review before publishing. Verify the count for each mode. Then finish the private journey.

## Phase 11P editorial work

The feature branch feature/11p-question-review adds 35 proposed replacements in apps/api/src/beta-candidates.ts. No live records or V1 fixtures were changed. Existing protected Question quality requests carry proposals only for matching V1 drafts. Compare each candidate and save it as a new draft if appropriate. Changes use the existing scoped mutation handler. Review the resulting draft separately before publication. The published counter now distinguishes practice from mock.

- The uniquely longest correct answer falls from 13/25 to 6/25 in practice and from 9/10 to 3/10 in mock proposals. This is a wording check only. Independent subject review remains outstanding.
- Verify the staff host and its beta D1 binding before deploying. The checked staging and pilot configurations target different databases. The staff host was subsequently connected in Phase 11P.2. Do not repoint staging, expose the learner Worker to admin traffic, or copy staff credentials.
- Validate that fresh MFA and CISSP scope are required for writes. Verify that answers cannot be submitted against drafts, superseded revisions retain their original scoring and anonymous requests cannot access the answer bank.
- Resume Phase 11O after approval and publication. Do not infer any live publication count from repository fixtures.

## Current environment

- [Repository](https://github.com/Pdey2022/certpath) · [Public site](https://certpath.uk) · [Private sign-in](https://app.certpath.uk/sign-in) · [Learner dashboard](https://app.certpath.uk/account)
- Keep certpath.uk. Use support@certpath.uk and privacy@certpath.uk. Check inbound delivery and reply identity before launch.
- Cloudflare Worker and D1 target are both named certpath-learner-beta. Keep separate from learner-auth-staging, public certpath-site and Stripe sandbox. Do not put admin routes on the public learner Worker.
- Private Cognito test in Stockholm uses one allowed subject. Invitation, new password and sign-in worked after the owner authorised manual email verification for this account. Public verification and recovery still need end-to-end testing. Keep verified-email checks. Never store credentials, callback parameters, personal account identifiers or secrets in this file.
- Last checked configuration used BETA_ENABLED=private, BETA_STANDARD_ENABLED=false and BETA_REDEMPTION=closed. Public registration, Google sign-in and payment activation are outside this test.
- Earlier milestones covered learner administration, progress and subscription diagnostics (9G), devices and staff MFA (10), beta controls, coupons and readiness (11A–K), domain, mail and isolated infrastructure (11L), and private identity testing (11M). Recheck any launch dependencies independently.
- [11N PR #279](https://github.com/Pdey2022/certpath/pull/279) merged as 45e412c8913f8a445ebe196cda2b3a07e092ab85. [Verification and deployments](https://github.com/Pdey2022/certpath/actions/runs/51643697347) passed. Private dashboard checked at desktop and phone widths. The beta deploy job was scoped to this specific merge. Future merges do not automatically deploy beta. Check .github/workflows/ci.yml before releases.
- Use npm ci --include=optional then npm run verify. The previous local copy lacked dependencies. Use GitHub CI for full validation. Relevant files under apps/api/src include beta-identity.ts, beta-membership.ts, beta-plan.ts, beta-quality.ts, beta-samples.ts and beta-identity.test.ts.

## Phase 11O evidence

| Check | Evidence and next action |
| --- | --- |
| Plan | Saved experienced practitioner, five hours/week, no target date, low Asset Security confidence, other domains moderate. Asset Security came first. The seven days totalled 300 minutes. Plan survived navigation and reload. These are test inputs. |
| Dashboard | Free account, 25 practice and 10 mock questions, eight domains. Baseline 0/35. Standard information visible, no live redemption. |
| Devices | Initially no active session. Starting study registered Chrome on Windows as active. Transfer confirmation passed in automated tests only. Check session release after blocked starts. |
| Practice and mock | Both Start buttons led to “The next question is under review. Your progress is saved.” No question appeared and no answer was submitted. Verify remaining attempt state before retrying. |
| CI only | Synthetic tests passed for answer saving, delayed mock feedback, logout, session transfer, coupon capacity, duplicate rejection, expiry, retention and entitlement. These do not demonstrate live content or payment readiness. |
| Outstanding | Live explanations, score reconciliation, sign-out and return, mock completion, cross-device behaviour, and controlled Standard redemption when separately enabled. |

### Unblock the question bank

1. The study handler requires a published revision in beta_current for the next mode and position. The live response means neither first item was available. The subsequent Phase 11P check confirmed all 35 positions were drafts. Check migration db/beta/0005_quality.sql and the protected Question quality report. Check BETA_QUALITY_ADMIN only on the approved Access and MFA protected staff deployment. Confirm the database before any changes.
2. Source V1 contains 35 items with four distinct alternatives and an explanation each. The keyed option is uniquely longest in 22/35 items, including 9/10 mocks, measured by character count. This is a cue even with shuffled options. Rewrite implausible distractors and balance length. Review domain mapping and explanations. The 25 practice items have uneven domain coverage and cannot stand in for a balanced diagnostic.
3. Use audited draft revision, review and publish actions with a Global Admin or CISSP-scoped Manager. Preserve immutable V1 and historical scores. Check each item for accuracy, originality, single best answer and plausible options. Do not bulk-flip database flags. Confirm 25/25 practice and 10/10 mock positions published before intake.
4. Improve the blocked experience. Check availability before claiming a session, show an unavailable state instead of Start and provide a way back. Keep server-side publication checks.
5. Retest one correct and one incorrect practice answer, feedback and review. Compare dashboard counts by domain. Pause and resume the mock, check feedback is withheld until completion and verify the final score and review-only state. Sign out, sign back in privately and compare plan, counts and results. Keep synthetic attempts out of commercial metrics.

## Product direction and proposed roadmap

Help a learner answer three questions on every visit. What improved? What needs attention? What should I do next? Prioritise trustworthy original questions and useful explanations. Treat the following as plans, not shipped entitlements or approved prices.

| Phase | Deliverable and acceptance criteria |
| --- | --- |
| 12A | Offer an optional 15-minute diagnostic of 24 original questions, three per CISSP domain. Save and resume separately from the one-shot mock. Show preliminary counts, uncertainty and a suggested first study activity. No pass prediction. |
| 12B | Daily dashboard with one recommended activity, estimated time, optional exam countdown, weekly goal, coverage and trends. Show honest empty states. |
| 12C | Confidence before submission, hints, bookmarks and similar questions. Explain the key, distractors, managerial reasoning, practical use and takeaway. Separate lucky guesses from confident mistakes. |
| 12D | Revision queue for mistakes, guesses, bookmarks and spaced review. Track recovery separately from first attempts. |
| 12E | Optional reminders, streaks, weekly challenges, personal bests, calendar and learning milestones. Avoid public rankings and punitive mechanics. |
| 12F | Domain evidence, coverage and readiness with minimum evidence thresholds. Distinguish repeats, show insufficient data and avoid official exam claims. |
| 12G | Contextual upgrade offers after useful feedback, with transparent duration and retained progress. Recommend adaptive Premium after sufficient Standard preparation. Confirm naming against existing Pro terminology. |
| 12H | Consent-aware funnel, cohort retention, upgrade and purchase events, optional reasons for declining. Exclude staff/test activity and protected content. |
| 12I | Public product walkthrough, sample explanations, clear plan comparison and support contacts. |
| 12J | Review question quality, accessibility, phone usability, verification and recovery, privacy, backups, operational alerts and launch gates. |
| 13A | Only after explicit launch approval, open founding learner enrolment in monitored cohorts. |

### Commercial hypotheses to validate

- Free currently includes 25 practice items and one 10-item mock. Consider 50 practice items, diagnostic, basic plan and revision preview when sufficient reviewed content exists.
- Standard could include the full bank, timed mocks, analytics and smart revision. Test £19.99 for 30 days or £39.99 for 90 days. Premium could add adaptive simulations and advanced strategy at £59.99 for 90 days. No pricing change was made.
- Proposed founding programme offers 30 complimentary Standard days, no card or auto-renewal, progress retained, optional feedback and a possible first-purchase discount. Aim for 10, then 25, then 65 additional learners. Confirm actual campaign capacity and enforcement at each step. Publish a coupon only when approved.
- Experimental targets, not industry benchmarks, are 75% registration to first answer, 60% diagnostic completion, 40% return within 24 hours, 25% day-seven retention, 20% free completion, 15% upgrade page views and 5% paid conversion. Define cohort denominators and observation windows before measurement. Small pilots provide qualitative evidence first.


## 15D.7 — 29 December 2026

Staging release 40981ebf from #331 passed simultaneous learner and staff use, independent staff logout and a fresh synthetic redemption with automatic dashboard refresh. Practice and timed mock setup opened. Returning to the dashboard incorrectly restored the redemption form.

Draft #333 shares the promotion SQL between the eligibility read and the atomic grant. A missing or failed eligibility read hides only the offer. The read returns a boolean and no codes. Verify an eligible learner, an already redeemed learner after navigation, conflicting grants, checkout holds and paused campaigns before promoting. No migration is required over the current staging schema. Roll back by restoring the prior staging pin and redeploying it.

Public launch remains blocked. The app.certpath.uk sign-in hostname did not resolve in the review browser. The tracked beta configuration is private with registration and redemption closed. Public pages still advertise an inactive founding offer. Keep production and staging campaign data separate.

1. Confirm the intended restricted beta Worker, dedicated database, DNS and Cognito callback before changing routing. Retain private Access and closed public admission.
2. With a controlled mailbox, rehearse sign-up, verification, unverified rejection, password reset and prior session revocation. Check challenge enforcement, per-IP and per-account throttles, policy approval, admission capacity and emergency pause.
3. Verify that the same identity reaches shared practice and mock history with the correct entitlement. Review public policy wording and confirm the approved offer and capacity separately before opening registration. Do not expose staging or promote synthetic data.

## 15D.9A — Private pilot mailbox, default off

The former beta resources were retired. Do not deploy #335. Base this work on #333. Reuse pilot credential issuance, CSRF, study sessions, capped registration and mail handling. Existing synthetic learners retain their original credentials. Email registration creates a distinct learner and never links an existing account by mailbox. Recovery keeps the same user and revokes active sessions.

Before enabling, review outbound mail restrictions, verified sender recovery@certpath.uk, and exactly one permitted recipient. Keep inbound forwarding unchanged. Configure the structured PILOT_MAIL binding, PILOT_EMAIL_RECIPIENT, PILOT_EMAIL_SUBJECT, an independent high-entropy PILOT_EMAIL_KEY secret, PILOT_TURNSTILE_SITE and PILOT_TURNSTILE_SECRET. Restrict the widget to staging. Confirm signed learner Access identity, email consent, redacted monitoring and successful private delivery. Set PILOT_EMAIL_MODE to private only for an approved rehearsal. This disables generated registration. No database migration. Removing the switch disables email login and recovery, so retain the key and plan rollback with the test learner. Do not rotate the identity key without a mapping migration. Test real delivery, reset, old session rejection and progress continuity before any release. No shared mailbox, public rollout or production routing is authorised by this record.

## 15D.9B — Private Siteverify transport

The staging runtime rejected the error redirect mode before dispatch. Use manual mode and require a successful HTTP response before checking hostname, action and success. Leave redirects unfollowed. The staging mail binding and existing identity key must survive redeployment. Confirm real receipt and password recovery separately. No public enrolment.


## 15D.11 Public learner authentication proposal

Reviewed 30 December 2026 against staging revision `2334a8734b0ad1dee87ca98912d68de18f6505e7`. This is a design for review. No runtime change.

### Evidence and limitations

- 15D.9B and 9C on private staging proved delivery to one invited mailbox, verified registration, learner sign-in, coupon activation, and continued CISSP access after refresh. After recovery the earlier practice tab redirected to sign-in. The replacement password worked and the same attempt resumed at question two with one of ten answered. The same browser required an explicit study transfer. Independent devices, old password rejection and expiry at day 30 remain unverified.
- 15D.10 observed closed registration and an inactive FOUNDING100 offer on the public site. The proposed app hostname failed DNS resolution. The dedicated deploy-production.yml workflow requires manual dispatch. Separately, ci.yml on main runs publish-site after verification on a push to main and has a gated staging job. Treat merging into main as a potential public deployment. Keep this proposal on the reviewed feature stack.
- The 25-place offer is a proposal. Keep it distinct from the test campaign. No payment card, renewal, trial upgrade or Stripe dependency for this grant.

### Reuse decision

| Existing path | Public decision |
| --- | --- |
| apps/web/workers/public-site.ts and pilot.ts | Preserve catalogue isolation. Keep tester gates on their current targets. Compose a learner-only entry point using the existing application handlers. Reject unknown hosts and routes before dispatch. |
| apps/web/workers/staging-app.ts and pilot-access.ts | Keep the signed Access subject and mailbox gate on staging. Removing Access or widening its recipient list cannot create public registration. |
| apps/api/src/local-learner-auth.ts | Extract shared challenge validation, credential issuance, reset, revocation and audit operations behind explicit environment adapters. Preserve private mailboxSubject and its key. Never accept a caller-supplied password for pilotDigest. |
| apps/api/src/beta-identity.ts and beta-identity.test.ts | Carry forward atomic admission, policy evidence, pause and race tests. Retire dependence on Cognito infrastructure for this proposal. Do not enable the retired deployment. |
| apps/api/src/learner-email-sign-in.ts | Keep the synthetic inbox and local link endpoints unavailable. Reuse request checks and session helpers where applicable. |

### Proposed trust boundaries

1. certpath.uk serves public information. app.certpath.uk serves only the learner routes and required assets, with its own production D1, keys, mail binding and Turnstile hostname. Deny staff pages, data requests, admin APIs, sandbox webhooks, fixture creation and test inboxes on every learner entry point, including alternate Worker hostnames. Keep private responses non-indexable and uncached.
2. Staff retain separate Access audience enforcement, applicable network restrictions, staff credentials, fresh TOTP and server-side Global Admin or exam-scoped Manager checks. A learner mailbox matching staff confers no staff identity. Never share parent-domain cookies.
3. Treat missing or inconsistent configuration as closed. Keep sign-in, registration, recovery, campaign redemption and billing independently controlled. Require an explicit production environment and exact origin. Do not fall back to local or generated tester routes.

### Account lifecycle

1. Before sending mail, require exact origin, CSRF protection, current policy acceptance for registration, and server-validated Turnstile success for the expected host and action. Limit sends and guesses by keyed mailbox, trusted client IP and global delivery budget. Start with the private limits of three sends per mailbox and ten per IP per hour, then review shared-network impact. Use neutral responses for existing, unknown and ineligible addresses.
2. Store a short-lived challenge digest bound to purpose, normalized destination, browser nonce and environment. Expire after ten minutes. Invalidate superseded codes, cap attempts and consume once atomically with the account change. Keep the code box across transient widget errors. Provide an accessible resend control. Never log codes, addresses, passwords, cookies or protected questions.
3. On verified registration, recheck the admission switch and capacity in the write transaction. Assign an immutable random learner subject under a production-only issuer. Enforce unique normalized mailbox ownership within that learner namespace. Create users, auth_identities, learner credentials, policy evidence and audit together. Never link accounts by matching staff, staging or legacy emails. Review schema constraints and migration needs before implementation.
4. Retain server-generated high-entropy credentials for parity, with password-manager support. No user-selected passwords under the pilot digest. Require an approved password hashing design before allowing them. Issue a fresh host-only Secure, HttpOnly, SameSite session after sign-in. Check account status, expiry and revocation on every protected request.
5. Reset only a verified existing learner. Atomically replace the credential, revoke all learner sessions, invalidate pending reset challenges and release only study reservations owned by revoked sessions. Preserve device registrations, exam deadlines, attempts, answers, grants and staff sessions. Require fresh sign-in. A different active session still requires explicit transfer.
6. Admission and coupon capacity are separate. For the founding cohort reserve a place for each verified eligible new member before promising access. Reconcile reservations against campaign stock transactionally and define expiry and release rules before opening. Recheck campaign dates, pause, CISSP scope, existing grants, checkout conflicts and one redemption per learner at grant time. Concurrent retries must yield one 30-day Standard grant and one audit event. Mailbox verification cannot guarantee one human per account.

### Release tests and rollback

| Check | Required outcome before launch |
| --- | --- |
| Environment isolation | Public routes reject staging cookies, admin routes and test APIs. Staff MFA and scoped permissions still work on the protected host. No staging data or keys copied. |
| Registration and recovery | Test two independent controlled inboxes, duplicate and unverified signups, expired and replayed codes, wrong purpose, failed challenge, provider outage and throttling. No orphan records or account disclosure. |
| Session continuity | Reset with two devices. Both old sessions and old password fail. New login resumes saved practice and timed mock with unchanged deadline, grant expiry and history. |
| Capacity and grant | Race two requests for the last place. Check duplicate submissions, paused and expired offers, day-30 expiry and preserved progress. Closing signup must leave existing sign-in and recovery usable. |
| Operations | Confirm sender approval, bounce handling, delivery budget, support and privacy notices, redacted alerts, reviewed content, database restore rehearsal and a pinned rollback build. |

Pause new admissions and redemption first. Preserve existing grants, identity keys and recovery. For an authentication incident separately suspend affected routes and revoke compromised sessions. Restore a schema-compatible reviewed build and verify a controlled learner before reopening. Never redirect public visitors to staging. Obtain separate owner decisions for mail costs, production resources, cohort rules and launch.

## 15D.12 Isolated production rehearsal

30 December 2026. Read-only inventory in the Certpath Cloudflare account found two D1 databases (learner staging and staff MFA sandbox) and five Workers (site, UI preview, learner staging, Stripe sandbox and staff MFA sandbox). Neither a pilot database nor a pilot Worker was listed. The pilot config has an all-zero database ID and enables workers.dev. It is unsuitable for public cutover. Do not reuse the staging ID. The public site stays on certpath-site.

### What was rehearsed

Reuse the repository db:chain check and the existing remote migration gate. The new check runs only against a fresh local Wrangler database using the canonical migration directory. It rejects missing results and seeded users, credentials, sessions, roles, grants, campaign data and attempts across 13 tables. It must never be used as an emptiness requirement for a populated live service. Separate SQLite rehearsal verified all 33 migration checksums on the 15D.11 base, clean foreign keys and integrity. No remote migration, restore or content import was performed.

### Provisioning sequence for the release operator

1. Reconfirm the account and inventory. After owner approval create one empty D1 named certpath-pilot in the intended production account. Record its actual UUID in the reviewed configuration change and compare it against the dashboard and all non-production bindings. Stop on a collision, existing data, unknown migration history or mismatched account. Keep credentials environment-specific.
2. Pin the reviewed application revision. Run npm run verify and review the checksum ledger. Before authorising remote writes inspect the pending migration list for that exact target. On first provisioning expect the whole reviewed chain, currently 33 files. Reconcile future additions before applying. No staging exports, fixtures, staff credentials, grants or campaign rows may be promoted.
3. With separate migration approval, apply the reviewed chain only to that empty database. Compare remote ledger names and order to the pinned files, run the existing migration gate in abort mode and verify integrity, foreign keys and initial zero counts. Stop on any discrepancy. Rehearse backup and recovery against an isolated disposable target before admitting real users.
4. Keep the existing pilot tester entry point inaccessible publicly. Require the reviewed learner route allowlist, workers.dev and preview URLs disabled, exact HTTPS origin https://app.certpath.uk, dedicated secrets and closed registration, redemption and billing before binding any custom domain. Verify both source and generated deployment configuration. No staging fallback. Check the existing site and staff access independently.
5. Only after a separate routing decision, confirm TLS, closed registration, protected route rejection, no admin or sandbox endpoints and no private caching. Verify the deployed revision. A push to main can publish the public site. Keep this work off main until release review.

### Stop and recover

On an initial migration error leave the target unbound, preserve the ledger and diagnostics and review a forward fix. Never rerun blindly or delete a database. On a failed first route activation remove only the new binding after approval. On subsequent releases pause admission and redemption, restore the last compatible Worker and retain existing D1, identity keys, session revocations and study history. Reconcile intervening writes before any separately approved data recovery. Confirm staff isolation and learner history before reopening.


## 15D.12B Production D1 evidence

30 December 2026. Cloudflare created certpath-pilot with automatic placement. The dashboard and the pinned initialization job found no application objects. The previous staging and sandbox databases were excluded by account, name and UUID checks. No staging data was imported.

- [Initialization](https://github.com/Pdey2022/certpath/actions/runs/52742113255) checked all 33 checksums and pending names against revision de2b31eeafd6e0c11fa15a8a08b72e57072e1a33. All migrations applied. The run then failed on the remote SQLite integrity_check command. Do not replay initialization.
- [Verification only](https://github.com/Pdey2022/certpath/actions/runs/52742309570) passed the ordered ledger comparison, schema object name and type comparison, D1 quick_check, foreign_key_check, 13 zero-count checks and migration gate. No migrations remain pending at this revision. The remote quick check is narrower than a full SQLite integrity check.
- The temporary workflow was retired and the account token revoked. The shared Wrangler grant and normal deployment credential were retained. The pilot configuration still has a placeholder ID. Before any binding, compare the live dashboard UUID with the approved provisioning record, pin the reviewed production configuration and test restore separately. No production Worker, public admission, content import, coupon, billing or DNS change in this step.


## 15D.12C Closed pilot build

The pilot source config on this branch replaces the 15D.12B placeholder. Compare the DB binding in apps/web/wrangler.pilot.jsonc with the certpath-pilot inventory and the UUID checked during provisioning. The build targets the future app.certpath.uk origin without assigning a domain. No production Worker deployment or live binding is part of this change.

Reuse workers/pilot.ts, the existing production CLI and the shared local recovery tools. Closed or missing entry mode returns an uncached, non-indexable 404 before identity or database access. The private tester mode remains separate from the proposed public login journey. The CLI rejects uploads even with a valid stamp. Verification builds and stamps the pilot then runs Wrangler in dry-run mode. Reject mismatched D1 IDs, remote development bindings, preview overrides, routes, enabled Google sign-in, outgoing email and exposed development URLs. Preserve the shared staff MFA checks.

The isolated SQLite rollback rehearsal passed locally with a synthetic active learner. It took a snapshot through migration 0030, applied 0031 through 0033, verified integrity and foreign keys, updated the fixture and reopened the pre-upgrade snapshot read-only. Schema, original timestamp and active status matched. The separate Wrangler tests exercise fresh-chain export and three-phase restore including audit triggers. Neither rehearsal restores a live database or proves Cloudflare point-in-time recovery.

Before real admission, rehearse managed recovery on a disposable remote target with synthetic data, verify protected route handling and approve the learner-only entry point. Do not relax the upload block to deploy the legacy tester handler. A rollback of these source changes restores the placeholder and requires no database rollback. Keep this feature stack off main until release review.


## 15D.13 — Public learner email adapter behind a closed entry

The shared account flow uses the existing sign-in page, mail adapter, application sessions, device ledger and learner dashboard. The private Access route and its subject key remain distinct. The learner-email branch of workers/pilot.ts accepts only https://app.certpath.uk and reviewed sign-in, session and dashboard endpoints. It omits staff, tester registration, commerce, coupon mutation, study attempts and local inbox routes. Never use this partial route set for a live cohort.

The tracked configuration still blocks uploads and has no public route. No public email provider is activated. Before isolated integration testing, review migration 0034 and apply it separately to an approved test target. Supply a dedicated sender-restricted PILOT_MAIL binding, PILOT_EMAIL_KEY independent from CSRF_HMAC_SECRET, and PILOT_TURNSTILE_SITE and PILOT_TURNSTILE_SECRET restricted to the learner host. Require both PILOT_ENTRY_MODE=learner-email and PILOT_EMAIL_MODE=public. LEARNER_REGISTRATION and LEARNER_RECOVERY each require the literal true. Preserve identity and session keys across releases. Keep staging and production mail, challenges, keys and identities isolated.

Public sign-in maps a random subject under the learner issuer. Passwords must remain generated opaque values. Never use this digest for a user-selected password. Registration is capped at 25 accounts independently from coupon inventory. Email consent is separate from terms and policy approval. Requests require a same-origin CSRF token, verified Turnstile, three requests per normalized address and ten per IP per purpose per hour. Each purpose has a proposed 75-request hourly ceiling. Confirmation allows five guesses per challenge and twenty verification calls per IP per hour. Superseded codes are rejected, verification expires after ten minutes, and expired keyed state is pruned on subsequent starts. A failed account write after challenge consumption requires a fresh code. The neutral response does not prove mail delivery.

On verified reset, credential rotation, session revocation and a study release snapshot share a batch. Preserve device registrations, grants, history and deadlines. The release only applies after a successful conditional credential update. No user email, credential or code belongs in logs.

Before release, verify real provider eligibility, sender limits and failure monitoring, policy acceptance, capacity reservations, independently controlled inboxes, full practice navigation and managed recovery. Recheck route isolation and rollback in a private environment. Close registration first if needed. Preserve sign-in and recovery for existing members. Avoid dropping challenge state or reverting to a build unable to recognise the public issuer.

### Phase 15D.13B — closed rehearsal

The learner Worker requires one server-only PILOT_EMAIL_RECIPIENT before email entry. Match the restricted PILOT_MAIL destination to that verified mailbox. Registration, recovery and sign-in must reject other addresses. Keep the checked-in entry mode closed, routes absent and campaign inactive. Verify migration 0034 separately before exercising authentication. Workers Free limits delivery to verified destinations. A broader launch needs delivery approval and a separate review of the recipient restriction.

### 15D.13C — first installation checks

Reuse the reviewed pilot build, deployment assertions, closed mail inputs and D1 migration ledger. Keep routine uploads disabled. Before installation verify the Certpath account, exact pilot UUID, ordered migration names, empty learner state and absence of an existing Worker. A first installation must have no routes, preview URL or workers.dev endpoint. Check encrypted binding names without logging values. Stop on partial installation and inspect before retrying. Installation alone cannot exercise Turnstile or establish email delivery. A separate protected route and explicit activation are required for a live rehearsal.

#### 15D.13C installation evidence — 30 December 2026

[Migration run](https://github.com/Pdey2022/certpath/actions/runs/52798146804) verified the ordered 33-entry ledger and empty learner state, applied only 0034 and checked schema integrity. [Closed installation](https://github.com/Pdey2022/certpath/actions/runs/52798992210) deployed revision a0d6e8e3b72b7b34bb06b20e2a68cfe0878c18ea to certpath-pilot with one verified mail destination. Five secret names were confirmed, workers.dev and previews disabled. The temporary D1 credential was revoked and its GitHub secret removed. The operations branch was restored to normal CI. No public route was added. Registration, recovery and campaign activation remain closed. Real delivery and Turnstile verification still require a protected rehearsal.

### Phase 15D.14 — protected rehearsal

Reuse the staging signed mailbox verifier with a dedicated application audience and the existing pilot email flow. Deny requests before D1 when identity, host or audience fails. Keep the root site and staging separate. Confirm anonymous Access interception before enabling the single-mailbox journey. The current route set excludes coupon redemption and live practice. Verify those separately after approved content and entitlement setup.

### 15D.15 — private Standard rehearsal

Reuse the existing dashboard form, coupon grant transaction, study device checks and practice attempt API behind signed Access. PILOT_COUPONS_ENABLED and PILOT_PRACTICE_ENABLED default off. No checkout, mock or adaptive routes are added. The protected registration and reset rehearsal succeeded, including a redirect from the previous dashboard after reset and successful new sign-in.

The approved private plan uses FOUNDING100 with 25 places, a 30-day redemption window from activation and 30 days of CISSP Standard per claim. The owner's test uses one place. Only numbered published CISSP questions without pending drafts qualify for private preparation. Exclude both additional records and any learner data. Reconcile the pilot content and campaign before enabling the switches. Public release still requires separate editorial and delivery checks.

### 15D.15B — isolated pilot staff

Use the existing staff page guard, staff session adapter, password verifier, MFA enrolment and audited first-owner batch. The separate certpath-pilot-staff Worker binds certpath-pilot and requires a signed staff.certpath.uk Access assertion for the configured owner. Use independent encrypted secrets and 30-minute TOTP assurance. The first-owner page requires an explicit same-origin POST. Save the generated password and 24-hour ticket privately before leaving. Never copy them into a report. No learner Worker update, content import or campaign activation in this step.

## 15D.15C protected rehearsal

Reuse the existing promotion report, campaign actions and email identity issuer. Keep staging behaviour for other codes. Check the pilot FOUNDING100 confirmation and effective expiry at 30 days, the 25-place ceiling, and the email registration count. Private content rehearsal carries forward staging approvals only. Public release remains closed.

## 15D.17 — public learner registration, disabled by default

Reuse the pilot sign-in form, learner-email route allowlist, local-learner-auth verification and independent learner sessions. Preserve the beta invitation and synthetic paths only in their existing environments. Keep the email issuer and the atomic 25-account cap, including the existing owner learner. Staff remains on its separate protected origin. No new tables, identities or billing routes.

The proposed learner-public entry requires PUBLIC_LEARNER_RELEASE=approved, PILOT_REGISTRATION_LIMIT=25, explicit true or false registration and recovery switches, and no private audience, recipient or staff owner binding. Existing origin, mail, Turnstile, CSRF, session and database checks remain mandatory. Never remove the private mailbox or Access audience from the rehearsal deployment to simulate this mode.

Before launch, verify an authorised sender with arbitrary recipients, test two independent mailboxes and recovery behind a restricted test boundary, confirm delivery and abuse controls, check the last account slot concurrently, approve content and reconcile the campaign expiry and remaining places. Verify anonymous staff denial and signed-in learner separation. Obtain separate release approval. Disable LEARNER_REGISTRATION to pause intake while preserving login and recovery. For full rollback restore owner-only Access first, then restore the previous Worker version and restricted bindings. No deployment in this phase.

## 15D.18 — protected email delivery test

Reuse the pilot sign-in, recoveryMail sender and email verification records. Keep the signed rehearsal audience and owner mailbox unchanged. The optional PILOT_TEST_RECIPIENT adds one distinct address only in rehearsal. Restrict the Cloudflare binding to both approved destinations and recovery@certpath.uk. Public entry rejects this test binding. No change to staff, staging, payment or coupon permissions.

Check registration and reset in a separate learner session, confirm one new account and no additional grant. Keep codes and addresses out of logs. Restore the prior mail binding and remove the test secret after the rehearsal. No migration.


## 15D.21 — unified account entry (candidate, not deployed)

- Base: deployed pilot practice-order revision c15192cf03bd3677c98b437f67eda2dfaf044e76. Public design reference: fad2b9ad36a2a3282bc269805b7dc3bdce7a2122. This is a review branch, not a merge to main.
- Reuse: existing loader release switches, availability provider, EmailPilot, CSRF and email verification API, existing password and reset flow. New view selector uses /sign-in?mode=register and /sign-in?mode=reset only when the corresponding release switch permits; sign-in remains the default. Staff, staging and local auth paths are not redesigned. No data model changes or entitlement changes. Public homepage and plans retain closed-registration text and no learner CTA until separately approved.
- Design: shared CertPathBrand and public stylesheet; branded account shell, separate modes, inline consent, form-first mobile breakpoint, link to the qualified offer, support and policy links. Existing API generates the password; the UI explains save/show instead of claiming user-selected passwords. Terms acceptance is not separately recorded by the existing API; verify policy/consent requirements before launch. Coupon activation remains on the existing dashboard.
- Local rehearsal: desktop and narrow viewport, mocked email code and sign-in flow; no real mail or account creation. Targeted tests cover disabled switches, private Google and recovery parity, consent, CAPTCHA/CSRF payload, ten-question sampler and static public HTML. Run full CI on the review PR; live protected mailbox, actual Turnstile, policy links, mobile keyboard, coupon and regression review remain required before release.
- Rollback: no deployment in this change; do not change Access, database, mail bindings, or registration flags. If later approved, deploy only reviewed revisions with existing env and independently verify prior version rollback.

### 15D.21 verification follow-up
CI 53043460400 failed its legacy three-question browser fixture and a timed-mock countdown test. Restore focus to answer feedback, retain next/results/restart focus, exercise all ten questions and review in the five-width fixture. Timed-mock test explicitly waits for the countdown effect to register; no runtime/mock timer policy changes. Targeted 18/18 passed locally. Local headless Chrome could not launch, so the Linux CI browser result is still required. No live changes.

## 15D.22 — plan and coupon access reconciliation (candidate)

- Base deployed learner 557944b95a2c3902c223a21ac78d6324beb71fdb, successful CI 53044325749 and protected deployment 53045062001. Owner login confirmed the redesigned live registration, Turnstile, existing sign-in and saved CISSP attempts. Weekly plan still unavailable after Retry.
- Diagnosis: existing /api/practice/study-plan handler and 0031 migration already implement Standard/session entitlement, user-scoped data, CSRF for POST, domain scope validation and revision conflict. The outer pilot route allowlist did not include the endpoint. Add exact GET/POST only behind existing practice flag and existing signed Access/session guard. No migration, broad prefix or staff route changes. Existing API integration test covers isolation, stale writes and expired entitlement.
- Found a future launch bug: coupon form's loader only recognized learner-email, not explicitly approved learner-public. Reuse learnerEntry validation for either mode, matching exact host/flag; leave staging behavior as before. Server redemption and eligibility logic unchanged. No public release or campaign activation in this phase.
- Remaining launch blocker: the existing timed mock API and UI are present but the protected allowlist intentionally denies them; Standard marketing promises timed mocks. Need separately approved narrow mock route switch, verify profile/available published questions, device/session and deadline flows; hide or remove unreachable Full exams/Adaptive/demo navigation until delivered. Check public legal pages and terms acceptance, actual campaign and intake counts, unrestricted verified mail capability and end-to-end test. No plan settings or coupon changed during the owner review.
- Local isolated route tests pass; run entire CI on candidate. Protected deployment requires explicit approval and unchanged two-mailbox/Access/coupon/practice settings, schema gate and rollback reference to previous deployed source. Verify live plan loads without saving personal preferences; no public Worker changes.


## 15D.22B · Learner experience (candidate)
Reuse the shared pilot learner dashboard, practice engine, weekly-plan response, entitlement dates and study-device guard; retired beta remains only a reference. Owner review found redundant prototype links, unavailable mock/full/adaptive navigation, internal exam version labels, and a device-management screen blocking the first study action. Apply a restricted-origin display variant for app.certpath.uk only, keeping staging/full engine routes and historical metadata intact. Show the real Standard expiry, recent practice evidence (not a readiness estimate), completed domain accuracy and unassessed states, prominent next action, account/support and a clearer claim action. Signed Access, application auth, CSRF, entitlements, leases, persistence, staff, mail, coupon terms, route allowlists and database are unchanged. Timed mocks remain unavailable until Phase 15D.23; no public registration or deployment implied. Verify CI, active/empty/expired account states, device claim/transfer, practice resume, mobile widths and no broken links before protected release. Rollback is the prior protected learner revision 373507f39989981c0b62f22b1404cd313b40b7a5. Production-ready layout and real mobile acceptance remain pending.


## 15D.23 · Protected timed mocks and learner account branding (protected pilot verified)
Reuse existing timed mock profile, engine, attempt/result routes, CSRF, lease and readiness dashboard; current CISSP pilot profile has 10 questions/15 minutes with reviewable navigation. Exact Worker route allowlist requires practice plus separate PILOT_MOCKS_ENABLED=true and a valid learner-email rehearsal mode. No mock access in public mode or when absent. Account label resolves only the current authenticated learner's verified password credential, never Cloudflare Access identity; no caching/storage and no query-address lookup. The shared public brand mark and ink/lime accents carry into learner workspace; sign-out moves into account dropdown and active study routes navigate to the dashboard's confirmation via existing guards before revocation. No staff, public site, question content, schema, email, coupons, or payment changes. Verify isolation, existing timed mock engine and account regression in CI, then separately approve protected activation, verify 10-question setup, complete a rehearsal and check result/readiness. No readiness promises or public registration. Rollback to be450c539ed4bba917f15f43d4ce743cde46253c (prior pilot) and remove new flag. Public terms, mail and launch gates remain outstanding.

On 31 December 2026, full CI passed and revision `8205658` was deployed to the Cloudflare Access-protected pilot at app.certpath.uk. The deployment verified the two-mailbox restriction, the 25-registration cap, and the existing coupon and practice controls. Public registration remains closed. [CI run](https://github.com/Pdey2022/certpath/actions/runs/53052064896) · [Pilot deployment](https://github.com/Pdey2022/certpath/actions/runs/53052702523)

In the signed-in rehearsal, the learner started one 15-minute CISSP mock, saved all 10 test answers, and submitted a locked result of **3/10 (30%)**. Attempt history showed one completed attempt with 10 of 10 answers. Opening it restored the finalized 3/10 result from the server. The readiness dashboard moved from **No timed mock yet** to **Early days · 33%**, based on one mock and 10 questions. The readiness percentage uses blueprint weighting.

## 15D.24 - Standard timed mocks in approved public mode (candidate)

The Worker and learner UI reuse the same mock switch for protected rehearsal and separately approved public entry. Both require the learner origin, practice and mock switches, and a valid entry configuration. Existing learners can study while intake is paused. The API checks the session, study device, CSRF for writes and Standard access for the requested certification. Grace permits completed result review with answered explanations only. The private pilot still requires signed Access. No deployment, registration change or migration. Disable PILOT_MOCKS_ENABLED to close mock routes.

## 15D26 — Learner notices and registration acceptance

Keep public registration closed and the protected pilot unchanged. The owner selected privacy@certpath.uk and 12 months from last account activity for learner account and study data. Confirm the operator identity, contact requirements, mailbox monitoring, provider details and deletion behaviour before publication. The draft records versioned terms acceptance separately from email consent. Replace the draft version and publish reviewed notices together before enabling this flow. Verify delivery beyond the pilot recipients and rehearse grace-period result access before opening intake.

## 15D27 - Free beta retention

Use the existing learner session, email and study schema. Migration 0035 and the gated hourly cleanup implement the 12-month inactivity rule. See docs/beta-privacy.md for scope, rehearsal, exclusions and restore checks. Pending deployment and isolated rehearsal. The owner supplied an address privately. Keep publication details outside source control. Leave registration closed, the owner pilot protected and the schedule off.

## 15D28 - Closed beta rehearsal

Migration 0035 passed isolated upgrade from 0034 with synthetic records, a simulated 400-day interval, integrity checks and restore. It remains unapplied to the pilot. Use the shared learner email challenge, study lease and mock review APIs. No change to registration, Cloudflare Access, live grants or the two-recipient restriction.

On 2 January 2027 the protected active Standard learner reopened the submitted 3/10 result. An existing unanswered overdue mock was automatically finalized at 0/10. The dashboard then showed 17% readiness across two attempts, previously 33% across one. No new attempt was started. A single recovery request reached the approved Outlook mailbox. No verification code was submitted and the password was unchanged. Earlier registration mail was also present. Delivery to arbitrary public addresses remains unverified.

There was no live expired account. The isolated API rehearsal covers history and answered-only result review during grace, no start or resubmission, an expired device lease, successful review with a new session just before the 15-day boundary and refusal at the boundary. The UI fixture checks a saved result without an active scope. A failed delivery now removes only its own challenge, preserving any newer request and the neutral response. Keep the pilot protected pending a signed-in grace check and wider mail readiness.

## 15D29 - Third mailbox delivery readiness

Keep the two approved pilot recipients, Access and registration settings unchanged. The operator-only check uses the Cloudflare Email Sending REST API outside the Worker. It reuses the learner email validator but never generates a challenge, sends a password or talks to D1. No address or token belongs in git, a workflow input, or command arguments.

Use Node 24 and supply CLOUDFLARE_ACCOUNT_ID, CERTPATH_MAIL_TOKEN and CERTPATH_TEST_MAILBOX through a private environment. Use a scoped email token for the intended account. Run node apps/web/scripts/check-learner-mail.ts to read the sending limits and, if restricted, look for an already verified recipient. The deployment credential cannot read these email endpoints. A verification-required result means the mailbox needs verification in the provider account. Do not change the pilot binding to work around this restriction.

Only after a destination is explicitly approved, append --send-once for one fixed transactional test. No automatic retries. Check the provider activity and inbox before repeating any inconclusive or queued request. A provider receipt alone does not prove inbox placement. Verified-only success is insufficient evidence for public signup. Require arbitrary-recipient capability and a separate public configuration review before widening intake. See [sending limits](https://developers.cloudflare.com/api/email-sending/limits/methods/get/) and [sending API](https://developers.cloudflare.com/api/email-sending/methods/send/).

## 15D30 - Controlled free beta preparation

PR #365 merged to the draft acceptance branch. Reuse the shared learner terms audit, email flow and three public notice routes. Version free-beta-v1 covers the free service, 15-day read-only window and 12-calendar-month inactivity policy. Operator details stay outside git. See [controlled release checks](controlled-free-beta.md) for sign-off, closed rehearsal and rollback. Public registration remains closed. No publication, live migration, billing or Access change.

## 15D34 · Controlled learner release

Use the shared learner Worker and existing D1 email issuer, cap, history and Standard grants on beta.certpath.uk. Keep app.certpath.uk behind owner Access with its own two recipients. The legacy beta database stays separate. Verify public origin isolation, signup and recovery, 25-account contention, campaign expiry, hourly cleanup and disabled billing. Stage with registration off. Pause intake on any failure. Preserve sign-in and review access during a pause.

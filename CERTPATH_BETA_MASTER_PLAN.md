# CertPath unified product and beta release plan

[Constitution](CONSTITUTION.md) · The pilot is the production foundation. Phases 14 and 15 consolidate the existing product. Earlier content and safety gates remain open until verified.

27 December 2026 · CISSP only · **Hold public intake.** The next useful milestone is one complete, private learner journey. Entry to a free pilot and commercial launch are separate decisions. No readiness percentage is inferred from tests.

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

## 14A · Pilot integration map · 27 December 2026

The owner retired the separate beta environment. The earlier deployment notes below are historical. Do not recreate those services. The next private journey starts with an existing pilot learner and finishes with a saved result visible to that learner and authorised staff.

Source review at a6ee9cf on PR #306. Paths below are relative to apps/web/app or apps/api/src. The pilot Worker in apps/web/workers/app.ts applies staff checks and dispatches API requests to index.ts. React Router uses routes.ts. The retired build used beta-identity.ts and beta-study.tsx. Keep these as reference and regression coverage while moving individual capabilities. Each phase owns the integration and tests for its row.

| Owner | Existing path and decision | Required regression evidence |
| --- | --- | --- |
| 15A public site | Keep home.tsx and exams.tsx under routes. Link only to enabled pilot destinations. | With JavaScript off, check both pages and support links. Check mobile navigation and ensure no retired hostname or open registration link is offered. |
| 14B identity | Keep /sign-in, /recover-password, /reset-password and /api/auth/session. Trace local-learner-auth.ts and learner-email-sign-in.ts before adapting beta-membership.ts. | Returning learner keeps the same internal ID, grants and attempts after recovery. Reject expired links and cross-account access. Avoid linking on email alone. |
| 14C learning | Extend /app/home in routes/learner-dashboard.tsx. Adapt beta-plan.ts, beta-diagnostic.ts and beta-insights.ts behind pilot session checks. | Start with no history, skip planning, save a diagnostic, reload and resume. Show incomplete data honestly. Check confidence and revision history survive upgrade. |
| 14D assessment | Both entry points mount learner-practice.ts at /api/practice. Keep that engine and /app/{practice,mock,adaptive,exam}/live routes. Compare security/study-lease.ts integration. | Test allowed and denied plans, second device, timed resume, repeated submission and prior results. One completion creates one result. |
| 14E staff | Keep /admin/* and admin-learners.ts. Preserve staff-auth.ts and the MFA enrolment and verification routes. | Check Global Admin and exam-scoped Manager access through UI and API. Deny unrelated exams and stale MFA. Trace the learner result, support note and audit event. |
| 14F content | Reuse /admin/question-editor and /api/admin/content via protected-content.ts. Rehearse existing catalogue mappings before any import. | Synthetic draft, conflicting save, review, scoped denial, blocked publication and revision history. Never overwrite pilot content. |
| 14G commerce | Keep commerce/http.ts and admin-commerce.ts. Compare promotions.ts and beta-membership.ts against existing grants. | Replay a sandbox event, reject duplicate redemption and verify expiry preserves history. Keep charging closed. |
| 14H operations | Review beta-privacy.ts and beta-safety.ts against pilot device controls, retention jobs and access checks. | Verify session revocation, privacy isolation, audit retention and rollback with synthetic records. |

Retire duplicate adapters only after their replacement passes equivalent tests and no active caller depends on them. Keep the offline beta build in verification until its coverage is transferred. No deployment, migration or change to membership rules in 14A. Before releasing any row, record the target build, flags, test results and rollback steps. Current evidence covers source mapping and infrastructure removal. Live pilot parity remains unverified.

## 14B · Returning learner continuity

Use the existing pilot user ID for sessions, grants and attempts. Google resolves issuer and subject in auth_identities. Invited email links resolve the provisioned user ID. Generated staging handles lack a mailbox. Keep them on their current sign-in path with support guidance. The local test inbox is restricted to local testing. Never attach grants by matching an email address.

The retired beta-membership.ts requires beta_members. Do not copy that prerequisite to pilot accounts. Keep learner_access_grants and the pilot practice dashboard authoritative. No new accounts, D1 migration, provider change or public registration switch in this change.

Regression scope in PR #307 covers two reset links, revoked sessions, unchanged Standard grant and a resumed synthetic practice attempt. Release evidence still requires a private pilot check with a returning learner. Revert the PR before deployment if checks fail. Real email recovery for generated handles requires a separately verified recovery identity.

## 14C · Pilot study planning

Extend the active /app/home group and reuse the protected practice engine for short domain diagnostics. Use completed practice answers by historical revision, the pilot catalogue and self-rated confidence. Adapt the beta planner's miss weighting. Leave timed mock readiness, grants, saved attempts and the existing next step intact. The retired fixed diagnostic and beta account tables are unnecessary for these checks.

Migration 0031 is additive. Before deployment verify pilot migration history, apply in a rehearsal, confirm access and deletion handling and test the private journey. Roll back code first and preserve saved plans. No live migration or deployment authorised by this change.

## 14D · Assessment continuity

Reuse learner-practice.ts and the current practice, timed mock and adaptive services. Keep scoring, eligibility and server clocks unchanged. Adaptive history now checks the session and grants in the history query, lists unfinished runs first and exposes the server deadline. No new attempt store.

| Journey | Automated checks | Private acceptance check |
| --- | --- | --- |
| Practice | Deny expired grants, restore the same attempt on renewal, pin published revisions and reject conflicting retries. | Renew access and open the saved question without starting a new attempt. |
| Timed mock | Existing tests for transfer, duplicate submit, deadline, acknowledged answers and one readiness result. | Resume on a second device and check the original deadline and one final report. |
| Adaptive | Require Standard and Pro, transfer after a locked answer, reject the old device, preserve deadline and verify nine correct out of ten synthetic answers. | Check deadline in local time, refresh after expiry, open report and verify no answers were disclosed while active. |

Ship matching contract, API and UI together after private acceptance. Revert together on regression. No additional migration in 14D. The 14C migration remains a dependency. No live verification implied.

## 14E · Pilot console access review

Use routes/operations.tsx and the existing admin API. Preserve the [staff permissions](docs/permissions.md) and [support decision](docs/decisions/0004-staff-capabilities-and-learner-data.md). Content assignments limit Manager content operations. Current policy separately allows platform-wide individual learner support, including audited contact reveal and correction. Confirm this level of access before onboarding additional Managers.

| Area | Existing path and evidence to check |
| --- | --- |
| Students | /admin/customers uses exact lookup for Managers. Global Admin has the directory. Test masked results, staff exclusion and an unknown account. |
| Subscriptions | Check current, cancelled, grace, scheduled and trial periods against the original grants. Payment and learning detail require Global Admin at authorisation and the final audit write. |
| Support | Each page uses the existing support-history endpoint and a student-specific cursor. Check the latest and older events. Private notes and account holds remain in Global Admin case tools. |
| Reports | /admin/reports uses operational alerts. Verify Manager denial, date windows, follow-up revisions and exclusion of staff and note contents. |
| Audit and roles | Keep platform audit, staff administration and pricing restricted. Rehearse fresh and expired MFA, assignment removal and direct API denials. |

Relevant suites include learner-support.test.ts, capabilities.test.ts and admin-gate.test.ts. These are source and synthetic checks. Private browser acceptance remains pending. No new migration. Roll back UI and API together and keep existing audit rows.

## 14F · Pilot bank review · 27 December 2026

[PR #311](https://github.com/Pdey2022/certpath/pull/311) extends the pilot question bank’s Content analytics view. Inspect published revisions by exam version, domain, topic and difficulty alongside the existing latest revision totals. A newer edit can coexist with an older published revision. Count a published revision only against its own taxonomy. Empty topics and domains with no topics remain visible. Follow the existing exact-revision submission, approval, replacement and retirement path. Use authorised catalogue IDs for future certifications. CISM remains unprovisioned by this work.

Read-only staging D1 checks used the [13H.1 key set](docs/phase-13h1-bank-validation.md). One CISSP version has 465 published pointers. Exclude the two additional records from release planning until their rights are established. All 463 distinct numbered keys had matching seals, linked topics, four choices, one keyed answer and nonblank option explanations. All were marked medium. No newer revision was found for the numbered set.

| Current domain | Numbered questions | Distinct linked topics |
| --- | ---: | ---: |
| D1 | 209 | 5 |
| D2 | 52 | 2 |
| D3 | 22 | 2 |
| D4 | 64 | 3 |
| D5 | 30 | 5 |
| D6 | 32 | 2 |
| D7 | 16 | 5 |
| D8 | 38 | 4 |
| Total | 463 | 28 |

Keep release on hold. Structural checks cannot establish answer accuracy, domain fit or calibrated difficulty. The pilot adaptive selector requires difficulty variation. Reassess the D1 concentration and D7 shortfall before generating additional items.

The 12 private draft files matched manifest SHA-256, byte and row totals. The 115 unique keys matched the review workbook. Each had one keyed answer and one matching placeholder pair among 114 mapping rows. All 115 still use an unmapped exam version. Review each against the controlled pilot taxonomy and original revision before applying edits. Avoid bulk import of existing keys. No editorial approvals, live edits or new tables in 14F.

Before releasing, test Content analytics on the private console with both roles. Roll back the staff UI and API together if counts diverge. Retain the original revision history.

## 14G · Private commerce rehearsal

Reuse the pilot dashboard, staff Coupons page, session, grant and Stripe test settlement paths. The shared campaign logic selects pilot tables explicitly. No dependency on retired memberships. Migration 0032 follows 0031. It creates empty campaign and redemption tables with audit and claim triggers. No campaign starts automatically.

| Setting | Effect |
| --- | --- |
| PILOT_REGISTRATION_LIMIT | Proposed default 25 staging password identities, including existing ones. Integer 0–100. Zero stops new generated accounts. Invalid settings fail closed. The separate staging sign-up and Access gates remain in force. |
| PILOT_CAMPAIGN_ADMIN | Only true enables pilot campaign administration. Require Global Admin, current MFA, CSRF for writes and a matching campaign revision. |
| PILOT_COUPONS_ENABLED | Only true enables pilot redemption. Keep disabled during deployment checks. One claim per account across all codes. No card or renewal. |

Offers run for 45 days with 25 claims, explicitly expandable to 100. Access lasts 30 days from redemption. Pending or unresolved checkouts and overlapping grants block a claim. Reconcile using the student payment view and the campaign history. A coupon is an access grant and carries no payment revenue. Pausing or expiring a code preserves issued grants.

Rehearse migrations in a disposable database first. Test the final seat, repeated claims, blocked accounts, sign-in at capacity, Stripe sandbox replay and attempt continuity. Verify the actual CISSP slug and private URLs before enabling anything. If a discrepancy appears, disable redemption and stop generated registrations, preserve issued grants and audit rows, and investigate before rolling back code. No public registration, real payment or live campaign approved.

## 15C.2 · CISSP feature freeze and protected catalogue

27 December 2026. Defer new features and additional exams until the CISSP release review. Prioritise defects, security and missing launch requirements. Keep public intake and live charging closed.

For #318, reuse the pilot protected content API. Apply the existing staging publication rule to retirement after authorisation and question lookup, before any mutation. Preserve draft creation, correction, submission and review. No new schema, roles, flags or endpoints. Verify private 403 responses for both staff roles on publish, replacement and retirement, unchanged publication and revision records, and ordinary non-staging behaviour. Revert the patch if necessary and suspend editorial writes while the freeze is unavailable.

## 15C · Private acceptance

[PR #316](https://github.com/Pdey2022/certpath/pull/316) runs the pilot components with synthetic responses in Chrome. Reuse the public sample, WorkspaceShell, LearnerDashboard and Operations. Keep the retired deployment out of acceptance. Run the web test with CHROME_BIN set locally or use the GitHub verification job. The browser test runs one width at a time so frames cannot steal keyboard focus.

| Check | Evidence required before release |
| --- | --- |
| Browser fixture | CI must pass at 320, 390, 768, 1024 and 1440 pixels. Exercise public sample and reset, plans, empty learner access, manager menu, mobile focus and horizontal fit. |
| Private deployment | Record deployed revision and migration ledger, verify staff isolation and closed public registration. Check 0031 and 0032 before testing forms. |
| Identity | Use a dedicated private learner. Verify email, recovery, old session rejection, return sign-in and separation from staff. |
| Access | Check eligibility, one authorised test redemption, duplicate denial, dashboard refresh and matching staff evidence. Verify sandbox settlement without live charging. |
| Study | Record saved practice, mock deadline across devices, one final report, dashboard readiness and retained history after renewal. |
| Operations | Check staff MFA and scoped access, audit, scheduled retention, alert receipt, recovery and rollback. Confirm reviewed content and approved publication separately. |

Record revision, environment, pass or fail and redacted observations per row. Do not store codes or personal data. A fixture pass does not establish live acceptance. Stop on data loss, access mismatch or failed recovery. Launch requires owner approval.

## 15B · Public offer and learner dashboard

Reuse the pilot StudyPlan, completed attempts, timed mock readiness, coupon form and sandbox shop. Keep sample answers separate from authenticated history. Use the exam version's recent completed sets and current readiness flag. Never infer exam pass likelihood or entitlement from the sample. Prioritise pending work, then practice for a baseline or recommended domain, otherwise a timed mock. The membership shortcuts follow the same switches as the forms. Server eligibility remains authoritative.

Check home and exams static HTML, independent coupon and test shop switches, grace access, expired readiness and active attempt priority. Before launch prove the planned Free allocation and account verification, reconcile public code and capacity with an authorised campaign, test redemption, renewal and protected results after expiry. Registration and purchases remain closed.

## 15A · Navigation and accessibility

Reuse the pilot CisspSite, WorkspaceShell and Operations navigation. Keep role filtering and existing routes. Share focus behaviour across private menus and retain direct support and privacy links in static HTML. No separate beta shell. Test server HTML and mobile keyboard focus in CI. Before release check 320, 390, 768, 1024 and 1440 px, zoom, compact-to-mobile resize, active staff links, skip links, Escape and touch targets on real browsers.

## 14H · Operations and recovery

Keep pilot sessions, device revocation, audit and event retention, and audited in-console alerts. Retired privacy and safety handlers depend on separate tables. Leave them disabled. Verify the pilot privacy request and deletion workflow separately before opening registration.

Run npm run verify. The synthetic report test reuses a valid staff request after MFA expires and again after session removal. Existing report tests cover role denial, private note exclusion and superseded follow-ups. The database rehearsal takes a local snapshot through 0030, applies 0031 and 0032, exercises legacy user reads and updates, then checks pre-upgrade objects, user state, integrity and foreign keys on a separate copy. The existing Wrangler rehearsal covers data-bearing SQL export and replay.

Before release, verify scheduled retention runs and alert receipt with an authorised test recipient. Check migration history, record the previous Worker version and recovery point, and rehearse a protected staging rollback. On failure pause writes, revert code first, retain additive tables and check sign-in, plans, grants and reporting. A snapshot predates later writes. Reconcile those changes in isolation before considering an approved database cutover. Record elapsed recovery time and any missing writes. Live evidence remains outstanding.

## Evidence and change control

Audit at [13F](https://github.com/Pdey2022/certpath/commit/8b36aaae61400e703265bde93af942d87d5a453b) compared with main beb5e11, 77 commits ahead, none behind, 24 changed files. Open PR snapshot #283–298 plus #248, #215, #25, #17 and #15. Review older PRs separately. Reconcile #283 notes with the later [handover](docs/certpath-handover.md). Review the integrated #297 plus the #298 documentation and subsequent changes once. Avoid merging duplicate branches. Main pushes can deploy public and staging builds.

“Live” below means last observed in the [handover](docs/certpath-handover.md) or [pilot review](docs/phase-12j-readiness.md). This audit examined source, release history and recorded checks. It did not query production data or reauthenticate. Candidate features require release evidence. Staging capabilities require separate beta integration. Record commit, environment, reviewer, date, expected and actual outcome plus rollback reference for every gate. Never attach credentials or learner data.

## Product inventory and acceptance

| Area | Current evidence | Required outcome |
|---|---|---|
| Public · certpath.uk | Existing three-question demo tested at 375px. Focus issue reported. Candidate walkthrough, feedback focus, reset, example dashboard, plan comparison and no-script explanations in cissp-site.tsx and related components. | Verify correct/incorrect/reset, keyboard, screen reader, touch, 320/375px, desktop and 200% zoom. Compare promises with actual access. Check FAQ, contacts, registration handoff and inactive offer. Restrict indexing to approved public pages. |
| Identity · app.certpath.uk | One invited Cognito learner signed in with manual verification assistance. No open registration proof. | Test unaided verification, duplicate address, recovery, expiry, logout/return, abuse limits and closed intake. Test start and exit on two devices. |
| Learner basics | Free account and five-hour weekly plan persisted. First practice and mock blocked by drafts. | Prove blocked starts preserve attempts and release sessions. Save, resume and reconcile answers, scores and history. Show practice feedback immediately and mock explanations only after completion. |
| Enhanced learner | Candidate 24-item diagnostic, daily tasks, countdown, confidence, bookmarks, spaced revision, momentum, domain insights and upgrade prompts. | Validate separate diagnostic allowance, recovery across reload, first attempt versus retry, insufficient-evidence messaging, consent and no loss on upgrade. Review diagnostic separately before enabling. |
| Staff · staff-beta.certpath.uk | [13E deployment](https://github.com/Pdey2022/certpath/actions/runs/51964399687) verified. Access, IP restriction, MFA and Global Admin observed. staff-beta-access.ts permits auth and quality routes. 35 proposals, zero published. | Verify recovery and logout, Manager exam scope, audit history, stale revisions, reports and withdrawal. Keep admin off learner host. Do not expose every staging route. |
| Student operations | Staging work covers directory, filters, profile, subscription history, payment diagnostics, progress, notes, audit and alerts. No equivalent beta route evidence. | Map beta identities and permissions first. Test scoped lookup, redacted support view, audited actions and alert acknowledgement with fixtures. Prove support can resolve a failed enrolment. |
| Catalogue and commerce | CISSP catalogue present. Staff roles, coupon administration, exam settings, commerce and reconciliation require integration. Stripe sandbox only. | Check campaign dates, capacity under concurrency, duplicate prevention, expiry and retained progress. Require order/access reconciliation, refund and webhook tests before charging. |
| Privacy and operations | Candidate export, erasure, pruning and consent-aware funnel. Full notice and live alert delivery outstanding. | Approve notices and version capture. Test opt-out, export, deletion, retention, staff exclusion, support and privacy inbox delivery and replies, alert drill, backup restore and rollback. |

## Release gates in order

| Phase | Status | Evidence to close |
|---|---|---|
| 13F.1 | Recorded | This inventory and decisions log |
| 13G | Candidate [#300](https://github.com/Pdey2022/certpath/pull/300) | Five wording corrections, stronger alternatives, eight primary mock domains and isolated regression suite |
| 13G.1 | [Audit recorded](docs/phase-13g1-consolidation.md) | Reuse Standard engine. See 13H.1 for verified counts and owner declaration. |
| 13H | [Blind worksheet](docs/13h-blind.md) prepared · 0/35 signed off | Independent reviewer records key, nearest alternative, domain, rationale, source and exact revision per item. Separate permission for live draft saves. |
| 13H.1 | [Staging bank audit](docs/phase-13h1-bank-validation.md) | 463 numbered keys verified, owner rights confirmed, 115 priority checks. Hold transfer. |
| 13H.2 | Offline workbook prepared | 115 draft revisions, 0 accepted. Confirm subject accuracy and taxonomy before transfer. |
| 13H.3 | [Pilot editor integration](https://github.com/Pdey2022/certpath/pull/305) · disabled | Prepare beta exam version and taxonomy before staff activation. No live writes. |
| 13I | Held | Explicit publication approval, then verify 25 practice and 10 mock published privately. Complete [11O](docs/certpath-handover.md) with test account. |
| 14A | Mapped | Map pilot entry points, shared services and beta enhancements. Establish regression checks and consolidation ownership. |
| 14B | In review · PR #307 | Integrate authentication, membership and recovery without losing learner identity or grants. |
| 14C | In review | Enhance the pilot learner dashboard with study planning, diagnostic, confidence and revision tools. |
| 14D | In review · #309 | Verify existing practice, timed mock and adaptive engines against entitlement boundaries and historical attempts. |
| 14E | In review · #310 | Reuse the comprehensive staff console. Verify scoped student support, roles, audit and reporting module by module. |
| 14F | In review · #311 | Reuse exam management, map taxonomy and validate question revisions and reviewed content. Rehearse the catalogue dependency from 13H.3. |
| 14G | In review · #312 | Integrate subscriptions, campaign limits, coupons and sandbox reconciliation. Keep live charging closed. |
| 14H | In review · #313 | Verify privacy, staff isolation, retention, alert delivery, backup restore and rollback. |
| 15A | In review · #314 | Check unified navigation, accessibility and mobile usability across all three experiences. |
| 15B | In review · #315 | Verify public walkthrough, offers, support and registration handoff against actual learner access. |
| 15C | Private checks in review · launch closed | Complete private end-to-end acceptance and obtain launch approval. Proposed cohorts of 10, then 25, then 65 more. Pause on data loss, access mismatch or failed recovery. |
| Commercial release | Deferred | Separate approval after commerce validation. Adaptive availability requires sufficient content, measurement validation and entitlement checks. |

## Deployment and recovery

Check the remote ledger and integrity before deployment. Candidate additions in db/beta are 0009_diagnostic.sql (beta_diagnostic), 0010_confidence.sql (confidence and bookmarked on beta_answers) and 0011_smart_revision.sql (beta_reviews). Application of these migrations to live D1 is unverified. Rehearse in order on a recovered private copy with synthetic records, verify historical defaults, foreign keys, deletion and old Worker compatibility. Separate beta D1 from staging. Preserve bindings, authentication and feature flags. Record previous versions, obtain recovery point and rehearse restore. On failure pause intake and redemption, preserve writes, roll back compatible code and reconcile before any data recovery.

## Decisions for owner

- [Product baseline](docs/product-design.md) specifies exam-specific Standard for 3, 6 or 12 calendar months and Pro for 3 months with Standard coverage throughout. Resolve Premium naming and pricing before release. A 30-day promotional grant is a separate proposal.
- Decide between free-only intake and a founding offer after proving entitlement and capacity. Reconcile existing 25-place copy with proposed 100 total. No active public code yet.
- Proposed public targets are 50 practice, 24 diagnostic, 25 introductory mock, 400 Standard practice and two full mocks. Count only reviewed, distinct items. A smaller free-only cohort can test usability with explicit limits. No exam pass prediction.
- Track activation, diagnostic completion, next-day and day-seven return, reports and upgrades with eligible denominators. Exclude tests and staff. Review small cohorts qualitatively.

## 13G editorial delta

Supersedes the affected rows of the [13F review](docs/phase-13f-cissp-review.md). P02 clarifies delegated risk authority, P08 limits devices to possession, P17 separates future drift from historical evidence, M01 uses a census, M08 requires explicit renewal. P20 and P21 use more plausible alternatives. Recheck the exact changed content before any editorial decision.

| Replaced mock | Primary objective | Review challenge |
|---|---|---|
| M03 | D2 · Media sanitisation | Can custody records or logical deletion alone establish safe reuse? |
| M05 | D3 · Fail-secure design | Does any alternative establish a current grant when the policy engine fails? |
| M07 | D4 · Network filtering | Can source port or ACK alone prove an established connection? |

Mock positions 1–10 map to D6, D1, D2, D5, D3, D7, D4, D1, D8, D6. This is an editorial classification. Keyword regression checks cannot establish subject accuracy. Ten questions cannot estimate domain mastery. Historical V1 stays intact. Deploy matching learner coaching before making changed topics available, or the old learner could display an unrelated reflection. Recheck exact-stem prompt matching after any staff edit.

## 13H · Release sequence

1. Complete the [blind worksheet](docs/13h-blind.md) before opening the [review guide](docs/13h-guide.md). Freeze free candidate blob 54153f9abd3c37daffc2cda38b79e07cdf6d2e88. Resolve disputed answers, P15 tagging and the M07 destination scope. Repeat review if wording changes.
2. With separate release approval, deploy the tested staff preview only. Preserve Access, IP, TOTP, secret bindings and beta database. Compare all proposal texts with the signed version. Stop on an unexpected live revision. The 13E preview is stale.
3. With explicit authorisation for draft writes, save only approved candidates. Confirm draft state, author, audit and revision linkage. Do not mark reviewed or publish automatically. A mistaken draft needs a new corrective revision, not deletion of history.
4. Rehearse matching learner code against the restored beta schema, including prior answers and new coaching for P17, M03, M05, M07 and M08. Old learner prompts are incompatible with replacement topics. Verify free allowances, separate Standard access, session release and rollback. Obtain publication approval separately.

## 13H.2 · Proposed Standard coverage

The private CertPath-13H2-Review.xlsx covers the 115 priority items identified in the [bank audit](docs/phase-13h1-bank-validation.md). Preserve originals. All 115 source key positions are retained, but option meanings may change. The workbook contains 183 changed option texts, 460 new explanations and 65 proposed primary domain changes. Topic names are descriptive proposals, not mapped import identifiers. Cognitive demand is estimated at 19 foundation, 76 applied and 20 analysis questions. Do not use these labels as measured difficulty.

| Domain | Source | Proposed | Two 100-item forms | Remaining |
|---|---:|---:|---:|---:|
| D1 | 209 | 167 | 32 | 135 |
| D2 | 52 | 47 | 20 | 27 |
| D3 | 22 | 30 | 26 | 4 |
| D4 | 64 | 72 | 26 | 46 |
| D5 | 30 | 37 | 26 | 11 |
| D6 | 32 | 35 | 24 | 11 |
| D7 | 16 | 32 | 26 | 6 |
| D8 | 38 | 43 | 20 | 23 |
| Total | 463 | 463 | 200 | 263 |

This is an allocation scenario, not a release decision. The 348 other rows retain original tags and need review. Reserve separate items across forms, verify semantic overlap and assess difficulty before scheduling. At least 137 more distinct items are still needed for 400 separate practice questions plus these 200 mock slots. Keep all question text out of Git. No database changes.

## 13H.3 · Reuse decision

Before implementing a feature, check the pilot UI, API, permissions, schema and tests. Record whether to reuse, adapt, enhance or build new. For Standard authoring reuse QuestionBank, AdminQuestionEditor and protectedContentApi. The existing Free quality queue remains separate.

Read-only beta D1 check on 26 December found one CISSP certification, no exam versions, domains, topics or Standard questions, 35 free revisions and all eight checked revision, option, seal, event, publication and import tables. The isolated 38-migration baseline passed integrity and foreign key checks. This does not prove that live schema details or browser flows match.

STAFF_BETA_EDITOR is absent by default. When explicitly enabled on the protected staff Worker it permits catalogue and bank reads, draft creation and revision, submission and review. Existing role, Access, origin, IP and MFA checks remain. The capabilities response advertises the switch to the staff navigation. Standard bulk transfer, publication, retirement and catalogue writes remain blocked at the Worker. Sign-in still lands on free quality. Disable the switch to restore the quality-only path.

Private CertPath-13H3-Offline-Drafts.zip holds 115 pending proposals in twelve batches, checksums and 114 distinct domain/topic suggestions. All scope identifiers are placeholders. Reconcile these suggestions to a controlled taxonomy rather than creating 114 topics automatically. The provisional Foundation, Applied and Analysis labels map to easy, medium and hard for rehearsal only. Never upload the placeholder files. Confirm editorial decisions and rebuild accepted rows after checking existing keys. Use the existing revision workflow for collisions. Import of new keys needs a separately authorised path.

Next rehearse a single version, eight domains and reviewed topic mappings using synthetic data. Test disabled and enabled navigation, editor access after MFA, empty bank, draft save, stale write, scoped review, blocked publication and audit trail before requesting live changes. No staff release or content migration in this step.


## 15D.7 — Eligibility and verified registration (29 December 2026)

Keep generated accounts confined to private staging. Use the existing Cognito flow for real learners. Confirm verified identity, recovery, session revocation and continuity into the shared learner dashboard before opening the public offer. The pilot dashboard should show redemption only when an available CISSP campaign can be claimed. Recheck eligibility atomically on submission. See the handover for release gates.

## 15D.9A — Private email rehearsal

Use the active staging pilot, shared grant and session paths and the existing student record. Supersedes the proposed retired beta deployment in 15D.7. Never restore retired resources. A dedicated verified Access subject and mailbox may rehearse registration, verification and reset only after private enablement. No public signup or billing change.


## 15D.11 — Proposed public learner authentication

Keep the existing pilot dashboard, study engines, entitlement checks and staff tools. Adapt the verified email and generated password journey for a dedicated public learner deployment. Retain private Access on staging and staff. Do not revive retired beta resources. See [the design and release checks](docs/certpath-handover.md#15d11-public-learner-authentication-proposal).

15D.12 should inventory isolated production resources and rehearse migrations with admission closed. 15D.13 should implement the approved identity and mail changes. No infrastructure, provider purchase, public registration, campaign activation or deployment is approved by this proposal.

## 15D.12 — Isolated production rehearsal

Extend the local D1 chain check with empty-state assertions. [Provisioning and recovery checklist](docs/certpath-handover.md#15d12-isolated-production-rehearsal). Production D1 and Worker remain unprovisioned at inventory. Keep public routes, campaigns and billing closed. Recheck the exact chain after identity changes.


## 15D.12B — Production D1 initialized

On 30 December 2026 certpath-pilot was provisioned separately from staging. All 33 migrations were applied and the remote gate passed. See [verification evidence](docs/certpath-handover.md#15d12b-production-d1-evidence). Worker binding, recovery rehearsal and public release remain separate decisions.


## 15D.12C — Closed learner Worker preparation

The proposed pilot build pins the isolated production D1 UUID. Keep the entry closed, upload blocked, workers.dev and previews disabled and routes absent. [Recovery and release checks](docs/certpath-handover.md#15d12c-closed-pilot-build). Public authentication, remote binding and routing require later review.


## 15D.13 — Learner email and recovery

Prepare a separate public issuer with shared generated credentials, verification, account limits and study release on password reset. [Controls, rollback and remaining checks](docs/certpath-handover.md#15d13--public-learner-email-adapter-behind-a-closed-entry). Migration 0034 is proposed only. Keep the deployment guard closed. No remote schema change, public admission, campaign activation or email purchase.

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

### 15D.15C — owner-only rehearsal

Verify 348 eligible sealed questions and 1,392 options in the isolated pilot before enabling practice. FOUNDING100 is limited to 25 places, 30 days to redeem and 30 days of CISSP Standard per claim. One place is reserved for owner testing. No public registration or publication.

## 15D.17 — disabled public entry

Reuse the existing learner verification flow with explicit release, intake and recovery controls. See the handover for parity and rollback checks. No deployment, change to Access or public registration approval. Real mailbox delivery and editorial sign-off remain pending.

## 15D.18 — delivery rehearsal

Workers Paid activated. Verify the existing registration and reset flow with one additional approved mailbox behind owner Access. No public activation or second coupon claim.


## 15D.20 / 15D.21 — unify public and learner entry design

Review candidate based on the deployed pilot practice-order revision, bringing forward only the reviewed ten-question public presentation and its SEO descriptions from the public-site review branch. The live learner email-mode sign-in route now has separate register/sign-in/reset views, shared CertPath brand and stylesheet, visible verification steps, normal-sized consent control, mobile-first form placement and qualified founding-offer copy. Reuse the existing registration, verification, generated-password, reset and sign-in handlers, preflights, Turnstile, CSRF and release switches. No new API, route allowlist, migration, campaign or environment configuration. Public marketing stays closed; enable the public CTA only with separate launch approval and verified campaign status. End-to-end authenticated rehearsal, real delivery, consent/legal policy review, coupon onboarding and targeted deployment remain release gates.

## 15D.22 — launch prerequisite reconciliation

The deployed learner entry allowlist excluded the already-implemented study-plan endpoint, leaving the dashboard with Plan unavailable. Reuse its existing active session, Standard grant, CSRF, scope and revision checks: permit exact GET and POST /api/practice/study-plan only with the existing protected practice feature enabled. No schema or entitlement changes. The future public-mode coupon UI must follow the same entry validation as the existing API, including explicit public release approval and exact registration cap; continue to require active coupon switch and dashboard eligibility. This is a candidate, not public activation. Ordinary timed mock routes remain closed by design at this point; a separate release-gated profile/route rehearsal is mandatory before advertising timed mocks as available. Audit learner navigation for unavailable Full exams, Adaptive Pro and demo destinations. Confirm actual campaign count/expiry, real mail, legal consent and public-site release separately.


## 15D.22B · Learner experience (candidate)
Reuse the shared pilot learner dashboard, practice engine, weekly-plan response, entitlement dates and study-device guard; retired beta remains only a reference. Owner review found redundant prototype links, unavailable mock/full/adaptive navigation, internal exam version labels, and a device-management screen blocking the first study action. Apply a restricted-origin display variant for app.certpath.uk only, keeping staging/full engine routes and historical metadata intact. Show the real Standard expiry, recent practice evidence (not a readiness estimate), completed domain accuracy and unassessed states, prominent next action, account/support and a clearer claim action. Signed Access, application auth, CSRF, entitlements, leases, persistence, staff, mail, coupon terms, route allowlists and database are unchanged. Timed mocks remain unavailable until Phase 15D.23; no public registration or deployment implied. Verify CI, active/empty/expired account states, device claim/transfer, practice resume, mobile widths and no broken links before protected release. Rollback is the prior protected learner revision 373507f39989981c0b62f22b1404cd313b40b7a5. Production-ready layout and real mobile acceptance remain pending.


## 15D.23 · Protected timed mocks and learner account branding (protected pilot verified)
Reuse existing timed mock profile, engine, attempt/result routes, CSRF, lease and readiness dashboard; current CISSP pilot profile has 10 questions/15 minutes with reviewable navigation. Exact Worker route allowlist requires practice plus separate PILOT_MOCKS_ENABLED=true and a valid learner-email rehearsal mode. No mock access in public mode or when absent. Account label resolves only the current authenticated learner's verified password credential, never Cloudflare Access identity; no caching/storage and no query-address lookup. The shared public brand mark and ink/lime accents carry into learner workspace; sign-out moves into account dropdown and active study routes navigate to the dashboard's confirmation via existing guards before revocation. No staff, public site, question content, schema, email, coupons, or payment changes. Verify isolation, existing timed mock engine and account regression in CI, then separately approve protected activation, verify 10-question setup, complete a rehearsal and check result/readiness. No readiness promises or public registration. Rollback to be450c539ed4bba917f15f43d4ce743cde46253c (prior pilot) and remove new flag. Public terms, mail and launch gates remain outstanding.

The signed-in rehearsal passed on protected pilot revision `8205658`. See the [handover](docs/certpath-handover.md#15d23--protected-timed-mocks-and-learner-account-branding-protected-pilot-verified) for the score, restored attempt, and readiness result.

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

## 15D29 - Email readiness

PR #364 merged into the draft acceptance branch. The account operator details were provided privately. Keep them unpublished during this phase. The protected pilot remains restricted to two destinations. Run the independent delivery check described in the handover before any public release. Confirm actual inbox arrival separately from API acceptance and keep public registration closed.

## 15D30 - Controlled free beta preparation

PR #365 merged to the draft acceptance branch. Reuse the shared learner terms audit, email flow and three public notice routes. Version free-beta-v1 covers the free service, 15-day read-only window and 12-calendar-month inactivity policy. Operator details stay outside git. See [controlled release checks](docs/controlled-free-beta.md) for sign-off, closed rehearsal and rollback. Public registration remains closed. No publication, live migration, billing or Access change.

## 15D34 · Controlled learner release

Use the shared learner Worker and existing D1 email issuer, cap, history and Standard grants on beta.certpath.uk. Keep app.certpath.uk behind owner Access with its own two recipients. The legacy beta database stays separate. Verify public origin isolation, signup and recovery, 25-account contention, campaign expiry, hourly cleanup and disabled billing. Stage with registration off. Pause intake on any failure. Preserve sign-in and review access during a pause.

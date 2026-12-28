# CertPath Constitution

Version 1.1 · 28 December 2026 · Owner direction

**The existing CertPath pilot is the foundation of the full production product.** Improve it in place. Beta is a release stage of that product. A feature built for beta must have a home in the shared application and a path to production.

## 1. What we are building

CertPath helps learners identify gaps, practise with useful explanations, track improvement and prepare for certification. Start with CISSP. The finished product has three connected experiences.

| Experience | What must carry forward |
| --- | --- |
| Public website | Accessible discovery, interactive examples, accurate plan comparisons, support, privacy and a clear route to registration when open. |
| Learner application | One account and continuous history across memberships. Preserve the pilot dashboard, practice, mock and adaptive engines. Integrate study planning, diagnostics, confidence, revision and progress into that journey. |
| Staff console | One operational workspace for authorised staff. Preserve student support, question editing, examination configuration, commerce, reporting, audit and staff management. |

A learner upgrading should keep their progress. A staff member should be able to investigate that learner's access and study history through authorised tools. A visitor should see only promises the released product can fulfil.

## 2. Build on the pilot

1. **Inspect before building.** Trace the pilot screen, API, data model, permissions and tests. Check the latest development branches and deployed configuration. A missing beta link may indicate a disabled route or empty catalogue.
2. **Choose the smallest justified change.** Reuse working functionality. Adapt it to a different environment. Enhance it for a missing requirement. Build a new component only when the gap is documented and existing components cannot reasonably meet it.
3. **Keep one implementation of each shared rule.** Reuse common services for identity mapping, entitlements, scoring, attempt history, question revisions and staff permissions. Separate clients or Workers may call them. Avoid a second learner dashboard, admin console or examination engine just for a release stage.
4. **Bring useful beta work back.** Preserve improvements already developed. When two implementations overlap, compare behaviour and tests, name the shared destination, and migrate incrementally. Keep an existing path until its replacement passes parity, data preservation and rollback checks.
5. **Preserve product capability, not pilot shortcuts.** Temporary tester gates, fixtures, demo identities and sandbox providers are environment concerns. Do not carry them into production as product requirements.

For example, when the beta question bank is empty, check the exam version, taxonomy, permissions and feature configuration before changing the pilot editor. Keep free samples and protected Standard content distinct where their access and publication rules differ.

## 3. Release one product safely

- Promote reviewed versions of the shared codebase through development, staging, beta and production. Record the exact revisions and configuration differences. Separate deployment targets are expected.
- Isolate credentials, databases, identities, test records, payment providers and privileged sessions by environment. Never promote a staging database wholesale. Transfer only authorised, reviewed content using versioned, auditable procedures.
- Enable functions through explicit release settings, server-side entitlements and staff permissions. Preserve the protected staff host, Access, applicable network restrictions, fresh MFA and the Global Admin and exam-scoped Manager roles. Hiding navigation is insufficient.
- Protect saved answers, attempts, scores, active subscriptions and historical revisions. Rehearse migrations and recovery with isolated data. Keep private routes non-indexable and sensitive content out of public assets, logs and Git.
- Keep editorial approval, publication, deployment, public registration and live charging separate. This document authorises none of those actions. An automated test result alone cannot establish launch readiness.

## 4. Decision record for every product change

Put the following evidence in the issue, pull request or linked handover. Keep it brief for small changes.

| Question | Required evidence |
| --- | --- |
| What outcome improves? | Learner, visitor or staff need and the acceptance test. |
| What already exists? | Pilot and beta paths inspected, including relevant data and access constraints. |
| What is the decision? | Reuse, adapt, enhance or build new. Explain any duplication, its owner and removal condition. |
| What must survive? | Affected journeys, permissions, historical data and regression checks. |
| How will it ship? | Target environment, switches, migration dependencies, rollback and any outstanding approvals. |
| What is proven? | Distinguish implemented, tested, deployed and verified in the target environment. Record failures and unknowns. |

Run `npm run verify` before handoff. Exercise the affected journey in an authorised environment before declaring it live. Update the [master plan](CERTPATH_BETA_MASTER_PLAN.md) and [handover](docs/certpath-handover.md) when decisions or release evidence change.

## 5. Keeping the goal stable

This constitution governs product direction and reuse. The [product design](docs/product-design.md) governs detailed membership and product rules. The [build plan](docs/build-plan.md) and master plan organise delivery. Earlier phase notes remain historical evidence. If a roadmap appears to require a separate beta product, correct the roadmap.

A replacement of the pilot foundation, a permanent parallel product or a change to this constitution requires explicit owner agreement. Record the reason, alternatives, affected journeys and migration plan. Date and version amendments here. A new chat, phase number or deployment environment does not reset these decisions.

### Amendment history

- **1.0 · 26 December 2026** — Established the existing pilot as the production foundation and adopted reuse-first delivery across all three experiences.

- **1.1 · 28 December 2026** - Owner approved dedicated identity-based staff access on learner-auth-staging because dynamic addresses can lock out authorised administrators. Keep the existing IP check until a separate named-email Access policy covers admin pages, data and APIs. Require its signed application token, staff credentials, fresh TOTP and role checks. Shared learner Access alone is insufficient. Verify allowed and denied journeys before retiring the IP setting. Restore IP mode if verification fails. Other environments and learner access remain unchanged.

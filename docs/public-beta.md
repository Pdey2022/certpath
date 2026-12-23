# CISSP public beta — Phase 11A

Registration remains closed. No production learner resources are provisioned by this change.

| Surface | Boundary |
| --- | --- |
| certpath.uk and www | Public catalogue only. Static assets and reviewed read routes. No account writes or database. |
| Staging | Keep Cloudflare Access, test identities, staging D1 and sandbox payments isolated. Never import test accounts into beta. |
| Proposed app.certpath.uk | Separate learner Worker, production-only D1, host-only sessions, dedicated email credentials and callback URLs. No staging service binding or Stripe credentials. |
| Staff | Keep behind Access and staff MFA. Provision a separate approved production staff surface before supporting real accounts. |

## Before opening

1. Obtain owner approval for production resources and DNS. Validate unique database IDs against all existing targets, separate secrets and migrations, restore a backup into an isolated test environment and record the result.
2. Require verified email and rate limits. Gate registration and redemption separately on the server, default closed on missing or invalid settings. Restrict the offer to CISSP Standard and enforce the initial 25 places atomically. Test simultaneous claims for the last place and repeated requests.
3. Verify consent, privacy, deletion, support, monitoring and original question quality. Test the full journey with synthetic identities including expiry and continued free access. No card or automatic renewal.
4. Require explicit launch approval. Open the learner gates before publishing a campaign link. Keep the marketing Worker independent of the learner database.

## Pause and recovery

Close both intake gates on errors or abuse, remove campaign links and confirm new registrations and claims fail while existing grants remain valid. For a suspected data incident isolate the affected service and preserve audit records. Roll back to a verified schema-compatible deployment and repeat smoke tests before reopening. Record the commit, operator, outcomes and remaining capacity.

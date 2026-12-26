# CISSP reviewer guide · 13H

**Hold all 35.** No human sign-off, saved revision or publishing authority. Compare only after completing the blind worksheet. [Exact source](../apps/api/src/beta-candidates.ts) at 05ab5a3, blob 54153f9abd3c37daffc2cda38b79e07cdf6d2e88. Letters are for this worksheet only. Compare the answer text when using the console. Reference codes are verification leads. Record the exact supporting section independently.

## P01 · D1 · BC

**A. A business impact analysis**

Business impact analysis compares harm over time and identifies dependencies. A supplier review assesses a third party. An exercise tests the proposed sequence. Threat likelihood estimates how often disruption may occur, not which service can wait.

Reviewer check — BIA compares time-dependent harm. A simulation validates a sequence already chosen.

## P02 · D1 · Risk

**A. The assigned risk owner**

The assigned risk owner can accept exposure within delegated limits and record the decision. A project lead controls delivery, and an operator implements safeguards. An assessor provides independent evidence. None of those duties alone confers acceptance authority.

Reviewer check — Delegation now distinguishes accountability from delivery. Test whether the stem gives the role away.

## P03 · D2 · DM

**C. Check whether district totals suffice**

District totals may answer the question without disclosing individual records. Encryption protects the transfer and retention limits storage time. Replacing names still leaves detailed records that may identify individuals.

Reviewer check — District totals address demand with less disclosure. Pseudonyms retain unnecessary detail.

## P04 · D2 · AC-16

**C. The business data owner**

The owner assesses the harm if margins are disclosed and assigns the classification. The custodian applies handling rules, the engineer operates the platform and the auditor checks compliance. Combining inputs can reveal information absent from either alone.

Reviewer check — Classification depends on combined commercial harm. The custodian implements the decision.

## P05 · D5 · AC-5

**D. Require a second approver for release**

A second approver must act before money leaves the organisation. Alerts and session records support investigation after release. Quarterly reviews may identify excess access but leave the conflict in place between reviews.

Reviewer check — An independent release approval breaks the transaction path. Alerts arrive too late.

## P06 · D5 · AC-2

**B. Reconcile access with the new role**

Reconciliation removes obsolete payroll rights while preserving approved shared access. Adding a package can accumulate privileges. Annual review leaves a gap. A second factor verifies identity without narrowing permissions.

Reviewer check — Reconcile current duties and old grants. Adding a role can retain payroll rights.

## P07 · D5 · ABAC

**B. Evaluate attributes at access time**

An attribute policy combines subject, resource and device conditions as they change. Job roles alone miss the care relationship. Creator discretion cannot consistently enforce central rules. Clearance comparisons alone omit device compliance.

Reviewer check — Care assignment and device state change per request. Clearance alone misses both.

## P08 · D5 · MFA

**C. Hardware token and PIN**

A hardware token demonstrates possession and the PIN demonstrates knowledge. A fingerprint and iris scan are both biometric evidence. A passphrase and PIN are both knowledge. A smart card and a second token are both possession.

Reviewer check — Possession-only hardware and independent PIN remove the multifunction-token ambiguity.

## P09 · D5 · AC-3

**C. Access authorisation**

Authorisation evaluates the requested export against permissions. Authentication established who signed in. Proofing established identity during registration. Provisioning assigned account rights earlier, without deciding this particular request.

Reviewer check — Export is a resource-specific authorisation decision. Provisioning occurs earlier.

## P10 · D1 · BC

**B. Recovery point objective**

The recovery point objective limits how far back recovered data may go. The recovery time objective sets a restoration deadline. Maximum tolerable downtime is the outer business limit on disruption. Mean repair time is an average, not a data loss target.

Reviewer check — The 15 minutes describes tolerable data loss. Restoration duration is separate.

## P11 · D1 · BC

**B. Recovery time objective**

The recovery time objective is four hours. Maximum tolerable downtime is six hours here, including the buffer. The recovery point objective concerns data loss. Mean repair time describes past performance rather than the required deadline.

Reviewer check — Four hours is the recovery target. The outer limit is six hours. Keep the time buffer.

## P12 · D7 · CP-10

**C. A tested restore with reconciled records**

Restoring and reconciling records tests whether the upgraded application can use the data. Checksums detect changes to stored bytes. Logs show job completion. An off-site copy reduces location risk but may replicate the same incompatibility.

Reviewer check — Reconciliation after restore tests format usability. Checksums alone cannot.

## P13 · D3 · CP-2

**D. A shared point of failure**

Failure of the distribution unit stops both servers. Storage throughput affects capacity, uneven distribution affects utilisation and replication conflicts affect consistency. None explains simultaneous loss of power.

Reviewer check — One power unit defeats duplicate servers. No evidence supports replication failure.

## P14 · D4 · SC-7

**D. Enforce a deny rule at the segment boundary**

A boundary rule blocks the unwanted flow. Different address ranges alone remain routable. Encryption protects traffic content but still allows connection attempts. Flow records reveal activity without stopping it.

Reviewer check — Filtering changes reachability. Separate routed addresses alone do not. Add a stateful return-traffic distractor in a harder version.

## P15 · D1 · SI-7

**C. Integrity**

Integrity is lost when a value is altered without authority. The facts show no additional disclosure or loss of availability. The audit trail still supports accountability by identifying the editor.

Reviewer check — The altered value tests integrity directly. Accountability is preserved. Consider an architecture-specific replacement later.

## P16 · D3 · CP-10

**A. Test switchover to a standby**

A tested standby can serve bookings while the primary is offline. A snapshot supports rollback and frequent backups reduce data loss. Quiet hours reduce the number affected but still permit interruption.

Reviewer check — A tested standby supports maintenance. Snapshots support rollback. For zero interruption specify seamless failover.

## P17 · D7 · AU-8

**B. Synchronise clocks to a trusted source**

Synchronisation limits future drift. Precision and time zone conversion cannot correct clock error. Network delays can reorder arrivals. Preserve original records and corroborate clock offsets before inferring the order of past events.

Reviewer check — Synchronisation addresses future drift. Arrival order is unreliable and existing offsets require corroboration.

## P18 · D7 · IR

**C. The chain of custody log**

A custody log records possession, transfers and times. A checksum supports integrity of the image. An incident timeline describes events without necessarily documenting possession. A retention policy specifies how long to keep evidence.

Reviewer check — Custody records demonstrate transfers. An image hash addresses integrity alone.

## P19 · D7 · BC

**C. A tabletop exercise**

A tabletop exercise lets leaders discuss a scenario and resolve authority gaps together. A parallel test runs recovery systems. Full interruption disrupts live services. Individual checklists miss the interaction between decision makers.

Reviewer check — A discussion exercises authority without moving workloads. A parallel test actually runs systems.

## P20 · D7 · IR

**C. Run a review and assign corrective actions**

A review can identify the cause, assign owners and deadlines, and schedule verification. Escalating one case, reminding staff or reporting more often may help communication without addressing why escalation repeatedly failed.

Reviewer check — Corrective review addresses repeated failure. A reminder assumes the cause is known.

## P21 · D8 · SSDF

**A. Design threat modelling**

Threat modelling uses data flows and trust boundaries to identify abuse cases before implementation. Coding standards guide implementation, a test plan schedules validation and logging requirements support detection. None focuses as directly on how the partner boundary could be abused.

Reviewer check — Boundary abuse is best assessed through threat modelling. Test planning alone is less direct. Consider replacing “schedules validation” with “defines how to validate”.

## P22 · D8 · SSDF

**B. Review by another developer**

Another developer can challenge the assumption against business rules. A checklist still relies on the author. Repeating the same tests reproduces the same blind spot. Version history shows what changed without assessing whether the decision was sound.

Reviewer check — Peer review supplies independent judgement. Rerunning author tests repeats the assumption.

## P23 · D6 · SA-11

**C. Automated regression testing**

A regression test keeps the failure case in future release checks. One-time verification confirms only the immediate fix. Acceptance testing assesses business suitability and performance testing measures behaviour under load. Neither guarantees repeated coverage of this defect.

Reviewer check — Recurring regression coverage differs from one-time confirmation. The explanation correctly separates both.

## P24 · D7 · CM-2

**A. A secure configuration baseline**

A baseline defines the intended settings for deployment and comparison. A device register tracks equipment. Vulnerability reports describe weaknesses at a point in time. Exceptions document permitted departures and need a baseline to depart from.

Reviewer check — A baseline defines expected settings. Exceptions alone cannot establish drift.

## P25 · D1 · Risk

**B. £7,000 net saving**

Subtract the £5,000 annual cost from £12,000 of avoided losses to get £7,000. The £1,000 is unused budget. £12,000 ignores the cost. £17,000 adds the cost instead of deducting it. The estimate is not a guaranteed return.

Reviewer check — £12,000 less £5,000 equals £7,000. The £1,000 budget remainder is a plausible distractor.

## M01 · D6 · AC-2

**B. Leavers with all accounts disabled on time**

Divide the number of leavers with evidence that every account was disabled on time by all June leavers. An account-level rate can hide a missed account. A primary login excludes secondary access. Ticket closure alone does not demonstrate disablement.

Reviewer check — Count leavers meeting every deadline. A per-account rate can mask one missed account.

## M02 · D1 · BC

**D. A timed joint test showing orders resumed**

A joint test measures the actual handover and end-to-end service recovery. An approved procedure shows intent. Credits allocate financial consequences. A backup schedule audit does not demonstrate that ordering can resume in three hours.

Reviewer check — Timed end-to-end evidence beats a contract promise. A supplier backup audit misses business resumption.

## M03 · D2 · Media

**D. Validated sanitisation results for each drive**

Match each drive to evidence that an approved sanitisation method succeeded for that medium and classification. Transfer receipts and retirement records track custody or status. Ordinary file deletion may leave recoverable data.

Reviewer check — Validated results must cover every medium. Custody or ordinary deletion cannot prove sanitisation.

## M04 · D5 · AC-6

**B. An expiring restart right on that service**

An expiring service-specific permission limits both scope and duration. Host administration allows unrelated changes. Standing permission outlasts the task. Estate-wide read access exposes unnecessary information and cannot restart the service.

Reviewer check — Only the expiring service right limits scope and duration. Temporary host admin is excessive.

## M05 · D3 · SC-24

**D. Deny requests until a grant can be verified**

A fail-secure design denies requests lacking a valid grant. Device authentication does not authorise this operation. An expired grant has no remaining validity. Logging read access cannot prevent unauthorised disclosure.

Reviewer check — With no valid grant, deny by default. Logging or prior grants cannot authorise the request.

## M06 · D7 · CP-9

**B. A tested copy outside the flood zone**

A tested copy beyond the shared hazard can be restored after the flood. Another room or rack can still be flooded. More frequent snapshots improve recovery points only if the underlying array survives. Geographic distance matters insofar as it separates the actual risks.

Reviewer check — A tested copy beyond the hazard separates failure domains. Nearby storage shares the exposure.

## M07 · D4 · FW

**D. Allow outbound HTTPS and stateful replies**

Track connections initiated by the branch to the specified server and admit only matching return traffic. Symmetric service rules expose an unnecessary direction. A source port or an ACK flag alone does not establish that a packet belongs to an authorised session.

Reviewer check — Stateful responses must match the branch-initiated flow. Confirm wording limits outbound traffic to the named server.

## M08 · D1 · Risk

**D. Expiry unless the owner obtains reapproval**

Expiry ends authorisation unless the owner obtains fresh approval. A report, reminder or inventory can aid oversight but cannot enforce the end date. The owner must restore compliance or obtain renewal before expiry. Expiry alone does not encrypt the archive.

Reviewer check — Expiry ends permission. A reminder cannot enforce closure or restore encryption.

## M09 · D8 · SA-11

**C. Dynamic application testing**

Dynamic testing sends requests to the running application and examines responses. Static analysis examines code without running it. Composition analysis identifies dependencies. Design review examines intended behaviour rather than observed responses.

Reviewer check — Runtime input handling requires dynamic execution. Source inspection alone cannot demonstrate behaviour.

## M10 · D6 · CA-2

**A. Independent retesting of recent transfers**

Independent retesting checks actual entitlements against new duties across a fresh sample. A plan shows intent, a procedure describes the design and a ticket records implementation. None demonstrates that obsolete permissions were removed in practice.

Reviewer check — Retesting actual permissions establishes operating effectiveness. A ticket demonstrates process activity only.

## Reference index

- [ISC2 objectives](https://www.isc2.org/certifications/cissp/cissp-certification-exam-outline) for editorial domain tags. P15 is D1 here, while the legacy practice map uses D3. Resolve the primary tag before interpreting analytics. M05 and M07 are now D3 and D4 respectively.
- Control identifiers refer to [NIST SP 800-53 Rev 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final). DM refers to data minimisation under SI-12(1). Confirm relevance against the exact scenario.
- [BC · Contingency planning](https://csrc.nist.gov/pubs/sp/800/34/r1/upd1/final), [Risk · Risk assessment](https://csrc.nist.gov/pubs/sp/800/30/r1/final), [IR · Incident response](https://csrc.nist.gov/pubs/sp/800/61/r3/final).
- [ABAC · Attributes](https://csrc.nist.gov/pubs/sp/800/162/upd2/final), [MFA · Authentication](https://pages.nist.gov/800-63-4/sp800-63b.html), [SSDF · Development practices](https://csrc.nist.gov/pubs/sp/800/218/final).
- [Media · Sanitisation](https://csrc.nist.gov/pubs/sp/800/88/r2/final), [FW · Firewall policy](https://csrc.nist.gov/pubs/sp/800/41/r1/final).

## Decision record

Record reviewer identity and date in the private review system, linked to this blob. Keep personal data out of Git. Record accept, revise or reject only after verifying the key, explanation, distractors, domain and learner reflection. Reopen any changed item. An editorial decision does not authorise a live write.

| ID | Blind choice | Nearest alternative | Source section | Decision | Required edits |
|---|---|---|---|---|---|
| P01 | | | | Pending | |
| P02 | | | | Pending | |
| P03 | | | | Pending | |
| P04 | | | | Pending | |
| P05 | | | | Pending | |
| P06 | | | | Pending | |
| P07 | | | | Pending | |
| P08 | | | | Pending | |
| P09 | | | | Pending | |
| P10 | | | | Pending | |
| P11 | | | | Pending | |
| P12 | | | | Pending | |
| P13 | | | | Pending | |
| P14 | | | | Pending | |
| P15 | | | | Pending | |
| P16 | | | | Pending | |
| P17 | | | | Pending | |
| P18 | | | | Pending | |
| P19 | | | | Pending | |
| P20 | | | | Pending | |
| P21 | | | | Pending | |
| P22 | | | | Pending | |
| P23 | | | | Pending | |
| P24 | | | | Pending | |
| P25 | | | | Pending | |
| M01 | | | | Pending | |
| M02 | | | | Pending | |
| M03 | | | | Pending | |
| M04 | | | | Pending | |
| M05 | | | | Pending | |
| M06 | | | | Pending | |
| M07 | | | | Pending | |
| M08 | | | | Pending | |
| M09 | | | | Pending | |
| M10 | | | | Pending | |

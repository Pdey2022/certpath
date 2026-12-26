# Phase 13F · CISSP free bank editorial review

26 December 2026 · Staff build fe1bf32072a728fbdf669e492c4a8d4a5d4cd2a0

**30 retain, 5 revise, 0 approved for publication.** I read the stems and options separately before comparing my choices with the keys and explanations. All 35 matched. This is an AI editorial pass with prior project context. Independent human validation remains outstanding. No learner performance data was used. Letters refer to source order only. Preserve shuffling, positions and historical answer semantics.

## Five changes before review

- **P02** Replace the final question with “Policy gives acceptance authority to the owner named in the risk register for exposures within tolerance. Which role must record the decision?” Replace option A with “The person accountable for managing this risk”. Keep the explanation about delegated limits. For a harder item, test escalation above a stated limit.
- **P08** Add “The smart card and hardware token each prove possession only. The gateway verifies any PIN separately.” This avoids assumptions about a multi-factor device. Keep the factor-counting prompt.
- **P17** Ask “Which improvement makes timestamps comparable for future investigations?” End the explanation with “Synchronisation limits future drift. For existing evidence, preserve the originals and corroborate recorded offsets before inferring order.” Ask about future event ordering in the reflection prompt.
- **M01** Start with “An auditor examines every employee departure in June, including every associated account.” Count a leaver only when every account was disabled by the deadline. A missing record cannot demonstrate compliance.
- **M08** Change A to “Automatic expiry unless the owner obtains fresh approval”. Explain that a scheduled review sets a reminder, while expiry ends the authorisation unless explicitly renewed. Ask what happens if nobody acts. Avoid implying the data becomes encrypted automatically.

## Coverage

Editorial primary domain by tested decision. These annotations do not change application analytics. P15 tests integrity (1.2), M05 tests drift detection (7.3), M06 tests recovery (7.10) and M08 tests risk governance (1.9). Reasonable secondary tags exist.

| Domain | Practice | Mock | Combined | ISC2 weight |
|---|---:|---:|---:|---:|
| 1 Risk | 6 | 3 | 9 | 16% |
| 2 Assets | 2 | 0 | 2 | 10% |
| 3 Architecture | 2 | 0 | 2 | 13% |
| 4 Networks | 1 | 0 | 1 | 13% |
| 5 IAM | 5 | 1 | 6 | 13% |
| 6 Assessment | 1 | 2 | 3 | 12% |
| 7 Operations | 6 | 3 | 9 | 13% |
| 8 Software | 2 | 1 | 3 | 10% |

Keep the mock introductory. It cannot support exam readiness claims. In a separate version replace M03, M05 and M07 with an asset disposal decision, an architecture trust-boundary decision and a network segmentation scenario respectively. This covers all eight domains without implying exam weighting. Recheck reflection prompts, keys and analytics before use. Do not overwrite historical attempts.

## Item decisions

Retain means suitable for human review. Each note contrasts the key with an alternative or flags a limitation. Reflection prompts align with the intended concepts, subject to the changes above.

| Item | Key | Domain | Decision | Review note |
|---|---|---|---|---|
| P01 | B | 1 | Retain | BIA compares time-dependent harm. A simulation validates a sequence already chosen. |
| P02 | A | 1 | Revise | Tolerance alone does not establish authority. A project lead could also hold delegated authority. Specify the policy below. |
| P03 | C | 2 | Retain | District totals address demand with less disclosure. Pseudonyms retain unnecessary detail. |
| P04 | D | 2 | Retain | Classification depends on combined commercial harm. The custodian implements the decision. |
| P05 | B | 5 | Retain | An independent release approval breaks the transaction path. Alerts arrive too late. |
| P06 | A | 5 | Retain | Reconcile current duties and old grants. Adding a role can retain payroll rights. |
| P07 | C | 5 | Retain | Care assignment and device state change per request. Clearance alone misses both. |
| P08 | D | 5 | Revise | The key assumes possession-only hardware. A token can itself require activation. Clarify the authenticators below. |
| P09 | B | 5 | Retain | Export is a resource-specific authorisation decision. Provisioning occurs earlier. |
| P10 | A | 1 | Retain | The 15 minutes describes tolerable data loss. Restoration duration is separate. |
| P11 | C | 1 | Retain | Four hours is the recovery target. The outer limit is six hours. Keep the time buffer. |
| P12 | D | 7 | Retain | Reconciliation after restore tests format usability. Checksums alone cannot. |
| P13 | A | 3 | Retain | One power unit defeats duplicate servers. No evidence supports replication failure. |
| P14 | B | 4 | Retain | Filtering changes reachability. Separate routed addresses alone do not. Add a stateful return-traffic distractor in a harder version. |
| P15 | C | 1 | Retain | The altered value tests integrity directly. Accountability is preserved. Consider an architecture-specific replacement later. |
| P16 | D | 3 | Retain | A tested standby supports maintenance. Snapshots support rollback. For zero interruption specify seamless failover. |
| P17 | A | 7 | Revise | The proposed fix is prospective. Distinguish future prevention from reconstructing past event order. |
| P18 | B | 7 | Retain | Custody records demonstrate transfers. An image hash addresses integrity alone. |
| P19 | C | 7 | Retain | A discussion exercises authority without moving workloads. A parallel test actually runs systems. |
| P20 | D | 7 | Retain | Assigned corrective actions address repeated delays. Archiving alone cannot. Replace the implausible notification distractor in a harder set. |
| P21 | A | 8 | Retain | Threat modelling works on design flows. The other activities require artefacts absent here. Use another design activity as a stronger distractor later. |
| P22 | B | 8 | Retain | Peer review supplies independent judgement. Rerunning author tests repeats the assumption. |
| P23 | C | 6 | Retain | Recurring regression coverage differs from one-time confirmation. The explanation correctly separates both. |
| P24 | D | 7 | Retain | A baseline defines expected settings. Exceptions alone cannot establish drift. |
| P25 | A | 1 | Retain | £12,000 less £5,000 equals £7,000. The £1,000 budget remainder is a plausible distractor. |
| M01 | C | 6 | Revise | The proposed denominator is a census. The opening wording also suggests sampling. Remove that ambiguity. |
| M02 | B | 1 | Retain | Timed end-to-end evidence beats a contract promise. A supplier backup audit misses business resumption. |
| M03 | D | 1 | Retain | A risk owner can decide or escalate. Register custody does not confer authority. Overlaps P02. |
| M04 | A | 5 | Retain | Only the expiring service right limits scope and duration. Temporary host admin is excessive. |
| M05 | B | 7 | Retain | Detecting drift tests configuration monitoring. The router is incidental. Restore is corrective. |
| M06 | C | 7 | Retain | A tested copy beyond the hazard separates failure domains. Nearby storage shares the exposure. |
| M07 | D | 7 | Retain | Restoration depends on upstream services. Reboot speed alone cannot determine order. Overlaps P01. |
| M08 | A | 1 | Revise | Review scheduling alone cannot prevent silent continuation. Require explicit expiry and renewal. Archive encryption is context. |
| M09 | B | 8 | Retain | Runtime input handling requires dynamic execution. Source inspection alone cannot demonstrate behaviour. |
| M10 | C | 6 | Retain | Retesting actual permissions establishes operating effectiveness. A ticket demonstrates process activity only. |

## Reference points for human verification

- [ISC2 exam outline](https://www.isc2.org/certifications/cissp/cissp-certification-exam-outline) for domains, objectives and weights.
- [NIST SP 800-34 Rev. 1](https://csrc.nist.gov/pubs/sp/800/34/r1/upd1/final) for impact analysis and contingency planning.
- [NIST SP 800-53 Rev. 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final) for access, audit timestamps, configuration, recovery and assessment controls.
- [NIST SP 800-162](https://csrc.nist.gov/pubs/sp/800/162/upd2/final) for P07 and [SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) for P08.

Before publication have a second reviewer answer without the key, record a supporting reference per item, challenge the closest distractor and sign off the exact revision. Rehearse the revised bank in isolation. Live draft writes and publication still require separate decisions.

# Phase 11G — CISSP beta question quality

Apply db/beta/0005_quality.sql on the isolated beta database after 0004. This migrates the 35 original V1 sample items as drafts. Only enable BETA_QUALITY_ADMIN=true on the approved Access and MFA protected staff Worker connected to that database. Staging and the public catalogue remain separate.

Under Question quality, a Global Admin or Manager assigned to CISSP checks each stem, alternatives, key and explanation. Mark reviewed, then publish. Decisions record the staff actor, revision and time. Review and publication may use the same authorised account. Do not open intake until all 35 positions have published revisions. Withdrawing blocks new answers at that position. Create a corrected draft in the same domain, review it and publish it. Prior attempts keep their original text and scores. Corrections do not automatically rescore attempts.

Learners can flag each answered sample once, after feedback becomes available. Categories avoid collecting free-text personal information. Investigate and confirm or dismiss each report. Confirmation records the finding. Withdraw separately when content must be blocked. The queue shows up to 100 reports, prioritising unresolved cases. Learner identifiers are excluded.

Counts use one answer per learner and position, grouped by revision and original option index. At 20 or more responses, below 40% correct is labelled challenging, 85% or more easier. Unselected incorrect alternatives are flagged for review. These provisional heuristics do not establish exam difficulty. Test staff scoping, stale submissions and learner review in an isolated deployment before launch. This workflow covers beta samples only. The existing protected bank and marketing demo are separate.

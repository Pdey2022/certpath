# CISSP private pilot editorial audit · 31 December 2026

**Hold public release.** Read-only review of the current private pilot, not the separate 115-item draft workbook. No item approved, changed or removed. The owner declaration applies to the numbered originals. Preserve revision history and obtain approval on replacement revisions.

## Scope and reproduction

Join published exam_version_questions to questions, question_revisions, question_revision_seals, domains, topics and answer_options by their corresponding IDs. Order by numeric question suffix and option order. Group by suffix. Exclude learner data. This is a snapshot, so rerun after revisions. Never export raw bank text into Git.

348 questions, 1,392 options, exactly one keyed option per item. All explanations nonempty. Normalising to lowercase alphanumerics with collapsed whitespace found zero exact duplicate stems and four different options per item. Key positions numbered 1–4 occurred 87 / 87 / 92 / 82 times. In 75 items the keyed option was uniquely longest. This alone does not justify rejection. All 348 carry the same uncalibrated medium label.

## Feedback gate

For each incorrect option remove the first literal occurrence of its text from its explanation and trim whitespace. Compare the three resulting strings within the item. **335 items have three identical residual strings.** All 1,005 corresponding explanations use the same generic introductory formula. This measures repeated reasoning within an item, not identical feedback across the entire bank. 81 items also have a sentence break before the generic predicate.

The affected set is the entire sealed pilot snapshot except these 13 suffixes: 13, 20, 66, 80, 101, 147, 166, 173, 235, 266, 358, 383, 429. Those 13 still need subject review. Prioritise them for a small practice-only preview. A correct explanation must identify the deciding fact, each distractor must explain a distinct misconception, and feedback must survive option shuffling.

## Targeted review notes

Selected examples only. These are proposed decisions for the editor. No complete independent answer-key validation has been performed.

| Suffix | Finding and proposed action |
|---|---|
| 48 | Keyed feedback is a placeholder. Retag D8. Explain that runtime instrumentation can react inside the running application. Contrast scanning for weaknesses, substituting sensitive values and exchanging identity assertions. |
| 361 | Same placeholder. A stretched network alone does not identify a cause. Add observed broadcast saturation and evidence ruling out a loop, or ask about failure-domain scope instead. Re-key after rewriting. |
| 3, 61 | Shared role-management theme. Keep 3 as model selection. Reframe 61 around reducing repeated per-user permission changes and retag D5. Explain why least privilege also requires role design and review. |
| 4 | Specify a cross-border case with different legal authorities. Avoid implying a universal primary cause. |
| 13, 96, 443 | Distinguish operational change control from sponsorship. Give 13 an explicit pre-release acceptance objective. Define the role framework for 96. For 443 ask where a risk is recorded, separating that from how it is identified. |
| 31, 384 | Review under D3 rather than D1. For 384 specify isolated data keys and distinguish wrapping from encrypting the data. |
| 38, 110 | Highest lexical match, different objectives. Preserve the distinction between selecting controls and funding them. Clarify the competing risk-based alternatives in 38. |
| 151, 239, 285, 302, 353 | Distinguish port admission, authentication, media protection, segmentation and signalling. Specify certificate assumptions in 239, the media stream in 285, and the isolation objective in 302. Retag 353 from D2 to D4 and specify authenticated signalling. |
| 363, 422 | Only identical unordered normalised choice set. Both key the same ethical duty. Keep one conflict scenario and rewrite the other around a different duty. Specify disclosure and conflicts explicitly. |
| 455 | Hold. Training alone does not demonstrate enforcement. Choose an awareness objective or supply an enforceable policy option and revise the key. |

Similarity screen compared 60,378 stem pairs using Dice overlap on unique normalised words longer than three characters, excluding which, following, most, best, should, would, security and organization. Retained pairs with at least three shared terms. Semantic duplicates can remain.

## Coverage

Compare with the [ISC2 outline](https://www.isc2.org/certifications/cissp/cissp-certification-exam-outline). These are reference weights for assessment design, not a required distribution for a practice library.

| Domain | Current count | Share | Reference |
|---|---:|---:|---:|
| D1 |154|44.3%|16%|
| D2 |41|11.8%|10%|
| D3 |17|4.9%|13%|
| D4 |57|16.4%|13%|
| D5 |16|4.6%|13%|
| D6 |26|7.5%|12%|
| D7 |13|3.7%|13%|
| D8 |24|6.9%|10%|

24 topics, 139 general tags and 144 items in D1 risk management. Retag by learning objective before commissioning new content. At the current labels a single 100-item weighted form would exhaust all 13 D7 items. Two disjoint forms would lack 13 D7, 10 D5 and 9 D3 items even before editorial exclusions.

## Next review

Blind-answer each item before revealing the key. Record revision ID, rationale, supporting reference, topic, ambiguity, proposed edits and reviewer decision. Independently check revised keys and distractors before publication. Recalculate coverage after retagging. Keep the pilot private pending explicit release approval.

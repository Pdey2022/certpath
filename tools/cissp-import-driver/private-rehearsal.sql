-- Read-only inventory. Exclude 115 priority records and 21 source gaps from docs/phase-13h1-bank-validation.md.
-- Expected 348 candidates in eight domains. No learner records, raw content or publication.
WITH eligible AS (
 SELECT q.question_key,r.domain_id,r.topic_id,r.exam_version_id
 FROM exam_version_questions p JOIN questions q ON q.id=p.question_id
 JOIN question_revisions r ON r.id=p.question_revision_id AND r.question_id=q.id
 JOIN question_revision_seals s ON s.question_revision_id=r.id
 JOIN certifications c ON c.id=q.certification_id
 WHERE c.slug='cissp' AND p.publication_state='published'
 AND q.question_key='cissp-'||CAST(CAST(substr(q.question_key,7) AS INTEGER) AS TEXT)
 AND CAST(substr(q.question_key,7) AS INTEGER) BETWEEN 1 AND 484
 AND CAST(substr(q.question_key,7) AS INTEGER) NOT IN (1,2,9,14,15,16,17,18,23,25,28,32,33,35,37,44,45,49,50,51,58,59,87,88,90,92,97,98,99,100,105,111,120,124,125,127,129,130,132,139,141,142,143,152,154,161,165,168,170,172,177,180,182,184,187,193,194,195,197,198,199,207,215,218,219,222,229,242,245,247,249,251,254,257,261,262,264,267,270,271,273,276,280,282,284,286,288,289,292,293,301,304,307,315,318,319,320,325,328,331,335,337,340,346,349,356,362,366,371,378,379,386,392,393,406,407,413,414,416,417,424,425,427,428,434,438,442,450,454,458,460,463,465,468,474,483)
 AND NOT EXISTS (SELECT 1 FROM question_revisions other WHERE other.question_id=q.id AND other.id<>r.id)
 AND EXISTS (SELECT 1 FROM answer_options a WHERE a.question_revision_id=r.id GROUP BY a.question_revision_id HAVING count(*)=4 AND sum(a.is_correct)=1)
)
SELECT count(*) AS candidates,count(DISTINCT question_key) AS unique_keys,count(DISTINCT domain_id) AS domains,count(DISTINCT topic_id) AS topics,count(DISTINCT exam_version_id) AS versions FROM eligible;

// Temporary holds are shorter than the audit retention window. Check in
// the session INSERT itself so an in-flight login cannot bypass suspension.
export function holdUntil(subject:"users.id"|"u.id"|"?1") {
  return `coalesce((SELECT CASE WHEN h.action='student_suspended'
    THEN json_extract(h.details_json,'$.until') ELSE 0 END
    FROM audit_events h WHERE h.subject_type='user' AND h.subject_id=${subject}
    AND h.action IN ('student_suspended','student_resumed')
    ORDER BY h.rowid DESC LIMIT 1),0)`;
}

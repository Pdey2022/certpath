// Only known console pages can survive authentication. Never forward arbitrary
// URLs, free-text searches, setup fragments or recovery credentials.
const pages = new Set(
  [
    "customers",
    "subscriptions",
    "payments",
    "reports",
    "exams",
    "question-editor",
    "refunds",
    "prices",
    "coupons",
    "quality",
    "insights",
    "beta-safety",
    "privacy-requests",
    "staff",
    "audit",
    "learning",
  ].map((name) => "/admin/" + name),
);
export function destination(value: string | null) {
  if (!value) return "/admin";
  const [path, query] = value.split("?");
  if (!path || !pages.has(path)) return "/admin";
  if (path !== "/admin/question-editor") return path;
  const input = new URLSearchParams(query),
    scope = new URLSearchParams();
  for (const key of [
    "certificationId",
    "examVersionId",
    "domainId",
    "topicId",
  ]) {
    const id = input.get(key);
    if (!id || !/^[a-zA-Z0-9:_-]{1,128}$/.test(id)) break;
    scope.set(key, id);
  }
  return scope.size ? path + "?" + scope : path;
}
export function staffRedirect(next: string, requested: string | null) {
  const target = destination(requested);
  if (next === "/admin" || next === "/admin/question-editor")
    return target === "/admin" ? next : target;
  return target === "/admin"
    ? next
    : next + "?" + new URLSearchParams({ returnTo: target });
}
export function afterAuthentication(
  next: string,
  search: string,
  beta = import.meta.env?.VITE_CERTPATH_STAFF_BETA === "true",
) {
  // The isolated console has exactly one destination. Keep all MFA steps.
  if (beta) return staffRedirect(next, "/admin/quality");
  return staffRedirect(next, new URLSearchParams(search).get("returnTo"));
}

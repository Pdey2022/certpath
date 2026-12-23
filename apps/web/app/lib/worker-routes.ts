export const publicReleaseExcludedPaths = [
  "/api",
  "/app",
  "/admin",
  "/sign-in",
  "/verify-email",
  "/recover-password",
  "/reset-password",
  "/local-inbox",
] as const;

/**
 * The private pilot keeps the learner app and the Google routes, and closes the
 * password, Cognito, admin, and email paths it does not use.
 */
export const pilotExcludedPaths = [
  "/api/auth/local",
  "/api/auth/staging",
  "/api/auth/cognito",
  "/admin",
  "/verify-email",
  "/recover-password",
  "/reset-password",
  "/local-inbox",
] as const;

export function pathMatchesPrefix(
  pathname: string,
  prefixes: readonly string[],
): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

// Only the public Worker calls this. Never resolve user paths as hostnames.
export function publicSiteRedirect(url: URL): string | null {
  if (url.hostname !== "www.certpath.uk" &&
      !(url.hostname === "certpath.uk" && url.protocol === "http:")) return null;
  return "https://certpath.uk" + url.pathname + url.search;
}

// Static assets are served by Cloudflare before this Worker. Keep the router
// closed to new pages until their public release has been reviewed.
const publicReads = new Set([
  "/privacy", "/terms", "/cookies", "/", "/exams", "/exams/", "/robots.txt", "/sitemap.xml",
  "/__manifest", "/_root.data", "/exams.data",
]);

export function publicSiteRequestAllowed(method: string, pathname: string): boolean {
  return (method === "GET" || method === "HEAD") && publicReads.has(pathname);
}

import { createRequestHandler, RouterContextProvider } from "react-router";
import { cloudflareContext } from "../app/lib/cloudflare-context";
import {
  pathMatchesPrefix,
  publicSiteRedirect,
  publicReleaseExcludedPaths,
} from "../app/lib/worker-routes";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

function withPreviewHeaders(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// Public release Worker: the landing page and exam catalogue only. No API, D1,
// scheduled handler, or secrets are bound.
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathMatchesPrefix(pathname, publicReleaseExcludedPaths)) {
      return withPreviewHeaders(
        Response.json(
          { error: { code: "preview_only" } },
          { status: 404, headers: { "Cache-Control": "no-store" } },
        ),
      );
    }

    const destination = publicSiteRedirect(url);
    if (destination) return Response.redirect(destination, 308);

    const loadContext = new RouterContextProvider();
    loadContext.set(cloudflareContext, { env, ctx });
    return requestHandler(request, loadContext);
  },
} satisfies ExportedHandler<Env>;

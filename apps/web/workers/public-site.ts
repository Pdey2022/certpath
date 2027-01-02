import {notice, publishedVersion, type Publication} from "../app/lib/beta-notices";
import { createRequestHandler, RouterContextProvider } from "react-router";
import { cloudflareContext } from "../app/lib/cloudflare-context";
import {
  publicSiteRequestAllowed,
  publicSiteRedirect,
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
// scheduled handler, or learner credentials are bound.
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (!publicSiteRequestAllowed(request.method, pathname)) {
      return withPreviewHeaders(
        Response.json(
          { error: { code: "preview_only" } },
          { status: 404, headers: { "Cache-Control": "no-store" } },
        ),
      );
    }

    const destination = publicSiteRedirect(url);
    if (destination) return Response.redirect(destination, 308);

    const publication:Publication=url.origin==="https://certpath.uk" ? env as Publication : {};
    const html=notice(pathname,publication);
    const version=publishedVersion(publication);
    if(html)return withPreviewHeaders(new Response(request.method==="HEAD"?null:html,{
      headers:{"Cache-Control":"no-store",...(version ? {"X-CertPath-Notice":version} : {}),
        "Content-Type":"text/html; charset=utf-8","Referrer-Policy":"no-referrer",
        "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'","X-Content-Type-Options":"nosniff"}
    }));
    const loadContext = new RouterContextProvider();
    loadContext.set(cloudflareContext, { env, ctx });
    return requestHandler(request, loadContext);
  },
} satisfies ExportedHandler<Env>;

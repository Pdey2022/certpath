// Only the service binding can reach staging without an interactive Access login.
// Neither the destination, path nor the forwarded headers are caller-controlled.
const path = "/api/commerce/webhooks/stripe-test";
const source = "https://certpath-stripe-sandbox.certpath.workers.dev" + path;
const target = "https://learner-auth-staging.certpath.workers.dev" + path;
/** @param {number} status */
const empty = status => new Response(null, {
  status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
});

export default {
  /**
   * @param {Request} request
   * @param {{ STAGING: { fetch(url: string, init: RequestInit): Promise<Response> } }} env
   */
  async fetch(request, env) {
    if (request.url !== source || request.method !== "POST") return empty(404);
    const signature = request.headers.get("Stripe-Signature");
    if (!signature || signature.length > 2048 || !request.body) return empty(400);
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json")
      return empty(415);
    if (Number(request.headers.get("Content-Length")) > 16384) return empty(413);
    try {
      // Stream unchanged bytes. The receiving Worker also bounds chunked bodies
      // to 16 KiB before authenticating the signature and parsing the event.
      const response = await env.STAGING.fetch(target, {
        method: "POST", redirect: "manual", body: request.body,
        headers: { "Content-Type": "application/json", "Stripe-Signature": signature },
      });
      await response.body?.cancel();
      return empty(response.status === 200 || [400, 401, 404, 413, 503].includes(response.status)
        ? response.status : 502);
    } catch {
      return empty(502);
    }
  },
};

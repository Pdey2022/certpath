// From the repository root run npm run build:site, then in apps/web run
// npx wrangler dev --local -c build/server/wrangler.json --port 8791
// In another terminal run node apps/web/scripts/check-public-release.mjs
// Use --live after publication to repeat against the public catalogue.
import assert from "node:assert/strict";

const args = process.argv.slice(2);
assert.ok(!args.length || (args.length === 1 && args[0] === "--live"),
  "Expected no arguments or --live");
const origin = args.length
  ? "https://certpath.uk"
  : "http://127.0.0.1:8791";

async function read(path, status) {
  const response = await fetch(origin + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, status, path + " status");
  return response;
}

console.log("Checking", origin);
for (const path of ["/", "/exams"]) {
  const page = await read(path, 200);
  assert.match(page.headers.get("content-type") ?? "", /^text\/html/);
  const body = (await page.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  assert.match(body, /<meta name="robots" content="noindex,nofollow"/);
  const content = body.split(/<body[^>]*>/i)[1] ?? "";
  for (const label of ["CISSP", "Registration closed", "Planned code", "Premium", "support@certpath.uk", "privacy@certpath.uk"])
    assert.ok(content.includes(label), path + " missing " + label);
  if (path === "/") assert.ok(content.includes("Example dashboard"));
  assert.doesNotMatch(content, /href="[^"]*\/(register|sign-up|checkout)(?:[?#/"])/i);
  console.log("OK", path);
}
assert.match(await (await read("/robots.txt", 200)).text(), /^Disallow: \/\s*$/m);
assert.doesNotMatch(await (await read("/sitemap.xml", 200)).text(), /<loc\b/i);
for (const path of ["/sign-in", "/app/home", "/admin/sign-in", "/api/health", "/local-inbox"]) {
  const result = await read(path, 404);
  assert.equal((await result.json()).error?.code, "preview_only", path);
  assert.match(result.headers.get("cache-control") ?? "", /no-store/);
  assert.match(result.headers.get("x-robots-tag") ?? "", /noindex/);
  console.log("Excluded", path);
}

if (args.length) {
  const response = await fetch("https://www.certpath.uk/exams?exam=CISM", {
    redirect: "manual", signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), origin + "/exams?exam=CISM");
}

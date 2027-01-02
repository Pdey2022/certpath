import {notice} from "./beta-notices";
import assert from "node:assert/strict";
import test from "node:test";
import {
  pathMatchesPrefix,
  publicSiteRedirect,
  publicSiteRequestAllowed,
  pilotExcludedPaths,
  publicReleaseExcludedPaths,
} from "./worker-routes";

test("public release excludes the API, app, admin, and account paths", () => {
  for (const path of [
    "/api/health",
    "/app",
    "/app/practice/live",
    "/admin",
    "/admin/question-editor",
    "/sign-in",
    "/verify-email",
    "/recover-password",
    "/reset-password",
    "/local-inbox",
  ]) {
    assert.equal(pathMatchesPrefix(path, publicReleaseExcludedPaths), true, path);
  }
  for (const path of ["/", "/exams", "/robots.txt", "/sitemap.xml"]) {
    assert.equal(pathMatchesPrefix(path, publicReleaseExcludedPaths), false, path);
  }
});

test("pilot keeps Google and learner APIs but closes password and email paths", () => {
  for (const path of [
    "/api/auth/local/preflight",
    "/api/auth/local/sign-in",
    "/api/auth/staging/preflight",
    "/api/auth/staging/sign-in",
    "/api/auth/cognito/start",
    "/admin",
    "/verify-email",
    "/recover-password",
    "/reset-password",
    "/local-inbox",
  ]) {
    assert.equal(pathMatchesPrefix(path, pilotExcludedPaths), true, path);
  }
  for (const path of [
    "/",
    "/exams",
    "/sign-in",
    "/app/home",
    "/api/health",
    "/api/auth/google/start",
    "/api/auth/google/callback",
    "/api/auth/session/csrf",
    "/api/auth/session/logout",
    "/api/practice/dashboard",
  ]) {
    assert.equal(pathMatchesPrefix(path, pilotExcludedPaths), false, path);
  }
});

test("prefix matching does not treat lookalike paths as excluded", () => {
  assert.equal(pathMatchesPrefix("/api/auth/locale", pilotExcludedPaths), false);
  assert.equal(pathMatchesPrefix("/adminx", pilotExcludedPaths), false);
  assert.equal(pathMatchesPrefix("/apps", publicReleaseExcludedPaths), false);
});

test("public aliases redirect to the fixed HTTPS apex without losing the path or query", () => {
  for (const origin of ["http://certpath.uk", "http://www.certpath.uk", "https://www.certpath.uk"]) {
    for (const path of ["/", "/exams?exam=CISM", "//example.org/a%20b"]) {
      assert.equal(publicSiteRedirect(new URL(origin + path)), "https://certpath.uk" + path);
    }
  }
  for (const origin of ["https://certpath.uk", "http://localhost:8791", "https://certpath-site.certpath.workers.dev"]) {
    assert.equal(publicSiteRedirect(new URL(origin)), null);
  }
});

test("public beta stays closed for new pages, private data and writes", () => {
  for (const path of ["/", "/exams", "/exams/", "/robots.txt", "/sitemap.xml",
    "/__manifest", "/_root.data", "/exams.data"]) {
    assert.ok(publicSiteRequestAllowed("GET", path));
    assert.ok(publicSiteRequestAllowed("HEAD", path));
    assert.equal(publicSiteRequestAllowed("POST", path), false);
  }
  for (const path of [...publicReleaseExcludedPaths, "/register", "/coupon",
    "/admin.data", "/APP/home", "/%61dmin", "/api/register", "/future"]) {
    assert.equal(publicSiteRequestAllowed("GET", path), false, path);
  }
});

test("public policy pages remain read-only and exclude unapproved drafts",()=>{
  for(const path of ["/privacy","/terms","/cookies"]){
    assert.ok(publicSiteRequestAllowed("GET",path));
    assert.ok(publicSiteRequestAllowed("HEAD",path));
    assert.ok(!publicSiteRequestAllowed("POST",path));
    assert.match(notice(path)!,/registration is closed/);
    assert.doesNotMatch(notice(path)!,/\[|<script|<form/);
  }
  assert.match(notice("/privacy")!, /ten CISSP sample questions/);
  assert.doesNotMatch(notice("/cookies")!, /linked demo/);
  const terms = notice("/terms")!;
  assert.match(terms, /FOUNDING100 once per account within 30 days of campaign activation/);
  assert.match(terms, /CISSP Standard lasts 30 days from redemption/);
  assert.doesNotMatch(terms, /45 days|45-day/);
  assert.equal(notice("/account"),null);
});

test("learner notices require a complete, versioned publication",async()=>{
  const {learnerNoticeVersion}=await import("@certpath/contracts");
  const {publishedVersion}=await import("./beta-notices");
  const publication={LEARNER_OPERATOR_NAME:"Example & Co",LEARNER_OPERATOR_ADDRESS:"1 <Test> Road, London",
    LEARNER_NOTICE_RELEASE:learnerNoticeVersion};
  for(const path of ["/privacy","/terms","/cookies"]){
    for(const invalid of [{...publication,LEARNER_OPERATOR_NAME:" "},{...publication,LEARNER_OPERATOR_ADDRESS:""},
      {...publication,LEARNER_NOTICE_RELEASE:"old"}]){
      assert.equal(publishedVersion(invalid),null);
      assert.equal(notice(path,invalid),notice(path));
    }
    const html=notice(path,publication)!;
    assert.equal(publishedVersion(publication),learnerNoticeVersion);
    assert.ok(html.includes(learnerNoticeVersion));
    assert.match(html,/Example &amp; Co/);
    assert.match(html,/1 &lt;Test&gt; Road/);
    assert.doesNotMatch(html,/draft|\[|<script|<form|registration is closed|Cognito/i);
  }
  assert.match(notice("/terms",publication)!,/15 days of read-only/);
  assert.match(notice("/cookies",publication)!,/8 hours/);
  assert.match(notice("/privacy",publication)!,/12 calendar months/);
});

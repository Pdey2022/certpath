import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { createElement } from "react";
import * as React from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { Window } from "happy-dom";

const browser = new Window({ url: "http://localhost/app/home" });
Object.defineProperties(globalThis, {
  window: { configurable: true, value: browser },
  document: { configurable: true, value: browser.document },
  navigator: { configurable: true, value: browser.navigator },
  HTMLElement: { configurable: true, value: browser.HTMLElement },
  Node: { configurable: true, value: browser.Node },
  Event: { configurable: true, value: browser.Event },
  MouseEvent: { configurable: true, value: browser.MouseEvent },
  React: { configurable: true, value: React },
  IS_REACT_ACT_ENVIRONMENT: { configurable: true, writable: true, value: true },
});

const { cleanup, fireEvent, render, screen } =
  await import("@testing-library/react");
const { LearnerDashboard } = await import("./learner-dashboard");
const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function installDashboardFetch(response: Response, plan?: Response) {
  const paths: string[] = [];
  globalThis.fetch = async (input) => {
    paths.push(new URL(String(input), browser.location.href).pathname);
    if (paths.at(-1) === "/api/practice/study-plan") return plan?.clone() ?? jsonResponse({}, 503);
    return response.clone();
  };
  return paths;
}

function renderDashboard(options: { coupons?: boolean; shop?: boolean; limitedRelease?: boolean } = {}) {
  const router = createMemoryRouter(
    [{ path: "*", element: createElement(LearnerDashboard, options) }],
    { initialEntries: ["/app/home"] },
  );
  render(createElement(RouterProvider, { router }));
  return router;
}

test("shows acknowledged progress and opens the selected timed-out mock result", async () => {
  const paths = installDashboardFetch(
    jsonResponse({
      groups: [
        {
          certificationId: "cert-1",
          certificationName: "Synthetic certification",
          examVersionId: "version-1",
          versionKey: "v1",
          examVersionTitle: "Synthetic exam",
          access: {
            state: "active",
            endsAt: 900,
            graceEndsAt: null,
            graceDaysRemaining: 0,
          },
          readiness: null,
          resumable: [
            {
              id: "practice-1",
              kind: "practice",
              state: "in_progress",
              questionCount: 2,
              answeredCount: 1,
              currentPosition: 1,
              createdAt: 100,
              updatedAt: 200,
              completedAt: null,
            },
          ],
          completed: [
            {
              id: "mock-1",
              kind: "timed_mock",
              state: "completed",
              questionCount: 10,
              answeredCount: 2,
              currentPosition: 4,
              correctCount: 7,
              createdAt: 100,
              updatedAt: 300,
              completedAt: 300,
              deadlineAt: 250,
              completionReason: "timed_out",
            },
          ],
        },
      ],
    }),
    jsonResponse({
      certificationId: "cert-1", examVersionId: "version-1", revision: 1, hours: 3,
      ratings: [{ domain: "risk", level: 1 }],
      domains: [
        { id: "risk", title: "Risk management", correct: 1, answered: 3, available: 6 },
        { id: "assets", title: "Asset security", correct: 2, answered: 2, available: 5 },
      ],
    }),
  );
  const router = renderDashboard();

  await screen.findByRole("heading", { name: "Risk management" });
  assert.ok(screen.getByText(/6 sessions of about 30 minutes/));
  assert.equal(screen.queryByRole("link", { name: /question check/i }), null);
  fireEvent.change(screen.getByLabelText("Hours per week"), { target: { value: "2" } });
  assert.ok(screen.getByText(/4 sessions of about 30 minutes/));

  await screen.findByText("1 of 2 answered");
  const summary = screen.getByRole("region", { name: "Your study snapshot" });
  assert.deepEqual(Array.from(summary.querySelectorAll("dd"), item => item.textContent), ["0", "1", "No result"]);
  assert.equal(screen.queryByText("Compare test plans"), null);
  assert.equal(screen.queryByText("Redeem a Standard code"), null);
  await screen.findByText("7 / 10 correct");
  assert.ok(screen.getByText("70%", {selector:"strong"}));
  fireEvent.change(screen.getByLabelText("Show results"), {target:{value:"practice"}});
  assert.ok(screen.getByText("No recent results for this mode."));
  fireEvent.change(screen.getByLabelText("Show results"), {target:{value:"all"}});
  assert.equal(screen.queryByText(/question text|answer key|explanation/i), null);
  fireEvent.click(
    screen.getByRole("link", {
      name: /view timed mock for synthetic certification v1/i,
    }),
  );
  assert.equal(router.state.location.pathname, "/app/mock/live");
  assert.equal(router.state.location.search, "?attemptId=mock-1");
  assert.deepEqual(paths, ["/api/practice/dashboard", "/api/practice/study-plan"]);
});

test("shows readiness with its basis and next action, and no Pro prompt", async () => {
  installDashboardFetch(
    jsonResponse({
      groups: [
        {
          certificationId: "cert-1",
          certificationName: "Synthetic certification",
          examVersionId: "version-1",
          versionKey: "v1",
          examVersionTitle: "Synthetic exam",
          access: {
            state: "active",
            endsAt: 900,
            graceEndsAt: null,
            graceDaysRemaining: 0,
          },
          readiness: {
            band: "medium",
            score: 62,
            isReady: false,
            isCurrent: true,
            computedAt: 800,
            basis: { mocks: 2, questions: 40, blueprintWeighted: true },
            nextAction: {
              domainId: "domain-2",
              title: "Asset Security",
              accuracy: 50,
              questions: 10,
              blueprintWeight: 30,
            },
            proPrompt: false,
          },
          resumable: [],
          completed: [],
        },
      ],
    }),
  );
  renderDashboard();

  await screen.findByText("Building up");
  assert.ok(screen.getByText(/2 mocks, 40 questions, blueprint-weighted/));
  assert.ok(screen.getByText(/Review missed questions in Asset Security/));
  assert.ok(screen.getByText("Asset Security", { selector: "strong" }));
  assert.equal(screen.getByText("Practise recommended domain").getAttribute("href"),
    "/app/practice/live?exam=cert-1&version=version-1&domain=domain-2");
  assert.equal(screen.queryByText(/Pro is available/i), null);
});

test("renders Pro only when the promotion gate and term both pass", async () => {
  installDashboardFetch(
    jsonResponse({
      groups: [
        {
          certificationId: "cert-1",
          certificationName: "Synthetic certification",
          examVersionId: "version-1",
          versionKey: "v1",
          examVersionTitle: "Synthetic exam",
          access: {
            state: "active",
            endsAt: 900,
            graceEndsAt: null,
            graceDaysRemaining: 0,
          },
          readiness: {
            band: "ready",
            score: 81,
            isReady: true,
            isCurrent: true,
            computedAt: 800,
            basis: { mocks: 3, questions: 60, blueprintWeighted: true },
            nextAction: null,
            proPrompt: true,
          },
          resumable: [],
          completed: [],
        },
      ],
    }),
  );
  renderDashboard();

  await screen.findByText("In form");
  assert.ok(screen.getByText(/You have met the readiness rule/));
  // B-1: the prompt states the coverage rule, not a day count. A learner inside
  // a 3-month term bought on 1 February has 89 days, so any number is a lie in
  // exactly the case the coverage predicate exists to fix.
  const prompt = screen.getByText(/Pro is available/i);
  assert.match(prompt.textContent ?? "", /covers a full Pro term/);
  assert.doesNotMatch(prompt.textContent ?? "", /\d/);
});

test("shows the grace countdown and asks for a fresh mock instead of a stale band", async () => {
  installDashboardFetch(
    jsonResponse({
      groups: [
        {
          certificationId: "cert-1",
          certificationName: "Synthetic certification",
          examVersionId: "version-1",
          versionKey: "v1",
          examVersionTitle: "Synthetic exam",
          access: {
            state: "grace",
            endsAt: 700,
            graceEndsAt: 900,
            graceDaysRemaining: 4,
          },
          readiness: {
            band: "ready",
            score: 81,
            isReady: true,
            isCurrent: false,
            computedAt: 100,
            basis: { mocks: 3, questions: 60, blueprintWeighted: true },
            nextAction: null,
            proPrompt: false,
          },
          resumable: [],
          completed: [],
        },
      ],
    }),
  );
  renderDashboard();

  await screen.findByText(/Read-only for 4 days/);
  assert.ok(screen.getByText("Out of date"));
  await screen.findByText(/more than 14 days old/);
  assert.equal(screen.queryByText("In form"), null);
  assert.equal(screen.queryByText("Set up timed mock"), null);
  assert.equal(screen.queryByText(/Pro is available/i), null);
});

test("shows an empty state and a retryable failure", async () => {
  installDashboardFetch(jsonResponse({ groups: [] }));
  renderDashboard();
  await screen.findByRole("heading", { name: "No active exam access" });

  cleanup();
  installDashboardFetch(jsonResponse({ error: { code: "service_unavailable" } }, 503));
  renderDashboard();
  await screen.findByRole("alert");
  assert.ok(screen.getByRole("button", { name: "Retry loading progress" }));
});

test("signs out through the CSRF-protected session revocation endpoint", async () => {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input), browser.location.href).pathname;
    calls.push({ path, init });
    if (path === "/api/practice/dashboard") {
      return jsonResponse({ groups: [] });
    }
    if (path === "/api/auth/session/csrf") {
      return jsonResponse({ csrfToken: `v1.${"a".repeat(43)}` });
    }
    if (path === "/api/auth/session/logout") {
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected request: ${path}`);
  };
  const router = createMemoryRouter(
    [
      { path: "/app/home", element: createElement(LearnerDashboard) },
      { path: "/sign-in", element: createElement("p", null, "Sign-in entry") },
    ],
    { initialEntries: ["/app/home"] },
  );
  render(createElement(RouterProvider, { router }));

  await screen.findByRole("heading", { name: "No active exam access" });
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await screen.findByText("Sign-in entry");

  assert.deepEqual(
    calls.map((call) => call.path),
    [
      "/api/practice/dashboard",
      "/api/auth/session/csrf",
      "/api/auth/session/logout",
    ],
  );
  assert.equal(router.state.location.pathname, "/sign-in");
  const logoutCall = calls.find(
    (call) => call.path === "/api/auth/session/logout",
  );
  assert.equal(logoutCall?.init?.method, "POST");
  assert.equal(
    new Headers(logoutCall?.init?.headers).get("X-CSRF-Token"),
    `v1.${"a".repeat(43)}`,
  );
});

test("adaptive workspace uses the console menu and hides keys until report review", async () => {
  const {default: Adaptive} = await import("../routes/learner-adaptive");
  const requests: string[] = [];
  globalThis.fetch = async (input,init) => {
    if (String(input).endsWith("/devices")) return jsonResponse({
      mine:true,fresh:true,lease:"active",until:Date.now()+1200000,
      devices:[{id:"current",label:"Browser",current:true,owner:true,registered:1,last:1}],
    });
    if (String(input).endsWith("/scopes")) return jsonResponse({items:[{
      certificationId:"c", certificationName:"Test course", examVersionId:"v",
      versionKey:"v1", examVersionTitle:"Test version", domains:[],
    }]});
    if (String(input).endsWith("/csrf")) return jsonResponse({csrfToken:"v1."+"A".repeat(43)});
    const cmd = JSON.parse(String(init?.body));
    requests.push(cmd.action);
    if (cmd.action==="list") return jsonResponse({state:"list",runs:[]});
    if (cmd.action==="start") return jsonResponse({state:"active",id:cmd.runId,
      remaining:900000,position:0,stem:"Synthetic prompt",options:[{key:"A",text:"First choice"}]});
    return jsonResponse({state:"complete",id:cmd.runId,timedOut:true,items:[{
      domain:"Test domain",difficulty:"medium",stem:"Synthetic prompt",chosen:"A",correct:"A",
      options:[{key:"A",text:"First choice",explanation:"Synthetic reason"}],
    }]});
  };
  const router = createMemoryRouter([{path:"*",element:createElement(Adaptive)}],{initialEntries:["/app/adaptive/live"]});
  render(createElement(RouterProvider,{router}));
  const picker=await screen.findByRole("combobox");
  fireEvent.click(screen.getByLabelText("Toggle navigation"));
  assert.equal(screen.getByLabelText("Toggle navigation").getAttribute("aria-expanded"),"true");
  fireEvent.change(picker,{target:{value:"v"}});
  fireEvent.click(await screen.findByText("Start timed simulation"));
  fireEvent.click(await screen.findByLabelText("First choice"));
  assert.equal(screen.queryByText(/Synthetic reason/),null);
  fireEvent.click(screen.getByText("Save and continue"));
  await screen.findByText(/Synthetic reason/);
  assert.deepEqual(requests,["list","start","answer"]);
});

test("mobile workspace focuses the current destination and Escape restores the toggle", async () => {
  const { WorkspaceShell } = await import("./workspace-shell");
  const router = createMemoryRouter([{
    path: "/app/mock/live",
    element: createElement(WorkspaceShell, {
      title: "Study", mobileNavigation: "learner", links: [], children: "Study content",
    }),
  }], { initialEntries: ["/app/mock/live"] });
  render(createElement(RouterProvider, { router }));
  const button = screen.getByRole("button", { name: "Toggle navigation" });
  fireEvent.click(button);
  const current = screen.getByRole("link", { name: "Timed mock" });
  assert.ok(document.activeElement === current);
  fireEvent.keyDown(current, { key: "Escape" });
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.ok(document.activeElement === button);
});

test("membership shortcuts match enabled pilot options with no current access", async () => {
  for (const coupons of [true, false]) {
    installDashboardFetch(jsonResponse({ groups: [], couponAvailable: true }));
    renderDashboard({ coupons, shop: !coupons });
    await screen.findByText("No active exam access");
    assert.equal(screen.queryByText("Redeem a Standard code")?.getAttribute("href"), coupons ? "#pilot-coupon" : undefined);
    assert.equal(screen.queryByText("Compare test plans")?.getAttribute("href"), coupons ? undefined : "#pilot-shop");
    assert.equal(screen.getByText("Get study support").getAttribute("href"), "mailto:support@certpath.uk");
    cleanup();
  }
});

test("confirmed coupon refreshes dashboard once, rejected coupon keeps the form", async () => {
  const { default: Home } = await import("../routes/learner-dashboard");
  let reads = 0;
  let accept = false;
  globalThis.fetch = async input => {
    const path = new URL(String(input), browser.location.href).pathname;
    if (path === "/api/practice/dashboard") {
      reads++;
      return jsonResponse({ couponAvailable: !accept, groups: accept ? [{
        certificationId: "cert-1", certificationName: "Synthetic certification",
        examVersionId: "version-1", versionKey: "v1", examVersionTitle: "Synthetic exam",
        access: { state: "active", endsAt: 900, graceEndsAt: null, graceDaysRemaining: 0 },
        readiness: null, resumable: [], completed: [],
      }] : [] });
    }
    if (path === "/api/practice/csrf") return jsonResponse({ csrfToken: "v1." + "x".repeat(43) });
    if (path === "/api/practice/coupon") return jsonResponse({ redeemed: accept }, accept ? 200 : 409);
    return jsonResponse({}, 503);
  };
  const original = globalThis.FormData;
  try {
    globalThis.FormData = browser.FormData as unknown as typeof FormData;
    const router = createMemoryRouter([{ path: "*", element: createElement(Home, {
      loaderData: { coupons: true, sandboxExam: null },
    } as React.ComponentProps<typeof Home>) }], { initialEntries: ["/app/home"] });
    render(createElement(RouterProvider, { router }));
    await screen.findByText("No active exam access");
    fireEvent.change(screen.getByLabelText("Coupon code"), {target: {value: "TEST"}});
    fireEvent.click(screen.getByText("Redeem code"));
    await screen.findByText(/Offer unavailable/);
    assert.equal(reads, 1);
    accept = true;
    fireEvent.click(screen.getByText("Redeem code"));
    await screen.findByText("Standard access activated.");
    await screen.findByText(/Synthetic certification/);
    assert.equal(screen.queryByText("No active exam access"), null);
    assert.equal(reads, 2);
    assert.equal(screen.queryByText("Redeem code"), null);
    cleanup();
    render(createElement(RouterProvider, { router }));
    await screen.findByText(/Synthetic certification/);
    assert.equal(reads, 3);
    assert.equal(screen.queryByText("Redeem a Standard code"), null);
    assert.equal(screen.queryByLabelText("Coupon code"), null);
  } finally {
    globalThis.FormData = original;
  }
});

 test("limited pilot shows actual membership and practice evidence without unavailable mock links", async () => {
  installDashboardFetch(jsonResponse({groups:[{
    certificationId:"cert-1",certificationName:"CISSP",examVersionId:"version-1",versionKey:"internal-v1",examVersionTitle:"Internal title",
    access:{state:"active",endsAt:1798761600000,graceEndsAt:null,graceDaysRemaining:0},readiness:null,resumable:[],completed:[]
  }]}),jsonResponse({certificationId:"cert-1",examVersionId:"version-1",revision:0,hours:3,ratings:[],domains:[{id:"risk",title:"Risk management",correct:1,answered:2,available:5},{id:"assets",title:"Asset security",correct:0,answered:0,available:5}]}));
  renderDashboard({limitedRelease:true});
  await screen.findByText("Standard · Active");
  assert.ok(screen.getByText(/Access until/));
  await screen.findByRole("region",{name:"Domain practice performance"});
  assert.ok(screen.getByText("50% · 1/2 correct"));
  assert.ok(screen.queryAllByText("Not assessed").length >= 1);
  assert.equal(screen.queryByText("internal-v1"),null);
  assert.equal(screen.queryByRole("link",{name:"Set up timed mock"}),null);
  assert.ok(screen.getByText(/Timed mock exams are not available/));
 });

test("limited pilot navigation exposes only released learning destinations and account", async () => {
  const { WorkspaceShell } = await import("./workspace-shell");
  const router = createMemoryRouter([{path:"*",element:createElement(WorkspaceShell,{title:"Dashboard",mobileNavigation:"learner",links:[],limitedRelease:true,children:"Study content"})}],{initialEntries:["/app/home"]});
  render(createElement(RouterProvider,{router}));
  assert.equal(screen.getByRole("link",{name:"Practice questions"}).getAttribute("href"),"/app/practice/live");
  assert.equal(screen.getByRole("link",{name:"My account & support"}).getAttribute("href"),"/app/home#my-account");
  for (const label of ["Timed mock","Full exams","Adaptive · Pro","Practice demo"]) assert.equal(screen.queryByRole("link",{name:label}),null);
});


test("account menu shows the session email and keeps sign-out within the account control",async()=>{
 const {WorkspaceShell}=await import("./workspace-shell");
 const paths:string[]=[];
 globalThis.fetch=async (input,init)=>{
  const path=new URL(String(input),browser.location.href).pathname;paths.push(path);
  if(path==="/api/practice/account")return jsonResponse({email:"learner@example.test"});
  if(path==="/api/auth/session/csrf")return jsonResponse({csrfToken:"v1."+"x".repeat(43)});
  if(path==="/api/auth/session/logout"){assert.equal(init?.method,"POST");assert.equal(new Headers(init?.headers).get("X-CSRF-Token"),"v1."+"x".repeat(43));return new Response(null,{status:204});}
  throw Error("unexpected route");
 };
 const router=createMemoryRouter([{path:"/app/home",element:createElement(WorkspaceShell,{title:"Dashboard",mobileNavigation:"learner",limitedRelease:true,mockAvailable:true,links:[],children:"Study content"})},{path:"/sign-in",element:createElement("p",null,"Sign-in entry")}],{initialEntries:["/app/home"]});
 render(createElement(RouterProvider,{router}));
 const summary=await screen.findByLabelText("Account menu for learner@example.test");
 assert.equal(screen.queryByText("Student"),null);
 assert.equal(screen.getByRole("link",{name:"Mock exams"}).getAttribute("href"),"/app/mock/live");
 fireEvent.click(summary);
 fireEvent.click(screen.getByText("Sign out",{selector:"button"}));
 await screen.findByText("Sign-in entry");
 assert.deepEqual(paths,["/api/practice/account","/api/auth/session/csrf","/api/auth/session/logout"]);
});

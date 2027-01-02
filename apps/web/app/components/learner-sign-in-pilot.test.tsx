import { learnerNoticeVersion } from "@certpath/contracts";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { createElement } from "react";
import * as React from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { Window } from "happy-dom";

const pilotOrigin = "https://certpath-pilot.certpath.workers.dev";
const browser = new Window({ url: `${pilotOrigin}/sign-in` });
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

const { cleanup, render, screen } = await import("@testing-library/react");
const { default: LearnerSignInRoute } = await import(
  "../routes/learner-sign-in"
);
const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

function renderSignIn() {
  const router = createMemoryRouter(
    [{ path: "/sign-in", element: createElement(LearnerSignInRoute) }],
    { initialEntries: ["/sign-in"] },
  );
  render(createElement(RouterProvider, { router }));
}

test("the pilot offers Google sign-in only, with no password request", async () => {
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    const path = new URL(String(input), browser.location.href).pathname;
    calls.push(path);
    return new Response(
      JSON.stringify({ signInEnabled: true, localMailboxEnabled: false }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  renderSignIn();

  const google = await screen.findByRole("link", {
    name: "Continue with Google",
  });
  assert.equal(google.getAttribute("href"), "/api/auth/google/start");
  assert.equal(screen.queryByLabelText("Email address"), null);
  assert.equal(screen.queryByLabelText("Password"), null);
  assert.equal(
    screen.queryByText("Learner sign-in is currently disabled."),
    null,
  );
  assert.deepEqual(calls, ["/api/auth/google/preflight"]);
});

test("the pilot hides Google sign-in when the Worker reports it disabled", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ signInEnabled: false, localMailboxEnabled: false }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  renderSignIn();

  await screen.findByText("Learner sign-in is currently disabled.");
  assert.equal(
    screen.queryByRole("link", { name: "Continue with Google" }),
    null,
  );
});

test("the pilot shows a neutral message when Google rejects the account", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ signInEnabled: true, localMailboxEnabled: false }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  const router = createMemoryRouter(
    [{ path: "/sign-in", element: createElement(LearnerSignInRoute) }],
    { initialEntries: ["/sign-in?error=not_invited"] },
  );
  render(createElement(RouterProvider, { router }));

  const alert = await screen.findByRole("alert");
  assert.match(alert.textContent ?? "", /not invited to the CertPath pilot/);
});

test("private recovery requires consent and keeps the replacement password out of URLs", async () => {
  const { PilotRecovery } = await import("./pilot-recovery");
  const { fireEvent } = await import("@testing-library/react");
  const originalForm = globalThis.FormData;
  const base = "https://learner-auth-staging.certpath.workers.dev";
  browser.happyDOM.setURL(base + "/sign-in");
  Object.defineProperty(globalThis, "FormData", { configurable: true, writable: true, value: browser.FormData });
  const requests: string[] = [];
  const password = "synthetic-credential";
  try {
    globalThis.fetch = async (input, init) => {
      const path = String(input);
      requests.push(path);
      const json = (data: unknown) => Response.json(data);
      if (path.endsWith("/status")) return json({ available: true });
      if (path.endsWith("/csrf")) return json({ csrfToken: "synthetic" });
      const body = JSON.parse(String(init?.body));
      assert.equal(new Headers(init?.headers).get("X-CSRF-Token"), "synthetic");
      if (path.endsWith("/start-binding") || path.endsWith("/request")) {
        assert.deepEqual(body, path.endsWith("/request") ? {} : { consent: true });
        return json({ id: "challenge" });
      }
      assert.deepEqual(body, { id: "challenge", code: "abc12345" });
      return json(path.endsWith("/confirm-binding") ? { bound: true } : { password });
    };
    for (const bind of [true, false]) {
      render(createElement(PilotRecovery, { bind }));
      const send = await screen.findByText("Send verification code");
      if (bind) {
        const consent = screen.getByLabelText(/I agree to use/) as HTMLInputElement;
        assert.equal(consent.required, true);
        fireEvent.click(consent);
      }
      fireEvent.submit(send.closest("form")!);
      const input = await screen.findByLabelText("Verification code");
      fireEvent.change(input, { target: { value: "ABC12345" } });
      fireEvent.submit(input.closest("form")!);
      await screen.findByText(bind ? "Recovery email verified." : password);
      cleanup();
    }
    assert.equal(requests.some(path => path.includes(password) || path.includes("abc12345")), false);
  } finally {
    browser.happyDOM.setURL(pilotOrigin + "/sign-in");
    globalThis.FormData = originalForm;
  }
});


test("branded account views follow existing live release gates", async () => {
  const { fireEvent } = await import("@testing-library/react");
  const { resolveLearnerView } = await import("./learner-auth-shell");
  assert.equal(resolveLearnerView("register",false,true),"sign-in");
  assert.equal(resolveLearnerView("reset",true,false),"sign-in");
  assert.equal(resolveLearnerView("unknown",true,true),"sign-in");
  browser.happyDOM.setURL("https://app.certpath.uk/sign-in");
  try {
    globalThis.fetch = async input => {
      const path = String(input);
      if (path.endsWith("/preflight")) return Response.json({signInEnabled:true,localMailboxEnabled:false});
      if (path.endsWith("/email")) return Response.json({site:"synthetic"});
      throw Error("unexpected request: "+path);
    };
    function renderLive(initial:string,registration:boolean,recovery:boolean){
      const router=createMemoryRouter([{path:"/sign-in",loader:()=>({live:true,emailMode:true,registration,recovery}),element:createElement(LearnerSignInRoute)}],{initialEntries:[initial]});
      render(createElement(RouterProvider,{router}));
    }
    renderLive("/sign-in?mode=register",false,false);
    await screen.findByRole("heading",{name:"Welcome back"});
    assert.equal(screen.queryByRole("link",{name:/Create account/i}),null);
    assert.equal(screen.queryByRole("link",{name:"Forgot password?"}),null);
    assert.equal(document.querySelectorAll("header").length,1);
    cleanup();
    renderLive("/sign-in",true,true);
    await screen.findByRole("heading",{name:"Welcome back"});
    const forgot=screen.getByRole("link",{name:"Forgot password?"});
    fireEvent.click(forgot);
    await screen.findByRole("heading",{name:"Reset your password"});
    assert.equal(screen.queryByRole("combobox"),null);
    assert.ok(screen.getByRole("checkbox",{name:/Replace my password/}));
    cleanup();
    renderLive("/sign-in?mode=register",true,true);
    await screen.findByRole("heading",{name:"Create your free account"});
    assert.equal(screen.queryByLabelText("Password"),null);
    assert.ok(screen.getByRole("checkbox",{name:/Use my email/}));
    assert.ok((screen.getByRole("button",{name:"Continue with email"}) as HTMLButtonElement).disabled);
    assert.equal(screen.getByRole("link",{name:/privacy notice/i}).getAttribute("href"),"https://certpath.uk/privacy");
  } finally {
    cleanup();
    browser.happyDOM.setURL(pilotOrigin+"/sign-in");
  }
});


test("branded registration and recovery retain consent, Turnstile and CSRF requests", async () => {
  const { fireEvent, waitFor } = await import("@testing-library/react");
  const { EmailPilot }=await import("./email-pilot");
  const originalForm=globalThis.FormData;
  Object.defineProperty(globalThis,"FormData",{configurable:true,writable:true,value:browser.FormData});
  const turnstile=(browser as unknown as {turnstile?:unknown});
  turnstile.turnstile={render(_element:unknown,options:{callback:(value:string)=>void}){options.callback("synthetic-turnstile");return "test";},remove(){}};
  try {
    for (const view of ["register","reset"] as const){
      const bodyList:Record<string,unknown>[]=[];
      let ready:[string,string]|undefined;
      globalThis.fetch=async(input,init)=>{
        const path=String(input);
        if(path.endsWith("/csrf")) return Response.json({csrfToken:"synthetic"});
        assert.equal(path,"/api/auth/learner/email");
        if(!init?.method) return Response.json({site:"synthetic"});
        assert.equal(new Headers(init.headers).get("X-CSRF-Token"),"synthetic");
        const body=JSON.parse(String(init.body)) as Record<string,unknown>;
        bodyList.push(body);
        return body.action==="start"?Response.json({issued:123}):Response.json({email:"learner@example.test",password:"synthetic-password"});
      };
      render(createElement(EmailPilot,{view,live:true,onReady:(email:string,password:string)=>{ready=[email,password];}}));
      const email=screen.getByLabelText("Email address");
      fireEvent.change(email,{target:{value:"learner@example.test"}});
      const send=screen.getByRole("button",{name:"Continue with email"}) as HTMLButtonElement;
      await waitFor(()=>assert.equal(send.disabled,false));
      fireEvent.submit(send.closest("form")!);
      assert.equal(bodyList.length,0);
      fireEvent.click(screen.getByRole("checkbox",{name:/Use my email|Replace my password/}));
      if (view === "register") {
        fireEvent.submit(send.closest("form")!);
        assert.equal(bodyList.length,0);
        fireEvent.click(screen.getByRole("checkbox",{name:/I agree to the learner terms/}));
      }
      fireEvent.submit(send.closest("form")!);
      const code=await screen.findByLabelText("Email code");
      fireEvent.change(code,{target:{value:"123456"}});
      fireEvent.submit(screen.getByRole("button",{name:"Verify email"}).closest("form")!);
      await waitFor(()=>assert.deepEqual(ready,["learner@example.test","synthetic-password"]));
      const acceptance = view === "register" ? {acceptedTerms:learnerNoticeVersion} : {};
      assert.deepEqual(bodyList,[
        {action:"start",challenge:"synthetic-turnstile",email:"learner@example.test",purpose:view,consent:true,...acceptance},
        {action:"confirm",issued:123,code:"123456",email:"learner@example.test",purpose:view,consent:true,...acceptance},
      ]);
      cleanup();
    }
  } finally {
    cleanup();
    delete turnstile.turnstile;
    Object.defineProperty(globalThis,"FormData",{configurable:true,writable:true,value:originalForm});
  }
});

import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { createElement } from "react";
import * as React from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { Window } from "happy-dom";

const stagingOrigin = "https://learner-auth-staging.certpath.workers.dev";
const browser = new Window({ url: `${stagingOrigin}/sign-in` });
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

const { cleanup, render, screen, waitFor } = await import("@testing-library/react");
const { default: LearnerSignInRoute } = await import(
  "../routes/learner-sign-in"
);
const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  browser.history.replaceState(null, "", "/sign-in");
});

function preflightResponse(): Response {
  return new Response(
    JSON.stringify({ signInEnabled: true, localMailboxEnabled: false }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function renderSignIn(path = "/sign-in") {
  const router = createMemoryRouter(
    [{ path: "/sign-in", element: createElement(LearnerSignInRoute) }],
    { initialEntries: [path] },
  );
  render(createElement(RouterProvider, { router }));
}

test("offers Google sign-in on the staging origin and keeps the synthetic learner form", async () => {
  const paths: string[] = [];
  globalThis.fetch = async (input) => {
    paths.push(new URL(String(input), browser.location.href).pathname);
    return preflightResponse();
  };

  renderSignIn();

  const google = await screen.findByRole("link", {
    name: "Continue with Google",
  });
  assert.equal(google.getAttribute("href"), "/api/auth/google/start");
  assert.ok(screen.getByLabelText("Email address"));
  assert.equal(screen.queryByText("Recover my pilot password"), null);
  await waitFor(() => assert.deepEqual(paths.slice().sort(), [
    "/api/auth/google/preflight",
    "/api/auth/staging/preflight",
    "/api/auth/staging/recovery/status",
  ]));
  assert.equal(
    screen.queryByRole("link", { name: "Open the synthetic local test inbox" }),
    null,
  );
});

test("offers Google sign-in when password sign-in is unavailable", async () => {
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    const path = new URL(String(input), browser.location.href).pathname;
    calls.push(path);
    if (path === "/api/auth/google/preflight") {
      return new Response(
        JSON.stringify({ signInEnabled: true, localMailboxEnabled: false }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify({ signInEnabled: false, localMailboxEnabled: false }),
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
  assert.deepEqual(calls.sort(), [
    "/api/auth/google/preflight",
    "/api/auth/staging/preflight",
  ]);
});

test("explains that an uninvited Google account cannot sign in", async () => {
  globalThis.fetch = async () => preflightResponse();

  renderSignIn("/sign-in?error=not_invited");

  const alert = await screen.findByRole("alert");
  assert.match(
    alert.textContent ?? "",
    /not invited to the CertPath pilot/,
  );
  assert.ok(screen.getByRole("link", { name: "Continue with Google" }));
});

test("explains a failed identity token check without leaking details", async () => {
  globalThis.fetch = async () => preflightResponse();

  renderSignIn("/sign-in?error=invalid_identity_token");

  const alert = await screen.findByRole("alert");
  assert.match(alert.textContent ?? "", /could not be verified/);
  assert.doesNotMatch(alert.textContent ?? "", /token|issuer|signature/i);
});

test("creates a pilot account with CSRF and keeps the generated password masked", async () => {
  const { fireEvent } = await import("@testing-library/react");
  const email = "pilot-" + crypto.randomUUID() + "@example.test";
  const password = "p".repeat(43);
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input), browser.location.href).pathname;
    if (path.endsWith("/csrf")) return Response.json({ csrfToken: "nonce" });
    if (path.endsWith("/register-pilot")) {
      assert.equal(init?.method, "POST");
      assert.equal(new Headers(init?.headers).get("X-CSRF-Token"), "nonce");
      return Response.json({ email, password }, { status: 201 });
    }
    return preflightResponse();
  };
  renderSignIn();
  fireEvent.click(await screen.findByRole("button", { name: "Create pilot account" }));
  await screen.findByText(/Account created/);
  assert.equal((screen.getByLabelText("Email address") as HTMLInputElement).value, email);
  const field = screen.getByLabelText("Password") as HTMLInputElement;
  assert.equal(field.value, password);
  assert.equal(field.type, "password");
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  assert.equal(field.type, "text");
});


test("private email verification requires a challenge and returns a masked credential", async () => {
  const {fireEvent,waitFor}=await import("@testing-library/react");
  const original=globalThis.FormData;
  const email="private@example.org", password="x".repeat(43);
  const actions:string[]=[];
  Object.defineProperty(browser,"turnstile",{configurable:true,value:{
    render:(_:unknown,opts:{callback:(token:string)=>void})=>{opts.callback("challenge");return "test";},
    remove:()=>{},
  }});
  try {
    globalThis.FormData=browser.FormData as unknown as typeof FormData;
    globalThis.fetch=async(input,init)=>{
      const path=new URL(String(input),browser.location.href).pathname;
      if(path.endsWith("/csrf"))return Response.json({csrfToken:"nonce"});
      if(!path.endsWith("/staging/email"))return preflightResponse();
      if(!init?.body)return Response.json({site:"test"});
      const body=JSON.parse(String(init.body));
      assert.equal(body.email,email);
      assert.equal(body.consent,true);
      assert.equal(new Headers(init.headers).get("X-CSRF-Token"),"nonce");
      actions.push(body.action);
      if(body.action==="start"){
        assert.equal(body.challenge,"challenge");
        return Response.json({issued:123});
      }
      assert.equal(body.issued,123);
      assert.equal(body.code,"sample");
      return Response.json({email,password},{status:201});
    };
    const router=createMemoryRouter([{id:"signin",path:"/sign-in",element:createElement(LearnerSignInRoute)}],
      {initialEntries:["/sign-in"],hydrationData:{loaderData:{signin:{emailMode:true}}}});
    render(createElement(RouterProvider,{router}));
    const field=await screen.findByLabelText("Invited email");
    assert.equal(screen.queryByText("Create pilot account"),null);
    fireEvent.change(field,{target:{value:email}});
    fireEvent.click(screen.getByRole("checkbox"));
    const send=screen.getByRole("button",{name:"Send verification code"}) as HTMLButtonElement;
    await waitFor(()=>assert.equal(send.disabled,false));
    fireEvent.click(send);
    fireEvent.change(await screen.findByLabelText("Email code"),{target:{value:"sample"}});
    fireEvent.click(screen.getByRole("button",{name:"Verify email"}));
    await screen.findByText(/Email verified/);
    const result=screen.getByLabelText("Password") as HTMLInputElement;
    assert.equal(result.type,"password");
    assert.equal(result.value,password);
    assert.deepEqual(actions,["start","confirm"]);
  } finally {
    globalThis.FormData=original;
    Reflect.deleteProperty(browser,"turnstile");
  }
});

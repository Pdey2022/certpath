import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { createElement } from "react";
import * as React from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { Window } from "happy-dom";

const browser = new Window({ url: "http://localhost/" });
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
const { PublicLayout } = await import("./public-layout");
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

function renderPublicLayout() {
  globalThis.fetch = async () => jsonResponse({ signInEnabled: false });
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: createElement(PublicLayout, {
          children: createElement("h1", null, "Home page"),
        }),
      },
    ],
    { initialEntries: ["/"] },
  );
  return render(createElement(RouterProvider, { router }));
}

test("public header uses the CertPath brand, not a provisional name", async () => {
  renderPublicLayout();

  const brand = screen.getByRole("link", { name: "CertPath" });
  assert.equal(brand.getAttribute("href"), "/");
  assert.equal((document.querySelectorAll(".public-header .brand")).length, 1);
  assert.doesNotMatch(document.body.textContent ?? "", /working label/i);
});

test("public footer states only the content-review rule", async () => {
  renderPublicLayout();

  const footer = document.querySelector(".public-footer");
  assert.ok(footer, "expected the public footer to render");
  assert.equal(
    footer.textContent?.replace(/\s+/g, " ").trim(),
    "Certification listings and content require review before publication.",
  );
});

test("CISSP site keeps enrolment closed and offers personalised ten-question results", async () => {
  const { CisspSite } = await import("./cissp-site");
  const { fireEvent } = await import("@testing-library/react");
  render(createElement(CisspSite, {}));
  assert.ok(screen.getByText(/Registration closed/));
  assert.equal(document.querySelectorAll('a[href*="sign-in"], a[href*="register"], a[href*="workers.dev"]').length,0);
  const choices=[2,1,0,0,1,3,0,3,0,1];
  function run(missed:number[]) {
    for (let i=0;i<choices.length;i++) {
      const name=i===9?"Check answer & see results":"Check answer";
      assert.ok(screen.getByText((i+1)+" / 10"));
      assert.ok(screen.getByRole("button",{name}).hasAttribute("disabled"));
      fireEvent.click(screen.getAllByRole("radio")[(choices[i]+Number(missed.includes(i)))%4]);
      fireEvent.click(screen.getByRole("button",{name}));
      if(i!==9) fireEvent.click(screen.getByRole("button",{name:/Next question/}));
    }
    assert.ok(screen.getByRole("heading",{name:(10-missed.length)+" of 10 correct"}));
    assert.equal(screen.getAllByRole("button",{name:/^Question [0-9]+,/}).length,10);
  }
  run([3,6,9]);
  assert.ok(screen.getByText("3 to review"));
  assert.ok(screen.getByText("Review first"));
  fireEvent.click(screen.getByRole("button",{name:/Question 10, Business impact analysis, missed/}));
  assert.ok(screen.getByText("Q10 · Business impact analysis"));
  assert.ok(screen.getByText("Your answer"));
  assert.equal(screen.getByRole("link",{name:/Explore 30 days of free Standard/}).getAttribute("href"),"#founding");
  fireEvent.click(screen.getByRole("button",{name:/Try again/}));
  run([]);
  assert.ok(screen.getByText("All ten answered correctly"));
  fireEvent.click(screen.getByRole("button",{name:/Try again/}));
  run([0,1,2,3,4,5,6,7,8,9]);
  assert.ok(screen.getByText("10 to review"));
  fireEvent.click(screen.getByRole("button",{name:/Next missed question/}));
  assert.ok(screen.getByText("Q2 · Media disposal"));
  fireEvent.click(screen.getByRole("button",{name:/Try again/}));
  assert.ok(screen.getByText("1 / 10"));
});

test("public home and plans preserve the shared brand, policies and closed registration before hydration", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { CisspSite } = await import("./cissp-site");
  for (const plansOnly of [false, true]) {
    const html = renderToStaticMarkup(createElement(CisspSite, { plansOnly }));
    for (const href of ["#main-content", "/#practice", "/exams", "#faq", "mailto:support@certpath.uk", "/privacy", "/terms", "/cookies"]) {
      assert.ok(html.includes('href="' + href + '"'), href);
    }
    assert.match(html, /class="cp-brand"/);
    assert.match(html, /Registration is currently closed/);
    assert.match(html, /Redeem a Standard code/);
    assert.match(html, /up to 30 days from campaign activation, while places last/);
    assert.match(html, /Your 30 days of CISSP Standard start when you redeem the code/);
    assert.doesNotMatch(html, /45 days|45-day/);
    assert.doesNotMatch(html, /staff-beta|href="[^"]*(sign-in|register)/);
  }
});

test("only an open cohort advertises beta registration on both public pages", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { CisspSite } = await import("./cissp-site");
  for (const plansOnly of [false,true]) {
    const html=renderToStaticMarkup(createElement(CisspSite,{plansOnly,betaOpen:true}));
    assert.ok(html.includes('href="https://beta.certpath.uk/sign-in?mode=register"'));
    assert.match(html,/30 January 2027/);
    assert.doesNotMatch(html,/registration (is )?(currently )?closed|when registration opens|checkout/i);
  }
});

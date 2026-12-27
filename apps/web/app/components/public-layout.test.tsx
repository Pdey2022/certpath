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

test("CISSP site keeps enrolment closed and walks through three samples", async () => {
  const { CisspSite } = await import("./cissp-site");
  const { fireEvent } = await import("@testing-library/react");
  render(createElement(CisspSite, {}));
  assert.ok(screen.getByText(/Registration closed/));
  assert.ok(screen.getByText("Example dashboard"));
  assert.ok(document.querySelector('a[href="mailto:support@certpath.uk"]'));
  assert.ok(document.querySelector('a[href="mailto:privacy@certpath.uk"]'));
  assert.equal(document.querySelectorAll('a[href*="sign-in"], a[href*="register"]').length,0);
  for (let i=0;i<3;i++) {
    assert.ok(screen.getByRole("button",{name:"Check answer"}).hasAttribute("disabled"));
    fireEvent.click(screen.getAllByRole("radio")[(2-i+4)%4]);
    fireEvent.click(screen.getByRole("button",{name:"Check answer"}));
    assert.ok(screen.getByText("Correct"));
    assert.equal(document.activeElement,document.querySelector(".cp-feedback"));
    assert.ok(screen.getByText("Your sample dashboard"));
    assert.equal(document.querySelectorAll("#dashboard details").length,i+1);
    if(i!==2) {
      fireEvent.click(screen.getByRole("button",{name:/Next question/}));
      assert.equal(document.activeElement,document.querySelector("#practice legend"));
    }
  }
  assert.ok(screen.getByText(/Practice complete · 3 of 3 correct/));
  assert.ok(document.querySelector('a[href="#dashboard"]'));
  assert.equal(document.querySelector(".cp-results strong")?.textContent,"3 of 3 correct");
  fireEvent.click(screen.getByRole("button",{name:/Try again/}));
  assert.ok(screen.getByText("1 / 3"));
  assert.equal(document.activeElement,document.querySelector("#practice legend"));
  assert.ok(screen.getByText("Example dashboard"));
  fireEvent.click(screen.getAllByRole("radio")[0]);
  fireEvent.click(screen.getByRole("button",{name:"Check answer"}));
  assert.equal(document.querySelector(".cp-results strong")?.textContent,"0 of 1 correct");
  assert.match(document.querySelector("#dashboard summary")?.textContent??"",/Review/);
});

test("public home and plans include navigation and contacts before hydration", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { CisspSite } = await import("./cissp-site");
  for (const plansOnly of [false, true]) {
    const html = renderToStaticMarkup(createElement(CisspSite, { plansOnly }));
    for (const href of ["#main-content", "/#practice", "/exams", "#faq", "mailto:support@certpath.uk", "mailto:privacy@certpath.uk"]) {
      assert.ok(html.includes('href="' + href + '"'), href);
    }
    assert.match(html, /id="main-content"/);
    assert.match(html, /id="faq"/);
    assert.match(html, /Registration and purchases are closed/);
    assert.match(html, /Planned code · inactive/);
    assert.match(html, /Redeem a Standard code/);
    assert.match(html, /Protected results may become unavailable/);
    assert.match(html, /Requires Standard for the full three-month term/);
    if (!plansOnly) assert.match(html, /id="practice"/);
    assert.doesNotMatch(html, /staff-beta|href="\/register/);
  }
});

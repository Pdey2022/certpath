import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { CisspSite } from "../app/components/cissp-site";
import { WorkspaceShell } from "../app/components/workspace-shell";
import { LearnerDashboard } from "../app/components/learner-dashboard";
import Operations from "../app/routes/operations";

const pause = () => new Promise(resolve => setTimeout(resolve, 40));
const check = (ok, message) => { if (!ok) throw Error(message); };
const find = selector => document.querySelector(selector);
const root = createRoot(find("#app"));
const calls = [];
window.fetch = async url => {
  calls.push(String(url));
  if (url === "/api/admin/capabilities") return Response.json({role:"manager", capabilities:["learner.lookup"]});
  return Response.json({groups:[]});
};
async function show(node) {
  root.render(node);
  await pause();
  await pause();
}
function fit(name) {
  const width = document.documentElement.scrollWidth;
  check(width <= innerWidth + 1, name + " overflow " + width);
}
async function menu(id) {
  const button = find(".od-mobile");
  check(!!find(id+" a"), id+" missing links");
  if (innerWidth <= 900) {
    button.click();
    await pause();
    check(find(id).contains(document.activeElement), id+" focus");
    fit(id);
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
    await pause();
    check(document.activeElement === button && button.getAttribute("aria-expanded")==="false", id+" escape");
  } else {
    check(find(id).offsetWidth > 0, id+" sidebar");
  }
  fit(id);
}
async function run() {
  await show(<CisspSite/>);
  fit("home");
  for (let i=0; i<10; i++) {
    check(find("#practice button").disabled, "unanswered");
    find("#practice input").click();
    await pause();
    find("#practice button").click();
    await pause();
    if (i<9) {
      check(document.activeElement===find(".cp-feedback"), "feedback focus");
      fit("feedback");
      find("#practice button").click();
      await pause();
      check(document.activeElement===find("#practice"), "next question focus");
    }
  }
  check(find(".cp-results h2")?.textContent.includes("of 10 correct"), "sample results");
  check(document.activeElement===find(".cp-results h2"), "results focus");
  check(document.querySelectorAll(".cp-marks button").length===10, "review all ten answers");
  fit("results");
  find(".cp-marks button:last-child").click();
  await pause();
  check(find(".cp-review").textContent.includes("Q10"), "review tenth question");
  fit("answer review");
  find(".cp-retry").click();
  await pause();
  check(find("#practice").textContent.includes("1 / 10"), "reset");
  check(document.activeElement===find("#practice"), "restart focus");
  await show(<CisspSite plansOnly/>);
  fit("plans");
  check(!calls.length && !find('a[href="/register"]'), "public handoff");
  await show(<MemoryRouter key="learner" initialEntries={["/app/home"]}>
    <WorkspaceShell title="Learner dashboard" mobileNavigation="learner" links={[]}><LearnerDashboard/></WorkspaceShell>
  </MemoryRouter>);
  check(document.body.textContent.includes("No active exam access"), "empty learner");
  await menu("#cp-menu");
  await show(<MemoryRouter key="staff" initialEntries={["/admin/question-editor"]}>
    <Operations><p>Editor fixture</p></Operations>
  </MemoryRouter>);
  await menu("#od-nav");
  check(!find('#od-nav a[href="/admin/payments"]') && !!find('#od-nav a[href="/admin/customers"]'), "manager navigation");
}
run().then(()=>document.body.dataset.result="passed").catch(e=>document.body.dataset.result="failed "+e.message);

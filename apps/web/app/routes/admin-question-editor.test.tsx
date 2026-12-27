import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { createElement } from "react";
import * as React from "react";
import { Window } from "happy-dom";

const browser = new Window({ url: "http://localhost/admin/question-editor" });
Object.defineProperties(globalThis, {
  window: { configurable: true, value: browser },
  document: { configurable: true, value: browser.document },
  navigator: { configurable: true, value: browser.navigator },
  HTMLElement: { configurable: true, value: browser.HTMLElement },
  HTMLInputElement: { configurable: true, value: browser.HTMLInputElement },
  HTMLSelectElement: { configurable: true, value: browser.HTMLSelectElement },
  HTMLTextAreaElement: { configurable: true, value: browser.HTMLTextAreaElement },
  Node: { configurable: true, value: browser.Node },
  Event: { configurable: true, value: browser.Event },
  MouseEvent: { configurable: true, value: browser.MouseEvent },
  React: { configurable: true, value: React },
  IS_REACT_ACT_ENVIRONMENT: { configurable: true, writable: true, value: true },
});

const { cleanup, fireEvent, render, screen, waitFor } =
  await import("@testing-library/react");
const { AdminQuestionEditor } =
  await import("./admin-question-editor");
const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

const firstContent = {
  stem: "Synthetic original question stem?",
  difficulty: "medium",
  sourceReference: "Synthetic source",
  licenseReference: "Synthetic licence",
  options: [
    { key: "A", order: 1, text: "First answer", correct: true, explanation: "First explanation." },
    { key: "B", order: 2, text: "Second answer", correct: false, explanation: "Second explanation." },
  ],
};

function revision(
  revisionId: string,
  revisionNumber: number,
  stem: string,
  workflowState = "draft",
  lockVersion = revisionNumber,
) {
  return {
    revisionId,
    questionId: "question-1",
    certificationId: "cert-1",
    examVersionId: "version-1",
    domainId: "domain-1",
    topicId: "topic-1",
    revisionNumber,
    lockVersion,
    stem,
    difficulty: firstContent.difficulty,
    sourceReference: firstContent.sourceReference,
    licenseReference: firstContent.licenseReference,
    workflowState,
    options: firstContent.options,
  };
}

function questionRow(
  id: string,
  questionKey: string,
  revisionId: string,
  revisionNumber: number,
  lockVersion = revisionNumber,
  workflowState = "draft",
) {
  return {
    id,
    questionKey,
    currentRevisionId: revisionId,
    revisionNumber,
    lockVersion,
    stem: `Question ${questionKey}`,
    workflowState,
  };
}

async function openQuestionList() {
  render(createElement(AdminQuestionEditor));
  await screen.findByRole("option", { name: /Synthetic certification/ });
  fireEvent.change(screen.getByLabelText("Certification"), { target: { value: "cert-1" } });
  await waitFor(() => assert.ok(screen.getByRole("option", { name: /Synthetic version/ })));
  fireEvent.change(screen.getByLabelText("Exam version"), { target: { value: "version-1" } });
  await waitFor(() => assert.ok(screen.getByRole("option", { name: /Synthetic domain/ })));
  fireEvent.change(screen.getByLabelText("Domain"), { target: { value: "domain-1" } });
  await waitFor(() => assert.ok(screen.getByRole("option", { name: /Synthetic topic/ })));
  fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "topic-1" } });
}

function installEditorFetch(options: {
  questions: (url: URL) => Promise<ReturnType<typeof questionRow>[]> | ReturnType<typeof questionRow>[];
  revisions: (questionId: string) => Array<{
    id: string;
    revisionNumber: number;
    workflowState: string;
    createdAt: number;
  }>;
  detail: (questionId: string, revisionId: string) => Promise<unknown> | unknown;
  correct?: (body: Record<string, unknown>) => Promise<Response> | Response;
  publication?: (questionId: string) => Promise<unknown> | unknown;
  submit?: (questionId: string, revisionId: string) => Promise<Response> | Response;
  review?: (
    questionId: string,
    revisionId: string,
    body: Record<string, unknown>,
  ) => Promise<Response> | Response;
  publish?: (
    questionId: string,
    body: Record<string, unknown>,
  ) => Promise<Response> | Response;
  retire?: (
    questionId: string,
    body: Record<string, unknown>,
  ) => Promise<Response> | Response;
}) {
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), browser.location.href);
    const path = url.pathname;
    if (path.endsWith("/csrf")) {
      return jsonResponse({ csrfToken: `v1.${"A".repeat(43)}` });
    }
    if (path === "/api/admin/content/certifications") {
      return jsonResponse({
        items: [{ id: "cert-1", slug: "synthetic", displayName: "Synthetic certification" }],
        nextCursor: null,
      });
    }
    if (path.endsWith("/exam-versions")) {
      return jsonResponse({
        items: [{ id: "version-1", versionKey: "v1", title: "Synthetic version" }],
        nextCursor: null,
      });
    }
    if (path.endsWith("/domains")) {
      return jsonResponse({
        items: [{ id: "domain-1", domainKey: "domain", title: "Synthetic domain", order: 0 }],
        nextCursor: null,
      });
    }
    if (path.endsWith("/topics")) {
      return jsonResponse({
        items: [{ id: "topic-1", topicKey: "topic", title: "Synthetic topic", order: 0 }],
        nextCursor: null,
      });
    }
    const workflowRevision = path.match(/\/questions\/([^/]+)\/revisions\/([^/]+)\/(submit|review)$/);
    if (workflowRevision && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      if (workflowRevision[3] === "submit") {
        return await (options.submit?.(workflowRevision[1], workflowRevision[2]) ??
          jsonResponse({ revisionId: workflowRevision[2] }));
      }
      return await (options.review?.(workflowRevision[1], workflowRevision[2], body) ??
        jsonResponse({ reviewId: "review-1" }, 201));
    }
    const publish = path.match(/\/questions\/([^/]+)\/publish$/);
    if (publish && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      return await (options.publish?.(publish[1], body) ??
        jsonResponse({ pointerVersion: 1 }));
    }
    const retire = path.match(/\/questions\/([^/]+)\/retire$/);
    if (retire && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      return await (options.retire?.(retire[1], body) ??
        jsonResponse({ pointerVersion: 2 }));
    }
    const publication = path.match(/\/questions\/([^/]+)\/publication$/);
    if (publication) {
      return jsonResponse(await options.publication?.(publication[1]) ?? {
        questionId: publication[1],
        publication: null,
      });
    }
    const exactRevision = path.match(/\/questions\/([^/]+)\/revisions\/([^/]+)$/);
    if (exactRevision && init?.method !== "POST") {
      return jsonResponse(await options.detail(exactRevision[1], exactRevision[2]));
    }
    const revisions = path.match(/\/questions\/([^/]+)\/revisions$/);
    if (revisions && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      return await (options.correct?.(body) ?? jsonResponse({ revisionId: "revision-new", revisionNumber: 2 }, 201));
    }
    if (revisions) {
      return jsonResponse({
        items: options.revisions(revisions[1]),
        nextCursor: null,
      });
    }
    if (path.endsWith("/questions")) {
      return jsonResponse({ items: await options.questions(url), nextCursor: null });
    }
    throw new Error(`Unexpected synthetic editor request: ${path}`);
  };
}

test("renders a neutral shell and clearly explains a missing staff session", async () => {
  globalThis.fetch = async () => jsonResponse(
    { error: { code: "unauthenticated", requestId: "synthetic-request" } },
    401,
  );
  render(createElement(AdminQuestionEditor));
  assert.ok(screen.getByRole("status").textContent?.includes("Checking the current staff session"));
  const alert = await screen.findByRole("alert");
  assert.match(alert.textContent ?? "", /session is missing, expired, or revoked/);
  assert.equal(screen.queryByLabelText("Question stem"), null);
  assert.equal(screen.queryByLabelText("Certification"), null);
});

test("requires explicit latest-revision recovery when detail shows the question advanced after listing", async () => {
  const savedVersions: unknown[] = [];
  installEditorFetch({
    questions: () => [questionRow("question-1", "SYNTHETIC-QUESTION-1", "revision-1", 1)],
    revisions: () => [
      { id: "revision-2", revisionNumber: 2, workflowState: "draft", createdAt: 2 },
      { id: "revision-1", revisionNumber: 1, workflowState: "draft", createdAt: 1 },
    ],
    detail: (questionId, revisionId) => {
      if (revisionId === "revision-1") {
        return { ...revision(revisionId, 1, firstContent.stem), lockVersion: 2 };
      }
      if (revisionId === "revision-2") {
        return { ...revision(revisionId, 2, "Latest synthetic question?"), lockVersion: 2 };
      }
      if (revisionId === "revision-3") {
        return { ...revision(revisionId, 3, "Corrected synthetic question?"), lockVersion: 3 };
      }
      throw new Error(`Unexpected revision ${questionId}/${revisionId}`);
    },
    correct: (body) => {
      savedVersions.push(body.expectedLockVersion);
      return jsonResponse({ revisionId: "revision-3", revisionNumber: 3 }, 201);
    },
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-QUESTION-1/ }));
  const stemField = await screen.findByLabelText("Question stem") as HTMLTextAreaElement;
  assert.equal(stemField.value, firstContent.stem);
  assert.match((await screen.findByRole("note")).textContent ?? "", /advanced after this revision/);
  assert.equal(screen.getByRole("button", { name: "Save correction" }).hasAttribute("disabled"), true);

  fireEvent.click(screen.getByRole("button", { name: "Load latest revision" }));
  await screen.findByText(/Loaded server revision 2/);
  assert.equal(stemField.value, firstContent.stem);
  fireEvent.click(screen.getByRole("button", { name: /Use latest revision as base/ }));
  fireEvent.change(stemField, { target: { value: "A reviewed correction to the latest revision?" } });
  fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
  await screen.findByText(/Saved as revision 3/);
  assert.deepEqual(savedVersions, [2]);
});

test("out-of-order question detail responses cannot replace the active selection", async () => {
  let resolveFirst!: (value: unknown) => void;
  const firstDetail = new Promise<unknown>((resolve) => {
    resolveFirst = resolve;
  });
  installEditorFetch({
    questions: () => [
      questionRow("question-1", "SYNTHETIC-QUESTION-1", "revision-1", 1),
      questionRow("question-2", "SYNTHETIC-QUESTION-2", "revision-2", 1),
    ],
    revisions: (questionId) => [{
      id: questionId === "question-1" ? "revision-1" : "revision-2",
      revisionNumber: 1,
      workflowState: "draft",
      createdAt: 1,
    }],
    detail: (questionId) => {
      if (questionId === "question-1") return firstDetail;
      return {
        ...revision("revision-2", 1, "Question two's exact loaded stem?"),
        questionId: "question-2",
      };
    },
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-QUESTION-1/ }));
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-QUESTION-2/ }));
  const stemField = await screen.findByLabelText("Question stem") as HTMLTextAreaElement;
  await waitFor(() => assert.equal(stemField.value, "Question two's exact loaded stem?"));

  resolveFirst({
    ...revision("revision-1", 1, "Question one's late response stem?"),
    questionId: "question-1",
  });
  await waitFor(() => assert.equal(stemField.value, "Question two's exact loaded stem?"));
  assert.match(screen.getByRole("heading", { name: /Edit SYNTHETIC-QUESTION-2/ }).textContent ?? "", /QUESTION-2/);
});

test("out-of-order question search results cannot replace the newest query", async () => {
  let resolveFirstSearch!: (items: ReturnType<typeof questionRow>[]) => void;
  const firstSearch = new Promise<ReturnType<typeof questionRow>[]>((resolve) => {
    resolveFirstSearch = resolve;
  });
  installEditorFetch({
    questions: (url) => {
      const search = url.searchParams.get("search");
      if (search === "alpha") return firstSearch;
      if (search === "beta") {
        return [questionRow("question-beta", "SYNTHETIC-BETA", "revision-beta", 1)];
      }
      return [];
    },
    revisions: () => [],
    detail: () => {
      throw new Error("No revision details are expected in the search test");
    },
  });

  await openQuestionList();
  await screen.findByText("No questions match this topic and search.");
  const search = screen.getByLabelText("Find by question key or stem");
  fireEvent.change(search, { target: { value: "alpha" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  fireEvent.change(search, { target: { value: "beta" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await screen.findByRole("button", { name: /SYNTHETIC-BETA/ });

  resolveFirstSearch([
    questionRow("question-alpha", "SYNTHETIC-ALPHA", "revision-alpha", 1),
  ]);
  await waitFor(() => {
    assert.ok(screen.getByRole("button", { name: /SYNTHETIC-BETA/ }));
    assert.equal(screen.queryByRole("button", { name: /SYNTHETIC-ALPHA/ }), null);
  });
});

test("out-of-order exact revision loads cannot replace the selected revision", async () => {
  let resolveOlderRevision!: (detail: unknown) => void;
  const olderRevision = new Promise<unknown>((resolve) => {
    resolveOlderRevision = resolve;
  });
  installEditorFetch({
    questions: () => [questionRow("question-1", "SYNTHETIC-QUESTION-1", "revision-3", 3)],
    revisions: () => [
      { id: "revision-3", revisionNumber: 3, workflowState: "draft", createdAt: 3 },
      { id: "revision-2", revisionNumber: 2, workflowState: "draft", createdAt: 2 },
      { id: "revision-1", revisionNumber: 1, workflowState: "draft", createdAt: 1 },
    ],
    detail: (_questionId, revisionId) => {
      if (revisionId === "revision-1") return olderRevision;
      return {
        ...revision(revisionId, revisionId === "revision-3" ? 3 : 2, `Loaded ${revisionId}?`),
        lockVersion: 3,
      };
    },
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-QUESTION-1/ }));
  await screen.findByLabelText("Exact revision");
  const revisionSelect = screen.getByLabelText("Exact revision");
  fireEvent.change(revisionSelect, { target: { value: "revision-1" } });
  fireEvent.change(revisionSelect, { target: { value: "revision-2" } });
  const stemField = await screen.findByLabelText("Question stem") as HTMLTextAreaElement;
  await waitFor(() => assert.equal(stemField.value, "Loaded revision-2?"));

  resolveOlderRevision({
    ...revision("revision-1", 1, "Late revision 1 response?"),
    lockVersion: 3,
  });
  await waitFor(() => assert.equal(stemField.value, "Loaded revision-2?"));
  assert.ok(screen.getByRole("option", { name: "Revision 2 · draft", selected: true }));
});

test("a save response cannot overwrite a different question selected while it is in flight", async () => {
  let resolveSave!: (response: Response) => void;
  const pendingSave = new Promise<Response>((resolve) => {
    resolveSave = resolve;
  });
  installEditorFetch({
    questions: () => [
      questionRow("question-1", "SYNTHETIC-QUESTION-1", "revision-1", 1),
      questionRow("question-2", "SYNTHETIC-QUESTION-2", "revision-2", 1),
    ],
    revisions: (questionId) => [{
      id: questionId === "question-1" ? "revision-1" : "revision-2",
      revisionNumber: 1,
      workflowState: "draft",
      createdAt: 1,
    }],
    detail: (questionId, revisionId) => ({
      ...revision(revisionId, 1, questionId === "question-1"
        ? "Question one's loaded stem?"
        : "Question two's loaded stem?"),
      questionId,
    }),
    correct: () => pendingSave,
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-QUESTION-1/ }));
  const stemField = await screen.findByLabelText("Question stem") as HTMLTextAreaElement;
  fireEvent.change(stemField, { target: { value: "Question one's pending correction?" } });
  fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
  await screen.findByRole("button", { name: "Saving…" });

  fireEvent.click(screen.getByRole("button", { name: /SYNTHETIC-QUESTION-2/ }));
  await waitFor(() => assert.equal(stemField.value, "Question two's loaded stem?"));
  resolveSave(jsonResponse({ revisionId: "revision-created", revisionNumber: 2 }, 201));
  await waitFor(() => assert.equal(stemField.value, "Question two's loaded stem?"));
  assert.match(screen.getByRole("heading", { name: /Edit SYNTHETIC-QUESTION-2/ }).textContent ?? "", /QUESTION-2/);
});

test("keeps edits after a stale correction and retries only after explicitly loading the latest revision", async () => {
  let correctionCalls = 0;
  const correctionPayloads: Record<string, unknown>[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), browser.location.href);
    if (url.pathname.endsWith("/csrf")) {
      return jsonResponse({ csrfToken: `v1.${"A".repeat(43)}` });
    }
    if (url.pathname === "/api/admin/content/certifications") {
      return jsonResponse({
        items: [{ id: "cert-1", slug: "synthetic", displayName: "Synthetic certification" }],
        nextCursor: null,
      });
    }
    if (url.pathname.endsWith("/exam-versions")) {
      return jsonResponse({
        items: [{ id: "version-1", versionKey: "v1", title: "Synthetic version" }],
        nextCursor: null,
      });
    }
    if (url.pathname.endsWith("/domains")) {
      return jsonResponse({
        items: [{ id: "domain-1", domainKey: "domain", title: "Synthetic domain", order: 0 }],
        nextCursor: null,
      });
    }
    if (url.pathname.endsWith("/topics")) {
      return jsonResponse({
        items: [{ id: "topic-1", topicKey: "topic", title: "Synthetic topic", order: 0 }],
        nextCursor: null,
      });
    }
    if (url.pathname.endsWith("/publication")) {
      return jsonResponse({
        questionId: "question-1",
        publication: null,
      });
    }
    if (url.pathname.endsWith("/questions") && init?.method !== "POST") {
      return jsonResponse({
        items: [{
          id: "question-1",
          questionKey: "SYNTHETIC-QUESTION-1",
          currentRevisionId: correctionCalls > 1 ? "revision-3" : "revision-1",
          revisionNumber: correctionCalls > 1 ? 3 : 1,
          lockVersion: correctionCalls > 1 ? 3 : 1,
          stem: correctionCalls > 1 ? "My unsaved revised stem?" : firstContent.stem,
          workflowState: "draft",
        }],
        nextCursor: null,
      });
    }
    if (url.pathname.endsWith("/questions/question-1/revisions") && init?.method !== "POST") {
      if (correctionCalls === 1) {
        return jsonResponse({
          items: [
            { id: "revision-2", revisionNumber: 2, workflowState: "draft", createdAt: 2 },
            { id: "revision-1", revisionNumber: 1, workflowState: "draft", createdAt: 1 },
          ],
          nextCursor: null,
        });
      }
      if (correctionCalls === 2) {
        return jsonResponse({
          items: [
            { id: "revision-3", revisionNumber: 3, workflowState: "draft", createdAt: 3 },
            { id: "revision-2", revisionNumber: 2, workflowState: "draft", createdAt: 2 },
            { id: "revision-1", revisionNumber: 1, workflowState: "draft", createdAt: 1 },
          ],
          nextCursor: null,
        });
      }
      return jsonResponse({
        items: [{ id: "revision-1", revisionNumber: 1, workflowState: "draft", createdAt: 1 }],
        nextCursor: null,
      });
    }
    if (url.pathname.endsWith("/questions/question-1/revisions/revision-1")) {
      return jsonResponse(revision("revision-1", 1, firstContent.stem));
    }
    if (url.pathname.endsWith("/questions/question-1/revisions/revision-2")) {
      return jsonResponse(revision("revision-2", 2, "Concurrent server revision stem?"));
    }
    if (url.pathname.endsWith("/questions/question-1/revisions/revision-3")) {
      return jsonResponse(revision("revision-3", 3, "My unsaved revised stem?"));
    }
    if (url.pathname.endsWith("/questions/question-1/revisions/revision-4")) {
      return jsonResponse(revision("revision-4", 4, "My unsaved revised stem?"));
    }
    if (url.pathname.endsWith("/questions/question-1/revisions") && init?.method === "POST") {
      correctionPayloads.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      correctionCalls += 1;
      if (correctionCalls === 1) {
        return jsonResponse(
          { error: { code: "conflict", requestId: "synthetic-conflict" } },
          409,
        );
      }
      return jsonResponse(
        { error: { code: "conflict", requestId: "later-synthetic-conflict" } },
        409,
      );
    }
    throw new Error(`Unexpected synthetic editor request: ${url.pathname}`);
  };

  render(createElement(AdminQuestionEditor));
  await screen.findByRole("option", { name: /Synthetic certification/ });
  fireEvent.change(screen.getByLabelText("Certification"), { target: { value: "cert-1" } });
  await waitFor(() => assert.ok(screen.getByRole("option", { name: /Synthetic version/ })));
  fireEvent.change(screen.getByLabelText("Exam version"), { target: { value: "version-1" } });
  await waitFor(() => assert.ok(screen.getByRole("option", { name: /Synthetic domain/ })));
  fireEvent.change(screen.getByLabelText("Domain"), { target: { value: "domain-1" } });
  await waitFor(() => assert.ok(screen.getByRole("option", { name: /Synthetic topic/ })));
  fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "topic-1" } });
  const questionChoice = await screen.findByRole("button", { name: /SYNTHETIC-QUESTION-1/ });
  fireEvent.click(questionChoice);
  const stemField = await screen.findByLabelText("Question stem") as HTMLTextAreaElement;
  fireEvent.change(stemField, { target: { value: "My unsaved revised stem?" } });
  fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
  const staleNotice = await screen.findByRole("alert");
  assert.match(staleNotice.textContent ?? "", /changed since it was loaded/);
  assert.equal(stemField.value, "My unsaved revised stem?");

  fireEvent.click(screen.getByRole("button", { name: "Load latest revision" }));
  await screen.findByText("Concurrent server revision stem?");
  assert.equal(stemField.value, "My unsaved revised stem?");
  fireEvent.click(screen.getByRole("button", { name: /Use latest revision as base/ }));
  assert.equal(stemField.value, "My unsaved revised stem?");
  fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
  const secondStaleNotice = await screen.findByRole("alert");
  assert.match(secondStaleNotice.textContent ?? "", /changed since it was loaded/);
  assert.equal(stemField.value, "My unsaved revised stem?");
  assert.equal(correctionCalls, 2);
  assert.equal(correctionPayloads[1]?.expectedLockVersion, 2);
  assert.equal(
    (correctionPayloads[1]?.content as { stem?: string } | undefined)?.stem,
    "My unsaved revised stem?",
  );
});

test("refreshes exact revision history and question summary after publish, replacement, and retirement", async () => {
  const revisionStates = new Map([
    ["revision-1", "approved"],
    ["revision-2", "approved"],
  ]);
  let currentRevisionId = "revision-2";
  let publication: {
    revisionId: string;
    state: "published" | "retired";
    pointerVersion: number;
    changedAt: number;
  } | null = null;
  const questionSummary = () => questionRow(
    "question-1",
    "SYNTHETIC-WORKFLOW",
    currentRevisionId,
    2,
    2,
    revisionStates.get(currentRevisionId),
  );
  installEditorFetch({
    questions: () => [questionSummary()],
    revisions: () => [2, 1].map((revisionNumber) => ({
      id: `revision-${revisionNumber}`,
      revisionNumber,
      workflowState: revisionStates.get(`revision-${revisionNumber}`)!,
      createdAt: revisionNumber,
    })),
    detail: (_questionId, revisionId) => revision(
      revisionId,
      revisionId === "revision-1" ? 1 : 2,
      `Synthetic revision ${revisionId.slice(-1)} stem?`,
      revisionStates.get(revisionId)!,
      2,
    ),
    publication: (questionId) => ({ questionId, publication }),
    publish: (_questionId, body) => {
      if (publication) {
        revisionStates.set(publication.revisionId, "superseded");
      }
      const revisionId = String(body.revisionId);
      revisionStates.set(revisionId, "published");
      const pointerVersion = (publication?.pointerVersion ?? 0) + 1;
      publication = {
        revisionId,
        state: "published",
        pointerVersion,
        changedAt: pointerVersion * 10,
      };
      return jsonResponse({ pointerVersion });
    },
    retire: () => {
      assert.ok(publication);
      revisionStates.set(publication.revisionId, "retired");
      const pointerVersion = publication.pointerVersion + 1;
      publication = {
        revisionId: publication.revisionId,
        state: "retired",
        pointerVersion,
        changedAt: pointerVersion * 10,
      };
      return jsonResponse({ pointerVersion });
    },
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-WORKFLOW/ }));
  fireEvent.change(await screen.findByLabelText("Exact revision"), { target: { value: "revision-1" } });
  await screen.findByText((_, node) =>
    node?.tagName === "P" &&
    node.textContent?.trim().replace(/\s+/g, " ") === "Exact revision 1: approved",
  );
  const firstStem = screen.getByLabelText("Question stem") as HTMLTextAreaElement;
  fireEvent.change(firstStem, { target: { value: "Unsaved field value during first publish." } });
  fireEvent.click(screen.getByRole("button", { name: "Publish approved revision" }));
  await screen.findByText(/Revision 1 is published/);
  assert.match(screen.getByText(/Exact revision 1:/).textContent ?? "", /published/);
  assert.ok(screen.getByText(/revision 1 · pointer version 1/));
  assert.equal(firstStem.value, "Unsaved field value during first publish.");
  assert.ok(screen.getByRole("option", { name: "Revision 1 · published" }));
  assert.match(
    screen.getByRole("button", { name: /SYNTHETIC-WORKFLOW/ }).textContent ?? "",
    /Revision 2 · approved/,
  );

  fireEvent.change(screen.getByLabelText("Exact revision"), { target: { value: "revision-2" } });
  await screen.findByText((_, node) =>
    node?.tagName === "P" &&
    node.textContent?.trim().replace(/\s+/g, " ") === "Exact revision 2: approved",
  );
  fireEvent.click(screen.getByRole("button", { name: "Replace published revision" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm replacement" }));
  await screen.findByText(/Revision 2 is published/);
  assert.match(screen.getByText(/Exact revision 2:/).textContent ?? "", /published/);
  assert.ok(screen.getByText(/revision 2 · pointer version 2/));
  assert.ok(screen.getByRole("option", { name: "Revision 1 · superseded" }));
  assert.ok(screen.getByRole("option", { name: "Revision 2 · published" }));
  assert.match(
    screen.getByRole("button", { name: /SYNTHETIC-WORKFLOW/ }).textContent ?? "",
    /Revision 2 · published/,
  );

  fireEvent.click(screen.getByRole("button", { name: "Retire published question" }));
  assert.ok(screen.getByRole("group", { name: "Confirm retirement" }));
  assert.match(screen.getByText(/removes the question from future selection/).textContent ?? "", /keeps its publication and revision history/);
  fireEvent.click(screen.getByRole("button", { name: "Confirm retirement" }));
  await screen.findByText(/question was retired from future selection/);
  assert.match(screen.getByText(/Exact revision 2:/).textContent ?? "", /retired/);
  assert.ok(screen.getByText(/revision 2 · pointer version 3/));
  assert.ok(screen.getByRole("option", { name: "Revision 2 · retired" }));
  assert.match(
    screen.getByRole("button", { name: /SYNTHETIC-WORKFLOW/ }).textContent ?? "",
    /Revision 2 · retired/,
  );
});

test("a successful retirement with a failed refresh offers recovery without resubmitting and preserves edits and notes", async () => {
  const revisionStates = new Map([
    ["revision-1", "published"],
    ["revision-2", "submitted"],
  ]);
  let publicationReads = 0;
  let retireCalls = 0;
  const publication = {
    revisionId: "revision-1",
    state: "published" as const,
    pointerVersion: 1,
    changedAt: 10,
  };
  let currentPublication: typeof publication | {
    revisionId: string;
    state: "retired";
    pointerVersion: number;
    changedAt: number;
  } = publication;
  installEditorFetch({
    questions: () => [
      questionRow(
        "question-1",
        "SYNTHETIC-REFRESH-FAILURE",
        "revision-2",
        2,
        2,
        revisionStates.get("revision-2"),
      ),
    ],
    revisions: () => [2, 1].map((revisionNumber) => ({
      id: `revision-${revisionNumber}`,
      revisionNumber,
      workflowState: revisionStates.get(`revision-${revisionNumber}`)!,
      createdAt: revisionNumber,
    })),
    detail: (_questionId, revisionId) => revision(
      revisionId,
      revisionId === "revision-1" ? 1 : 2,
      `Synthetic revision ${revisionId.slice(-1)} stem?`,
      revisionStates.get(revisionId)!,
      2,
    ),
    publication: (questionId) => {
      publicationReads += 1;
      if (publicationReads === 2) throw new Error("Synthetic publication refresh failure.");
      return { questionId, publication: currentPublication };
    },
    retire: () => {
      retireCalls += 1;
      revisionStates.set("revision-1", "retired");
      currentPublication = {
        revisionId: "revision-1",
        state: "retired",
        pointerVersion: 2,
        changedAt: 20,
      };
      return jsonResponse({ pointerVersion: 2 });
    },
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-REFRESH-FAILURE/ }));
  const stem = await screen.findByLabelText("Question stem") as HTMLTextAreaElement;
  fireEvent.change(stem, { target: { value: "Keep my unsaved question edit." } });
  const notes = await screen.findByLabelText("Review notes") as HTMLTextAreaElement;
  fireEvent.change(notes, { target: { value: "Keep my unsaved review notes." } });
  fireEvent.click(screen.getByRole("button", { name: "Retire published question" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm retirement" }));

  await screen.findByText(/Retirement was saved, but the editor could not refresh/);
  assert.equal(stem.value, "Keep my unsaved question edit.");
  assert.equal(notes.value, "Keep my unsaved review notes.");
  assert.equal(retireCalls, 1);
  assert.ok(screen.getByRole("button", { name: "Refresh saved workflow state" }));
  assert.equal(screen.getByRole("button", { name: "Retire published question" }).hasAttribute("disabled"), true);

  fireEvent.click(screen.getByRole("button", { name: "Refresh saved workflow state" }));
  await screen.findByText(/Workflow state refreshed/);
  assert.ok(screen.getByText(/revision 1 · pointer version 2/));
  assert.ok(screen.getByRole("option", { name: "Revision 1 · retired" }));
  assert.match(screen.getByText(/Exact revision 2:/).textContent ?? "", /submitted/);
  assert.equal(stem.value, "Keep my unsaved question edit.");
  assert.equal(notes.value, "Keep my unsaved review notes.");
  assert.equal(retireCalls, 1);
});

test("review conflicts preserve notes and require refresh before deliberate retry", async () => {
  let reviewCalls = 0;
  let workflowState = "submitted";
  installEditorFetch({
    questions: () => [questionRow("question-1", "SYNTHETIC-REVIEW-CONFLICT", "revision-1", 1)],
    revisions: () => [{
      id: "revision-1",
      revisionNumber: 1,
      workflowState,
      createdAt: 1,
    }],
    detail: (_questionId, revisionId) =>
      revision(revisionId, 1, firstContent.stem, workflowState),
    review: (_questionId, _revisionId, body) => {
      reviewCalls += 1;
      if (reviewCalls === 1) {
        return jsonResponse(
          { error: { code: "conflict", requestId: "review-conflict" } },
          409,
        );
      }
      workflowState = String(body.decision);
      return jsonResponse({ reviewId: "review-retry" }, 201);
    },
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-REVIEW-CONFLICT/ }));
  const notes = await screen.findByLabelText("Review notes") as HTMLTextAreaElement;
  fireEvent.change(notes, { target: { value: "Keep these notes after a conflict." } });
  fireEvent.click(screen.getByRole("button", { name: "Approve exact revision" }));
  await screen.findByText(/Review state changed on the server/);
  assert.equal(notes.value, "Keep these notes after a conflict.");
  assert.equal(reviewCalls, 1);
  fireEvent.click(screen.getByRole("button", { name: "Refresh workflow and publication state" }));
  await screen.findByText(/Workflow state refreshed/);
  assert.equal(notes.value, "Keep these notes after a conflict.");
  assert.equal(reviewCalls, 1);
  fireEvent.click(screen.getByRole("button", { name: "Approve exact revision" }));
  await screen.findByText((_, node) =>
    node?.tagName === "P" &&
    node.textContent?.trim().replace(/\s+/g, " ") === "Exact revision 1: approved",
  );
  assert.equal(reviewCalls, 2);
});

test("publication conflicts retain the selected form and require refreshed pointer confirmation", async () => {
  let publication = {
    revisionId: "revision-older",
    state: "published" as const,
    pointerVersion: 2,
    changedAt: 10,
  };
  let publishCalls = 0;
  installEditorFetch({
    questions: () => [questionRow("question-1", "SYNTHETIC-PUBLISH-CONFLICT", "revision-1", 1)],
    revisions: () => [{
      id: "revision-1",
      revisionNumber: 1,
      workflowState: "approved",
      createdAt: 1,
    }],
    detail: (_questionId, revisionId) =>
      revision(revisionId, 1, "The approved exact revision stem?", "approved"),
    publication: (questionId) => ({ questionId, publication }),
    publish: (_questionId, body) => {
      publishCalls += 1;
      if (publishCalls === 1) {
        publication = { ...publication, revisionId: "revision-concurrent", pointerVersion: 3 };
        return jsonResponse(
          { error: { code: "conflict", requestId: "publish-conflict" } },
          409,
        );
      }
      assert.equal(body.expectedPointerVersion, 3);
      publication = {
        revisionId: String(body.revisionId),
        state: "published",
        pointerVersion: 4,
        changedAt: 20,
      };
      return jsonResponse({ pointerVersion: 4 });
    },
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-PUBLISH-CONFLICT/ }));
  const stem = await screen.findByLabelText("Question stem") as HTMLTextAreaElement;
  assert.equal(stem.value, "The approved exact revision stem?");
  fireEvent.click(screen.getByRole("button", { name: "Replace published revision" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm replacement" }));
  await screen.findByText(/Publication state changed on the server/);
  assert.equal(stem.value, "The approved exact revision stem?");
  assert.equal(publishCalls, 1);
  fireEvent.click(screen.getByRole("button", { name: "Refresh workflow and publication state" }));
  await screen.findByText(/Workflow state refreshed/);
  assert.ok(screen.getByText(/pointer version 3/));
  assert.equal(publishCalls, 1);
  fireEvent.click(screen.getByRole("button", { name: "Replace published revision" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm replacement" }));
  await screen.findByText(/pointer version 4/);
  assert.equal(publishCalls, 2);
});

test("a late publication refresh cannot overwrite the newly selected question", async () => {
  let publicationReads = 0;
  let resolvePublication!: (publication: unknown) => void;
  const pendingPublication = new Promise<unknown>((resolve) => {
    resolvePublication = resolve;
  });
  installEditorFetch({
    questions: () => [
      questionRow("question-1", "SYNTHETIC-FIRST-PUBLISH", "revision-1", 1, 1, "approved"),
      questionRow("question-2", "SYNTHETIC-SECOND-PUBLISH", "revision-2", 1, 1, "approved"),
    ],
    revisions: (questionId) => [{
      id: questionId === "question-1" ? "revision-1" : "revision-2",
      revisionNumber: 1,
      workflowState: "approved",
      createdAt: 1,
    }],
    detail: (questionId, revisionId) => ({
      ...revision(
        revisionId,
        1,
        questionId === "question-1" ? "First approved revision?" : "Second approved revision?",
        "approved",
      ),
      questionId,
    }),
    publication: (questionId) => {
      if (questionId !== "question-1") return { questionId, publication: null };
      publicationReads += 1;
      return publicationReads === 1
        ? { questionId, publication: null }
        : pendingPublication;
    },
    publish: () => jsonResponse({ pointerVersion: 1 }),
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-FIRST-PUBLISH/ }));
  await screen.findByRole("button", { name: "Publish approved revision" });
  fireEvent.click(screen.getByRole("button", { name: "Publish approved revision" }));
  await waitFor(() => assert.equal(publicationReads, 2));

  fireEvent.click(screen.getByRole("button", { name: /SYNTHETIC-SECOND-PUBLISH/ }));
  await screen.findByText((_, node) =>
    node?.tagName === "P" &&
    node.textContent?.trim().replace(/\s+/g, " ") === "Exact revision 1: approved",
  );
  resolvePublication({
    questionId: "question-1",
    publication: {
      revisionId: "revision-1",
      state: "published",
      pointerVersion: 1,
      changedAt: 10,
    },
  });

  await waitFor(() => {
    assert.ok(screen.getByRole("heading", { name: "Edit SYNTHETIC-SECOND-PUBLISH" }));
    assert.ok(screen.getByText("This question has no publication pointer yet."));
    assert.equal(screen.queryByText(/pointer version 1/), null);
  });
});

test("a late review submission cannot change another selected question", async () => {
  let resolveSubmit!: (response: Response) => void;
  const pendingSubmit = new Promise<Response>((resolve) => {
    resolveSubmit = resolve;
  });
  installEditorFetch({
    questions: () => [
      questionRow("question-1", "SYNTHETIC-FIRST", "revision-1", 1),
      questionRow("question-2", "SYNTHETIC-SECOND", "revision-2", 1),
    ],
    revisions: (questionId) => [{
      id: questionId === "question-1" ? "revision-1" : "revision-2",
      revisionNumber: 1,
      workflowState: "draft",
      createdAt: 1,
    }],
    detail: (questionId, revisionId) => ({
      ...revision(
        revisionId,
        1,
        questionId === "question-1" ? "First question revision stem?" : "Second question revision stem?",
      ),
      questionId,
    }),
    submit: (questionId) =>
      questionId === "question-1"
        ? pendingSubmit
        : jsonResponse({ revisionId: "revision-2" }),
  });

  await openQuestionList();
  fireEvent.click(await screen.findByRole("button", { name: /SYNTHETIC-FIRST/ }));
  await screen.findByRole("button", { name: "Submit saved revision for review" });
  fireEvent.click(screen.getByRole("button", { name: "Submit saved revision for review" }));
  await screen.findByRole("button", { name: "Updating workflow…" });

  fireEvent.click(screen.getByRole("button", { name: /SYNTHETIC-SECOND/ }));
  const stem = await screen.findByLabelText("Question stem") as HTMLTextAreaElement;
  await waitFor(() => assert.equal(stem.value, "Second question revision stem?"));
  resolveSubmit(jsonResponse({ revisionId: "revision-1" }));
  await waitFor(() => {
    assert.equal(stem.value, "Second question revision stem?");
    assert.ok(screen.getByRole("button", { name: "Submit saved revision for review" }));
  });
  assert.ok(screen.getByRole("heading", { name: /Edit SYNTHETIC-SECOND/ }));
});

const { MemoryRouter } = await import("react-router");
const { default: AdminWorkspace } = await import("./admin");
function workspace(path: string) {
  return render(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(AdminWorkspace),
    ),
  );
}
test("manager cannot display payments using the preview role query", async () => {
  const paths: string[] = [];
  globalThis.fetch = async (url) => {
    paths.push(String(url));
    return jsonResponse({ role: "manager", capabilities: ["learner.lookup"] });
  };
  workspace("/admin/payments?demoRole=global-admin");
  await screen.findByText(/This section is unavailable/);
  assert.deepEqual(paths, ["/api/admin/capabilities"]);
  assert.equal(screen.queryByText("Payments"), null);
});
test("payment lookup uses CSRF and only displays the masked record", async () => {
  const sent: string[] = [];
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (path.endsWith("/capabilities"))
      return jsonResponse({
        role: "global_admin",
        capabilities: ["commerce.read", "learner.lookup", "learner.deactivate"],
      });
    if (path.includes("/operations?"))
      return jsonResponse({
        asOf: 1000,
        learners: 1,
        activeStudents: 1,
        activity: [], revenue: [],
        coverage: [],
        totals: [],
        more: false,
        orders: [
          {
            id: "chk_sample",
            exam: "CISSP",
            sku: "standard-3m",
            provider: "stripe-test",
            status: "paid",
            created: 1000,
            paid: 2000,
            amount: 5900,
            currency: "USD",
            linked: true,
          },
        ],
      });
    const csrfToken = "v1." + "a".repeat(43);
    if (path.endsWith("/csrf")) return jsonResponse({ csrfToken });
    if (path.endsWith("/learners/lookup")) {
      assert.equal(init?.method, "POST");
      assert.equal(new Headers(init.headers).get("X-CSRF-Token"), csrfToken);
      sent.push(String(init.body));
      return jsonResponse({
        items: [
          {
            userId: "example",
            accountStatus: "active",
            maskedContact: "t***@example.test",
            contactKind: null,
            emailVerified: null,
            memberships: [],
            membershipsTruncated: false,
            attemptCounts: { practice: 1, mock: 0 },
            lastActivityAt: null,
            createdAt: 1000,
          },
        ],
      });
    }
    throw Error("Unexpected operation");
  };
  workspace("/admin/payments");
  await screen.findByText("USD 59.00");
  fireEvent.click(screen.getByRole("button", { name: "Find student" }));
  assert.equal(sent.length, 0);
  fireEvent.click(screen.getByRole("button", { name: "Find student" }));
  await screen.findByText("t***@example.test");
  assert.deepEqual(sent, [JSON.stringify({ checkoutId: "chk_sample" })]);
  fireEvent.click(screen.getByRole("button", { name: "Deactivate account…" }));
  assert.ok(
    screen
      .getByRole("button", { name: "Confirm deactivation" })
      .hasAttribute("disabled"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  assert.equal(screen.queryByText("Confirm deactivation"), null);
});

test("overview isolates revenue periods and providers and exposes navigation controls", async () => {
  const now = 20000 * 86400000;
  globalThis.fetch = async (url) => String(url).endsWith("/capabilities")
    ? jsonResponse({role:"global_admin", capabilities:["commerce.read"]})
    : jsonResponse({
      asOf: now, learners: 2, activeStudents: 1, totals: [], orders: [], more:false,
      coverage:[{certificationId:"cert1",exam:"CISSP",feature:"standard",students:1,expiring:0}],
      activity:[{at:now,kind:"practice",exam:"CISSP"}],
      revenue:[
        {day:19990,provider:"stripe-test",currency:"USD",amount:1000},
        {day:19999,provider:"other",currency:"GBP",amount:4500},
        {day:20000,provider:"stripe-test",currency:"USD",amount:5900},
      ],
    });
  workspace("/admin");
  await screen.findByText("CISSP practice started");
  assert.ok(screen.getByText("$59.00"));
  fireEvent.change(screen.getByLabelText("Revenue period"), {target:{value:"30"}});
  assert.ok(screen.getByText("$69.00"));
  fireEvent.change(screen.getByLabelText("Payment provider and currency"), {target:{value:"1"}});
  assert.ok(screen.getByText("£45.00"));
  fireEvent.click(screen.getByLabelText("Collapse navigation"));
  assert.equal(screen.getByLabelText("Expand navigation").getAttribute("aria-expanded"),"false");
});

test("pricing requires an explicit confirmation and sends the version and CSRF", async () => {
  const sent: unknown[] = [];
  const csrfToken = "v1." + "a".repeat(43);
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (path.endsWith("/capabilities"))
      return jsonResponse({
        role: "global_admin",
        capabilities: ["commerce.read", "access.grant"],
      });
    if (path.endsWith("/csrf")) return jsonResponse({ csrfToken });
    assert.equal(new Headers(init?.headers).get("X-CSRF-Token"), csrfToken);
    if (path.endsWith("/tools/change")) {
      sent.push(JSON.parse(String(init?.body)));
      return jsonResponse({ applied: true });
    }
    return jsonResponse({
      exams: [],
      more: false,
      rows: [
        {
          id: "standard-3m",
          title: "Standard",
          detail: "USD 59.00 at checkout",
          status: "CISSP",
          examId: "exam",
          at: null,
          version: 3,
          cents: 5900,
          discount: 0,
        },
      ],
    });
  };
  workspace("/admin/prices");
  fireEvent.click(await screen.findByText("Edit price"));
  assert.equal(sent.length, 0);
  fireEvent.change(screen.getByLabelText("Discount (%)"), {
    target: { value: "20" },
  });
  await screen.findByText(/New checkout · USD 47.20/);
  fireEvent.change(screen.getByLabelText("Reason"), {
    target: { value: "promotion" },
  });
  assert.equal(
    screen.getByText("Confirm edit price").hasAttribute("disabled"),
    false,
  );
  fireEvent.submit(screen.getByText("Confirm edit price").closest("form")!);
  await screen.findByText(/Saved to the audit log/);
  assert.deepEqual(sent, [
    {
      action: "price",
      target: "standard-3m",
      cents: 5900,
      discount: 20,
      reason: "promotion",
      examId: "exam",
      version: 3,
    },
  ]);
});

test("Learning scopes reports and simulates without exceeding published stock", async () => {
  globalThis.fetch = async (url) => {
    const path = new URL(String(url), "http://localhost").pathname;
    if (path.endsWith("/capabilities")) return jsonResponse({role:"manager",capabilities:["learner.lookup"]});
    if (path.endsWith("/certifications")) return jsonResponse({items:[{id:"cert-1",slug:"synthetic",displayName:"Synthetic certification"}],nextCursor:null});
    if (path.endsWith("/exam-versions")) return jsonResponse({items:[{id:"version-1",versionKey:"v1",title:"Synthetic version"}],nextCursor:null});
    assert.equal(path,"/api/admin/content/certifications/cert-1/exam-versions/version-1/learning");
    return jsonResponse({domains:[{id:"one",title:"Controls",total:2,medium:1,hard:1,easy:0,answers:10,correct:7}],review:[],readiness:{students:2,ready:1,average:68}});
  };
  workspace("/admin/learning");
  await screen.findByText("Synthetic certification");
  fireEvent.change(screen.getByLabelText("Certification"),{target:{value:"cert-1"}});
  await screen.findByText(/Synthetic version/);
  fireEvent.change(screen.getByLabelText("Exam version"),{target:{value:"version-1"}});
  await screen.findByText("70%");
  assert.equal(screen.queryByText("Simulate correct"), null);
  fireEvent.change(screen.getByLabelText("Questions"),{target:{value:"2"}});
  fireEvent.click(screen.getByText("Simulate correct"));
  await screen.findByText(/Question 2 of 2 · Controls · hard/);
  fireEvent.click(screen.getByText("Simulate incorrect"));
  await screen.findByText("Preview complete");
});

test("bank opens the exact review revision without a topic selection", async () => {
  const { MemoryRouter } = await import("react-router");
  const { default: Bank } = await import("./admin-question-editor");
  installEditorFetch({
    questions: () => [],
    revisions: () => [{id:"revision-1",revisionNumber:1,workflowState:"submitted",createdAt:100}],
    detail: () => revision("revision-1",1,"Synthetic review stem","submitted"),
  });
  const fallback = globalThis.fetch;
  const group = {certificationId:"cert-1",certification:"Synthetic exam",examVersionId:"version-1",
    version:"Synthetic version",domainId:"domain-1",domain:"Risk",topicId:"topic-1",topic:"Example",
    difficulty:"medium",workflowState:"submitted"};
  let params = new URLSearchParams();
  globalThis.fetch = async (input,init) => {
    const url = new URL(String(input),browser.location.href);
    if(url.pathname.endsWith("/capabilities"))return jsonResponse({role:"manager",capabilities:[]});
    if(url.pathname.endsWith("/bank")){
      params = url.searchParams;
      return jsonResponse({items:[{...questionRow("question-1","TEST-KEY","revision-1",1),...group}],
        nextCursor:null,coverage:[],groups:[{...group,count:1}]});
    }
    return fallback(input,init);
  };
  render(createElement(MemoryRouter,{initialEntries:["/admin/question-editor"]},createElement(Bank)));
  await screen.findByText("TEST-KEY");
  assert.equal(screen.queryByRole("link",{name:"Payments"}),null);
  fireEvent.change(screen.getByLabelText(/Search by ID/),{target:{value:"TEST-KEY"}});
  fireEvent.click(screen.getByRole("button",{name:"Search"}));
  await waitFor(()=>assert.equal(params.get("search"),"TEST-KEY"));
  fireEvent.click(screen.getByRole("button",{name:"Review queue"}));
  await waitFor(()=>assert.equal(params.get("workflowState"),"submitted"));
  fireEvent.click(await screen.findByRole("button",{name:"Open TEST-KEY"}));
  await waitFor(()=>assert.equal((screen.getByLabelText("Question stem") as HTMLTextAreaElement).value,"Synthetic review stem"));
  assert.ok(screen.getByText("Student preview"));
});

test("exam management keeps unassigned managers out of the global catalogue", async()=>{
  const requests:string[]=[];
  globalThis.fetch=async input=>{
    requests.push(String(input));
    return jsonResponse({role:"manager",capabilities:[]});
  };
  workspace("/admin/exams");
  await screen.findByRole("heading",{name:"Unavailable"});
  assert.equal(screen.queryByText("Add certification"),null);
  assert.deepEqual(requests,["/api/admin/capabilities"]);
});

test("a global admin can edit an exam profile without publishing or changing its code", async()=>{
  const entry={certificationId:"cert-1",versionId:null,code:"demo",title:"Example certification",
    description:"",provider:"",stage:"draft",updated:100,reference:"",revision:0,domains:0,
    published:0,questions:0,effectiveFrom:null,effectiveUntil:null};
  const writes:unknown[]=[];
  globalThis.fetch=async(input,init)=>{
    const path=String(input);
    if(path.endsWith("/capabilities"))return jsonResponse({role:"global_admin",capabilities:["commerce.read"]});
    if(path.endsWith("/csrf"))return jsonResponse({csrfToken:"v1."+"A".repeat(43)});
    assert.equal(path,"/api/admin/content/exam-management");
    if(init?.method==="POST"){
      const body=JSON.parse(String(init.body));writes.push(body);
      Object.assign(entry,body,{revision:1});
      return jsonResponse({...body,revision:1});
    }
    return jsonResponse({entries:[entry]});
  };
  workspace("/admin/exams");
  fireEvent.click(await screen.findByRole("button",{name:"Manage demo"}));
  fireEvent.click(screen.getByText("Edit certification"));
  fireEvent.change(screen.getByLabelText("Certification provider"),{target:{value:"Example Institute"}});
  fireEvent.click(screen.getByRole("button",{name:"Save revision"}));
  await screen.findByText(/Profile saved/);
  assert.deepEqual(writes,[{certificationId:"cert-1",versionId:null,title:entry.title,revision:0,
    provider:"Example Institute",description:"",stage:"draft"}]);
});

test("blueprint allocation preserves the target with decimal weights",async()=>{
  const {allocateQuestions}=await import("../components/exam-blueprint");
  assert.deepEqual(allocateQuestions([3333,3333,3334],10),[3,3,4]);
  assert.deepEqual(allocateQuestions([5000,5000],3),[2,1]);
});

test("an empty blueprint topic scopes the bank and new draft to authorised selections",async()=>{
  const {default:Bank}=await import("./admin-question-editor");
  installEditorFetch({questions:()=>[],revisions:()=>[],detail:()=>null});
  const original=globalThis.fetch;
  let filters="";
  globalThis.fetch=async(input,init)=>{
    const url=new URL(String(input),browser.location.href);
    if(url.pathname.endsWith("/capabilities"))return jsonResponse({role:"global_admin",capabilities:["commerce.read"]});
    if(url.pathname.endsWith("/bank")){
      filters=url.search;
      return jsonResponse({items:[],groups:[],nextCursor:null,coverage:[{
        certificationId:"cert-1",certification:"Synthetic exam",examVersionId:"version-1",
        version:"Synthetic version",domainId:"domain-1",domain:"Risk",topicId:"topic-1",
        topic:"Empty topic",published:0,easy:0,medium:0,hard:0,newer:0,unsealed:0,
      }]});
    }
    return original(input,init);
  };
  const query="?certificationId=cert-1&examVersionId=version-1&domainId=domain-1&topicId=topic-1";
  render(createElement(MemoryRouter,{initialEntries:["/admin/question-editor"+query]},createElement(Bank)));
  await screen.findByText(/No matching questions/);
  assert.equal(filters,query);
  fireEvent.click(screen.getByRole("button",{name:"Content analytics"}));
  await screen.findByText(/0 published · 1 gap/);
  assert.ok(screen.getByText("Empty topic"));
  fireEvent.click(screen.getByRole("button",{name:"Create question"}));
  await screen.findByLabelText("Question stem");
  assert.equal((screen.getByLabelText("Topic") as unknown as HTMLSelectElement).value,"topic-1");
  assert.equal((screen.getByLabelText("Exam version") as unknown as HTMLSelectElement).value,"version-1");
});

test("full exam activation requires a fresh simulation after edits", async()=>{
 const entry={certificationId:"cert-1",versionId:null,code:"demo",title:"Example certification",
 description:"",provider:"",stage:"draft",updated:100,reference:"",revision:0,domains:1,
 published:2,questions:2,effectiveFrom:null,effectiveUntil:null};
 const settings={revision:0,count:2,minutes:60,weighted:false,adaptive:false,enabled:false,backtrack:true,review:true,benchmark:70,readiness:80,attempts:2};
 const writes:string[]=[];
 globalThis.fetch=async(input,init)=>{
 const path=String(input);
 if(path.endsWith("/capabilities"))return jsonResponse({role:"global_admin",capabilities:["commerce.read"]});
 if(path.endsWith("/csrf"))return jsonResponse({csrfToken:"v1."+"A".repeat(43)});
 if(init?.method==="POST")writes.push(path);
 if(path.endsWith("/engine"))return jsonResponse(settings);
 if(path.endsWith("/blueprint"))return jsonResponse({revision:0,target:null,weights:[],items:[{itemId:"domain",title:"Synthetic",meaning:"Example",order:1,code:"D1",parentId:null,revision:0,questions:2,published:2,easy:1,medium:1,hard:0}]});
 if(path.endsWith("/preview"))return jsonResponse({runs:[{mode:"fixed",score:100,correct:2,sequence:[{domain:"domain",difficulty:"medium"},{domain:"domain",difficulty:"easy"}],sample:{stem:"Sample question",options:[{key:"A",text:"Sample answer",correct:true,explanation:"Reason"}]}}]});
 return jsonResponse({entries:[entry,{...entry,versionId:"version-1",code:"v1",title:"Sample version"}]});
 };
 workspace("/admin/exams");
 fireEvent.click(await screen.findByRole("button",{name:"Manage demo"}));
 fireEvent.click(await screen.findByRole("button",{name:"Exam settings for Sample version"}));
 const enable=await screen.findByRole("button",{name:"Enable full exams"}) as HTMLButtonElement;
 assert.equal(enable.disabled,true);
 fireEvent.click(screen.getByText("Run simulation"));
 await screen.findByText("Simulation complete");
 assert.equal(enable.disabled,false);
 fireEvent.change(screen.getByLabelText("Minutes"),{target:{value:"90"}});
 assert.equal(enable.disabled,true);
 assert.equal(writes.length,1);
 assert.ok(writes[0]?.endsWith("/engine/preview"));
});

test("commercial settings reject invalid windows and excessive sample allowances",async()=>{
 const entry={certificationId:"cert-1",versionId:null,code:"demo",title:"Example certification",description:"",provider:"",stage:"draft",updated:100,reference:"",revision:0,domains:1,published:2,questions:2,effectiveFrom:null,effectiveUntil:null}
 const settings={revision:0,enabled:false,opens:null,closes:null,standard:[3,6,12].map(n=>({id:"standard-"+n+"m",enabled:true,cents:5900,discount:0,version:0})),premium:false,premiumCents:4900,trialVersion:null,trialDays:7,samples:0}
 globalThis.fetch=async(input,init)=>{
 const path=String(input)
 assert.notEqual(init?.method,"POST")
 if(path.endsWith("/capabilities"))return jsonResponse({role:"global_admin",capabilities:["commerce.read"]})
 if(path.endsWith("/sales"))return jsonResponse(settings)
 return jsonResponse({entries:[entry,{...entry,versionId:"v1",code:"v1",title:"Example version"}]})
 }
 workspace("/admin/exams")
 fireEvent.click(await screen.findByRole("button",{name:"Manage demo"}))
 fireEvent.click(await screen.findByRole("button",{name:"Plans and availability"}))
 const save=await screen.findByRole("button",{name:"Save sandbox plans"}) as HTMLButtonElement
 assert.equal(save.disabled,true)
 fireEvent.change(screen.getByLabelText(/Question source/),{target:{value:"v1"}})
 fireEvent.change(screen.getByLabelText(/Sample questions/),{target:{value:"3"}})
 assert.equal(save.disabled,true)
 fireEvent.change(screen.getByLabelText(/Sample questions/),{target:{value:"2"}})
 assert.equal(save.disabled,false)
 fireEvent.change(screen.getByLabelText(/Opens/),{target:{value:"2027-04-01T12:00"}})
 fireEvent.change(screen.getByLabelText(/Closes/),{target:{value:"2027-03-01T12:00"}})
 assert.equal(save.disabled,true)
})

test("staff directory keeps filters and prevents empty or self-directed actions",async()=>{
 const member={id:"staff-one",title:"m***@e***.test",status:"manager",detail:"staff-one",at:1000,assigned:["exam"],editable:true,staff:{revision:"rev1",role:"manager",state:"active",mfa:"pending",joined:10,lastSession:null,sessions:0,self:false}}
 const queries:Record<string,unknown>[]=[]
 const changes:unknown[]=[]
 globalThis.fetch=async(input,init)=>{
 const path=String(input)
 if(path.endsWith("/capabilities"))return jsonResponse({role:"global_admin",capabilities:["staff.manage","commerce.read"]})
 if(path.endsWith("/csrf"))return jsonResponse({csrfToken:"v1."+"A".repeat(43)})
 const body=JSON.parse(String(init?.body))
 if(path.endsWith("/staff-access")){changes.push(body);member.assigned=[];return jsonResponse({applied:true})}
 queries.push(body)
 return jsonResponse({rows:[member],staffTotals:{total:3,admins:1,managers:1,inactive:1,matched:1},more:false,exams:[{id:"exam",name:"CISSP"}]})
 }
 workspace("/admin/staff")
 fireEvent.click(await screen.findByRole("button",{name:/Active Managers/}))
 fireEvent.click(await screen.findByRole("button",{name:/View profile/}))
 fireEvent.click(await screen.findByRole("button",{name:"Edit access"}))
 assert.equal(screen.queryByText("End sessions"),null)
 fireEvent.change(screen.getByLabelText(/Staff role/),{target:{value:"global_admin"}})
 fireEvent.change(screen.getByLabelText(/Reason/),{target:{value:"staffing"}})
 fireEvent.click(screen.getByText("Review changes"))
 await screen.findByText(/This grants full administrative control/)
 fireEvent.click(screen.getByRole("checkbox",{name:/I confirm/}))
 fireEvent.click(screen.getByText("Back to edit"))
 fireEvent.change(screen.getByLabelText(/Staff role/),{target:{value:"manager"}})
 fireEvent.click(screen.getByRole("checkbox",{name:"CISSP"}))
 await screen.findByText(/without any assigned exams/)
 fireEvent.click(screen.getByText("Review changes"))
 assert.equal((screen.getByText("Save access") as HTMLButtonElement).disabled,true)
 assert.equal(changes.length,0)
 fireEvent.click(screen.getByRole("checkbox",{name:/I confirm/}))
 fireEvent.click(screen.getByText("Save access"))
 await screen.findByText(/Exam access updated/)
 assert.deepEqual(changes,[{target:"staff-one",revision:"rev1",previousRole:"manager",role:"manager",exams:[],reason:"staffing",confirmed:true}])
 fireEvent.click(screen.getByText(/← Staff directory/))
 await screen.findByRole("button",{name:/View profile/})
 assert.deepEqual(queries.at(-1)?.staff,{role:"manager",state:"active"})
 member.staff.self=true
 member.staff.sessions=1
 fireEvent.click(screen.getByRole("button",{name:/View profile/}))
 await screen.findByText(/Use Sign out/)
 assert.equal(screen.queryByText("End sessions"),null)
 assert.equal(screen.queryByText("Edit access"),null)
})

test("staff directory reviews invitation scope and clears a private link on close",async()=>{
 const changes:unknown[]=[]
 globalThis.fetch=async(input,init)=>{
 const path=String(input)
 if(path.endsWith("/capabilities"))return jsonResponse({role:"global_admin",capabilities:["staff.manage","commerce.read"]})
 if(path.endsWith("/csrf"))return jsonResponse({csrfToken:"v1."+"A".repeat(43)})
 if(path.endsWith("/staff-lifecycle")){
 changes.push(JSON.parse(String(init?.body)))
 return jsonResponse({token:"x".repeat(43),expires:1234567890})
 }
 return jsonResponse({rows:[],staffTotals:{total:0,admins:0,managers:0,inactive:0,matched:0},more:false,exams:[{id:"exam",name:"CISSP"},{id:"fixture",name:"Synthetic pilot certification"}]})
 }
 workspace("/admin/staff")
 fireEvent.click(await screen.findByRole("button",{name:"Invite staff"}))
 assert.equal(screen.getAllByRole("group",{name:"Test certifications"}).length,2)
 fireEvent.change(screen.getByLabelText("Staff email"),{target:{value:"test@example.test"}})
 fireEvent.click(screen.getByRole("checkbox",{name:"CISSP"}))
 fireEvent.click(screen.getByText("Create invitation"))
 assert.equal(changes.length,0)
 fireEvent.click(screen.getByRole("checkbox",{name:/I confirm/}))
 fireEvent.click(screen.getByText("Create invitation"))
 const link=await screen.findByLabelText("Single-use link") as HTMLInputElement
 assert.match(link.value,/admin\/sign-in#setup=x{43}$/)
 assert.deepEqual(changes,[{action:"invite",confirmed:true,email:"test@example.test",role:"manager",exams:["exam"]}])
 fireEvent.click(screen.getByText("Close"))
 await screen.findByRole("button",{name:"Invite staff"})
 assert.equal(screen.queryByLabelText("Single-use link"),null)
})

test("staff security reviews inactivity, authentication gaps, failures and safe CSV exports",async()=>{
 const {reviewCsv}=await import("../components/staff-security")
 const at=Date.UTC(2026,11,18)
 const member={id:"staff-one",email:"m***@e***.test",role:"manager" as const,state:"Active",mfa:"Pending",joined:at-65*86400000,last:null,failed:1,exams:["exam"]}
 const data={at,build:true,failed:1,members:[member],sessions:[{user:"staff-one",key:"a".repeat(64),started:at,expires:at+10000,self:true,verified:true,method:"totp"}]}
 const csv=reviewCsv(data,[{id:"exam",name:"=unsafe"}],60)
 assert.match(csv,/"'=unsafe"/)
 assert.ok(!csv.includes("a".repeat(64)))
 globalThis.fetch=async(input,init)=>{
 const path=String(input)
 if(path.endsWith("/capabilities"))return jsonResponse({role:"global_admin",capabilities:["staff.manage","commerce.read"]})
 if(path.endsWith("/csrf"))return jsonResponse({csrfToken:"v1."+"A".repeat(43)})
 if(path.endsWith("/staff-security")){
 const q=JSON.parse(String(init?.body))
 if(q.action==="audit")return jsonResponse({events:q.failures?[{seq:1,at,action:"staff_password_failed",actor:"System",target:member.id}]:[],more:false})
 return jsonResponse(data)
 }
 return jsonResponse({rows:[],staffTotals:{total:0,admins:0,managers:0,inactive:0,matched:0},more:false,exams:[{id:"exam",name:"CISSP"}]})
 }
 workspace("/admin/staff")
 fireEvent.click(await screen.findByRole("button",{name:"Staff security"}))
 fireEvent.click(await screen.findByRole("button",{name:/Inactive staff/}))
 await screen.findByText("No matching staff.")
 fireEvent.change(screen.getByLabelText(/Inactivity threshold/),{target:{value:"60"}})
 await screen.findByText(member.email)
 fireEvent.click(screen.getByRole("button",{name:/MFA gaps/}))
 await screen.findByText("Authenticator · Pending")
 fireEvent.click(screen.getByRole("button",{name:/Open sessions/}))
 assert.equal(screen.queryByText("End session"),null)
 fireEvent.click(screen.getByRole("button",{name:/Failed sign-ins/}))
 await screen.findByText("staff password failed")
})

test("exam profiles distinguish draft metadata from publication and filter test certifications",async()=>{
 const entry={certificationId:"cert-1",versionId:null,code:"cissp",title:"CISSP",description:"",provider:"",stage:"draft",updated:100,reference:"",revision:0,domains:1,published:2,questions:3,effectiveFrom:null,effectiveUntil:null}
 globalThis.fetch=async input=>String(input).endsWith("/capabilities")?jsonResponse({role:"global_admin",capabilities:["commerce.read"]}):jsonResponse({entries:[{...entry,certificationId:"cert-2",title:"Synthetic smoke",code:"fixture-smoke"},entry]})
 workspace("/admin/exams")
 await screen.findByText("Test certification")
 fireEvent.change(screen.getByLabelText("Certification type"),{target:{value:"regular"}})
 assert.ok(screen.getByText("Profile · Draft"))
 assert.ok(screen.getByText(/2 published/))
 assert.equal(screen.queryByText("Synthetic smoke"),null)
 fireEvent.change(screen.getByLabelText("Certification type"),{target:{value:"test"}})
 assert.ok(screen.getByText("Synthetic smoke"))
 assert.equal(screen.queryByText("CISSP"),null)
})

test("Students combines directory filters and keeps exact email searches out of list requests", async () => {
  const { default: Directory } =
    await import("../components/student-directory");
  const reads: object[] = [];
  const opened: string[][] = [];
  const request = async (_: string, body?: object) => {
    reads.push(body!);
    return {
      more: false,
      studentTotals: {
        total: 1,
        matched: 1,
        active: 0,
        expiring: 0,
        expired: 1,
        attention: 0,
      },
      exams: [{ id: "cissp", name: "CISSP" }],
      rows: [
        {
          title: "s***@example.test",
          id: "student1",
          detail: "student1",
          status: "active",
          at: 1000,
          student: {
            activity: null,
            duplicate: false,
            attention: false,
            lastPayment: "paid",
            memberships: [
              { exam: "CISSP", plan: "standard", state: "expired", end: 2000 },
            ],
          },
        },
      ],
    };
  };
  render(
    createElement(Directory, {
      request,
      open: (k: string, v: string) => opened.push([k, v]),
      busy: false,
      hidden: false,
    }),
  );
  await screen.findByText("CISSP · Standard");
  assert.ok(screen.getByText(/Expired · Ended/));
  fireEvent.click(screen.getByRole("button", { name: /Expired plans/ }));
  await screen.findByText("CISSP · Standard");
  assert.deepEqual(reads.at(-1), {
    view: "Directory",
    students: { access: "expired", paidOnly: true },
    search: "",
    page: 1,
  });
  fireEvent.change(screen.getByLabelText("Exam"), {
    target: { value: "cissp" },
  });
  fireEvent.click(screen.getByText("Apply filters"));
  await screen.findByText("CISSP · Standard");
  assert.equal(JSON.stringify(reads.at(-1)).includes('"exam":"cissp"'), true);
  fireEvent.change(screen.getByLabelText("Search by"), {
    target: { value: "email" },
  });
  fireEvent.change(screen.getByLabelText("Exact value"), {
    target: { value: "student@example.test" },
  });
  fireEvent.click(screen.getByText("Find student"));
  assert.deepEqual(opened, [["email", "student@example.test"]]);
  assert.ok(!JSON.stringify(reads).includes("@"));
});

test("student profile keeps identity visible, retries safely and filters period history", async () => {
  const { default: Profile } = await import("../components/student-profile");
  const student = {
    userId: "learner-test",
    accountStatus: "active" as const,
    maskedContact: "m***@e***.test",
    emailVerified: true,
    contactKind: "password-credential" as const,
    createdAt: 1000,
    lastActivityAt: null,
    attemptCounts: { practice: 2, mock: 1 },
    memberships: [],
    membershipsTruncated: false,
  };
  const requests: string[] = [];
  const request = async (path: string) => {
    requests.push(path);
    const plan = { start: 1, end: 5000, plan: "standard", cancelled: null };
    return {
      userId: requests.length === 1 ? "different" : student.userId,
      asOf: 6000,
      lastSession: 1000,
      lastExamActivity: null,
      progress: {versions:[{version:"v1",label:"CISSP 2026"}],summary:{
        version:"v1",total:2,completed:1,correct:3,answered:4,assigned:5,latest:5000,
        pro:"standard-too-short",readiness:null,
        domains:[{name:"Risk",answered:4,correct:3,uniqueQuestions:3,firstCorrect:2}],
        attempts:[{kind:"Timed mock",updated:5000,finished:5000,deadline:5000,assigned:5,answered:4,score:60}],
      }},
      payments:{possibleDuplicate:true,total:1,orders:[{
        orderId:"chk_demo",examId:"exam",exam:"CISSP",sku:"standard-3m",provider:"stripe-test",currency:"USD",
        amount:5900,status:"paid",created:1000,paid:1200,expires:2000,event:"matched",receipt:true,refund:null,
        lines:[{feature:"standard",state:"missing",start:null,end:null}],issues:["access"],
      }]},
      fullExams: 2,
      exams: [
        {
          id: "exam",
          name: "CISSP",
          study: false,
          adaptive: false,
          review: true,
          plans: [{ ...plan, state: "grace", graceEnd: 7000, nextStart: null }],
        },
      ],
      history: [
        { ...plan, exam: "CISSP", examId: "exam", source: "extension" },
      ],
      total: path.includes("exam=") ? 1 : 11,
    };
  };
  render(createElement(Profile, { student, request, canViewProgress:true, canViewPayments:true }));
  await screen.findByRole("alert");
  assert.equal(screen.queryByText("CISSP"), null);
  fireEvent.click(screen.getByText("Retry"));
  await screen.findByText("Read-only");
  assert.ok(screen.getByText(/Results and explanations remain available/));
  assert.ok(screen.getByText("Verified"));
  fireEvent.click(screen.getByRole("button",{name:"Learning progress"}));
  await screen.findByText("Risk");
  assert.ok(screen.getByText(/Insufficient timed mock evidence/));
  assert.ok(screen.getByText(/75% .*3 correct/));
  assert.ok(screen.getByText("60%"));
  assert.ok(screen.getByText(/Standard coverage too short/));
  fireEvent.click(screen.getByRole("button",{name:"Payments"}));
  await screen.findByText("USD 59.00 · Paid");
  assert.ok(screen.getByText(/Possible duplicate account/));
  assert.ok(screen.getByText(/Purchased access differs/));
  fireEvent.change(screen.getByLabelText("Order status"),{target:{value:"paid"}});
  await screen.findByText("USD 59.00 · Paid");
  assert.equal(requests.at(-1),"/learners/learner-test/subscriptions?page=1&payments=1&status=paid");
  fireEvent.click(screen.getByRole("button", { name: "Subscription history" }));
  await screen.findByText("Extension");
  assert.ok(screen.getByText(student.maskedContact));
  assert.ok(screen.getByText("Extension"));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await screen.findByText(/Page 2 of 2/);
  fireEvent.change(screen.getByLabelText("Filter by exam"), {
    target: { value: "exam" },
  });
  await screen.findByText(/Page 1 of 1/);
  assert.equal(
    requests.at(-1),
    "/learners/learner-test/subscriptions?page=1&exam=exam",
  );
});

test("account tools compare an order without changing the selected learner and keep updates explicit",async()=>{
  const {default:StudentCase}=await import("../components/student-case");
  const student={userId:"learner-case",accountStatus:"active" as const,maskedContact:"m***@e***.test",
    contactKind:"password-credential" as const,emailVerified:true,createdAt:10,lastActivityAt:null,
    memberships:[],membershipsTruncated:false,attemptCounts:{practice:0,mock:0}};
  const writes:object[]=[];
  const request=async(path:string,body?:object)=>{
    if(path==="/learners/lookup"){
      assert.deepEqual(body,{checkoutId:"chk_other"});
      return {items:[{...student,userId:"other-account"}]};
    }
    if(body){writes.push(body);return {applied:true,userId:student.userId}}
    return {userId:student.userId,sessions:1,hold:null,grants:[],recent:[],next:null,events:[{
      key:"case:test",at:100,seq:1,actor:"staff-1",action:"student_note",reason:"Internal support note",current:true,change:null,
      note:{category:"billing",text:"Check purchase owner",priority:"urgent",status:"open",followUp:null},
    }]};
  };
  render(createElement(StudentCase,{student,request,refresh:()=>{}}));
  await screen.findByText("Check purchase owner");
  fireEvent.click(screen.getByText("Compare accounts and check purchase ownership"));
  fireEvent.change(screen.getByLabelText("Exact reference"),{target:{value:"chk_other"}});
  fireEvent.click(screen.getByText("Compare"));
  await screen.findByText("other-account");
  assert.ok(screen.getByText("learner-case"));
  fireEvent.click(screen.getByText("Suspend sign-in"));
  assert.ok(screen.getByText("Confirm change"));
  assert.equal(writes.length,0);
  fireEvent.click(screen.getByText("Go back"));
  fireEvent.click(screen.getByText("Update note"));
  fireEvent.change(screen.getByLabelText("Resolution"),{target:{value:"resolved"}});
  fireEvent.click(screen.getByText("Save note"));
  await screen.findByText("Support note saved.");
  assert.equal(writes.length,1);
  assert.ok(JSON.stringify(writes).includes('"previous":"case:test"'));
  assert.ok(JSON.stringify(writes).includes('"status":"resolved"'));
});

test("operational alerts filter independently of the reporting period and verify the selected student",async()=>{
  const {default:Alerts}=await import("../components/student-alerts");
  const queries:object[]=[];
  const request=async(path:string,body?:object)=>{
    if(path==="/learners/lookup"){
      assert.deepEqual(body,{userId:"selected"});
      return {items:[{userId:"wrong",maskedContact:null,contactKind:null,emailVerified:null,
        createdAt:1,lastActivityAt:null,memberships:[],membershipsTruncated:false,
        accountStatus:"active",attemptCounts:{practice:0,mock:0}}]};
    }
    assert.equal(path,"/commerce/alerts");
    queries.push(body!);
    return {asOf:1000,since:0,active:2,studied:1,attempts:3,finished:2,
      totals:[{kind:"expiry",n:1}],subscriptions:[],
      rows:[{kind:"expiry",userId:"selected",title:"s***@e***.test",detail:"CISSP · standard",at:2000}],
      cash:[{provider:"stripe-test",currency:"USD",sales:5900,refunds:1200}]};
  };
  render(createElement(Alerts,{request,renderStudent:()=>"Unexpected profile"}));
  await screen.findByText("USD 47.00");
  fireEvent.click(screen.getByRole("button",{name:/Expiring soon/}));
  await screen.findByText("USD 47.00");
  fireEvent.change(screen.getByLabelText("Reporting period"),{target:{value:"7"}});
  await screen.findByText("USD 47.00");
  assert.deepEqual(queries.at(-1),{days:7,page:1,kind:"expiry"});
  fireEvent.click(screen.getByText("Review student"));
  await screen.findByText(/Could not verify the selected student/);
  assert.equal(screen.queryByText("Unexpected profile"),null);
});

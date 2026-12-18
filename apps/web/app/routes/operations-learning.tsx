import { certificationGroups } from "../components/certification-groups";
import { useState, useEffect } from "react";
import {
  listCertifications,
  listExamVersions,
} from "../lib/admin-question-editor-api";

type Counts = { answers: number; correct: number };
type Domain = Counts & {
  id: string;
  title: string;
  total: number;
  easy: number;
  medium: number;
  hard: number;
};
type Report = {
  domains: Domain[];
  truncated: boolean;
  review: (Counts & { domain: string; id: string; difficulty: string })[];
  readiness: { students: number; average: number | null; ready: number | null };
};
type RequestData = (path: string) => Promise<unknown>;
const accuracy = (d: Counts) =>
  d.answers ? Math.round((100 * d.correct) / d.answers) + "%" : "—";

function Picker({
  cert,
  choose,
}: {
  cert?: string;
  choose: (id: string) => void;
}) {
  const [options, set] = useState<{ id: string; label: string }[]>([]);
  const [cursor, more] = useState<string>();
  const [next, page] = useState<string | null>(null);
  const [status, message] = useState("Loading…");
  useEffect(() => {
    let current = true;
    const result = cert
      ? listExamVersions(cert, cursor)
      : listCertifications(cursor);
    result
      .then((data) => {
        if (!current) return;
        set((old) => [
          ...old,
          ...data.items.map((x) => ({
            id: x.id,
            label:
              "displayName" in x
                ? x.displayName
                : x.title + " · " + x.versionKey,
          })),
        ]);
        page(data.nextCursor);
        message(data.items.length ? "Choose…" : "None available");
      })
      .catch(() => {
        if (current) message("Could not load. Refresh to retry.");
      });
    return () => {
      current = false;
    };
  }, [cert, cursor]);
  return (
    <>
      <label>
        {cert ? "Exam version" : "Certification"}
        <select defaultValue="" onChange={(e) => choose(e.target.value)}>
          <option value="">{status}</option>
          {certificationGroups(
            options,
            (x) => x.label,
            (x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ),
            false,
            !cert,
          )}
        </select>
      </label>
      {next && (
        <button
          className="button-secondary"
          onClick={() => {
            more(next);
            page(null);
          }}
        >
          Load more
        </button>
      )}
    </>
  );
}

export function Learning({ request }: { request: RequestData }) {
  const [cert, set] = useState("");
  const [version, select] = useState("");
  return (
    <div
      style={{ display: "grid", gap: 18, gridTemplateColumns: "minmax(0,1fr)" }}
    >
      <section className="od-box">
        <div className="ops-tools">
          <Picker
            choose={(id) => {
              set(id);
              select("");
            }}
          />
          {cert && <Picker key={cert} cert={cert} choose={select} />}
          <a className="button-secondary" href="/admin/question-editor">
            Manage questions or import CSV
          </a>
        </div>
        <p className="od-note">
          Select a certification and version to inspect published questions and
          recent readiness scores.
        </p>
      </section>
      {version && (
        <Results
          key={cert + "/" + version}
          request={request}
          path={
            "/content/certifications/" +
            encodeURIComponent(cert) +
            "/exam-versions/" +
            encodeURIComponent(version) +
            "/learning"
          }
        />
      )}
    </div>
  );
}

function Results({ path, request }: { path: string; request: RequestData }) {
  const [data, set] = useState<Report>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let current = true;
    request(path)
      .then((x) => {
        if (current) set(x as Report);
      })
      .catch(() => {
        if (current) fail(true);
      });
    return () => {
      current = false;
    };
  }, [path, request]);
  if (failed)
    return (
      <p role="alert">
        Report unavailable. Check your exam permissions and refresh.
      </p>
    );
  if (!data) return <p role="status">Loading report…</p>;
  const { domains, review, readiness: r } = data;
  return (
    <>
      <section className="od-box">
        <h2>Student readiness</h2>
        {r.students ? (
          <>
            <strong>
              {r.ready} of {r.students} ready · Average score {r.average}/100
            </strong>
            <p>
              Latest saved CertPath score per assessed student. This is a study
              guide, not a pass prediction.
            </p>
          </>
        ) : (
          <p>No readiness scores recorded for this version.</p>
        )}
      </section>
      <section className="od-box">
        <h2>Domain performance</h2>
        {data.truncated && (
          <p role="alert">
            Showing the first 100 domains. Preview unavailable for partial
            results.
          </p>
        )}
        {!domains.length ? (
          <p>No domains yet.</p>
        ) : (
          <div className="ops-table">
            <table>
              <thead>
                <tr>
                  {[
                    "Domain",
                    "Published",
                    "Easy",
                    "Medium",
                    "Hard",
                    "Practice answers",
                    "Correct",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {domains.map((d) => (
                  <tr key={d.id}>
                    <th>{d.title}</th>
                    <td>{d.total}</td>
                    <td>{d.easy}</td>
                    <td>{d.medium}</td>
                    <td>{d.hard}</td>
                    <td>{d.answers}</td>
                    <td>{accuracy(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <h3>Question review</h3>
        <p>
          Up to 20 lowest accuracy questions with at least 10 practice answers
          on the current published revision. Repeat practice counts. Review the
          wording and difficulty before making changes.
        </p>
        {!review.length ? (
          <p>Too few answers to rank questions.</p>
        ) : (
          <div className="ops-table">
            <table>
              <thead>
                <tr>
                  <th>Question ID</th>
                  <th>Domain</th>
                  <th>Difficulty</th>
                  <th>Answers</th>
                  <th>Correct</th>
                </tr>
              </thead>
              <tbody>
                {review.map((q) => (
                  <tr key={q.id}>
                    <td>{q.id}</td>
                    <td>
                      {domains.find((d) => d.id === q.domain)?.title ??
                        q.domain}
                    </td>
                    <td>{q.difficulty}</td>
                    <td>{q.answers}</td>
                    <td>{accuracy(q)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {!data.truncated && <Preview domains={domains} />}
    </>
  );
}

const bands = ["easy", "medium", "hard"] as const;
function Preview({ domains }: { domains: Domain[] }) {
  const [length, size] = useState("10");
  const [initial, start] = useState(1);
  const [steps, record] = useState<boolean[]>([]);
  const count = Number(length);
  const enough =
    domains.length > 0 &&
    Number.isInteger(count) &&
    count >= domains.length &&
    count <= 150 &&
    domains.every((d, i) => d.total >= Math.ceil((count - i) / domains.length));
  const pool = domains.map((d) => ({ ...d }));
  let target = initial;
  const history: string[] = [];
  if (enough)
    for (let i = 0; i <= steps.length && i < count; i++) {
      const d = pool[i % pool.length]!;
      const band = bands
        .filter((b) => d[b] > 0)
        .sort(
          (a, b) =>
            Math.abs(bands.indexOf(a) - target) -
            Math.abs(bands.indexOf(b) - target),
        )[0]!;
      d[band]--;
      history.push(d.title + " · " + band);
      target = Math.min(
        2,
        Math.max(0, bands.indexOf(band) + (steps[i] ? 1 : -1)),
      );
    }
  const done = steps.length === count;
  return (
    <section className="od-box">
      <h2>Adaptive simulation preview</h2>
      <p>
        Staff only. Try a fixed length with equal turns across domains. Each
        response moves the target one level up or down. The preview uses the
        closest remaining difficulty and consumes one bank slot per turn.
        Settings reset when you leave.
      </p>
      <div className="ops-tools">
        <label>
          Questions
          <input
            type="number"
            min={Math.max(1, domains.length)}
            max={150}
            value={length}
            onChange={(e) => {
              size(e.target.value);
              record([]);
            }}
          />
        </label>
        <label>
          Starting difficulty
          <select
            value={initial}
            onChange={(e) => {
              start(Number(e.target.value));
              record([]);
            }}
          >
            {bands.map((b, i) => (
              <option key={b} value={i}>
                {b}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!enough ? (
        <p role="status">
          Choose one or more questions per domain, up to 150. Each domain needs
          enough published questions for its turns.
        </p>
      ) : (
        <>
          <p role="status">
            <strong>
              {done
                ? "Preview complete"
                : "Question " +
                  (steps.length + 1) +
                  " of " +
                  count +
                  " · " +
                  history.at(-1)}
            </strong>
          </p>
          <div className="ops-tools">
            {!done &&
              [true, false].map((v) => (
                <button
                  key={String(v)}
                  className={v ? "button-primary" : "button-secondary"}
                  onClick={() => record([...steps, v])}
                >
                  {v ? "Simulate correct" : "Simulate incorrect"}
                </button>
              ))}
            <button className="button-secondary" onClick={() => record([])}>
              Restart
            </button>
          </div>
          <ol>
            {steps.map((v, i) => (
              <li key={i}>
                {history[i]} · {v ? "Correct" : "Incorrect"}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

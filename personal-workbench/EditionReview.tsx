import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import EditionGuide from "./EditionGuide";
import captureSource from "./capture-preview.mjs?raw";
import keyboardSource from "./keyboard-task.mjs?raw";
import { KeyboardTaskFields, KeyboardTaskResults } from "./KeyboardTask";
import {
  applyCapture,
  assess,
  captureOverrides,
  checks,
  includedChecks,
  journeyObservation,
  validKeyboardTask,
  type KeyboardTask,
  newReview,
  phases,
  readCapture,
  validWidth,
  viewports,
  type Check,
  type Observation,
  type Phase,
  type Review,
  type Viewport,
} from "./review-model";
import {
  archiveAttempt,
  hasRevision,
  restoreSession,
  sessionFor,
  storageKey,
  type Session,
} from "./review-session";
import "./edition.css";

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
// Keep the CLI modular in the repo and the download self-contained.
const captureScript = captureSource.replace(
  'import { checkKeyboardTask, validTask } from "./keyboard-task.mjs";',
  () => keyboardSource,
);
function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
function readSaved() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(storageKey);
    return {
      raw,
      session: raw !== null ? restoreSession(raw) : null,
      notice: "",
    };
  } catch {
    return {
      raw,
      session: null,
      notice:
        raw === null ? "Browser storage is unavailable. Download your review to keep a copy." : "",
    };
  }
}
function exportedOverrides(review: Review) {
  return viewports.flatMap((viewport) =>
    phases.flatMap((phase) =>
      captureOverrides(review.observations[viewport][phase]).map((change) => ({
        viewport,
        phase,
        ...change,
      })),
    ),
  );
}
function ReviewForm({
  start,
  focusTask,
}: {
  start: (
    task: string,
    phone: number,
    desktop: number,
    recovery: boolean,
    keyboardTask?: KeyboardTask,
  ) => void;
  focusTask: boolean;
}) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const task = String(fields.get("task") ?? "").trim();
    const phone = Number(fields.get("phone")),
      desktop = Number(fields.get("desktop"));
    if (!task || !validWidth(phone) || !validWidth(desktop) || phone >= desktop) {
      setError(
        "Enter a task and two widths from 240 to 3840 pixels. The phone width must be smaller.",
      );
      return;
    }
    const keyboardTask = fields.has("tryKeyboard")
      ? {
          role: fields.get("controlRole"),
          ...(fields.get("controlRole") === "recovery" && {
            field: String(fields.get("fieldName") ?? "").trim(),
            sample: fields.get("sampleType"),
            error: String(fields.get("controlError") ?? "").trim(),
          }),
          name: String(fields.get("controlName") ?? "").trim(),
          outcome: String(fields.get("controlOutcome") ?? "").trim(),
        }
      : undefined;
    if (keyboardTask && !validKeyboardTask(keyboardTask)) {
      setError(
        fields.get("controlRole") === "recovery"
          ? "Enter the field name, button name, and two different messages for the error and confirmation."
          : "Enter the control name and expected result.",
      );
      return;
    }
    if (keyboardTask?.role === "recovery" && !fields.has("recovery")) {
      setError("Select Include error recovery to keep the manual recovery checks with this test.");
      return;
    }
    start(task, phone, desktop, fields.has("recovery"), keyboardTask);
  }
  return (
    <form onSubmit={submit} className="review-start">
      <label>
        Task to repeat
        <input
          required
          autoFocus={focusTask}
          name="task"
          maxLength={240}
          placeholder="Submit the form, correct an error, and see confirmation"
        />
      </label>
      <div className="review-pair">
        {viewports.map((v) => (
          <label key={v}>
            {title(v)} width (CSS px)
            <input
              type="number"
              name={v}
              required
              min={240}
              max={3840}
              defaultValue={v === "phone" ? 375 : 1280}
            />
          </label>
        ))}
      </div>
      <label className="review-check">
        <input type="checkbox" name="recovery" defaultChecked /> Include error recovery for this
        task
      </label>
      <KeyboardTaskFields />
      {error && <p role="alert">{error}</p>}
      <button className="review-primary" type="submit">
        Start review
      </button>
    </form>
  );
}
export default function EditionReview() {
  const [initial] = useState(readSaved);
  const [session, setSession] = useState<Session | null>(initial.session);
  const [notice, setNotice] = useState(initial.notice);
  const [storageNotice, setStorageNotice] = useState("");
  const [replace, setReplace] = useState(false);
  const [capturePhase, setCapturePhase] = useState<Phase>("baseline");
  const [pending, setPending] = useState<{
    session: Session;
    phase: Phase;
    review: Review;
  } | null>(null);
  const [captureNotice, setCaptureNotice] = useState("");
  const replaceTrigger = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  useLayoutEffect(() => {
    if (!replace && cancelled.current) {
      cancelled.current = false;
      replaceTrigger.current?.focus();
    }
  }, [replace]);
  const stored = useRef(initial.raw);
  const active = useRef(session);
  const readJob = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const controls = useRef(new Map<string, HTMLSelectElement>());
  const captureTools = useRef<HTMLDetailsElement>(null);
  const phaseControl = useRef<HTMLSelectElement>(null);
  const review = session?.review;
  const result = review ? assess(review) : null;
  const items = review
    ? viewports.flatMap((v) =>
        includedChecks(review).flatMap((id) =>
          phases.map((phase) => ({
            key: [v, id, phase].join("-"),
            phase,
            value: review.observations[v][phase].results[id],
          })),
        ),
      )
    : [];
  if (review?.keyboardTask) {
    for (const v of viewports)
      for (const phase of phases)
        items.push({
          key: "journey-" + phase,
          phase,
          value: journeyObservation(review, v, phase),
        });
  }
  const outstanding = items.filter((item) => item.value === "untested");
  const failed = items.find((item) => item.phase === "revision" && item.value === "fail");
  function jumpTo(key: string) {
    if (key.startsWith("journey-") && captureTools.current) {
      captureTools.current.open = true;
      readJob.current++;
      setPending(null);
      setCaptureNotice("");
      setCapturePhase(key === "journey-baseline" ? "baseline" : "revision");
    }
    const field = key.startsWith("journey-") ? phaseControl.current : controls.current.get(key);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
  }
  const baselineLocked = session?.baselineFrom != null;
  const importPhase = baselineLocked ? "revision" : capturePhase;
  const unreadable = initial.raw !== null && initial.session === null && !session;
  function save(next: Session) {
    setPending(null);
    setCaptureNotice("");
    active.current = next;
    setSession(next);
    try {
      if (localStorage.getItem(storageKey) !== stored.current) throw new Error("conflict");
      const raw = JSON.stringify(next);
      localStorage.setItem(storageKey, raw);
      stored.current = raw;
      setStorageNotice("");
    } catch (err) {
      setStorageNotice(
        err instanceof Error && err.message === "conflict"
          ? "Another tab changed the saved review. Download this tab’s JSON before reloading."
          : "Browser storage is unavailable. Download the JSON to keep this review.",
      );
    }
  }
  function setObservation(v: Viewport, phase: Phase, key: Check | "notes", value: string) {
    if (!session || !review || (phase === "baseline" && baselineLocked)) return;
    const pair = review.observations[v],
      old = pair[phase];
    const updated =
      key === "notes"
        ? { ...old, notes: value }
        : {
            ...old,
            results: { ...old.results, [key]: value as Observation },
          };
    save({
      ...session,
      review: {
        ...review,
        observations: {
          ...review.observations,
          [v]: { ...pair, [phase]: updated },
        },
      },
    });
    setNotice("");
  }
  async function importCapture(file: File | undefined, phase: Phase) {
    const job = ++readJob.current;
    if (!session || !file || (phase === "baseline" && baselineLocked)) return;
    setPending(null);
    setCaptureNotice("");
    try {
      if (file.size > 64 * 1024) throw new Error("Choose a Focus capture smaller than 64 KB.");
      // Windows PowerShell can redirect the collector's output as UTF-16.
      const bytes = new Uint8Array(await file.arrayBuffer());
      const encoding =
        bytes[0] === 255 && bytes[1] === 254
          ? "utf-16le"
          : bytes[0] === 254 && bytes[1] === 255
            ? "utf-16be"
            : "utf-8";
      const samples = readCapture(
        JSON.parse(new TextDecoder(encoding).decode(bytes)),
        session.review,
        { phase, attempt: session.history.length + 1 },
      );
      if (job !== readJob.current) return;
      if (active.current !== session)
        throw new Error("The review changed while the file was being read. Select it again.");
      const next = applyCapture(session.review, phase, samples, true);
      const hasEvidence = viewports.some((v) => {
        const snapshot = session.review.observations[v][phase];
        return (
          snapshot.measured || Object.values(snapshot.results).some((value) => value !== "untested")
        );
      });
      if (hasEvidence) setPending({ session, phase, review: next });
      else acceptCapture(session, phase, next);
    } catch (error) {
      if (job === readJob.current)
        setCaptureNotice(
          error instanceof SyntaxError
            ? "The file contains invalid JSON."
            : error instanceof Error
              ? error.message
              : "Could not read the capture.",
        );
    }
  }
  function acceptCapture(current: Session, phase: Phase, next: Review) {
    if (active.current !== current || phase !== importPhase) return;
    save({ ...current, review: next });
    setCaptureNotice(
      "Imported " +
        phase +
        " overflow and runtime measurements at both widths. Check the remaining tasks on this version.",
    );
  }
  function archive(promote: boolean) {
    if (!session) return;
    const next = archiveAttempt(session, promote, new Date().toISOString());
    if (next === session) return;
    save(next);
    setNotice(
      promote
        ? "Recorded the attempt and promoted the revision to the next baseline."
        : "Recorded the attempt. The same baseline is ready for a repair.",
    );
    heading.current?.focus();
  }
  return (
    <div className="edition-layout">
      <section className="edition-card" aria-label="Revision review" id="revision-review">
        <h2 tabIndex={-1} ref={heading}>
          Revision review
        </h2>
        <p>
          Repeat one visitor task at the same phone and desktop widths before and after a change.
          Record what you observe or import measurements from your local preview.
        </p>
        {unreadable && (
          <div>
            <p role="alert">
              The saved review could not be read. Download the original saved text before replacing
              it.
            </p>
            <button
              type="button"
              onClick={() => download("focus-review-recovery.txt", initial.raw!, "text/plain")}
            >
              Download saved text
            </button>
            {!replace && (
              <button type="button" ref={replaceTrigger} onClick={() => setReplace(true)}>
                Replace unreadable review
              </button>
            )}
          </div>
        )}
        {((!session && !unreadable) || replace) && (
          <>
            {replace && session && (
              <p>
                Starting a new review replaces this browser’s saved task and attempts. Download the
                current review first to keep it.
              </p>
            )}
            <ReviewForm
              focusTask={replace}
              start={(task, phone, desktop, recovery, keyboardTask) => {
                save(
                  sessionFor({
                    ...newReview(task, phone, desktop, recovery),
                    captureId: crypto.randomUUID(),
                    ...(keyboardTask && { keyboardTask }),
                  }),
                );
                setReplace(false);
                setNotice("Review started.");
                setCapturePhase("baseline");
                heading.current?.focus();
              }}
            />
            {replace && (
              <button
                type="button"
                onClick={() => {
                  cancelled.current = true;
                  setReplace(false);
                }}
              >
                {unreadable ? "Keep saved text" : "Keep current review"}
              </button>
            )}
          </>
        )}
        {session && review && result && (
          <>
            <div className="review-summary">
              <h3>{review.task}</h3>
              <p>
                Attempt {session.history.length + 1} ·{" "}
                {session.baselineFrom
                  ? "Baseline from attempt " + session.baselineFrom + " (read-only)"
                  : session.editedBaselineFrom
                    ? "Baseline edited after attempt " + session.editedBaselineFrom
                    : "Original baseline"}
              </p>
              <strong role="status">{result.verdict}</strong>
              <div className="review-progress">
                <progress
                  aria-label="Observations recorded"
                  value={items.length - outstanding.length}
                  max={items.length}
                />
                <span>
                  {items.length - outstanding.length} of {items.length} observations recorded
                </span>
              </div>
              <p>
                {result.regressed} newly failing · {result.failing} failing in revision ·{" "}
                {result.improved} improved · {result.incomplete} of {result.pairs} comparisons
                incomplete
              </p>
              {!!(outstanding.length || failed) && (
                <div className="review-actions">
                  {outstanding[0] && (
                    <button type="button" onClick={() => jumpTo(outstanding[0]!.key)}>
                      First untested check
                    </button>
                  )}
                  {failed && (
                    <button type="button" onClick={() => jumpTo(failed.key)}>
                      First revision failure
                    </button>
                  )}
                </div>
              )}
            </div>
            <KeyboardTaskResults review={review} />
            <details className="capture-tools" ref={captureTools}>
              <summary>Measure a local preview</summary>
              <p>
                Capture document overflow and uncaught errors during page load in Chromium. Test the
                keyboard path, accessible names, and recovery by using the page.
              </p>
              <button
                type="button"
                onClick={() => download("capture-preview.mjs", captureScript, "text/javascript")}
              >
                Download capture script
              </button>
              {review.keyboardTask && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      download(
                        "focus-task.json",
                        JSON.stringify(
                          {
                            format: "focus-keyboard-task-v1",
                            captureId: review.captureId,
                            keyboardTask: review.keyboardTask,
                          },
                          null,
                          2,
                        ),
                        "application/json",
                      )
                    }
                  >
                    Download keyboard task
                  </button>
                  <p>
                    Keep both files in the same folder.{" "}
                    {review.keyboardTask.role === "recovery"
                      ? "The two flags allow Focus to submit a blank field and a fixed sample by keyboard. Focus blocks network requests during this check. Verify both messages on a disposable local copy."
                      : "The command tries up to 40 Tab presses, then uses Enter or Space on the selected control. Use a disposable local copy with test data."}{" "}
                    Page scripts can still change that copy.
                  </p>
                </>
              )}
              <label>
                Apply capture to
                <select
                  ref={phaseControl}
                  value={importPhase}
                  onChange={(e) => {
                    readJob.current++;
                    setPending(null);
                    setCaptureNotice("");
                    setCapturePhase(e.target.value as Phase);
                  }}
                >
                  <option value="baseline" disabled={baselineLocked}>
                    Baseline
                  </option>
                  <option value="revision">Revision</option>
                </select>
              </label>
              <p>
                Place the latest script in an empty folder. Choose a phase above and run these
                commands there with Node.js. Use your local preview address for the same page each
                time.
                {!review.captureId &&
                  " This older review has no task ID. Verify the task before importing."}
              </p>
              <pre>
                {"npm install --no-save --package-lock=false playwright-core@1.65.1\nnpx playwright-core install chromium\nnode capture-preview.mjs http://localhost:5173 " +
                  review.widths.phone +
                  " " +
                  review.widths.desktop +
                  " " +
                  (review.captureId ?? "-") +
                  " " +
                  importPhase +
                  " " +
                  (session.history.length + 1) +
                  (review.keyboardTask ? " --try-keyboard" : "") +
                  (review.keyboardTask?.role === "recovery" ? " --try-recovery" : "") +
                  " > focus-" +
                  importPhase +
                  "-" +
                  (session.history.length + 1) +
                  ".json"}
              </pre>
              <label>
                Import capture JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    void importCapture(file, importPhase);
                  }}
                />
              </label>
              {pending && (
                <div className="review-summary">
                  <p>
                    Replace the {pending.phase} checks at both widths? Focus keeps your notes.
                    You’ll need to repeat the manual checks on this version.
                  </p>
                  <div className="review-actions">
                    <button
                      type="button"
                      onClick={() => acceptCapture(pending.session, pending.phase, pending.review)}
                    >
                      Replace checks
                    </button>
                    <button type="button" onClick={() => setPending(null)}>
                      Keep current checks
                    </button>
                  </div>
                </div>
              )}
              <div role="status">{captureNotice}</div>
            </details>
            {viewports.map((v) => (
              <fieldset className="review-device" key={v}>
                <legend>
                  {title(v)} · {review.widths[v]} CSS px
                </legend>
                <div className="review-grid">
                  <div className="review-row review-table-heading" aria-hidden="true">
                    <span>Check</span>
                    <span>Baseline</span>
                    <span>Revision</span>
                  </div>
                  {includedChecks(review).map((id) => (
                    <div className="review-row" key={id}>
                      <div>
                        <strong>{checks[id][0]}</strong>
                        <small>{checks[id][1]}</small>
                      </div>
                      {phases.map((phase) => (
                        <label key={phase}>
                          <span className="review-mobile-label">{title(phase)}</span>
                          <select
                            aria-label={[title(v), checks[id][0], title(phase)].join(" ")}
                            ref={(node) => {
                              const key = [v, id, phase].join("-");
                              if (node) controls.current.set(key, node);
                              else controls.current.delete(key);
                            }}
                            data-result={review.observations[v][phase].results[id]}
                            value={review.observations[v][phase].results[id]}
                            disabled={phase === "baseline" && baselineLocked}
                            onChange={(e) => setObservation(v, phase, id, e.target.value)}
                          >
                            <option value="untested">Untested</option>
                            <option value="pass">Pass</option>
                            <option value="fail">Fail</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
                {phases.map((phase) => {
                  const snap = review.observations[v][phase];
                  return (
                    <div key={phase}>
                      {snap.measured && (
                        <p className="edition-context">
                          {title(phase)} capture · {snap.measured.scrollWidth}px document /{" "}
                          {snap.measured.viewportWidth}px viewport · {snap.measured.pageErrorCount}{" "}
                          uncaught errors
                          {captureOverrides(snap).map((override) => (
                            <span className="review-override" key={override.check}>
                              {checks[override.check][0]} recorded as {override.manual} by hand
                              (capture: {override.captured}).
                            </span>
                          ))}
                        </p>
                      )}
                      <details>
                        <summary>{title(phase)} notes</summary>
                        <label>
                          {title(v)} {phase} observations
                          <textarea
                            maxLength={2000}
                            value={snap.notes}
                            readOnly={phase === "baseline" && baselineLocked}
                            onChange={(e) => setObservation(v, phase, "notes", e.target.value)}
                          />
                        </label>
                      </details>
                    </div>
                  );
                })}
              </fieldset>
            ))}
            <div className="review-actions">
              <button
                type="button"
                className="review-primary"
                onClick={() =>
                  download(
                    "focus-revision-review.json",
                    JSON.stringify(
                      {
                        format: "focus-review-v1",
                        version: 1,
                        edition: "Frontend Everything, tenth edition",
                        review,
                        result,
                        baselineFrom: session.baselineFrom,
                        ...(session.editedBaselineFrom && {
                          editedBaselineFrom: session.editedBaselineFrom,
                        }),
                        captureOverrides: exportedOverrides(review),
                        history: session.history.map((a) => ({
                          ...a,
                          result: assess(a.review),
                          captureOverrides: exportedOverrides(a.review),
                        })),
                      },
                      null,
                      2,
                    ),
                    "application/json",
                  )
                }
              >
                Download review JSON
              </button>
              <button type="button" onClick={() => archive(false)} disabled={!hasRevision(review)}>
                Record attempt and retry
              </button>
              <button
                type="button"
                onClick={() => archive(true)}
                disabled={!!result.failing || !!result.incomplete}
              >
                Use revision as next baseline
              </button>
            </div>
            {session.history.length > 0 && (
              <details>
                <summary>Recorded attempts ({session.history.length})</summary>
                <ol>
                  {session.history.map((a, i) => (
                    <li key={i}>
                      Attempt {i + 1} · {assess(a.review).verdict} ·{" "}
                      {new Date(a.recordedAt).toLocaleString()}
                    </li>
                  ))}
                </ol>
              </details>
            )}
            {!replace && (
              <button type="button" ref={replaceTrigger} onClick={() => setReplace(true)}>
                Start a different task
              </button>
            )}
          </>
        )}
        <p className="edition-context" role="status">
          {notice}
        </p>
        {storageNotice && <p role="alert">{storageNotice}</p>}
      </section>
      <EditionGuide />
    </div>
  );
}

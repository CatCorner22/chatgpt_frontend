import { useId, useState } from "react";
import { phases, viewports, type Review } from "./review-model";
import "./keyboard-task.css";

// The optional Field Notes example uses the same blank and corrected submissions.
function fillExample(form: HTMLFormElement | null) {
  const values = {
    fieldName: "Email address",
    sampleType: "email",
    controlName: "Join the list",
    controlError: "Enter an email address, then try again.",
    controlOutcome: "You are on the local preview list.",
  };
  for (const [name, value] of Object.entries(values)) {
    const input = form?.elements.namedItem(name);
    if (input instanceof HTMLInputElement || input instanceof HTMLSelectElement)
      input.value = value;
  }
}

export function KeyboardTaskFields() {
  const [enabled, setEnabled] = useState(false);
  const [role, setRole] = useState("button");
  const id = useId();
  return (
    <div className="keyboard-task-fields">
      <label className="review-check">
        <input
          type="checkbox"
          name="tryKeyboard"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
          aria-controls={id}
        />
        Test one action by keyboard
      </label>
      <fieldset id={id} hidden={!enabled} disabled={!enabled}>
        <legend>Action to test</legend>
        <p>Use a disposable local preview with no real data or external effects.</p>
        <label>
          Control type
          <select name="controlRole" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="button">Button</option>
            <option value="link">Link</option>
            <option value="checkbox">Checkbox</option>
            <option value="recovery">Form error and recovery</option>
          </select>
        </label>
        {role === "recovery" && (
          <>
            <p>
              Use one empty text or email field and one submit button. The form must handle both
              attempts on this page without an action URL or a network request. Focus first submits
              a blank field, then tries the sample you select.
            </p>
            <button type="button" onClick={(event) => fillExample(event.currentTarget.form)}>
              Fill in the Field Notes example
            </button>
            <label>
              Field’s exact accessible name
              <input name="fieldName" required maxLength={100} pattern={".*\\S.*"} />
            </label>
            <label>
              Sample for the second attempt
              <select name="sampleType">
                <option value="email">Email · reader@example.test</option>
                <option value="text">Text · Garden walk</option>
              </select>
            </label>
          </>
        )}
        <label>
          {role === "recovery" ? "Submit button’s exact accessible name" : "Exact accessible name"}
          <input name="controlName" required maxLength={100} pattern={".*\\S.*"} />
        </label>
        {role === "recovery" && (
          <label>
            Exact error after the blank attempt
            <input name="controlError" required maxLength={160} pattern={".*\\S.*"} />
          </label>
        )}
        {role === "checkbox" ? (
          <p>The checkbox must start unchecked and become checked when activated.</p>
        ) : (
          <label>
            {role === "recovery"
              ? "Exact confirmation after correction"
              : "Exact text that should appear"}
            <input name="controlOutcome" required maxLength={160} pattern={".*\\S.*"} />
          </label>
        )}
      </fieldset>
    </div>
  );
}

const reasons: Record<string, string> = {
  observed: "The expected change occurred.",
  recovered:
    "The blank attempt showed the error. Correction cleared it and showed the confirmation.",
  "missing-error": "The blank attempt did not show the expected error.",
  "accepted-blank": "The confirmation appeared after the blank attempt.",
  "missing-success": "The error appeared, but the correction did not show the confirmation.",
  "stale-error": "The confirmation appeared while the error was still on the page.",
  missing: "No control matched the chosen type and accessible name.",
  ambiguous: "More than one control matched.",
  disabled: "The control was disabled.",
  "not-visible": "The control was hidden.",
  "already-present": "The expected outcome was already present before activation.",
  "not-reached": "Tab navigation did not reach the control.",
  "no-visible-focus": "The check could not detect a visible focus indicator.",
  unchanged: "Activation did not produce the expected change.",
  interrupted: "The check ended before it could confirm the outcome.",
  obscured: "Another element covered the control.",
  unsafe: "The check stopped because it could not safely continue.",
};
const statusLabels = {
  passed: "Passed",
  failed: "Failed",
  inconclusive: "Inconclusive",
};

export function KeyboardTaskResults({ review }: { review: Review }) {
  const task = review.keyboardTask;
  if (!task) return null;
  return (
    <section className="keyboard-task-results" aria-label="Keyboard task results">
      <h3>Keyboard task</h3>
      <p>
        {task.role === "recovery" ? (
          <>
            Leave <strong>“{task.field}”</strong> blank, then choose <strong>“{task.name}”</strong>.
            Expect <strong>“{task.error}”</strong>. Enter the sample{" "}
            {task.sample === "email" ? "email address" : "text"} and try again. The error should
            clear and <strong>“{task.outcome}”</strong> should appear.
          </>
        ) : task.role === "checkbox" ? (
          <>
            Check the <strong>“{task.name}”</strong> checkbox.
          </>
        ) : (
          <>
            Activate the <strong>“{task.name}”</strong> {task.role} to reveal{" "}
            <strong>“{task.outcome}”</strong>.
          </>
        )}
      </p>
      <div className="keyboard-task-devices">
        {viewports.map((viewport) => (
          <div key={viewport} className="keyboard-task-device">
            <h4>
              {viewport === "phone" ? "Phone" : "Desktop"} · {review.widths[viewport]} px
            </h4>
            <dl>
              {phases.map((phase) => {
                const result = review.observations[viewport][phase].measured?.journey;
                return (
                  <div key={phase}>
                    <dt>{phase === "baseline" ? "Before" : "After"}</dt>
                    <dd>
                      <strong data-status={result?.status}>
                        {result ? statusLabels[result.status] : "No result yet"}
                      </strong>
                      {result && (
                        <span>{reasons[result.reason] ?? "No further detail was recorded."}</span>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ))}
      </div>
      <p className="keyboard-task-note">
        Test the full visitor task by keyboard and record your own observations. This result leaves
        your manual checks open.
      </p>
    </section>
  );
}

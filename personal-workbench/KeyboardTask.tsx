import { useId, useState } from "react";
import { phases, viewports, type Review } from "./review-model";
import "./keyboard-task.css";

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
        <p>
          Use a harmless control on a disposable local copy. Avoid real data, submissions, and
          deletions.
        </p>
        <label>
          Control type
          <select name="controlRole" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="button">Button</option>
            <option value="link">Link</option>
            <option value="checkbox">Checkbox</option>
          </select>
        </label>
        <label>
          Exact accessible name
          <input name="controlName" required maxLength={100} pattern={".*\\S.*"} />
        </label>
        {role === "checkbox" ? (
          <p>The checkbox must start unchecked and become checked when activated.</p>
        ) : (
          <label>
            Exact text that should appear
            <input name="controlOutcome" required maxLength={160} pattern={".*\\S.*"} />
          </label>
        )}
      </fieldset>
    </div>
  );
}

const reasons: Record<string, string> = {
  observed: "The expected change occurred.",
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
const statusLabels = { passed: "Passed", failed: "Failed", inconclusive: "Inconclusive" };

export function KeyboardTaskResults({ review }: { review: Review }) {
  const task = review.keyboardTask;
  if (!task) return null;
  return (
    <section className="keyboard-task-results" aria-label="Keyboard task results">
      <h3>Keyboard task</h3>
      <p>
        {task.role === "checkbox" ? (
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
        This check covers one action. Test the full visitor task by keyboard and record your own
        observations.
      </p>
    </section>
  );
}

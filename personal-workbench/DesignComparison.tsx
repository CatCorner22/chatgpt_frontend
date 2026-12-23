import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Download } from "lucide-react";
import { downloadBlob } from "@/lib/download-blob";
import { buildStarter, designOf, designs, type Design, type Kind, type Starter } from "./starter";
import { useStarterReport } from "./use-starter-report";
import comparisonProbe from "./comparison-probe.js?raw";
import {
  actions,
  advance,
  blankPreferences,
  compareScreens,
  comparisonText,
  results,
  topics,
  type Check as CheckState,
  type Choice,
  type Progress,
  type Trial,
} from "./design-review";
import "./comparison.css";

type SharedProps = {
  kind: Kind;
  draft: Starter;
  current: CheckState;
  close: (next?: Starter) => void;
};

function TrialFrame({
  kind,
  draft,
  trial,
  letter,
  step,
  retry,
}: {
  kind: Kind;
  draft: Starter;
  trial: Trial;
  letter: string;
  step: (value: unknown) => void;
  retry?: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [session] = useState(() =>
    Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
  );
  // The comparison has its own copies. Preview and Download only use buildStarter.
  const html = useMemo(
    () =>
      buildStarter(kind, draft).replace(
        "</body>",
        () => `<script data-trial="${session}">${comparisonProbe}</script></body>`,
      ),
    [kind, draft, session],
  );
  useLayoutEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source === frame.current?.contentWindow && event.data?.session === session)
        step(event.data.step);
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [step, session]);
  return (
    <section className="design-example" aria-label={trial.design + " design"}>
      <div className="sample-label">
        <h3>
          <span>{letter}</span>
          {trial.design}
        </h3>
        <span className="task-step" data-done={trial.progress === 2} role="status">
          {trial.progress === 2 && <Check size={16} aria-hidden />}
          {actions[kind][trial.progress]}
        </span>
      </div>
      <div className="trial-window">
        <iframe
          ref={frame}
          title={trial.design + " comparison"}
          sandbox="allow-scripts allow-forms"
          srcDoc={html}
        />
      </div>
      <div className="trial-result">
        {results(trial.report)}
        {retry && trial.report === "failed" && (
          <button type="button" onClick={retry}>
            Retry checks
          </button>
        )}
      </div>
    </section>
  );
}

function Pair({ kind, draft, current, alternative, close }: SharedProps & { alternative: Design }) {
  const original = designOf(draft);
  const other = useMemo(() => ({ ...draft, design: alternative }), [draft, alternative]);
  const { report, retry } = useStarterReport(kind, other);
  const [left, setLeft] = useState<Progress>(0);
  const [right, setRight] = useState<Progress>(0);
  const [answers, setAnswers] = useState(blankPreferences);
  const [show, setShow] = useState("b");
  const [size, setSize] = useState("auto");
  const a = { design: original, report: current, progress: left };
  const b = { design: alternative, report, progress: right };
  const measurements = compareScreens(kind, current, report);
  const differences = measurements.filter((m) => m.left !== m.right);
  const checked =
    report && report !== "failed" && report.original.every((r) => r.taskPassed && !r.overflow);
  const ratings = [original, alternative, "Tie", "Undecided"] as const;
  function saveNotes() {
    const note = comparisonText(kind, [a, b], answers);
    downloadBlob(
      new Blob([note], { type: "text/plain;charset=utf-8" }),
      "focus-design-comparison.txt",
    );
  }
  return (
    <div className="design-pair" data-show={show} data-size={size}>
      <div className="compare-task">
        <p>
          {kind === "board"
            ? "Add a task in each design, then change the new task’s status to Done."
            : kind === "directory"
              ? "Search for something absent in each design, then use Clear filters to restore the list."
              : kind === "app"
                ? "Add an item in each design, then check off the new item."
                : "In each design, follow See details and then use Back to top."}
        </p>
        <div role="group" aria-label="Comparison size" className="trial-sizes">
          {(["auto", "phone", "landscape"] as const).map((mode, i) => (
            <button
              key={mode}
              type="button"
              aria-pressed={size === mode}
              onClick={() => setSize(mode)}
            >
              {["Fit", "Phone", "Landscape"][i]}
            </button>
          ))}
        </div>
      </div>
      <div className="trial-tabs" role="group" aria-label="Visible design">
        <button type="button" onClick={() => setShow("a")} aria-pressed={show === "a"}>
          A · {original}
        </button>
        <button type="button" onClick={() => setShow("b")} aria-pressed={show === "b"}>
          B · {alternative}
        </button>
      </div>
      {size === "landscape" && (
        <p className="landscape-hint">Scroll inside the 600 × 360 preview to see its full width.</p>
      )}
      <div className="trial-examples">
        <TrialFrame
          kind={kind}
          draft={draft}
          trial={a}
          letter="A"
          step={(step) => setLeft((x) => advance(x, step))}
        />
        <TrialFrame
          kind={kind}
          draft={other}
          trial={b}
          letter="B"
          step={(step) => setRight((x) => advance(x, step))}
          retry={retry}
        />
      </div>
      <details className="comparison-explainer">
        <summary>
          {measurements.length
            ? `Compare all ${measurements.length} sizes`
            : "How to read the results"}
          {differences.length > 0 && ` · ${differences.length} with different results`}
        </summary>
        <p>
          Task counts successful automatic trials across eight screen sizes. First screen counts
          where the heading takes up at most 35% of the height and the full{" "}
          {kind === "directory" ? "search field" : "button"} is visible. Scrolling down may suit
          your design.
        </p>
        {measurements.length > 0 && (
          <table aria-label="Side-by-side screen results">
            <thead>
              <tr>
                <th scope="col">Screen</th>
                <th scope="col">{original}</th>
                <th scope="col">{alternative}</th>
              </tr>
            </thead>
            <tbody>
              {measurements.map(({ screen, left, right }) => (
                <tr key={screen}>
                  <th scope="row">{screen}</th>
                  <td>{left}</td>
                  <td>{right}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p>
          Above each preview, Focus follows your two actions in that copy. Your test entries stay
          out of the comparison notes and downloads. A design can be easier for you even if the
          browser results match.
        </p>
      </details>
      <section className="design-ballot" aria-label="Your observations">
        <h3>Which works better for you?</h3>
        <p>
          Optional. Your answers stay separate from the browser checks. Save them before changing
          the pair or leaving.
        </p>
        {topics.map((topic) => (
          <fieldset key={topic}>
            <legend>{topic}</legend>
            <div>
              {ratings.map((value: Choice) => (
                <label key={value}>
                  <input
                    type="radio"
                    name={topic}
                    checked={answers[topic] === value}
                    onChange={() => setAnswers((prev) => ({ ...prev, [topic]: value }))}
                  />
                  {value}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </section>
      {report && !checked && (
        <p role="status">
          Focus couldn’t verify {alternative} at all eight sizes. Keep {original} or try the other
          design.
        </p>
      )}
      <div className="compare-actions">
        <button type="button" onClick={saveNotes}>
          <Download size={16} aria-hidden />
          Save comparison
        </button>
        <button type="button" onClick={() => close()}>
          Keep {original}
        </button>
        <button
          type="button"
          className="review-primary"
          disabled={!checked}
          onClick={() => {
            if (checked) close(other);
          }}
        >
          Use {alternative}
        </button>
      </div>
    </div>
  );
}

export function DesignComparison({
  kind,
  draft,
  current,
  repaired,
  close,
}: SharedProps & { repaired: boolean }) {
  const original = designOf(draft);
  const options = designs.filter((d) => d !== original);
  const [alternative, setAlternative] = useState<Design>(options[0]!);
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <section className="compare-view" aria-labelledby="compare-title">
      <div className="design-bar">
        <h2 id="compare-title" ref={title} tabIndex={-1}>
          Compare designs
        </h2>
        <button type="button" onClick={() => close()}>
          <ArrowLeft size={17} aria-hidden />
          Back to preview
        </button>
      </div>
      <p>
        Both copies start with your words and the original layout.
        {repaired &&
          " Keeping " +
            original +
            " preserves your selected repair. Choosing another design starts fresh checks."}
      </p>
      <div className="compare-options" role="group" aria-label="Alternative design">
        <strong>Compare {original} with</strong>
        {options.map((design) => (
          <button
            type="button"
            key={design}
            aria-pressed={alternative === design}
            onClick={() => setAlternative(design)}
          >
            <i aria-hidden data-design={design} />
            {design}
          </button>
        ))}
      </div>
      <Pair
        key={alternative}
        kind={kind}
        draft={draft}
        current={current}
        alternative={alternative}
        close={close}
      />
    </section>
  );
}

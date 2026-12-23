import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LiveDraft } from "./DesignDesk";
import { designOf, type Kind, type Starter } from "./starter";
import { downloadBlob } from "@/lib/download-blob";
import { checkStarter, sizes, type Report, type Reading } from "./starter-check";
import {
  layoutPlans,
  complete,
  improvedLayout,
  labelFor,
  readings,
  total,
  type LayoutTrial,
} from "./layout-review";

type Props = {
  kind: Kind;
  draft: Starter;
  current: Report;
  repaired: boolean;
  close: (trial?: LayoutTrial) => void;
};

function outcome(r: Reading) {
  if (!r.taskPassed) return "Task failed";
  if (r.overflow) return r.overflow + " px of sideways scrolling";
  if (r.actionBottom > r.height)
    return "Scroll " + (r.actionBottom - r.height) + " px to see the action";
  if (r.titleHeight > r.height * 0.35) return "Heading occupies over 35% of the screen";
  return "Fits";
}

function ScreenComparison({
  baseline,
  chosen,
  kind,
  selected,
}: {
  baseline: LayoutTrial;
  chosen: LayoutTrial;
  kind: Kind;
  selected: number;
}) {
  const [screen, setScreen] = useState(sizes.length - 1);
  const [original, setOriginal] = useState(false);
  useLayoutEffect(() => setOriginal(false), [selected]);
  const showingOriginal = original && selected !== 0;
  const shown = showingOriginal ? baseline : chosen;
  const reading = readings(shown)[screen]!;
  const prior = readings(baseline)[screen]!;
  const next = readings(chosen)[screen]!;
  const delta = next.actionBottom - prior.actionBottom;
  return (
    <section className="screen-check" aria-label="Compare screen sizes">
      <div className="screen-controls">
        <label>
          Tested screen
          <select value={screen} onChange={(e) => setScreen(Number(e.target.value))}>
            {readings(chosen).map((r, i) => (
              <option value={i} key={i}>
                {r.width} × {r.height} · {outcome(r) === "Fits" ? "Fits" : "Review"}
              </option>
            ))}
          </select>
        </label>
        {selected !== 0 && (
          <button
            type="button"
            className="file-action"
            onClick={() => setOriginal(!showingOriginal)}
          >
            {showingOriginal ? "Show selection" : "Show original layout"}
          </button>
        )}
      </div>
      <LiveDraft
        kind={kind}
        draft={shown.draft}
        key={showingOriginal ? 0 : selected}
        viewport={reading}
        htmlOverride={shown.repaired ? shown.report.repair?.html : undefined}
      />
      <div className="screen-readout" role="status">
        <strong>
          {showingOriginal || selected === 0 ? "Original" : "Selection"} · {designOf(shown.draft)} ·{" "}
          {labelFor(shown.settings)}
        </strong>
        <span>
          {outcome(reading)}. Main action ends at {reading.actionBottom} px. First entry starts at{" "}
          {reading.entryTop} px.
        </span>
        {selected !== 0 && (
          <span>
            {delta === 0
              ? "The action stays at the same height."
              : "The selected layout moves the action " +
                Math.abs(delta) +
                " px " +
                (delta < 0 ? "up." : "down.")}{" "}
            Original · {outcome(prior)}. Selection · {outcome(next)}.
          </span>
        )}
      </div>
    </section>
  );
}
export function LayoutReview({ kind, draft, current, repaired, close }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [trials, setTrials] = useState<LayoutTrial[]>([]);
  const [selected, setSelected] = useState(0);
  const [failed, setFailed] = useState(false);
  const [across, setAcross] = useState(false);
  const count = across ? 18 : 6;
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function run() {
      const choices = layoutPlans(draft, across);
      const list: LayoutTrial[] = [
        { draft, settings: choices[0]!.settings, report: current, repaired },
      ];
      setTrials([...list]);
      for (const { settings, draft: plan } of choices.slice(1)) {
        const report = await checkStarter(kind, plan, signal);
        if (signal.aborted) return;
        list.push({ draft: plan, settings, report, repaired: !!report.repair });
        setTrials([...list]);
      }
    }
    run().catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [kind, draft, current, repaired, attempt, across]);
  const chosen = trials[selected];
  const done = trials.length === count;
  const suggestion = done ? improvedLayout(trials) : -1;
  const usable = chosen && complete(readings(chosen));
  const label = (t: LayoutTrial) =>
    (across ? designOf(t.draft) + " · " : "") + labelFor(t.settings);
  function exportResults() {
    const results = trials.map((trial) => ({
      design: designOf(trial.draft),
      ...trial.settings,
      repairSelected: trial.repaired,
      screens: readings(trial).map(
        ({ width, height, actionBottom, entryTop, titleHeight, taskPassed, overflow }) => ({
          width,
          height,
          actionBottom,
          entryTop,
          titleHeight,
          taskPassed,
          overflow,
        }),
      ),
    }));
    const data = { format: "focus-layout-results", version: 1, kind, selected, results };
    downloadBlob(
      new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" }),
      "focus-layout-results.json",
    );
  }
  return (
    <section className="layout-review" aria-labelledby="layout-title">
      <div className="design-bar">
        <h2 id="layout-title" tabIndex={-1} ref={heading}>
          Explore layouts
        </h2>
        <button onClick={() => close()}>
          {done || failed ? "Keep current layout" : "Cancel layout checks"}
        </button>
      </div>
      <p>
        Focus tries two layouts and three heading styles with your content. Each score counts
        screens where the task works, the page fits horizontally, the main action is visible, and
        the heading uses at most 35% of the height.
      </p>
      <label className="scope-picker">
        <input
          type="checkbox"
          checked={across}
          onChange={(e) => {
            setSelected(0);
            setFailed(false);
            setTrials([]);
            setAcross(e.currentTarget.checked);
          }}
        />
        Check all 18 layouts across Classic, Studio, and Print
      </label>
      <progress
        className="layout-progress"
        aria-label="Layouts checked"
        max={count}
        value={trials.length}
      />
      <div className="design-desk">
        <div>
          <p role="status">
            {failed
              ? "The browser stopped checking layouts. Your work is unchanged."
              : done
                ? suggestion >= 0
                  ? label(trials[suggestion]!) + " fits more screens without losing a previous fit."
                  : total(readings(trials[0]!)) === sizes.length
                    ? "Your current layout fits all eight screens."
                    : "No other layout improved the fit without a tradeoff."
                : "Checked " + trials.length + " of " + count + " layouts…"}
          </p>
          {failed && (
            <button
              onClick={() => {
                setSelected(0);
                setFailed(false);
                setAttempt((a) => a + 1);
              }}
            >
              Retry layout checks
            </button>
          )}
          <div className="layout-trials" role="group" aria-label="Tested layouts">
            {trials.map((trial, i) => {
              const rows = readings(trial);
              return (
                <button key={i} aria-pressed={i === selected} onClick={() => setSelected(i)}>
                  <span>
                    <strong>{label(trial)}</strong>
                    <small>
                      {[
                        i === 0 ? "Current" : i === suggestion ? "Better fit" : "",
                        trial.repaired ? "With repair" : "",
                        complete(rows) ? "" : "Check failed",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <b>
                    {total(rows)}/{sizes.length}
                  </b>
                </button>
              );
            })}
          </div>
          <p>
            Your current layout keeps its selected version. Alternatives include any verified
            repair. Pick the look you prefer.
          </p>
          <button
            className="review-primary"
            disabled={!done || !selected || !usable}
            onClick={() => {
              if (chosen && usable && done && selected) close(chosen);
            }}
          >
            Use this layout
          </button>
          {done && (
            <button className="file-action" type="button" onClick={exportResults}>
              Save layout results
            </button>
          )}
        </div>
        {chosen && (
          <ScreenComparison baseline={trials[0]!} chosen={chosen} kind={kind} selected={selected} />
        )}
      </div>
    </section>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Type } from "lucide-react";
import { LiveDraft } from "./DesignDesk";
import { designOf, type Kind, type Starter } from "./starter";
import { downloadBlob } from "@/lib/download-blob";
import {
  checkStarter,
  sizes,
  modeLabels,
  readingModes,
  readingPreview,
  type ReadingMode,
  type Report,
} from "./starter-check";
import {
  layoutPlans,
  complete,
  improvedLayout,
  labelFor,
  readings,
  total,
  type LayoutTrial,
} from "./layout-review";
import {
  compareReading,
  compareSets,
  entryCount,
  concerns,
  entryReach,
  layoutReceipt,
  outcome,
  readingSuggestion,
  score,
  tasksAndWidthsPass,
  trialHtml,
  type ReadingSet,
} from "./reading-review";

type Props = {
  kind: Kind;
  draft: Starter;
  current: Report;
  repaired: boolean;
  close: (trial?: LayoutTrial) => void;
};

function ScreenComparison({
  baseline,
  chosen,
  kind,
  selected,
  sets,
}: {
  baseline: LayoutTrial;
  chosen: LayoutTrial;
  kind: Kind;
  selected: number;
  sets: ReadingSet[] | undefined;
}) {
  const [screen, setScreen] = useState(sizes.length - 1);
  const [original, setOriginal] = useState(false);
  const [mode, setMode] = useState<ReadingMode>("standard");
  useLayoutEffect(() => setOriginal(false), [selected]);
  const shownMode = sets ? mode : "standard";
  const showingOriginal = original && selected !== 0;
  const shown = showingOriginal ? baseline : chosen;
  const set = sets?.[selected];
  const activeSet = showingOriginal ? sets?.[0] : set;
  const rows = activeSet?.[shownMode] ?? readings(shown);
  const prior = (sets?.[0]?.[shownMode] ?? readings(baseline))[screen]!;
  const next = (set?.[shownMode] ?? readings(chosen))[screen]!;
  const reading = showingOriginal ? prior : next;
  const delta = next.actionBottom - prior.actionBottom;
  const issues = activeSet ? concerns(activeSet) : [];
  const index = issues.findIndex((item) => item.mode === shownMode && item.screen === screen);
  const issue = issues.length ? issues[(index + 1) % issues.length] : undefined;
  const copy = readingPreview(trialHtml(kind, shown), shownMode);
  return (
    <section className="screen-check" aria-label="Compare screen sizes">
      {activeSet && (
        <div className="reading-strip" role="group" aria-label="Reading settings">
          {readingModes.map((m) => (
            <button key={m} type="button" aria-pressed={m === mode} onClick={() => setMode(m)}>
              {modeLabels[m]} <strong>{total(activeSet[m])}/8</strong>
            </button>
          ))}
        </div>
      )}
      <div className="screen-controls">
        <label>
          Tested screen
          <select value={screen} onChange={(e) => setScreen(Number(e.target.value))}>
            {rows.map((r, i) => (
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
      <LiveDraft kind={kind} draft={shown.draft} viewport={reading} htmlOverride={copy} />
      <div className="screen-readout" role="status">
        <strong>
          {showingOriginal || selected === 0 ? "Original" : "Selection"} · {designOf(shown.draft)} ·{" "}
          {labelFor(shown.settings)}
          {set && " · " + modeLabels[shownMode]}
        </strong>
        <span>
          {outcome(reading)}. Main action ends at {reading.actionBottom} px. {entryReach(reading)}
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
        {activeSet && (
          <span>
            {tasksAndWidthsPass(activeSet)
              ? "The task worked without sideways scrolling in all 24 checks."
              : "Check the task or sideways scrolling before using this layout."}
          </span>
        )}
      </div>
      {issue && (index < 0 || issues.length > 1) && (
        <button
          className="review-issue"
          type="button"
          onClick={() => {
            setMode(issue.mode);
            setScreen(issue.screen);
          }}
        >
          {index < 0 ? "Review first issue" : "Next issue"} · {modeLabels[issue.mode]} ·{" "}
          {sizes[issue.screen]!.width} × {sizes[issue.screen]!.height}
          <ChevronRight aria-hidden size={18} />
        </button>
      )}
    </section>
  );
}

type ReadingCheck =
  | { status: "idle" | "failed" }
  | { status: "running"; completed: number }
  | { status: "ready"; trials: LayoutTrial[]; sets: ReadingSet[] };

export function LayoutReview({ kind, draft, current, repaired, close }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [trials, setTrials] = useState<LayoutTrial[]>([]);
  const [selected, setSelected] = useState(0);
  const [failed, setFailed] = useState(false);
  const [across, setAcross] = useState(false);
  const count = across ? 18 : 6;
  const [extra, setExtra] = useState<ReadingCheck>({ status: "idle" });
  const checking = useRef<AbortController | null>(null);
  const running = extra.status === "running";
  const sets = extra.status === "ready" && extra.trials === trials ? extra.sets : undefined;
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
    return () => {
      controller.abort();
      checking.current?.abort();
      checking.current = null;
    };
  }, [kind, draft, current, repaired, attempt, across]);
  function resetReading() {
    checking.current?.abort();
    checking.current = null;
    setExtra({ status: "idle" });
  }
  const chosen = trials[selected];
  const done = trials.length === count;
  async function checkReading() {
    if (!done || checking.current) return;
    const controller = new AbortController();
    checking.current = controller;
    const { signal } = controller;
    setExtra({ status: "running", completed: 0 });
    try {
      const result = await compareReading(kind, trials, signal, (completed) => {
        if (!signal.aborted) setExtra({ status: "running", completed });
      });
      if (!signal.aborted) setExtra({ status: "ready", trials, sets: result });
    } catch {
      if (!signal.aborted) setExtra({ status: "failed" });
    } finally {
      if (checking.current === controller) checking.current = null;
    }
  }
  const suggestion = sets ? readingSuggestion(sets) : done ? improvedLayout(trials) : -1;
  const passes = (trial: LayoutTrial, i: number) =>
    sets ? tasksAndWidthsPass(sets[i]!) : complete(readings(trial));
  const points = (trial: LayoutTrial, i: number) =>
    sets ? score(sets[i]!) : total(readings(trial));
  const maximum = sizes.length * (sets ? readingModes.length : 1);
  const changes = sets && selected ? compareSets(sets[0]!, sets[selected]!) : undefined;
  const usable = chosen && passes(chosen, selected) && !running;
  const label = (t: LayoutTrial) =>
    (across ? designOf(t.draft) + " · " : "") + labelFor(t.settings);
  function exportResults() {
    const data = layoutReceipt(kind, trials, selected, sets);
    downloadBlob(
      new Blob([JSON.stringify(data, null, 2) + "\n"], {
        type: "application/json",
      }),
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
        A fit means the task works without sideways scrolling, the action is in view, and the
        heading uses at most 35% of the screen height. Scrolling down can still be fine.
      </p>
      <label className="scope-picker">
        <input
          type="checkbox"
          checked={across}
          onChange={(e) => {
            resetReading();
            setSelected(0);
            setFailed(false);
            setTrials([]);
            setAcross(e.currentTarget.checked);
          }}
        />
        Check all 18 layouts across Classic, Studio, and Print
      </label>
      {!done && (
        <progress
          className="layout-progress"
          aria-label="Layouts checked"
          max={count}
          value={trials.length}
        />
      )}
      {done && (
        <div className="reading-check">
          <div>
            <strong>
              <Type size={19} aria-hidden /> Reading settings
            </strong>
            <p>
              Try 150% base type and wider spacing separately at all eight sizes. These settings
              only affect the test copies.
            </p>
            {extra.status === "running" && (
              <progress
                className="layout-progress"
                aria-label="Reading checks"
                max={count}
                value={extra.completed}
              />
            )}
            {extra.status === "failed" && (
              <p role="alert">Reading checks stopped. Standard results are still available.</p>
            )}
          </div>
          <button type="button" onClick={running || sets ? resetReading : checkReading}>
            {running
              ? "Cancel reading checks"
              : sets
                ? "Use standard checks"
                : extra.status === "failed"
                  ? "Retry reading checks"
                  : "Check reading settings"}
          </button>
        </div>
      )}
      <div className="design-desk">
        <div>
          <p role="status">
            {failed
              ? "The browser stopped checking layouts. Your work is unchanged."
              : extra.status === "running"
                ? "Checked reading settings for " + extra.completed + " of " + count + " layouts…"
                : done
                  ? suggestion >= 0
                    ? label(trials[suggestion]!) +
                      " improves the score from " +
                      points(trials[0]!, 0) +
                      " to " +
                      points(trials[suggestion]!, suggestion) +
                      " out of " +
                      maximum +
                      " and keeps every previous fit."
                    : !passes(trials[0]!, 0)
                      ? "Review the task or sideways scrolling in the original first."
                      : points(trials[0]!, 0) === maximum
                        ? sets
                          ? "Your current layout fits all 24 checks."
                          : "Your current layout fits all eight screens."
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
            {trials.map((trial, i) => (
              <button key={i} aria-pressed={i === selected} onClick={() => setSelected(i)}>
                <span>
                  <strong>{label(trial)}</strong>
                  <small>
                    {[
                      i === 0 ? "Current" : i === suggestion ? "Better fit" : "",
                      trial.repaired ? "With repair" : "",
                      passes(trial, i)
                        ? sets
                          ? "First entry " + entryCount(sets[i]!) + "/24"
                          : ""
                        : "Check failed",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <b>
                  {points(trial, i)}/{maximum}
                </b>
              </button>
            ))}
          </div>
          {sets ? (
            <div className="reach-summary">
              {changes && (
                <dl aria-label="Changes from original">
                  <div>
                    <dt>Screen fits</dt>
                    <dd>
                      {changes.gained} gained · {changes.lost} lost
                    </dd>
                  </div>
                  <div>
                    <dt>First entry</dt>
                    <dd>
                      {changes.entryGained} gained · {changes.entryLost} lost
                    </dd>
                  </div>
                </dl>
              )}
              <p>
                First entry counts the checks with at least 32 px of room for the start of the
                content. It’s separate from the fit score.
              </p>
            </div>
          ) : (
            <p>
              Alternatives include verified repairs. Select a layout to inspect it before applying
              it.
            </p>
          )}
          <div className="file-tools">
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
              <button type="button" disabled={running} onClick={exportResults}>
                Save layout results
              </button>
            )}
          </div>
        </div>
        {chosen && (
          <ScreenComparison
            baseline={trials[0]!}
            chosen={chosen}
            kind={kind}
            selected={selected}
            sets={sets}
          />
        )}
      </div>
    </section>
  );
}

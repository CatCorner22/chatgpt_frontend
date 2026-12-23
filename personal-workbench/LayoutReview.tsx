import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LiveDraft } from "./DesignDesk";
import { type Kind, type Starter } from "./starter";
import { checkStarter, sizes, type Report } from "./starter-check";
import {
  combinations,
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
export function LayoutReview({ kind, draft, current, repaired, close }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [trials, setTrials] = useState<LayoutTrial[]>([]);
  const [selected, setSelected] = useState(0);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function run() {
      const choices = combinations(draft);
      const list: LayoutTrial[] = [{ draft, settings: choices[0]!, report: current, repaired }];
      setTrials([...list]);
      for (const settings of choices.slice(1)) {
        const plan = { ...draft, ...settings };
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
  }, [kind, draft, current, repaired, attempt]);
  const chosen = trials[selected];
  const suggestion = improvedLayout(trials);
  const done = trials.length === 6;
  const usable = chosen && complete(readings(chosen));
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
      <div className="design-desk">
        <div>
          <p role="status">
            {failed
              ? "The browser stopped checking layouts. Your work is unchanged."
              : done
                ? suggestion >= 0
                  ? labelFor(trials[suggestion]!.settings) +
                    " fits more screens without losing a previous fit."
                  : "No alternative improved the fit without a tradeoff."
                : "Checked " + trials.length + " of 6 layouts…"}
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
                    <strong>{labelFor(trial.settings)}</strong>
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
        </div>
        {chosen && (
          <LiveDraft
            draft={chosen.draft}
            kind={kind}
            htmlOverride={chosen.repaired ? chosen.report.repair?.html : undefined}
            key={selected}
          />
        )}
      </div>
    </section>
  );
}

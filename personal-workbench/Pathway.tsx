import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, CircleCheck, ScanEye, CircleAlert, PanelsTopLeft } from "lucide-react";
import { fits, type Report } from "./starter-check";
import { DesignComparison } from "./DesignComparison";
import { DirectoryImport } from "./DirectoryImport";
import { Appearance, LiveDraft, PlanTools } from "./DesignDesk";
import { SaveProject } from "./ProjectFiles";
import { LayoutReview } from "./LayoutReview";
import type { HistoryButtons } from "./plans";
import { entryLimit } from "./directory-import";
import { useStarterReport } from "./use-starter-report";
import { downloadBlob } from "@/lib/download-blob";
import {
  buildStarter,
  designOf,
  validStarter,
  primaryAction,
  type Starter,
  type Kind,
} from "./starter";

import { choices, stops, type Walk, type Stop, type Project } from "./walk";
export function ProjectChoice({ choose }: { choose: (project: Project) => void }) {
  return (
    <div className="project-choices">
      {(Object.keys(choices) as Project[]).map((id) => {
        const { label, text, icon: Icon } = choices[id];
        return (
          <button key={id} aria-label={label} onClick={() => choose(id)}>
            <Icon aria-hidden size={26} strokeWidth={1.8} />
            <strong>{label}</strong>
            <span>{text}</span>
            <ArrowRight aria-hidden size={21} />
          </button>
        );
      })}
    </div>
  );
}

export function Pathway({
  walk,
  go,
  previewReady,
}: {
  walk: Walk;
  go: (stop: Stop) => void;
  previewReady: boolean;
}) {
  const { project, stop } = walk;
  const current = stops.indexOf(stop);
  const labels = {
    choose: "Project",
    plan: project === "edit" ? "Trial plan" : "Plan",
    preview: project === "edit" ? "Source and proposal" : "Preview",
    review: "Review",
  };
  return (
    <nav aria-label="Garden Path" className="pathway">
      <div className="path-meta">
        <strong>{project && stop !== "choose" ? choices[project].label : "Garden Path"}</strong>
        <span role="status">
          Step {current + 1} of {stops.length} · {labels[stop]}
        </span>
      </div>
      <ol>
        {stops.map((id, i) => (
          <li key={id}>
            <button
              type="button"
              aria-current={id === stop ? "step" : undefined}
              disabled={
                (!project && id !== "choose" && id !== stop) || (id === "preview" && !previewReady)
              }
              onClick={() => go(id)}
            >
              <span aria-hidden>{i + 1}</span>
              {labels[id]}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function StarterEditor({
  kind,
  draft,
  change,
  preview,
  storageIssue,
  history,
}: {
  kind: Kind;
  draft: Starter;
  change: (value: Starter, typing?: string) => void;
  history: HistoryButtons;
  storageIssue: boolean;
  preview: () => void;
}) {
  const app = kind === "app";
  const directory = kind === "directory";
  const board = kind === "board";
  const [error, setError] = useState("");
  function update(patch: Partial<Starter>, typing?: string) {
    const next = { ...draft, ...patch };
    change(next, typing);
    setError("");
  }
  return (
    <div className="design-desk">
      <section className="starter-plan edition-card">
        <h2>
          {board
            ? "Plan your board"
            : directory
              ? "Plan your directory"
              : app
                ? "Plan your checklist"
                : "Plan your website"}
        </h2>
        <PlanTools kind={kind} draft={draft} history={history} />
        <p className="save-hint" role={storageIssue ? "alert" : undefined}>
          {storageIssue
            ? "Tab storage is unavailable. Download a copy before reloading."
            : "Save a project file to edit again after closing this tab."}
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!validStarter(draft)) {
              setError("Enter a title, a description, and at least one line of content.");
              return;
            }
            preview();
          }}
        >
          <label>
            {board
              ? "Board name"
              : directory
                ? "Directory name"
                : app
                  ? "App name"
                  : "Website name"}
            <input
              required
              maxLength={100}
              value={draft.title}
              onChange={(e) => update({ title: e.target.value }, "title")}
            />
          </label>
          <label>
            Short description
            <textarea
              rows={2}
              required
              maxLength={450}
              value={draft.summary}
              onChange={(e) => update({ summary: e.target.value }, "summary")}
            />
          </label>
          <label>
            {board
              ? "Board tasks"
              : directory
                ? "Directory entries"
                : app
                  ? "Checklist items"
                  : "Page details"}
            <small>
              {board
                ? "Enter one task per line. Add | Doing or | Done to set its status. Other tasks start in To do."
                : directory
                  ? "Enter one entry per line. Use Name | Category | Details or just a name."
                  : app
                    ? "Enter one item per line."
                    : "Enter one topic per line. Separate a heading and its answer with | to make a section that opens and closes."}
            </small>
            <textarea
              rows={6}
              required
              maxLength={entryLimit}
              value={draft.entries}
              onChange={(e) => update({ entries: e.target.value }, "entries")}
            />
          </label>
          {directory && (
            <DirectoryImport entries={draft.entries} update={(entries) => update({ entries })} />
          )}
          <Appearance draft={draft} update={update} />
          {error && !validStarter(draft) && <p role="alert">{error}</p>}
          <button type="submit" className="review-primary">
            Preview {kind}
          </button>
        </form>
      </section>
      <LiveDraft draft={draft} kind={kind} />
    </div>
  );
}

function CheckResults({
  kind,
  report,
  selectedRepair,
  toggle,
  retry,
}: {
  kind: Kind;
  report: Report | "failed" | null;
  selectedRepair: string | null;
  toggle: () => void;
  retry: () => void;
}) {
  const revised = selectedRepair !== null;
  if (!report)
    return (
      <div className="starter-check" role="status">
        <ScanEye aria-hidden size={20} />
        {revised
          ? "Rechecking your selected repair before preview and download."
          : `Trying your ${kind} on small, wide, and landscape screens…`}
      </div>
    );
  if (report === "failed" || (revised && selectedRepair !== report.repair?.html))
    return (
      <div className="starter-check attention">
        <span role="status">
          {revised
            ? "The browser could not verify the repair you selected. Try again or choose the original."
            : "The browser check stopped. Your original is still available."}
        </span>
        <button onClick={retry}>Try again</button>
        {revised && <button onClick={toggle}>Use original</button>}
      </div>
    );
  const { original, repair } = report;
  const problem =
    original.find((r) => !r.taskPassed || r.overflow) ??
    original.find((r) => r.actionBottom > r.height) ??
    original.find((r) => !fits(r));
  const clean = !problem;
  const Icon = clean || revised ? CircleCheck : repair ? ScanEye : CircleAlert;
  const action = primaryAction[kind];
  const change =
    repair &&
    [
      repair.adjustment.formFirst && "moves the new item field above the list",
      repair.adjustment.compact && "uses smaller type for the heading and introduction",
    ]
      .filter(Boolean)
      .join(" and ");
  return (
    <aside
      aria-label="Automatic checks"
      className={"starter-check" + (!clean && !repair ? " attention" : "")}
    >
      <Icon size={21} aria-hidden />
      <div>
        <strong role="status">
          {clean
            ? `Checks passed at all ${original.length} screen sizes`
            : repair
              ? revised
                ? "Repaired version selected for download"
                : "Repair available · Original selected"
              : "Review the original before downloading"}
        </strong>
        {problem && (
          <p>
            At {problem.width} × {problem.height},{" "}
            {!problem.taskPassed
              ? "the visitor task failed."
              : problem.overflow
                ? "the page scrolls sideways."
                : problem.actionBottom > problem.height
                  ? `the original needs ${problem.actionBottom - problem.height} px of scrolling to show the full “${action}” ${kind === "directory" ? "field" : "button"}.`
                  : "the original heading uses more than 35% of the screen height."}
          </p>
        )}
        {repair && <p>The repair {change}. Switching versions restarts the preview.</p>}
        {!clean && !repair && <p>Focus couldn’t verify a repair. Try editing the plan.</p>}
        <details>
          <summary>What Focus tested</summary>
          <p>
            {kind === "board"
              ? "Add a task, move it to Doing and Done, undo the last move, and verify progress."
              : kind === "directory"
                ? "Search the list, filter a category, change the order, and clear an empty search."
                : kind === "app"
                  ? "Reject a blank item, add a new one, check it off, and verify progress."
                  : "Follow See details, open and close a section if present, and return to the top."}{" "}
            These tests run on separate copies in this browser.
          </p>
          <p>
            Focus checks for sideways scrolling, a heading taller than 35% of the screen, and
            whether {action} fits on the first screen. The height targets are design suggestions.
            Scrolling down is fine if it suits your project.
          </p>
          {repair && (
            <p>
              Both versions passed the visitor task. Measurements show the original → repair, in
              pixels.
            </p>
          )}
          <ul>
            {original.map((r, i) => {
              const other = repair?.readings[i];
              return (
                <li key={`${r.width}x${r.height}`}>
                  <strong>
                    {r.width} × {r.height}
                  </strong>{" "}
                  · Task {r.taskPassed ? "passed" : "failed"}
                  {r.overflow
                    ? " · Sideways scroll " + r.overflow + " px"
                    : " · No sideways scroll"}
                  <div>
                    Heading height {r.titleHeight}
                    {other && " → " + other.titleHeight} px · Bottom of {action} {r.actionBottom}
                    {other && " → " + other.actionBottom} px
                    {" · First entry "}
                    {r.entryTop}
                    {other && " → " + other.entryTop} px from the top
                  </div>
                  {!other && !fits(r) && (
                    <div>
                      {r.actionBottom > r.height
                        ? action + " needs scrolling."
                        : "The heading takes over 35% of the screen."}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      </div>
      {repair && (
        <button type="button" onClick={toggle}>
          {revised ? "Show original" : "Preview repair"}
        </button>
      )}
    </aside>
  );
}

export function StarterPreview({
  kind,
  draft,
  change,
  storageIssue,
  selectedRepair,
  selectRepair,
  go,
}: {
  kind: Kind;
  draft: Starter;
  change: (draft: Starter) => void;
  storageIssue: boolean;
  selectedRepair: string | null;
  selectRepair: (html: string | null) => void;
  go: (stop: Stop) => void;
}) {
  const [view, setView] = useState("full");
  const { report, retry } = useStarterReport(kind, draft);
  const [comparing, setComparing] = useState(false);
  const [exploring, setExploring] = useState(false);
  const explore = useRef<HTMLButtonElement>(null);
  const explored = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useLayoutEffect(() => {
    if (!comparing && returning.current) {
      trigger.current?.focus();
      returning.current = false;
    }
  }, [comparing]);
  const design = designOf(draft);
  useLayoutEffect(() => {
    if (!exploring && explored.current) {
      explored.current = false;
      explore.current?.focus();
    }
  }, [exploring]);
  function close(next?: Starter) {
    if (next) {
      change(next);
    }
    returning.current = true;
    setComparing(false);
  }
  const verifiedRepair = report && report !== "failed" ? report.repair?.html : undefined;
  const html =
    selectedRepair === null
      ? buildStarter(kind, draft)
      : selectedRepair === verifiedRepair
        ? verifiedRepair
        : undefined;
  return (
    <section className="starter-preview edition-card">
      {comparing && (
        <DesignComparison
          kind={kind}
          draft={draft}
          current={report}
          repaired={selectedRepair !== null}
          close={close}
        />
      )}
      {exploring && report && report !== "failed" && (
        <LayoutReview
          kind={kind}
          draft={draft}
          current={report}
          repaired={selectedRepair !== null}
          close={(trial) => {
            if (trial) {
              change(trial.draft);
              if (trial.repaired && trial.report.repair) selectRepair(trial.report.repair.html);
            }
            explored.current = true;
            setExploring(false);
          }}
        />
      )}
      <div hidden={comparing || exploring}>
        <div className="design-bar">
          <div>
            <h2>Try your {kind}</h2>
            <span className="current-look">
              <i aria-hidden data-design={design} />
              {design} · {draft.color}
            </span>
          </div>
          <div className="file-tools">
            <button
              type="button"
              ref={explore}
              aria-disabled={!report || report === "failed" || !html}
              onClick={() => {
                if (report && report !== "failed" && html) setExploring(true);
              }}
            >
              Explore layouts
            </button>
            <button
              type="button"
              className="compare-launch"
              ref={trigger}
              onClick={() => setComparing(true)}
            >
              <PanelsTopLeft size={18} aria-hidden />
              Compare designs
            </button>
          </div>
        </div>
        {storageIssue && (
          <p role="alert">
            Your browser couldn’t save the design. Download your page before reloading.
          </p>
        )}
        <p>
          {kind === "board"
            ? "Try moving a task. The HTML starts with the tasks in your plan. Open the download to save and restore board progress."
            : kind === "directory"
              ? "Search by name, narrow the list by category, and try changing the order. Your download opens with every entry."
              : kind === "app"
                ? "Add an item, then check it off. Your download starts with the list from your plan."
                : "Follow the link to Details and try the sections. The download contains this page."}
        </p>
        <CheckResults
          report={report}
          kind={kind}
          selectedRepair={selectedRepair}
          toggle={() => selectRepair(selectedRepair === null ? (verifiedRepair ?? null) : null)}
          retry={retry}
        />
        <div className="preview-tools">
          <button type="button" aria-pressed={view === "full"} onClick={() => setView("full")}>
            Full width
          </button>
          <button type="button" aria-pressed={view === "phone"} onClick={() => setView("phone")}>
            Phone
          </button>
          <button
            type="button"
            aria-pressed={view === "landscape"}
            onClick={() => setView("landscape")}
          >
            Landscape
          </button>
          <button type="button" onClick={() => go("plan")}>
            Edit plan
          </button>
          <SaveProject draft={draft} kind={kind} />
          <button
            type="button"
            className="review-primary"
            disabled={!html}
            onClick={() => {
              if (html)
                downloadBlob(
                  new Blob([html], { type: "text/html;charset=utf-8" }),
                  "focus-" + kind + ".html",
                );
            }}
          >
            Download HTML
          </button>
        </div>
        {view === "landscape" && (
          <p className="landscape-hint">
            600 × 360 preview. Scroll sideways inside the preview to see the full width.
          </p>
        )}
        {html && (
          <div className="preview-window">
            <iframe
              title={
                kind === "board"
                  ? "Task board preview"
                  : kind === "directory"
                    ? "Directory preview"
                    : choices[kind].label + " preview"
              }
              sandbox="allow-scripts allow-forms"
              srcDoc={html}
              className={view}
              data-layout={draft.layout}
            />
          </div>
        )}
        <button className="review-primary" type="button" onClick={() => go("review")}>
          Continue to review
        </button>
      </div>
    </section>
  );
}

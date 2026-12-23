import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, CircleCheck, ScanEye, CircleAlert, PanelsTopLeft } from "lucide-react";
import { fits, type Report } from "./starter-check";
import { DesignComparison } from "./DesignComparison";
import { DirectoryImport } from "./DirectoryImport";
import { entryLimit } from "./directory-import";
import { useStarterReport } from "./use-starter-report";
import { downloadBlob } from "@/lib/download-blob";
import {
  buildStarter,
  colors,
  designOf,
  validStarter,
  primaryAction,
  type Starter,
  type Kind,
} from "./starter";

import { choices, saveStarter, stops, type Walk, type Stop, type Project } from "./walk";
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
}: {
  kind: Kind;
  draft: Starter;
  change: (value: Starter) => void;
  preview: () => void;
}) {
  const app = kind === "app";
  const directory = kind === "directory";
  const [error, setError] = useState("");
  const [storageIssue, setStorageIssue] = useState(false);
  function update(patch: Partial<Starter>) {
    const next = { ...draft, ...patch };
    change(next);
    setError("");
    setStorageIssue(!saveStarter(kind, next));
  }
  return (
    <section className="starter-plan edition-card">
      <h2>
        {directory ? "Plan your directory" : app ? "Plan your checklist" : "Plan your website"}
      </h2>
      <p>
        Replace the example with your own words.{" "}
        {storageIssue ? "Download a copy before reloading." : "Your edits stay in this tab."}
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
          {directory ? "Directory name" : app ? "App name" : "Website name"}
          <input
            required
            maxLength={100}
            value={draft.title}
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
        <label>
          Short description
          <textarea
            rows={2}
            required
            maxLength={450}
            value={draft.summary}
            onChange={(e) => update({ summary: e.target.value })}
          />
        </label>
        <label>
          {directory ? "Directory entries" : app ? "Checklist items" : "Page details"}
          <small>
            {directory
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
            onChange={(e) => update({ entries: e.target.value })}
          />
        </label>
        {directory && (
          <DirectoryImport entries={draft.entries} update={(entries) => update({ entries })} />
        )}
        <label>
          Color palette
          <select
            value={draft.color}
            onChange={(e) => update({ color: e.target.value as Starter["color"] })}
          >
            {Object.keys(colors).map((color) => (
              <option key={color}>{color}</option>
            ))}
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="review-primary">
          Preview {kind}
        </button>
      </form>
    </section>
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
            {kind === "directory"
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
  selectedRepair,
  selectRepair,
  go,
}: {
  kind: Kind;
  draft: Starter;
  change: (draft: Starter) => void;
  selectedRepair: string | null;
  selectRepair: (html: string | null) => void;
  go: (stop: Stop) => void;
}) {
  const [view, setView] = useState("full");
  const { report, retry } = useStarterReport(kind, draft);
  const [comparing, setComparing] = useState(false);
  const [storageIssue, setStorageIssue] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useLayoutEffect(() => {
    if (!comparing && returning.current) {
      trigger.current?.focus();
      returning.current = false;
    }
  }, [comparing]);
  const design = designOf(draft);
  function close(next?: Starter) {
    if (next) {
      change(next);
      setStorageIssue(!saveStarter(kind, next));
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
      <div hidden={comparing}>
        <div className="design-bar">
          <div>
            <h2>Try your {kind}</h2>
            <span className="current-look">
              <i aria-hidden data-design={design} />
              {design} · {draft.color}
            </span>
          </div>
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
        {storageIssue && (
          <p role="alert">
            Your browser couldn’t save the design. Download your page before reloading.
          </p>
        )}
        <p>
          {kind === "directory"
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
              title={kind === "directory" ? "Directory preview" : choices[kind].label + " preview"}
              sandbox="allow-scripts allow-forms"
              srcDoc={html}
              className={view}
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

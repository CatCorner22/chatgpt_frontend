import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { downloadBlob } from "@/lib/download-blob";
import { buildStarter, colors, validStarter, type Starter, type Kind } from "./starter";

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
}: {
  kind: Kind;
  draft: Starter;
  change: (value: Starter) => void;
  preview: () => void;
}) {
  const app = kind === "app";
  const [error, setError] = useState("");
  const [storageIssue, setStorageIssue] = useState(false);
  function update(patch: Partial<Starter>) {
    const next = { ...draft, ...patch };
    change(next);
    setError("");
    try {
      sessionStorage.setItem("focus.personal.starter." + kind, JSON.stringify(next));
      setStorageIssue(false);
    } catch {
      setStorageIssue(true);
    }
  }
  return (
    <section className="starter-plan edition-card">
      <h2>{app ? "Plan your checklist" : "Plan your website"}</h2>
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
          {app ? "App name" : "Website name"}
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
          {app ? "Checklist items" : "Page details"}
          <small>
            {app
              ? "Enter one item per line."
              : "Enter one topic per line. Separate a heading and its answer with | to make a section that opens and closes."}
          </small>
          <textarea
            rows={6}
            required
            maxLength={4000}
            value={draft.entries}
            onChange={(e) => update({ entries: e.target.value })}
          />
        </label>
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
          Preview {app ? "app" : "website"}
        </button>
      </form>
    </section>
  );
}

export function StarterPreview({
  kind,
  draft,
  go,
}: {
  kind: Kind;
  draft: Starter;
  go: (stop: Stop) => void;
}) {
  const [phone, setPhone] = useState(false);
  const html = buildStarter(kind, draft);
  return (
    <section className="starter-preview edition-card">
      <h2>Try your {kind}</h2>
      <p>
        {kind === "app"
          ? "Add an item, then check it off. Your download starts with the list from your plan."
          : "Follow the link to Details and try the sections. The download contains this page."}
      </p>
      <div className="preview-tools">
        <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}>
          Full width
        </button>
        <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}>
          Phone
        </button>
        <button type="button" onClick={() => go("plan")}>
          Edit plan
        </button>
        <button
          type="button"
          className="review-primary"
          onClick={() =>
            downloadBlob(
              new Blob([html], { type: "text/html;charset=utf-8" }),
              "focus-" + kind + ".html",
            )
          }
        >
          Download HTML
        </button>
      </div>
      <iframe
        title={choices[kind].label + " preview"}
        sandbox="allow-scripts allow-forms"
        srcDoc={html}
        className={phone ? "phone" : ""}
      />
      <button className="review-primary" type="button" onClick={() => go("review")}>
        Continue to review
      </button>
    </section>
  );
}

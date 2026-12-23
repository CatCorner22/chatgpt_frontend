import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import JSZip from "jszip";
import { SourceTrialPanel } from "@/components/SourceTrialPanel";
import { normalizeTokens } from "@/lib/design";
import {
  EMPTY_TARGET_DRAFT,
  TARGET_LIMITS,
  targetStepIssues,
  type TargetDraft,
} from "@/lib/target";
import { downloadBlob } from "@/lib/download-blob";
import EditionReview from "./EditionReview";
import { Pathway, ProjectChoice, StarterEditor, StarterPreview } from "./Pathway";
import { OpenProject } from "./ProjectFiles";
import { usePlans } from "./plans";
import {
  readWalk,
  saveWalk,
  loadAppKind,
  saveAppKind,
  type AppKind,
  type Stop,
  type Project,
} from "./walk";
import { validStarter } from "./starter";
import reverie from "../public/brand/reverie-map-guide.webp?inline";
import "./style.css";
import "./desk.css";
import samplePage from "./FieldNotes.tsx?raw";
import sampleCSS from "./FieldNotes.module.css?raw";

const fields = [
  ["page", "Page to change"],
  ["improvement", "What should improve?"],
  ["tasks", "Task to try in the preview"],
  ["backup", "How will you keep the starting files?"],
  ["preview", "Where will you test?"],
  ["rollback", "How will you check the undo?"],
] as const;
const draftDefaults: TargetDraft = {
  ...EMPTY_TARGET_DRAFT,
  designId: "field-guide",
  page: "The selected React page",
  improvement: "Clarify the main heading, supporting text and primary action.",
  tasks:
    "Reach the primary action with the keyboard. Check the normal result, a failure and recovery.",
  backup: "Keep a named original copy with uncommitted work before applying the proposal.",
  preview: "Use a separate local copy with test data and local services.",
  rollback:
    "Use the bundled selective undo procedure, verify the original files and repeat the task.",
};
const palettes = {
  "Tidal teal": { ink: "#123f47", muted: "#334c55", accent: "#17646b", accentInk: "#ffffff" },
  "Iris ink": { ink: "#39285b", muted: "#554662", accent: "#5a408a", accentInk: "#ffffff" },
  "Forest green": { ink: "#194637", muted: "#40564b", accent: "#24644a", accentInk: "#ffffff" },
};
type Palette = keyof typeof palettes;
const tabscope = crypto.randomUUID();
const styleTokens = (palette: Palette, radius: number) =>
  normalizeTokens({
    ...palettes[palette],
    bg: "#f4f8fb",
    surface: "#ffffff",
    headingFont: "Fraunces",
    bodyFont: "IBM Plex Sans",
    radius,
    buttonStyle: "filled",
  });
const sampleHelp = `# Field Notes

Use Node.js 22.12 or newer. Open Focus Personal Workbench, choose React with Vite, and select these source files with their exact paths:

src/FieldNotes.tsx
src/FieldNotes.module.css

Inspect the recognized heading, paragraph and primary action before preparing a proposal. For the two-source apply/undo workflow, keep the page’s fonts. To exercise the font-asset Git workflow, select the design's fonts.

To run this sample as a local Vite site, use npm install and npm run dev in the extracted project folder. Submit a blank address, then a valid address. The confirmation stays in this browser. The form makes no network requests or persistent writes. Keep the project in a separate folder from the extracted proposal. When testing locally, follow the generated START-HERE.md.
`;
async function getExample() {
  const zip = new JSZip();
  zip.file("src/FieldNotes.tsx", samplePage);
  zip.file("src/FieldNotes.module.css", sampleCSS);
  zip.file(
    "src/main.tsx",
    'import React from "react";\nimport {createRoot} from "react-dom/client";\nimport FieldNotes from "./FieldNotes";\ncreateRoot(document.getElementById("root")!).render(<FieldNotes/>);\n',
  );
  zip.file(
    "index.html",
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Field Notes</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
  );
  zip.file(
    "tsconfig.json",
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          jsx: "react-jsx",
          strict: true,
          skipLibCheck: true,
          types: ["vite/client"],
        },
        include: ["src"],
      },
      null,
      2,
    ),
  );
  zip.file(
    "package.json",
    JSON.stringify(
      {
        name: "field-notes-local",
        version: "1.0.0",
        private: true,
        type: "module",
        scripts: { dev: "vite", build: "vite build" },
        dependencies: { react: "19.3.1", "react-dom": "19.3.1" },
        devDependencies: { vite: "8.3.8" },
      },
      null,
      2,
    ),
  );
  zip.file("README.md", sampleHelp);
  downloadBlob(
    await zip.generateAsync({ type: "blob", compression: "DEFLATE" }),
    "field-notes-example.zip",
  );
}

const planKey = "focus.personal.trial-plan.v1";
const initialPlan = {
  draft: draftDefaults,
  palette: "Tidal teal" as Palette,
  radius: 10,
  revision: 0,
};
function readTrialPlan(): typeof initialPlan | null {
  try {
    const plan = JSON.parse(sessionStorage.getItem(planKey) || "null");
    if (
      !plan ||
      typeof plan.palette !== "string" ||
      !Object.hasOwn(palettes, plan.palette) ||
      ![4, 10, 18].includes(plan.radius) ||
      plan.draft?.designId !== draftDefaults.designId ||
      targetStepIssues(plan.draft, 1, []).length ||
      targetStepIssues(plan.draft, 2, []).length
    )
      return null;
    return { draft: plan.draft, palette: plan.palette, radius: plan.radius, revision: 0 };
  } catch {
    return null;
  }
}

export function Workbench() {
  const [walk, setWalk] = useState(readWalk);
  const [appKind, setAppKind] = useState(loadAppKind);
  const [kindUnsaved, setKindUnsaved] = useState(false);
  const { plans, change, history, unsaved, repairs, setRepairs } = usePlans();
  const { project, stop } = walk;
  const kind = project === "app" ? appKind : project === "website" ? "website" : null;
  function chooseApp(next: AppKind) {
    setAppKind(next);
    setKindUnsaved(!saveAppKind(next));
  }
  const [savedPlan] = useState(readTrialPlan);
  const [planAccepted, setPlanAccepted] = useState(!!savedPlan);
  const [config, setConfig] = useState(savedPlan ?? initialPlan);
  const [edit, setEdit] = useState(config);
  const previewReady = kind
    ? validStarter(plans[kind].current)
    : project === "edit" && planAccepted && edit === config;
  const currentStop = stop === "preview" && !previewReady ? "plan" : stop;
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  function go(destination: Stop, selected: Project | null = project) {
    const next = { project: selected, stop: destination };
    moved.current = true;
    saveWalk(next);
    setWalk(next);
  }
  useLayoutEffect(() => {
    if (!moved.current) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [walk]);

  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const revision = useRef(0);
  const tokens = styleTokens(config.palette, config.radius);

  function savePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = [...targetStepIssues(edit.draft, 1, []), ...targetStepIssues(edit.draft, 2, [])];
    if (errors[0]) {
      setIssue(errors[0]);
      return;
    }
    const changed =
      edit.palette !== config.palette ||
      edit.radius !== config.radius ||
      fields.some(([key]) => edit.draft[key] !== config.draft[key]);
    if (changed) {
      const next = { ...edit, revision: ++revision.current };
      setConfig(next);
      setEdit(next);
    }
    if (!changed) setEdit(config);
    setIssue("");
    setPlanAccepted(true);
    try {
      sessionStorage.setItem(planKey, JSON.stringify(edit));
      setNotice("Design and trial plan saved for this tab.");
    } catch {
      setNotice("Tab storage is unavailable. Refreshing will clear the trial plan.");
    }
    go("preview");
  }
  function captureContext() {
    const at = revision.current;
    return () => {
      if (revision.current !== at)
        throw Error("The plan changed. Review the current source again.");
    };
  }
  return (
    <>
      <a className="skip" href="#title">
        Skip to current step
      </a>
      <header className="mast">
        <div className="wrap mast-inner">
          <b className="wordmark">
            <i aria-hidden="true" />
            Focus
          </b>
          <span>Personal Workbench</span>
          <nav aria-label="Workbench">
            {currentStop !== "choose" && (
              <button onClick={() => go("choose")}>Choose project</button>
            )}
            {currentStop !== "review" && (
              <button onClick={() => go("review")}>Revision review</button>
            )}
          </nav>
        </div>
      </header>
      <main className="wrap">
        <Pathway walk={{ ...walk, stop: currentStop }} go={go} previewReady={previewReady} />
        <section
          className={currentStop === "choose" ? "hero" : "walk-heading"}
          aria-labelledby="title"
        >
          <div>
            {currentStop === "choose" && <p className="kicker">Walk with Reverie</p>}
            <h1 id="title" ref={heading} tabIndex={-1}>
              {currentStop === "choose"
                ? "What would you like to do?"
                : currentStop === "review"
                  ? "Review your work"
                  : currentStop === "plan"
                    ? project === "edit"
                      ? "Plan your changes"
                      : "Make it yours"
                    : project === "edit"
                      ? "Try a design on your own page."
                      : "Preview and download"}
            </h1>
            {currentStop === "choose" && (
              <p>Choose a starting point. You can change paths at any step.</p>
            )}
          </div>
          <img src={reverie} alt="Reverie reading her map." />
        </section>
        {currentStop === "choose" && <ProjectChoice choose={(choice) => go("plan", choice)} />}
        {currentStop === "choose" && (
          <OpenProject
            drafts={plans}
            open={(target, draft) => {
              change(target, draft);
              if (target !== "website") chooseApp(target);
              go("plan", target === "website" ? "website" : "app");
            }}
          />
        )}
        {project === "app" && currentStop === "plan" && (
          <div className="app-options">
            <div role="group" aria-label="App type">
              <button
                type="button"
                aria-pressed={appKind === "app"}
                onClick={() => chooseApp("app")}
              >
                Checklist
              </button>
              <button
                type="button"
                aria-pressed={appKind === "board"}
                onClick={() => chooseApp("board")}
              >
                Task board
              </button>
              <button
                type="button"
                aria-pressed={appKind === "directory"}
                onClick={() => chooseApp("directory")}
              >
                Searchable directory
              </button>
            </div>
            <span role="status">
              {kindUnsaved
                ? "Your browser couldn't remember the app type."
                : "Each app has its own draft."}
            </span>
          </div>
        )}
        {kind && currentStop === "plan" && (
          <StarterEditor
            key={kind}
            kind={kind}
            draft={plans[kind].current}
            history={history(kind)}
            storageIssue={!!unsaved[kind]}
            change={(value, typing) => change(kind, value, typing)}
            preview={() => go("preview")}
          />
        )}
        {kind && currentStop === "preview" && (
          <StarterPreview
            key={kind}
            kind={kind}
            draft={plans[kind].current}
            change={(value) => change(kind, value)}
            storageIssue={!!unsaved[kind]}
            selectedRepair={repairs[kind] ?? null}
            selectRepair={(html) => setRepairs((all) => ({ ...all, [kind]: html }))}
            go={go}
          />
        )}
        <div hidden={project !== "edit" || (currentStop !== "plan" && currentStop !== "preview")}>
          <div className="layout">
            <aside className="side">
              <section className="swatch-card" aria-labelledby="design-heading">
                <p className="kicker">Selected design</p>
                <h2 id="design-heading">Field Guide</h2>
                <div className="swatches" aria-label={config.palette}>
                  {Object.entries(palettes[config.palette])
                    .slice(0, 3)
                    .map(([name, value]) => (
                      <span key={name} style={{ backgroundColor: value }} />
                    ))}
                </div>
                <strong>{config.palette}</strong>
                <p>Fraunces headings, IBM Plex Sans text and {config.radius}px action corners.</p>
                {currentStop === "preview" && (
                  <button className="plan-link" onClick={() => go("plan")}>
                    Edit design and plan
                  </button>
                )}
              </section>
              <section className="example" id="example">
                <h2>Try Field Notes</h2>
                <p>
                  A working local sign-up page. Extract the example, then choose the two files from
                  its <code>src</code> folder.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    void getExample().catch(() =>
                      setNotice("The example download failed. Try again."),
                    )
                  }
                >
                  Download example ZIP
                </button>
                <details>
                  <summary>Example file paths</summary>
                  <code>src/FieldNotes.tsx</code>
                  <code>src/FieldNotes.module.css</code>
                </details>
              </section>
            </aside>
            <div className="workspace">
              <section hidden={currentStop !== "plan"} id="plan" className="plan">
                <h2>Design and trial plan</h2>
                <form onSubmit={savePlan}>
                  <p>
                    Change the design or adapt the trial plan to your page. Saving a changed plan
                    clears selected source files and proposals.
                  </p>
                  <label>
                    Color palette
                    <select
                      value={edit.palette}
                      onChange={(e) => setEdit({ ...edit, palette: e.target.value as Palette })}
                    >
                      {Object.keys(palettes).map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Action corner radius
                    <select
                      value={edit.radius}
                      onChange={(e) => setEdit({ ...edit, radius: Number(e.target.value) })}
                    >
                      {[4, 10, 18].map((n) => (
                        <option key={n} value={n}>
                          {n}px
                        </option>
                      ))}
                    </select>
                  </label>
                  {fields.map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <textarea
                        required
                        rows={2}
                        value={edit.draft[key]}
                        maxLength={TARGET_LIMITS[key]}
                        onChange={(e) =>
                          setEdit({ ...edit, draft: { ...edit.draft, [key]: e.target.value } })
                        }
                      />
                    </label>
                  ))}
                  {issue && <p role="alert">{issue}</p>}
                  <button className="action-button" type="submit">
                    Use this plan
                  </button>
                </form>
              </section>
              <div hidden={currentStop !== "preview"}>
                <p role="status" className="saved">
                  {notice}
                </p>
                <section
                  className="trial"
                  id="source"
                  tabIndex={-1}
                  aria-labelledby="source-heading"
                >
                  <h2 id="source-heading" tabIndex={-1}>
                    Source and proposal
                  </h2>
                  <SourceTrialPanel
                    key={config.revision}
                    design={{ id: config.draft.designId, tokens }}
                    designTitle={`Field Guide · ${config.palette}`}
                    draft={config.draft}
                    contextKey={`${tabscope}:${config.revision}`}
                    captureContext={captureContext}
                  />
                </section>
                <section
                  id="target-prompts-heading"
                  className="fallback"
                  tabIndex={-1}
                  aria-labelledby="handoff-title"
                >
                  <details>
                    <summary id="handoff-title">Developer handoff for other page types</summary>
                    <p>
                      Copy this inspection request to a developer when your framework or component
                      needs a custom integration.
                    </p>
                    <label>
                      Read-only inspection request
                      <textarea
                        readOnly
                        rows={5}
                        value={`Inspect the page without editing or deploying it. Page: ${config.draft.page}. Intended improvement: ${config.draft.improvement} Visitor task: ${config.draft.tasks} Identify the actual framework, component and styles, and explain which source files a developer should review. Keep source and customer data private. Propose the smallest change and a selective undo plan.`}
                      />
                    </label>
                  </details>
                </section>
                <button
                  className="action-button next-review"
                  type="button"
                  onClick={() => go("review")}
                >
                  Continue to review
                </button>
              </div>
            </div>
          </div>
        </div>
        <div hidden={currentStop !== "review"}>
          {project && (
            <button
              className="plan-link"
              type="button"
              onClick={() => go(previewReady ? "preview" : "plan")}
            >
              {project === "edit" && previewReady
                ? "Back to source and proposal"
                : previewReady
                  ? "Back to preview"
                  : "Back to plan"}
            </button>
          )}
          <EditionReview />
        </div>
      </main>
      <footer className="wrap">
        Focus Personal Workbench · v11 · Offline edition <a href="#licenses">Component notices</a>
      </footer>
    </>
  );
}
createRoot(document.getElementById("app")!).render(<Workbench />);

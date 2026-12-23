import { useEffect, useRef, useState } from "react";
import { Download, FolderOpen, FileJson } from "lucide-react";
import { downloadBlob } from "@/lib/download-blob";
import { serializeProject } from "./project-file";
import { readSavedProject } from "./portable-html";
import { type Kind, type Starter, designOf } from "./starter";

const labels: Record<Kind, string> = {
  app: "Checklist",
  website: "Website",
  directory: "Directory",
  board: "Task board",
};
export function SaveProject({
  kind,
  draft,
  label = "Save project",
}: {
  kind: Kind;
  draft: Starter;
  label?: string;
}) {
  const [error, setError] = useState("");
  function save() {
    try {
      const name =
        draft.title
          .trim()
          .replace(/[^a-z0-9]+/gi, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 45)
          .toLowerCase() || kind;
      const data = serializeProject(kind, draft);
      downloadBlob(new Blob([data], { type: "application/json" }), "focus-" + name + ".focus.json");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this draft.");
    }
  }
  return (
    <>
      <button className="file-action" type="button" onClick={save}>
        <Download aria-hidden size={17} />
        {label}
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}

type Saved = Awaited<ReturnType<typeof readSavedProject>>;
export function OpenProject({
  drafts,
  open,
}: {
  drafts: Record<Kind, { current: Starter }>;
  open: (kind: Kind, draft: Starter) => void;
}) {
  const [picked, setPicked] = useState<Saved>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const control = useRef<HTMLInputElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const reader = useRef(0);
  useEffect(
    () => () => {
      reader.current++;
    },
    [],
  );
  async function load(file?: File) {
    if (!file) return;
    const id = ++reader.current;
    setLoading(true);
    setPicked(undefined);
    setError("");
    try {
      const next = await readSavedProject(file);
      if (id === reader.current) setPicked(next);
    } catch (e) {
      if (id === reader.current)
        setError(e instanceof Error ? e.message : "This file could not be opened.");
    } finally {
      if (id === reader.current) setLoading(false);
    }
  }
  return (
    <section className="project-file edition-card" aria-label="Saved projects">
      <div className="file-tools">
        <input
          hidden
          type="file"
          accept=".json,application/json,.html,.htm,text/html"
          aria-label="Project file"
          ref={control}
          onChange={(e) => {
            void load(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          className="file-action"
          type="button"
          ref={launch}
          onClick={() => control.current?.click()}
        >
          <FolderOpen size={18} aria-hidden />
          Open saved project
        </button>
        <span>
          Open a .focus.json file or an unchanged HTML download from this version of Focus.
        </span>
      </div>
      <div role="status">
        {loading
          ? "Checking the file…"
          : picked
            ? "Ready to open " + (picked.draft.title || "an untitled draft") + "."
            : ""}
      </div>
      {error && <p role="alert">{error}</p>}
      {picked && (
        <div className="project-choice">
          <h2>
            <FileJson aria-hidden size={23} />
            {picked.draft.title || "Untitled"}
          </h2>
          <p>
            {labels[picked.kind]} · {designOf(picked.draft)} · {picked.draft.color} ·{" "}
            {picked.draft.layout ?? "Flow"}
            {picked.draft.photo ? " · Includes a photo" : ""}
          </p>
          {picked.fromHTML && (
            <p>
              This restores the plan saved in the page. Changes made while using the page stay
              separate.
              {picked.repaired && " Preview will check the layout again before offering a repair."}
            </p>
          )}
          <p>
            Opening replaces your {labels[picked.kind].toLowerCase()} draft “
            {drafts[picked.kind].current.title || "Untitled"}”. Save a copy first or use Undo in
            Plan immediately afterward.
          </p>
          <div className="file-tools">
            <button className="review-primary" onClick={() => open(picked.kind, picked.draft)}>
              Open in Plan
            </button>
            <SaveProject
              kind={picked.kind}
              draft={drafts[picked.kind].current}
              label="Save current draft"
            />
            <button
              onClick={() => {
                setPicked(undefined);
                launch.current?.focus();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

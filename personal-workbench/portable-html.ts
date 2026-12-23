import { projectMarker } from "./html-envelope";
import { validatePhoto } from "./photo";
import { parseProject, readProject } from "./project-file";
import { buildStarter, validStarter, type Adjustment } from "./starter";

const limit = 3_000_000;
const oversized = "Choose a Focus HTML download up to 3 MB.";
const incompatible =
  "This page has no supported Focus project. Open its .focus.json file or a fresh HTML download from this version of Focus.";
const changed =
  "This page is different from the Focus export or was made with a different version. Keep the edited page and open your .focus.json file instead.";

function flags(value: unknown): Adjustment | undefined {
  if (value === undefined) return;
  if (
    !value ||
    typeof value !== "object" ||
    !("formFirst" in value) ||
    !("compact" in value) ||
    typeof value.formFirst !== "boolean" ||
    typeof value.compact !== "boolean"
  )
    throw new Error(changed);
  return { compact: value.compact, formFirst: value.formFirst };
}

// Never parse uploaded markup as a document, navigate to it or render it.
// Extract only the bounded data comment and the existing cover image string.
// Trust neither until the schema and the entire regenerated document match.
function recover(text: string) {
  const start = text.lastIndexOf(projectMarker);
  if (start === -1) throw new Error(incompatible);
  try {
    const offset = start + projectMarker.length;
    const end = text.indexOf("-->", offset);
    if (end <= offset || end - offset > 48_000) throw new Error(changed);
    const bytes = Uint8Array.from(atob(text.slice(offset, end)), (s) => s.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const { kind, draft } = raw;
    if (draft.photo) {
      const src = /<img class="cover-photo" alt="[^"]*" src="([^"]+)">/.exec(text)?.[1];
      if (!src) throw new Error(changed);
      draft.photo.src = src;
    }
    const project = parseProject(
      JSON.stringify({ format: "focus-project", version: 1, kind, draft }),
    );
    if (!validStarter(project.draft)) throw new Error(changed);
    const adjustment = flags(raw.adjustment);
    const regenerated = buildStarter(project.kind, project.draft, adjustment);
    if (text !== regenerated) throw new Error(changed);
    return { ...project, fromHTML: true, repaired: !!adjustment };
  } catch {
    throw new Error(changed);
  }
}

export async function readSavedProject(file: File) {
  if (!/\.html?$/i.test(file.name) && file.type !== "text/html") {
    return { ...(await readProject(file)), fromHTML: false, repaired: false };
  }
  if (file.size > limit) throw new Error(oversized);
  let text: string;
  try {
    // Keep a leading BOM in the comparison. The original download has none.
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    throw new Error("Couldn’t read the page. Choose a Focus HTML download saved as UTF-8.");
  }
  const result = recover(text);
  if (result.draft.photo) await validatePhoto(result.draft.photo.src);
  return result;
}

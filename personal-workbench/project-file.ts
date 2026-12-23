import { entryLimit } from "./directory-import";
import { isPhotoSource, validatePhoto } from "./photo";
import { colors, designs, type Kind, type Starter } from "./starter";

const format = "focus-project";
const version = 1;
// Room for the photo, all editor fields even if JSON-escaped, and the envelope.
const byteLimit = 640_000;
const oversized = "This file is too large. Choose a Focus project up to 640 KB.";
const invalid = "Choose an editable Focus project saved as JSON.";

type Project = { kind: Kind; draft: Starter };

function fields(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Object.getPrototypeOf(value) !== Object.prototype ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    throw new Error(invalid);
}

function copy(value: unknown, label: string, limit: number, singleLine = false) {
  if (typeof value !== "string" || value.includes("\0"))
    throw new Error("Check the " + label + " in your project.");
  if (value.length > limit) throw new Error("The " + label + " exceeds " + limit + " characters.");
  if (singleLine && /[\r\n]/.test(value)) throw new Error("Keep the " + label + " on one line.");
  return value;
}

function option<const T extends string>(value: unknown, label: string, options: readonly T[]): T {
  const match = options.find((item) => item === value);
  if (match === undefined) throw new Error("This project has an unsupported " + label + ".");
  return match;
}

// An unfinished plan may have blank fields. Only transfer the editable values,
// never HTML, recorded test results, or a previous selection of a repair.
export function projectDraft(raw: unknown): Starter {
  fields(raw, [
    "title",
    "summary",
    "entries",
    "color",
    "design",
    "layout",
    "typeface",
    "photo",
    "focal",
  ]);
  const draft: Starter = {
    title: copy(raw["title"], "title", 100, true),
    summary: copy(raw["summary"], "description", 450),
    entries: copy(raw["entries"], "list", entryLimit),
    color: option(raw["color"], "color palette", Object.keys(colors) as (keyof typeof colors)[]),
  };
  if (raw["design"] !== undefined) draft.design = option(raw["design"], "design", designs);
  if (raw["layout"] !== undefined)
    draft.layout = option(raw["layout"], "layout", ["Flow", "Split"]);
  if (raw["typeface"] !== undefined)
    draft.typeface = option(raw["typeface"], "typeface", ["Original", "Serif", "Sans"]);
  if (raw["focal"] !== undefined)
    draft.focal = option(raw["focal"], "photo position", ["Top", "Center", "Bottom", "Fit"]);
  const photo = raw["photo"];
  if (photo !== undefined) {
    fields(photo, ["src", "alt"]);
    const src = photo["src"];
    if (!isPhotoSource(src)) throw new Error("This project needs a valid embedded JPEG photo.");
    draft.photo = { src, alt: copy(photo["alt"], "photo description", 200, true) };
  }
  return draft;
}

function project(kind: unknown, draft: unknown): Project {
  return {
    kind: option(kind, "project type", ["app", "website", "directory", "board"]),
    draft: projectDraft(draft),
  };
}

export function serializeProject(kind: Kind, draft: Starter): string {
  return JSON.stringify({ format, version, ...project(kind, draft) }, null, 2) + "\n";
}

export function parseProject(input: string): Project {
  if (input.length > byteLimit || new TextEncoder().encode(input).byteLength > byteLimit)
    throw new Error(oversized);
  let raw: unknown;
  try {
    raw = JSON.parse(input.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error(invalid);
  }
  fields(raw, ["format", "version", "kind", "draft"]);
  if (raw["format"] !== format) throw new Error(invalid);
  if (raw["version"] !== version)
    throw new Error("This version of Focus cannot open that project version.");
  return project(raw["kind"], raw["draft"]);
}

export async function readProject(file: File): Promise<Project> {
  if (file.size > byteLimit) throw new Error(oversized);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error("Couldn’t read the file. Choose a Focus project saved as UTF-8 JSON.");
  }
  const result = parseProject(text);
  if (result.draft.photo) await validatePhoto(result.draft.photo.src);
  return result;
}

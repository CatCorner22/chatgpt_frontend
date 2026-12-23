import { beforeEach, expect, it, vi } from "vitest";
import { validatePhoto } from "../../personal-workbench/photo";
import {
  parseProject,
  projectDraft,
  readProject,
  serializeProject,
} from "../../personal-workbench/project-file";
import { examples, type Starter } from "../../personal-workbench/starter";

// jsdom has no JPEG decoder. Keep the actual source checks and stub only the
// browser's decode step, which has to succeed before a file becomes a draft.
vi.mock("../../personal-workbench/photo", async (original) => ({
  ...(await original<typeof import("../../personal-workbench/photo")>()),
  validatePhoto: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(validatePhoto).mockReset();
});

const source = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAAQABAAD/2Q==";
const draft: Starter = {
  ...examples.directory,
  layout: "Split",
  typeface: "Serif",
  focal: "Bottom",
  photo: { src: source, alt: 'Café "Le Port" — 東京' },
};

const saved = (values: Record<string, unknown> = {}) =>
  JSON.stringify({ format: "focus-project", version: 1, kind: "directory", draft, ...values });

function file(input: string | Uint8Array) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const f = new File([], "focus-project.json");
  const arrayBuffer = vi.fn().mockResolvedValue(bytes.buffer);
  Object.defineProperties(f, {
    size: { value: bytes.byteLength },
    arrayBuffer: { value: arrayBuffer },
  });
  return { f, arrayBuffer };
}

it.each(["app", "website", "directory"] as const)(
  "round-trips %s with exact copy and styles",
  (kind) => {
    const draft = { ...examples[kind], entries: "  A & B\n</style> | <b>文字</b>  \n" };
    const text = serializeProject(kind, draft);
    expect(parseProject(text)).toEqual({ kind, draft });
    expect(parseProject("\uFEFF" + text)).toEqual({ kind, draft });
    expect(JSON.parse(text)).toEqual({ format: "focus-project", version: 1, kind, draft });
  },
);

it("preserves incomplete plans and the editor's exact length limits", () => {
  const pending = { ...examples.app, title: "", summary: " ", entries: "" };
  expect(parseProject(serializeProject("app", pending)).draft).toEqual(pending);
  const full = {
    ...draft,
    title: "é".repeat(100),
    summary: "猫".repeat(450),
    entries: "🌿".repeat(2000),
    photo: { src: source, alt: "x".repeat(200) },
  };
  expect(parseProject(serializeProject("directory", full)).draft).toEqual(full);
});

it("fits a maximum photo alongside escaped editor fields and rejects larger images", () => {
  // The signature is enough for the synchronous boundary. File import also decodes it.
  const src = "data:image/jpeg;base64,/9j/" + "A".repeat(599992) + "/9k=";
  const full = {
    ...draft,
    title: "\u0001".repeat(100),
    summary: "\u0001".repeat(450),
    entries: "\u0001".repeat(4000),
    photo: { src, alt: "\u0001".repeat(200) },
  };
  expect(parseProject(serializeProject("directory", full)).draft).toEqual(full);
  const bigger = src.replace("/9j/", "/9j/AAAA");
  expect(() => projectDraft({ ...draft, photo: { src: bigger, alt: "" } })).toThrow(/photo/);
});

it.each([
  "null",
  "[]",
  "<!doctype html><script>alert(1)</script>",
  "{",
  "{}",
  saved({ format: "foreign" }),
  saved({ version: "1" }),
  saved({ kind: "edit" }),
  saved({ kind: "toString" }),
  saved({ html: "<h1>Title</h1>" }),
  saved({ draft: null }),
  saved({ draft: [] }),
])("rejects foreign documents and invalid envelopes (%#)", (input) => {
  expect(() => parseProject(input)).toThrow(/project/i);
});

it("identifies a newer version without echoing file contents", () => {
  expect(() => parseProject(saved({ version: 99 }))).toThrow(/version/i);
  expect(() => parseProject("PRIVATE CONTENT")).toThrow(/^Choose an editable Focus project/);
});

it.each<Record<string, unknown>>([
  { title: "x".repeat(101) },
  { title: "Two\nlines" },
  { title: null },
  { summary: "x".repeat(451) },
  { entries: "x".repeat(4001) },
  { entries: "A\0B" },
  { color: "__proto__" },
  { design: "Other" },
  { layout: "bad" },
  { typeface: ["Sans"] },
  { focal: "Middle" },
  { constructor: {} },
  { repair: true },
  { photo: { src: source } },
  { photo: { src: source, alt: "x".repeat(201) } },
  { photo: { src: source, alt: "Two\nlines" } },
  { photo: { src: source, alt: "", url: "https://example.invalid" } },
  { photo: { src: "data:image/svg+xml;base64,PHN2Zy8+", alt: "" } },
  { photo: { src: "https://example.invalid", alt: "" } },
  { photo: { src: source + '">', alt: "" } },
  { photo: { src: "data:image/jpeg;base64,AAAA", alt: "" } },
])("rejects invalid draft values without clipping or falling back (%#)", (patch) => {
  expect(() => parseProject(saved({ draft: { ...draft, ...patch } }))).toThrow();
});

it("only accepts plain records and checks all keys before serializing", () => {
  expect(() => projectDraft(Object.create(examples.app))).toThrow();
  expect(() => parseProject(saved().replace('"draft":{', '"draft":{"__proto__":{},'))).toThrow();
  expect(() => serializeProject("app", { ...examples.app, entries: "a".repeat(4001) })).toThrow(
    "4000",
  );
});

it("checks the embedded photo asynchronously and preserves the encoded image", async () => {
  const { f } = file(saved());
  await expect(readProject(f)).resolves.toEqual({ kind: "directory", draft });
  expect(validatePhoto).toHaveBeenCalledWith(source);
  vi.mocked(validatePhoto).mockRejectedValueOnce(new Error("Unreadable photo"));
  await expect(readProject(f)).rejects.toThrow("Unreadable photo");
});

it("rejects a large upload before reading and rejects invalid UTF-8 without replacement", async () => {
  const { f, arrayBuffer } = file("a".repeat(640001));
  await expect(readProject(f)).rejects.toThrow("640 KB");
  expect(arrayBuffer).not.toHaveBeenCalled();
  expect(() => parseProject("猫".repeat(220000))).toThrow("640 KB");
  await expect(readProject(file(new Uint8Array([0xc3, 0x28])).f)).rejects.toThrow("UTF-8");
  expect(validatePhoto).not.toHaveBeenCalled();
});

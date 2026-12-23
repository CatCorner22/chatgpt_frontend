import { beforeEach, expect, it, vi } from "vitest";
import { htmlEnvelope, projectMarker } from "../../personal-workbench/html-envelope";
import { validatePhoto } from "../../personal-workbench/photo";
import { readSavedProject } from "../../personal-workbench/portable-html";
import { serializeProject } from "../../personal-workbench/project-file";
import { buildStarter, examples, type Starter } from "../../personal-workbench/starter";

vi.mock("../../personal-workbench/photo", async (original) => ({
  ...(await original<typeof import("../../personal-workbench/photo")>()),
  validatePhoto: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(validatePhoto).mockReset();
});

const cover = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAAQABAAD/2Q==";
const withCover: Starter = {
  ...examples.directory,
  photo: { src: cover, alt: ' </style>"A & B" 🌲 ' },
  focal: "Top",
  layout: "Split",
  typeface: "Serif",
};

function upload(input: string | Uint8Array, name = "focus.HTML") {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const file = new File([], name);
  const arrayBuffer = vi.fn().mockResolvedValue(bytes.buffer);
  Object.defineProperties(file, {
    size: { value: bytes.byteLength },
    arrayBuffer: { value: arrayBuffer },
  });
  return file;
}

it.each(["app", "website", "directory", "board"] as const)(
  "recovers editable %s copy from untouched HTML, including whitespace and literal markup",
  async (kind) => {
    const draft = {
      ...examples[kind],
      title: '  <b>Ca葉</b> "quotes" 🌿  ',
      summary: "文字 <!--focus-project-v1:--></script><script>doNotRun()</script>",
      entries: "  Hello | To do\n世界 | Done  \n",
    };
    for (const adjustment of [undefined, { compact: true, formFirst: kind === "app" }]) {
      const html = buildStarter(kind, draft, adjustment);
      expect(html.split(projectMarker)).toHaveLength(2);
      expect(html).not.toContain("<script>doNotRun()");
      const result = await readSavedProject(upload(html));
      expect(result.fromHTML).toBe(true);
      expect(result.repaired).toBe(!!adjustment);
      expect(result.kind).toBe(kind);
      expect(result.draft).toMatchObject({
        title: draft.title,
        summary: draft.summary,
        entries: draft.entries,
      });
      expect(buildStarter(kind, result.draft, adjustment)).toBe(html);
    }
  },
);

it("persists only editable fields and keeps equivalent defaults byte-identical", () => {
  const extra = {
    ...examples.app,
    note: "DO NOT INCLUDE",
    design: "Classic",
    typeface: "Original",
    layout: "Flow",
    focal: "Bottom",
  } as Starter;
  expect(htmlEnvelope("app", extra)).toBe(htmlEnvelope("app", examples.app));
});

it("validates a single embedded JPEG only after regenerating every byte", async () => {
  const html = buildStarter("directory", withCover);
  expect(html.split(cover)).toHaveLength(2);
  const next = await readSavedProject(upload(html));
  expect(next.draft).toEqual(withCover);
  expect(validatePhoto).toHaveBeenCalledExactlyOnceWith(cover);
  vi.mocked(validatePhoto).mockRejectedValueOnce(new Error("Damaged photo"));
  await expect(readSavedProject(upload(html))).rejects.toThrow("Damaged photo");
});

it("detects changes to text, photo data, scripts, whitespace, or the data comment", async () => {
  const html = buildStarter("directory", withCover);
  for (const changed of [
    html.replace(withCover.title, "Other title"),
    html.replace(cover, cover.replace("SkZJ", "QWJj")),
    html.replace(cover, "https://example.invalid/image.jpeg"),
    html.replace("</main>", '<script>alert("PRIVATE")</script></main>'),
    html.replace(projectMarker, projectMarker + "invalid."),
    html.replace("</body>", htmlEnvelope("app", examples.app) + "</body>"),
    html.replaceAll("\n", "\r\n"),
    "\uFEFF" + html,
    html + " ",
  ]) {
    await expect(readSavedProject(upload(changed))).rejects.toThrow(/different/);
  }
  expect(validatePhoto).not.toHaveBeenCalled();
});

it("refuses old exports and other pages without presenting their markup", async () => {
  const html = buildStarter("app", examples.app).replace(htmlEnvelope("app", examples.app), "");
  for (const text of [html, "<i>PRIVATE</i>"]) {
    await expect(readSavedProject(upload(text))).rejects.toThrow(/\.focus\.json/);
  }
});

it("handles the maximum escaped plan and keeps photo bytes outside the encoded manifest", async () => {
  const draft = {
    ...withCover,
    title: "\u0001".repeat(100),
    summary: "\u0001".repeat(450),
    entries: "\u0001".repeat(4000),
    photo: {
      src: "data:image/jpeg;base64,/9j/" + "A".repeat(599992) + "/9k=",
      alt: "\u0001".repeat(200),
    },
  };
  const html = buildStarter("directory", draft);
  expect(html.length).toBeLessThan(750_000);
  const opened = await readSavedProject(upload(html));
  expect(opened.draft).toEqual(draft);
});

it("refuses oversized HTML without reading it and rejects malformed UTF-8", async () => {
  const large = upload("a".repeat(3_000_001));
  await expect(readSavedProject(large)).rejects.toThrow("3 MB");
  expect(large.arrayBuffer).not.toHaveBeenCalled();
  await expect(readSavedProject(upload(new Uint8Array([0xff])))).rejects.toThrow("UTF-8");
});

it("retains the JSON fallback and its own size limit for unfinished drafts", async () => {
  const draft = { ...examples.website, title: "" };
  const input = serializeProject("website", draft);
  await expect(readSavedProject(upload(input, "website.focus.json"))).resolves.toEqual({
    kind: "website",
    draft,
    repaired: false,
    fromHTML: false,
  });
  await expect(readSavedProject(upload("a".repeat(640_001), "x.json"))).rejects.toThrow("640 KB");
});

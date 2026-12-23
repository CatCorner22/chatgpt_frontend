import { describe, it, expect, vi, afterEach } from "vitest";
import { buildStarter, examples } from "../../personal-workbench/starter";
import {
  checkStarter,
  safeToOffer,
  sizes,
  type Reading,
} from "../../personal-workbench/starter-check";

const before: Reading[] = sizes.map((size, i) => ({
  ...size,
  overflow: 0,
  titleHeight: i === 0 ? 145 : 86,
  actionBottom: i === 0 ? 842 : Math.min(size.height, 786),
  entryTop: i === 0 ? 230 : 224,
  taskPassed: true,
}));
const after = before.map((r) => ({
  ...r,
  actionBottom: Math.min(r.height - 100, 320),
  entryTop: Math.min(r.height - 50, 370),
}));
describe("local starter checks", () => {
  it("keeps headings nonempty and opens the first real disclosure after plain text", () => {
    const html = buildStarter("website", {
      ...examples.website,
      entries: "Intro\n  | Plain line\nWhen | Friday\nWhere | Town square",
    });
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelectorAll("details")).toHaveLength(2);
    expect(doc.querySelector("details[open] summary")?.textContent).toBe("When");
    expect(doc.querySelectorAll("details[open]")).toHaveLength(1);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it("requires a resolved problem, and permits an earlier form when the list stays in reach", () => {
    expect(safeToOffer(before, after)).toBe(true);
    expect(safeToOffer(after, after)).toBe(false);
    expect(safeToOffer(before, before)).toBe(false);
    expect(safeToOffer(before.slice(1), after.slice(1))).toBe(false);
    expect(safeToOffer(before, after.slice().reverse())).toBe(false);
  });
  it.each([
    { taskPassed: false },
    { overflow: 1 },
    { actionBottom: 787 },
    { height: 900 },
    { width: 320 },
    { titleHeight: 87 },
    { entryTop: 780 },
    { actionBottom: NaN },
    { titleHeight: 0 },
  ])("refuses a regression or invalid desktop reading %o", (patch) => {
    expect(
      safeToOffer(
        before,
        after.map((r, i) => (i === after.length - 1 ? { ...r, ...patch } : r)),
      ),
    ).toBe(false);
  });
  it("requires evidence for each screen, even at the same width in two orientations", () => {
    expect(sizes.map((r) => [r.width, r.height])).toEqual([
      [320, 640],
      [599, 640],
      [600, 640],
      [600, 360],
      [768, 640],
      [844, 390],
      [1024, 600],
      [1280, 800],
    ]);
    for (const r of after) {
      const changed = (patch: Partial<Reading>) =>
        after.map((s) => (s === r ? { ...r, ...patch } : s));
      expect(safeToOffer(before, changed({ taskPassed: false }))).toBe(false);
      expect(safeToOffer(before, changed({ overflow: 1 }))).toBe(false);
      expect(safeToOffer(before, changed({ actionBottom: r.height + 1 }))).toBe(false);
      expect(safeToOffer(before, changed({ titleHeight: Math.ceil(r.height * 0.36) }))).toBe(false);
      expect(safeToOffer(changed({ actionBottom: r.height + 1 }), after)).toBe(true);
    }
  });
  it("withholds a repair when the baseline task failed", () => {
    expect(
      safeToOffer(
        before.map((r) => ({ ...r, taskPassed: false })),
        after,
      ),
    ).toBe(false);
  });
  it("keeps owner text inert and probe code out of both versions", () => {
    const title = "</body><script>ownerText()</script>";
    for (const kind of ["website", "app"] as const) {
      const draft = { ...examples[kind], title };
      for (const adjustment of [undefined, { formFirst: true, compact: true }]) {
        const html = buildStarter(kind, draft, adjustment);
        const doc = new DOMParser().parseFromString(html, "text/html");
        expect(doc.querySelector("h1")?.textContent).toBe(title);
        expect(doc.scripts.length).toBe(1);
        expect(doc.scripts[0]?.textContent).not.toContain("ownerText");
        expect(html).not.toContain("postMessage");
      }
    }
  });
  it("ignores unrelated messages, cancels on navigation and removes the frame", async () => {
    const controller = new AbortController();
    const pending = checkStarter("website", examples.website, controller.signal);
    const frame = document.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-forms");
    const run = frame.srcdoc.match(/data-run="([^"]+)"/)?.[1];
    expect(run).toBeTruthy();
    window.dispatchEvent(
      new MessageEvent("message", { source: window, data: { ...before[0], run } }),
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: frame.contentWindow,
        data: { ...before[0], run: "unrelated" },
      }),
    );
    expect(frame.isConnected).toBe(true);
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect(document.querySelector("iframe")).toBeNull();
  });
  it("fails closed when the test frame cannot respond", async () => {
    vi.useFakeTimers();
    const pending = checkStarter("app", examples.app, new AbortController().signal);
    vi.advanceTimersByTime(5100);
    await expect(pending).rejects.toThrow();
    expect(document.querySelector("iframe")).toBeNull();
  });
});

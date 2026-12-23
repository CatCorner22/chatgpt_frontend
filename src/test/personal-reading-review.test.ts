import { it, expect, vi } from "vitest";
import { buildStarter, examples } from "../../personal-workbench/starter";
import { layoutPlans, type LayoutTrial } from "../../personal-workbench/layout-review";
import {
  compareReading,
  compareSets,
  entryCount,
  concerns,
  entryReach,
  layoutReceipt,
  readingSuggestion,
  score,
  tasksAndWidthsPass,
  trialHtml,
  type ReadingSet,
} from "../../personal-workbench/reading-review";
import {
  measureReading,
  readingPreview,
  sizes,
  type Reading,
} from "../../personal-workbench/starter-check";

function sample(): Reading[] {
  return sizes.map((s) => ({
    ...s,
    overflow: 0,
    taskPassed: true,
    titleHeight: 80,
    entryTop: 245,
    actionBottom: 185,
  }));
}
function trials(): LayoutTrial[] {
  return layoutPlans({ ...examples.website, title: "Private 123" }, false).map((p) => ({
    ...p,
    repaired: false,
    report: { original: sample() },
  }));
}
function sets(): ReadingSet[] {
  return trials().map((t, i) => {
    const large = sample();
    if (i !== 1) large[0]!.actionBottom = 700;
    return { standard: t.report.original, large, spaced: sample() };
  });
}
it("checks the exact selected repair and does not alter or reinterpret project content", () => {
  const trial = trials()[0]!;
  trial.draft.title = "</head>$&<script>copied()</script>";
  const original = buildStarter("website", trial.draft);
  expect(readingPreview(original, "standard")).toBe(original);
  const adjustment = { formFirst: false, compact: true };
  const repair = buildStarter("website", trial.draft, adjustment);
  trial.report.repair = { adjustment, readings: sample(), html: repair };
  expect(trialHtml("website", trial)).toBe(original);
  trial.repaired = true;
  expect(trialHtml("website", trial)).toBe(repair);
  for (const mode of ["large", "spaced"] as const) {
    const preview = readingPreview(repair, mode);
    expect(preview.replace(/<style data-focus-reading=".*?">.*?<\/style>/, "")).toBe(repair);
    const doc = new DOMParser().parseFromString(preview, "text/html");
    expect(doc.querySelector("h1")?.textContent).toBe(trial.draft.title);
    expect(doc.querySelector("style[data-focus-reading]")?.textContent).toContain(
      mode === "large" ? "150%" : ".12em",
    );
  }
  expect(trialHtml("website", trial)).not.toContain("data-focus-reading");
});
it("keeps a tie or an incomplete result out of recommendations", () => {
  const data = sets();
  expect(score(data[0]!)).toBe(23);
  expect(readingSuggestion(data)).toBe(1);
  expect(readingSuggestion(data.slice(0, 4))).toBe(-1);
  data[0]!.large = sample();
  expect(readingSuggestion(data)).toBe(-1);
});
it.each([
  { overflow: 1 },
  { taskPassed: false },
  { entryTop: 780 },
  { titleHeight: 307 },
  { actionBottom: 907 },
  { titleHeight: NaN },
  { width: 600 },
  { actionBottom: -1 },
])("rejects a reading tradeoff %o", (patch) => {
  const data = sets();
  data[0]!.spaced[3]!.titleHeight = 250;
  for (const item of data.slice(2)) item.spaced[3]!.titleHeight = 250;
  Object.assign(data[1]!.spaced[0]!, patch);
  expect(readingSuggestion(data)).toBe(-1);
});
it("checks measured dimensions including both 600 pixel screens", () => {
  const data = sets();
  data[1]!.spaced[2]!.height = 360;
  expect(tasksAndWidthsPass(data[1]!)).toBe(false);
  expect(readingSuggestion(data)).toBe(-1);
});
it("prioritizes failed tasks and overflow over scrolling and explains where content starts", () => {
  const data = sets()[0]!;
  data.spaced[4]!.taskPassed = false;
  data.large[5]!.overflow = 2;
  expect(concerns(data).map((c) => [c.mode, c.screen])).toEqual([
    ["large", 5],
    ["spaced", 4],
    ["large", 0],
  ]);
  expect(entryReach({ ...data.large[0]!, entryTop: 989 })).toContain("349 px below");
  expect(entryReach({ ...data.large[0]!, entryTop: 640 })).toMatch(/Scroll down/);
  expect(entryReach({ ...data.large[0]!, entryTop: 500 })).toContain("140 px above");
});
it("excludes project text, private photo bytes, and frame IDs from exports, and refuses stale results", () => {
  const list = trials();
  const data = sets();
  list.forEach((t, i) => {
    data[i]!.standard = t.report.original;
    t.draft.photo = { src: "Private 456", alt: "Private 789" };
    Object.assign(data[i]!.large[0]!, { run: "Private 000" });
  });
  const old = layoutReceipt("website", list, 0);
  expect(old.version).toBe(1);
  expect(old.results[0]).not.toHaveProperty("large");
  const receipt = layoutReceipt("website", list, 3, data);
  expect(receipt.version).toBe(2);
  expect(receipt.results[3]!.spaced).toHaveLength(8);
  expect(JSON.stringify(receipt)).not.toMatch(/Private|run|<img|draft|html|src/);
  expect(() => layoutReceipt("website", list, 3, data.slice(1))).toThrow();
  expect(() => layoutReceipt("website", trials(), 3, data)).toThrow();
});
it("discards an interrupted reading run and removes the sandbox", async () => {
  const c = new AbortController();
  const progress = vi.fn();
  const request = compareReading("website", trials(), c.signal, progress);
  const frame = document.querySelector("iframe")!;
  expect(frame.srcdoc).toContain("data-focus-reading");
  c.abort();
  await expect(request).rejects.toThrow();
  expect(document.querySelector("iframe")).toBeNull();
  expect(progress).not.toHaveBeenCalled();
  await expect(measureReading("", "large", c.signal)).rejects.toThrow();
});

it("shows both sides of a tradeoff even if two layouts have identical totals", () => {
  const [base, other] = sets();
  other!.spaced[3]!.actionBottom = 390;
  base!.spaced[4]!.entryTop = 620;
  other!.large[0]!.entryTop = 609;
  expect(entryCount(base!)).toBe(23);
  expect(compareSets(base!, other!)).toEqual({ gained: 1, lost: 1, entryGained: 1, entryLost: 1 });
  other!.large[0]!.entryTop = 608;
  expect(entryCount(other!)).toBe(24);
  other!.standard[2]!.taskPassed = false;
  expect(compareSets(base!, other!)).toBeUndefined();
});

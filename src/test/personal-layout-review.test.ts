import { expect, it } from "vitest";
import { layoutPlans } from "../../personal-workbench/layout-review";
import { examples, type Starter } from "../../personal-workbench/starter";
import { sizes } from "../../personal-workbench/starter-check";
import {
  combinations,
  improvedLayout,
  labelFor,
  readings,
  type LayoutTrial,
} from "../../personal-workbench/layout-review";
import { record, move, historyLimit } from "../../personal-workbench/plans";
it("compares each board layout exactly once and starts with the original selection", () => {
  const plan = { ...examples.board, design: "Studio", layout: "Split", typeface: "Serif" } as const;
  const choices = layoutPlans(plan, true);
  expect(choices[0]?.draft).toEqual(plan);
  expect(layoutPlans(plan, false)).toEqual(choices.slice(0, 6));
  expect(choices).toHaveLength(18);
  expect(
    new Set(choices.map(({ draft }) => [draft.layout, draft.design, draft.typeface].join("/")))
      .size,
  ).toBe(18);
  expect(choices.every(({ draft }) => draft.entries === plan.entries)).toBe(true);
});

const draft = examples.website;
function list(): LayoutTrial[] {
  return combinations(draft).map((settings) => ({
    draft: { ...draft, ...settings },
    settings,
    repaired: false,
    report: {
      original: sizes.map((size, i) => ({
        ...size,
        actionBottom: i < 2 ? size.height + 16 : 120,
        taskPassed: true,
        overflow: 0,
        entryTop: 220,
        titleHeight: 95,
      })),
    },
  }));
}
it("starts at the owner's settings without duplicate pairs", () => {
  const variants = combinations({ ...draft, layout: "Split", typeface: "Sans" });
  expect(variants[0]).toEqual({ layout: "Split", typeface: "Sans" });
  expect(new Set(variants.map(labelFor)).size).toBe(6);
});
it("suggests the first higher coverage layout after every trial has finished", () => {
  const trials = list();
  expect(improvedLayout(trials)).toBe(-1);
  trials[1]!.report.original[0]!.actionBottom = 150;
  expect(improvedLayout(trials.slice(0, 4))).toBe(-1);
  expect(improvedLayout(trials)).toBe(1);
  for (const index of [2, 3])
    for (const entry of trials[index]!.report.original) entry.actionBottom = 110;
  expect(improvedLayout(trials)).toBe(2);
});
it.each(["overflow", "task", "lost fit", "moved content", "wrong screen"])(
  "does not recommend a tradeoff involving %s",
  (reason) => {
    const trials = list(),
      rows = trials[1]!.report.original;
    for (const r of rows) r.actionBottom = 140;
    const r = rows[4]!;
    if (reason === "overflow") r.overflow = 1;
    if (reason === "task") r.taskPassed = false;
    if (reason === "lost fit") r.titleHeight = 400;
    if (reason === "moved content") r.entryTop = r.height - 30;
    if (reason === "wrong screen") r.width++;
    expect(improvedLayout(trials)).toBe(-1);
  },
);
it("compares the actual selected repair", () => {
  const trials = list(),
    candidate = trials[4]!;
  candidate.report.repair = {
    readings: candidate.report.original.map((r) => ({ ...r, actionBottom: 100 })),
    adjustment: { formFirst: false, compact: true },
    html: "sample",
  };
  expect(improvedLayout(trials)).toBe(-1);
  candidate.repaired = true;
  expect(readings(candidate)).toBe(candidate.report.repair.readings);
  expect(improvedLayout(trials)).toBe(4);
});
it("groups consecutive typing, keeps distinct edits, and drops redo after a new edit", () => {
  const start = { current: draft, past: [], future: [] };
  const a = record(start, { ...draft, title: "A" }, 0, "title");
  const b = record(a, { ...draft, title: "AB" }, 50, "title");
  const c = record(b, { ...draft, title: "AB", summary: "New" }, 120, "summary");
  expect(move(c, "past").current).toBe(b.current);
  expect(move(move(c, "past"), "past").current).toBe(draft);
  expect(move(move(c, "past"), "future").current).toBe(c.current);
  expect(record(move(c, "past"), draft, 170, "title").future).toHaveLength(0);
  expect(record(b, draft, 3000, "title").past).toHaveLength(2);
});
it("caps history and restores the exact photo reference on undo", () => {
  let state = record({ current: draft, past: [], future: [] }, draft, 0);
  const photo = { src: "local", alt: "A sign" };
  for (let i = 0; i < 50; i++) {
    const current: Starter = { ...draft, title: String(i), photo };
    state = record(state, current, i);
  }
  expect(state.past.length).toBe(historyLimit);
  expect(move(state, "past").current.photo).toBe(photo);
});

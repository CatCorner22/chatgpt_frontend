import { designs, designOf, type Starter } from "./starter";
import { fits, sizes, validReading, type Report, type Reading } from "./starter-check";

type Variant = Required<Pick<Starter, "layout" | "typeface">>;
export function combinations(draft: Starter) {
  const current: Variant = {
    layout: draft.layout ?? "Flow",
    typeface: draft.typeface ?? "Original",
  };
  const list = [current];
  for (const layout of ["Flow", "Split"] as const)
    for (const typeface of ["Original", "Serif", "Sans"] as const)
      if (layout !== current.layout || typeface !== current.typeface)
        list.push({ layout, typeface });
  return list;
}
export function labelFor(v: Variant) {
  return (
    v.layout +
    " · " +
    (v.typeface === "Original" ? "Design default" : v.typeface === "Sans" ? "Sans serif" : "Serif")
  );
}
export function layoutPlans(draft: Starter, allDesigns: boolean) {
  const current = designOf(draft);
  const themes = allDesigns ? [current, ...designs.filter((d) => d !== current)] : [current];
  return themes.flatMap((design) =>
    combinations(draft).map((settings) => ({
      settings,
      draft: { ...draft, design, ...settings },
    })),
  );
}
export type LayoutTrial = {
  draft: Starter;
  settings: Variant;
  report: Report;
  repaired: boolean;
};
export function readings(t: LayoutTrial) {
  return t.repaired && t.report.repair ? t.report.repair.readings : t.report.original;
}
export function complete(rows: Reading[]) {
  return (
    rows.length === sizes.length &&
    sizes.every((size, i) => {
      const r = rows[i];
      return r && validReading(r, size) && r.taskPassed && !r.overflow;
    })
  );
}
export function total(rows: Reading[]) {
  return rows.filter((r) => r.taskPassed && r.overflow === 0 && fits(r)).length;
}
// Each row is aligned with the same viewport in the verified baseline.
export function preservesFit(baseline: Reading[], rows: Reading[]) {
  return (
    complete(baseline) &&
    complete(rows) &&
    rows.every((r, n) => {
      const before = baseline[n]!;
      return (
        (!fits(before) || fits(r)) &&
        r.actionBottom <= Math.max(before.actionBottom, r.height) &&
        (r.entryTop <= before.entryTop || r.entryTop + 32 <= r.height)
      );
    })
  );
}
// A fit suggestion cannot trade away a working screen or conceal the
// start of the list to get a better total. Keep the existing choice on ties.
export function improvedLayout(trials: LayoutTrial[]) {
  const original = trials[0];
  if (!original || (trials.length !== 6 && trials.length !== 18)) return -1;
  const baseline = readings(original);
  if (!complete(baseline)) return -1;
  let winner = -1,
    best = total(baseline);
  for (const [i, trial] of trials.entries()) {
    const rows = readings(trial);
    if (total(rows) <= best || !preservesFit(baseline, rows)) continue;
    winner = i;
    best = total(rows);
  }
  return winner;
}

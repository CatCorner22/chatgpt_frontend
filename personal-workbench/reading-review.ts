import { buildStarter, designOf, type Kind } from "./starter";
import { readings, total, complete, preservesFit, type LayoutTrial } from "./layout-review";
import {
  fits,
  measureReading,
  readingModes,
  sizes,
  type Reading,
  type ReadingMode,
} from "./starter-check";

export type ReadingSet = Record<ReadingMode, Reading[]>;

export function trialHtml(kind: Kind, trial: LayoutTrial) {
  if (trial.repaired) {
    if (!trial.report.repair) throw Error("The selected repair is missing.");
    return trial.report.repair.html;
  }
  return buildStarter(kind, trial.draft);
}

// The normal measurement already corresponds to the selected export.
// Do not re-optimize under the simulated settings. A visitor gets one file.
export async function compareReading(
  kind: Kind,
  trials: LayoutTrial[],
  signal: AbortSignal,
  onProgress: (completed: number) => void,
) {
  const sets: ReadingSet[] = [];
  for (const trial of trials) {
    signal.throwIfAborted();
    const html = trialHtml(kind, trial);
    const large = await measureReading(html, "large", signal);
    const spaced = await measureReading(html, "spaced", signal);
    signal.throwIfAborted();
    sets.push({ standard: readings(trial), large, spaced });
    onProgress(sets.length);
  }
  return sets;
}

export function score(set: ReadingSet) {
  return readingModes.reduce((sum, mode) => sum + total(set[mode]), 0);
}

export function tasksAndWidthsPass(set: ReadingSet) {
  return readingModes.every((mode) => complete(set[mode]));
}

// No suggestion can conceal a failed task or horizontal overflow, lose a
// previous fit, or move the main action or first entry farther out of reach.
export function readingSuggestion(sets: ReadingSet[]) {
  const base = sets[0];
  if (!base || ![6, 18].includes(sets.length) || !tasksAndWidthsPass(base)) return -1;
  let best = score(base);
  let winner = -1;
  for (const [index, set] of sets.entries()) {
    if (!tasksAndWidthsPass(set) || score(set) <= best) continue;
    const preserves = readingModes.every((mode) => preservesFit(base[mode], set[mode]));
    if (preserves) {
      winner = index;
      best = score(set);
    }
  }
  return winner;
}

// A reader may trade a lower first entry for an earlier primary action.
// Count both directions on matched screens so a higher total cannot hide losses.
export function compareSets(base: ReadingSet, choice: ReadingSet) {
  if (!tasksAndWidthsPass(base) || !tasksAndWidthsPass(choice)) return;
  const pairs = readingModes.flatMap((mode) =>
    base[mode].map((a, i) => ({ a, b: choice[mode][i]! })),
  );
  const entry = (r: Reading) => r.entryTop + 32 <= r.height;
  return {
    gained: pairs.filter(({ a, b }) => !fits(a) && fits(b)).length,
    lost: pairs.filter(({ a, b }) => fits(a) && !fits(b)).length,
    entryGained: pairs.filter(({ a, b }) => !entry(a) && entry(b)).length,
    entryLost: pairs.filter(({ a, b }) => entry(a) && !entry(b)).length,
  };
}

export function entryCount(set: ReadingSet) {
  return readingModes.flatMap((mode) => set[mode]).filter((r) => r.entryTop + 32 <= r.height)
    .length;
}

// Surface failed functions and page overflow before first-screen preferences.
export function concerns(set: ReadingSet) {
  const checks = readingModes.flatMap((mode) =>
    set[mode].map((r, screen) => ({ mode, screen, r })),
  );
  const working = ({ r }: { r: Reading }) => r.taskPassed && !r.overflow;
  return [...checks.filter((c) => !working(c)), ...checks.filter((c) => working(c) && !fits(c.r))];
}

export function entryReach(r: Reading) {
  const space = r.height - r.entryTop;
  return space > 0
    ? "First entry starts " + space + " px above the bottom edge."
    : space === 0
      ? "Scroll down to see the first entry."
      : "First entry starts " + Math.abs(space) + " px below the screen.";
}

export function outcome(r: Reading) {
  if (!r.taskPassed) return "Task failed";
  if (r.overflow) return r.overflow + " px of sideways scrolling";
  if (r.actionBottom > r.height)
    return "Scroll " + (r.actionBottom - r.height) + " px to see the action";
  if (r.titleHeight > r.height * 0.35) return "Heading occupies over 35% of the screen";
  return "Fits";
}

// Browser messages also carry a per-frame nonce. Keep the receipt limited
// to measurements and fixed enum choices, even if the probe later grows.
function clean(rows: Reading[]) {
  return rows.map(
    ({ width, height, actionBottom, entryTop, titleHeight, taskPassed, overflow }) => ({
      width,
      height,
      actionBottom,
      entryTop,
      titleHeight,
      taskPassed,
      overflow,
    }),
  );
}
export function layoutReceipt(
  kind: Kind,
  trials: LayoutTrial[],
  selected: number,
  sets?: ReadingSet[],
) {
  if (
    sets &&
    (sets.length !== trials.length ||
      sets.some(
        (s, i) =>
          s.standard !== readings(trials[i]!) ||
          readingModes.some((m) => s[m].length !== sizes.length),
      ))
  )
    throw Error("Reading checks are incomplete.");
  return {
    format: "focus-layout-results",
    version: sets ? 2 : 1,
    kind,
    selected,
    results: trials.map((trial, i) => ({
      design: designOf(trial.draft),
      layout: trial.settings.layout,
      typeface: trial.settings.typeface,
      repairSelected: trial.repaired,
      screens: clean(readings(trial)),
      ...(sets ? { large: clean(sets[i]!.large), spaced: clean(sets[i]!.spaced) } : {}),
    })),
  };
}

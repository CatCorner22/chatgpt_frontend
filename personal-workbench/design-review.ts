import { primaryAction, type Design, type Kind } from "./starter";
import { fits, type Reading, type Report } from "./starter-check";

export type Check = Report | "failed" | null;
export type Progress = 0 | 1 | 2;
export type Choice = Design | "Tie" | "Undecided";
export const topics = [
  "Which makes the next step clearer?",
  "Which feels easier to use?",
  "Which has more character?",
] as const;
export type Preferences = Record<(typeof topics)[number], Choice>;
export function blankPreferences(): Preferences {
  return {
    [topics[0]]: "Undecided",
    [topics[1]]: "Undecided",
    [topics[2]]: "Undecided",
  };
}

export const actions = {
  board: ["Add a task", "Move the new task to Done", "New task completed"],
  directory: ["Try a search with no matches", "Use Clear filters", "All entries restored"],
  app: ["Add an item", "Check the new item", "New item checked"],
  website: ["Go to Details", "Use Back to top", "Returned from Details"],
} as const;

// Delayed and duplicate messages cannot skip or undo a step.
export function advance(progress: Progress, step: unknown): Progress {
  if (progress === 0 && step === 1) return 1;
  if (progress === 1 && step === 2) return 2;
  return progress;
}

export function results(report: Check) {
  if (!report) return "Checking screens…";
  if (report === "failed") return "Checks interrupted";
  const rows = report.original;
  const passed = rows.filter((r) => r.taskPassed).length;
  const scroll = rows.filter((r) => r.overflow > 0).length;
  return [
    `Task ${passed}/${rows.length}`,
    `First screen ${rows.filter(fits).length}/${rows.length}`,
    scroll ? `Sideways scroll on ${scroll}` : "No sideways scroll",
  ].join(" · ");
}

export type Trial = { design: Design; report: Check; progress: Progress };
function describe(kind: Kind, row: Reading) {
  const issues = [];
  if (!row.taskPassed) issues.push("Task failed");
  if (row.overflow) issues.push(`${row.overflow} px sideways scroll`);
  if (row.actionBottom > row.height) {
    const action = primaryAction[kind];
    issues.push(
      `Scroll ${row.actionBottom - row.height} px for the full ${action} ${kind === "directory" ? "field" : "button"}`,
    );
  }
  if (row.titleHeight > row.height * 0.35) {
    issues.push(`Heading uses ${Math.ceil((100 * row.titleHeight) / row.height)}% of height`);
  }
  return issues.join(" · ") || "Fits";
}

export function compareScreens(kind: Kind, a: Check, b: Check) {
  if (!a || !b || a === "failed" || b === "failed") return [];
  return a.original.flatMap((row) => {
    const match = b.original.find((r) => r.width === row.width && r.height === row.height);
    if (!match) return [];
    return [
      {
        screen: `${row.width} × ${row.height}`,
        left: describe(kind, row),
        right: describe(kind, match),
      },
    ];
  });
}

export function comparisonText(kind: Kind, trials: [Trial, Trial], answers: Preferences) {
  const label = {
    board: "Task board",
    directory: "Directory",
    app: "Checklist",
    website: "Website",
  }[kind];
  const [a, b] = trials;
  const screens = compareScreens(kind, a.report, b.report);
  return [
    `Focus design comparison — ${label}`,
    "Both previews use the same plan and original layout, without repairs.",
    "Each automatic check covers one scripted task. First screen counts use Focus’s heading and action targets.",
    "",
    ...trials.flatMap(({ design, report, progress }) => [
      design,
      `Browser checks — ${results(report)}`,
      "Live task — " +
        (progress === 2
          ? actions[kind][2]
          : progress === 1
            ? "First step observed"
            : "No steps observed"),
      "",
    ]),
    "Your observations",
    ...topics.map((t) => t + "  " + answers[t]),
    "",
    ...screens.map(
      ({ screen, left, right }) => `${screen} — ${a.design} · ${left} / ${b.design} · ${right}`,
    ),
    "",
    "These observations do not select a design. No project text or test entries are included.",
    "",
  ].join("\n");
}

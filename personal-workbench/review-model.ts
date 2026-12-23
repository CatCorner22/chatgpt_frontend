export const viewports = ["phone", "desktop"] as const;
export const phases = ["baseline", "revision"] as const;
export const checks = {
  keyboard: ["Keyboard completion", "Complete the task using only the keyboard."],
  names: [
    "Accessible control names",
    "Check that each control’s accessible name includes its visible label.",
  ],
  overflow: [
    "Horizontal overflow",
    "Check whether the whole page fits the viewport without sideways scrolling.",
  ],
  errors: ["Runtime errors", "Check for uncaught JavaScript errors when opening the page."],
  recovery: ["Error recovery", "Trigger an input error, correct it, and complete the task."],
} as const;
export type Viewport = (typeof viewports)[number];
export type Phase = (typeof phases)[number];
export type Check = keyof typeof checks;
export type Observation = "untested" | "pass" | "fail";
export type KeyboardTask =
  | { role: "button" | "link" | "checkbox"; name: string; outcome: string }
  | {
      role: "recovery";
      field: string;
      sample: "email" | "text";
      name: string;
      error: string;
      outcome: string;
    };
type Journey = { status: "passed" | "failed" | "inconclusive"; reason: string };
type Measurements = {
  scrollWidth: number;
  viewportWidth: number;
  pageErrorCount: number;
  journey?: Journey;
};
export function validKeyboardTask(task: unknown): task is KeyboardTask {
  return (
    object(task) &&
    typeof task["role"] === "string" &&
    ["button", "link", "checkbox", "recovery"].includes(task["role"]) &&
    typeof task["name"] === "string" &&
    !!task["name"].trim() &&
    task["name"].length <= 100 &&
    typeof task["outcome"] === "string" &&
    (task["role"] !== "recovery" ||
      (typeof task["field"] === "string" &&
        !!task["field"].trim() &&
        task["field"].length <= 100 &&
        (task["sample"] === "email" || task["sample"] === "text") &&
        typeof task["error"] === "string" &&
        !!task["error"].trim() &&
        task["error"].length <= 160 &&
        task["error"].trim().replace(/\s+/g, " ") !==
          task["outcome"].trim().replace(/\s+/g, " "))) &&
    (task["role"] === "checkbox"
      ? task["outcome"] === ""
      : !!task["outcome"].trim() && task["outcome"].length <= 160)
  );
}
export function sameKeyboardTask(a: KeyboardTask | undefined, b: unknown) {
  if (!a) return b === undefined;
  if (!validKeyboardTask(b) || a.role !== b.role || a.name !== b.name || a.outcome !== b.outcome)
    return false;
  return (
    a.role !== "recovery" ||
    (b.role === "recovery" && a.field === b.field && a.sample === b.sample && a.error === b.error)
  );
}
function validJourney(value: unknown, task: KeyboardTask): value is Journey {
  if (!object(value) || typeof value["reason"] !== "string") return false;
  if (value["status"] === "passed")
    return value["reason"] === (task.role === "recovery" ? "recovered" : "observed");
  if (value["status"] === "failed" && task.role === "recovery")
    return [
      "disabled",
      "not-visible",
      "obscured",
      "missing-error",
      "missing-success",
      "stale-error",
      "accepted-blank",
    ].includes(value["reason"]);
  if (value["status"] === "failed")
    return [
      "disabled",
      "not-visible",
      "obscured",
      "unchanged",
      "no-visible-focus",
      "not-reached",
      "missing",
    ].includes(value["reason"]);
  return (
    value["status"] === "inconclusive" &&
    [
      "missing",
      "ambiguous",
      "not-visible",
      "already-present",
      "not-reached",
      "interrupted",
      "unsafe",
      "obscured",
    ].includes(value["reason"])
  );
}
type Snapshot = {
  results: Record<Check, Observation>;
  notes: string;
  measured: Measurements | null;
};
function capturedResults(measured: Measurements) {
  return {
    overflow: measured.scrollWidth > measured.viewportWidth ? "fail" : "pass",
    errors: measured.pageErrorCount > 0 ? "fail" : "pass",
  } as const;
}
export function captureOverrides(snapshot: Snapshot) {
  if (!snapshot.measured) return [];
  const captured = capturedResults(snapshot.measured);
  return (["overflow", "errors"] as const)
    .filter((check) => snapshot.results[check] !== captured[check])
    .map((check) => ({
      check,
      captured: captured[check],
      manual: snapshot.results[check],
    }));
}
export const checkIds = Object.keys(checks) as Check[];
export type Review = {
  captureId?: string;
  keyboardTask?: KeyboardTask;
  task: string;
  widths: Record<Viewport, number>;
  includeRecovery: boolean;
  observations: Record<Viewport, Record<Phase, Snapshot>>;
};

export function newReview(
  task: string,
  phone: number,
  desktop: number,
  includeRecovery: boolean,
): Review {
  const snapshot = (): Snapshot => ({
    results: {
      keyboard: "untested",
      names: "untested",
      overflow: "untested",
      errors: "untested",
      recovery: "untested",
    },
    notes: "",
    measured: null,
  });
  return {
    task: task.trim(),
    widths: { phone, desktop },
    includeRecovery,
    observations: {
      phone: { baseline: snapshot(), revision: snapshot() },
      desktop: { baseline: snapshot(), revision: snapshot() },
    },
  };
}

export function includedChecks(review: Review) {
  return checkIds.filter((id) => id !== "recovery" || review.includeRecovery);
}

export function journeyObservation(review: Review, v: Viewport, phase: Phase): Observation {
  const status = review.observations[v][phase].measured?.journey?.status;
  return status === "passed" ? "pass" : status === "failed" ? "fail" : "untested";
}

export function assess(review: Review) {
  let regressed = 0,
    improved = 0,
    incomplete = 0,
    failing = 0;
  function compare(before: Observation, after: Observation) {
    if (before === "untested" || after === "untested") incomplete++;
    if (after === "fail") failing++;
    if (before === "pass" && after === "fail") regressed++;
    if (before === "fail" && after === "pass") improved++;
  }
  for (const viewport of viewports) {
    const { baseline, revision } = review.observations[viewport];
    for (const id of includedChecks(review)) {
      compare(baseline.results[id], revision.results[id]);
    }
    if (review.keyboardTask)
      compare(
        journeyObservation(review, viewport, "baseline"),
        journeyObservation(review, viewport, "revision"),
      );
  }
  let verdict = "Checks passed";
  if (regressed) verdict = "Regression found";
  else if (failing) verdict = "Issue remains";
  else if (incomplete) verdict = "Review incomplete";
  else if (improved) verdict = "Improvement verified";
  return {
    verdict,
    regressed,
    improved,
    incomplete,
    failing,
    pairs: (includedChecks(review).length + Number(!!review.keyboardTask)) * viewports.length,
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
export function validWidth(value: unknown): value is number {
  return count(value) && value >= 240 && value <= 3840;
}
function validMeasurement(
  value: unknown,
  width: number,
  task: KeyboardTask | undefined,
): value is Measurements {
  return (
    object(value) &&
    (task ? validJourney(value["journey"], task) : value["journey"] === undefined) &&
    count(value["viewportWidth"]) &&
    value["viewportWidth"] > 0 &&
    value["viewportWidth"] <= width &&
    count(value["scrollWidth"]) &&
    value["scrollWidth"] >= value["viewportWidth"] &&
    count(value["pageErrorCount"])
  );
}
export function isReview(value: unknown): value is Review {
  if (
    !object(value) ||
    (value["keyboardTask"] !== undefined &&
      (!validKeyboardTask(value["keyboardTask"]) || !value["captureId"])) ||
    (value["captureId"] !== undefined &&
      (typeof value["captureId"] !== "string" ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value["captureId"]))) ||
    typeof value["task"] !== "string" ||
    !value["task"].trim() ||
    value["task"].length > 240 ||
    typeof value["includeRecovery"] !== "boolean" ||
    !object(value["widths"]) ||
    !object(value["observations"])
  )
    return false;
  const { widths, observations, keyboardTask } = value;
  if (keyboardTask?.role === "recovery" && !value["includeRecovery"]) return false;
  if (
    !validWidth(widths["phone"]) ||
    !validWidth(widths["desktop"]) ||
    widths["phone"] >= widths["desktop"]
  )
    return false;
  return viewports.every((v) => {
    const pair = observations[v];
    if (!object(pair)) return false;
    return phases.every((phase) => {
      const snap = pair[phase];
      if (
        !object(snap) ||
        !object(snap["results"]) ||
        typeof snap["notes"] !== "string" ||
        snap["notes"].length > 2000
      )
        return false;
      const results = snap["results"];
      return (
        (snap["measured"] === null ||
          validMeasurement(snap["measured"], widths[v] as number, keyboardTask)) &&
        checkIds.every(
          (id) =>
            ["untested", "pass", "fail"].includes(String(results[id])) &&
            typeof results[id] === "string",
        )
      );
    });
  });
}
// Keep v1 decoding for archived evidence. Interactive imports always specify
// the exact phase and attempt and require a v2 collector result.
export function readCapture(
  input: unknown,
  review: Review,
  expected?: { phase: Phase; attempt: number },
): Record<Viewport, Measurements> {
  if (!object(input) || !object(input["widths"]) || !object(input["measurements"]))
    throw new Error("Choose a JSON file produced by the Focus preview capture.");
  if (input["captureId"] !== review.captureId)
    throw new Error(
      "This capture does not match the current review. Run the command shown for this task.",
    );
  if (input["format"] !== (expected ? "focus-preview-v2" : "focus-preview-v1")) {
    throw new Error(
      "Download the current capture script and run the command shown for this attempt.",
    );
  }
  if (expected && (input["phase"] !== expected.phase || input["attempt"] !== expected.attempt)) {
    throw new Error(
      "This file is for another phase or attempt. Run the " +
        expected.phase +
        " command for attempt " +
        expected.attempt +
        ".",
    );
  }
  if (!sameKeyboardTask(review.keyboardTask, input["keyboardTask"]))
    throw new Error(
      "This capture uses a different keyboard task. Use the task file from this review.",
    );
  const { widths, measurements } = input;
  const parsed = {} as Record<Viewport, Measurements>;
  for (const viewport of viewports) {
    const width = review.widths[viewport],
      sample = measurements[viewport];
    if (widths[viewport] !== width || !validMeasurement(sample, width, review.keyboardTask))
      throw new Error(
        "The capture must contain both review widths and valid measurements. Repeat it at the widths shown here.",
      );
    parsed[viewport] = {
      viewportWidth: sample.viewportWidth,
      scrollWidth: sample.scrollWidth,
      pageErrorCount: sample.pageErrorCount,
      ...(sample.journey && {
        journey: {
          status: sample.journey.status,
          reason: sample.journey.reason,
        },
      }),
    };
  }
  return parsed;
}

export function applyCapture(
  review: Review,
  phase: Phase,
  samples: Record<Viewport, Measurements>,
  resetChecks = false,
): Review {
  const observations = { ...review.observations };
  for (const v of viewports) {
    const previous = observations[v][phase],
      measured = samples[v];
    observations[v] = {
      ...observations[v],
      [phase]: {
        ...previous,
        measured,
        results: {
          ...(resetChecks
            ? ({
                keyboard: "untested",
                names: "untested",
                recovery: "untested",
              } as const)
            : previous.results),
          ...capturedResults(measured),
        },
      },
    };
  }
  return { ...review, observations };
}

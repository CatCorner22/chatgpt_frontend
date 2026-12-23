import {
  assess,
  checkIds,
  isReview,
  newReview,
  sameKeyboardTask,
  viewports,
  type Review,
} from "./review-model";

type BaselineOrigin = { baselineFrom: number | null; editedBaselineFrom?: number };
export type Attempt = BaselineOrigin & { review: Review; recordedAt: string };
export type Session = BaselineOrigin & {
  version: 1;
  review: Review;
  history: Attempt[];
};
export const storageKey = "focus.personal.revision-review.v1";
export function sessionFor(review: Review): Session {
  return { version: 1, review, history: [], baselineFrom: null };
}
function validOrigin(value: unknown, limit: number) {
  return (
    value === null ||
    (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= limit)
  );
}
function validBaseline(origin: BaselineOrigin, limit: number) {
  return (
    validOrigin(origin.baselineFrom, limit) &&
    (origin.editedBaselineFrom === undefined ||
      (origin.baselineFrom === null &&
        typeof origin.editedBaselineFrom === "number" &&
        validOrigin(origin.editedBaselineFrom, limit)))
  );
}
function canPromote(review: Review) {
  const result = assess(review);
  return result.failing === 0 && result.incomplete === 0;
}
// An older workbench allowed edits after promotion. Preserve those observations
// while separating the edited baseline from its original recorded revision.
function restoreOrigin<T extends BaselineOrigin & { review: Review }>(
  entry: T,
  history: Attempt[],
): T {
  const origin = entry.baselineFrom ?? entry.editedBaselineFrom;
  if (origin === undefined) return entry;
  const source = history[origin - 1]!.review;
  if (
    source.captureId !== entry.review.captureId ||
    source.task !== entry.review.task ||
    source.includeRecovery !== entry.review.includeRecovery ||
    !sameKeyboardTask(source.keyboardTask, entry.review.keyboardTask) ||
    viewports.some((v) => source.widths[v] !== entry.review.widths[v]) ||
    !canPromote(source)
  ) {
    // The recovery screen keeps the original saved record available for download.
    throw new Error("The saved review's baseline does not match a completed passing attempt.");
  }
  if (entry.baselineFrom === null) return entry;
  const matches = viewports.every((v) => {
    const a = source.observations[v].revision,
      b = entry.review.observations[v].baseline;
    return (
      a.notes === b.notes &&
      a.measured?.scrollWidth === b.measured?.scrollWidth &&
      a.measured?.viewportWidth === b.measured?.viewportWidth &&
      a.measured?.pageErrorCount === b.measured?.pageErrorCount &&
      a.measured?.journey?.status === b.measured?.journey?.status &&
      a.measured?.journey?.reason === b.measured?.journey?.reason &&
      checkIds.every((id) => a.results[id] === b.results[id])
    );
  });
  return matches ? entry : { ...entry, baselineFrom: null, editedBaselineFrom: entry.baselineFrom };
}
export function restoreSession(text: string): Session {
  const data = JSON.parse(text);
  if (
    !data ||
    data.version !== 1 ||
    !isReview(data.review) ||
    !Array.isArray(data.history) ||
    !data.history.every(
      (attempt: Attempt, index: number) =>
        attempt &&
        isReview(attempt.review) &&
        typeof attempt.recordedAt === "string" &&
        Number.isFinite(Date.parse(attempt.recordedAt)) &&
        validBaseline(attempt, index),
    ) ||
    !validBaseline(data, data.history.length)
  )
    throw new Error("The saved review could not be read.");
  const history = (data.history as Attempt[]).map((attempt) =>
    restoreOrigin(attempt, data.history),
  );
  return restoreOrigin({ ...data, history } as Session, history);
}
export function hasRevision(review: Review) {
  return viewports.some((v) =>
    Object.values(review.observations[v].revision.results).some((value) => value !== "untested"),
  );
}
export function archiveAttempt(session: Session, promote: boolean, now: string): Session {
  const { review } = session;
  if (!hasRevision(review)) return session;
  if (promote && !canPromote(review)) return session;
  const next = newReview(
    review.task,
    review.widths.phone,
    review.widths.desktop,
    review.includeRecovery,
  );
  if (review.captureId) next.captureId = review.captureId;
  if (review.keyboardTask) next.keyboardTask = { ...review.keyboardTask };
  for (const v of viewports)
    next.observations[v].baseline = review.observations[v][promote ? "revision" : "baseline"];
  const history = [
    ...session.history,
    {
      review,
      recordedAt: now,
      baselineFrom: session.baselineFrom,
      ...(session.editedBaselineFrom && { editedBaselineFrom: session.editedBaselineFrom }),
    },
  ];
  return {
    version: 1,
    review: next,
    history,
    baselineFrom: promote ? history.length : session.baselineFrom,
    ...(!promote &&
      session.editedBaselineFrom && { editedBaselineFrom: session.editedBaselineFrom }),
  };
}

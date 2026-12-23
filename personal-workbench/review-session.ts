import { assess, isReview, newReview, viewports, type Review } from "./review-model";

export type Attempt = { review: Review; recordedAt: string; baselineFrom: number | null };
export type Session = {
  version: 1;
  review: Review;
  history: Attempt[];
  baselineFrom: number | null;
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
        validOrigin(attempt.baselineFrom, index),
    ) ||
    !validOrigin(data.baselineFrom, data.history.length)
  )
    throw new Error("The saved review could not be read.");
  return data;
}
export function hasRevision(review: Review) {
  return viewports.some((v) =>
    Object.values(review.observations[v].revision.results).some((value) => value !== "untested"),
  );
}
export function archiveAttempt(session: Session, promote: boolean, now: string): Session {
  const { review } = session;
  if (!hasRevision(review)) return session;
  const result = assess(review);
  if (promote && (result.failing || result.incomplete)) return session;
  const next = newReview(
    review.task,
    review.widths.phone,
    review.widths.desktop,
    review.includeRecovery,
  );
  for (const v of viewports)
    next.observations[v].baseline = review.observations[v][promote ? "revision" : "baseline"];
  const history = [
    ...session.history,
    { review, recordedAt: now, baselineFrom: session.baselineFrom },
  ];
  return {
    version: 1,
    review: next,
    history,
    baselineFrom: promote ? history.length : session.baselineFrom,
  };
}

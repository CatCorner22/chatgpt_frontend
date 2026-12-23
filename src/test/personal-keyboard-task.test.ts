import { describe, it, expect } from "vitest";
import {
  assess,
  applyCapture,
  includedChecks,
  isReview,
  newReview,
  readCapture,
  viewports,
  phases,
  type Review,
} from "../../personal-workbench/review-model";
import {
  archiveAttempt,
  restoreSession,
  sessionFor,
} from "../../personal-workbench/review-session";

function trial() {
  const review: Review = {
    ...newReview("Find opening hours", 375, 1280, false),
    captureId: "6358fc37-9a57-4f42-af54-302fe6f95abc",
    keyboardTask: { role: "button", name: "Show hours", outcome: "Open until six" },
  };
  for (const v of viewports)
    for (const phase of phases)
      for (const id of includedChecks(review)) review.observations[v][phase].results[id] = "pass";
  return review;
}
const passed = { status: "passed", reason: "observed" };
const failure = { status: "failed", reason: "disabled" };
const unknown = { status: "inconclusive", reason: "already-present" };
function file(review: Review, phase: "baseline" | "revision", journey = passed) {
  const measurement = (width: number, check: typeof passed) => ({
    viewportWidth: width,
    scrollWidth: width,
    pageErrorCount: 0,
    journey: check,
  });
  return {
    format: "focus-preview-v2",
    phase,
    attempt: 1,
    captureId: review.captureId,
    widths: review.widths,
    keyboardTask: review.keyboardTask,
    measurements: { phone: measurement(375, journey), desktop: measurement(1280, passed) },
  };
}
function record(review: Review, phase: "baseline" | "revision", journey = passed) {
  const samples = readCapture(file(review, phase, journey), review, { phase, attempt: 1 });
  return applyCapture(review, phase, samples);
}
const now = "2026-12-23T13:00:00Z";
describe("existing project keyboard evidence", () => {
  it("requires the observed action in addition to manual checks", () => {
    const review = trial();
    expect(assess(review)).toMatchObject({
      verdict: "Review incomplete",
      incomplete: 2,
      pairs: 10,
    });
    const next = record(record(review, "baseline"), "revision", unknown);
    expect(assess(next).incomplete).toBe(1);
    const session = sessionFor(next);
    expect(archiveAttempt(session, true, now)).toBe(session);
  });
  it("finds a phone regression even when all manual observations passed", () => {
    const review = record(record(trial(), "baseline"), "revision", failure);
    expect(assess(review)).toMatchObject({ verdict: "Regression found", regressed: 1, failing: 1 });
    const next = archiveAttempt(sessionFor(review), false, now);
    expect(next.review.keyboardTask).toEqual(review.keyboardTask);
    expect(assess(next.review).incomplete).toBe(10);
  });
  it("preserves a verified repair through promotion, persistence, and retry", () => {
    const review = record(record(trial(), "baseline", failure), "revision");
    expect(assess(review)).toMatchObject({ verdict: "Improvement verified", improved: 1 });
    const next = archiveAttempt(sessionFor(review), true, now);
    expect(next.baselineFrom).toBe(1);
    expect(next.review.observations.phone.baseline.measured?.journey).toEqual(passed);
    expect(restoreSession(JSON.stringify(next))).toEqual(next);
    next.review.keyboardTask!.name = "Other";
    expect(() => restoreSession(JSON.stringify(next))).toThrow();
  });
  it.each([
    { status: "passed", reason: "unchanged" },
    { status: "failed", reason: "observed" },
    { status: "unknown", reason: "unsafe" },
  ])("rejects inconsistent evidence %o", (result) => {
    expect(() => record(trial(), "baseline", result)).toThrow();
  });
  it("rejects unmeasured tasks and observations for other controls", () => {
    const review = trial();
    const current = file(review, "baseline");
    const read = (data: unknown) => readCapture(data, review, { phase: "baseline", attempt: 1 });
    for (const keyboardTask of [
      undefined,
      { ...current.keyboardTask, role: "link" },
      { ...current.keyboardTask, name: "Wrong" },
      { ...current.keyboardTask, outcome: "Wrong" },
    ]) {
      expect(() => read({ ...current, keyboardTask })).toThrow();
    }
    expect(() =>
      read({
        ...current,
        measurements: {
          ...current.measurements,
          phone: { ...current.measurements.phone, journey: undefined },
        },
      }),
    ).toThrow();
    expect(
      isReview({ ...review, keyboardTask: { role: "checkbox", name: " ", outcome: "" } }),
    ).toBe(false);
    expect(
      isReview({ ...review, keyboardTask: { role: "checkbox", name: "Agree", outcome: "" } }),
    ).toBe(true);
  });
});

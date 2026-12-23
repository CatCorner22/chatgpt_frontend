import { describe, expect, it } from "vitest";
import {
  applyCapture,
  assess,
  includedChecks,
  isReview,
  newReview,
  phases,
  readCapture,
  viewports,
} from "../../personal-workbench/review-model";
import {
  archiveAttempt,
  restoreSession,
  sessionFor,
} from "../../personal-workbench/review-session";

const task = () => newReview("Save the appointment reminder", 375, 1280, true);
function completed() {
  const review = task();
  for (const v of viewports)
    for (const p of phases)
      for (const check of includedChecks(review)) review.observations[v][p].results[check] = "pass";
  return review;
}
describe("personal revision review", () => {
  it("binds interactive imports to one task, phase, and attempt even when the widths match", () => {
    const review = { ...completed(), captureId: "6358fc37-9a57-4f42-af54-302fe6f95abc" };
    const sample = (width: number) => ({
      scrollWidth: width,
      viewportWidth: width,
      pageErrorCount: 0,
    });
    const record = {
      format: "focus-preview-v2",
      captureId: review.captureId,
      phase: "baseline",
      attempt: 1,
      widths: review.widths,
      measurements: { phone: sample(375), desktop: sample(1280) },
    };
    const expected = { phase: "baseline" as const, attempt: 1 };
    expect(readCapture(record, review, expected)).toEqual(record.measurements);
    for (const change of [
      { phase: "revision" },
      { attempt: 2 },
      { attempt: "1" },
      { captureId: undefined },
      { format: "focus-preview-v1" },
    ]) {
      expect(() => readCapture({ ...record, ...change }, review, expected)).toThrow();
    }
  });
  it("keeps notes but requires fresh manual evidence after a replacement", () => {
    const review = completed();
    review.observations.phone.revision.notes = "Use tab to navigate";
    const sample = (width: number) => ({
      scrollWidth: width,
      viewportWidth: width,
      pageErrorCount: 0,
    });
    const next = applyCapture(
      review,
      "revision",
      { phone: sample(375), desktop: sample(1280) },
      true,
    );
    expect(next.observations.phone.revision.notes).toBe("Use tab to navigate");
    expect(assess(next)).toMatchObject({ incomplete: 6, verdict: "Review incomplete" });
    expect(assess(review).incomplete).toBe(0);
    expect(next.observations.phone.baseline).toEqual(review.observations.phone.baseline);
  });
  it("keeps an unobserved task incomplete, including optional non-form tasks", () => {
    const review = newReview("Read the itinerary", 375, 1280, false);
    expect(assess(review)).toMatchObject({ verdict: "Review incomplete", pairs: 8, incomplete: 8 });
  });
  it("prioritizes a lost behavior over an improvement and an incomplete check", () => {
    const review = completed();
    review.observations.phone.baseline.results.overflow = "fail";
    review.observations.phone.revision.results.names = "fail";
    review.observations.desktop.revision.results.recovery = "untested";
    expect(assess(review)).toMatchObject({
      verdict: "Regression found",
      regressed: 1,
      improved: 1,
      incomplete: 1,
    });
  });
  it("reports an observed failure even when its baseline was never measured", () => {
    const review = task();
    review.observations.phone.revision.results.names = "fail";
    expect(assess(review)).toMatchObject({ verdict: "Issue remains", failing: 1, regressed: 0 });
  });
  it("keeps new captures with the task across retries and promotions", () => {
    const captureId = "6358fc37-9a57-4f42-af54-302fe6f95abc";
    const review = { ...completed(), captureId };
    const sample = (width: number) => ({
      viewportWidth: width,
      scrollWidth: width,
      pageErrorCount: 0,
    });
    const legacy = {
      format: "focus-preview-v1",
      widths: review.widths,
      measurements: { phone: sample(375), desktop: sample(1280) },
    };
    expect(() => readCapture(legacy, review)).toThrow(/current review/);
    expect(() => readCapture({ ...legacy, captureId: "another" }, review)).toThrow(
      /current review/,
    );
    for (const promote of [false, true]) {
      const next = archiveAttempt(sessionFor(review), promote, "2026-12-23T12:00:00Z");
      const saved = restoreSession(JSON.stringify(next));
      expect(readCapture({ ...legacy, captureId }, saved.review)).toEqual(legacy.measurements);
    }
    expect(readCapture(legacy, completed())).toEqual(legacy.measurements);
  });
  it("keeps the prior attempt and baseline when a failing revision needs repair", () => {
    const review = completed();
    review.observations.phone.revision.results.names = "fail";
    const session = sessionFor(review);
    expect(archiveAttempt(session, true, "2026-12-23T12:00:00Z")).toBe(session);
    const next = archiveAttempt(session, false, "2026-12-23T12:00:00Z");
    expect(next.history[0]?.review.observations.phone.revision.results.names).toBe("fail");
    expect(next.review.observations.phone.baseline.results.names).toBe("pass");
    expect(next.review.observations.phone.revision.results.names).toBe("untested");
    expect(restoreSession(JSON.stringify(next))).toEqual(next);
  });
  it("promotes a completed revision and keeps its improvements attributable to that attempt", () => {
    const review = completed();
    review.observations.phone.baseline.results.overflow = "fail";
    const next = archiveAttempt(sessionFor(review), true, "2026-12-23T12:00:00Z");
    expect(assess(next.history[0]!.review).verdict).toBe("Improvement verified");
    expect(next.baselineFrom).toBe(1);
    expect(next.review.observations.phone.baseline.results.overflow).toBe("pass");
    expect(assess(next.review).incomplete).toBe(10);
  });
  it("rejects malformed or mismatched captures before updating either viewport", () => {
    const review = task();
    const measurements = {
      phone: { viewportWidth: 360, scrollWidth: 510, pageErrorCount: 0 },
      desktop: { viewportWidth: 1280, scrollWidth: 1280, pageErrorCount: 1 },
    };
    const capture = { format: "focus-preview-v1", widths: review.widths, measurements };
    review.observations.phone.baseline.results.names = "pass";
    review.observations.phone.baseline.notes = "Tested visible label";
    const patched = applyCapture(review, "baseline", readCapture(capture, review));
    expect(patched.observations.phone.baseline.results).toMatchObject({
      overflow: "fail",
      errors: "pass",
      names: "pass",
    });
    expect(patched.observations.phone.baseline.notes).toBe("Tested visible label");
    expect(patched.observations.desktop.baseline.results.errors).toBe("fail");
    expect(review.observations.phone.baseline.results.overflow).toBe("untested");
    expect(() =>
      readCapture({ ...capture, widths: { phone: 390, desktop: 1280 } }, review),
    ).toThrow();
    expect(() =>
      readCapture(
        { ...capture, measurements: { ...measurements, desktop: { viewportWidth: -1 } } },
        review,
      ),
    ).toThrow();
    expect(isReview(JSON.parse(JSON.stringify(patched)))).toBe(true);
  });
  it("declines unreadable local records", () => {
    expect(() => restoreSession('{"version":1,"history":[],"review":{}}')).toThrow();
    const session = sessionFor(task());
    expect(() => restoreSession(JSON.stringify({ ...session, baselineFrom: 6 }))).toThrow();
  });
});

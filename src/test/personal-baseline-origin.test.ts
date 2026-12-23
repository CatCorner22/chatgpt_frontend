import { describe, expect, it } from "vitest";
import { checkIds, newReview, phases, viewports } from "../../personal-workbench/review-model";
import {
  archiveAttempt,
  restoreSession,
  sessionFor,
  type Session,
} from "../../personal-workbench/review-session";

const now = "2026-12-10T15:00:00Z";

function promoted() {
  const review = newReview("Find an appointment", 375, 1280, true);
  for (const viewport of viewports)
    for (const phase of phases)
      for (const check of checkIds) review.observations[viewport][phase].results[check] = "pass";
  // Restored JSON has separate copies of the active baseline and its historical source.
  return JSON.parse(JSON.stringify(archiveAttempt(sessionFor(review), true, now))) as Session;
}

describe("restored baseline provenance", () => {
  it.each(viewports)("rejects a promoted baseline from a different %s width", (viewport) => {
    const saved = promoted();
    saved.review.widths[viewport] += 10;
    expect(() => restoreSession(JSON.stringify(saved))).toThrow(/baseline/);
  });

  it("rejects a changed recovery scope, including when the source is marked as edited", () => {
    const saved = promoted();
    saved.baselineFrom = null;
    saved.editedBaselineFrom = 1;
    saved.review.includeRecovery = false;
    expect(() => restoreSession(JSON.stringify(saved))).toThrow(/baseline/);
  });

  it.each(["untested", "fail"] as const)(
    "rejects an ineligible %s source even when the snapshots match",
    (value) => {
      const saved = promoted();
      const source = saved.history[0]!.review;
      if (value === "untested") {
        source.observations.phone.baseline.results.keyboard = value;
      } else {
        source.observations.phone.revision.results.keyboard = value;
        saved.review.observations.phone.baseline.results.keyboard = value;
      }
      expect(() => restoreSession(JSON.stringify(saved))).toThrow(/baseline/);
    },
  );

  it("validates an archived attempt's baseline even when the active origin is absent", () => {
    const saved = promoted();
    saved.review.observations.phone.revision.results.names = "fail";
    const retry = archiveAttempt(saved, false, now);
    retry.baselineFrom = null;
    retry.history[1]!.review.task = "Cancel an appointment";
    expect(() => restoreSession(JSON.stringify(retry))).toThrow(/baseline/);
  });

  it("retains valid promotions and both copies of a historical edit", () => {
    const saved = promoted();
    expect(restoreSession(JSON.stringify(saved))).toEqual(saved);
    saved.review.observations.phone.baseline = {
      ...saved.review.observations.phone.baseline,
      notes: "Repeated the task with a hardware keyboard.",
    };
    const restored = restoreSession(JSON.stringify(saved));
    expect(restored.baselineFrom).toBeNull();
    expect(restored.editedBaselineFrom).toBe(1);
    expect(restored.review.observations.phone.baseline.notes).toBe(
      saved.review.observations.phone.baseline.notes,
    );
    expect(restored.history[0]!.review.observations.phone.revision.notes).toBe("");
    expect(restoreSession(JSON.stringify(restored))).toEqual(restored);
  });
});

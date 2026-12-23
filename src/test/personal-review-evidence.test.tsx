import { Blob as NodeBlob } from "node:buffer";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import EditionReview from "../../personal-workbench/EditionReview";
import {
  applyCapture,
  checkIds,
  newReview,
  phases,
  viewports,
} from "../../personal-workbench/review-model";
import {
  archiveAttempt,
  restoreSession,
  sessionFor,
  storageKey,
} from "../../personal-workbench/review-session";

const now = "2026-12-23T12:00:00Z";
let downloaded: NodeBlob;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL(blob: Blob) {
        downloaded = blob as unknown as NodeBlob;
        return "blob:review";
      }
      static override revokeObjectURL() {}
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function promoted() {
  const review = newReview("Book a visit", 375, 1280, true);
  for (const v of viewports)
    for (const p of phases)
      for (const id of checkIds) review.observations[v][p].results[id] = "pass";
  return archiveAttempt(sessionFor(review), true, now);
}

it("protects promoted baseline observations, notes and import destination after reload", () => {
  localStorage.setItem(storageKey, JSON.stringify(promoted()));
  render(<EditionReview />);
  expect(screen.getByText(/Baseline from attempt 1 \(read-only\)/)).toBeInTheDocument();
  expect(screen.getByLabelText("Phone Keyboard completion Baseline")).toBeDisabled();
  expect(screen.getByLabelText("Phone baseline observations")).toHaveAttribute("readonly");
  expect(screen.getByLabelText("Apply capture to")).toHaveValue("revision");
  expect(
    screen.getByLabelText("Apply capture to").querySelector('option[value="baseline"]'),
  ).toBeDisabled();
  expect(screen.getByLabelText("Phone Keyboard completion Revision")).toBeEnabled();
});

it("identifies older modified baselines without discarding either attempt's evidence", () => {
  const legacy = JSON.parse(JSON.stringify(promoted()));
  legacy.review.observations.phone.baseline.results.keyboard = "fail";
  legacy.review.observations.phone.revision.results.keyboard = "pass";
  const restored = restoreSession(JSON.stringify(legacy));
  expect(restored.editedBaselineFrom).toBe(1);
  expect(restored.baselineFrom).toBe(null);
  expect(restored.history[0]!.review.observations.phone.revision.results.keyboard).toBe("pass");
  expect(restored.review.observations.phone.baseline.results.keyboard).toBe("fail");
  const retry = archiveAttempt(restored, false, now);
  expect(restoreSession(JSON.stringify(retry))).toEqual(retry);
  expect(retry.history[1]!.editedBaselineFrom).toBe(1);
});

it("keeps raw capture evidence and explains a manual override in the UI and export", async () => {
  const review = applyCapture(newReview("Open the schedule", 375, 1280, false), "baseline", {
    phone: { viewportWidth: 375, scrollWidth: 620, pageErrorCount: 0 },
    desktop: { viewportWidth: 1280, scrollWidth: 1280, pageErrorCount: 0 },
  });
  localStorage.setItem(storageKey, JSON.stringify(sessionFor(review)));
  const rendered = render(<EditionReview />);
  fireEvent.change(screen.getByLabelText("Phone Runtime errors Baseline"), {
    target: { value: "fail" },
  });
  rendered.unmount();
  render(<EditionReview />);
  expect(screen.getByText(/Runtime errors recorded as fail by hand/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Download review JSON" }));
  const raw = JSON.parse(await downloaded.text());
  expect(raw.review.observations.phone.baseline.measured).toEqual(
    review.observations.phone.baseline.measured,
  );
  expect(raw.review.observations.phone.baseline.results.overflow).toBe("fail");
  expect(raw.captureOverrides).toEqual([
    { viewport: "phone", phase: "baseline", check: "errors", captured: "pass", manual: "fail" },
  ]);
});

it("recovers the exact unreadable text before explicitly replacing or keeping it", async () => {
  const raw = '{"version":1,"task":"My interrupted task"';
  localStorage.setItem(storageKey, raw);
  render(<EditionReview />);
  expect(screen.queryByRole("button", { name: "Start review" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Download saved text" }));
  expect(await downloaded.text()).toBe(raw);
  fireEvent.click(screen.getByRole("button", { name: "Replace unreadable review" }));
  fireEvent.click(screen.getByRole("button", { name: "Keep saved text" }));
  expect(localStorage.getItem(storageKey)).toBe(raw);
  expect(screen.queryByRole("button", { name: "Start review" })).not.toBeInTheDocument();
});

it("fills a Field Notes recovery task and requires the manual recovery checks", async () => {
  render(<EditionReview />);
  fireEvent.change(screen.getByLabelText("Task to repeat"), {
    target: { value: "Join the local list" },
  });
  fireEvent.click(screen.getByLabelText("Test one action by keyboard"));
  fireEvent.change(screen.getByLabelText("Control type"), { target: { value: "recovery" } });
  fireEvent.click(screen.getByRole("button", { name: "Fill in the Field Notes example" }));
  fireEvent.click(screen.getByLabelText(/Include error recovery/));
  fireEvent.click(screen.getByRole("button", { name: "Start review" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Select Include error recovery");
  expect(localStorage.getItem(storageKey)).toBeNull();
  fireEvent.click(screen.getByLabelText(/Include error recovery/));
  fireEvent.click(screen.getByRole("button", { name: "Start review" }));
  expect(screen.getByText(/--try-keyboard --try-recovery/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Download keyboard task" }));
  const saved = await downloaded.text();
  expect(saved).not.toContain("reader@example.test");
  expect(JSON.parse(saved).keyboardTask).toEqual({
    role: "recovery",
    name: "Join the list",
    field: "Email address",
    sample: "email",
    error: "Enter an email address, then try again.",
    outcome: "You are on the local preview list.",
  });
  expect(screen.getByLabelText("Phone Error recovery Revision")).toHaveValue("untested");
});

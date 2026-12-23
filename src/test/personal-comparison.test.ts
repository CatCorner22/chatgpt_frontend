import { describe, it, expect } from "vitest";
import {
  advance,
  compareScreens,
  blankPreferences,
  comparisonText,
  topics,
} from "../../personal-workbench/design-review";
import type { Reading } from "../../personal-workbench/starter-check";
const screen: Reading = {
  width: 600,
  height: 640,
  entryTop: 216,
  actionBottom: 355,
  overflow: 0,
  taskPassed: true,
  titleHeight: 80,
};
const short = { ...screen, height: 360 };
describe("equal comparisons", () => {
  it("matches both dimensions, including two heights at the same width", () => {
    const result = compareScreens(
      "app",
      { original: [screen, short] },
      { original: [{ ...short, actionBottom: 389, overflow: 3 }, screen] },
    );
    expect(result).toEqual([
      { screen: "600 × 640", left: "Fits", right: "Fits" },
      {
        screen: "600 × 360",
        left: "Fits",
        right: "3 px sideways scroll · Scroll 29 px for the full Add button",
      },
    ]);
    expect(compareScreens("website", null, { original: [screen] })).toEqual([]);
    expect(compareScreens("website", { original: [short] }, { original: [screen] })).toEqual([]);
    expect(compareScreens("website", { original: [short] }, "failed")).toEqual([]);
  });
  it("only accepts the ordered live steps", () => {
    for (const step of [2, -1, true, "1", NaN, null, { step: 1 }]) expect(advance(0, step)).toBe(0);
    expect(advance(0, 1)).toBe(1);
    expect(advance(1, 1)).toBe(1);
    expect(advance(1, 2)).toBe(2);
    expect(advance(2, 1)).toBe(2);
  });
  it("keeps human choices separate from task completion and automated results", () => {
    const answers = blankPreferences();
    answers[topics[0]] = "Tie";
    const report = comparisonText(
      "website",
      [
        { design: "Studio", report: { original: [short] }, progress: 0 },
        {
          design: "Print",
          report: { original: [{ ...short, titleHeight: 180, taskPassed: false }] },
          progress: 2,
        },
      ],
      answers,
    );
    expect(report).toContain("No steps observed");
    expect(report).toContain("Returned from Details");
    expect(report).toContain("Task failed · Heading uses 50% of height");
    expect(report).toContain(topics[0] + "  Tie");
    expect(report).toContain(topics[1] + "  Undecided");
    expect(blankPreferences()[topics[0]]).toBe("Undecided");
  });
});

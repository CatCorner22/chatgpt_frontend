import { describe, expect, it } from "vitest";
import { initialBriefComposition } from "../lib/page-compositions";
import { EMPTY } from "../lib/studio-state";

describe("composition when starting a brief", () => {
  it.each([
    ["A ceramics school. Visitor goal: compare wheel classes.", "comparison"],
    ["Task: Compare available dates and prices.", "comparison"],
    ["People need to compare available plans.", "comparison"],
    ["Help readers compare library memberships.", "comparison"],
    ["Primary visitor goal: people should be able to compare short courses.", "comparison"],
    ["An oral history. Primary task: to read the interviews.", "editorial"],
    ["Visitors should learn how to care for the collection.", "editorial"],
    ["Read the county field guide.", "editorial"],
    ["A coffee shop with a warm, welcoming feel.", "studio"],
    ["A directory of price comparison reporters.", "studio"],
    ["A reading room for journal editors.", "studio"],
    ["Primary task: do not compare plans.", "studio"],
    ["Visitors must not compare unpublished offers.", "studio"],
    ["People should book a place. Compare plans later.", "studio"],
    ["Visitor goal: read stories. Task: compare memberships.", "studio"],
    ["", "studio"],
  ] as const)("uses the explicit task in %j", (brief, expected) => {
    expect(initialBriefComposition({ ...EMPTY, brief })).toBe(expected);
  });

  it("honors an explicit purpose before interpreting the owner's words", () => {
    const state = { ...EMPTY, brief: "Compare membership plans." };
    expect(
      initialBriefComposition({ ...state, purpose: { ...state.purpose, goal: "read and learn" } }),
    ).toBe("editorial");
    expect(
      initialBriefComposition({ ...state, purpose: { ...state.purpose, goal: "sign up" } }),
    ).toBe("studio");
  });

  it("keeps existing-project and app workflows on their original default", () => {
    const state = { ...EMPTY, brief: "Task: compare appointment times." };
    expect(initialBriefComposition({ ...state, integration: "existing" })).toBe("studio");
    expect(
      initialBriefComposition({ ...state, purpose: { ...state.purpose, experience: "app" } }),
    ).toBe("studio");
  });

  it("retains an existing design's composition and an explicitly selected layout", () => {
    const state = { ...EMPTY, brief: "Task: compare appointment times." };
    expect(initialBriefComposition({ ...state, libraryId: "owner-design" })).toBe("studio");
    expect(
      initialBriefComposition({ ...state, page: { ...state.page, composition: "showcase" } }),
    ).toBe("showcase");
    expect(
      initialBriefComposition({
        ...state,
        content: {
          brand: "Saved",
          headline: "Keep this",
          sub: "",
          features: [],
          cta: "",
          quote: "",
        },
      }),
    ).toBe("studio");
    expect(state.page).toEqual(EMPTY.page);
  });
});

import { describe, expect, it } from "vitest";
import { buildAuthoredPage, type PageOptions } from "../lib/authored-page";
import { normalizeTokens, type Content } from "../lib/design";
import { buildStudioLaunchArtifact } from "../lib/studio-launch-artifact";
import { EMPTY } from "../lib/studio-state";

const tokens = normalizeTokens({});
const content: Content = {
  brand: "Field Goods",
  headline: "Choose a case",
  sub: "Read the capacity and price for each case.",
  cta: "Choose a case",
  features: [
    { title: "Field notes", body: "" },
    { title: "Pocket", body: "$38, 0.7 L" },
    { title: "Workshop", body: "$64, 1.8 L" },
  ],
  quote: "",
};
function page(options: Partial<PageOptions> = {}, ownerContent = content) {
  const result = buildAuthoredPage(tokens, ownerContent, {
    composition: "product",
    actionUrl: "",
    ...options,
  });
  return new DOMParser().parseFromString(result.html, "text/html");
}

describe("text-first Product overview", () => {
  it("puts the original details beside the introduction in reading order", () => {
    const doc = page();
    expect(doc.querySelector(".product-overview > .hero + #details")?.id).toBe("details");
    expect(doc.querySelector("#details")?.getAttribute("tabindex")).toBe("-1");
    expect(doc.querySelectorAll("#details")).toHaveLength(1);
    expect(doc.querySelector(".original-art, .hero .eyebrow")).toBeNull();
    expect(doc.querySelector("#feature-1 summary")).toBeNull();
    expect(doc.querySelector("details[open]")?.id).toBe("feature-2");
    expect(doc.querySelector("#feature-3")?.hasAttribute("open")).toBe(false);
    expect(doc.querySelector("summary .feature-number")?.getAttribute("aria-hidden")).toBe("true");
    expect(Array.from(doc.querySelectorAll(".feature-body"), (p) => p.textContent)).toEqual([
      "$38, 0.7 L",
      "$64, 1.8 L",
    ]);
  });

  it("uses the chosen language for the panel heading while preserving owner copy", () => {
    const doc = page({ language: "ja" });
    expect(doc.querySelector("#details-title")?.textContent).toBe("詳細");
    expect(doc.querySelector("h1")?.textContent).toBe(content.headline);
  });

  it("keeps explicitly placed owner art and related reading in their prior positions", () => {
    const image = {
      src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS1kAAAAASUVORK5CYII=",
      alt: "Owner artwork",
    };
    const illustrated = page({ image });
    expect(illustrated.querySelector(".hero .owner-image")?.getAttribute("alt")).toBe(image.alt);
    expect(illustrated.querySelector(".product-overview")).toBeNull();
    const story = { title: "Read the field notes", url: "https://example.com/notes" };
    const early = page({ relatedStory: { ...story, placement: "after-intro" } });
    expect(early.querySelector(".hero + .related-story + #details")).not.toBeNull();
    expect(early.querySelector(".product-overview")).toBeNull();
    const late = page({ relatedStory: { ...story, placement: "after-article" } });
    expect(late.querySelector(".product-overview + .related-story")).not.toBeNull();
  });

  it("retains the Product fallback for empty features and the distinct Comparison layout", () => {
    expect(page({}, { ...content, features: [] }).querySelector(".product-overview")).toBeNull();
    expect(page({ composition: "comparison" }).querySelector(".option-comparison")).not.toBeNull();
    expect(page({ composition: "comparison" }).querySelector(".product-overview")).toBeNull();
  });

  it("invalidates reviews for affected Product pages while preserving earlier revisions", () => {
    const draft = { ...EMPTY, content, page: { ...EMPTY.page, composition: "product" as const } };
    const updated = buildStudioLaunchArtifact(draft);
    expect(updated.authoredProductOverviewRevision).toBe("product-overview-v1");
    expect(updated.authoredPrintRevision).toBe("product-print-v1");
    expect(updated.authoredOutputRevision).toBe("product-details-v1");
    const blank = buildStudioLaunchArtifact({ ...draft, content: { ...content, features: [] } });
    expect(blank.authoredOutputRevision).toBe("content-flow-v1");
    expect(blank).not.toHaveProperty("authoredProductOverviewRevision");
    expect(buildStudioLaunchArtifact({ ...draft, content: null })).not.toHaveProperty(
      "authoredProductOverviewRevision",
    );
    expect(
      buildStudioLaunchArtifact({ ...draft, page: { ...draft.page, composition: "comparison" } }),
    ).not.toHaveProperty("authoredProductOverviewRevision");
  });
});

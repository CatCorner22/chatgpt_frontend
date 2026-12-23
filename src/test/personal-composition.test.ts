import { expect, it } from "vitest";
import { compositionStyle } from "../../personal-workbench/composition";
import { buildStarter, designs, examples, type Starter } from "../../personal-workbench/starter";

const kinds = ["app", "directory", "website"] as const;
// Style choices also appear in the inert, editable project record.
const unstylized = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/, "")
    .replace(/<!--focus-project-v1:[A-Za-z0-9+/=]+-->/, "");

it.each(kinds)("keeps classic and explicit defaults identical for %s", (kind) => {
  for (const design of designs) {
    const draft = { ...examples[kind], design };
    expect(compositionStyle(kind, draft)).toBe("");
    expect(
      buildStarter(kind, { ...draft, layout: "Flow", typeface: "Original", focal: "Bottom" }),
    ).toBe(buildStarter(kind, draft));
  }
});

it.each(kinds)("leaves content, controls and programs unchanged in %s layouts", (kind) => {
  for (const design of designs) {
    const draft = { ...examples[kind], design };
    const original = buildStarter(kind, draft);
    for (const typeface of ["Serif", "Sans"] as const) {
      const split = buildStarter(kind, { ...draft, layout: "Split", typeface });
      expect(split).not.toBe(original);
      expect(unstylized(split)).toBe(unstylized(original));
    }
    const adjustment = { compact: true, formFirst: kind === "app" };
    const repaired = buildStarter(kind, { ...draft, layout: "Split" }, adjustment);
    expect(unstylized(repaired)).toBe(unstylized(buildStarter(kind, draft, adjustment)));
  }
});

it("maps framing to fixed positions and keeps all owner text out of the stylesheet", () => {
  const text = "</style><iframe src=bad>";
  const draft: Starter = { ...examples.website, title: text, photo: { src: text, alt: text } };
  for (const focal of ["Top", "Center", "Bottom"] as const) {
    const css = compositionStyle("website", { ...draft, focal });
    expect(css).toContain("object-position: center " + focal.toLowerCase());
    expect(css).not.toContain(text);
  }
  const malformed = { ...draft, focal: text, typeface: text, layout: text } as unknown as Starter;
  expect(compositionStyle("website", malformed)).toBe(compositionStyle("website", draft));
});

it("uses the more compact heading scale during measured split repairs", () => {
  const draft: Starter = { ...examples.website, layout: "Split" };
  const compact = { formFirst: false, compact: true };
  expect(compositionStyle("website", draft, compact)).not.toBe(compositionStyle("website", draft));
});

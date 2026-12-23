import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildStarter,
  colors,
  designOf,
  type Kind,
  type Starter,
} from "../../personal-workbench/starter";
import { printDesign } from "../../personal-workbench/print-design";
import { studioDesign } from "../../personal-workbench/studio-design";
import { loadStarter, saveStarter } from "../../personal-workbench/walk";

const designs = ["Classic", "Print", "Studio"] as const;
const palettes = ["Lagoon", "Plum", "Woodland"] as const;
const kinds = ["app", "website"] as const;
const adjusted = { compact: true, formFirst: true };

function draft(kind: Kind): Starter {
  return {
    title: "Posters & prints </title><b data-owner-content>on paper</b>",
    summary: "Prepare the room & check the proofs.",
    entries:
      kind === "app"
        ? "Count the prints\nCheck the proofs"
        : "Doors | Open at noon.\nPosters | Take one home.",
    color: "Plum",
  };
}

function parse(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

describe.each(kinds)("%s starter designs", (kind) => {
  it("produces the same original and repaired bytes for an omitted design and an explicit Classic selection", () => {
    const original = draft(kind);
    expect(designOf(original)).toBe("Classic");
    for (const adjustment of [undefined, adjusted]) {
      expect(buildStarter(kind, original, adjustment)).toBe(
        buildStarter(kind, { ...original, design: "Classic" }, adjustment),
      );
    }
  });

  it.each(palettes)(
    "keeps the %s palette, the owner's copy and the controls through visual changes and repairs",
    (color) => {
      const input = { ...draft(kind), color };
      const [accent, tint] = colors[color];
      const originalCss = new Map<string, string>();
      for (const adjustment of [undefined, adjusted]) {
        const classic = parse(buildStarter(kind, { ...input, design: "Classic" }, adjustment));
        const styles = new Set<string>();
        for (const design of designs) {
          const doc = parse(buildStarter(kind, { ...input, design }, adjustment));
          const css = [...doc.querySelectorAll("style")].map((el) => el.textContent).join("\n");
          styles.add(css);
          if (adjustment) expect(css).not.toBe(originalCss.get(design));
          else originalCss.set(design, css);
          expect(css).toContain(accent);
          expect(css).toContain(tint);
          if (design === "Print")
            expect(css).toContain(printDesign(kind === "app", accent, tint).trim());
          if (design === "Studio")
            expect(css).toContain(studioDesign(kind === "app", accent, tint).trim());
          expect(doc.title).toBe(input.title);
          expect(doc.querySelector("main > h1")?.textContent).toBe(input.title);
          expect(doc.querySelector("main > p")?.textContent).toBe(input.summary);
          expect(doc.querySelector("[data-owner-content]")).toBeNull();
          expect(doc.scripts).toHaveLength(1);
          expect(doc.scripts[0]?.textContent).toBe(classic.scripts[0]?.textContent);
          expect(doc.scripts[0]?.textContent).not.toContain("data-owner-content");
          if (kind === "app") {
            const boxes = [...doc.querySelectorAll<HTMLInputElement>('li input[type="checkbox"]')];
            expect(boxes.map((box) => box.labels?.[0]?.textContent)).toEqual(
              input.entries.split("\n"),
            );
            expect(doc.querySelector<HTMLInputElement>("#item")?.labels?.[0]?.textContent).toBe(
              "New item",
            );
            expect(doc.querySelector("form button")?.textContent).toBe("Add");
            expect(doc.querySelector("output")?.getAttribute("aria-live")).toBe("polite");
            expect(doc.querySelector("progress")?.getAttribute("aria-label")).toBe(
              "Checklist progress",
            );
            const form = doc.querySelector("form")!;
            const list = doc.querySelector("ul")!;
            const precedesList = Boolean(
              form.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING,
            );
            expect(precedesList).toBe(Boolean(adjustment?.formFirst));
          } else {
            const rows = [...doc.querySelectorAll("#details details")];
            expect(
              rows.map((row) => [
                row.querySelector("summary")?.textContent,
                row.querySelector("p")?.textContent,
              ]),
            ).toEqual([
              ["Doors", "Open at noon."],
              ["Posters", "Take one home."],
            ]);
            expect(rows.map((row) => row.hasAttribute("open"))).toEqual([true, false]);
            expect([...doc.querySelectorAll("main a")].map((a) => a.getAttribute("href"))).toEqual([
              "#details",
              "#top",
            ]);
            expect(doc.getElementById("details")?.getAttribute("tabindex")).toBe("-1");
          }
        }
        expect(styles.size).toBe(designs.length);
      }
    },
  );
});

describe("starter designs in tab storage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it.each(kinds)("restores an old %s draft as Classic without changing its contents", (kind) => {
    const old = draft(kind);
    sessionStorage.setItem("focus.personal.starter." + kind, JSON.stringify(old));
    const restored = loadStarter(kind);
    expect(restored).toMatchObject(old);
    expect(designOf(restored)).toBe("Classic");
    expect(buildStarter(kind, restored)).toBe(buildStarter(kind, { ...old, design: "Classic" }));
  });

  it.each(["Unknown design", "constructor", { name: "Studio" }])(
    "discards an unrecognized stored design %j",
    (design) => {
      const original = draft("website");
      sessionStorage.setItem(
        "focus.personal.starter.website",
        JSON.stringify({ ...original, design }),
      );
      const restored = loadStarter("website");
      expect(restored).toMatchObject(original);
      expect(restored.design ?? "Classic").toBe("Classic");
      expect(buildStarter("website", restored)).toBe(
        buildStarter("website", { ...original, design: "Classic" }),
      );
    },
  );

  it("retains each design in its own starter after saving and loading", () => {
    for (const design of designs) {
      const app = { ...draft("app"), design };
      const website: Starter = {
        ...draft("website"),
        design: design === "Print" ? "Studio" : "Print",
      };
      expect(saveStarter("app", app)).toBe(true);
      expect(saveStarter("website", website)).toBe(true);
      expect(loadStarter("app")).toEqual(app);
      expect(loadStarter("website")).toEqual(website);
    }
  });

  it("reports a failed save and retains the previous draft", () => {
    const first = { ...draft("app"), design: "Studio" as const };
    expect(saveStarter("app", first)).toBe(true);
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage quota exceeded", "QuotaExceededError");
    });
    expect(saveStarter("app", { ...first, design: "Print" })).toBe(false);
    expect(loadStarter("app")).toEqual(first);
  });
});

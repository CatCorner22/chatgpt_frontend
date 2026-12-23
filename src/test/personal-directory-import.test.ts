import { afterEach, expect, it, vi } from "vitest";
import { parseRows, entryLimit } from "../../personal-workbench/directory-import";
import { saveAppKind, loadAppKind } from "../../personal-workbench/walk";

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

it("previews a spreadsheet with an optional header, commas, and blank categories", () => {
  const result = parseRows(
    "\uFEFFName\tCategory\tDetails\r\nA, B\t\t8 am | Free\r\nCafé\tTours\tNoon\r\n",
  );
  expect(result).toEqual({
    header: true,
    entries: "A, B | Uncategorized | 8 am | Free\nCafé | Tours | Noon",
    rows: [
      { name: "A, B", category: "", details: "8 am | Free" },
      { name: "Café", category: "Tours", details: "Noon" },
    ],
  });
});

it("handles CSV quoting and escaped double quotes without interpreting markup", () => {
  expect(parseRows('"Arts, crafts","A ""win""","a, b"\n<script>,Arts')).toMatchObject({
    header: false,
    entries: 'Arts, crafts | A "win" | a, b\n<script> | Arts',
  });
});

it.each([
  ["Name,Category", "at least one"],
  ["OK,Tours\n\nbad", "Row 3"],
  ["Name,Category,Details\n,Talks,Tonight", "Row 2"],
  ['"A\nB",C', "quotation"],
  ['"A" B,C', "quotation"],
  ["A,B,C,D", "optional details"],
  ["A|B,C", "separator"],
  ["A,B|C", "separator"],
  ["A,B\0", "null"],
  ["a".repeat(16001), "too large"],
])("rejects a non-round-tripping paste (case %#)", (input, issue) => {
  expect(parseRows(input)).toEqual({ error: expect.stringContaining(issue) });
});

it("keeps tabs inside quoted CSV cells", () => {
  expect(parseRows('Print,Art,"One\tTwo"')).toMatchObject({ entries: "Print | Art | One\tTwo" });
});

it("checks the formatted size and never truncates a row", () => {
  expect(parseRows("a".repeat(entryLimit - 4) + ",b")).toHaveProperty("entries");
  expect(parseRows("a".repeat(entryLimit - 3) + ",b")).toEqual({
    error: expect.stringContaining("4001"),
  });
});

it("restores the chosen app and falls back to checklist for legacy or unavailable storage", () => {
  expect(loadAppKind()).toBe("app");
  expect(saveAppKind("directory")).toBe(true);
  expect(loadAppKind()).toBe("directory");
  sessionStorage.setItem("focus.personal.app-kind.v1", "other");
  expect(loadAppKind()).toBe("app");
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("blocked");
  });
  expect(saveAppKind("directory")).toBe(false);
  expect(loadAppKind()).toBe("app");
});

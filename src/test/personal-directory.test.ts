import { fireEvent, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { buildStarter, designs, examples, type Starter } from "../../personal-workbench/starter";

function parse(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

function program(doc: Document) {
  expect(doc.scripts).toHaveLength(1);
  const script = doc.scripts[0]!;
  expect(script.hasAttribute("src")).toBe(false);
  expect(script.textContent?.trim()).toBeTruthy();
  return script.textContent;
}

const exampleProgram = program(parse(buildStarter("directory", examples.directory)));

function openDirectory(patch: Partial<Starter> = {}) {
  const html = buildStarter("directory", { ...examples.directory, ...patch });
  expect(program(parse(html))).toBe(exampleProgram);
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const doc = frame.contentDocument!;
  doc.open();
  // jsdom cannot parse the generated theme's modern CSS. The browser suite
  // checks the complete file at multiple sizes, including the hidden rows.
  doc.write(html.replace(/<style>[\s\S]*?<\/style>/, ""));
  doc.close();
  const ui = within(within(doc.body).getByRole("region", { name: "Directory" }));
  return {
    search: ui.getByRole("searchbox", { name: "Search entries" }),
    category: ui.getByRole("combobox", { name: "Category" }) as HTMLSelectElement,
    order: ui.getByRole("combobox", { name: "Sort by" }),
    clear: ui.getByRole("button", { name: "Clear filters" }),
    count: ui.getByRole("status"),
    empty: doc.getElementById("empty")!,
    rows: () => ui.queryAllByRole("listitem"),
  };
}

afterEach(() => document.querySelectorAll("iframe").forEach((frame) => frame.remove()));

it.each(designs)(
  "opens the full default directory and can find an entry with the %s design",
  (design) => {
    const { search, category, order, count, rows } = openDirectory({ design });
    const names = examples.directory.entries.split("\n").map((line) => line.split("|")[0]!.trim());
    expect(rows().map((row) => within(row).getByRole("heading", { level: 2 }).textContent)).toEqual(
      names,
    );
    expect(category).toHaveValue("");
    expect(order).toHaveValue("default");
    expect(count.textContent).toBe(`${names.length} of ${names.length} entries`);
    expect(count).toHaveAttribute("aria-live", "polite");
    fireEvent.input(search, { target: { value: names[0] } });
    expect(rows()).toHaveLength(1);
    expect(within(rows()[0]!).getByRole("heading").textContent).toBe(names[0]);
    expect(count.textContent).toBe(`1 of ${names.length} entries`);
  },
);

it("preserves owner markup-looking text literally in every field and emits only the fixed inline program", () => {
  const title = 'Prints </title><mark data-owner-note="title">first</mark>';
  const summary = 'About </p><mark data-owner-note="summary">our "A&B" collection</mark>';
  const name = '</h2><mark data-owner-note="name">R&D</mark>';
  const category = 'Paper "A&B" <mark data-owner-note="category">edition</mark>';
  const description = '</script><mark data-owner-note="description">日本語</mark> | second panel';
  for (const design of designs) {
    const html = buildStarter("directory", {
      ...examples.directory,
      design,
      title,
      summary,
      entries: [name, category, description].join(" | "),
    });
    const doc = parse(html);
    expect(doc.title).toBe(title);
    expect(doc.querySelector("main h1")?.textContent).toBe(title);
    expect(doc.querySelector("main > p")?.textContent).toBe(summary);
    const row = doc.querySelector("#results li")!;
    expect(row.querySelector("h2")?.textContent).toBe(name);
    expect(row.querySelector(".category")?.textContent).toBe(category);
    expect(row.querySelector("p")?.textContent).toBe(description);
    const option = doc.querySelectorAll<HTMLOptionElement>("#category option")[1]!;
    expect(option.textContent).toBe(category);
    expect(option.value).toBe(category);
    expect(doc.querySelector("[data-owner-note]")).toBeNull();
    expect(program(doc)).toBe(exampleProgram);
    expect(doc.querySelector("output")?.textContent).toBe("1 of 1 entry");
  }
});

it("combines a category with every search term and recovers from no results", () => {
  const entries = [
    "Café Río | Excursión | Sendero al norte",
    "Casa del Río | Books | Guía al norte",
    "Sendero | excursion | Región sur",
    "京都の川 | 地域 | 鉄道と散歩",
    "C++ [Maps] | Tools | O’Neil & Sons",
    "C [Maps] | Tools | Ordinary",
  ].join("\n");
  const { search, category, order, clear, count, empty, rows } = openDirectory({ entries });
  const names = () => rows().map((row) => within(row).getByRole("heading").textContent);
  const find = (value: string) => fireEvent.input(search, { target: { value } });
  expect(Array.from(category.options, (option) => option.value)).toEqual([
    "",
    "Excursión",
    "Books",
    "地域",
    "Tools",
  ]);
  find(" NORTE   rio ");
  expect(names()).toEqual(["Café Río", "Casa del Río"]);
  fireEvent.change(category, { target: { value: "Excursión" } });
  expect(names()).toEqual(["Café Río"]);
  find("sur");
  expect(names()).toEqual(["Sendero"]);
  fireEvent.change(order, { target: { value: "reverse" } });
  find("guía");
  expect(names()).toEqual([]);
  expect(count.textContent).toBe("0 of 6 entries");
  expect(empty).not.toHaveAttribute("hidden");
  clear.focus();
  fireEvent.click(clear);
  expect(search.ownerDocument.activeElement).toBe(search);
  expect(search).toHaveValue("");
  expect(category).toHaveValue("");
  expect(order).toHaveValue("default");
  expect(count.textContent).toBe("6 of 6 entries");
  expect(empty).toHaveAttribute("hidden");
  expect(names()).toEqual([
    "Café Río",
    "Casa del Río",
    "Sendero",
    "京都の川",
    "C++ [Maps]",
    "C [Maps]",
  ]);
  find("散歩 京都");
  expect(names()).toEqual(["京都の川"]);
  find("c++ [maps]");
  expect(names()).toEqual(["C++ [Maps]"]);
});

it("keeps distinct Japanese categories while matching accented Latin letters", () => {
  const { category, search, rows } = openDirectory({ entries: "Café | は\nCoffee | ば" });
  expect(category.options).toHaveLength(3);
  fireEvent.change(category, { target: { value: "ば" } });
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toHaveTextContent("Coffee");
  fireEvent.change(category, { target: { value: "" } });
  fireEvent.input(search, { target: { value: "cafe" } });
  expect(rows()[0]).toHaveTextContent("Café");
});

it("sorts duplicate names stably in both directions and restores the owner's order", () => {
  const entries = [
    "Zebra | Guides | First zebra",
    "Aster | Arts | Aster",
    "Zebra | Arts | Second zebra",
    "Juniper | Guides | Juniper",
  ].join("\n");
  const { order, rows } = openDirectory({ entries });
  const descriptions = () => rows().map((row) => row.querySelector("p")?.textContent);
  const original = ["First zebra", "Aster", "Second zebra", "Juniper"];
  expect(descriptions()).toEqual(original);
  fireEvent.change(order, { target: { value: "name" } });
  expect(descriptions()).toEqual(["Aster", "Juniper", "First zebra", "Second zebra"]);
  fireEvent.change(order, { target: { value: "reverse" } });
  expect(descriptions()).toEqual(["First zebra", "Second zebra", "Juniper", "Aster"]);
  fireEvent.change(order, { target: { value: "default" } });
  expect(descriptions()).toEqual(original);
});

it("retains bare names, missing fields and later separators while skipping blank lines", () => {
  const { rows } = openDirectory({
    entries: "  Bare name  \n\n  Wind  |  |  first | second  \n | local note\n Atlas | Maps ",
  });
  expect(
    rows().map((row) => [
      row.querySelector("h2")?.textContent,
      row.querySelector(".category")?.textContent,
      row.querySelector("p")?.textContent,
    ]),
  ).toEqual([
    ["Bare name", "Uncategorized", undefined],
    ["Wind", "Uncategorized", "first | second"],
    ["| local note", "Uncategorized", undefined],
    ["Atlas", "Maps", undefined],
  ]);
});

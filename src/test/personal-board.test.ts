import { afterEach, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import { board, readTask } from "../../personal-workbench/board";
import { boardStyle } from "../../personal-workbench/board-style";
import { buildStarter, designs, examples } from "../../personal-workbench/starter";

afterEach(() => document.querySelectorAll("iframe").forEach((frame) => frame.remove()));

it("normalizes legacy line endings before a board can export its task data", () => {
  const page = buildStarter("board", { ...examples.board, entries: "One\rTwo | Done\r\nThree" });
  const doc = new DOMParser().parseFromString(page, "text/html");
  expect(Array.from(doc.querySelectorAll(".task-title"), (e) => e.textContent)).toEqual([
    "One",
    "Three",
    "Two",
  ]);
  expect(doc.querySelector("#done .task-title")?.textContent).toBe("Two");
});

function openBoard(lines: string[]) {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const w = frame.contentWindow!;
  Object.assign(w, { TextDecoder });
  const doc = frame.contentDocument!;
  doc.open();
  doc.write("<!doctype html><body>" + board(lines) + "</body>");
  doc.close();
  const find = (id: string) => doc.getElementById(id)!;
  const items = (id: string) =>
    Array.from(find(id).querySelectorAll(".task-title"), (el) => el.textContent);
  const click = (id: string) => find(id).click();
  const status = (id: string) => find(id).querySelector("select")!;
  const add = (name: string) => {
    fireEvent.input(find("task"), { target: { value: name } });
    click("add-task");
  };
  const importFile = async (data: unknown) => {
    const file = find("board-file") as HTMLInputElement;
    Object.defineProperty(file, "files", { configurable: true, value: [data] });
    await file.onchange!.call(file, { target: file } as unknown as Event);
  };
  const load = async (value: unknown) => {
    const data = new TextEncoder().encode(JSON.stringify(value));
    await importFile({ size: data.byteLength, arrayBuffer: async () => data.buffer });
  };
  return { doc, find, items, click, status, add, load, importFile };
}

it("treats only a recognized final status as metadata", () => {
  expect(readTask(" Read | notes | dOnE ")).toEqual({ title: "Read | notes", status: "Done" });
  expect(readTask("A | b")).toEqual({ title: "A | b", status: "To do" });
  expect(readTask(" | Doing")).toEqual({ title: "| Doing", status: "To do" });
  expect(readTask(" Pack ")).toEqual({ title: "Pack", status: "To do" });
});

it.each(designs)("generates a fixed program with literal owner text for %s", (design) => {
  const name = 'A & "B" </span></li></script><mark id="test">東京</mark>';
  const html = buildStarter("board", {
    ...examples.board,
    design,
    entries: name + " | Doing\nEnd | done",
  });
  const doc = new DOMParser().parseFromString(html, "text/html");
  expect(doc.scripts).toHaveLength(1);
  expect(doc.scripts[0]!.textContent).toBe(
    new DOMParser().parseFromString(board(["abc"]), "text/html").scripts[0]!.textContent,
  );
  expect(doc.querySelector("#doing .task-title")?.textContent).toBe(name);
  expect(doc.querySelector("#done .task-title")?.textContent).toBe("End");
  expect(doc.getElementById("test")).toBeNull();
  expect(boardStyle(design, "not-a-color", "</style>")).not.toContain("</style>");
});

it("adds, moves, and undoes duplicate titles by stable ID with exact progress", () => {
  const { find, items, add, status, click, doc } = openBoard([
    "Pack",
    "Pack | Doing",
    "Leave | Done",
  ]);
  expect(find("board-count").textContent).toBe("1 of 3 done");
  add("   ");
  expect((find("task") as HTMLInputElement).validity.customError).toBe(true);
  expect(find("undo-task")).toBeDisabled();
  add(" Pack ");
  expect(items("todo")).toEqual(["Pack", "Pack"]);
  const id = find("todo").firstElementChild!.getAttribute("data-task");
  fireEvent.change(status("todo"), { target: { value: "Done" } });
  expect(find("done").lastElementChild!.getAttribute("data-task")).toBe(id);
  expect(items("done")).toEqual(["Leave", "Pack"]);
  expect(find("board-count").textContent).toBe("2 of 4 done");
  expect(doc.querySelector("progress")!.value).toBe(2);
  click("undo-task");
  expect(find("todo").firstElementChild!.getAttribute("data-task")).toBe(id);
  expect(items("done")).toEqual(["Leave"]);
  click("undo-task");
  expect(items("todo")).toEqual(["Pack"]);
  expect(find("board-count").textContent).toBe("1 of 3 done");
  expect(find("undo-task")).toBeDisabled();
  expect(find("board-transfer")).toHaveAttribute("hidden");
});

it("keeps status on rename and restores a deleted card in its original position", () => {
  const { find, items, click, doc } = openBoard(["First | Doing", "Second | Doing"]);
  const dialog = find("task-dialog") as HTMLDialogElement;
  // jsdom has no native modal implementation. Browser checks exercise focus and Escape.
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
  };
  const edit = () => find("doing").querySelector("button")!.click();
  edit();
  fireEvent.input(find("rename"), { target: { value: "   " } });
  click("edit-save");
  expect(dialog.open).toBe(true);
  expect((find("rename") as HTMLInputElement).validity.customError).toBe(true);
  fireEvent.input(find("rename"), { target: { value: "<em>Amended</em>" } });
  click("edit-save");
  expect(dialog.open).toBe(false);
  expect(items("doing")).toEqual(["<em>Amended</em>", "Second"]);
  expect(doc.querySelector("em")).toBeNull();
  expect(find("doing").querySelector("select")).toHaveAccessibleName("Status for <em>Amended</em>");
  edit();
  click("edit-delete");
  expect(items("doing")).toEqual(["Second"]);
  click("undo-task");
  expect(items("doing")).toEqual(["<em>Amended</em>", "Second"]);
  click("undo-task");
  expect(items("doing")).toEqual(["First", "Second"]);
});

it("previews portable data, allows cancel, restores literal text, and reverses replacement", async () => {
  const { find, items, load, click, doc } = openBoard(["Keep"]);
  const next = {
    format: "focus-board",
    version: 1,
    tasks: [{ title: "<mark>Do</mark>", status: "Doing" }],
  };
  await load(next);
  expect(items("todo")).toEqual(["Keep"]);
  expect(find("board-replace").hidden).toBe(false);
  click("replace-no");
  click("replace-yes");
  expect(items("todo")).toEqual(["Keep"]);
  await load(next);
  click("replace-yes");
  expect(items("todo")).toEqual([]);
  expect(items("doing")).toEqual(["<mark>Do</mark>"]);
  expect(doc.querySelector("mark")).toBeNull();
  click("undo-task");
  expect(items("todo")).toEqual(["Keep"]);
  await load({ ...next, tasks: [] });
  click("replace-yes");
  expect(find("board-count").textContent).toBe("0 of 0 done");
  expect(doc.querySelector("progress")!.max).toBe(1);
});

it("rejects invalid status, unexpected fields, oversized files and malformed text", async () => {
  const { find, items, load, importFile } = openBoard(["Keep"]);
  const valid = { format: "focus-board", version: 1, tasks: [{ title: "A", status: "To do" }] };
  for (const raw of [
    { ...valid, version: 2 },
    { ...valid, extra: "no" },
    { ...valid, tasks: [{ title: "A", status: "Unknown" }] },
    { ...valid, tasks: [{ title: "\t", status: "Done" }] },
    { ...valid, tasks: [{ title: "A", status: "Done", id: 2 }] },
    { ...valid, tasks: Array(24).fill({ title: "a".repeat(4000), status: "Doing" }) },
    { ...valid, tasks: Array(2501).fill(valid.tasks[0]) },
  ]) {
    await load(raw);
    expect(find("board-message").textContent).toMatch(/Could not read/);
    expect(find("board-replace").hidden).toBe(true);
  }
  await importFile({ size: 1000001 });
  await importFile({ size: 2, arrayBuffer: async () => new Uint8Array([0xff, 0xff]).buffer });
  expect(items("todo")).toEqual(["Keep"]);
  expect(find("undo-task")).toBeDisabled();
});

it("does not replace newer work after an asynchronous file read or pending confirmation", async () => {
  const { find, items, add, click, load, importFile } = openBoard(["Keep"]);
  const empty = { format: "focus-board", version: 1, tasks: [] };
  let finish!: (bytes: Uint8Array) => void;
  const pending = importFile({
    size: 80,
    arrayBuffer: () =>
      new Promise<Uint8Array>((resolve) => {
        finish = resolve;
      }),
  });
  add("First");
  finish(new TextEncoder().encode(JSON.stringify(empty)));
  await pending;
  expect(find("board-replace").hidden).toBe(true);
  await load(empty);
  add("Second");
  click("replace-yes");
  expect(items("todo")).toEqual(["Keep", "First", "Second"]);
});

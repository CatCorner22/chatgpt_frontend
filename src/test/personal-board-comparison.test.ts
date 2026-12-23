import { describe, expect, it, vi } from "vitest";
import { buildStarter, examples } from "../../personal-workbench/starter";
import probe from "../../personal-workbench/starter-probe.js?raw";
import { actions, blankPreferences, comparisonText } from "../../personal-workbench/design-review";
import type { Reading } from "../../personal-workbench/starter-check";

// Exercise the same generated controls and probe as Preview. jsdom supplies
// events and form semantics. Actual geometry belongs to the browser tests.
async function runBoard(breakUndo: boolean) {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const doc = frame.contentDocument!;
  const run = "board-comparison-test";
  const received = vi.fn<(reading: Reading) => void>();
  const message = (event: MessageEvent) => {
    if (event.data?.run === run) received(event.data);
  };
  window.addEventListener("message", message);
  try {
    const html = buildStarter("board", {
      ...examples.board,
      entries: "Check the preview task | Done\nPrivate plan | Doing",
    });
    doc.open();
    doc.write(
      html
        .replace(/<style>[\s\S]*?<\/style>/, "")
        .replace("</body>", () => `<script data-run="${run}">${probe}</script></body>`),
    );
    doc.close();
    for (const element of doc.querySelectorAll("h1, #add-task, li[data-task]")) {
      const rect = element.getBoundingClientRect();
      element.getBoundingClientRect = () => ({ ...rect, top: 10, height: 40, bottom: 50 });
    }
    // Use the element prototype of this disposable frame, never the host.
    doc.defaultView!.HTMLElement.prototype.checkVisibility = () => true;
    if (breakUndo)
      doc
        .querySelector("#undo-task")!
        .addEventListener("click", (e) => e.stopImmediatePropagation(), true);
    await vi.waitFor(() => expect(received).toHaveBeenCalled());
    const reading = received.mock.calls[0]![0];
    expect(reading.actionBottom).toBe(50);
    return reading;
  } finally {
    window.removeEventListener("message", message);
    frame.remove();
  }
}

describe("task board comparisons", () => {
  it("moves the newly added card despite matching titles and keeps content local", async () => {
    const reading = await runBoard(false);
    expect(reading.taskPassed).toBe(true);
    expect(JSON.stringify(reading)).not.toMatch(/Private plan|Check the preview task/);
  });

  it("rejects a broken undo even if moving the new task to Done worked", async () => {
    expect((await runBoard(true)).taskPassed).toBe(false);
  });

  it("describes the correct board controls, screen gap, and independent live task", () => {
    const short: Reading = {
      width: 600,
      height: 360,
      entryTop: 401,
      actionBottom: 365,
      overflow: 0,
      taskPassed: true,
      titleHeight: 60,
    };
    const note = comparisonText(
      "board",
      [
        { design: "Classic", progress: 1, report: { original: [short] } },
        { design: "Studio", progress: 2, report: { original: [{ ...short, actionBottom: 330 }] } },
      ],
      blankPreferences(),
    );
    expect(note).toContain("Task board");
    expect(note).toContain("Scroll 5 px for the full Add task button");
    expect(note).toContain("First step observed");
    expect(note).toContain(actions.board[2]);
    expect(note).not.toMatch(/New item checked|Returned from Details/);
  });
});

// Keep all author text in HTML text nodes. The fixed script only accepts task
// names and known status values from portable, versioned data files.
const lanes = [
  ["todo", "To do"],
  ["doing", "Doing"],
  ["done", "Done"],
] as const;

export function readTask(line: string) {
  const text = line.trim();
  const divider = text.lastIndexOf("|");
  if (divider > 0) {
    const status = text
      .slice(divider + 1)
      .trim()
      .toLowerCase();
    const lane = lanes.find(([, name]) => status === name.toLowerCase());
    if (lane) return { title: text.slice(0, divider).trim(), status: lane[1] };
  }
  return { title: text, status: "To do" };
}

function escapeText(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function board(lines: string[]): string {
  const tasks = lines.map(readTask).filter((task) => task.title);
  const columns = lanes.map(([id, name]) => {
    const rows = tasks
      .filter((t) => t.status === name)
      .map((task) => '<li><span class="task-title">' + escapeText(task.title) + "</span></li>");
    return `<div class="lane">
      <h2 id="${id}-heading">${name}<span>${rows.length}</span></h2>
      <ul id="${id}" aria-labelledby="${id}-heading">${rows.join("")}</ul>
      <p class="lane-empty">No tasks here</p>
    </div>`;
  });
  return `<section id="board" aria-label="Task board">
    <form id="new-task" autocomplete="off">
      <label for="task">New task</label>
      <div class="row"><input id="task" type="text" maxlength="200" required><button id="add-task">Add task</button></div>
    </form>
    <div class="board-tools">
      <output id="board-count" aria-live="polite"></output>
      <progress aria-label="Board progress"></progress>
      <button id="undo-task" type="button" disabled>Undo</button>
    </div>
    <div class="board-lanes">${columns.join("")}</div>
    <div id="board-transfer" hidden>
      <button type="button" id="board-save">Download board data</button>
      <button type="button" id="board-load">Restore board data</button>
      <input type="file" id="board-file" aria-label="Board data" accept=".json,application/json" hidden>
    </div>
    <small id="board-hint">Download HTML and open it to save or restore board data.</small>
    <div id="board-replace" hidden>
      <p id="replace-note"></p>
      <button type="button" id="replace-yes">Replace board</button>
      <button type="button" id="replace-no">Cancel</button>
    </div>
    <p role="status" id="board-message"></p>
    <dialog id="task-dialog" aria-labelledby="edit-heading">
      <form id="edit-task" autocomplete="off">
        <h2 id="edit-heading">Edit task</h2>
        <label for="rename">Task name</label>
        <input type="text" id="rename" required maxlength="4000">
        <div class="row">
          <button type="submit" id="edit-save">Save changes</button>
          <button type="button" id="edit-cancel">Cancel</button>
          <button type="button" id="edit-delete">Delete</button>
        </div>
      </form>
    </dialog>
  </section><script>${boardScript}</script>`;
}

const boardScript = String.raw`
(() => {
  const root = document.currentScript.previousElementSibling;
  const $ = id => root.querySelector("#" + id);
  const names = ["To do", "Doing", "Done"];
  const lists = [$("todo"), $("doing"), $("done")];
  const input = $("task"), rename = $("rename"), dialog = $("task-dialog");
  const message = text => { $("board-message").textContent = text; };
  const undo = [];
  let id = 0, generation = 0, pending = null, editing;
  const maxCount = 2500, maxText = 90000;
  const make = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  const focus = el => {
    if (window === window.top || document.hasFocus()) el.focus();
  };
  function snapshot() {
    return lists.flatMap((list, column) => Array.from(list.children, li => ({
      id: li.dataset.task, status: names[column], title: li.querySelector(".task-title").textContent
    })));
  }
  const length = tasks => tasks.reduce((sum, t) => sum + t.title.length, 0);
  function discardImport() {
    generation++;
    pending = null;
    $("board-replace").hidden = true;
  }
  function remember() {
    discardImport();
    undo.push(snapshot());
    if (undo.length > 24) undo.shift();
  }
  function refresh(note) {
    const total = lists.reduce((n, list) => n + list.childElementCount, 0);
    const done = lists[2].childElementCount;
    for (const list of lists) list.previousElementSibling.querySelector("span").textContent = list.childElementCount;
    $("board-count").textContent = done + " of " + total + " done";
    const bar = root.querySelector("progress");
    bar.max = Math.max(1, total);
    bar.value = done;
    $("undo-task").disabled = !undo.length;
    message(note);
  }
  function label(li) {
    const name = li.querySelector(".task-title").textContent;
    li.querySelector("select").setAttribute("aria-label", "Status for " + name);
    li.querySelector("button").setAttribute("aria-label", "Edit " + name);
  }
  function card(title, status, key = String(++id)) {
    const li = document.createElement("li");
    li.dataset.task = key;
    const text = make("span", title);
    text.className = "task-title";
    const select = document.createElement("select");
    select.className = "task-status";
    for (const name of names) select.append(make("option", name));
    select.value = status;
    select.addEventListener("change", () => {
      const target = lists[names.indexOf(select.value)];
      if (!target || target === li.parentElement) return;
      remember();
      target.append(li);
      refresh("Moved to " + select.value + ".");
      focus(select);
    });
    const edit = make("button", "Edit");
    edit.type = "button";
    edit.addEventListener("click", () => {
      editing = li;
      rename.value = text.textContent;
      rename.setCustomValidity("");
      dialog.showModal();
      rename.select();
    });
    li.append(text, select, edit);
    label(li);
    return li;
  }
  function draw(tasks) {
    for (const list of lists) list.replaceChildren();
    for (const task of tasks) lists[names.indexOf(task.status)].append(card(task.title, task.status, task.id));
  }
  function valid(field, warning) {
    field.setCustomValidity(warning);
    if (warning && document.hasFocus()) field.reportValidity();
    return !warning;
  }
  for (const field of [input, rename]) field.addEventListener("input", () => field.setCustomValidity(""));
  $("new-task").addEventListener("submit", e => {
    e.preventDefault();
    const title = input.value.trim(), tasks = snapshot();
    const full = tasks.length >= maxCount || length(tasks) + title.length > maxText;
    if (!valid(input, !title ? "Enter a task." : full ? "Remove a task or shorten your list first." : "")) return;
    remember();
    lists[0].append(card(title, names[0]));
    input.value = "";
    refresh("Added to To do.");
    focus(input);
  });
  $("edit-cancel").onclick = () => dialog.close();
  $("edit-task").onsubmit = e => {
    e.preventDefault();
    const title = rename.value.trim(), text = editing.querySelector(".task-title");
    const full = length(snapshot()) + title.length - text.textContent.length > maxText;
    if (!valid(rename, !title ? "Enter a task." : full ? "Use a shorter task name." : "")) return;
    if (text.textContent !== title) {
      remember();
      text.textContent = title;
      label(editing);
      refresh("Task updated.");
    }
    dialog.close();
    focus(editing.querySelector("button"));
  };
  $("edit-delete").onclick = () => {
    remember();
    const next = editing.nextElementSibling || editing.previousElementSibling;
    dialog.close();
    editing.remove();
    refresh("Task deleted. Use Undo to restore it.");
    focus(next ? next.querySelector("button") : $("undo-task"));
  };
  $("undo-task").onclick = () => {
    if (!undo.length) return;
    discardImport();
    draw(undo.pop());
    refresh("Last change undone.");
    focus(undo.length ? $("undo-task") : input);
  };
  if (window === window.top) {
    $("board-transfer").hidden = false;
    $("board-hint").textContent = "Save board data before closing. Reloading starts with the original tasks.";
  }
  $("board-save").onclick = () => {
    const tasks = snapshot().map(({title,status}) => ({title,status}));
    const data = JSON.stringify({format:"focus-board",version:1,tasks});
    const url = URL.createObjectURL(new Blob([data], {type:"application/json"}));
    const link = document.createElement("a");
    link.download = "tasks.focus-board.json";
    link.href = url;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  $("board-load").onclick = () => $("board-file").click();
  const fields = (v, keys) => v && typeof v === "object" && !Array.isArray(v) &&
    Object.keys(v).length === keys.length && keys.every(key => Object.hasOwn(v, key));
  $("board-file").onchange = async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    discardImport();
    const ticket = generation;
    try {
      if (file.size > 1000000) throw Error();
      const raw = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(await file.arrayBuffer()));
      if (ticket !== generation) return;
      if (!fields(raw, ["format","version","tasks"]) || raw.format !== "focus-board" || raw.version !== 1 ||
          !Array.isArray(raw.tasks) || raw.tasks.length > maxCount ||
          raw.tasks.some(t => !fields(t, ["title","status"]) || typeof t.title !== "string" ||
            !t.title.trim() || t.title.length > 4000 || /[\r\n\0]/.test(t.title) || !names.includes(t.status)) ||
          length(raw.tasks) > maxText) throw Error();
      pending = raw.tasks;
      const count = pending.length;
      $("replace-note").textContent = "Replace all current tasks with " + count +
        (count === 1 ? " task" : " tasks") + " from this file? You can undo this change.";
      $("board-replace").hidden = false;
      message("Board data ready.");
      focus($("replace-no"));
    } catch {
      if (ticket === generation) message("Could not read those tasks. Choose a valid Focus board data file.");
    }
  };
  $("replace-no").onclick = () => {
    discardImport();
    message("Current tasks kept.");
    focus($("board-load"));
  };
  $("replace-yes").onclick = () => {
    if (!pending) return;
    const replacement = pending;
    remember();
    draw(replacement);
    refresh("Board restored. Use Undo to return to the previous tasks.");
    focus(input);
  };
  for (const [index, list] of lists.entries()) {
    for (const li of Array.from(list.children)) li.replaceWith(card(li.textContent, names[index]));
  }
  refresh("");
})();
`;

(() => {
  const result = {
    run: document.currentScript.dataset.run,
    width: 0,
    height: 0,
    overflow: 0,
    actionBottom: 0,
    entryTop: 0,
    titleHeight: 0,
    taskPassed: false,
  };

  function checkChecklist(form, add) {
    const input = form.querySelector("#item");
    const list = document.querySelector("ul");
    const progress = document.querySelector("progress");
    const output = document.querySelector("output");
    const initialCount = list.children.length;
    const initialDone = list.querySelectorAll("input:checked").length;

    function type(value) {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    type("   ");
    add.click();
    if (!input.validity.customError || list.children.length !== initialCount) return false;

    const task = "Check the preview task";
    type(task);
    if (!input.validity.valid) return false;
    add.click();
    if (list.children.length !== initialCount + 1 || input.value !== "") return false;

    const checkbox = list.lastElementChild.querySelector('input[type="checkbox"]');
    const label = checkbox?.labels[0];
    if (!label || label.textContent.trim() !== task || checkbox.checked) return false;
    checkbox.click();
    const total = initialCount + 1;
    const done = initialDone + 1;
    return (
      checkbox.checked &&
      progress.max === total &&
      progress.value === done &&
      output.textContent.trim() === done + " of " + total + " complete"
    );
  }

  function checkBoard(board, add) {
    const input = board.querySelector("#task");
    const undo = board.querySelector("#undo-task");
    const progress = board.querySelector("progress");
    const counter = board.querySelector("#board-count");
    const rows = () => [...board.querySelectorAll("li[data-task]")];
    const cards = rows();
    const initial = new Map(cards.map((r) => [r.dataset.task, r.parentElement.id]));
    const done = cards.filter((r) => r.parentElement.id === "done").length;
    const total = cards.length + 1;
    if (
      !cards.length ||
      initial.size !== cards.length ||
      !input.checkVisibility() ||
      !add.checkVisibility() ||
      add.disabled ||
      input.disabled
    )
      return false;

    function submit(text) {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      add.click();
    }
    submit("   ");
    if (!input.validity.customError || rows().length !== cards.length) return false;
    const title = "Check the preview task";
    submit(title);
    const id = board.querySelector("#todo").lastElementChild?.dataset.task;
    if (!id || initial.has(id) || input.value !== "") return false;

    // Check the same card after every move. Existing cards must keep their
    // status, even if their titles are identical to the task we just added.
    function matches(lane, status) {
      result.overflow = Math.max(
        result.overflow,
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      const all = rows();
      const row = all.find((card) => card.dataset.task === id);
      const control = row?.querySelector(".task-status");
      const count = done + Number(lane === "done");
      return (
        all.length === total &&
        new Set(all.map((card) => card.dataset.task)).size === total &&
        all.every(
          (card) => card === row || initial.get(card.dataset.task) === card.parentElement.id,
        ) &&
        row?.parentElement.id === lane &&
        row.querySelector(".task-title").textContent === title &&
        control.value === status &&
        control.checkVisibility() &&
        !control.disabled &&
        progress.max === total &&
        progress.value === count &&
        counter.textContent.trim() === count + " of " + total + " done"
      );
    }
    function move(status) {
      const control = rows()
        .find((card) => card.dataset.task === id)
        .querySelector(".task-status");
      control.value = status;
      control.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (!matches("todo", "To do")) return false;
    move("Doing");
    if (!matches("doing", "Doing")) return false;
    move("Done");
    if (!matches("done", "Done") || !undo.checkVisibility() || undo.disabled) return false;
    undo.click();
    return matches("doing", "Doing");
  }

  function inView(element) {
    const rect = element.getBoundingClientRect();
    return (
      element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      rect.width > 0 &&
      rect.height > 0 &&
      rect.right > 0 &&
      rect.left < innerWidth &&
      rect.bottom > 0 &&
      rect.top < innerHeight
    );
  }

  function checkWebsite(seeDetails, title) {
    const details = document.getElementById("details");
    seeDetails.click();
    if (!inView(details) || !inView(details.querySelector("h2"))) return false;
    if (
      details.getBoundingClientRect().top > 1 &&
      scrollY + innerHeight + 1 < document.documentElement.scrollHeight
    )
      return false;
    const disclosure = details.querySelector("details");
    if (disclosure) {
      const summary = disclosure.querySelector("summary");
      const answer = disclosure.querySelector("p");
      if (disclosure.open) summary.click();
      if (disclosure.open || answer.checkVisibility()) return false;
      summary.click();
      if (!disclosure.open || !answer.checkVisibility()) return false;
      summary.click();
      if (disclosure.open || answer.checkVisibility()) return false;
    }
    document.querySelector('a[href="#top"]').click();
    return scrollY === 0 && inView(title);
  }

  function checkDirectory(search) {
    const list = document.querySelector("#results");
    const items = [...list.children];
    const category = document.querySelector("#category");
    const order = document.querySelector("#order");
    const clear = document.querySelector("#reset");
    const empty = document.querySelector("#empty");
    const counter = document.querySelector("#count");
    const folded = (s) =>
      s
        .normalize("NFD")
        .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
        .normalize("NFC")
        .toLowerCase();
    const title = (row) => row.querySelector("h2").textContent;
    function change(control, value) {
      control.value = value;
      control.dispatchEvent(new Event(control === search ? "input" : "change", { bubbles: true }));
    }
    function shows(expected) {
      const visible = [...list.children].filter((row) => !row.hidden);
      const count =
        expected.length + " of " + items.length + (items.length === 1 ? " entry" : " entries");
      return (
        expected.length === visible.length &&
        visible.every((r, i) => r === expected[i]) &&
        counter.textContent === count &&
        empty.hidden === !!expected.length &&
        (!expected.length ? empty.checkVisibility() : expected[0].checkVisibility())
      );
    }
    if (
      !items.length ||
      !shows(items) ||
      [search, category, order, clear].some((el) => !el.checkVisibility() || el.disabled)
    )
      return false;
    const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
    change(order, "name");
    if (!shows(items.slice().sort((a, b) => collator.compare(title(a), title(b))))) return false;
    change(order, "default");
    const label = category.options[1].value;
    change(category, label);
    const group = items.filter(
      (row) => folded(row.querySelector(".category").textContent) === folded(label),
    );
    if (!group.length || !shows(group)) return false;
    change(search, title(group[0]));
    if (group[0].hidden || empty.checkVisibility()) return false;
    change(search, result.run);
    if (!shows([])) return false;
    result.overflow = Math.max(
      result.overflow,
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    change(order, "reverse");
    clear.click();
    return !search.value && !category.value && order.value === "default" && shows(items);
  }

  function measure() {
    try {
      const root = document.documentElement;
      result.width = innerWidth;
      result.height = innerHeight;
      const title = document.querySelector("h1");
      const form = document.querySelector("form");
      const search = document.querySelector("#find");
      const board = document.querySelector("#board");
      const action =
        board?.querySelector("#add-task") ??
        search ??
        (form ? form.querySelector("button") : document.querySelector('a[href="#details"]'));
      result.overflow = Math.max(0, root.scrollWidth - root.clientWidth);
      result.actionBottom = Math.ceil(action.getBoundingClientRect().bottom);
      const entry = document.querySelector(
        board
          ? "#board li[data-task]"
          : search
            ? "#results li"
            : form
              ? "li label"
              : "#details h2 + *",
      );
      result.entryTop = Math.ceil(entry.getBoundingClientRect().top);
      result.titleHeight = Math.ceil(title.getBoundingClientRect().height);
      // A newly attached frame can load before its first layout. The parent
      // removes this copy on cancellation or timeout, including pending timers.
      if (!result.width || !result.height || !result.titleHeight || !result.actionBottom) {
        setTimeout(measure, 25);
        return;
      }
      result.taskPassed = board
        ? checkBoard(board, action)
        : search
          ? checkDirectory(search)
          : form
            ? checkChecklist(form, action)
            : checkWebsite(action, title);
    } catch {
      result.taskPassed = false;
    }
    parent.postMessage(result, "*");
  }
  window.addEventListener("load", () => setTimeout(measure, 0), { once: true });
})();

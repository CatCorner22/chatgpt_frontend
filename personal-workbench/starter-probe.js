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

  function measure() {
    try {
      const root = document.documentElement;
      result.width = innerWidth;
      result.height = innerHeight;
      const title = document.querySelector("h1");
      const form = document.querySelector("form");
      const action = form
        ? form.querySelector("button")
        : document.querySelector('a[href="#details"]');
      result.overflow = Math.max(0, root.scrollWidth - root.clientWidth);
      result.actionBottom = Math.ceil(action.getBoundingClientRect().bottom);
      const entry = document.querySelector(form ? "li label" : "#details h2 + *");
      result.entryTop = Math.ceil(entry.getBoundingClientRect().top);
      result.titleHeight = Math.ceil(title.getBoundingClientRect().height);
      // A newly attached frame can load before its first layout. The parent
      // removes this copy on cancellation or timeout, including pending timers.
      if (!result.width || !result.height || !result.titleHeight || !result.actionBottom) {
        setTimeout(measure, 25);
        return;
      }
      result.taskPassed = form ? checkChecklist(form, action) : checkWebsite(action, title);
    } catch {
      result.taskPassed = false;
    }
    parent.postMessage(result, "*");
  }
  window.addEventListener("load", () => setTimeout(measure, 0), { once: true });
})();

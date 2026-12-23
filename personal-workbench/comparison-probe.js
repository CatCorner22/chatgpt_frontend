// Runs only inside a comparison copy. No owner text or keystrokes leave the frame.
(() => {
  const session = document.currentScript.dataset.trial;
  const signal = (step) => parent.postMessage({ session, step }, "*");
  const form = document.querySelector("form");
  const search = document.querySelector("#find");
  if (search) {
    const empty = document.querySelector("#empty");
    const rows = [...document.querySelectorAll("#results li")];
    let tried = false;
    search.addEventListener("input", (event) => {
      if (
        event.isTrusted &&
        search.value.trim() &&
        !empty.hidden &&
        rows.every((row) => row.hidden)
      ) {
        tried = true;
        signal(1);
      }
    });
    document.querySelector("#reset").addEventListener("click", (event) => {
      if (
        event.isTrusted &&
        tried &&
        !search.value &&
        empty.hidden &&
        rows.every((row) => !row.hidden) &&
        document.activeElement === search
      )
        signal(2);
    });
  } else if (form) {
    const list = document.querySelector("ul");
    const planned = list.children.length;
    // Installed after the starter's submit handler. Only count a real insertion.
    form.addEventListener("submit", (event) => {
      if (!event.isTrusted || list.children.length <= planned || form.querySelector("#item").value)
        return;
      signal(1);
    });
    list.addEventListener("change", (event) => {
      const box = event.target;
      if (!event.isTrusted || !box.checked || !box.matches('input[type="checkbox"]')) return;
      const row = box.closest("li");
      if (Array.from(list.children).indexOf(row) >= planned) signal(2);
    });
  } else {
    let visited = false;
    for (const link of document.querySelectorAll('a[href^="#"]')) {
      link.addEventListener("click", (event) => {
        if (
          !event.isTrusted ||
          document.activeElement !== document.getElementById(link.hash.slice(1))
        )
          return;
        if (link.hash === "#details") {
          visited = true;
          signal(1);
        } else if (visited && link.hash === "#top") signal(2);
      });
    }
  }
})();

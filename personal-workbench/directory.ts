function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function readEntry(line: string) {
  const text = line.trim();
  const first = text.indexOf("|");
  if (first < 0 || !text.slice(0, first).trim()) {
    return { name: text, category: "Uncategorized", description: "" };
  }
  const next = text.indexOf("|", first + 1);
  return {
    name: text.slice(0, first).trim(),
    category: text.slice(first + 1, next < 0 ? undefined : next).trim() || "Uncategorized",
    description: next < 0 ? "" : text.slice(next + 1).trim(),
  };
}

// The program reads ordinary text nodes. Owner-provided copy never enters a script.
const directoryScript = String.raw`
(() => {
  const section = document.currentScript.previousElementSibling;
  const search = section.querySelector("#find");
  const category = section.querySelector("#category");
  const order = section.querySelector("#order");
  const list = section.querySelector("#results");
  const count = section.querySelector("#count");
  const empty = section.querySelector("#empty");
  const fold = value => value.normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1").normalize("NFC").toLowerCase();
  const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
  const entries = Array.from(list.children, (row, index) => {
    const name = row.querySelector("h2").textContent;
    const tag = row.querySelector(".category").textContent;
    const description = row.querySelector("p")?.textContent || "";
    return { row, index, name, tag: fold(tag), text: fold([name, tag, description].join(" ")) };
  });

  function filter() {
    const words = fold(search.value).split(/\s+/).filter(Boolean);
    const selected = fold(category.value);
    let visible = 0;
    for (const entry of entries) {
      const matches = (!selected || selected === entry.tag) && words.every(word => entry.text.includes(word));
      entry.row.hidden = !matches;
      if (matches) visible++;
    }
    count.textContent = visible + " of " + entries.length + (entries.length === 1 ? " entry" : " entries");
    empty.hidden = visible !== 0;
  }

  function sort() {
    let ordered = entries;
    if (order.value !== "default") {
      const direction = order.value === "reverse" ? -1 : 1;
      ordered = entries.slice().sort((a, b) =>
        direction * collator.compare(a.name, b.name) || a.index - b.index
      );
    }
    for (const entry of ordered) list.append(entry.row);
  }

  search.addEventListener("input", filter);
  category.addEventListener("change", filter);
  order.addEventListener("change", sort);
  section.querySelector("#reset").addEventListener("click", event => {
    search.value = "";
    category.value = "";
    order.value = "default";
    sort();
    filter();
    if (event.isTrusted || window.top === window || document.hasFocus()) search.focus();
  });
  filter();
})();
`;

export function directory(lines: string[]): string {
  const entries = lines.map(readEntry);
  const categories = new Map<string, string>();
  for (const { category } of entries) {
    const key = category
      .normalize("NFD")
      .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
      .normalize("NFC")
      .toLowerCase();
    if (!categories.has(key)) categories.set(key, category);
  }
  const options = Array.from(categories.values(), (category) => {
    const text = escapeHtml(category);
    return `<option value="${text}">${text}</option>`;
  });
  const rows = entries.map(
    ({ name, category, description }) =>
      `<li><h2>${escapeHtml(name)}</h2><span class="category">${escapeHtml(category)}</span>${description ? `<p>${escapeHtml(description)}</p>` : ""}</li>`,
  );
  return `<section class="directory" aria-label="Directory">
    <div class="directory-controls">
      <label for="find">Search entries<input id="find" type="search"></label>
      <label for="category">Category<select id="category"><option value="">All categories</option>${options.join("")}</select></label>
      <label for="order">Sort by<select id="order"><option value="default">Original order</option><option value="name">A–Z</option><option value="reverse">Z–A</option></select></label>
      <button type="button" id="reset">Clear filters</button>
    </div>
    <output id="count" aria-live="polite">${entries.length} of ${entries.length} ${entries.length === 1 ? "entry" : "entries"}</output>
    <p id="empty"${entries.length ? " hidden" : ""}>No entries match. Clear the filters to show all entries.</p>
    <ul id="results">${rows.join("\n")}</ul>
  </section><script>${directoryScript}</script>`;
}

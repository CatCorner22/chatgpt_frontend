import { useEffect, useRef, useState } from "react";
import guide from "./guide-index.json";

const editionNotes: Record<string, string> = {
  "39j":
    "The book compared AI judgments with visitor votes. Agreement varied by page category. Inspect the task and collect human feedback when a design decision depends on preference.",
  "39k":
    "Across 2,127 voted pairs, some measurable design features tracked visitor choices. The associations describe this sample. Adding more rules or controls is a poor substitute for testing a design decision.",
  "39l":
    "The author traced changes made by human developers. Use a specific purpose for each edit and preserve a record of what changed during revision.",
  "39m":
    "Measure a working baseline, repeat the same checks after each change, and repair or undo any regression. The reported experiment used eight briefs and one builder model. Its results motivate the review below.",
};
function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export default function EditionGuide() {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [limit, setLimit] = useState(6);
  const [current, setCurrent] = useState("Chapter 39m");
  const [pdfUrl, setPdfUrl] = useState("");
  const [notice, setNotice] = useState("");
  const reading = useRef(0);
  useEffect(
    () => () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    },
    [pdfUrl],
  );
  useEffect(
    () => () => {
      reading.current++;
    },
    [],
  );
  const terms = normalize(query).split(" ").filter(Boolean);
  const results = guide.sections.filter((entry) => {
    if (!terms.length) return showAll || (entry.kind === "Chapter" && entry.id in editionNotes);
    const words = normalize([entry.kind, entry.id, entry.title, ...entry.topics].join(" "));
    return terms.every((term) => words.includes(term));
  });
  const visible = results.slice(0, limit);
  const selected = visible.find((entry) => entry.kind + " " + entry.id === current) ?? visible[0];
  const selectedKey = selected ? selected.kind + " " + selected.id : "";
  async function choosePdf(file?: File) {
    const sequence = ++reading.current;
    setPdfUrl("");
    if (!file) {
      setNotice("");
      return;
    }
    setNotice("Checking the edition…");
    try {
      if (file.size !== 8435752)
        throw new Error("Choose the original tenth-edition PDF dated December 20, 2026.");
      const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const hex = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
      if (hex !== guide.sourceSha256)
        throw new Error("This file differs from the indexed tenth edition.");
      if (sequence !== reading.current) return;
      setPdfUrl(URL.createObjectURL(file));
      setNotice("Your copy is open for this tab.");
    } catch (error) {
      if (sequence === reading.current)
        setNotice(error instanceof Error ? error.message : "The PDF could not be read.");
    }
  }
  return (
    <section className="edition-card" aria-label="Edition guide">
      <h2>Edition guide</h2>
      <p>
        Find a chapter in <cite>Frontend Everything</cite>, tenth edition. The index covers{" "}
        {guide.sections.length} chapters, references, and appendices across{" "}
        {guide.pages.toLocaleString("en-US")} pages.
      </p>
      <label>
        Search chapters
        <input
          type="search"
          value={query}
          placeholder="Try focus rings or 39m"
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(6);
          }}
        />
      </label>
      {!terms.length && (
        <button
          type="button"
          onClick={() => {
            setShowAll(!showAll);
            setLimit(6);
          }}
        >
          {showAll ? "Show tenth-edition additions" : "Browse all chapters"}
        </button>
      )}
      <p className="edition-context" role="status">
        {terms.length || showAll ? results.length + " results" : "New in the tenth edition"}
      </p>
      <ul className="edition-results">
        {visible.map((entry) => {
          const key = entry.kind + " " + entry.id;
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={selectedKey === key}
                onClick={() => setCurrent(key)}
              >
                <span>{key}</span> {entry.title}
              </button>
            </li>
          );
        })}
      </ul>
      {results.length > limit && (
        <button type="button" onClick={() => setLimit(limit + 12)}>
          Show more chapters
        </button>
      )}
      {selected && (
        <div className="edition-source" aria-live="polite">
          <strong>
            {selectedKey} · {selected.title}
          </strong>
          <p>
            PDF pages {selected.start}–{selected.end}
          </p>
          {selected.kind === "Chapter" && editionNotes[selected.id] && (
            <p>{editionNotes[selected.id]}</p>
          )}
          {pdfUrl && (
            <a href={pdfUrl + "#page=" + selected.start} target="_blank" rel="noreferrer">
              Open page {selected.start} in your PDF
            </a>
          )}
        </div>
      )}
      <details>
        <summary>Open cited pages in your copy</summary>
        <label>
          Choose the tenth-edition PDF
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={(e) => void choosePdf(e.currentTarget.files?.[0])}
          />
        </label>
        <p>The browser reads your copy locally. Select it again after reopening the app.</p>
      </details>
      <p className="edition-context" role="status">
        {notice}
      </p>
    </section>
  );
}

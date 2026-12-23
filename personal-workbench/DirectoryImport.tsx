import { useRef, useState } from "react";
import { entryLimit, parseRows } from "./directory-import";

export function DirectoryImport({
  entries,
  update,
}: {
  entries: string;
  update: (next: string) => void;
}) {
  const [pasted, setPasted] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const [last, setLast] = useState<{ before: string; after: string; count: number } | null>(null);
  const data = parseRows(pasted);
  const appended =
    "entries" in data
      ? entries + (entries && !entries.endsWith("\n") ? "\n" : "") + data.entries
      : "";
  const tooLong = appended.length > entryLimit;
  function apply(after: string) {
    if (!("rows" in data) || !after || after.length > entryLimit) return;
    setLast({ before: entries, after, count: data.rows.length });
    setPasted("");
    update(after);
    input.current?.focus({ preventScroll: true });
  }
  return (
    <details className="directory-import">
      <summary>Paste spreadsheet rows</summary>
      <p>
        Use two or three columns in order. Paste cells from a spreadsheet or comma-separated text. A
        Name, Category, Details header is optional. Leaving this plan clears unapplied rows.
      </p>
      <label>
        Rows to preview
        <textarea
          ref={input}
          rows={4}
          placeholder={"Name,Category,Details\nPrintmaking,Workshops,Saturday at noon"}
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
        />
      </label>
      {"error" in data ? (
        pasted && <p role="status">{data.error}</p>
      ) : (
        <>
          <p role="status">
            {data.rows.length} {data.rows.length === 1 ? "row" : "rows"} ready.{" "}
            {data.header && "Header excluded. "}Blank categories become Uncategorized.
          </p>
          <div
            className="paste-preview"
            role="region"
            tabIndex={0}
            aria-label="Rows ready to import"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Category</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, i) => (
                  <tr key={i}>
                    <th scope="row">{row.name}</th>
                    <td>{row.category || "Uncategorized"}</td>
                    <td>{row.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {tooLong && (
            <p role="status">
              Appending would exceed {entryLimit} characters. Shorten your list or replace it.
            </p>
          )}
          <div className="preview-tools">
            <button
              type="button"
              disabled={tooLong || entries === appended}
              onClick={() => apply(appended)}
            >
              Append rows
            </button>
            <button
              type="button"
              disabled={entries === data.entries}
              onClick={() => apply(data.entries)}
            >
              Replace entries
            </button>
          </div>
          <p>You can undo the last import until you edit the entries or leave this plan.</p>
        </>
      )}
      {last && entries === last.after && (
        <div className="preview-tools">
          <span role="status">
            Imported {last.count} {last.count === 1 ? "row" : "rows"}.
          </span>
          <button
            type="button"
            onClick={() => {
              update(last.before);
              setLast(null);
              input.current?.focus();
            }}
          >
            Undo import
          </button>
        </div>
      )}
    </details>
  );
}

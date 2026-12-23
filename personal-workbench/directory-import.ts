export const entryLimit = 4000;
type Row = { name: string; category: string; details: string };
type Parsed = { rows: Row[]; entries: string; header: boolean } | { error: string };

// Each record must round-trip through the editor's one-entry-per-line format.
// Quoted separators and doubled quotes are allowed, but never drop a column
// or silently flatten a multiline cell.
function fields(line: string, sep: string) {
  const values: string[] = [];
  let value = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (line[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (ch === sep) {
      values.push(value.trim());
      value = "";
      closed = false;
    } else if (closed) {
      if (ch.trim()) return null;
    } else if (ch === '"' && !value.trim()) {
      value = "";
      quoted = true;
    } else value += ch;
  }
  if (quoted) return null;
  values.push(value.trim());
  return values;
}

export function parseRows(input: string): Parsed {
  if (!input.trim()) return { error: "Paste two or three columns to see a preview." };
  if (input.length > 16000)
    return { error: "This paste is too large. Try a smaller group of rows." };
  const rows: Row[] = [];
  let header = false;
  const lines = input.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
  // A CSV cell may contain a quoted tab. Only a tab between cells in
  // the first nonempty record means the spreadsheet used tab separators.
  const first = lines.find((line) => line.trim()) ?? "";
  const sep = first.replace(/"(?:[^"]|"")*"/g, "").includes("\t") ? "\t" : ",";
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    const cells = fields(line, sep);
    const prefix = `Row ${i + 1} — `;
    if (!cells)
      return { error: prefix + "Check the quotation marks. Each entry must fit on one line." };
    if (cells.length < 2 || cells.length > 3)
      return {
        error:
          prefix +
          "Use name, category, and optional details. Put quotes around a value containing a comma in CSV.",
      };
    const [name = "", category = "", details = ""] = cells;
    if (
      !rows.length &&
      !header &&
      /^name$/i.test(name) &&
      /^category$/i.test(category) &&
      (cells.length === 2 || /^(details|description)$/i.test(details))
    ) {
      header = true;
      continue;
    }
    if (!name) return { error: prefix + "Give this entry a name." };
    if (name.includes("|") || category.includes("|"))
      return { error: prefix + "Remove the | separator from the name or category." };
    if (line.includes("\0")) return { error: prefix + "Remove the unsupported null character." };
    rows.push({ name, category, details });
  }
  if (!rows.length) return { error: "Paste at least one entry below the headings." };
  const entries = rows
    .map(
      ({ name, category, details }) =>
        name + " | " + (category || "Uncategorized") + (details ? " | " + details : ""),
    )
    .join("\n");
  if (entries.length > entryLimit)
    return {
      error: `These entries use ${entries.length} characters. Paste fewer rows to fit ${entryLimit} characters.`,
    };
  return { rows, entries, header };
}

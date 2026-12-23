"""Regenerate guide-index.json from the owner's tenth-edition PDF. Requires pypdf."""
import hashlib
import json
import re
import sys
from pathlib import Path
from pypdf import PdfReader

SOURCE_SHA = "148dbc18dd7d854b979745aab9ca92fcae64d6268c822978ca79743ad2fb0df5"
VOCAB = """accessibility|accessible name|announcement|animation|ARIA|baseline|browser|button|chart|checkbox|
checkout|cognition|color|comparison|contrast|CSS|date|dialog|disabled|error|evidence|experiment|
feedback|field|focus|font|form|grid|heading|heuristic|icon|input|keyboard|label|layout|link|menu|
mobile|motion|navigation|offline|overflow|performance|pointer|print|privacy|recovery|reflow|
regression|responsive|revision|rollback|screen reader|scroll|search|session|spacing|state|
table|target size|testing|token|typography|validation|viewport|visible label|vote|WCAG|zoom""".replace("\n", "").split("|")

def bookmarks(reader, items, depth=0):
    for item in items:
        if isinstance(item, list):
            yield from bookmarks(reader, item, depth + 1)
        else:
            yield depth, " ".join(item.title.split()), 1 + reader.get_destination_page_number(item)

def main():
    path = Path(sys.argv[1])
    if hashlib.sha256(path.read_bytes()).hexdigest() != SOURCE_SHA:
        raise SystemExit("Expected the 20 December 2026 tenth edition. Check the source before regenerating.")
    reader = PdfReader(path)
    outline = list(bookmarks(reader, reader.outline))
    pages = [(page.extract_text() or "").lower() for page in reader.pages]
    if len(pages) != 1073 or any(not page.strip() for page in pages):
        raise SystemExit("The source page count or text extraction has changed.")
    sections = []
    heads = [(d, t, p) for d, t, p in outline if d <= 1]
    for index, (level, title, start) in enumerate(heads):
        if level == 0:
            continue
        match = re.fullmatch(r"(Chapter|Reference|Appendix) (\w+) (.+)", title)
        if not match:
            raise ValueError(title)
        end = heads[index + 1][2] - 1 if index + 1 < len(heads) else len(pages)
        body = "\n".join(pages[start - 1:end])
        # Index a controlled topic vocabulary. Only metadata leaves the local PDF.
        counts = [(len(re.findall(r"\b" + re.escape(word.lower()) + r"s?\b", body)), word) for word in VOCAB]
        topics = [word for n, word in sorted(counts, key=lambda item: (-item[0], item[1])) if n >= 2][:8]
        sections.append(dict(kind=match[1], id=match[2], title=match[3], start=start, end=end, topics=topics))
    index = dict(title="Frontend Everything", edition=10, date="2026-12-20", pages=len(pages),
                 sourceSha256=SOURCE_SHA, sections=sections)
    Path(__file__).with_name("guide-index.json").write_text(
        json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")

if __name__ == "__main__":
    main()

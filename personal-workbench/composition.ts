import type { Adjustment, Kind, Starter } from "./starter.ts";

// These are fixed, local font stacks. Never interpolate a project field into CSS.
function headings(face: Starter["typeface"]) {
  if (face !== "Serif" && face !== "Sans") return "";
  const serif = face === "Serif";
  return `
h1, h2, summary {
  font-family: ${serif ? 'Georgia, "Times New Roman", serif' : 'system-ui, "Segoe UI", sans-serif'};
}
h1, h2 { letter-spacing: ${serif ? "-.025em" : "-.035em"}; text-wrap: balance; }
h1 { font-weight: ${serif ? "600" : "720"}; line-height: 1.09; }
h2, summary { font-weight: ${serif ? "600" : "650"}; }
`;
}

function photo(kind: Kind, draft: Starter) {
  if (!draft.photo) return "";
  const focal = draft.focal === "Top" ? "top" : draft.focal === "Bottom" ? "bottom" : "center";
  const radius = draft.design === "Print" ? "0" : draft.design === "Studio" ? ".65rem" : "1.1rem";
  return `
.cover-photo {
  display: block; inline-size: 100%; min-inline-size: 0;
  block-size: clamp(6rem, min(38vw, 24vh), 17rem);
  object-fit: ${draft.focal === "Fit" ? "contain" : "cover"}; object-position: center ${focal};
  border-radius: ${radius}; margin-block-start: 1rem;
}
.cover-photo + a { margin-block-start: 1.15rem; }
@media (max-width: 34rem) {
  .cover-photo { block-size: clamp(5rem, 18vh, 10rem); }
}
@media (min-width: 34rem) and (max-height: 34rem) {
  main { grid-template-rows: auto auto auto 1fr; }
  main > p { grid-area: 2 / 1; }
  .cover-photo { grid-area: 3 / 1; block-size: clamp(5rem, 29vh, 9rem); margin: 0; }
  ${
    kind === "website"
      ? `main > a[href="#details"] { grid-area: 2 / 2; margin: 0; }
  #details { grid-area: 4 / 1 / auto / -1; }
  main > a[href="#top"] { grid-area: 5 / 1 / auto / -1; }`
      : "main > section { grid-area: 2 / 2 / 5 / 3; }"
  }
}
`;
}

// Give the work area the wider column. A flexible final track absorbs extra
// result rows without stretching the gaps between the headline, copy and art.
function split(kind: Kind, draft: Starter, compact: boolean) {
  const website = kind === "website";
  // Long headlines get a narrower scale in the introduction column. Leave
  // the actual line count to the browser and the measured repair check.
  const longTitle = draft.title.trim().length > 40;
  const size = compact
    ? "clamp(1.75rem, 3vw, 2.5rem)"
    : longTitle
      ? "clamp(2rem, 3.6vw, 3rem)"
      : website
        ? "clamp(2.45rem, 4.7vw, 4.25rem)"
        : "clamp(2.25rem, 4vw, 3.25rem)";
  return `
@media (min-width: 56rem) and (height > 34rem) {
  main {
    display: grid; align-items: start; max-width: 80rem;
    grid-template-columns: minmax(0, ${website ? "1fr" : ".8fr"}) minmax(0, 1.25fr);
    grid-template-rows: max-content max-content max-content max-content minmax(0, 1fr) auto;
    column-gap: clamp(2rem, 5vw, 5rem);
  }
  main > * { min-inline-size: 0; }
  h1 { grid-area: 1 / 1; font-size: ${size}; text-wrap: balance; }
  main > p { grid-area: 2 / 1; margin: 1rem 0 0; text-wrap: pretty; }
  .cover-photo {
    grid-area: 3 / 1; margin-block-start: 1.5rem;
    block-size: ${website ? "clamp(10rem, min(23vw, 32vh), 20rem)" : "clamp(12rem, 23vw, 20rem)"};
  }
  main > section { grid-area: 1 / 2 / 6 / 3; margin: 0; }
  ${
    website
      ? `main > a { justify-self: start; margin-block-start: 1.25rem; }
  main > a[href="#details"] { grid-area: 4 / 1; }
  main > a[href="#top"] {
    grid-area: 6 / 1 / auto / -1; justify-self: stretch; justify-content: end;
    color: var(--studio-bright, var(--print-accent, #18373d)); background: transparent;
    border-radius: 0; padding-inline-end: 0; margin-block-start: 2rem; gap: 1.25rem;
    text-decoration: underline; text-underline-offset: .18em;
  }
  main > a[href="#top"]::before {
    content: ""; flex: 1; border-block-start: 1px solid currentColor; opacity: .3;
  }`
      : ""
  }
}
`;
}

export function compositionStyle(kind: Kind, draft: Starter, adjustment?: Adjustment): string {
  return (
    headings(draft.typeface) +
    photo(kind, draft) +
    (draft.layout === "Split" ? split(kind, draft, !!adjustment?.compact) : "")
  );
}

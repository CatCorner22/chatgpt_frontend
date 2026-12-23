export function directoryStyle(design: string, accent: string, tint: string): string {
  const ink = /^#[\da-f]{6}$/i.test(accent) ? accent : "#105d60";
  const wash = /^#[\da-f]{6}$/i.test(tint) ? tint : "#e5f4f1";
  return `
.directory {
  --dir-accent: var(--studio-bright, var(--print-accent, ${ink}));
  --dir-ink: var(--studio-paper, var(--print-ink, #182f37));
  --dir-copy: var(--studio-copy, var(--print-secondary, #405760));
  --dir-field: var(--studio-ground, var(--print-paper, #fff));
  --dir-stroke: var(--studio-muted, var(--print-secondary, #637b7d));
  --dir-rule: var(--studio-rule, var(--print-rule, #c9d5d4));
  --dir-card: var(--studio-ground, var(--print-paper, color-mix(in srgb, ${wash} 37%, white)));
  --dir-wash: var(--studio-panel, var(--print-wash, ${wash}));
  --dir-radius: .65rem;
  container: directory / inline-size;
  min-inline-size: 0;
}
main { max-width: 64rem; }
.directory-controls {
  display: grid; grid-template-columns: minmax(0, 1fr);
  gap: .7rem .85rem; align-items: end;
}
.directory-controls label {
  display: grid; gap: .28rem; align-content: start;
  min-inline-size: 0; color: var(--dir-ink); font: 650 .94rem/1.35 system-ui, sans-serif;
}
#find, #category, #order {
  min-inline-size: 0; inline-size: 100%; max-inline-size: 100%; min-block-size: 2.85rem;
  margin: 0; padding: .55rem .7rem;
  border: 1px solid var(--dir-stroke); border-radius: var(--dir-radius);
  background-color: var(--dir-field); color: var(--dir-ink);
  font: 400 1rem/1.4 system-ui, sans-serif;
}
/* Draw the search lens in the field itself; the native clear affordance keeps its space. */
#find {
  padding-inline-start: 2.55rem; border-color: var(--dir-accent);
  background-image:
    radial-gradient(circle, transparent 44%, var(--dir-accent) 48% 63%, transparent 68%),
    linear-gradient(45deg, transparent 35%, var(--dir-accent) 39% 61%, transparent 65%);
  background-size: .94rem .94rem, .41rem .41rem;
  background-position: .95rem calc(50% - .08rem), 1.64rem calc(50% + .32rem);
  background-repeat: no-repeat;
}
#find::placeholder { color: var(--dir-copy); opacity: 1; }
#category, #order { cursor: pointer; }
.directory option { white-space: normal; overflow-wrap: anywhere; }
#reset {
  justify-self: start; justify-content: center; max-inline-size: 100%; min-block-size: 2.85rem;
  padding: .55rem .85rem; border: 1px solid var(--dir-stroke); border-radius: var(--dir-radius);
  background: var(--dir-field); color: var(--dir-accent); box-shadow: none;
  font: 650 .94rem/1.4 system-ui, sans-serif; white-space: normal; overflow-wrap: anywhere;
}
#reset:hover { background: var(--dir-wash); text-decoration: underline; text-underline-offset: .18em; }
.directory-controls :focus-visible { outline: 3px solid var(--dir-accent); outline-offset: 3px; }
#count {
  display: flex; align-items: center; gap: .75rem; margin-block: 1.1rem .7rem;
  color: var(--dir-accent); font-size: .95rem; line-height: 1.45;
  font-weight: 650; font-variant-numeric: tabular-nums; cursor: default;
}
#count::after { content: ""; flex: 1; block-size: 1px; background: var(--dir-rule); }
#results {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: .7rem;
  margin: 0; padding: 0; list-style: none;
}
#results > li {
  min-inline-size: 0; padding: clamp(.9rem, 2vw, 1.25rem);
  border: 1px solid var(--dir-rule); border-radius: var(--dir-radius);
  background: var(--dir-card); overflow-wrap: anywhere;
}
#results h2 {
  margin: 0; color: var(--dir-ink); font-size: clamp(1.18rem, 1.04rem + .5vw, 1.45rem);
  font-weight: 650; line-height: 1.2; letter-spacing: -.02em;
}
#results .category {
  display: inline-block; max-inline-size: 100%; margin-block-start: .48rem;
  padding: .12rem .52rem; border-radius: 1rem;
  background: var(--dir-wash); color: var(--dir-accent);
  font: 650 .82rem/1.5 system-ui, sans-serif; vertical-align: top;
}
#results p, #empty { color: var(--dir-copy); }
#results p { margin: .6rem 0 0; font-size: 1rem; line-height: 1.55; }
#empty {
  margin: 0; max-width: none; padding: 1rem; border-inline-start: 3px solid var(--dir-accent);
  background: var(--dir-card); overflow-wrap: anywhere;
}
@container directory (min-width: 18rem) {
  .directory-controls { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .directory-controls > label[for="find"] { grid-column: 1 / -1; }
}
@container directory (min-width: 29rem) {
  .directory-controls { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; }
}
@container directory (min-width: 35rem) {
  #results { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  #results > li:nth-child(1 of :not([hidden])):nth-last-child(1 of :not([hidden])) { grid-column: 1 / -1; }
}
@container directory (min-width: 47rem) {
  .directory-controls { grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr) minmax(0, 1fr) auto; }
  .directory-controls > label[for="find"] { grid-column: auto; }
}
@media (min-width: 34rem) and (max-height: 34rem) {
  main { max-width: 62rem; grid-template-columns: minmax(0, .8fr) minmax(0, 1.5fr); }
  .directory-controls { gap: .45rem .65rem; }
  #count { margin-block: .7rem .55rem; }
}
${design === "Studio" ? studio : design === "Print" ? print : ""}
@media (forced-colors: active) {
  #find, #category, #order, #reset { border-color: ButtonText; }
  #find { background-image: none; padding-inline-start: .7rem; }
  .directory-controls :focus-visible { outline-color: Highlight; }
  #results > li { border: 1px solid CanvasText; }
}
.directory [hidden] { display: none !important; }
`;
}

const studio = `
.directory { --dir-radius: .45rem; }
#results > li {
  background: linear-gradient(var(--dir-accent), var(--dir-accent)) right 1rem top / 1.35rem 2px no-repeat var(--dir-card);
}
#results .category {
  border-radius: .2rem; font-family: ui-monospace, Consolas, monospace;
}
`;

const print = `
.directory { --dir-radius: 0; }
#results { column-gap: 1.5rem; row-gap: .9rem; }
#results > li {
  padding: .85rem 0 .25rem; border: 0; border-block-start: 3px double var(--dir-accent); background: transparent;
}
#results .category {
  padding: 0; border-radius: 0; background: transparent; font-family: ui-monospace, Consolas, monospace;
}
`;

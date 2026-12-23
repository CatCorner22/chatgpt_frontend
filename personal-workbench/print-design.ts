const checklist = `
  section {
    background: transparent;
    box-shadow: inset 0 3px var(--print-ink), inset 0 -1px var(--print-rule);
  }
  output {
    color: var(--print-accent);
    font: 600 .95rem/1.4 ui-monospace, Consolas, monospace;
    font-variant-numeric: tabular-nums;
    cursor: default;
  }
  progress {
    height: .35rem;
    appearance: none;
    border: 0;
    background: var(--print-rule);
    color: var(--print-accent);
  }
  progress::-webkit-progress-bar { background: var(--print-rule); }
  progress::-webkit-progress-value { background: var(--print-accent); }
  progress::-moz-progress-bar { background: var(--print-accent); }
  li label {
    border-color: var(--print-rule);
    font-weight: 500;
  }
  li label:has(input:checked) {
    background: linear-gradient(90deg, var(--print-wash), transparent);
  }
  input:checked + span {
    color: var(--print-secondary);
    text-decoration-color: var(--print-accent);
  }
  form > label {
    font-variant-caps: all-small-caps;
    font-weight: 750;
    letter-spacing: .065em;
  }
  input[type=text] {
    border-radius: 0;
    border-color: var(--print-secondary);
    border-bottom: 2px solid var(--print-accent);
    background: var(--print-paper);
    color: var(--print-ink);
  }
  section > small { color: var(--print-secondary); }
`;

const website = `
  #details {
    background: transparent;
    box-shadow: inset 0 3px var(--print-ink), inset 0 -1px var(--print-rule);
  }
  #details h2 {
    display: flex;
    align-items: center;
    gap: .65em;
    font-style: italic;
  }
  #details h2::after {
    content: "";
    flex: 1;
    height: 1px;
    background: var(--print-rule);
  }
  summary {
    font-family: Georgia, "Times New Roman", serif;
    font-weight: 600;
    border-color: var(--print-rule);
  }
  summary::marker { color: var(--print-accent); }
  details[open] > summary { color: var(--print-accent); }
  details > p {
    margin-inline-start: .25rem;
    padding-inline-start: .9rem;
    border-inline-start: 2px solid var(--print-rule);
  }
  a[href="#top"] {
    background: transparent;
    color: var(--print-accent);
    padding-inline-start: 0;
    box-shadow: none;
    text-decoration: underline;
    text-underline-offset: .18em;
  }
`;

export function printDesign(app: boolean, accent: string, tint: string): string {
  return `
  :root {
    --print-accent: ${accent};
    --print-paper: color-mix(in srgb, #fafcff 78%, ${tint});
    --print-wash: color-mix(in srgb, ${tint} 75%, var(--print-paper));
    --print-ink: color-mix(in srgb, #211f1b 84%, ${accent});
    --print-secondary: color-mix(in srgb, #534f44 78%, ${accent});
    --print-rule: color-mix(in srgb, ${accent} 28%, var(--print-paper));
    --print-inset: clamp(1rem, 5vw, 3rem);
  }
  body {
    background: color-mix(in srgb, var(--print-paper) 87%, var(--print-accent));
    color: var(--print-ink);
  }
  main {
    position: relative;
    min-height: 100vh;
    align-content: start;
    background: var(--print-paper);
  }
  /* A ruled masthead with three ink swatches sits inside the existing top margin. */
  main::before {
    content: "";
    position: absolute;
    pointer-events: none;
    inset-inline: var(--print-inset);
    top: calc(var(--print-inset) * .32);
    height: 5px;
    background:
      linear-gradient(90deg, var(--print-ink) 0 33%, var(--print-accent) 33% 66%,
        var(--print-rule) 66%) right / 2.5rem 100% no-repeat,
      linear-gradient(var(--print-ink) 0 1px, transparent 1px 3px,
        var(--print-rule) 3px 4px, transparent 4px);
  }
  h1, h2 { color: var(--print-ink); }
  h1 {
    font-family: Georgia, "Times New Roman", serif;
    font-weight: ${app ? "700" : "500"};
    letter-spacing: -.045em;
  }
  section, button, a { border-radius: 0; }
  button, a[href="#details"] {
    color: white;
    background: var(--print-accent);
    box-shadow: inset 0 -3px var(--print-ink);
  }
  :focus-visible { outline-color: var(--print-accent); }
  ${app ? checklist : website}
  @media (hover: hover) {
    button:hover, a[href="#details"]:hover { background: var(--print-ink); }
  }
  @media (min-width: 34rem) and (max-height: 34rem) {
    :root { --print-inset: 1rem; }
    main::before { height: 4px; }
  }
  @media (min-width: 64rem) {
    main {
      box-shadow: -1px 0 var(--print-rule), 1px 0 var(--print-rule),
        5px 0 var(--print-paper), 6px 0 var(--print-rule);
    }
  }
  @media (forced-colors: active) {
    :focus-visible { outline-color: Highlight; }
    progress { appearance: auto; }
    input[type=text], a[href="#details"], button { border: 1px solid ButtonText; }
  }
  `;
}

import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeTokens } from "@/lib/design";
import {
  inspectSourceTrial,
  prepareSourceTrial,
  SourceTrialError,
  verifyPreparedSourceTrial,
} from "@/lib/source-trial";

const component = `import styles from "./Guide.module.css";
export default function Guide() {
  return <main className={styles.page}>
    <h1 className={styles.heading}>Field guide</h1>
    <p className={styles.copy}>Choose your trail.</p>
    <a className={styles.link} href="/trails">See the trails</a>
  </main>;
}`;
const base = [
  ".page { background: #ffffff; }",
  ".heading { color: #222222; }",
  ".copy { color: #333333; }",
  ".link { background: #000000; }",
].join("\n");
const media = (rule: string) => `@media (max-width: 47.5rem) { ${rule} }`;
const files = (css: string) => [
  { path: "src/Guide.tsx", content: component },
  { path: "src/Guide.module.css", content: css },
];

afterEach(() => vi.unstubAllGlobals());

describe("Target source trial with responsive spacing", () => {
  it("keeps the original responsive CSS intact through preparation and verification", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const css = [
      media(".link { padding: 0 .75rem; margin-inline-end: 8px; }"),
      base,
      "@media (min-width: 48em) { /* Wide layout */ .page { gap: 1em 2em; padding-inline: 2rem; } }",
    ]
      .join("\n")
      .replace(/\n/g, "\r\n");
    expect(inspectSourceTrial(files(css))).toEqual(inspectSourceTrial(files(base)));
    const proposal = await prepareSourceTrial(files(css), {
      id: "responsive-guide",
      tokens: normalizeTokens({ ink: "#164130", muted: "#39574b", accent: "#216844", radius: 9 }),
    });
    const stylesheet = proposal.files[1];
    expect(stylesheet.before).toBe(css);
    expect(stylesheet.after.slice(0, css.length)).toBe(css);
    expect(
      proposal.changes.find((change) => change.role === "heading" && change.property === "color")
        ?.before,
    ).toBe("#222222");
    await expect(verifyPreparedSourceTrial(proposal)).resolves.toBeUndefined();
  });

  it("requires a base role class even when its responsive rule is valid", () => {
    const withoutHeading = base.replace(".heading { color: #222222; }", "");
    expect(() =>
      inspectSourceTrial(files(withoutHeading + media(".heading { margin: 0; }"))),
    ).toThrow(/ordinary class rule/);
  });

  it.each([
    ".link { color: #ffffff; }",
    ".link { display: none; }",
    ".page { background: #ffffff; }",
    ".heading { padding: 1em !important; }",
    ".heading { padding: var(--gutter); }",
    ".heading { margin-top: -1rem; }",
    ".heading { gap: 4%; }",
    ".heading { row-gap: 4px 8px; }",
    ".heading { padding-inline: 0 1px 2px; }",
    ".heading { margin: 0 0 0 0 0; }",
    ".link:hover { margin: 0; }",
    ".page .heading { padding: 0; }",
    ".page { & .link { gap: 0; } }",
    "@media (min-width: 1px) { .page { padding: 0; } }",
    "@supports (display: grid) { .page { padding: 0; } }",
  ])("declines unsupported breakpoint rule %s", (rule) => {
    expect(() => inspectSourceTrial(files(base + media(rule)))).toThrow(SourceTrialError);
  });

  it.each([
    "@media (prefers-color-scheme: dark)",
    "@media (max-width: 20em), (min-width: 60em)",
    "@media (min-width: 20em) and (orientation: landscape)",
    "@media (max-width: calc(20em + 1px))",
    "@media (min-width: -5px)",
    "@supports (display: grid)",
  ])("declines unsupported condition %s", (condition) => {
    expect(() => inspectSourceTrial(files(base + condition + " { .page { gap: 0; } }"))).toThrow(
      SourceTrialError,
    );
  });

  it("shares rule and declaration limits across base and responsive styles", () => {
    expect(() => inspectSourceTrial(files(base + media(".page {gap:0}".repeat(496))))).toThrow(
      /too many rules/,
    );
    expect(() =>
      inspectSourceTrial(files(base + media(`.page {${"gap:0;".repeat(1997)}}`))),
    ).toThrow(/too many style declarations/);
  });
});

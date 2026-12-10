import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeTokens } from "@/lib/design";
import {
  inspectSourceTrial,
  prepareSourceTrial,
  verifyPreparedSourceTrial,
} from "@/lib/source-trial";

const root = `<main className={s.page}>
  <h1 className={s.heading}>Repair desk</h1>
  <p className={s.body}>Bring your ticket number.</p>
  <a className={s.action} href="/tickets">Find a ticket</a>
</main>`;
const styles =
  ".page {background:#ffffff}.heading {color:#222222}.body {color:#333333}.action {color:#ffffff;background:#161616}";
function source(declaration: string) {
  return [
    { path: "src/Repair.tsx", content: 'import s from "./Repair.module.css";\n' + declaration },
    { path: "src/Repair.module.css", content: styles },
  ];
}
const design = { id: "repair-desk", tokens: normalizeTokens({}) };

beforeEach(() => vi.stubGlobal("crypto", webcrypto));
afterEach(() => vi.unstubAllGlobals());

describe("local React component exports", () => {
  it.each([
    `const Repair = () => (${root}); export default Repair;`,
    `export const Repair = () => { const helper = () => { return 1; }; helper(); return ${root}; }; export default Repair;`,
    `function Repair() { return ${root}; } export default Repair;`,
    `export default function Repair() { return ${root}; }`,
    `function Repair() { return ${root}; } Repair.displayName = "Repair"; export default Repair;`,
    `function Repair() { return ${root}; } const preview = () => Repair(); register(Repair); export default Repair;`,
    `function Repair() { return ${root}; } const { Repair: alias } = metadata; const config = { Repair }; export default Repair;`,
    `function Repair() { return ${root}; } function local(Repair: number) { Repair++; } { let Repair; ({ value: Repair } = data); } export default Repair;`,
    `function Repair() { return ${root}; } let other; ({ Repair: other = Repair } = data); export default Repair;`,
    `function Repair() { return ${root}; } class Counter { constructor(public Repair: number) { Repair++; } } export default Repair;`,
  ])("prepares and re-verifies the exact component supplied by the owner", async (declaration) => {
    const files = source(declaration);
    const trial = await prepareSourceTrial(files, design);
    expect(trial.inspection.componentName).toBe("Repair");
    expect(trial.inspection.roles.action.label).toBe("Find a ticket");
    expect(trial.files[0].after.replace(/ \+ " focusTrial_[a-f0-9]{12}"/, "")).toBe(
      files[0]!.content,
    );
    expect(trial.files[1].after).toContain(styles);
    await expect(verifyPreparedSourceTrial(trial)).resolves.toBeUndefined();
  });

  it.each([
    `let Repair = () => ${root}; export default Repair;`,
    `const Repair = async () => ${root}; export default Repair;`,
    `const Repair = () => ready ? ${root} : null; export default Repair;`,
    `const Repair = () => { if (ready) return null; return ${root}; }; export default Repair;`,
    `const Repair = memo(() => ${root}); export default Repair;`,
    `export default Repair; const Repair = () => ${root};`,
    `function Repair() { return ${root}; } Repair = alternate; export default Repair;`,
    `export default function Repair() { return ${root}; } Repair = alternate;`,
    `function Repair() { return ${root}; } Repair ||= alternate; export default Repair;`,
    `function Repair() { return ${root}; } Repair++; export default Repair;`,
    `function Repair() { return ${root}; } ({ Repair } = replacement); export default Repair;`,
    `function Repair() { return ${root}; } ({ renderer: [Repair = alternate] } = replacement); export default Repair;`,
    `function Repair() { return ${root}; } [first, ...Repair] = choices; export default Repair;`,
    `function Repair() { return ${root}; } for (Repair of replacements) {} export default Repair;`,
    `function Repair() { return ${root}; } function replace() { Repair = alternate; } export default Repair;`,
    `function Repair() { return ${root}; } function replace(initial = (Repair = alternate)) { var Repair; } export default Repair;`,
    `export default () => ${root};`,
    'export { default } from "./Other";',
  ])("declines an unresolved component or ambiguous layout", (declaration) => {
    expect(() => inspectSourceTrial(source(declaration))).toThrow(/default page|direct JSX return/);
  });
});

import { describe, expect, it } from "vitest";
import { inspectSourceTrial } from "@/lib/source-trial";

const button = '<button type="submit" className={styles.action}>Save</button>';
const css = `.page { background: #ffffff; }
.title { color: #111111; }
.copy { color: #333333; }
.action { color: #ffffff; }`;

function inspect(form: string, wrapper = "", heading = "") {
  const component = `import styles from "./Page.module.css";
    export default function Page({ pending }: { pending: boolean }) {
      return <main className={styles.page} ${wrapper}>
        <h1 className={styles.title} ${heading}>Edit profile</h1>
        <p className={styles.copy}>Save your display name.</p>
        <form>${form}</form>
      </main>;
    }`;
  return inspectSourceTrial([
    { path: "src/Page.tsx", content: component },
    { path: "src/Page.module.css", content: css },
  ]);
}

describe("Target source trial accessibility", () => {
  it.each(["inert", 'inert="false"', "aria-hidden", 'aria-hidden="TRUE"', "aria-hidden={true}"])(
    "declines a selected role or ancestor with %s",
    (attribute) => {
      expect(() => inspect(button, "", attribute)).toThrow(/inert or hidden from assistive/);
      expect(() => inspect(button, attribute)).toThrow(/inert or hidden from assistive/);
    },
  );

  it("preserves explicitly false attributes and ordinary dynamic states", () => {
    const pendingButton = button.replace("type=", "disabled={pending} type=");
    expect(
      inspect(pendingButton, "inert={false} hidden={false}", 'aria-hidden="false"').roles.action
        .label,
    ).toBe("Save");
    expect(
      inspect(button.replace("type=", 'disabled="" type='), "aria-hidden={false}").roles.action
        .label,
    ).toBe("Save");
  });

  it("ignores hidden or disabled elements outside the selected roles and their ancestors", () => {
    expect(inspect(`<div inert><input disabled /></div>${button}`).roles.action.label).toBe("Save");
  });

  it.each(["disabled", "disabled={true}", 'disabled="false"'])(
    "declines a submit with %s",
    (attribute) => {
      expect(() => inspect(button.replace("type=", attribute + " type="))).toThrow(
        /submit button is disabled/,
      );
    },
  );

  it("honors the first direct legend exception separately for each disabled fieldset", () => {
    const inFirstLegend = `<fieldset disabled><span>Details</span><legend><span>${button}</span></legend></fieldset>`;
    const inSecondLegend = `<fieldset disabled><legend>Contact</legend><legend>${button}</legend></fieldset>`;
    const inDisabledChild = `<fieldset disabled><legend><fieldset disabled>${button}</fieldset></legend></fieldset>`;
    expect(inspect(inFirstLegend).roles.action.label).toBe("Save");
    expect(() => inspect(inSecondLegend)).toThrow(/submit button is disabled/);
    expect(() => inspect(inDisabledChild)).toThrow(/submit button is disabled/);
  });

  it.each([
    "href",
    'href=""',
    'href=" "',
    "href={undefined}",
    "href={null}",
    "href={false}",
    "href={true}",
    "href={void 0}",
    "href={`` }",
  ])("declines a primary link with no usable destination (%s)", (attribute) => {
    expect(() => inspect(`<a ${attribute} className={styles.action}>Continue</a>`)).toThrow(
      /primary link or submit button/,
    );
  });

  it("retains links within disabled fieldsets", () => {
    const link = '<a href="/profile" className={styles.action}>Open profile</a>';
    expect(inspect(`<fieldset disabled>${link}</fieldset>`).roles.action.element).toBe("a");
  });
});

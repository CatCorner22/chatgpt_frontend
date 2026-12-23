// Run after build:personal-workbench, from the source root with Chromium installed.
// An optional new directory receives the measured results and the selected exports.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const folder = process.argv[2] ? resolve(process.argv[2]) : null;
if (folder) await mkdir(folder);
const workbench = resolve("artifacts/personal-workbench/Focus-Personal-Workbench.html");
const url = pathToFileURL(workbench).href;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
});
const kinds = {
  app: "Kite-Day",
  website: "Garden-Walks",
  board: "Garden-Club",
  directory: "Weekend-Guide",
};
const modes = ["screens", "large", "spaced"];
const good = (r) => r.taskPassed && r.overflow === 0;
const fit = (r) => good(r) && r.actionBottom <= r.height && r.titleHeight <= r.height * 0.35;
const allRows = (r) => modes.flatMap((m) => r[m]);
const measured = {
  workbench: hash(await readFile(workbench)),
  browser: browser.version(),
  examples: [],
};
try {
  for (const [kind, key] of Object.entries(kinds)) {
    const context = await browser.newContext({
      offline: true,
      serviceWorkers: "block",
      reducedMotion: "reduce",
      viewport: { width: 1280, height: 840 },
    });
    const p = await context.newPage();
    p.setDefaultTimeout(30000);
    const errors = [];
    await context.route(/^https?:/i, (route) => {
      errors.push("network request");
      return route.abort();
    });
    p.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => p.getByRole("button", { name, exact: true });
    const save = async (name) => {
      const pending = p.waitForEvent("download");
      await button(name).press("Enter");
      const d = await pending;
      return readFile(await d.path());
    };
    await p.goto(url);
    if (folder) {
      const file = resolve("../Examples", key + ".focus.json");
      await p.getByLabel("Project file", { exact: true }).setInputFiles(file);
      await button("Open in Plan").press("Enter");
    } else {
      await button(kind === "website" ? "New website" : "New app").click();
      if (kind === "directory") await button("Searchable directory").click();
      if (kind === "board") await button("Task board").click();
    }
    await button("Preview " + kind).click();
    const auto = p.getByRole("complementary", { name: "Automatic checks" });
    await auto.waitFor();
    const output = p.locator(".preview-window iframe");
    const original = await output.getAttribute("srcdoc");
    await button("Explore layouts").press("Enter");
    await button("Check reading settings").waitFor({ timeout: 90000 });
    if (kind === "app") {
      await button("Check reading settings").press("Enter");
      await button("Cancel reading checks").press("Enter");
      await button("Check reading settings").waitFor();
      assert.equal(await p.locator("body > iframe").count(), 0);
      assert.equal(await output.getAttribute("srcdoc"), original);
      assert.equal(JSON.parse(await save("Save layout results")).version, 1);
    }
    await p.getByRole("checkbox", { name: /Check all 18/ }).check();
    await button("Check reading settings").waitFor({ timeout: 120000 });
    await button("Check reading settings").press("Enter");
    await button("Use standard checks").waitFor({ timeout: 160000 });
    const data = JSON.parse(await save("Save layout results"));
    assert.equal(data.version, 2);
    assert.equal(data.kind, kind);
    assert.equal(data.results.length, 18);
    assert.doesNotMatch(
      JSON.stringify(data),
      /data:image|"run"|"draft"|"entries"|"html"|"photo"|<script/i,
    );
    const choices = data.results.map((result, i) => {
      const rows = allRows(result);
      assert.equal(rows.length, 24);
      assert.equal(rows.every(good), true, key + " task or sideways scrolling");
      return {
        i,
        fits: rows.filter(fit).length,
        firstEntries: rows.filter((r) => r.entryTop + 32 <= r.height).length,
      };
    });
    const trialButtons = p.locator(".layout-trials button");
    // Exercise the best measured working alternative. This comparison is a test
    // choice, separate from the editor's more conservative recommendation.
    const best = choices
      .slice(1)
      .sort((a, b) => b.fits - a.fits || b.firstEntries - a.firstEntries)[0];
    await trialButtons.nth(best.i).press("Enter");
    const diff = p.getByLabel("Changes from original");
    await diff.waitFor();
    assert.ok((await diff.innerText()).includes("First entry"));
    assert.ok(
      (await trialButtons.nth(best.i).innerText()).includes(
        "First entry " + best.firstEntries + "/24",
      ),
    );
    const clean = await p.locator("iframe[title='Live draft']").getAttribute("srcdoc");
    const select = p.locator(".screen-controls select");
    for (const [modeIndex, m] of modes.entries()) {
      await p.locator(".reading-strip button").nth(modeIndex).press("Enter");
      for (const [index, switchTo] of [
        [0, "Show original layout"],
        [best.i, "Show selection"],
      ]) {
        await button(switchTo).press("Enter");
        const rows = data.results[index][m];
        const labels = await select.locator("option").allTextContents();
        assert.deepEqual(
          labels,
          rows.map((r) => r.width + " × " + r.height + " · " + (fit(r) ? "Fits" : "Review")),
        );
        assert.ok(
          (await p.locator(".reading-strip button").nth(modeIndex).innerText()).includes(
            rows.filter(fit).length + "/8",
          ),
        );
        const n = rows.findIndex((r) => !fit(r));
        await select.selectOption(String(n < 0 ? 0 : n));
        const r = rows[n < 0 ? 0 : n];
        const frame = p.frameLocator("iframe[title='Live draft']");
        await frame.locator("h1").waitFor();
        const rendered = await frame
          .locator("h1")
          .evaluate((h) => [innerWidth, innerHeight, Math.ceil(h.getBoundingClientRect().height)]);
        assert.deepEqual(rendered, [r.width, r.height, r.titleHeight]);
      }
    }
    await p.setViewportSize({ width: 320, height: 680 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const receipt = JSON.parse(await save("Save layout results"));
    assert.equal(receipt.selected, best.i);
    await button("Use this layout").press("Enter");
    await auto.waitFor();
    const exported = await save("Download HTML");
    assert.equal(exported.toString(), clean);
    assert.equal(exported.toString(), await output.getAttribute("srcdoc"));
    assert.doesNotMatch(exported.toString(), /data-focus-reading|postMessage|data-run=/);
    if (folder) {
      await writeFile(join(folder, key + ".html"), exported);
      await writeFile(join(folder, key + ".focus.json"), await save("Save project"));
      await writeFile(join(folder, key + ".results.json"), JSON.stringify(receipt, null, 2) + "\n");
    }
    await button("Choose project").press("Enter");
    await p
      .getByLabel("Project file", { exact: true })
      .setInputFiles({ name: key + ".html", mimeType: "text/html", buffer: exported });
    await button("Open in Plan").press("Enter");
    await button("Preview " + kind).click();
    await auto.waitFor();
    assert.deepEqual(errors, []);
    const result = {
      kind,
      checks: choices.length * 24,
      original: choices[0],
      alternative: best,
      sha256: hash(exported),
    };
    measured.examples.push(result);
    console.log(result);
    await context.close();
  }
  if (folder)
    await writeFile(join(folder, "summary.json"), JSON.stringify(measured, null, 2) + "\n");
} finally {
  await browser.close();
}

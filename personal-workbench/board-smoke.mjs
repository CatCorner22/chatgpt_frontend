import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export async function checkBoard(browser, url, scratch) {
  const context = await browser.newContext({
    offline: true,
    serviceWorkers: "block",
    viewport: { width: 1280, height: 860 },
    reducedMotion: "reduce",
  });
  const errors = [];
  context.on("page", (page) => page.on("pageerror", (e) => errors.push(e.message)));
  await context.route(/^https?:/i, (r) => {
    errors.push("External request");
    return r.abort();
  });
  try {
    const p = await context.newPage();
    p.setDefaultTimeout(18000);
    const btn = (name, page = p) => page.getByRole("button", { name, exact: true });
    async function download(name, page = p) {
      const pending = page.waitForEvent("download");
      await btn(name, page).press("Enter");
      const d = await pending;
      return { name: d.suggestedFilename(), buffer: await readFile(await d.path()), d };
    }
    const checkWidths = async (page) => {
      for (const [width, height] of [
        [320, 640],
        [390, 800],
        [600, 360],
        [768, 660],
        [1280, 860],
      ]) {
        await page.setViewportSize({ width, height });
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          "Overflow at " + width,
        );
      }
    };
    await p.goto(url);
    await btn("New app").press("Enter");
    await btn("Task board").press("Enter");
    const title = "Garden & maker days";
    await p.getByLabel("Board name", { exact: true }).fill(title);
    await p.reload();
    assert.equal(await p.getByLabel("Board name", { exact: true }).inputValue(), title);
    await checkWidths(p);
    await btn("Preview board").press("Enter");
    const checks = p.getByRole("complementary", { name: "Automatic checks" });
    await checks.waitFor();
    assert.equal(await checks.locator("li").filter({ hasText: "Task passed" }).count(), 8);
    const preview = p.locator('iframe[title="Task board preview"]');
    const html = await preview.getAttribute("srcdoc");
    const file = await download("Download HTML");
    assert.equal(file.buffer.toString(), html);
    const where = join(scratch, "sample-board.html");
    await file.d.saveAs(where);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(pathToFileURL(where).href);
    await checkWidths(page);
    const box = page.getByLabel("New task", { exact: true });
    const test = "Gather <extra> pots";
    await box.fill(test);
    await box.press("Enter");
    const status = page.getByLabel("Status for " + test, { exact: true });
    await status.selectOption("Doing");
    await page.locator("#doing").getByText(test, { exact: true }).waitFor();
    await status.selectOption("Done");
    await page.getByText("2 of 5 done", { exact: true }).waitFor();
    await btn("Edit " + test, page).press("Enter");
    await page.getByLabel("Task name", { exact: true }).fill("Gather pots");
    await btn("Save changes", page).press("Enter");
    await btn("Edit Gather pots", page).press("Enter");
    await btn("Delete", page).press("Enter");
    await page.getByText("1 of 4 done", { exact: true }).waitFor();
    await btn("Undo", page).press("Enter");
    await page.locator("#done").getByText("Gather pots", { exact: true }).waitFor();
    const data = await download("Download board data", page);
    assert.equal(JSON.parse(data.buffer).tasks.length, 5);
    await page.reload();
    const input = page.locator("#board-file");
    await input.setInputFiles({
      name: "wrong.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await page.getByText(/Could not read those tasks/).waitFor();
    const upload = () =>
      input.setInputFiles({ name: data.name, buffer: data.buffer, mimeType: "application/json" });
    await upload();
    await btn("Cancel", page).press("Enter");
    await page.getByText("1 of 4 done", { exact: true }).waitFor();
    await upload();
    await btn("Replace board", page).press("Enter");
    await page.locator("#done").getByText("Gather pots", { exact: true }).waitFor();
    assert.ok((await download("Download board data", page)).buffer.equals(data.buffer));
    await btn("Undo", page).press("Enter");
    await page.getByText("1 of 4 done", { exact: true }).waitFor();
    await checkWidths(page);
    await page.close();

    await btn("Choose project").click();
    const project = p.getByLabel("Project file", { exact: true });
    await project.setInputFiles({
      name: "edited.html",
      mimeType: "text/html",
      buffer: Buffer.from(html.replace(title.split(" ")[0], "Changed")),
    });
    await p.locator(".project-file [role=alert]").waitFor();
    assert.equal(await btn("Open in Plan").count(), 0);
    await project.setInputFiles(where);
    await btn("Open in Plan").press("Enter");
    assert.equal(await p.getByLabel("Board name", { exact: true }).inputValue(), title);
    await btn("Preview board").click();
    await checks.waitFor();
    assert.equal(await preview.getAttribute("srcdoc"), html);

    await btn("Explore layouts").press("Enter");
    const across = p.getByRole("checkbox", { name: /Check all 18/ });
    await across.check();
    await btn("Save layout results").waitFor({ timeout: 90000 });
    await checkWidths(p);
    const options = p.locator(".layout-trials button");
    assert.equal(await options.count(), 18);
    await options.nth(6).press("Enter");
    const result = await download("Save layout results");
    const summary = JSON.parse(result.buffer);
    assert.equal(summary.selected, 6);
    assert.equal(summary.results.length, 18);
    assert.ok(
      summary.results.every(
        (r) => r.screens.length === 8 && r.screens.every((s) => s.taskPassed && s.overflow === 0),
      ),
    );
    assert.ok(!result.buffer.toString().includes(title));
    const expected = await p.locator('iframe[title="Live draft"]').getAttribute("srcdoc");
    assert.notEqual(expected, html);
    const screen = p.getByRole("combobox", { name: "Tested screen", exact: true });
    const live = p.frameLocator('iframe[title="Live draft"]');
    for (const [index, size] of summary.results[6].screens.entries()) {
      await screen.selectOption(String(index));
      await live
        .locator("html")
        .evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(true))));
      assert.deepEqual(await live.locator("html").evaluate(() => [innerWidth, innerHeight]), [
        size.width,
        size.height,
      ]);
    }
    await btn("Show original layout").press("Enter");
    assert.equal(await p.locator('iframe[title="Live draft"]').getAttribute("srcdoc"), html);
    await btn("Show selection").press("Enter");
    assert.equal(await p.locator('iframe[title="Live draft"]').getAttribute("srcdoc"), expected);
    await checkWidths(p);
    await btn("Use this layout").click();
    await checks.waitFor();
    assert.equal((await download("Download HTML")).buffer.toString(), expected);
    assert.deepEqual(errors, []);
    console.log(
      "Board tasks, data restore, HTML reopening, 18 layout trials, and exact download passed.",
    );
  } finally {
    await context.close();
  }
}

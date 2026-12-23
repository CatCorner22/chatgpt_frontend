import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export async function checkDirectory(browser, url) {
  const context = await browser.newContext({
    offline: true,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 850 },
  });
  const folder = await mkdtemp(join(tmpdir(), "focus-directory-"));
  try {
    const errors = [];
    await context.route(/^https?:/i, (route) => {
      errors.push("Unexpected request");
      return route.abort();
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    await page.goto(url);
    await button("New app").click();
    await page.getByLabel("App name", { exact: true }).fill("Keep my checklist");
    await button("Searchable directory").press("Enter");
    await page.getByLabel("Directory name", { exact: true }).fill("Town studios");
    const entries = page.getByLabel(/Directory entries/);
    const initial = await entries.inputValue();
    await page.locator(".directory-import summary").click();
    const pasted = page.getByLabel("Rows to preview");
    await pasted.fill("Name,Category\n,Arts");
    await page.getByText(/Row 2 .*Give this entry a name/).waitFor();
    assert.equal(await button("Replace entries").count(), 0);
    const sheet =
      'Name,Category,Details\n"Studio, 10",Music,"Piano, noon"\nCafé,Music,Evening\nStudio 2,Art,<b>Monday</b>';
    await pasted.fill(sheet);
    assert.equal(await page.locator(".paste-preview tbody tr").count(), 3);
    await page.setViewportSize({ width: 320, height: 690 });
    assert.ok(await fits());
    await button("Replace entries").press("Enter");
    assert.ok(!(await entries.inputValue()).includes(initial));
    await button("Undo import").press("Enter");
    assert.equal(await entries.inputValue(), initial);
    await pasted.fill(sheet);
    await button("Replace entries").press("Enter");
    await pasted.fill("Bare stage\t\tDawn");
    await button("Append rows").click();
    assert.ok((await entries.inputValue()).endsWith("Bare stage | Uncategorized | Dawn"));
    await entries.fill((await entries.inputValue()) + "\nYard");
    assert.equal(await button("Undo import").count(), 0);
    await button("Checklist").click();
    assert.equal(
      await page.getByLabel("App name", { exact: true }).inputValue(),
      "Keep my checklist",
    );
    await button("Searchable directory").click();
    await page.setViewportSize({ width: 1280, height: 850 });
    await button("Preview directory").click();
    const auto = page.getByRole("complementary", { name: "Automatic checks" });
    const preview = page.locator('iframe[title="Directory preview"]');
    const verifyChecks = async () => {
      await auto.waitFor();
      assert.equal(await auto.locator("li").count(), 8);
      assert.equal(
        await auto.locator("li").filter({ hasText: "Task passed" }).count(),
        8,
        await auto.textContent(),
      );
      assert.equal(await auto.locator("li").filter({ hasText: "No sideways scroll" }).count(), 8);
    };
    await verifyChecks();
    await button("Compare designs").press("Enter");
    for (const design of ["Studio", "Print"]) {
      if (design === "Print") await button("Print").click();
      const frame = page.frameLocator('iframe[title="' + design + ' comparison"]');
      const status = page.getByRole("region", { name: design + " design" }).getByRole("status");
      await frame.locator("#find").fill("never matches");
      await status.filter({ hasText: "Use Clear filters" }).waitFor();
      await frame.locator("#reset").press("Enter");
      await status.filter({ hasText: "All entries restored" }).waitFor();
    }
    await button("Use Print").click();
    await verifyChecks();
    if (await button("Preview repair").count()) await button("Preview repair").press("Enter");
    const chosen = await preview.getAttribute("srcdoc");
    assert.ok(
      chosen.includes("--print-ink") &&
        !chosen.includes("postMessage") &&
        !chosen.includes("data-trial"),
    );
    await page.reload();
    await verifyChecks();
    assert.equal(await preview.getAttribute("srcdoc"), chosen);
    const pending = page.waitForEvent("download");
    await button("Download HTML").click();
    const file = await pending;
    assert.equal(file.suggestedFilename(), "focus-directory.html");
    const local = join(folder, "focus-directory.html");
    await file.saveAs(local);
    assert.equal(await readFile(local, "utf8"), chosen);
    await page.goto(pathToFileURL(local).href);
    assert.equal(await page.locator("#results b").count(), 0);
    await page.getByText("<b>Monday</b>", { exact: true }).waitFor();
    const search = page.getByRole("searchbox", { name: "Search entries" });
    const category = page.getByRole("combobox", { name: "Category", exact: true });
    const order = page.getByRole("combobox", { name: "Sort by", exact: true });
    const count = page.locator("#count");
    for (const [width, height] of [
      [320, 640],
      [375, 700],
      [600, 360],
      [768, 640],
      [1280, 800],
    ]) {
      await page.setViewportSize({ width, height });
      assert.ok(await fits());
      await order.selectOption("name");
      assert.equal(await page.locator("#results li h2").first().textContent(), "Bare stage");
      await category.selectOption("Music");
      await search.pressSequentially("cafe");
      assert.equal(await count.innerText(), "1 of 5 entries");
      await search.pressSequentially("zz");
      await page.locator("#empty").waitFor();
      assert.ok(await fits());
      await button("Clear filters").press("Enter");
      assert.ok(await search.evaluate((el) => document.activeElement === el));
      assert.equal(await count.innerText(), "5 of 5 entries");
      assert.equal(await category.inputValue(), "");
      assert.equal(await order.inputValue(), "default");
      assert.equal(await page.locator("#results li h2").first().textContent(), "Studio, 10");
    }
    assert.deepEqual(errors, []);
    console.log(
      "Directory import, undo, comparison, restoration, and actual offline download passed at five sizes.",
    );
  } finally {
    await context.close();
    await rm(folder, { recursive: true, force: true });
  }
}

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Exercise real interactions in the isolated comparison frames and the
// exact file selected on return. Use a fresh storage context for each route.
export async function checkDesigns(browser, url) {
  for (const kind of ["app", "website"]) {
    const app = kind === "app";
    const context = await browser.newContext({
      offline: true,
      serviceWorkers: "block",
      reducedMotion: "reduce",
      viewport: { width: 1280, height: 850 },
    });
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
      const preview = page.locator('iframe[title$=" preview"]');
      const auto = page.getByRole("complementary", { name: "Automatic checks" });
      const frame = (name) => page.frameLocator('iframe[title="' + name + ' comparison"]');
      const status = (name) =>
        page.getByRole("region", { name: name + " design" }).getByRole("status");
      const getFile = async (name) => {
        const pending = page.waitForEvent("download");
        await button(name).click();
        return readFile(await (await pending).path(), "utf8");
      };
      await page.goto(url);
      await button("New " + kind).click();
      const title = app ? "Fresh coffee station" : "Spring fair schedule";
      await page.getByLabel(app ? "App name" : "Website name", { exact: true }).fill(title);
      if (app)
        await page
          .getByLabel(/Checklist items/)
          .fill("Grind beans\nPrepare mugs\nBoil water\nBrew");
      await button("Preview " + kind).click();
      await auto.waitFor();
      if (app) await button("Preview repair").press("Enter");
      const initial = await preview.getAttribute("srcdoc");
      await button("Compare designs").press("Enter");
      assert.equal(await page.evaluate(() => document.activeElement.id), "compare-title");
      assert.equal(await button("Download HTML").count(), 0);
      for (const name of ["Classic", "Studio"]) {
        const trial = frame(name);
        await trial.getByRole("heading", { name: title }).waitFor();
        if (app) {
          assert.ok(
            await trial
              .locator("form")
              .evaluate((el) => el.previousElementSibling?.tagName === "UL"),
          );
          await trial.getByRole("checkbox").first().press("Space");
          assert.equal(await status(name).innerText(), "Add an item");
          const input = trial.getByLabel("New item");
          await input.fill("  ");
          await input.press("Enter");
          assert.equal(await status(name).innerText(), "Add an item");
          await input.fill("Private trial entry");
          await input.press("Enter");
          await status(name).filter({ hasText: "Check the new item" }).waitFor();
          await trial.getByRole("checkbox", { name: "Private trial entry" }).press("Space");
        } else {
          await trial.locator('a[href="#top"]').press("Enter");
          assert.equal(await status(name).innerText(), "Go to Details");
          await trial.locator('a[href="#details"]').press("Enter");
          await status(name).filter({ hasText: "Use Back to top" }).waitFor();
          await trial.locator('a[href="#top"]').press("Enter");
        }
        await status(name)
          .filter({ hasText: app ? "New item checked" : "Returned from Details" })
          .waitFor();
      }
      await page.locator(".comparison-explainer summary").click();
      assert.equal(await page.locator(".comparison-explainer tbody tr").count(), 8);
      await page.locator(".comparison-explainer summary").click();
      const answers = page.getByRole("group", { name: "Which makes the next step clearer?" });
      await answers.getByRole("radio", { name: "Studio" }).check();
      const note = await getFile("Save comparison");
      assert.ok(note.includes("Which makes the next step clearer?  Studio"));
      assert.ok(!note.includes(title) && !note.includes("Private trial entry"));
      assert.equal(note.split(app ? "New item checked" : "Returned from Details").length, 3);
      await button("Phone").click();
      if (app)
        assert.equal(
          await frame("Studio").getByRole("checkbox", { name: "Private trial entry" }).isChecked(),
          true,
        );
      await page.setViewportSize({ width: 320, height: 710 });
      await button("Landscape").click();
      await button("B · Studio").click();
      const metrics = await frame("Studio")
        .locator("html")
        .evaluate(() => [innerWidth, innerHeight]);
      assert.deepEqual(metrics, [600, 360]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await button("Print").click();
      assert.equal(await answers.getByRole("radio", { name: "Undecided" }).isChecked(), true);
      await button("B · Print").click();
      await frame("Print").getByRole("heading", { name: title }).waitFor();
      assert.equal(await status("Print").innerText(), app ? "Add an item" : "Go to Details");
      await button("Keep Classic").press("Enter");
      assert.equal(
        await button("Compare designs").evaluate((el) => document.activeElement === el),
        true,
      );
      assert.equal(await getFile("Download HTML"), initial);
      await button("Compare designs").click();
      const look = app ? "Studio" : "Print";
      if (!app) await button("Print").click();
      await button("B · " + look).click();
      await button("Use " + look).click();
      await auto.waitFor();
      const selected = await preview.getAttribute("srcdoc");
      assert.notEqual(selected, initial);
      assert.ok(selected.includes(app ? "--studio-bright" : "--print-ink"));
      assert.ok(!selected.includes("postMessage") && !selected.includes("data-trial"));
      assert.equal(await getFile("Download HTML"), selected);
      await page.reload();
      await auto.waitFor();
      assert.equal(await preview.getAttribute("srcdoc"), selected);
      assert.equal(await page.locator("iframe").count(), 1);
      await button("Choose project").click();
      await button(app ? "New website" : "New app").click();
      await button(app ? "Preview website" : "Preview app").click();
      await auto.waitFor();
      assert.ok((await page.locator(".current-look").innerText()).includes("Classic"));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  console.log(
    "Design trials passed for both routes, including keyboard tasks, private notes, cancellation, adoption, and reload.",
  );
}

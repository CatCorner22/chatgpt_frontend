import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function checkProjects(browser, root, url) {
  const c = await browser.newContext({
    offline: true,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 860 },
  });
  const errors = [];
  try {
    await c.route(/^https?:/i, (r) => {
      errors.push("External request");
      return r.abort();
    });
    const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(18000);
    const button = (name) => p.getByRole("button", { name, exact: true });
    const draft = p.locator('iframe[title="Live draft"]');
    const chosen = p.locator('iframe[title="New website preview"]');
    const auto = p.getByRole("complementary", { name: "Automatic checks" });
    const noOverflow = async () =>
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const download = async (name) => {
      const pending = p.waitForEvent("download");
      await button(name).press("Enter");
      const file = await pending;
      return {
        buffer: await readFile(await file.path()),
        name: file.suggestedFilename(),
        mimeType: "application/json",
      };
    };
    await p.goto(url);
    await button("New website").click();
    const name = p.getByLabel("Website name", { exact: true });
    const title = "Market & studio";
    await name.fill(title);
    await button("Split").press("Enter");
    await button("Print").click();
    await p.getByLabel("Heading type").selectOption("Sans");
    const cover = p.getByLabel("Cover photo file");
    await cover.setInputFiles({
      name: "broken.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("Bad image"),
    });
    await p.locator(".photo-edit [role=alert]").waitFor();
    await cover.setInputFiles(join(root, "public/brand/reverie-map-guide.webp"));
    const alt = 'Map <legend> "studio" & downtown';
    await p.getByLabel("Photo description").fill(alt);
    await p.getByLabel("Keep in view").selectOption("Fit");
    await button("Remove photo").click();
    await button("Undo").click();
    assert.equal(await p.getByLabel("Photo description").inputValue(), alt);
    await button("Redo").click();
    assert.equal(await button("Remove photo").count(), 0);
    await button("Undo").click();
    await button("Mobile view").press("Enter");
    const live = p.frameLocator('iframe[title="Live draft"]');
    await live.locator("img.cover-photo").waitFor();
    assert.equal(await live.locator("html").evaluate(() => innerWidth), 390);
    await button("Desktop view").press("Enter");
    assert.equal(await live.locator("html").evaluate(() => innerWidth), 1100);
    await p.setViewportSize({ width: 320, height: 640 });
    await noOverflow();
    await p.setViewportSize({ width: 1280, height: 860 });
    const saved = await download("Save project");
    assert.match(saved.name, /\.focus\.json$/);
    const state = JSON.parse(saved.buffer.toString());
    assert.equal(state.draft.photo.alt, alt);
    assert.equal(state.draft.focal, "Fit");
    assert.equal(state.draft.typeface, "Sans");
    assert.equal(state.draft.layout, "Split");
    assert.ok(state.draft.photo.src.startsWith("data:image/jpeg;base64,"));
    await button("Preview website").click();
    await auto.waitFor();
    const original = await chosen.getAttribute("srcdoc");
    const preview = p.frameLocator('iframe[title="New website preview"]');
    assert.ok(
      await preview
        .locator("img")
        .evaluate(
          (el) =>
            el.complete && el.naturalWidth > 0 && getComputedStyle(el).objectFit === "contain",
        ),
    );
    assert.equal(await preview.locator("img").getAttribute("alt"), alt);
    assert.ok(
      await preview
        .locator("main")
        .evaluate(
          (el) =>
            getComputedStyle(el).display === "grid" &&
            el.querySelector("section").getBoundingClientRect().left >
              el.querySelector("h1").getBoundingClientRect().right,
        ),
    );
    assert.equal((await download("Download HTML")).buffer.toString(), original);
    await button("Edit plan").click();
    await name.fill("A different project");
    await button("Choose project").click();
    const input = p.getByLabel("Project file", { exact: true });
    await input.setInputFiles({ ...saved, buffer: Buffer.from('{"format":"untrusted"}') });
    await p.locator(".project-file [role=alert]").waitFor();
    assert.equal(await button("Open in Plan").count(), 0);
    await input.setInputFiles(saved);
    await button("Cancel").press("Enter");
    await input.setInputFiles(saved);
    assert.equal(
      JSON.parse((await download("Save current draft")).buffer.toString()).draft.title,
      "A different project",
    );
    await button("Open in Plan").press("Enter");
    assert.equal(await name.inputValue(), title);
    await button("Undo").press("Enter");
    assert.equal(await name.inputValue(), "A different project");
    await button("Redo").press("Enter");
    assert.equal(await name.inputValue(), title);
    await p.reload();
    assert.equal(await p.getByLabel("Photo description").inputValue(), alt);
    await button("Preview website").click();
    await auto.waitFor();
    assert.equal(await chosen.getAttribute("srcdoc"), original);
    await button("Explore layouts").press("Enter");
    await button("Cancel layout checks").press("Enter");
    assert.equal(await chosen.getAttribute("srcdoc"), original);
    await button("Explore layouts").click();
    await button("Keep current layout").waitFor({ timeout: 60000 });
    const options = p.locator(".layout-trials button");
    assert.equal(await options.count(), 6);
    await options.nth(1).press("Enter");
    await p.setViewportSize({ width: 320, height: 660 });
    await noOverflow();
    await draft.waitFor();
    const expected = await draft.getAttribute("srcdoc");
    assert.notEqual(expected, original);
    await button("Use this layout").click();
    await auto.waitFor();
    assert.equal(await chosen.getAttribute("srcdoc"), expected);
    assert.equal((await download("Download HTML")).buffer.toString(), expected);
    assert.equal(await p.locator("iframe").count(), 1);
    assert.deepEqual(errors, []);
    console.log(
      "Live draft, image, history, project round trip, all six layouts, and exact offline download passed.",
    );
  } finally {
    await c.close();
  }
}

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { checkDownloadedTask } from "./keyboard-smoke.mjs";
import { checkDesigns } from "./design-smoke.mjs";
import { checkDirectory } from "./directory-smoke.mjs";
import { checkProjects } from "./project-smoke.mjs";
import { checkBoard } from "./board-smoke.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const url = pathToFileURL(
  join(root, "artifacts/personal-workbench/Focus-Personal-Workbench.html"),
).href;
const scratch = await mkdtemp(join(tmpdir(), "focus-personal-"));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1,[::1]" },
  args: [
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--disable-crash-reporter",
    "--disable-breakpad",
    "--no-first-run",
  ],
});
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const external = [];
  const errors = [];
  await context.route(/^https?:/i, async (route) => {
    external.push(route.request().url());
    await route.abort();
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const step = async (name) => {
    const active = page
      .getByRole("navigation", { name: "Garden Path" })
      .locator('[aria-current="step"]');
    assert.equal(await active.count(), 1);
    assert.ok((await active.innerText()).includes(name));
  };
  await button("New app").waitFor();
  await step("Project");
  await page.getByRole("img", { name: "Reverie reading her map." }).evaluate((img) => img.decode());
  for (const kind of ["app", "website"]) {
    await button("New " + kind).press("Enter");
    await step("Plan");
    const title = "Summer & spring <" + kind + ">";
    await page.getByLabel(kind === "app" ? "App name" : "Website name").fill(title);
    await button("Preview " + kind).click();
    await step("Preview");
    await page.reload();
    await page.getByRole("complementary", { name: "Automatic checks" }).waitFor();
    assert.equal(await page.locator("iframe").count(), 1, "Test frames should be gone");
    assert.equal(await page.locator(".starter-check li").count(), 8);
    assert.equal(
      await page.locator(".starter-check li").filter({ hasText: "Task passed" }).count(),
      8,
    );
    await button("Phone").click();
    const preview = page.frameLocator("iframe");
    await preview.getByRole("heading", { name: title }).waitFor();
    const pending = page.waitForEvent("download");
    await button("Download HTML").click();
    const exported = await pending;
    assert.equal(
      await readFile(await exported.path(), "utf8"),
      await page.locator("iframe").getAttribute("srcdoc"),
    );
    const file = join(scratch, exported.suggestedFilename());
    await exported.saveAs(file);
    const opened = await page.context().newPage();
    opened.on("pageerror", (error) => errors.push(error.message));
    await opened.setViewportSize({ width: 320, height: 740 });
    await opened.goto(pathToFileURL(file).href);
    for (const target of [preview, opened]) {
      await target.getByRole("heading", { name: title }).waitFor();
      if (kind === "app") {
        const input = target.getByLabel("New item");
        await input.fill("Bring a hat");
        await input.press("Enter");
        await target.getByRole("checkbox", { name: "Bring a hat" }).check();
        await target.getByText("1 of 4 complete").waitFor();
      } else {
        await target.getByText("See details", { exact: false }).press("Enter");
        assert.ok(await target.locator("#details").evaluate((el) => el === document.activeElement));
        const summary = target.getByText("Where to start");
        assert.equal(await summary.evaluate((el) => getComputedStyle(el).display), "list-item");
        await summary.press("Enter");
        await target.getByText(/Find our guide/).waitFor();
      }
      assert.ok(await target.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth));
    }
    await button("Edit plan").click();
    const longTitle =
      "Community gathering for neighbors interested in local conservation and stewardship";
    await page.getByLabel(kind === "app" ? "App name" : "Website name").fill(longTitle);
    if (kind === "app")
      await page
        .getByLabel(/Checklist items/)
        .fill(Array.from({ length: 12 }, (_, i) => "Task " + (i + 1)).join("\n"));
    await button("Preview " + kind).press("Enter");
    await button("Preview repair").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.tagName), "H1");
    const original = await page.locator("iframe").getAttribute("srcdoc");
    await button("Preview repair").press("Enter");
    const repaired = await page.locator("iframe").getAttribute("srcdoc");
    assert.notEqual(original, repaired);
    assert.ok(!repaired.includes("postMessage"));
    await button("Landscape").press("Enter");
    await preview.getByRole("heading", { name: longTitle }).waitFor();
    assert.deepEqual(
      await preview.locator("html").evaluate((el) => [innerWidth, innerHeight, el.scrollWidth]),
      [600, 360, 600],
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await button("Show original").press("Enter");
    assert.equal(await page.locator("iframe").getAttribute("srcdoc"), original);
    await button("Preview repair").click();
    await button("Continue to review").click();
    await button("Back to preview").click();
    await button("Show original").waitFor();
    assert.equal(await page.locator("iframe").getAttribute("srcdoc"), repaired);
    const next = page.waitForEvent("download");
    await button("Download HTML").click();
    const revision = await next;
    const revisedFile = join(scratch, "revised-" + kind + ".html");
    await revision.saveAs(revisedFile);
    assert.equal(await readFile(revisedFile, "utf8"), repaired);
    await opened.goto(pathToFileURL(revisedFile).href);
    await opened.getByRole("heading", { name: longTitle }).waitFor();
    const action = kind === "app" ? "form button" : "a[href='#details']";
    for (const [width, height] of [
      [320, 640],
      [599, 640],
      [600, 640],
      [600, 360],
      [768, 640],
      [844, 390],
      [915, 412],
      [1024, 600],
      [1280, 800],
    ]) {
      await opened.setViewportSize({ width, height });
      assert.ok(
        await opened
          .locator(action)
          .evaluate(
            (el) =>
              el.getBoundingClientRect().bottom <= innerHeight &&
              document.documentElement.scrollWidth <= innerWidth &&
              Math.ceil(document.querySelector("h1").getBoundingClientRect().height) <=
                innerHeight * 0.35,
          ),
        `${kind} repair at ${width} × ${height}`,
      );
    }
    await opened.setViewportSize({ width: 320, height: 640 });
    if (kind === "app") {
      assert.equal(await opened.getByRole("checkbox").count(), 12);
      const input = opened.getByLabel("New item");
      await input.fill("   ");
      await input.press("Enter");
      assert.equal(await opened.getByRole("checkbox").count(), 12);
      await input.fill("Take pictures");
      await input.press("Enter");
      await opened.getByRole("checkbox", { name: "Take pictures" }).press("Space");
      await opened.getByText("1 of 13 complete").waitFor();
    } else {
      await opened.locator(action).press("Enter");
      await opened.getByText("Where to start").press("Enter");
      await opened.getByText(/Find our guide/).waitFor();
      await opened.locator("a[href='#top']").press("Enter");
      assert.equal(await opened.evaluate(() => document.activeElement.id), "top");
    }
    // Increased spacing can force extra lines. Scrolling down is fine.
    await opened.addStyleTag({
      content: `*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}
        p{margin-bottom:2em!important}`,
    });
    for (const [width, height] of [
      [320, 640],
      [544, 360],
      [600, 360],
    ]) {
      await opened.setViewportSize({ width, height });
      assert.ok(await opened.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth));
      await opened.locator(action).scrollIntoViewIfNeeded();
      assert.ok(
        await opened.locator(action).evaluate((el) => {
          const b = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
        }),
      );
    }
    await opened.close();
    await button("Continue to review").click();
    await step("Review");
    await button("Choose project").click();
  }
  await button("Edit existing app or website").click();
  await step("Trial plan");
  const task = "Check whether the visitor can join the Field Notes list.";
  await page.getByLabel("Task to try in the preview").fill(task);
  await page.getByLabel("Color palette").selectOption("Forest green");
  await button("Use this plan").click();
  await page.reload();
  await button("Edit design and plan").click();
  assert.equal(await page.getByLabel("Task to try in the preview").inputValue(), task);
  assert.equal(await page.getByLabel("Color palette").inputValue(), "Forest green");
  await button("Use this plan").click();
  await step("Source and proposal");
  await button("Revision review").click();
  await page.getByLabel("Search chapters").fill("39m");
  const chapter = page.getByRole("button", { name: /Chapter 39m/i });
  await chapter.click();
  assert.equal(await chapter.getAttribute("aria-pressed"), "true");
  await page.getByLabel("Task to repeat").fill("Join the local Field Notes list");
  await page.getByRole("button", { name: "Start review" }).click();
  await page.getByRole("heading", { name: "Join the local Field Notes list" }).waitFor();
  await button("Start a different task").press("Enter");
  assert.ok(
    await page.getByLabel("Task to repeat").evaluate((el) => el === document.activeElement),
  );
  await button("Keep current review").press("Enter");
  assert.ok(await button("Start a different task").evaluate((el) => el === document.activeElement));
  await button("First untested check").click();
  const manual = page.getByLabel("Phone Keyboard completion Baseline");
  assert.ok(await manual.evaluate((el) => el === document.activeElement));
  await manual.selectOption("pass");
  await page.getByText("Measure a local preview", { exact: true }).click();
  const captureId = (await page.locator(".capture-tools pre").innerText()).match(
    /375 1280 ([0-9a-f-]{36}) baseline 1 /,
  )?.[1];
  assert.ok(captureId);
  const reading = (width) => ({ viewportWidth: width, scrollWidth: width, pageErrorCount: 0 });
  const file = {
    name: "example.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "focus-preview-v2",
        captureId,
        phase: "baseline",
        attempt: 1,
        widths: { phone: 375, desktop: 1280 },
        measurements: { phone: reading(375), desktop: reading(1280) },
      }),
    ),
  };
  const capture = page.getByLabel("Import capture JSON");
  await capture.setInputFiles(file);
  await button("Keep current checks").click();
  assert.equal(await manual.inputValue(), "pass");
  await capture.setInputFiles(file);
  await button("Replace checks").click();
  assert.equal(await manual.inputValue(), "untested");
  await page.getByLabel("Apply capture to").selectOption("revision");
  await capture.setInputFiles(file);
  await page.getByText(/another phase or attempt/).waitFor();
  assert.equal(
    await page.getByLabel("Phone Horizontal overflow Revision").inputValue(),
    "untested",
  );
  await button("Back to source and proposal").click();

  async function download(button) {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: button }).click();
    const result = await pending;
    return JSZip.loadAsync(await readFile(await result.path()));
  }

  const sample = await download("Download example ZIP");
  const sources = ["src/FieldNotes.tsx", "src/FieldNotes.module.css"];
  const project = join(scratch, "project");
  const originals = [];
  await mkdir(join(project, "src"), { recursive: true });
  for (const path of sources) {
    const bytes = await sample.file(path).async("nodebuffer");
    originals.push(bytes);
    await writeFile(join(project, path), bytes);
  }
  await page.getByLabel("What runs this page?").selectOption("vite");
  await page.getByLabel("Page file path in the project").fill(sources[0]);
  await page.getByLabel("Style file path in the project").fill(sources[1]);
  await page
    .getByLabel("Page file (.tsx)", { exact: true })
    .setInputFiles(join(project, sources[0]));
  await page
    .getByLabel("Matching style file (.module.css)", { exact: true })
    .setInputFiles(join(project, sources[1]));
  await page.getByRole("button", { name: "Check whether this page is supported" }).click();
  await page.getByRole("heading", { name: "Source shape recognized" }).waitFor();
  await page.getByRole("checkbox", { name: /These are the page parts/ }).check();
  await page.getByRole("button", { name: "Prepare proposed edits" }).click();
  const proposal = await download("Download proposed code change");
  const pack = join(scratch, "bundle");
  await mkdir(pack);
  for (const entry of Object.values(proposal.folder("focus-source-trial").files)) {
    if (entry.dir) continue;
    assert.equal(entry.name, "focus-source-trial/" + basename(entry.name));
    await writeFile(join(pack, basename(entry.name)), await entry.async("nodebuffer"));
  }
  for (const [program, action] of [
    ["verify", "before"],
    ["apply", "apply"],
    ["verify", "after"],
    ["apply", "undo"],
    ["verify", "before"],
  ]) {
    execFileSync(process.execPath, [join(pack, program + ".mjs"), action, project], { cwd: pack });
  }
  for (const [index, path] of sources.entries())
    assert.deepEqual(await readFile(join(project, path)), originals[index]);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "Workbench overflow at " + width,
    );
  }
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  await checkDownloadedTask(browser, root, url);
  await checkDesigns(browser, url);
  await checkDirectory(browser, url);
  await checkProjects(browser, root, url);
  await checkBoard(browser, url, scratch);
  console.log("Starter tasks, repair, restoration, and download checks passed.");
  console.log("The offline file produced a proposal and restored both example sources.");
} finally {
  await browser.close();
  await rm(scratch, { recursive: true, force: true });
}

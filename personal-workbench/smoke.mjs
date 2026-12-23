import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import JSZip from "jszip";
import { chromium } from "playwright-core";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const url = pathToFileURL(
  join(root, "artifacts/personal-workbench/Focus-Personal-Workbench.html"),
).href;
const scratch = await mkdtemp(join(tmpdir(), "focus-personal-"));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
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
        await target.getByText("See details", { exact: false }).click();
        await target.getByText("Where to start").press("Enter");
        await target.getByText(/Find our guide/).waitFor();
      }
      assert.ok(await target.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth));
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
  console.log("The offline file produced a proposal and restored both example sources.");
} finally {
  await browser.close();
  await rm(scratch, { recursive: true, force: true });
}

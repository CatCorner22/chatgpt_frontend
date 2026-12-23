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
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const external = [];
  const errors = [];
  await page.route(/^https?:/i, async (route) => {
    external.push(route.request().url());
    await route.abort();
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);
  await page.getByRole("heading", { name: /Try a design on/ }).waitFor();
  await page.getByRole("img", { name: "Reverie reading her map." }).evaluate((img) => img.decode());
  await page.getByLabel("Search chapters").fill("39m");
  const chapter = page.getByRole("button", { name: /Chapter 39m/i });
  await chapter.click();
  assert.equal(await chapter.getAttribute("aria-pressed"), "true");
  await page.getByLabel("Task to repeat").fill("Join the local Field Notes list");
  await page.getByRole("button", { name: "Start review" }).click();
  await page.getByRole("heading", { name: "Join the local Field Notes list" }).waitFor();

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

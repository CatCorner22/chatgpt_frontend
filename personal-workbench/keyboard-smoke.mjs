import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";

export async function checkDownloadedTask(browser, root, url) {
  const parent = join(root, "artifacts");
  await mkdir(parent, { recursive: true });
  const directory = await mkdtemp(join(parent, "keyboard-test-"));
  const context = await browser.newContext({
    offline: true,
    viewport: { width: 320, height: 720 },
  });
  const errors = [];
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  const server = createServer((request, response) => {
    const revised = request.url === "/revision";
    response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html>
      <button type="button" onclick="document.querySelector('p').hidden=false">Show hours</button>
      <p hidden>Open until six</p>
      <script>if (!${revised} && innerWidth < 500) document.querySelector("button").disabled=true;</script>`);
  });
  try {
    await new Promise((resolve, reject) =>
      server.once("error", reject).listen(0, "127.0.0.1", resolve),
    );
    const origin = "http://127.0.0.1:" + server.address().port;
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(url);
    await button("Revision review").click();
    await page.getByLabel("Task to repeat").fill("Find the closing time");
    await page.getByLabel("Test one action by keyboard").check();
    await page.getByLabel("Exact accessible name").fill("Show hours");
    await page.getByLabel("Exact text that should appear").fill("Open until six");
    await button("Start review").click();
    await page.getByText("Measure a local preview", { exact: true }).click();
    for (const name of ["Download capture script", "Download keyboard task"]) {
      const next = page.waitForEvent("download");
      await button(name).click();
      const download = await next;
      const filename = download.suggestedFilename();
      assert.ok(["capture-preview.mjs", "focus-task.json"].includes(filename));
      await download.saveAs(join(directory, filename));
    }
    const { captureId } = JSON.parse(await readFile(join(directory, "focus-task.json"), "utf8"));
    const file = page.getByLabel("Import capture JSON");
    for (const phase of ["baseline", "revision"]) {
      await page.getByLabel("Apply capture to").selectOption(phase);
      const command = await page.locator(".capture-tools pre").innerText();
      assert.ok(command.includes(captureId + " " + phase + " 1 --try-keyboard"));
      const { stdout } = await promisify(execFile)(
        process.execPath,
        [
          "capture-preview.mjs",
          origin + "/" + phase,
          "375",
          "1280",
          captureId,
          phase,
          "1",
          "--try-keyboard",
        ],
        { cwd: directory, timeout: 35000, windowsHide: true },
      );
      const readings = JSON.parse(stdout).measurements;
      assert.equal(readings.phone.journey.status, phase === "baseline" ? "failed" : "passed");
      assert.equal(readings.desktop.journey.status, "passed");
      await file.setInputFiles({
        name: "test.json",
        mimeType: "application/json",
        buffer: Buffer.from(stdout),
      });
      await page.getByText(new RegExp("Imported " + phase + " overflow")).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.reload();
    const results = page.getByRole("region", { name: "Keyboard task results" });
    await results.getByText("The control was disabled.").waitFor();
    assert.equal(await results.getByText("Passed", { exact: true }).count(), 3);
    assert.equal(
      await page.getByLabel("Phone Keyboard completion Revision").inputValue(),
      "untested",
    );
    assert.ok(await button("Use revision as next baseline").isDisabled());
    assert.deepEqual(errors, []);
    console.log(
      "Downloaded task detected a disabled phone button, verified the repair, and kept human checks separate.",
    );
  } finally {
    await context.close();
    server.close();
    await rm(directory, { force: true, recursive: true });
  }
}

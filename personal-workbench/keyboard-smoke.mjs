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
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    if (request.url.startsWith("/form/")) {
      const mode = request.url.slice(6);
      response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html>
        <form novalidate ${mode === "action" ? 'action="/sent"' : ""}>
          <label>Email address <input type="email"></label>
          <button type="submit">Join the list</button>
          <div role="alert"></div><div role="status"></div>
        </form>
        <script>
          const mode = ${JSON.stringify(mode)};
          const field = document.querySelector("input");
          const error = document.querySelector("[role=alert]");
          const success = document.querySelector("[role=status]");
          if (mode === "early") field.oninput = () => success.textContent = "Joined.";
          document.querySelector("form").onsubmit = event => {
            event.preventDefault();
            if (mode === "network") fetch("/sent").catch(() => {});
            if (!field.value && mode !== "blank") {
              error.textContent = "Enter an email.";
            } else if (field.value === "reader@example.test" || mode === "blank") {
              if (mode !== "baseline" || innerWidth >= 500) error.textContent = "";
              success.textContent = "Joined.";
            }
          };
        </script>`);
      return;
    }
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
    await checkRecovery(page, button, directory, origin);
    assert.ok(!requests.some((url) => url.startsWith("/sent")));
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

async function checkRecovery(page, button, directory, origin) {
  await button("Start a different task").click();
  await page.getByLabel("Task to repeat").fill("Correct a missing email address");
  await page.getByLabel("Test one action by keyboard").check();
  await page.getByLabel("Control type").selectOption("recovery");
  await page.getByLabel("Field’s exact accessible name").fill("Email address");
  await page.getByLabel("Submit button’s exact accessible name").fill("Join the list");
  await page.getByLabel("Exact error after the blank attempt").fill("Enter an email.");
  await page.getByLabel("Exact confirmation after correction").fill("Joined.");
  await button("Start review").click();
  const tools = page.locator(".capture-tools");
  if (!(await tools.evaluate((el) => el.open))) await tools.locator("summary").click();
  const next = page.waitForEvent("download");
  await button("Download keyboard task").click();
  await (await next).saveAs(join(directory, "focus-task.json"));
  const { captureId } = JSON.parse(await readFile(join(directory, "focus-task.json"), "utf8"));
  const invoke = (mode, phase, flags = ["--try-keyboard", "--try-recovery"]) =>
    promisify(execFile)(
      process.execPath,
      [
        "capture-preview.mjs",
        origin + "/form/" + mode,
        "375",
        "1280",
        captureId,
        phase,
        "1",
        ...flags,
      ],
      { cwd: directory, timeout: 35000, windowsHide: true },
    );
  await assert.rejects(
    invoke("baseline", "baseline", ["--try-keyboard"]),
    /flags from this review/,
  );
  for (const phase of ["baseline", "revision"]) {
    await page.getByLabel("Apply capture to").selectOption(phase);
    assert.ok(
      (await tools.locator("pre").innerText()).includes(phase + " 1 --try-keyboard --try-recovery"),
    );
    const { stdout } = await invoke(phase, phase);
    assert.ok(!stdout.includes("reader@example.test"));
    const { phone, desktop } = JSON.parse(stdout).measurements;
    assert.equal(phone.journey.reason, phase === "baseline" ? "stale-error" : "recovered");
    assert.equal(desktop.journey.reason, "recovered");
    await page.getByLabel("Import capture JSON").setInputFiles({
      name: "recovery.json",
      mimeType: "application/json",
      buffer: Buffer.from(stdout),
    });
    await page.getByText(new RegExp("Imported " + phase + " overflow")).waitFor();
  }
  await page.reload();
  const results = page.getByRole("region", { name: "Keyboard task results" });
  await results
    .getByText("The confirmation appeared while the error was still on the page.")
    .waitFor();
  assert.equal(await results.getByText("Passed", { exact: true }).count(), 3);
  assert.equal(await page.getByLabel("Phone Error recovery Revision").inputValue(), "untested");
  assert.ok(await button("Use revision as next baseline").isDisabled());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  for (const [mode, reason] of [
    ["blank", "accepted-blank"],
    ["early", "already-present"],
    ["action", "unsafe"],
    ["network", "unsafe"],
  ]) {
    const { stdout } = await invoke(mode, "revision");
    for (const sample of Object.values(JSON.parse(stdout).measurements))
      assert.equal(sample.journey.reason, reason, mode);
  }
  console.log(
    "Form recovery detected stale phone errors, confirmed correction, and rejected premature success and network requests.",
  );
}

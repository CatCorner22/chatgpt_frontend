import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import JSZip from "jszip";
import { browserName, launchTestBrowser } from "./browser-engine.mjs";

const build = fileURLToPath(new URL("build-price-comprehension-pilot.mjs", import.meta.url));
execFileSync(process.execPath, [build, "--check"]);
const root = new URL("../examples/price-comprehension/", import.meta.url);
const archive = await JSZip.loadAsync(
  await readFile(new URL("Focus-Price-Comprehension-Pilot.zip", root)),
  {
    checkCRC32: true,
  },
);
const members = [
  "START-HERE.txt",
  "pages/cedar.html",
  "pages/linden.html",
  "tally.csv",
  "score.html",
];
assert.deepEqual(Object.keys(archive.files).sort(), [...members].sort());
// Keep the calibrated stimulus and the original worksheet compatible with earlier visits.
const originals = {
  "pages/cedar.html": "3075cb6ca352270cd724d624c7b4a18efe84ed3fda8f9c41379c8983fcdf2445",
  "pages/linden.html": "9ae74ff19a3df50f63f14efd09177f29857b41daa7704f388fafc2d445586958",
  "tally.csv": "2a68b65948314667b33d4ed1b04a29fbe981789de14cf42fb51e91d13c22e418",
};
const dir = await mkdtemp(join(tmpdir(), "focus-read-price-tally-"));
let browser;
try {
  await mkdir(join(dir, "pages"));
  for (const name of members) {
    const bytes = await archive.file(name).async("nodebuffer");
    if (Object.hasOwn(originals, name)) {
      assert.equal(createHash("sha256").update(bytes).digest("hex"), originals[name], name);
    }
    await writeFile(join(dir, name), bytes);
  }
  const blank = await readFile(join(dir, "tally.csv"), "utf8");
  const [header] = blank.split("\n");
  browser = await launchTestBrowser();
  const context = await browser.newContext({
    offline: true,
    viewport: { width: 320, height: 812 },
  });
  const outbound = [];
  const errors = [];
  context.on("request", (request) => {
    if (/^(https?|wss?):/.test(request.url())) outbound.push(request.url());
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const localPath = join(dir, "score.html");
  const fileUrl = pathToFileURL(localPath).href;
  let source = "local file";
  if (browserName === "chromium") {
    const probe = await context.newPage();
    try {
      await probe.goto(fileUrl);
    } catch (issue) {
      // Some managed Chromium policies disable all file: navigation. Keep the test offline
      // and open the exact extracted document on a fresh, empty page in that case.
      if (!String(issue).includes("ERR_BLOCKED_BY_ADMINISTRATOR")) throw issue;
      source = "extracted HTML bytes (managed file access disabled)";
    } finally {
      await probe.close();
    }
  }
  async function openScorer() {
    if (source === "local file") return page.goto(fileUrl);
    await page.goto("about:blank");
    await page.setContent(await readFile(localPath, "utf8"));
  }
  await openScorer();
  const picker = page.getByLabel("Choose a tally file (.csv)");
  const status = page.getByRole("status");
  const alert = page.getByRole("alert");
  const report = page.getByRole("region", { name: "Results by page and device" });
  async function choose(text) {
    await picker.setInputFiles({
      name: "tally.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(text),
    });
  }
  async function reject(text, message) {
    await choose(text);
    await alert.filter({ hasText: message }).waitFor();
    assert.equal(await report.isVisible(), false, "An invalid tally cannot have a report");
    assert.equal(
      await page.getByRole("article").count(),
      0,
      "An earlier score cannot remain visible",
    );
  }
  await picker.setInputFiles(join(dir, "tally.csv"));
  await status.filter({ hasText: "No sessions recorded" }).waitFor();
  assert.equal(await report.isVisible(), false);

  const valid =
    "\uFEFF" +
    [
      header,
      'cedar,"Phone, portrait",5,1,1,1,1,1',
      'linden,"Phone, portrait",3,2,1,,,',
      "cedar,laptop,1,,1,,,",
      "linden,laptop,0,0,0,0,0,0",
    ].join("\r\n");
  await choose(valid);
  await report.waitFor();
  const cards = page.getByRole("article");
  assert.equal(await cards.count(), 4);
  const first = cards.filter({
    has: page.getByRole("heading", { name: "Cedar · Phone, portrait", exact: true }),
  });
  assert.match(await first.innerText(), /1 of 5 correct without help \(20%\)/);
  assert.deepEqual(await first.locator("dt").allTextContents(), [
    "Correct without help",
    "Incorrect without help",
    "Unsure without help",
    "Asked for help first",
    "Left without answering",
  ]);
  assert.deepEqual(await first.locator("dd").allTextContents(), ["1", "1", "1", "1", "1"]);
  const second = cards.filter({ hasText: "Linden · Phone, portrait" });
  assert.match(await second.innerText(), /2 of 3 correct without help \(66\.7%\)/);
  assert.deepEqual(await second.locator("dd").allTextContents(), ["2", "1", "0", "0", "0"]);
  assert.match(
    await cards.filter({ hasText: "Cedar · laptop" }).innerText(),
    /0 of 1 correct without help \(0%\)/,
  );
  const noVisits = await cards.filter({ hasText: "Linden · laptop" }).innerText();
  assert.match(noVisits, /No recorded attempts/);
  assert.ok(!noVisits.includes("%"));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => {
    window.print = () => window.document.body.setAttribute("data-print-called", "yes");
  });
  await page.getByRole("button", { name: "Print or save results as PDF" }).click();
  assert.equal(await page.locator("body").getAttribute("data-print-called"), "yes");
  await page.emulateMedia({ media: "print" });
  assert.equal(await picker.isVisible(), false);
  assert.equal(await first.getByText("$350 for two people", { exact: true }).isVisible(), true);
  assert.equal(await second.getByText("$350 per person", { exact: true }).isVisible(), true);
  if (browserName === "chromium") {
    const pdf = await page.pdf({ format: "A4" });
    assert.ok(pdf.subarray(0, 5).equals(Buffer.from("%PDF-")));
  }
  await page.emulateMedia({ media: "screen" });

  for (const [rows, message] of [
    ["cedar,phone,,1,,,,", "Enter how many"],
    ["cedar,phone,4,1,1,1,,", "do not add up"],
    ["cedar,phone,1,1,,,,\nCEDAR, Phone ,2,2,,,,", "repeats an earlier"],
    ["cedar,phone,1,-1,,,,", "whole number"],
    ["cedar,phone,1.5,1,,,,", "whole number"],
    ["cedar,phone,9007199254740992,0,,,,", "whole number"],
    ["cedar,,1,1,,,,", "device category"],
    ["juniper,phone,1,1,,,,", "cedar or linden"],
    ["cedar,phone,1,1", "eight columns"],
    ['cedar,"phone,1,1,,,,', "invalid CSV quoting"],
  ]) {
    await reject(header + "\n" + rows, message);
  }
  // A slower file read must never overwrite the result of the most recent choice.
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = async function () {
      const contents = await read.call(this);
      if (this.name === "earlier.csv")
        await new Promise((release) => {
          window.releaseEarlierRead = release;
        });
      return contents;
    };
  });
  await picker.setInputFiles({
    name: "earlier.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(valid),
  });
  await page.waitForFunction(() => typeof window.releaseEarlierRead === "function");
  await reject(header + ",visitor_name\n", "eight headings");
  await page.evaluate(() => window.releaseEarlierRead());
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  assert.equal(await report.isVisible(), false);
  assert.match(await alert.innerText(), /eight headings/);
  await reject(header, "headings only");
  await reject("x".repeat(256 * 1024 + 1), "256 KiB");
  await choose(valid);
  await report.waitFor();
  assert.equal(await cards.count(), 4);
  await openScorer();
  assert.equal(await report.isVisible(), false, "Opening the local scorer again starts clean");
  assert.deepEqual(outbound, []);
  assert.deepEqual(errors, []);
  console.log(
    browserName +
      " (" +
      source +
      ")" +
      " verified the extracted offline price pilot, its original pages, and reporting across blank, valid, and refused tallies.",
  );
} finally {
  await browser?.close();
  await rm(dir, { recursive: true, force: true });
}

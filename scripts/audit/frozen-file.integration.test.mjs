import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runAudit, serveLocalFile } from "../north-star-audit.mjs";
import { parseArgs } from "./options.mjs";

test(
  "a local comparison checks the labeled price before the walk and binds both original files",
  { timeout: 90000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), "focus-owner-comparison-"));
    try {
      const owner = JSON.stringify({
        format: "focus-content-v1",
        content: {
          headline: "Repair menu",
          features: [
            { title: "Inspection", body: "$86" },
            { title: "Tune-up", body: "$91" },
          ],
        },
      });
      const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="generator" content="Focus authored page"><title>Repair menu</title></head><body>
        <main id="main"><div class="hero-copy"><h1>Repair menu</h1></div>
        <section id="details"><ul class="option-list">
        <li id="feature-1"><h3>Inspection</h3><p>$91</p></li><li id="feature-2"><h3>Tune-up</h3><p>$86</p></li>
        </ul></section><a id="next" href="next.html">Continue</a></main></body></html>`;
      const entryPath = join(root, "index.html"),
        ownerPath = join(root, "owner.json"),
        out = join(root, "report");
      await writeFile(entryPath, html);
      await writeFile(ownerPath, owner);
      const walk = join(root, "walk.json");
      await writeFile(
        join(root, "next.html"),
        "<!doctype html><main><h1>Visit complete</h1></main>",
      );
      await writeFile(
        walk,
        JSON.stringify({
          name: "Continue",
          steps: [
            { action: "click", selector: "#next" },
            { action: "expect-text", selector: "h1", text: "Visit complete" },
          ],
        }),
      );
      const report = await runAudit(
        parseArgs([
          "--file",
          entryPath,
          "--expected-content",
          ownerPath,
          "--actions",
          walk,
          "--out",
          out,
          "--settle-ms",
          "0",
        ]),
      );
      const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
      assert.deepEqual(report.frozenFileEvidence, {
        version: 2,
        scope: "authored-first-page",
        expectedContentSha256: hash(owner),
        htmlSha256: hash(html),
        scenarioId: "tablet-768",
      });
      assert.equal(report.entryHtml.sha256, hash(html));
      assert.ok(report.scenarios.some(({ id }) => id === report.frozenFileEvidence.scenarioId));
      for (const scenario of report.scenarios)
        assert.deepEqual(
          scenario.observations.actions.results.map((step) => step.status),
          ["holds", "holds"],
        );
      assert.equal(report.frozenFile[0].id, "task-fact");
      assert.equal(report.frozenFile[0].status, "fails");
      assert.equal(report.summary.frozenFailureCount, 1);
      assert.equal(report.summary.frozenUnknownCount, 0);
      assert.match(await readFile(join(out, "README.md"), "utf8"), /Owner-copy comparison: fails/);
      const local = await serveLocalFile(entryPath, ownerPath);
      try {
        assert.equal((await fetch(new URL("owner.json", local.url))).status, 403);
      } finally {
        await local.close();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

import { describe, expect, it } from "vitest";
import {
  auditScreenshotName,
  MAX_BROWSER_AUDIT_BYTES,
  ownerCopyObservation,
  parseBrowserAudit,
  phoneLabObservations,
} from "@/lib/browser-audit";

const example = () => ({
  kind: "north-star-browser-audit",
  version: 1,
  target: "http://localhost:3000",
  startedAt: "2026-11-18T12:00:00.000Z",
  scenarios: [
    {
      id: "mobile",
      label: "Mobile",
      viewport: { width: 320, height: 800 },
      preferences: { reducedMotion: "reduce", forcedColors: "none" },
      findings: [
        { ruleId: "floor-reflow", status: "fails", measured: "480px at 320px" },
        { ruleId: "browser-motion", status: "could-not-measure" },
      ],
      observations: {
        layout: { viewportWidth: 320, documentWidth: 480 },
        actions: { results: [], complete: false },
      },
      screenshots: { fullPage: "screenshots/mobile.png" },
    },
  ],
  summary: { failureCount: 0, unknownCount: 0, scenarioCount: 0 },
  limitations: ["Keyboard flows need scripted actions."],
});

describe("imported browser audit data", () => {
  it("binds a reported copy comparison to the entry HTML and observed scenario", () => {
    const input = {
      ...example(),
      scenarios: [{ ...example().scenarios[0]!, id: "tablet-768" }],
      entryHtml: { bytes: 100, sha256: "a".repeat(64) },
      frozenFileEvidence: {
        version: 2,
        scope: "authored-first-page",
        scenarioId: "tablet-768",
        htmlSha256: "a".repeat(64),
        expectedContentSha256: "b".repeat(64),
      },
      frozenFile: [{ id: "task-fact", status: "fails", measured: "The headline differs." }],
    };
    const parse = (overrides: object = {}) =>
      parseBrowserAudit(JSON.stringify({ ...input, ...overrides }));
    expect(ownerCopyObservation(parse())).toEqual({
      status: "fails",
      measured: "The headline differs.",
      ownerDigest: "b".repeat(64),
    });
    expect(parse().summary.failureCount).toBe(1);
    const positive = [
      {
        id: "task-fact",
        status: "holds",
        measured: "Headline and features match.",
      },
    ];
    expect(ownerCopyObservation(parse({ frozenFile: positive }))?.status).toBe("holds");
    const noInput = {
      id: "task-fact",
      status: "could-not-measure",
      measured: "No independent owner content was supplied.",
    };
    const noDigest = { ...input.frozenFileEvidence, expectedContentSha256: null };
    const compare = (row: typeof noInput, evidence: object | undefined) =>
      ownerCopyObservation(parse({ frozenFile: [row], frozenFileEvidence: evidence }));
    expect(compare(noInput, noDigest)).toEqual({
      status: "not-applicable",
      measured: noInput.measured,
      ownerDigest: null,
    });
    for (const evidence of [undefined, { ...noDigest, htmlSha256: "c".repeat(64) }]) {
      expect(compare(noInput, evidence)?.status).toBe("could-not-measure");
    }
    expect(compare({ ...noInput, status: "fails" }, noDigest)?.status).toBe("could-not-measure");
    expect(compare({ ...noInput, measured: "The page could not be read." }, noDigest)?.status).toBe(
      "could-not-measure",
    );
    const emptyCopy = {
      ...noInput,
      measured:
        "The owner record has no headline, supporting sentence, quotation, or feature to compare.",
    };
    expect(compare(emptyCopy, input.frozenFileEvidence)).toEqual({
      status: "could-not-measure",
      measured: emptyCopy.measured,
      ownerDigest: input.frozenFileEvidence.expectedContentSha256,
    });
    for (const evidence of [
      undefined,
      { ...input.frozenFileEvidence, version: 1 },
      { ...input.frozenFileEvidence, htmlSha256: "c".repeat(64) },
      { ...input.frozenFileEvidence, scenarioId: "other" },
      { ...input.frozenFileEvidence, expectedContentSha256: null },
    ]) {
      expect(
        ownerCopyObservation(parse({ frozenFile: positive, frozenFileEvidence: evidence }))?.status,
      ).toBe("could-not-measure");
    }
    expect(ownerCopyObservation(parse({ frozenFile: [...positive, ...positive] }))?.status).toBe(
      "could-not-measure",
    );
    expect(ownerCopyObservation(parseBrowserAudit(JSON.stringify(example())))).toBeNull();
  });
  it("validates the report and recomputes dishonest totals", () => {
    const report = parseBrowserAudit(JSON.stringify(example()));
    expect(report.summary).toEqual({
      failureCount: 1,
      unknownCount: 1,
      scenarioCount: 1,
    });
    expect(report.scenarios[0]?.observations).toHaveProperty("layout");
  });
  it("retains bounded entry HTML identity when supplied and reads legacy receipts", () => {
    expect(parseBrowserAudit(JSON.stringify(example())).entryHtml).toBeUndefined();
    const entry = { bytes: 200, sha256: "c".repeat(64) };
    expect(parseBrowserAudit(JSON.stringify({ ...example(), entryHtml: entry })).entryHtml).toEqual(
      entry,
    );
    expect(() =>
      parseBrowserAudit(
        JSON.stringify({
          ...example(),
          entryHtml: { ...entry, bytes: 20_000_000 },
        }),
      ),
    ).toThrow("entryHtml.bytes");
    expect(() =>
      parseBrowserAudit(
        JSON.stringify({
          ...example(),
          entryHtml: { ...entry, sha256: "file name" },
        }),
      ),
    ).toThrow("entryHtml.sha256");
  });
  it("omits absent or malformed optional phone timing details", () => {
    const scenario = parseBrowserAudit(JSON.stringify(example())).scenarios[0]!;
    expect(phoneLabObservations(scenario)).toBeNull();
    expect(
      phoneLabObservations({
        ...scenario,
        observations: { mobileTiming: { profile: { latencyMs: "bad" } } },
      }),
    ).toBeNull();
  });
  it("rejects malformed JSON, the wrong format and invalid finding statuses", () => {
    expect(() => parseBrowserAudit("{")).toThrow("not valid JSON");
    expect(() =>
      parseBrowserAudit(JSON.stringify({ ...example(), kind: "arbitrary-file" })),
    ).toThrow("supported browser audit");
    const report = example();
    report.scenarios[0]!.findings[0]!.status = "verified";
    expect(() => parseBrowserAudit(JSON.stringify(report))).toThrow(
      "scenarios.0.findings.0.status",
    );
  });
  it("bounds bytes and array lengths and rejects duplicate scenario IDs", () => {
    expect(() => parseBrowserAudit(" ".repeat(MAX_BROWSER_AUDIT_BYTES + 1))).toThrow("5 MB");
    const report = example();
    report.scenarios.push(report.scenarios[0]!);
    expect(() => parseBrowserAudit(JSON.stringify(report))).toThrow("scenarios");
    const oversized = example();
    oversized.scenarios[0]!.findings = Array.from({ length: 1001 }, () => ({
      ruleId: "x",
      status: "holds",
    }));
    expect(() => parseBrowserAudit(JSON.stringify(oversized))).toThrow("findings");
  });
  it("rejects invalid dates and impossible viewport measurements", () => {
    expect(() =>
      parseBrowserAudit(JSON.stringify({ ...example(), startedAt: "yesterday" })),
    ).toThrow("startedAt");
    const report = example();
    report.scenarios[0]!.viewport.width = -1;
    expect(() => parseBrowserAudit(JSON.stringify(report))).toThrow("viewport.width");
  });
  it("keeps screenshot paths as plain filenames, including untrusted remote inputs", () => {
    expect(auditScreenshotName(undefined)).toBe("Not captured");
    expect(auditScreenshotName("screenshots/mobile.png")).toBe("mobile.png");
    expect(auditScreenshotName("https://example.invalid/hidden.png?token=private")).toBe(
      "hidden.png",
    );
    expect(auditScreenshotName("C:\\audit\\mobile.png")).toBe("mobile.png");
  });
});

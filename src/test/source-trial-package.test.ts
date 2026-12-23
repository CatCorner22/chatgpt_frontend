import { isolatedChildEnv } from "./isolated-child-env";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  access,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import JSZip from "jszip";
import { normalizeTokens } from "@/lib/design";
import { prepareSourceTrial } from "@/lib/source-trial";
import { buildSourceTrialPackage, SOURCE_TRIAL_KICKOFF } from "@/lib/source-trial-package";
import { EMPTY_TARGET_DRAFT, type TargetDraft } from "@/lib/target";

const files = [
  {
    path: "src/Booking.tsx",
    content:
      "import styles from './Booking.module.css'; export default function Booking(){ return <main className={styles.page}><h1 className={styles.heading}>Book</h1><p className={styles.body}>Choose a date.</p><a className={styles.action} href='/book'>Continue</a></main> }\n",
  },
  {
    path: "src/Booking.module.css",
    content:
      ".page{background-color:#f4f8fa}.heading{color:#111}.body{color:#222}.action{background-color:#333;color:#fff}\n",
  },
];
const draft: TargetDraft = {
  ...EMPTY_TARGET_DRAFT,
  designId: "design-trial-1",
  page: "Booking page",
  improvement: "Make the main action clearer",
  tasks: "Book, correct invalid information, and retry a failed submission",
  backup: "Named baseline and a separate copy of uncommitted work",
  preview: "An isolated local preview with test data and sandbox services",
  rollback: "Reverse only this trial after checking both resulting file hashes",
};
const temporary: string[] = [];
const bundleFiles = [
  "AGENT-HANDOFF.md",
  "START-HERE.md",
  "TRIAL-PLAN.md",
  "apply.mjs",
  "github-trial.mjs",
  "forward.patch",
  "rollback.patch",
  "trial-contract.json",
  "verify.mjs",
];
const digest = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function prepare(source = files, portable = false) {
  const design = {
    id: draft.designId,
    tokens: normalizeTokens({ bg: "#F4F8FA", accent: "#2156B8", radius: 8 }),
  };
  return portable
    ? prepareSourceTrial(source, design, { typography: "portable", bookingLayout: "compact" })
    : prepareSourceTrial(source, design);
}

async function fixture(source = files, githubBase = "", portable = false) {
  const base = await mkdtemp(join(tmpdir(), "focus-source-trial-package-"));
  temporary.push(base);
  const project = join(base, "project");
  await mkdir(join(project, "src"), { recursive: true });
  for (const file of source) {
    await mkdir(dirname(join(project, file.path)), { recursive: true });
    await writeFile(join(project, file.path), file.content);
  }
  await writeFile(join(project, "unrelated.txt"), "Keep this later work.\n");
  const prepared = await prepare(source, portable);
  const zip = await JSZip.loadAsync(
    await buildSourceTrialPackage(prepared, { draft, designTitle: "Clear booking", githubBase }),
    { checkCRC32: true },
  );
  const bundle = join(base, "focus-source-trial");
  await mkdir(bundle);
  for (const file of Object.values(zip.files).filter((file) => !file.dir)) {
    if (portable && file.name.startsWith("focus-source-trial/assets/")) {
      expect(file.name).toMatch(/^focus-source-trial\/assets\/[A-Za-z0-9_.-]+$/);
      await mkdir(join(bundle, "assets"), { recursive: true });
    } else expect(file.name).toMatch(/^focus-source-trial\/[A-Za-z.-]+$/);
    await writeFile(join(base, file.name), await file.async("nodebuffer"), { flag: "wx" });
  }
  return { base, project, prepared, zip, bundle };
}

async function snapshot(root: string, prefix = ""): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(result, await snapshot(root, path));
    else if (entry.isFile()) result[path] = digest(await readFile(join(root, path)));
  }
  return result;
}

function verify(bundle: string, project: string, direction = "before") {
  return spawnSync(process.execPath, [join(bundle, "verify.mjs"), direction, project], {
    encoding: "utf8",
    timeout: 10_000,
    env: isolatedChildEnv(),
  });
}

function applyOwnedFixturePatch(bundle: string, project: string, patch: string, check = false) {
  return spawnSync(
    "git",
    [
      "-C",
      project,
      "-c",
      "core.autocrlf=false",
      "apply",
      ...(check ? ["--check"] : []),
      join(bundle, patch),
    ],
    {
      encoding: "utf8",
      timeout: 10_000,
      env: isolatedChildEnv(),
    },
  );
}

/** Deliberately rebuild the non-authenticating integrity manifest to exercise validation too. */
async function reseal(bundle: string) {
  const hashes = Object.fromEntries(
    await Promise.all(
      bundleFiles
        .filter((name) => name !== "verify.mjs")
        .map(async (name) => [name, digest(await readFile(join(bundle, name)))]),
    ),
  );
  const raw = await readFile(resolve("scripts/source-trial-verify.mjs"), "utf8");
  await writeFile(
    join(bundle, "verify.mjs"),
    raw.replace("/* FOCUS_BUNDLE_HASHES */ null", JSON.stringify(hashes)),
  );
}

describe("source trial package: actual ZIP and read-only recipient verifier", () => {
  it("exports only the fixed proposal and GitHub trial files in a separate folder and verifies both exact snapshots without writes", async () => {
    const f = await fixture();
    expect(
      Object.values(f.zip.files)
        .filter((file) => !file.dir)
        .map((file) => file.name)
        .sort(),
    ).toEqual(bundleFiles.map((name) => `focus-source-trial/${name}`).sort());
    const original = await snapshot(f.base);
    const before = verify(f.bundle, f.project);
    expect(before.status, before.stderr).toBe(0);
    expect(before.stdout).toMatch(/point-in-time|at this check/i);
    expect(await snapshot(f.base)).toEqual(original);
    expect(verify(f.bundle, f.project, "after").status).not.toBe(0);
    const applicable = applyOwnedFixturePatch(f.bundle, f.project, "forward.patch", true);
    expect(applicable.status, applicable.stderr).toBe(0);
    const applied = applyOwnedFixturePatch(f.bundle, f.project, "forward.patch");
    expect(applied.status, applied.stderr).toBe(0);
    await writeFile(join(f.project, "unrelated.txt"), "Later unrelated work survives.\n");
    const trial = await snapshot(f.base);
    const after = verify(f.bundle, f.project, "after");
    expect(after.status, after.stderr).toBe(0);
    expect(await snapshot(f.base)).toEqual(trial);
    expect(verify(f.bundle, f.project).status).not.toBe(0);
    const reversible = applyOwnedFixturePatch(f.bundle, f.project, "rollback.patch", true);
    expect(reversible.status, reversible.stderr).toBe(0);
    const reversed = applyOwnedFixturePatch(f.bundle, f.project, "rollback.patch");
    expect(reversed.status, reversed.stderr).toBe(0);
    expect(verify(f.bundle, f.project).status).toBe(0);
    for (const file of f.prepared.files)
      expect(await readFile(join(f.project, file.path), "utf8")).toBe(file.before);
    expect(await readFile(join(f.project, "unrelated.txt"), "utf8")).toBe(
      "Later unrelated work survives.\n",
    );
  });

  it("rejects drift, partial application and missing files without changing anything", async () => {
    const f = await fixture();
    for (const file of f.prepared.files) {
      await writeFile(join(f.project, file.path), `${file.before}\nprivate-source-sentinel`);
      const before = await snapshot(f.base);
      const result = verify(f.bundle, f.project);
      expect(result.status).not.toBe(0);
      expect(result.stderr).not.toContain("private-source-sentinel");
      expect(await snapshot(f.base)).toEqual(before);
      await writeFile(join(f.project, file.path), file.before);
    }
    const first = f.prepared.files[0]!;
    await writeFile(join(f.project, first.path), first.after);
    expect(verify(f.bundle, f.project).status).not.toBe(0);
    expect(verify(f.bundle, f.project, "after").status).not.toBe(0);
    await rm(join(f.project, first.path));
    expect(verify(f.bundle, f.project).status).not.toBe(0);
  });

  it.each(["src/Booking.tsx", "src/Booking.module.css"])(
    "refuses rollback verification after a later edit to %s in the actual exported package",
    async (path) => {
      const f = await fixture();
      const applied = applyOwnedFixturePatch(f.bundle, f.project, "forward.patch");
      expect(applied.status, applied.stderr).toBe(0);
      expect(verify(f.bundle, f.project, "after").status).toBe(0);
      const target = join(f.project, path);
      const laterContent = `${await readFile(target, "utf8")}\n/* private-later-edit-sentinel */\n`;
      await writeFile(target, laterContent);
      const beforeCheck = await snapshot(f.base);
      const result = verify(f.bundle, f.project, "after");
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(
        "Keep your changes and review the differences before continuing.",
      );
      expect(result.stderr).not.toContain("private-later-edit-sentinel");
      expect(result.stdout).not.toContain("private-later-edit-sentinel");
      expect(await snapshot(f.base)).toEqual(beforeCheck);
      expect(await readFile(target, "utf8")).toBe(laterContent);
    },
  );

  it.each([false, true])(
    "pasting the downloaded guide stops before changing files on any refused check (portable=%s)",
    async (portable) => {
      const f = await fixture(files, "", portable);
      const target = join(f.project, files[0]!.path);
      const original = await readFile(target, "utf8");
      for (const filename of ["START-HERE.md", "AGENT-HANDOFF.md"]) {
        const guide = await readFile(join(f.bundle, filename), "utf8");
        const blocks = [...guide.matchAll(/```sh\n([\s\S]*?)\n```/g)].map((match) =>
          match[1]!
            .replaceAll("/absolute/path/to/isolated-project", f.project)
            .replaceAll("/absolute/path/to/focus-source-trial", f.bundle),
        );
        const runBlock = (direction: "forward" | "rollback") => {
          const block = blocks.find((cmd) =>
            cmd.includes(`github-trial.mjs patch ${direction} "${f.project}"`),
          );
          expect(block).toBeDefined();
          return spawnSync("sh", ["-c", block!], {
            cwd: f.bundle,
            env: isolatedChildEnv(),
            encoding: "utf8",
            timeout: 15000,
          });
        };
        await writeFile(target, original + "\n// Later local edit before application.\n");
        const beforeRefusedApply = await snapshot(f.project);
        expect(runBlock("forward").status).not.toBe(0);
        expect(await snapshot(f.project)).toEqual(beforeRefusedApply);
        await writeFile(target, original);
        expect(runBlock("forward").status).toBe(0);
        const applied = await readFile(target, "utf8");
        await writeFile(target, applied + "\n// Later local edit before undo.\n");
        const beforeRefusedUndo = await snapshot(f.project);
        expect(runBlock("rollback").status).not.toBe(0);
        expect(await snapshot(f.project)).toEqual(beforeRefusedUndo);
        await writeFile(target, applied);
        expect(runBlock("rollback").status).toBe(0);
        expect(await readFile(target, "utf8")).toBe(original);
      }
    },
    30000,
  );

  it("accepts deeply nested supported paths and normalized uppercase palette values", async () => {
    const nested = files.map((file) => ({
      ...file,
      path: file.path.replace("src/", "a/b/c/d/e/f/g/h/i/j/k/"),
    }));
    const f = await fixture(nested);
    const result = verify(f.bundle, f.project);
    expect(result.status, result.stderr).toBe(0);
  });

  it.each([
    "AGENT-HANDOFF.md",
    "github-trial.mjs",
    "forward.patch",
    "rollback.patch",
    "trial-contract.json",
    "START-HERE.md",
    "TRIAL-PLAN.md",
  ])("rejects corrupted companion %s", async (name) => {
    const f = await fixture();
    await writeFile(join(f.bundle, name), "corrupted-bundle-sentinel");
    const before = await snapshot(f.base);
    const result = verify(f.bundle, f.project);
    expect(result.status).not.toBe(0);
    expect(result.stderr).not.toContain("corrupted-bundle-sentinel");
    expect(await snapshot(f.base)).toEqual(before);
  });

  it.each([
    "../outside.tsx",
    "/tmp/outside.tsx",
    "src/../Booking.tsx",
    "src\\Booking.tsx",
    "src/CON.tsx",
    "secrets/Booking.tsx",
    "-unsafe/Booking.tsx",
    "a/b/c/d/e/f/g/h/i/j/k/l/Booking.tsx",
    "src/Booking.tsx/",
  ])("rejects a self-consistent but unsafe contract path %s", async (unsafe) => {
    const f = await fixture();
    const contract = structuredClone(f.prepared.contract);
    contract.files[0]!.path = unsafe;
    await writeFile(join(f.bundle, "trial-contract.json"), JSON.stringify(contract));
    await reseal(f.bundle);
    expect(verify(f.bundle, f.project).status).not.toBe(0);
  });

  it("rejects inconsistent patch hashes, excessive files and oversized files even when companion hashes match", async () => {
    const f = await fixture();
    const original = JSON.stringify(f.prepared.contract);
    const contract = structuredClone(f.prepared.contract);
    contract.patchSha256 = "0".repeat(64);
    await writeFile(join(f.bundle, "trial-contract.json"), JSON.stringify(contract));
    await reseal(f.bundle);
    expect(verify(f.bundle, f.project).status).not.toBe(0);
    await writeFile(
      join(f.bundle, "trial-contract.json"),
      JSON.stringify({ ...contract, files: [...contract.files, contract.files[0]] }),
    );
    await reseal(f.bundle);
    expect(verify(f.bundle, f.project).status).not.toBe(0);
    await writeFile(join(f.bundle, "trial-contract.json"), original);
    await reseal(f.bundle);
    await writeFile(join(f.project, files[0]!.path), Buffer.alloc(140_000));
    expect(verify(f.bundle, f.project).status).not.toBe(0);
  });

  it("rejects source symlinks, symlink ancestors, bundle symlinks and non-regular source entries", async () => {
    const f = await fixture();
    const target = join(f.project, files[0]!.path);
    const outside = join(f.base, "outside.tsx");
    await writeFile(outside, files[0]!.content);
    await rm(target);
    await symlink(outside, target);
    expect(verify(f.bundle, f.project).status).not.toBe(0);
    await rm(target);
    await mkdir(target);
    expect(verify(f.bundle, f.project).status).not.toBe(0);
    const linkedRoot = join(f.base, "linked-project");
    await symlink(f.project, linkedRoot);
    expect(verify(f.bundle, linkedRoot).status).not.toBe(0);
    await rm(target, { recursive: true });
    await writeFile(target, files[0]!.content);
    const originalSource = join(f.base, "original-source");
    await rename(join(f.project, "src"), originalSource);
    await symlink(originalSource, join(f.project, "src"));
    expect(verify(f.bundle, f.project).status).not.toBe(0);
    await rm(join(f.project, "src"));
    await rename(originalSource, join(f.project, "src"));
    const forward = join(f.bundle, "forward.patch");
    const forwardOutside = join(f.base, "outside.patch");
    await writeFile(forwardOutside, await readFile(forward));
    await rm(forward);
    await symlink(forwardOutside, forward);
    expect(verify(f.bundle, f.project).status).not.toBe(0);
  });

  it("keeps owner prose literal and labels the manual procedure and evidence limits", async () => {
    const prepared = await prepare();
    const zip = await JSZip.loadAsync(
      await buildSourceTrialPackage(prepared, {
        draft: {
          ...draft,
          improvement:
            "```sh\n$(touch owned)\n``` <script>secret</script> [click](https://evil.invalid)",
        },
        designTitle: "<img src=x> `shell`",
      }),
    );
    const guide = await zip.file("focus-source-trial/START-HERE.md")!.async("string");
    const plan = await zip.file("focus-source-trial/TRIAL-PLAN.md")!.async("string");
    expect(plan).not.toMatch(/```sh|<script>|<img|\[click\]\(https:/);
    expect(plan).toContain("&lt;script&gt;");
    expect(guide).toContain("github-trial.mjs check forward");
    expect(guide).toMatch(/point-in-time/);
    expect(guide).toMatch(/does not authenticate|not authenticate/);
    expect(guide).toMatch(/after.*rollback|rollback.*after/s);
    expect(plan).toMatch(/not-run|not run/);
    expect(plan).toMatch(/browser.*pending|browser.*not run/i);
  });

  it("requests the exact mapped files and separate evidence without claiming a runtime result", async () => {
    const source = files.map((file) => ({
      path: file.path.replace("src/Booking", "src/flow/booking_page"),
      content: file.content.replace("./Booking.module.css", "./booking_page.module.css"),
    }));
    const prepared = await prepare(source);
    const zip = await JSZip.loadAsync(
      await buildSourceTrialPackage(prepared, { draft, designTitle: "Returned file comparison" }),
      { checkCRC32: true },
    );
    for (const name of ["START-HERE.md", "AGENT-HANDOFF.md"]) {
      const guide = await zip.file(`focus-source-trial/${name}`)!.async("string");
      for (const file of prepared.contract.files) expect(guide).toContain(`\`${file.path}\``);
      expect(guide).toMatch(/owner.*exact original TSX and CSS/i);
      expect(guide).toMatch(/return.*exact final TSX and CSS/i);
      expect(guide).toMatch(/do not reformat/i);
      expect(guide).toMatch(/evidence report separately/i);
      expect(guide).toMatch(/selected file byte identity/i);
      expect(guide).toMatch(/does not prove.*deployment.*tests/s);
      expect(guide).not.toContain("unavailable safe preview");
      expect(guide).toMatch(/independently authorized isolated source\/build checks/);
      expect(guide).toMatch(
        /rendered preview is unavailable.*browser and visitor checks as not-run/s,
      );
      expect(guide).toMatch(/not a completed trial/);
      if (name === "START-HERE.md")
        expect(guide).toContain("unrelated work, including later edits, is unchanged by reversal");
    }
    expect(SOURCE_TRIAL_KICKOFF).toMatch(/exact final TSX and CSS/);
    expect(SOURCE_TRIAL_KICKOFF).toMatch(/separate evidence report/);
    expect(
      Object.values(zip.files)
        .filter((file) => !file.dir)
        .map((file) => file.name)
        .sort(),
    ).toEqual(bundleFiles.map((name) => `focus-source-trial/${name}`).sort());
    expect(
      JSON.parse(await zip.file("focus-source-trial/trial-contract.json")!.async("string")),
    ).toEqual(prepared.contract);
  });

  it("refuses stale identity, unsupported context, incomplete scope and tampered prepared artifacts", async () => {
    const prepared = await prepare();
    for (const changes of [
      { designId: "another" },
      { integration: "new" as const },
      { platform: "wordpress" as const },
      { backup: "" },
      { tasks: "" },
    ]) {
      await expect(
        buildSourceTrialPackage(prepared, {
          draft: { ...draft, ...changes },
          designTitle: "Trial",
        }),
      ).rejects.toThrow();
    }
    await expect(
      buildSourceTrialPackage(
        { ...prepared, patch: `${prepared.patch}tamper` },
        { draft, designTitle: "Trial" },
      ),
    ).rejects.toThrow();
  });

  it("captures a coherent proposal and context before deferred digest checks", async () => {
    const prepared = await prepare();
    const originalPatch = prepared.patch;
    const originalContract = structuredClone(prepared.contract);
    const context = { draft: { ...draft }, designTitle: "Original title" };
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const originalDigest = crypto.subtle.digest.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "digest").mockImplementationOnce(async (algorithm, data) => {
      entered();
      await gate;
      return originalDigest(algorithm, data);
    });
    const pending = buildSourceTrialPackage(prepared, context);
    await started;
    prepared.patch += "mutated-patch-sentinel";
    prepared.contract.files[0].path = "../wrong.tsx";
    prepared.files[0].after += "mutated-source-sentinel";
    context.draft.page = "mutated-context-sentinel";
    context.designTitle = "mutated-title-sentinel";
    release();
    const zip = await JSZip.loadAsync(await pending, { checkCRC32: true });
    expect(await zip.file("focus-source-trial/forward.patch")!.async("string")).toBe(originalPatch);
    expect(
      JSON.parse(await zip.file("focus-source-trial/trial-contract.json")!.async("string")),
    ).toEqual(originalContract);
    const plan = await zip.file("focus-source-trial/TRIAL-PLAN.md")!.async("string");
    expect(plan).toContain("Original title");
    expect(plan).toContain(draft.page);
    expect(plan).not.toMatch(/mutated-.*-sentinel/);
  });
});

const fixtureRepo = "FocusExamples/owned-trial";
function localGit(project: string, ...args: string[]) {
  const result = spawnSync("git", ["-C", project, ...args], {
    env: { ...isolatedChildEnv(), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    encoding: "utf8",
    timeout: 10_000,
  });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trimEnd();
}
async function githubFixture(pin?: string, portable = false) {
  const f = await fixture(files, pin, portable);
  localGit(f.project, "-c", "init.defaultBranch=main", "init");
  localGit(f.project, "add", "src", "unrelated.txt");
  localGit(
    f.project,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@localhost",
    "commit",
    "-m",
    "owned baseline",
  );
  localGit(f.project, "remote", "add", "origin", "https://github.com/" + fixtureRepo + ".git");
  const revision = localGit(f.project, "rev-parse", "HEAD");
  const directory = join(f.base, "isolated trial");
  const helper = (args: string[], extraEnv: NodeJS.ProcessEnv = {}) =>
    spawnSync(process.execPath, [join(f.bundle, "github-trial.mjs"), ...args], {
      env: { ...isolatedChildEnv(), ...extraEnv },
      encoding: "utf8",
      timeout: 30_000,
    });
  const prepareArgs = ["prepare", f.project, "main", revision, directory];
  const publishArgs = ["publish", directory, fixtureRepo];
  return { ...f, revision, directory, helper, prepareArgs, publishArgs };
}

describe("GitHub trial from a recipient's actual download", () => {
  it("prepares a commit containing only the two source edits and the exact licensed assets, then undoes it", async () => {
    const f = await githubFixture(undefined, true);
    const contract = f.prepared.contract;
    if (contract.version !== 2) throw new Error("Expected a version 2 font trial");
    expect(contract.assets.length).toBeGreaterThan(1);
    const result = f.helper(f.prepareArgs);
    expect(result.status, result.stderr).toBe(0);
    const expected = [...contract.files, ...contract.assets].map((entry) => entry.path).sort();
    expect(
      localGit(f.directory, "diff", "--name-only", "HEAD^", "HEAD").split("\n").sort(),
    ).toEqual(expected);
    for (const asset of contract.assets) {
      expect(digest(await readFile(join(f.directory, asset.path)))).toBe(asset.sha256);
      await expect(access(join(f.project, asset.path))).rejects.toThrow();
    }
    await writeFile(join(f.directory, "keep.txt"), "Owner edit");
    expect(applyOwnedFixturePatch(f.bundle, f.directory, "rollback.patch").status).toBe(0);
    expect(verify(f.bundle, f.directory, "before").status).toBe(0);
    expect(await readFile(join(f.directory, "keep.txt"), "utf8")).toBe("Owner edit");
    for (const asset of contract.assets)
      await expect(access(join(f.directory, asset.path))).rejects.toThrow();
  });

  it("prepares exactly two committed edits in a fresh clone, preserves uncommitted owner work and supports selective undo", async () => {
    const f = await githubFixture();
    await writeFile(join(f.project, "unrelated.txt"), "Owner's current edit.\n");
    const outcome = f.helper(f.prepareArgs);
    expect(outcome.status, outcome.stderr).toBe(0);
    expect(outcome.stdout).toMatch(/GitHub has not been contacted/i);
    expect(localGit(f.directory, "rev-parse", "HEAD^")).toBe(f.revision);
    expect(localGit(f.directory, "remote")).toBe("");
    expect(
      localGit(f.directory, "diff", "--name-only", "HEAD^", "HEAD").split("\n").sort(),
    ).toEqual(files.map((f) => f.path).sort());
    expect(localGit(f.project, "branch", "--show-current")).toBe("main");
    expect(await readFile(join(f.project, "unrelated.txt"), "utf8")).toBe(
      "Owner's current edit.\n",
    );
    expect(verify(f.bundle, f.directory, "after").status).toBe(0);
    expect(f.helper(f.prepareArgs).status).not.toBe(0);
    expect(f.helper(["publish", f.directory, "Different/Repository"]).status).not.toBe(0);
    await writeFile(join(f.directory, "unrelated.txt"), "Later edits survive undo.\n");
    const altered = f.helper(f.publishArgs);
    expect(altered.stderr).toMatch(/additional edits/);
    expect(applyOwnedFixturePatch(f.bundle, f.directory, "rollback.patch").status).toBe(0);
    expect(verify(f.bundle, f.directory, "before").status).toBe(0);
    expect(await readFile(join(f.directory, "unrelated.txt"), "utf8")).toBe(
      "Later edits survive undo.\n",
    );
  });

  it("binds the owner pin, refuses a stale branch and never creates trial directories inside the source checkout", async () => {
    const f = await githubFixture("1".repeat(40));
    expect(f.helper(f.prepareArgs).stderr).toMatch(/baseline recorded/);
    await expect(access(f.directory)).rejects.toThrow();
    await expect(
      buildSourceTrialPackage(f.prepared, { draft, designTitle: "Booking", githubBase: "short" }),
    ).rejects.toThrow(/40-character/);
    const g = await githubFixture();
    expect(g.helper(["prepare", g.project, "main", "2".repeat(40), g.directory]).stderr).toMatch(
      /branch has moved/,
    );
    expect(
      g.helper(["prepare", g.project, "main", g.revision, join(g.project, "inside")]).stderr,
    ).toMatch(/outside/);
    await expect(access(join(g.project, "inside"))).rejects.toThrow();
    // New local Git configuration requires a fresh isolated copy.
    expect(g.helper(g.prepareArgs).status).toBe(0);
    localGit(g.directory, "config", "remote.unexpected.url", "https://example.invalid/test");
    expect(g.helper(g.publishArgs).stderr).toMatch(/configuration changed/);
  });

  it.skipIf(process.platform === "win32")(
    "shares via a creation-only Git push, refuses drift and public defaults, and recovers after interrupted draft creation",
    async () => {
      const f = await githubFixture();
      expect(f.helper(f.prepareArgs).status).toBe(0);
      const head = localGit(f.directory, "rev-parse", "HEAD");
      const branch = localGit(f.directory, "branch", "--show-current");
      const remote = join(f.base, "local-remote.git");
      localGit(f.base, "clone", "--bare", "--no-hardlinks", f.project, remote);
      const bin = join(f.base, "test-cli");
      await mkdir(bin);
      const gitPath = spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim();
      // Only this fixture hostname is translated to the local bare repository. Git itself
      // performs every ref discovery, creation-only push, and object transfer in the test.
      await writeFile(
        join(bin, "git"),
        [
          "#!/bin/sh",
          'exec "$FOCUS_TEST_GIT_BINARY" -c "url.$FOCUS_TEST_GIT_REMOTE.insteadOf=$FOCUS_TEST_GIT_URL" "$@"',
        ].join("\n"),
      );
      await copyFile(resolve("src/test/fixtures/source-trial-gh.cjs"), join(bin, "gh"));
      await chmod(join(bin, "git"), 0o700);
      await chmod(join(bin, "gh"), 0o700);
      const env = {
        PATH: bin + ":" + process.env["PATH"],
        FOCUS_TEST_GIT_BINARY: gitPath,
        FOCUS_TEST_GIT_REMOTE: remote,
        FOCUS_TEST_GIT_URL: "https://github.com/" + fixtureRepo + ".git",
        FOCUS_TEST_GITHUB: JSON.stringify({
          pullFile: join(bin, "pr"),
          repo: fixtureRepo,
          branch,
          head,
          base: f.revision,
        }),
      };
      // Move the simulated remote base while leaving the recipient's source intact.
      localGit(
        f.project,
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@localhost",
        "commit",
        "--allow-empty",
        "-m",
        "other work",
      );
      localGit(f.project, "push", remote, "main");
      expect(f.helper(f.publishArgs, env).stderr).toMatch(/GitHub base has moved/);
      expect(localGit(remote, "branch", "--list", branch)).toBe("");
      // Use a fresh independent baseline remote for the interrupted-publication case.
      await rm(remote, { recursive: true });
      localGit(f.base, "clone", "--bare", "--no-hardlinks", f.project, remote);
      localGit(remote, "update-ref", "refs/heads/main", f.revision);
      const publicEnv = { ...env, FOCUS_TEST_PUBLIC: "yes" };
      expect(f.helper(f.publishArgs, publicEnv).stderr).toMatch(/publicly visible/);
      expect(localGit(remote, "branch", "--list", branch)).toBe("");
      const args = [...f.publishArgs, "--allow-public"];
      const interrupted = f.helper(args, { ...publicEnv, FOCUS_TEST_INTERRUPT: "yes" });
      expect(interrupted.stderr).toMatch(/draft could not be confirmed/);
      expect(localGit(remote, "rev-parse", "refs/heads/" + branch)).toBe(head);
      const resumed = f.helper(args, publicEnv);
      expect(resumed.status, resumed.stderr).toBe(0);
      expect(resumed.stdout).toContain(
        "Draft pull request: https://github.com/" + fixtureRepo + "/pull/1",
      );
      const repeated = f.helper(args, publicEnv);
      expect(repeated.status, repeated.stderr).toBe(0);
      expect(repeated.stdout).toContain(
        "Existing pull request: https://github.com/" + fixtureRepo + "/pull/1",
      );
      expect(f.helper(args, { ...publicEnv, FOCUS_TEST_PR_DRIFT: "1".repeat(40) }).stderr).toMatch(
        /references different commits/,
      );
      localGit(remote, "update-ref", "refs/heads/" + branch, f.revision);
      expect(f.helper(args, publicEnv).stderr).toMatch(/different work/);
      expect(localGit(remote, "rev-parse", "refs/heads/" + branch)).toBe(f.revision);
      expect(localGit(remote, "rev-parse", "main")).toBe(f.revision);
    },
    30_000,
  );
});

describe("portable source trial recipient checks", () => {
  it("respects LF text policies and refuses an asset with a conflicting checkout rule", async () => {
    const f = await fixture(files, "", true);
    const { contract } = f.prepared;
    if (contract.version !== 2) throw new Error("Expected portable assets");
    const cli = (action: string, direction = "forward") =>
      spawnSync(
        process.execPath,
        [join(f.bundle, "github-trial.mjs"), action, direction, f.project],
        {
          encoding: "utf8",
          env: isolatedChildEnv(),
        },
      );
    expect(spawnSync("git", ["init", "-q", f.project], { env: isolatedChildEnv() }).status).toBe(0);
    await writeFile(join(f.project, ".gitattributes"), "* text=auto eol=lf\n");
    const assetFolder = dirname(join(f.project, contract.assets[0]!.path));
    await mkdir(assetFolder, { recursive: true });
    const rules = join(assetFolder, ".gitattributes");
    await writeFile(rules, "*.woff2 text eol=crlf\n");
    const start = await snapshot(f.project);
    expect(cli("check").stderr).toMatch(/attribute/);
    expect(cli("patch").status).not.toBe(0);
    expect(await snapshot(f.project)).toEqual(start);
    await rm(rules);
    // This bundled license has CRLF bytes. A blanket LF rule conflicts with its exact digest.
    const underLf = await snapshot(f.project);
    const rejected = cli("patch");
    expect(rejected.status).not.toBe(0);
    expect(rejected.stderr).toMatch(/ibm-plex-sans-[a-f0-9]+\.txt/);
    expect(await snapshot(f.project)).toEqual(underLf);
    // The owner of this fixture keeps vendor licenses byte-exact and React source LF.
    await writeFile(join(f.project, ".gitattributes"), "* text=auto eol=lf\n*.txt -text -eol\n");
    const result = cli("patch");
    expect(result.status, result.stderr).toBe(0);
    expect(verify(f.bundle, f.project, "after").status).toBe(0);
    await writeFile(join(f.project, "unrelated.txt"), "New hours\n");
    const undo = cli("patch", "rollback");
    expect(undo.status, undo.stderr).toBe(0);
    expect(verify(f.bundle, f.project).status).toBe(0);
    expect(await readFile(join(f.project, "unrelated.txt"), "utf8")).toBe("New hours\n");
  }, 30000);

  it("refuses occupied asset paths and symlinked ancestors before applying, including byte-identical customer files", async () => {
    const f = await fixture(files, "", true);
    const contract = f.prepared.contract;
    if (contract.version !== 2) throw new Error("Expected a portable contract");
    const font = contract.assets.find((entry) => entry.path.endsWith(".woff2"))!;
    const target = join(f.project, font.path);
    const bundled = join(f.bundle, "assets", font.path.split("/").at(-1)!);
    expect(verify(f.bundle, f.project).status).toBe(0);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(bundled, target);
    expect(verify(f.bundle, f.project).stderr).toContain("already exists");
    expect(await readFile(target)).toEqual(await readFile(bundled));
    await rm(dirname(target), { recursive: true });
    const outside = join(f.base, "kept-assets");
    await mkdir(outside);
    await symlink(outside, dirname(target));
    expect(verify(f.bundle, f.project).stderr).toContain("Symlink");
    expect(await readdir(outside)).toEqual([]);
  });

  it("compares raw font and license bytes, refuses later changes and removes only the owned files", async () => {
    const f = await fixture(files, "", true);
    const contract = f.prepared.contract;
    if (contract.version !== 2) throw new Error("Expected a portable contract");
    const result = applyOwnedFixturePatch(f.bundle, f.project, "forward.patch");
    expect(result.status, result.stderr).toBe(0);
    expect(verify(f.bundle, f.project, "after").status).toBe(0);
    for (const file of contract.assets) {
      const target = join(f.project, file.path);
      const original = await readFile(target);
      expect(digest(original)).toBe(file.sha256);
      await writeFile(target, Buffer.alloc(original.length));
      expect(verify(f.bundle, f.project, "after").status).not.toBe(0);
      await writeFile(target, original);
    }
    if (process.platform !== "win32") {
      const target = join(f.project, contract.assets[0]!.path);
      await chmod(target, 0o755);
      expect(verify(f.bundle, f.project, "after").stderr).toContain("permissions");
      await chmod(target, 0o644);
    }
    const later = join(dirname(join(f.project, contract.assets[0]!.path)), "customer-note.txt");
    await writeFile(later, "Keep this new file.");
    const reverse = applyOwnedFixturePatch(f.bundle, f.project, "rollback.patch");
    expect(reverse.status, reverse.stderr).toBe(0);
    const before = verify(f.bundle, f.project);
    expect(before.status, before.stderr).toBe(0);
    expect(await readFile(later, "utf8")).toBe("Keep this new file.");
    for (const file of contract.assets)
      await expect(access(join(f.project, file.path))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("refuses corrupted bundled assets and altered binary payloads even when patch hashes have been recomputed", async () => {
    const f = await fixture(files, "", true);
    const contract = structuredClone(f.prepared.contract);
    if (contract.version !== 2) throw new Error("Expected a portable contract");
    const asset = contract.assets[0]!;
    const bundled = join(f.bundle, "assets", asset.path.split("/").at(-1)!);
    const clean = await readFile(bundled);
    await writeFile(bundled, Buffer.alloc(clean.length));
    expect(verify(f.bundle, f.project).status).not.toBe(0);
    await writeFile(bundled, clean);
    const changed = f.prepared.patch.replace(
      /(GIT binary patch\nliteral \d+\n[a-zA-Z])([!-~])/,
      (_, head: string, old: string) => head + (old === "0" ? "1" : "0"),
    );
    expect(changed).not.toBe(f.prepared.patch);
    contract.patchSha256 = digest(changed);
    await writeFile(join(f.bundle, "forward.patch"), changed);
    await writeFile(join(f.bundle, "trial-contract.json"), JSON.stringify(contract));
    await reseal(f.bundle);
    expect(verify(f.bundle, f.project).status).not.toBe(0);
    for (const file of files)
      expect(await readFile(join(f.project, file.path), "utf8")).toBe(file.content);
  });
});

describe("two-source recipient command", () => {
  function transfer(bundle: string, project: string, action: string, runtime: string[] = []) {
    return spawnSync(process.execPath, [...runtime, join(bundle, "apply.mjs"), action, project], {
      encoding: "utf8",
      timeout: 10_000,
      env: isolatedChildEnv(),
    });
  }

  it("round-trips exact CRLF and unterminated source bytes and retains unrelated work", async () => {
    const source = files.map((file) => ({
      ...file,
      content: file.content
        .trimEnd()
        .replace("; export", ";\nexport")
        .replaceAll("}.", "}\n.")
        .replaceAll("\n", "\r\n"),
    }));
    const f = await fixture(source);
    const original = await snapshot(f.project);
    for (const phase of ["apply", "apply"]) {
      const result = transfer(f.bundle, f.project, phase);
      expect(result.status, result.stderr).toBe(0);
    }
    for (const file of f.prepared.files)
      expect(await readFile(join(f.project, file.path))).toEqual(Buffer.from(file.after));
    const additional = Buffer.from([0, 13, 10, 255]);
    await writeFile(join(f.project, "unrelated.txt"), additional);
    for (const phase of ["undo", "undo"]) {
      const result = transfer(f.bundle, f.project, phase);
      expect(result.status, result.stderr).toBe(0);
    }
    expect(await snapshot(f.project)).toEqual({ ...original, "unrelated.txt": digest(additional) });
  });

  it("keeps all project files on drift, an unrecorded partial pair, or a changed bundle", async () => {
    const f = await fixture();
    const [component, stylesheet] = f.prepared.files;
    for (const state of ["mixed", "drift", "bundle"]) {
      await writeFile(
        join(f.project, component.path),
        state === "mixed" ? component.after : component.before,
      );
      await writeFile(
        join(f.project, stylesheet.path),
        stylesheet.before + (state === "drift" ? "/* owner edit */\n" : ""),
      );
      if (state === "bundle") await writeFile(join(f.bundle, "START-HERE.md"), "changed");
      const before = await snapshot(f.project);
      expect(transfer(f.bundle, f.project, "apply").status).not.toBe(0);
      expect(await snapshot(f.project)).toEqual(before);
    }
  });

  it("retains a changed proposed file when undo would conflict, and declines font packs before mutation", async () => {
    const f = await fixture();
    expect(transfer(f.bundle, f.project, "apply").status).toBe(0);
    const stylesheet = f.prepared.files[1];
    await writeFile(join(f.project, stylesheet.path), stylesheet.after + "/* changed by owner */");
    const changed = await snapshot(f.project);
    expect(transfer(f.bundle, f.project, "undo").status).not.toBe(0);
    expect(await snapshot(f.project)).toEqual(changed);
    const font = await fixture(files, "", true);
    const initial = await snapshot(font.project);
    expect(transfer(font.bundle, font.project, "apply").status).not.toBe(0);
    expect(await snapshot(font.project)).toEqual(initial);
  });

  it.each(["apply", "undo"])(
    "resumes an interrupted %s from a partially written second source",
    async (action) => {
      const f = await fixture();
      if (action === "undo") expect(transfer(f.bundle, f.project, "apply").status).toBe(0);
      // Instrument only this test child. Stop halfway through writing the second source.
      const hook = join(f.base, "interrupt.cjs");
      await writeFile(
        hook,
        [
          'const fs = require("node:fs/promises");',
          'const { basename } = require("node:path");',
          'const { O_EXCL } = require("node:fs").constants;',
          "const open = fs.open;",
          "fs.open = async (path, flags, ...rest) => {",
          "  const handle = await open(path, flags, ...rest);",
          '  if (basename(path) === "Booking.module.css" && typeof flags === "number" && (flags & O_EXCL)) {',
          "    const write = handle.write.bind(handle);",
          "    handle.write = async (bytes, offset, length, pos) => { await write(bytes, offset, Math.ceil(length / 2), pos); process.exit(73); };",
          "  }",
          "  return handle;",
          "};",
          'require("node:module").syncBuiltinESMExports();',
        ].join("\n"),
      );
      expect(transfer(f.bundle, f.project, action, ["--require", hook]).status).toBe(73);
      expect(transfer(f.bundle, f.project, action === "apply" ? "undo" : "apply").status).not.toBe(
        0,
      );
      const result = transfer(f.bundle, f.project, action);
      expect(result.status, result.stderr).toBe(0);
      expect(verify(f.bundle, f.project, action === "apply" ? "after" : "before").status).toBe(0);
      expect(await readdir(f.project)).toEqual(expect.arrayContaining(["src", "unrelated.txt"]));
      expect((await readdir(f.project)).length).toBe(2);
    },
  );
});

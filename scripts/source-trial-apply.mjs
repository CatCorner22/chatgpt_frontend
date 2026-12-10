#!/usr/bin/env node
// Two-file recipient transaction. It never imports or executes project code.
import { constants } from "node:fs";
import { randomUUID } from "node:crypto";
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  open,
  readdir,
  realpath,
  rename,
  rmdir,
  unlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { hash, inspectPath, readBounded, readTrial } from "./verify.mjs";

const stop = (message) => {
  throw new Error(message);
};
const conflict = "A recorded file changed. Keep your edits and review the two recorded paths.";
const recovery =
  "Recovery data differs from this transaction. Preserve the recovery directory and inspect the project.";
const sourcePath = (project, file) => join(project, file.path);
const staged = (dir, index) => join(dir, "next-" + index);
const saved = (dir, index) => join(dir, "saved-" + index);

function expected(bytes, file, phase) {
  return bytes.length === file[phase + "Bytes"] && hash(bytes) === file[phase + "Sha256"];
}

function materialize(bytes, hunk, file, to) {
  // Splitting on LF retains a preceding CR. The explicit patch marker carries final-newline state.
  const lines = bytes.toString("utf8").match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const end = hunk.start + hunk.previous.length;
  if (
    hunk.start < 0 ||
    end > lines.length ||
    hunk.previous.some((line, index) => line !== lines[hunk.start + index])
  )
    stop("The exact patch context differs from the recorded source.");
  const output = Buffer.from(
    [...lines.slice(0, hunk.start), ...hunk.proposed, ...lines.slice(end)].join(""),
  );
  if (!expected(output, file, to)) stop("Reconstructed output differs from the recorded digest.");
  return output;
}

async function inspectSource(path, file) {
  if (!(await inspectPath(path, "file", true))) return null;
  const bytes = await readBounded(path, Math.max(file.beforeBytes, file.afterBytes), conflict);
  const phase = expected(bytes, file, "before")
    ? "before"
    : expected(bytes, file, "after")
      ? "after"
      : "conflict";
  if (phase === "conflict") stop(conflict);
  return { phase, bytes };
}

async function writeNew(path, data, mode) {
  const handle = await open(path, "wx", 0o600);
  try {
    await handle.writeFile(data);
    await handle.chmod(mode);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

function pidExists(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    throw error;
  }
}

// A file per process avoids stealing a live lock during stale-lock recovery. Concurrent
// contenders may both decline; either can retry. A dead process can never hold its ticket.
async function acquire(project) {
  const key = process.platform === "win32" ? project.toLowerCase() : project;
  const directory = join(await realpath(tmpdir()), "focus-source-trial-lock-" + hash(key));
  try {
    await mkdir(directory, { mode: 0o700 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  await inspectPath(directory, "directory");
  const ticket = String(process.pid) + "-" + randomUUID();
  const ticketPath = join(directory, ticket);
  await writeNew(ticketPath, "Focus local source trial\n", 0o600);
  try {
    for (const name of await readdir(directory)) {
      if (name === ticket) continue;
      const match = /^([1-9]\d{0,9})-[a-f0-9-]{36}$/.exec(name);
      if (!match || (Number(match[1]) !== process.pid && pidExists(Number(match[1]))))
        stop("A transfer is already active. Wait for it to finish and retry.");
      // This is an expired ticket. Another waiting process may have removed it first.
      try {
        await unlink(join(directory, name));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
  } catch (error) {
    await unlink(ticketPath);
    throw error;
  }
  return async () => {
    await unlink(ticketPath);
  };
}

async function checkJournal(dir, id, action, files, from, to) {
  await inspectPath(dir, "directory");
  const permitted = new Set(["receipt", "next-0", "next-1", "saved-0", "saved-1"]);
  const names = await readdir(dir);
  const receipts = names.filter((name) => /^writing-[01]-[0-9]+-[0-9]+$/.test(name));
  if (names.some((name) => !permitted.has(name) && !receipts.includes(name))) stop(recovery);
  for (const [index] of files.entries()) if (markersFor(receipts, index).length > 1) stop(recovery);
  for (const name of receipts) {
    if ((await inspectPath(join(dir, name), "file")).size !== 0) stop(recovery);
  }
  const receipt = await readBounded(join(dir, "receipt"), 128);
  if (receipt.toString() !== id + "\n" + action + "\n") stop(recovery);
  for (const [index, file] of files.entries()) {
    const next = await readBounded(staged(dir, index), file[to + "Bytes"], recovery);
    if (!expected(next, file, to)) stop(recovery);
    const backup = saved(dir, index);
    if (await inspectPath(backup, "file", true)) {
      const bytes = await readBounded(backup, file[from + "Bytes"], recovery);
      if (!expected(bytes, file, from)) stop(recovery);
    }
  }
}

async function clearOwnedDirectory(dir, files) {
  // No recursive removal: an unexpected occupant is never removed.
  for (const name of await readdir(dir)) {
    if (/^writing-[01]-[0-9]+-[0-9]+$/.test(name)) await unlink(join(dir, name));
  }
  for (const index of files.keys()) {
    for (const path of [saved(dir, index), staged(dir, index)]) {
      if (await inspectPath(path, "file", true)) await unlink(path);
    }
  }
  if (await inspectPath(join(dir, "receipt"), "file", true)) await unlink(join(dir, "receipt"));
  await rmdir(dir);
}

async function prepareJournal(project, dir, info, action, sources, from, to) {
  const files = info.contract.files;
  if (sources.some((state) => !state || state.phase !== from))
    stop("The two files are in different states. Review the isolated checkout before continuing.");
  const hunks = action === "apply" ? info.forward : info.reverse;
  const outputs = sources.map((state, index) =>
    materialize(state.bytes, hunks[index], files[index], to),
  );
  const projectInfo = await inspectPath(project, "directory");
  const modes = [];
  for (const file of files) {
    const metadata = await inspectPath(sourcePath(project, file), "file");
    if (metadata.dev !== projectInfo.dev || metadata.mode & 0o7000)
      stop(
        "The trial requires regular files on one local filesystem with ordinary file permissions.",
      );
    modes.push(metadata.mode & 0o777);
  }
  const temporary = await mkdtemp(join(project, ".focus-prep-"));
  try {
    await chmod(temporary, 0o700);
    await writeNew(join(temporary, "receipt"), info.id + "\n" + action + "\n", 0o600);
    for (const [index, bytes] of outputs.entries())
      await writeNew(staged(temporary, index), bytes, modes[index]);
    await rename(temporary, dir);
  } catch (error) {
    await clearOwnedDirectory(temporary, files);
    throw error;
  }
}

const markersFor = (names, index) =>
  names.filter((name) => name.startsWith("writing-" + index + "-"));
const identityOf = (stats) => stats.dev.toString() + "-" + stats.ino.toString();

async function checkedPrefix(handle, desired, identity) {
  const stats = await handle.stat({ bigint: true });
  if (!stats.isFile() || identityOf(stats) !== identity || stats.size > BigInt(desired.length))
    stop(conflict);
  const length = Number(stats.size);
  const prefix = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await handle.read(prefix, offset, length - offset, offset);
    if (bytesRead === 0) stop(conflict);
    offset += bytesRead;
  }
  if (!prefix.equals(desired.subarray(0, length))) stop(conflict);
  return length;
}

async function currentPhase(target, file, to, hasBackup, identity, desired) {
  const entry = await inspectPath(target, "file", true);
  if (!entry) {
    if (identity) stop(conflict);
    return null;
  }
  if (hasBackup && identity) {
    const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      return (await checkedPrefix(handle, desired, identity)) === desired.length ? to : "writing";
    } finally {
      await handle.close();
    }
  }
  if (hasBackup && entry.size === 0)
    stop(
      "An empty file lacks a write receipt. Move it aside to preserve it, then rerun this command.",
    );
  return (await inspectSource(target, file)).phase;
}

async function install(target, dir, index, desired, identity, mode) {
  // Exclusive creation keeps any intervening owner file intact. The journal records the
  // physical file identity before the first content write, so a partial write is resumable.
  const flags = identity
    ? constants.O_RDWR | (constants.O_NOFOLLOW ?? 0)
    : constants.O_RDWR | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0);
  const handle = await open(target, flags, 0o600);
  try {
    if (!identity) {
      identity = identityOf(await handle.stat({ bigint: true }));
      await writeNew(join(dir, "writing-" + index + "-" + identity), "", 0o600);
    }
    let offset = await checkedPrefix(handle, desired, identity);
    while (offset < desired.length) {
      const { bytesWritten } = await handle.write(desired, offset, desired.length - offset, offset);
      if (!bytesWritten) stop("The filesystem could not finish writing the recorded source.");
      offset += bytesWritten;
    }
    await handle.chmod(mode & 0o777);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function finishTransaction(project, dir, files, from, to) {
  const plans = [];
  const names = await readdir(dir);
  for (const [index, file] of files.entries()) {
    const target = sourcePath(project, file),
      backup = saved(dir, index);
    const desired = await readBounded(staged(dir, index), file[to + "Bytes"], recovery);
    const marker = markersFor(names, index)[0];
    const identity = marker?.split("-").slice(2).join("-");
    const hasBackup = !!(await inspectPath(backup, "file", true));
    const phase = await currentPhase(target, file, to, hasBackup, identity, desired);
    if (hasBackup ? phase === from : phase !== from || identity) stop(recovery);
    const mode = (await inspectPath(staged(dir, index), "file")).mode;
    plans.push({ index, file, target, backup, desired, identity, hasBackup, mode });
  }
  for (const { index, file, target, backup, desired, identity, hasBackup, mode } of plans) {
    const phase = await currentPhase(target, file, to, hasBackup, identity, desired);
    if (phase === to) {
      // An interruption can occur after the last byte and before mode restoration.
      const current = await inspectPath(target, "file");
      if (identity && (current.mode & 0o777) !== (mode & 0o777))
        await install(target, dir, index, desired, identity, mode);
      continue;
    }
    if (!hasBackup) {
      if (phase !== from) stop(conflict);
      await rename(target, backup);
      const captured = await readBounded(backup, file[from + "Bytes"], conflict).catch(() => null);
      if (!captured || !expected(captured, file, from)) {
        // Retain the moved bytes and never replace an independently created recipient path.
        await copyFile(backup, target, constants.COPYFILE_EXCL);
        stop(
          "A concurrent edit was preserved in the project and the recovery directory. Review both copies.",
        );
      }
    }
    await install(target, dir, index, desired, identity, mode);
  }
  for (const file of files) {
    if ((await inspectSource(sourcePath(project, file), file))?.phase !== to) stop(conflict);
  }
}

async function run(project, action, info) {
  const { files } = info.contract;
  if (info.assets.length)
    stop("Use the bundled Git workflow for this trial, which also transfers font assets.");
  const from = action === "apply" ? "before" : "after";
  const to = from === "before" ? "after" : "before";
  // One short, contract-bound journal per checkout also excludes overlapping old trials.
  const dir = join(project, ".focus-source-trial");
  const release = await acquire(project);
  try {
    const existing = await inspectPath(dir, "directory", true);
    if (!existing) {
      const sources = [];
      for (const file of files) sources.push(await inspectSource(sourcePath(project, file), file));
      if (sources.every((state) => state?.phase === to)) {
        process.stdout.write("Both files already match the requested " + to + " state.\n");
        return;
      }
      await prepareJournal(project, dir, info, action, sources, from, to);
    } else {
      const receipt = await readBounded(join(dir, "receipt"), 128);
      const opposite = action === "apply" ? "undo" : "apply";
      if (receipt.toString() === info.id + "\n" + opposite + "\n")
        stop(
          "An interrupted " +
            opposite +
            " operation exists. Rerun that command before changing direction.",
        );
    }
    await checkJournal(dir, info.id, action, files, from, to);
    await finishTransaction(project, dir, files, from, to);
    // Detach a completed journal in one rename. Even an interruption in subsequent cleanup
    // cannot leave an ambiguous live transaction. Any detached directory holds only local copies.
    const completed = join(project, ".focus-done-" + randomUUID().slice(0, 13));
    await rename(dir, completed);
    await clearOwnedDirectory(completed, files);
    process.stdout.write(
      "Verified both exact " +
        to +
        " files. " +
        (action === "apply" ? "Applied" : "Restored") +
        " the two-source trial.\n",
    );
  } finally {
    await release();
  }
}

async function main() {
  const [action, root, ...extra] = process.argv.slice(2);
  if (!["apply", "undo"].includes(action) || !root || extra.length)
    stop("Usage: node apply.mjs apply|undo <isolated-project>");
  const project = resolve(root);
  await inspectPath(project, "directory");
  const canonical = await realpath(project);
  const bundle = dirname(fileURLToPath(import.meta.url));
  const relation = relative(canonical, bundle);
  if (
    !relation ||
    (!relation.startsWith(".." + sep) &&
      relation !== ".." &&
      !/^(?:[A-Za-z]:|[/\\])/.test(relation))
  )
    stop("Extract the Focus bundle outside the project before running the trial.");
  await run(canonical, action, await readTrial(canonical));
}

main().catch((error) => {
  let detail =
    "A filesystem operation failed. Preserve your files and rerun the same command after resolving the filesystem issue.";
  if (error instanceof Error && !error.code) detail = error.message;
  if (error?.code === "ENAMETOOLONG")
    detail =
      "This filesystem path is too long. Move the isolated checkout, including its recovery directory, to a shorter path and rerun the same command.";
  process.stderr.write("Source trial failed: " + detail.slice(0, 300) + "\n");
  process.exitCode = 1;
});

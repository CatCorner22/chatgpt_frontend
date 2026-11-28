import { readFile, writeFile } from "node:fs/promises";
import JSZip from "jszip";

const root = new URL("../examples/price-comprehension/", import.meta.url);
const archive = new JSZip();
for (const name of [
  "START-HERE.txt",
  "pages/cedar.html",
  "pages/linden.html",
  "tally.csv",
  "score.html",
]) {
  archive.file(name, await readFile(new URL("materials/" + name, root)), {
    createFolders: false,
    date: new Date("2026-11-25T00:00:00Z"),
  });
}
const bytes = await archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
const target = new URL("Focus-Price-Comprehension-Pilot.zip", root);
if (process.argv.includes("--check")) {
  if (!bytes.equals(await readFile(target)))
    throw new Error("The price pilot differs from its materials. Rebuild it before release.");
} else {
  await writeFile(target, bytes);
}

import assert from "node:assert/strict";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const out = resolve(root, "artifacts/personal-workbench/Focus-Personal-Workbench.html");
const result = await build({
  root,
  configFile: false,
  envDir: false,
  publicDir: false,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    "import.meta.env.VITE_FOCUS_HOSTED": JSON.stringify("false"),
  },
  resolve: {
    alias: [
      { find: "@/components/ui/button", replacement: resolve(here, "Button.tsx") },
      { find: "@", replacement: resolve(root, "src") },
    ],
  },
  build: {
    target: "es2022",
    write: false,
    cssCodeSplit: false,
    minify: true,
    license: { fileName: "notices.md" },
    lib: { entry: resolve(here, "App.tsx"), name: "FocusPersonalWorkbench", formats: ["iife"] },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const outputs = (Array.isArray(result) ? result : [result]).flatMap((bundle) => bundle.output);
const script = outputs.find((output) => output.type === "chunk");
const css = outputs.find((output) => output.type === "asset" && output.fileName.endsWith(".css"));
const notices = outputs.find(
  (output) => output.type === "asset" && output.fileName === "notices.md",
);
assert.ok(
  script && css && notices && outputs.length === 3,
  "Expected one script, stylesheet and license notice.",
);
// Rolldown lists the entry itself for lazy font imports it folded into the IIFE.
assert.ok(
  !script.imports.length && script.dynamicImports.every((file) => file === script.fileName),
  "The offline script must be self-contained.",
);

const fonts = resolve(root, "src/lib/authored-families");
const fontNotices = [];
for (const filename of (await readdir(fonts)).filter((name) => name.endsWith(".json")).sort()) {
  const family = JSON.parse(await readFile(resolve(fonts, filename), "utf8"));
  fontNotices.push(family.name + "\n" + family.license.text);
}
const escapeHtml = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const body = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Focus Personal Workbench</title><style>${String(css.source).replace(/<\/style/gi, "<\\/style")}</style></head>
<body><div id="app"></div><noscript>Enable JavaScript to use the workbench.</noscript>
<details id="licenses" class="wrap notices"><summary>Component notices and artwork</summary><p>Reverie is Blake Reagan’s copyrighted character.</p><pre>${escapeHtml([notices.source, ...fontNotices].join("\n\n"))}</pre></details>
<script>${script.code.replace(/<\/script/gi, "<\\/script")}</script></body></html>\n`;
await mkdir(dirname(out), { recursive: true });
await writeFile(out, body);
console.log("Built " + out);

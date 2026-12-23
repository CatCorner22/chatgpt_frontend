import { buildStarter, type Adjustment, type Kind, type Starter } from "./starter";
import probe from "./starter-probe.js?raw";

export const sizes = [
  { width: 320, height: 640 },
  { width: 599, height: 640 },
  { width: 600, height: 640 },
  { width: 600, height: 360 },
  { width: 768, height: 640 },
  { width: 844, height: 390 },
  { width: 1024, height: 600 },
  { width: 1280, height: 800 },
];
type Size = (typeof sizes)[number];
export type Reading = Size & {
  actionBottom: number;
  entryTop: number;
  titleHeight: number;
  overflow: number;
  taskPassed: boolean;
};
export type Report = {
  original: Reading[];
  repair?: { adjustment: Adjustment; html: string; readings: Reading[] };
};

export function fits(r: Reading) {
  return r.actionBottom <= r.height && r.titleHeight <= r.height * 0.35;
}

export function validReading(r: Reading, size: Size) {
  return (
    r.width === size.width &&
    r.height === size.height &&
    typeof r.taskPassed === "boolean" &&
    [r.overflow, r.titleHeight, r.actionBottom, r.entryTop].every(Number.isSafeInteger) &&
    r.overflow >= 0 &&
    r.entryTop > 0 &&
    r.titleHeight > 0 &&
    r.actionBottom > 0
  );
}

export function safeToOffer(before: Reading[], after: Reading[]) {
  return (
    before.length === sizes.length &&
    after.length === sizes.length &&
    sizes.every((size, i) => {
      const a = before[i],
        b = after[i];
      return (
        a &&
        b &&
        validReading(a, size) &&
        validReading(b, size) &&
        a.taskPassed &&
        b.taskPassed &&
        !a.overflow &&
        !b.overflow &&
        fits(b) &&
        (b.entryTop <= a.entryTop || b.entryTop + 32 <= b.height) &&
        b.actionBottom <= a.actionBottom &&
        b.titleHeight <= a.titleHeight
      );
    }) &&
    before.some((r) => !fits(r))
  );
}

function measure(html: string, size: Size, signal: AbortSignal) {
  return new Promise<Reading>((resolve, reject) => {
    signal.throwIfAborted();
    const frame = document.createElement("iframe");
    const run = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    frame.setAttribute("sandbox", "allow-scripts allow-forms");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = `position:fixed;left:0;top:0;border:0;opacity:0;pointer-events:none;clip-path:inset(100%);width:${size.width}px;height:${size.height}px`;
    // No probe or measurement data goes into the preview or download.
    frame.srcdoc = html.replace(
      "</body>",
      () => `<script data-run="${run}">${probe}</script></body>`,
    );
    const timeout = window.setTimeout(stop, 5000);
    function dispose() {
      clearTimeout(timeout);
      window.removeEventListener("message", receive);
      signal.removeEventListener("abort", stop);
      frame.remove();
    }
    function stop() {
      dispose();
      reject(new Error("Starter check interrupted"));
    }
    function receive(event: MessageEvent) {
      if (event.source !== frame.contentWindow || event.data?.run !== run) return;
      if (!validReading(event.data, size)) return stop();
      dispose();
      resolve(event.data);
    }
    window.addEventListener("message", receive);
    signal.addEventListener("abort", stop, { once: true });
    document.body.append(frame);
  });
}

export const readingModes = ["standard", "large", "spaced"] as const;
export type ReadingMode = (typeof readingModes)[number];
export const modeLabels = {
  standard: "Standard",
  large: "Larger type",
  spaced: "Wider spacing",
} as const;

// Use the same fixed styles in measured copies and in the screen inspector.
// Generated HTML only. Neither the project nor the downloadable page is edited.
export function readingPreview(html: string, mode: ReadingMode) {
  if (mode === "standard") return html;
  const css =
    mode === "large"
      ? "html{font-size:150%!important}"
      : "*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}";
  return html.replace(
    "</head>",
    () => '<style data-focus-reading="' + mode + '">' + css + "</style></head>",
  );
}

export async function measureReading(html: string, mode: ReadingMode, signal: AbortSignal) {
  signal.throwIfAborted();
  const copy = readingPreview(html, mode);
  const results = [];
  for (const size of sizes) results.push(await measure(copy, size, signal));
  return results;
}

// Only generated starters can enter the sandbox. Source-trial uploads never reach this path.
export async function checkStarter(
  kind: Kind,
  draft: Starter,
  signal: AbortSignal,
): Promise<Report> {
  const sample = (html: string) => measureReading(html, "standard", signal);
  const original = await sample(buildStarter(kind, draft));
  if (original.some((r) => !r.taskPassed || r.overflow) || original.every(fits))
    return { original };
  const formFirst = kind === "app" && original.some((r) => r.actionBottom > r.height);
  const compact = !formFirst || original.some((r) => r.titleHeight > r.height * 0.35);
  // Prefer moving the field alone. Only reduce type if the measured result
  // still puts the button or the start of the list out of reach.
  for (const reduceType of compact ? [true] : [false, true]) {
    const adjustment = { formFirst, compact: reduceType };
    const html = buildStarter(kind, draft, adjustment);
    const readings = await sample(html);
    if (safeToOffer(original, readings))
      return { original, repair: { adjustment, html, readings } };
    if (readings.some((r) => !r.taskPassed || r.overflow)) break;
  }
  return { original };
}

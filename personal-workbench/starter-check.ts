import { buildStarter, type Adjustment, type Kind, type Starter } from "./starter";
import probe from "./starter-probe.js?raw";

const sizes = [
  { width: 320, height: 640 },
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

function valid(r: Reading, size: Size) {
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
        valid(a, size) &&
        valid(b, size) &&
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
      if (!valid(event.data, size)) return stop();
      dispose();
      resolve(event.data);
    }
    window.addEventListener("message", receive);
    signal.addEventListener("abort", stop, { once: true });
    document.body.append(frame);
  });
}

// Only generated starters can enter the sandbox. Source-trial uploads never reach this path.
export async function checkStarter(
  kind: Kind,
  draft: Starter,
  signal: AbortSignal,
): Promise<Report> {
  const sample = async (html: string) => {
    const results = [];
    for (const size of sizes) results.push(await measure(html, size, signal));
    return results;
  };
  const original = await sample(buildStarter(kind, draft));
  if (original.some((r) => !r.taskPassed || r.overflow) || original.every(fits))
    return { original };
  const formFirst = kind === "app" && original.some((r) => r.actionBottom > r.height);
  const compact = (r: Reading) => r.titleHeight > r.height * 0.35 || (!formFirst && !fits(r));
  const adjustment = {
    formFirst,
    phone: original.some((r) => r.width < 600 && compact(r)),
    wide: original.some((r) => r.width >= 600 && compact(r)),
  };
  // Prefer moving the field alone. Only reduce type if the measured result
  // still puts the button or the start of the list out of reach.
  for (let pass = 0; pass < 2; pass++) {
    const html = buildStarter(kind, draft, adjustment);
    const readings = await sample(html);
    if (safeToOffer(original, readings))
      return { original, repair: { adjustment, html, readings } };
    if (!formFirst || readings.some((r) => !r.taskPassed || r.overflow)) break;
    const missed = readings.filter((r) => !fits(r) || r.entryTop + 32 > r.height);
    if (!missed.some((r) => (r.width < 600 ? !adjustment.phone : !adjustment.wide))) break;
    for (const r of missed) adjustment[r.width < 600 ? "phone" : "wide"] = true;
  }
  return { original };
}

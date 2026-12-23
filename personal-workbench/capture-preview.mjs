// From a project with playwright-core installed, run:
// Copy the command for the current phase and attempt from Focus.
// Set CHROMIUM_PATH to a local Chrome/Chromium executable when needed.
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { checkKeyboardTask, validTask } from "./keyboard-task.mjs";

const usage =
  "Usage: node capture-preview.mjs http://localhost:5173 375 1280 REVIEW_ID baseline 1 [--try-keyboard [--try-recovery]]";
const isLoopback = (url) =>
  ["http:", "https:"].includes(url.protocol) &&
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
  !url.username &&
  !url.password;

function readWidth(raw, fallback) {
  if (raw === undefined) return fallback;
  const width = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isInteger(width) || width < 240 || width > 3840) {
    throw new Error("Supply integer widths from 240 to 3840 CSS pixels.");
  }
  return width;
}

async function loadTask(captureId, allowRecovery) {
  const file = JSON.parse(await readFile("focus-task.json", "utf8"));
  const task = file?.keyboardTask;
  if (
    !captureId ||
    file?.format !== "focus-keyboard-task-v1" ||
    file.captureId !== captureId ||
    !validTask(task) ||
    (task.role === "recovery") !== allowRecovery
  ) {
    throw new Error("Use the keyboard task file and flags from this review.");
  }
  const { role, name, outcome, field, sample, error } = task;
  return {
    role,
    name,
    outcome,
    ...(allowRecovery && { field, sample, error }),
  };
}

async function capture(browser, target, width, keyboardTask) {
  const context = await browser.newContext({
    viewport: { width, height: 860 },
    serviceWorkers: "block",
    acceptDownloads: false,
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(3000);
    let blockedAction = false;
    let recoveryStarted = false;
    if (keyboardTask) {
      context.on("page", (popup) => {
        blockedAction = true;
        void popup.close().catch(() => {});
      });
      page.on("download", () => {
        blockedAction = true;
      });
      page.on("dialog", (dialog) => {
        blockedAction = true;
        void dialog.dismiss().catch(() => {});
      });
    }
    let pageErrorCount = 0;
    let externalRequest = false;
    const allowedResource = (url) =>
      isLoopback(url) || ["data:", "blob:", "about:"].includes(url.protocol);
    page.on("pageerror", () => pageErrorCount++);
    await context.route("**/*", (route) => {
      if (keyboardTask) {
        const url = new URL(route.request().url());
        if (
          recoveryStarted ||
          !["GET", "HEAD"].includes(route.request().method()) ||
          (["http:", "https:"].includes(url.protocol) && url.origin !== target.origin)
        ) {
          blockedAction = true;
          return route.abort();
        }
      }
      if (allowedResource(new URL(route.request().url()))) return route.continue();
      externalRequest = true;
      return route.abort();
    });
    // Block external sockets as well as fetches, without closing local dev-server sockets.
    await context.routeWebSocket("**/*", (socket) => {
      if (keyboardTask) {
        socket.close();
        return;
      }
      const destination = new URL(socket.url());
      if (
        ["ws:", "wss:"].includes(destination.protocol) &&
        ["localhost", "127.0.0.1", "[::1]"].includes(destination.hostname)
      ) {
        socket.connectToServer();
      } else {
        externalRequest = true;
        socket.close();
      }
    });
    const response = await page.goto(target.href, {
      waitUntil: "load",
      timeout: 15000,
    });
    if (!response || !response.ok() || !isLoopback(new URL(page.url()))) {
      throw new Error("The local preview did not load successfully.");
    }
    const dimensions = await page.evaluate(async () => {
      const layout = async () => {
        await document.fonts.ready;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const root = document.documentElement;
        return {
          scrollWidth: root.scrollWidth,
          viewportWidth: root.clientWidth,
        };
      };
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Initial layout timed out.")), 10000);
      });
      try {
        return await Promise.race([layout(), timeout]);
      } finally {
        clearTimeout(timer);
      }
    });
    let journey;
    if (keyboardTask) {
      recoveryStarted = keyboardTask.role === "recovery";
      journey = await checkKeyboardTask(page, keyboardTask, recoveryStarted);
      if (blockedAction || new URL(page.url()).origin !== target.origin) {
        journey = { status: "inconclusive", reason: "unsafe" };
      }
    }
    if (externalRequest)
      throw new Error("This preview requested an external resource. Use a fully local preview.");
    if (!dimensions.viewportWidth || !dimensions.scrollWidth)
      throw new Error("The initial layout could not be measured.");
    return { ...dimensions, pageErrorCount, ...(journey && { journey }) };
  } finally {
    await context.close();
  }
}

async function main() {
  const [input, phone, desktop, id, phase, attemptText, flag, recoveryFlag, ...extra] =
    process.argv.slice(2);
  if (
    !input ||
    extra.length ||
    (flag !== undefined && flag !== "--try-keyboard") ||
    (recoveryFlag !== undefined && recoveryFlag !== "--try-recovery")
  )
    throw new Error(usage);
  const captureId = id === "-" ? undefined : id;
  const attempt = Number(attemptText);
  if (
    phase !== undefined &&
    (!["baseline", "revision"].includes(phase) ||
      !/^[1-9]\d*$/.test(attemptText ?? "") ||
      !Number.isSafeInteger(attempt))
  ) {
    throw new Error("Copy the phase and attempt number from the current Focus command.");
  }
  if (captureId !== undefined && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(captureId))
    throw new Error("Copy the review ID from the capture command in Focus.");
  const target = new URL(input);
  if (
    !/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(input) ||
    !isLoopback(target)
  ) {
    throw new Error("Supply an HTTP or HTTPS address on localhost, 127.0.0.1 or [::1].");
  }
  const widths = {
    phone: readWidth(phone, 375),
    desktop: readWidth(desktop, 1280),
  };
  if (widths.phone >= widths.desktop)
    throw new Error("The phone width must be smaller than the desktop width.");
  const keyboardTask = flag
    ? await loadTask(captureId, recoveryFlag === "--try-recovery")
    : undefined;
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    // Chromium follows redirects at the network layer. Keep non-loopback destinations offline there too.
    proxy: {
      server: "http://127.0.0.1:9",
      bypass: "localhost,127.0.0.1,[::1]",
    },
  });
  try {
    const measurements = {
      phone: await capture(browser, target, widths.phone, keyboardTask),
      desktop: await capture(browser, target, widths.desktop, keyboardTask),
    };
    process.stdout.write(
      JSON.stringify(
        {
          ...(phase
            ? { format: "focus-preview-v2", phase, attempt }
            : { format: "focus-preview-v1" }),
          captureId,
          keyboardTask,
          widths,
          measurements,
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

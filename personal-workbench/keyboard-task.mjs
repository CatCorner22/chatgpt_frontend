export function validTask(task) {
  const text = (value, max) =>
    typeof value === "string" && value.trim() !== "" && value.length <= max;
  return (
    !!task &&
    ["button", "link", "checkbox", "recovery"].includes(task.role) &&
    text(task.name, 100) &&
    (task.role === "checkbox" ? task.outcome === "" : text(task.outcome, 160)) &&
    (task.role !== "recovery" ||
      (text(task.field, 100) &&
        text(task.error, 160) &&
        ["email", "text"].includes(task.sample) &&
        task.error.trim().replace(/\s+/g, " ") !== task.outcome.trim().replace(/\s+/g, " ")))
  );
}

export async function checkKeyboardTask(page, task, allowRecovery = false) {
  const inconclusive = (reason) => ({ status: "inconclusive", reason });
  const failed = (reason) => ({ status: "failed", reason });
  if (!validTask(task) || (task.role === "recovery" && !allowRecovery))
    return inconclusive("unsafe");

  // These callbacks run in the page. Only booleans and fixed status codes leave it.
  function checkboxState(node) {
    if (node instanceof HTMLInputElement && node.type === "checkbox")
      return node.indeterminate ? null : node.checked;
    const value = node.getAttribute("aria-checked");
    return value === "true" ? true : value === "false" ? false : null;
  }

  function safeControl(node, role) {
    if (node.closest('[contenteditable]:not([contenteditable="false"])')) return false;
    if (node instanceof HTMLInputElement && !["checkbox", "button", "submit"].includes(node.type))
      return false;
    if (
      (node instanceof HTMLButtonElement || node instanceof HTMLInputElement) &&
      node.form &&
      ["submit", "reset", "image"].includes(node.type)
    )
      return false;
    const link = node.closest("a, area");
    if (!link) return role !== "link";
    if (!link.hasAttribute("href") || link.hasAttribute("download") || link.hasAttribute("ping"))
      return false;
    const target = link.getAttribute("target") ?? document.querySelector("base[target]")?.target;
    if (target && target.toLowerCase() !== "_self") return false;
    const url = new URL(link.getAttribute("href"), link.baseURI);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      url.origin === location.origin &&
      !url.username &&
      !url.password
    );
  }

  function exposed(subject, expectedText) {
    const displayed = (el) =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    function hitAt(x, y) {
      let hit = document.elementFromPoint(x, y);
      while (hit?.shadowRoot) {
        const inner = hit.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === hit || inner.getRootNode() !== hit.shadowRoot) break;
        hit = inner;
      }
      return hit;
    }
    if (expectedText === null) {
      if (!displayed(subject)) return false;
      const rect = subject.getBoundingClientRect();
      const center = hitAt((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
      for (let node = center; node; node = node.parentElement ?? node.getRootNode().host)
        if (node === subject) return true;
      return false;
    }
    function exposedPiece(owner, rect) {
      const left = Math.max(0, rect.left),
        right = Math.min(innerWidth, rect.right);
      const top = Math.max(0, rect.top),
        bottom = Math.min(innerHeight, rect.bottom);
      if (right <= left || bottom <= top) return false;
      return [0.25, 0.5, 0.75].some(
        (fraction) => hitAt(left + (right - left) * fraction, (top + bottom) / 2) === owner,
      );
    }
    const normalize = (value) => value.replace(/\s+/g, " ").trim();
    return subject.some((el) => {
      if (!displayed(el)) return false;
      const input = el instanceof HTMLInputElement;
      const text = input ? el.value : el.innerText;
      if (typeof text !== "string" || normalize(text) !== normalize(expectedText)) return false;
      if (input) return exposedPiece(el, el.getBoundingClientRect());
      // Sample the rendered text itself. Its container can be visible while the
      // text sits inside a clipped panel or underneath an opaque overlay.
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let part = walker.nextNode(); part; part = walker.nextNode()) {
        if (!part.textContent.trim() || !displayed(part.parentElement)) continue;
        range.selectNodeContents(part);
        if ([...range.getClientRects()].some((rect) => exposedPiece(part.parentElement, rect)))
          return true;
      }
      return false;
    });
  }

  const focused = (node) =>
    node.isConnected &&
    node.getRootNode().activeElement === node &&
    !node.shadowRoot?.activeElement;
  let unexpected = false;
  const flagUnexpected = () => {
    unexpected = true;
  };
  const events = ["popup", "download", "filechooser", "pageerror"];
  // This path only runs in a fresh disposable context, offline after page load.
  // An ordinary button task must still refuse every form submission.
  async function exerciseRecovery(original) {
    const field = page
      .getByRole("textbox", { name: task.field, exact: true })
      .filter({ visible: true });
    const button = page
      .getByRole("button", { name: task.name, exact: true })
      .filter({ visible: true });
    const counts = await Promise.all([field.count(), button.count()]);
    if (counts.includes(0)) return inconclusive("missing");
    if (counts.some((n) => n !== 1)) return inconclusive("ambiguous");
    const [input] = await field.elementHandles();
    const [submit] = await button.elementHandles();
    const interrupted = () => unexpected || page.isClosed() || page.url() !== original.href;
    const sample = task.sample === "email" ? "reader@example.test" : "Garden walk";
    const same = (locator, element) =>
      locator.evaluateAll((nodes, el) => nodes.length === 1 && nodes[0] === el, element);
    const allowed = (value) =>
      page.evaluate(
        ({ input, submit, value, email }) => {
          const form = input.form;
          return (
            input instanceof HTMLInputElement &&
            (input.type === "text" || (email && input.type === "email")) &&
            !input.readOnly &&
            input.value === value &&
            submit instanceof HTMLButtonElement &&
            submit.type === "submit" &&
            !submit.matches("[formaction],[formtarget],[formmethod]") &&
            form instanceof HTMLFormElement &&
            form === submit.form &&
            form.elements.length === 2 &&
            form.contains(input) &&
            form.contains(submit) &&
            !form.matches("[action],[target],[method]") &&
            !document.querySelector("base[target]") &&
            ![input, submit].some((node) => node.closest("a,[contenteditable]"))
          );
        },
        { input, submit, value, email: task.sample === "email" },
      );
    // Scrolling down to a pre-existing message cannot count as recovery.
    const rendered = (text) => page.getByText(text, { exact: true }).filter({ visible: true });
    const shown = (text) => rendered(text).evaluateAll(exposed, text);
    const present = async (text) => (await rendered(text).count()) > 0;
    async function reach(element, value, direction = "Tab") {
      if (!(await element.isEnabled())) return failed("disabled");
      for (let step = 0; step < 40 && !(await element.evaluate(focused)); step++) {
        if (interrupted()) return inconclusive("interrupted");
        await page.keyboard.press(direction);
      }
      if (interrupted() || !(await same(field, input)) || !(await same(button, submit)))
        return inconclusive("interrupted");
      if (!(await element.evaluate(focused))) return inconclusive("not-reached");
      if (!(await element.evaluate(exposed, null))) return failed("obscured");
      if (!(await allowed(value))) return inconclusive("unsafe");
      return null;
    }
    let watch;
    try {
      if (!(await allowed(""))) return inconclusive("unsafe");
      if ((await present(task.outcome)) || (await present(task.error)))
        return inconclusive("already-present");
      // Require a real submit event for each Enter, canceled by the app. Never
      // let a native form navigation stand in for client-side validation.
      watch = await submit.evaluateHandle((button) => {
        const events = [];
        const listen = (event) => events.push(event);
        window.addEventListener("submit", listen, true);
        return {
          valid(count) {
            return (
              events.length === count &&
              events.every(
                (event) => event.isTrusted && event.defaultPrevented && event.submitter === button,
              )
            );
          },
          stop() {
            window.removeEventListener("submit", listen, true);
          },
        };
      });
      for (const attempt of [1, 2]) {
        const retry = attempt === 2;
        const fieldIssue = await reach(input, "", retry ? "Shift+Tab" : "Tab");
        if (fieldIssue) return fieldIssue;
        if (retry) {
          if (await present(task.outcome)) return inconclusive("already-present");
          for (const char of sample) {
            if (interrupted() || !(await input.evaluate(focused)))
              return inconclusive("interrupted");
            await page.keyboard.type(char);
          }
        }
        const buttonIssue = await reach(submit, retry ? sample : "");
        if (buttonIssue) return buttonIssue;
        if ((await present(task.outcome)) || (!retry && (await present(task.error))))
          return inconclusive("already-present");
        if (
          interrupted() ||
          !(await submit.evaluate(focused)) ||
          !(await watch.evaluate((w, n) => w.valid(n), attempt - 1))
        )
          return inconclusive("interrupted");
        await page.keyboard.press("Enter");
        const deadline = Date.now() + 2000;
        let stableSince = 0;
        while (true) {
          if (interrupted()) return inconclusive("interrupted");
          const visibleSuccess = await shown(task.outcome);
          const error = retry ? await present(task.error) : await shown(task.error);
          if (interrupted()) return inconclusive("interrupted");
          if (!retry && visibleSuccess) return failed("accepted-blank");
          const matched = retry ? visibleSuccess && !error : error;
          stableSince = matched ? stableSince || Date.now() : 0;
          if (stableSince && Date.now() - stableSince >= 100) {
            if (!(await watch.evaluate((w, n) => w.valid(n), attempt)))
              return inconclusive("unsafe");
            break;
          }
          // A slow first reading can arrive at the deadline. Give an observed
          // match its full stability window before treating it as missing.
          if (!matched && Date.now() >= deadline)
            return failed(
              !retry
                ? "missing-error"
                : visibleSuccess && error
                  ? "stale-error"
                  : "missing-success",
            );
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      }
      return interrupted()
        ? inconclusive("interrupted")
        : { status: "passed", reason: "recovered" };
    } finally {
      if (watch) await watch.evaluate((w) => w.stop()).catch(() => {});
      for (const handle of [input, submit, watch])
        if (handle) await handle.dispose().catch(() => {});
    }
  }
  let control;
  try {
    const original = new URL(page.url());
    if (
      !["http:", "https:"].includes(original.protocol) ||
      !["localhost", "127.0.0.1", "[::1]"].includes(original.hostname) ||
      original.username ||
      original.password
    )
      return inconclusive("unsafe");
    for (const event of events) page.on(event, flagUnexpected);
    if (task.role === "recovery") {
      events.push("framenavigated");
      page.on("framenavigated", flagUnexpected);
      await page.context().setOffline(true);
      return await exerciseRecovery(original);
    }
    const named = page.getByRole(task.role, { name: task.name, exact: true });
    const visible = named.filter({ visible: true });
    const count = await visible.count();
    if (!count) {
      const hidden = page.getByRole(task.role, {
        name: task.name,
        exact: true,
        includeHidden: true,
      });
      return (await hidden.count()) ? failed("not-visible") : inconclusive("missing");
    }
    if (count !== 1) return inconclusive("ambiguous");
    const sameTarget = () =>
      visible.evaluateAll(
        (nodes, expected) => nodes.length === 1 && nodes[0] === expected,
        control,
      );
    [control] = await visible.elementHandles();
    if (!control || !(await sameTarget())) return inconclusive("interrupted");
    if (!(await control.isEnabled())) return failed("disabled");
    if (
      !(await control.evaluate((el) =>
        el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      ))
    )
      return failed("not-visible");
    if (!(await control.evaluate(safeControl, task.role))) return inconclusive("unsafe");

    const checkbox = task.role === "checkbox";
    const outcome = checkbox
      ? null
      : page.getByText(task.outcome, { exact: true }).filter({ visible: true });
    const outcomeVisible = () => outcome.evaluateAll(exposed, task.outcome);
    async function checkStart() {
      if (!checkbox) return (await outcomeVisible()) ? inconclusive("already-present") : null;
      const checked = await control.evaluate(checkboxState);
      if (checked === null) return inconclusive("unsafe");
      return checked ? inconclusive("already-present") : null;
    }
    const initial = await checkStart();
    if (initial) return initial;
    let reached = false;
    for (let step = 0; step < 40; step++) {
      await page.keyboard.press("Tab");
      if (unexpected || page.url() !== original.href) return inconclusive("interrupted");
      if (await control.evaluate(focused)) {
        reached = true;
        break;
      }
    }
    if (!reached) return inconclusive("not-reached");
    if (!(await sameTarget()) || !(await control.evaluate(focused)))
      return inconclusive("interrupted");
    if (!(await control.isEnabled())) return failed("disabled");
    if (!(await control.evaluate(exposed, null))) return failed("obscured");
    if (!(await control.evaluate(safeControl, task.role))) return inconclusive("unsafe");
    // Tab or focus handlers may have produced the outcome before activation.
    const beforePress = await checkStart();
    if (beforePress) return beforePress;
    if (unexpected || !(await control.evaluate(focused))) return inconclusive("interrupted");
    await page.keyboard.press(checkbox ? "Space" : "Enter");
    const deadline = Date.now() + 2000;
    do {
      if (unexpected || page.isClosed() || new URL(page.url()).origin !== original.origin)
        return inconclusive("interrupted");
      if (checkbox && (page.url() !== original.href || !(await sameTarget())))
        return inconclusive("interrupted");
      let observed = false;
      try {
        observed = checkbox ? await control.evaluate(checkboxState) : await outcomeVisible();
      } catch (error) {
        // An ordinary same-origin link can commit its new document during this sample.
        if (checkbox || !String(error.message).includes("Execution context was destroyed"))
          throw error;
      }
      if (observed === true && !unexpected && new URL(page.url()).origin === original.origin)
        return { status: "passed", reason: "observed" };
      const remaining = deadline - Date.now();
      if (remaining > 0)
        await new Promise((resolve) => setTimeout(resolve, Math.min(50, remaining)));
    } while (Date.now() < deadline);
    return failed("unchanged");
  } catch {
    return inconclusive("interrupted");
  } finally {
    for (const event of events) page.off(event, flagUnexpected);
    if (control) await control.dispose().catch(() => {});
  }
}

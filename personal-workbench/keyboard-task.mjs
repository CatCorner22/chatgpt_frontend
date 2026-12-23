export async function checkKeyboardTask(page, task) {
  const inconclusive = (reason) => ({ status: "inconclusive", reason });
  const failed = (reason) => ({ status: "failed", reason });
  if (
    !task ||
    !["button", "link", "checkbox"].includes(task.role) ||
    typeof task.name !== "string" ||
    !task.name.trim() ||
    typeof task.outcome !== "string" ||
    (task.role === "checkbox" ? task.outcome !== "" : !task.outcome.trim())
  )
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

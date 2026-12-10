/** Match a frozen authored document to independently retained owner copy. */
const normalize = (text) => text.replace(/\s+/gu, " ").trim();

export function parseExpectedContent(record) {
  const source =
    record?.format === "focus-content-v1"
      ? record.content
      : record?.kind === "focus-project-source" && record.version === 1
        ? record.studio?.content
        : null;
  if (!source || typeof source !== "object" || Array.isArray(source))
    throw new Error(
      "--expected-content requires a focus-content-v1 record or v1 Focus project with studio.content.",
    );

  function field(value) {
    if (value === undefined) return "";
    if (typeof value !== "string") throw new Error("Owner content fields must be strings.");
    const normalized = normalize(value);
    if (normalized.length > 32000)
      throw new Error("An owner text field exceeds 32,000 characters.");
    return normalized;
  }
  const features = source.features === undefined ? [] : source.features;
  if (!Array.isArray(features) || features.length > 100)
    throw new Error("Owner features must be a list of at most 100 title/body pairs.");
  return {
    headline: field(source.headline),
    sub: field(source.sub),
    quote: field(source.quote),
    features: features
      .map((feature) => {
        if (!feature || typeof feature !== "object" || Array.isArray(feature))
          throw new Error("Each owner feature must contain named text fields.");
        return { title: field(feature.title), body: field(feature.body) };
      })
      .filter((feature) => feature.title || feature.body),
  };
}

/** Self-contained for the Chromium isolated world. Only return the named authored slots. */
export function observeAuthoredContent() {
  const main = document.querySelector("main#main");
  if (!main || document.querySelector('meta[name="generator"]')?.content !== "Focus authored page")
    return null;
  const read = (element) => {
    if (!element) return "";
    const text = (element.textContent ?? "").replace(/\s+/gu, " ").trim();
    if (text.length > 32000)
      throw new Error("An observed authored field exceeded the audit limit.");
    return text;
  };
  const slot = (parent, selector) => {
    const matches = parent.querySelectorAll(selector);
    if (matches.length > 1) throw new Error("An authored text slot is ambiguous.");
    return read(matches[0]);
  };
  const rows = main.querySelectorAll("#details .feature-list > [id], #details .option-list > [id]");
  if (rows.length > 100) throw new Error("The authored feature count exceeded the audit limit.");
  return {
    headline: slot(main, ".hero-copy h1"),
    sub: slot(main, ".hero-copy .hero-sub"),
    quote: slot(main, ".quote-section blockquote p"),
    features: [...rows].map((row) => ({
      title: slot(row, "h3"),
      body: slot(row, ":scope > p"),
    })),
  };
}

export function compareOwnerContent(expected, observed) {
  const result = (status, measured) => ({ id: "task-fact", status, measured });
  if (!expected) return result("could-not-measure", "No independent owner content was supplied.");
  if (!expected.headline && !expected.sub && !expected.quote && !expected.features.length)
    return result(
      "could-not-measure",
      "The owner record has no headline, supporting sentence, quotation, or feature to compare.",
    );
  if (!observed)
    return result(
      "could-not-measure",
      "The initial local authored document could not be inspected.",
    );

  if (expected.headline && expected.headline !== observed.headline)
    return result("fails", "The headline differs from the independently supplied owner headline.");
  if (expected.sub !== observed.sub)
    return result(
      "fails",
      "The supporting sentence differs from the independently supplied owner text.",
    );
  if (expected.quote !== observed.quote)
    return result("fails", "The quotation differs from the independently supplied owner text.");
  if (expected.features.length !== observed.features.length)
    return result(
      "fails",
      "The number of authored features differs from the independently supplied owner list.",
    );
  for (const [index, feature] of expected.features.entries()) {
    const actual = observed.features[index];
    // A body-only owner feature receives a localized default heading in the renderer.
    if ((feature.title && feature.title !== actual.title) || feature.body !== actual.body)
      return result(
        "fails",
        `Feature ${index + 1} differs from its independently supplied title/body pair.`,
      );
  }
  return result(
    "holds",
    `The supplied headline, supporting copy, quotation, and ${expected.features.length} ordered feature pair(s) agree in the authored DOM slots. Visibility and task completion require separate checks.`,
  );
}

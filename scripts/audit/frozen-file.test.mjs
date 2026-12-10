import test from "node:test";
import assert from "node:assert/strict";
import { compareOwnerContent, parseExpectedContent } from "./frozen-file.mjs";

const content = {
  headline: "Harbor workshop",
  sub: "Know the repair price before booking.",
  quote: "An agreed price.",
  features: [
    { title: "Inspection", body: "$86 per bicycle" },
    { title: "Follow-up", body: "$19 per visit" },
    { title: "Price reminder", body: "$86 per bicycle" },
  ],
};
const handoff = (fields) => ({ format: "focus-content-v1", content: fields });
const expected = parseExpectedContent(handoff(content));
const check = (observed) => compareOwnerContent(expected, observed);

test("native copy handoffs and editable source files supply the same owner fields", () => {
  const project = { kind: "focus-project-source", version: 1, studio: { content } };
  assert.deepEqual(parseExpectedContent(project), expected);
  assert.deepEqual(
    parseExpectedContent(handoff({ ...content, headline: "  Harbor\nworkshop " })),
    expected,
  );
  assert.equal(check(structuredClone(expected)).status, "holds");
});

test("each price must remain in its original feature, even when the right price occurs elsewhere", () => {
  const changed = structuredClone(expected);
  changed.features[0].body = "$91 per bicycle";
  assert.equal(check(changed).status, "fails");
  assert.match(check(changed).measured, /Feature 1/);
  [changed.features[0], changed.features[1]] = [expected.features[1], expected.features[0]];
  assert.equal(check(changed).status, "fails");
  assert.equal(check({ ...expected, features: expected.features.slice(1) }).status, "fails");
  assert.equal(
    check({ ...expected, features: [...expected.features, expected.features[0]] }).status,
    "fails",
  );
});

test("headline, supporting copy and quotation each retain their own slot", () => {
  for (const key of ["headline", "sub", "quote"]) {
    assert.equal(check({ ...expected, [key]: "" }).status, "fails");
    assert.equal(check({ ...expected, [key]: "Other copy" }).status, "fails");
  }
});

test("absent owner facts, unsupported documents and malformed records cannot certify a match", () => {
  assert.equal(compareOwnerContent(null, expected).status, "could-not-measure");
  assert.equal(
    compareOwnerContent(parseExpectedContent(handoff({ features: [{}] })), expected).status,
    "could-not-measure",
  );
  assert.equal(check(null).status, "could-not-measure");
  for (const invalid of [
    {},
    { kind: "focus-project-source", version: 2, studio: { content } },
    handoff({ headline: 42 }),
    handoff({ features: {} }),
    handoff({ features: [null] }),
  ])
    assert.throws(() => parseExpectedContent(invalid));
});

test("a body-only feature may have a generated translated heading; the body still has to match", () => {
  const owner = parseExpectedContent(handoff({ features: [{ body: "$86" }] }));
  const observed = {
    headline: "Generated heading",
    sub: "",
    quote: "",
    features: [{ title: "Detalle 1", body: "$86" }],
  };
  assert.equal(compareOwnerContent(owner, observed).status, "holds");
  observed.features[0].body = "$91";
  assert.equal(compareOwnerContent(owner, observed).status, "fails");
});

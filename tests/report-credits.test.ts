import test from "node:test";
import assert from "node:assert/strict";
import { MAX_CREDITS, parseCredits, reportCredits, contributorsFromStored } from "../lib/publications/credits";

test("legacy author names remain intact and a solo report has no extra roles", () => {
  const solo = reportCredits(["Lee, Alex"]);
  assert.deepEqual(solo, [{ name: "Lee, Alex", role: "author" }]);
  assert.deepEqual(parseCredits(JSON.stringify(solo)), { authors: ["Lee, Alex"], contributors: [] });
  assert.deepEqual(parseCredits([]), { authors: [], contributors: [] });
});

test("each chapter can credit its president independently of the byline", () => {
  const team = [
    { name: "Alex", role: "president", chapter: "Leeds" },
    { name: "Rory", role: "president", chapter: "Cardiff" },
    { name: "Sam", role: "editor" },
  ];
  const result = parseCredits([{ name: " Alex ", role: "author" }, ...team, { name: " alex ", role: "author" }]);
  assert.deepEqual(result, { authors: ["Alex"], contributors: team });
  assert.deepEqual(contributorsFromStored(JSON.stringify(team)), team);
  assert.deepEqual(parseCredits([{ name: "Rory", role: "president" }])?.authors, []);
});

test("invalid roles and malformed inputs cannot add public credits", () => {
  for (const invalid of ["broken", {}, [{ name: "A", role: "owner" }], [{ role: "editor", name: "<img>" }],
    [{ name: "  ", role: "author" }], [{ name: "A", role: "author", chapter: "Leeds" }],
    Array(MAX_CREDITS + 1).fill({ name: "A", role: "editor" })]) {
    assert.equal(parseCredits(invalid), null);
  }
  assert.deepEqual(contributorsFromStored("broken"), []);
});

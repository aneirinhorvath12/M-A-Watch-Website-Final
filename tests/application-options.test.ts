import assert from "node:assert/strict";
import test from "node:test";
import {
  FINANCE_INDUSTRIES,
  formatDivisions,
  industryRankFieldName,
  parseDivisions,
  parseIndustryRanking,
  parseYearsToGraduation,
  storedDivisions,
  storedIndustryPreferences,
  yearsToGraduationLabel,
} from "../lib/application-options";

test("divisions are de-duplicated into form order and fall back for older records", () => {
  assert.deepEqual(parseDivisions(["markets", "FINANCE", "markets", "unknown", 3]), ["finance", "markets"]);
  assert.deepEqual(parseDivisions([]), []);
  assert.equal(formatDivisions(["finance"]), "Finance");
  assert.equal(formatDivisions(["finance", "law"]), "Finance and Legal");
  assert.equal(formatDivisions(["finance", "law", "markets"]), "Finance, Legal and Markets");
  assert.deepEqual(storedDivisions("[]", "law"), ["law"]);
  assert.deepEqual(storedDivisions("not json", "markets"), ["markets"]);
  assert.deepEqual(storedDivisions('["markets","finance"]', "finance"), ["finance", "markets"]);
});

test("years until graduation accept only 0 to 3", () => {
  assert.equal(parseYearsToGraduation("0"), 0);
  assert.equal(parseYearsToGraduation(" 3 "), 3);
  assert.equal(parseYearsToGraduation("4"), null);
  assert.equal(parseYearsToGraduation(""), null);
  assert.equal(yearsToGraduationLabel(0), "0 (final year)");
  assert.equal(yearsToGraduationLabel(1), "1 (penultimate year)");
  assert.equal(yearsToGraduationLabel(null), "Not provided");
});

test("industry rankings need every industry ranked once", () => {
  const ranks = new Map(
    FINANCE_INDUSTRIES.map((industry, index) => [industryRankFieldName(industry.slug), String(index + 1)]),
  );
  assert.deepEqual(
    parseIndustryRanking((field) => ranks.get(field)),
    FINANCE_INDUSTRIES.map((industry) => industry.slug),
  );

  ranks.set(industryRankFieldName("technology"), "8");
  ranks.set(industryRankFieldName("real-estate"), "1");
  assert.equal(parseIndustryRanking((field) => ranks.get(field))?.[0], "real-estate");

  ranks.set(industryRankFieldName("healthcare"), "1");
  assert.equal(parseIndustryRanking((field) => ranks.get(field)), null, "duplicate rank");
  ranks.delete(industryRankFieldName("healthcare"));
  assert.equal(parseIndustryRanking((field) => ranks.get(field)), null, "missing rank");
  assert.equal(parseIndustryRanking(() => "9"), null, "out of range");

  assert.deepEqual(storedIndustryPreferences('["healthcare","crypto","technology"]'), ["healthcare", "technology"]);
  assert.deepEqual(storedIndustryPreferences("oops"), []);
});

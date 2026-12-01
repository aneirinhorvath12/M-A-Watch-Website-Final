import assert from "node:assert/strict";
import test from "node:test";
import {
  getFeaturedPublications,
  getPublicPublication,
  getPublishedPublications,
  searchPublishedPublications,
} from "../lib/publications/service";
import { resolvePublicationContentMode } from "../lib/publications/content-mode";
import {
  INDUSTRIES,
  groupPublicationsByIndustry,
  industryFromStored,
} from "../lib/publications/industries";
import {
  advisorsFromStored,
  collectAdvisors,
  parseAdvisorList,
} from "../lib/publications/advisors";
import {
  canAccessDraftPreview,
  getPublicationForDraftPreview,
} from "../lib/publications/preview";

test("publication content is managed and fail-closed unless demo mode is explicit", () => {
  assert.equal(resolvePublicationContentMode(undefined), "managed");
  assert.equal(resolvePublicationContentMode(""), "managed");
  assert.equal(resolvePublicationContentMode("production"), "managed");
  assert.equal(resolvePublicationContentMode("demo"), "demo");
  assert.equal(resolvePublicationContentMode(" DEMO "), "demo");
});

test("public helpers return only enabled, published records", () => {
  const publications = getPublishedPublications();
  assert.ok(publications.length > 0);
  assert.ok(
    publications.every(
      (publication) =>
        publication.status === "published" && publication.visibility === "enabled",
    ),
  );
  assert.equal(
    getPublicPublication("strategic", "european-infrastructure-autumn-outlook"),
    undefined,
  );
  assert.equal(
    getPublicPublication("legal", "warranty-indemnity-insurance-editorial-draft"),
    undefined,
  );
});

test("search and featured results cannot leak scheduled or review content", () => {
  const scheduled = searchPublishedPublications({ q: "scheduled editorial package" });
  const review = searchPublishedPublications({ q: "unpublished draft" });
  assert.equal(scheduled.total, 0);
  assert.equal(review.total, 0);
  assert.ok(
    getFeaturedPublications(20).every(
      (publication) => publication.status === "published",
    ),
  );
});

test("draft preview requires an active privileged server-side grant", () => {
  const grant = {
    authenticated: true,
    accountStatus: "active" as const,
    role: "admin" as const,
    permissions: ["publications:preview"],
  };
  assert.equal(canAccessDraftPreview(grant), true);
  assert.equal(
    getPublicationForDraftPreview(
      "legal",
      "warranty-indemnity-insurance-editorial-draft",
      grant,
    )?.status,
    "review",
  );
  assert.equal(
    getPublicationForDraftPreview(
      "legal",
      "warranty-indemnity-insurance-editorial-draft",
      { ...grant, accountStatus: "disabled" },
    ),
    undefined,
  );
});

test("Industry Watch groups published research in taxonomy order", () => {
  const publications = getPublishedPublications();
  const groups = groupPublicationsByIndustry(publications);
  const order = INDUSTRIES.map((industry) => industry.slug as string);

  assert.equal(
    groups.reduce((sum, group) => sum + group.publications.length, 0),
    publications.length,
  );
  assert.deepEqual(
    groups.map((group) => group.slug),
    [...groups.map((group) => group.slug)].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
  );
  assert.ok(groups.every((group) => group.publications.length > 0));
  // Markets briefings without a classification sit with cross-sector coverage.
  const crossSector = groups.find((group) => group.slug === "cross-sector");
  assert.ok(crossSector?.publications.some((publication) => publication.type === "markets"));
});

test("unclassified reports are grouped last and unknown industries are discarded", () => {
  const [strategic] = getPublishedPublications("strategic");
  const [markets] = getPublishedPublications("markets");
  const groups = groupPublicationsByIndustry([
    { ...strategic, id: "unclassified", industry: undefined },
    { ...markets, id: "markets", industry: undefined },
    { ...strategic, id: "technology", industry: "technology" },
  ]);
  assert.deepEqual(groups.map((group) => group.slug), ["technology", "cross-sector", "other"]);
  assert.equal(industryFromStored("technology"), "technology");
  assert.equal(industryFromStored("crypto"), undefined);
  assert.equal(industryFromStored(null), undefined);
});

test("advisor lists are cleaned, de-duplicated and filterable", () => {
  assert.deepEqual(parseAdvisorList(" Bank A , Law Firm B;\nbank a ,, "), ["Bank A", "Law Firm B"]);
  assert.deepEqual(advisorsFromStored('["Bank A", 4, "  "]'), ["Bank A"]);
  assert.deepEqual(advisorsFromStored("not json"), []);
  assert.deepEqual(
    collectAdvisors([{ advisors: ["Zeta LLP", "alpha bank"] }, { advisors: ["Alpha Bank"] }, {}]),
    ["alpha bank", "Zeta LLP"],
  );

  const [advisor] = collectAdvisors(getPublishedPublications());
  assert.ok(advisor);
  const result = searchPublishedPublications({ advisor: advisor.toUpperCase(), pageSize: 24 });
  assert.ok(result.total > 0);
  assert.ok(result.items.every((publication) => publication.advisors?.includes(advisor)));
  assert.equal(searchPublishedPublications({ advisor: "No Such Firm" }).total, 0);
});

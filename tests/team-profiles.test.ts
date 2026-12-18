import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_TEAM_GROUPS,
  groupTeamMembers,
  publicationsByMember,
  teamMemberSlug,
  withProfileSlugs,
} from "../lib/team-profiles";

test("profile addresses are readable, accent-free and safe in a URL", () => {
  assert.equal(teamMemberSlug("Jack Hulford-Funnell"), "jack-hulford-funnell");
  assert.equal(teamMemberSlug("  Zoë  O'Brien "), "zoe-obrien");
  assert.equal(teamMemberSlug("../admin?x=1"), "admin-x-1");
  assert.equal(teamMemberSlug("!!!"), "member");
});

test("two people with the same name keep separate, stable profile addresses", () => {
  const slugs = withProfileSlugs([
    { name: "Sam Lee", role: "Analyst" },
    { name: "Priya Shah", role: "Analyst" },
    { name: "sam lee", role: "Team Lead" },
  ]).map((member) => member.slug);
  assert.deepEqual(slugs, ["sam-lee", "priya-shah", "sam-lee-2"]);
});

test("a member's deals are the reports crediting their name, however it is cased or accented", () => {
  const reports = [
    { slug: "a", authors: ["Jack Hulford Funnell", "Priya Shah"] },
    { slug: "b", authors: ["JACK  HULFORD-FUNNELL"] },
    { slug: "c", authors: ["Jack Hulford"] },
    { slug: "d", authors: [] },
  ];
  assert.deepEqual(publicationsByMember("Jack Hulford-Funnell", reports).map((r) => r.slug), ["a", "b"]);
  assert.deepEqual(publicationsByMember("", reports), []);
});

test("groups follow seniority, hide empty groups and keep unknown groups last", () => {
  const groups = groupTeamMembers([
    { name: "A", role: "Analyst", groupName: "Analysts" },
    { name: "B", role: "Alumni", groupName: "Alumni" },
    { name: "C", role: "Co-Founder", groupName: "founding members" },
  ]);
  assert.deepEqual(groups.map((group) => group.name), ["founding members", "Analysts", "Alumni"]);
  assert.ok(DEFAULT_TEAM_GROUPS.some((group) => group.members.length === 0));
});

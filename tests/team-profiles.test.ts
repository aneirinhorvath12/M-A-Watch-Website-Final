import assert from "node:assert/strict";
import test from "node:test";
import {
  groupTeamMembers,
  profileLookup,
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
  assert.deepEqual(publicationsByMember("Jack Hulford-Funnell", reports).map((r) => r.publication.slug), ["a", "b"]);
  assert.deepEqual(publicationsByMember("", reports), []);
});

test("groups follow seniority, hide empty groups and keep unknown groups last", () => {
  const groups = groupTeamMembers([
    { name: "A", role: "Analyst", groupName: "Analysts" },
    { name: "B", role: "Alumni", groupName: "Alumni" },
    { name: "C", role: "Co-Founder", groupName: "founders" },
  ]);
  assert.deepEqual(groups.map((group) => group.name), ["founders", "Analysts", "Alumni"]);
});

test("credit links match only unique full names, independent of slug collisions", () => {
  const lookup = profileLookup(withProfileSlugs([
    { name: "Zoë O’Brien" }, { name: "Sam Lee" }, { name: "SAM  LEE" },
    { name: "吴琪" }, { name: "张明" },
  ]));
  assert.equal(lookup("ZOE O'Brien"), "zoe-obrien");
  assert.equal(lookup("Zoë"), null);
  assert.equal(lookup("Sam Lee"), null);
  assert.equal(lookup("张明"), "member-2");
  assert.equal(lookup("王敏"), null);
  assert.equal(lookup(""), null);
});

test("a report appears once with all roles even for several chapters", () => {
  const report = { authors: ["Tom Fox"], contributors: [
    { name: "Tom Fox", role: "president" as const, chapter: "A" },
    { name: "TOM FOX", role: "president" as const, chapter: "B" },
    { name: "Tom Fox", role: "editor" as const },
  ] };
  assert.deepEqual(publicationsByMember("Tom Fox", [report]), [
    { publication: report, roles: ["author", "president", "editor"] },
  ]);
});

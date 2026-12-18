import assert from "node:assert/strict";
import test from "node:test";
import {
  isPubliclyVisible,
  membershipYears,
  newMemberRole,
  teamLifecycleState,
} from "../lib/team-lifecycle";

const base = { active: true, stage: "current" as const, consentAt: null, accountStatus: null };

test("a profile is public only when it is active and consent is on record", () => {
  assert.equal(isPubliclyVisible({ active: true, consentAt: null }), false);
  assert.equal(isPubliclyVisible({ active: false, consentAt: 1 }), false);
  assert.equal(isPubliclyVisible({ active: true, consentAt: 1 }), true);
});

test("an accepted applicant moves from invited to awaiting consent to live to alumni", () => {
  assert.equal(teamLifecycleState({ ...base, accountStatus: "invited" }), "invited");
  assert.equal(teamLifecycleState({ ...base, accountStatus: "active" }), "awaiting_consent");
  assert.equal(teamLifecycleState(base), "awaiting_consent");
  assert.equal(teamLifecycleState({ ...base, consentAt: 5, accountStatus: "active" }), "live");
  assert.equal(teamLifecycleState({ ...base, consentAt: 5, stage: "alumni" }), "alumni");
});

test("hiding a profile overrides every other stage", () => {
  assert.equal(teamLifecycleState({ ...base, active: false, consentAt: 5, stage: "alumni" }), "hidden");
  assert.equal(teamLifecycleState({ ...base, active: false, accountStatus: "invited" }), "hidden");
});

test("new members start as analysts in the division they applied to", () => {
  assert.equal(newMemberRole("finance"), "Analyst, Finance");
  assert.equal(newMemberRole("law"), "Analyst, Law");
  assert.equal(newMemberRole("something else"), "Analyst");
  assert.equal(newMemberRole(null), "Analyst");
});

test("membership years read naturally and are omitted when unknown", () => {
  const y = (year: number) => Date.UTC(year, 5, 1);
  assert.equal(membershipYears(y(2024), y(2026)), "2024 to 2026");
  assert.equal(membershipYears(y(2025), y(2025)), "2025");
  assert.equal(membershipYears(y(2025), null), "Since 2025");
  assert.equal(membershipYears(null, y(2026)), "Until 2026");
  assert.equal(membershipYears(null, undefined), "");
});

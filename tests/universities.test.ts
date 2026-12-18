import assert from "node:assert/strict";
import test from "node:test";
import { clusterUniversities } from "../components/site/university-clusters";
import { WORLD_DOTS, projectToWorldDots } from "../components/site/world-dots";
import {
  KNOWN_UNIVERSITIES,
  findKnownUniversity,
  isValidCoordinatePair,
  mapUniversities,
  resolveUniversityInput,
  teamMemberSavedMessage,
  universityKey,
} from "../lib/universities";

test("the built-in universities have unique names and positions on the map", () => {
  const names = new Set<string>();
  for (const university of KNOWN_UNIVERSITIES) {
    const key = universityKey(university.name);
    assert.equal(names.has(key), false, `${university.name} is listed twice`);
    names.add(key);
    assert.equal(isValidCoordinatePair(university.latitude, university.longitude), true);
    const [x, y] = projectToWorldDots(university.longitude, university.latitude);
    assert.ok(x >= 0 && x <= WORLD_DOTS.width && y >= 0 && y <= WORLD_DOTS.height, university.name);
    // Every alias leads back to its own university.
    assert.equal(findKnownUniversity(university.name), university);
  }
});

test("typed university names match the list despite case, accents and abbreviations", () => {
  assert.equal(findKnownUniversity("lse")?.name, "London School of Economics");
  assert.equal(findKnownUniversity("  The University of Oxford ")?.name, "University of Oxford");
  assert.equal(findKnownUniversity("Kings College London")?.name, "King's College London");
  assert.equal(findKnownUniversity("university of sao paulo")?.name, "University of São Paulo");
  assert.equal(findKnownUniversity("University of Nowhere"), undefined);
  assert.equal(findKnownUniversity(""), undefined);
});

test("the admin university fields are validated and stored in the listed spelling", () => {
  assert.deepEqual(resolveUniversityInput("", "", ""), {
    ok: true, university: null, latitude: null, longitude: null, mapped: false,
  });
  assert.deepEqual(resolveUniversityInput(" ucl ", "", ""), {
    ok: true, university: "University College London", latitude: null, longitude: null, mapped: true,
  });
  const unlisted = resolveUniversityInput("University of Ghana", "", "");
  assert.deepEqual(unlisted, {
    ok: true, university: "University of Ghana", latitude: null, longitude: null, mapped: false,
  });
  assert.ok(unlisted.ok);
  assert.match(teamMemberSavedMessage("Team member saved.", unlisted), /latitude and longitude/);
  const placed = resolveUniversityInput("University of Ghana", "5.6508", "-0.187");
  assert.deepEqual(placed, {
    ok: true, university: "University of Ghana", latitude: 5.6508, longitude: -0.187, mapped: true,
  });
  assert.ok(placed.ok);
  assert.equal(teamMemberSavedMessage("Team member saved.", placed), "Team member saved.");
  assert.equal(resolveUniversityInput("University of Ghana", "5.65", "").ok, false);
  assert.equal(resolveUniversityInput("University of Ghana", "95", "0").ok, false);
  assert.equal(resolveUniversityInput("University of Ghana", "north", "0").ok, false);
  assert.equal(resolveUniversityInput("", "5.65", "-0.18").ok, false);
});

test("members are grouped under one university however its name was typed", () => {
  const universities = mapUniversities([
    { name: "Ada", role: "Analyst", university: "LSE" },
    { name: "Ben", role: "Team Lead", university: "London School of Economics" },
    { name: "Cy", role: "Analyst", university: "University of Pennsylvania" },
    { name: "Di", role: "Analyst", university: "Unlisted College" },
    { name: "Ed", role: "Analyst", university: "University of Ghana", universityLatitude: 5.65, universityLongitude: -0.19 },
    { name: "Flo", role: "Analyst", university: "university of ghana" },
    { name: "Gus", role: "Analyst" },
  ]);
  assert.deepEqual(
    universities.map(({ name, members }) => [name, members.map((member) => member.name)]),
    [
      ["University of Pennsylvania", ["Cy"]],
      ["University of Ghana", ["Ed", "Flo"]],
      ["London School of Economics", ["Ada", "Ben"]],
    ],
  );
  assert.equal(universities[2].place, "London, United Kingdom");
  assert.deepEqual(mapUniversities([]), []);
});

test("nearby universities get their own dots on a wide map and share one on a narrow map", () => {
  const universities = mapUniversities(
    ["LSE", "UCL", "Oxford", "Warwick", "Edinburgh", "UPenn", "NUS"].map((university, index) => ({
      name: `Member ${index}`, role: "Analyst", university,
    })),
  );
  const wide = clusterUniversities(universities, 1200);
  assert.equal(wide.length, universities.length);
  for (const [index, dot] of wide.entries()) {
    const [x, y] = projectToWorldDots(dot.universities[0].longitude, dot.universities[0].latitude);
    assert.ok(Math.hypot(dot.x - x, dot.y - y) <= 15.001, "a dot stays near its university");
    for (const other of wide.slice(index + 1)) {
      const pixels = (Math.hypot(dot.x - other.x, dot.y - other.y) * 1200) / WORLD_DOTS.width;
      assert.ok(pixels >= 13, "dots do not overlap");
    }
  }
  const narrow = clusterUniversities(universities, 330);
  assert.ok(narrow.length < universities.length);
  const shared = narrow.find((dot) => dot.universities.length > 1);
  assert.ok(shared);
  // Only neighbours share a dot: the London universities, never one overseas.
  assert.ok(shared.universities.some(({ name }) => name === "London School of Economics"));
  assert.ok(shared.universities.every(({ place }) => place?.endsWith("United Kingdom")));
  assert.equal(
    narrow.reduce((sum, dot) => sum + dot.memberCount, 0),
    universities.length,
  );
});

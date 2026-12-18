import type { MappedUniversity } from "@/lib/universities";
import { WORLD_DOTS, projectToWorldDots } from "./world-dots";

/** The spacing, in screen pixels, that keeps neighbouring dots apart. */
const DOT_SPACING_PX = 17;
/** Dots still closer than this after spreading share one numbered dot. */
const MERGE_WITHIN_PX = 13;
/**
 * How far a dot may sit from its true position, in map units (the map is
 * about 900 wide). Enough to tell apart universities in one region on a wide
 * screen without moving any of them to another country.
 */
const MAX_NUDGE = 15;

export type UniversityCluster = {
  key: string;
  x: number;
  y: number;
  universities: MappedUniversity[];
  memberCount: number;
};

type Group = { origin: [number, number]; universities: MappedUniversity[] };

/** Pushes overlapping points apart, keeping each within MAX_NUDGE of its origin. */
function spread(origins: readonly [number, number][], spacing: number): [number, number][] {
  const points = origins.map(([x, y]) => [x, y] as [number, number]);
  for (let pass = 0; pass < 80; pass += 1) {
    let moved = false;
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        let dx = points[j][0] - points[i][0];
        let dy = points[j][1] - points[i][1];
        let distance = Math.hypot(dx, dy);
        if (distance >= spacing) continue;
        if (distance < 1e-6) {
          // Universities in the same place separate in a fixed direction.
          const angle = (i * 7 + j * 13) * 2.399963;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          distance = 1;
        }
        const push = (spacing - distance) / 2 + 1e-3;
        points[i][0] -= (dx / distance) * push;
        points[i][1] -= (dy / distance) * push;
        points[j][0] += (dx / distance) * push;
        points[j][1] += (dy / distance) * push;
        moved = true;
      }
    }
    points.forEach((point, index) => {
      const dx = point[0] - origins[index][0];
      const dy = point[1] - origins[index][1];
      const distance = Math.hypot(dx, dy);
      if (distance > MAX_NUDGE) {
        point[0] = origins[index][0] + (dx / distance) * MAX_NUDGE;
        point[1] = origins[index][1] + (dy / distance) * MAX_NUDGE;
      }
    });
    if (!moved) break;
  }
  return points;
}

/**
 * Places a dot for each university. Universities that would overlap at world
 * scale, such as those in London, are nudged apart. Where the map is too
 * narrow for that, the nearest neighbours share one dot that lists each of
 * them, and the rest are spread again.
 */
export function clusterUniversities(
  universities: readonly MappedUniversity[],
  mapWidthPx: number,
): UniversityCluster[] {
  const unitsPerPixel = WORLD_DOTS.width / Math.max(mapWidthPx, 1);
  const spacing = DOT_SPACING_PX * unitsPerPixel;
  const reach = MERGE_WITHIN_PX * unitsPerPixel;
  let groups: Group[] = universities.map((university) => ({
    origin: projectToWorldDots(university.longitude, university.latitude),
    universities: [university],
  }));
  let points = spread(groups.map((group) => group.origin), spacing);

  for (;;) {
    // Among dots that still overlap, merge the two that are truly closest.
    let pair: [number, number] | undefined;
    let closest = Infinity;
    for (let i = 0; i < groups.length; i += 1) {
      for (let j = i + 1; j < groups.length; j += 1) {
        if (Math.hypot(points[j][0] - points[i][0], points[j][1] - points[i][1]) >= reach) continue;
        const apart = Math.hypot(
          groups[j].origin[0] - groups[i].origin[0],
          groups[j].origin[1] - groups[i].origin[1],
        );
        if (apart < closest) {
          closest = apart;
          pair = [i, j];
        }
      }
    }
    if (!pair) break;
    const [first, second] = [groups[pair[0]], groups[pair[1]]];
    const total = first.universities.length + second.universities.length;
    const merged: Group = {
      origin: [
        (first.origin[0] * first.universities.length + second.origin[0] * second.universities.length) / total,
        (first.origin[1] * first.universities.length + second.origin[1] * second.universities.length) / total,
      ],
      universities: [...first.universities, ...second.universities],
    };
    groups = groups.flatMap((group, index) =>
      index === pair[0] ? [merged] : index === pair[1] ? [] : [group],
    );
    points = spread(groups.map((group) => group.origin), spacing);
  }

  return groups.map(({ universities: grouped }, index) => ({
    key: grouped.map((university) => university.id).join("+"),
    x: points[index][0],
    y: points[index][1],
    universities: grouped,
    memberCount: grouped.reduce((sum, university) => sum + university.members.length, 0),
  }));
}

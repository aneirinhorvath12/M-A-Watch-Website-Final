// Regenerates components/site/world-dots.ts, the dot-grid world map.
//
// The three packages it needs are not site dependencies. Run it with:
//   npx -y -p world-atlas@2 -p topojson-client@3 -p d3-geo@3 -c "node scripts/generate-world-dots.mjs"
// then paste the printed path into components/site/world-dots.ts along with
// the printed width, height, scale and translate.

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { feature } from "topojson-client";
import { geoNaturalEarth1, geoContains } from "d3-geo";

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve("world-atlas/land-110m.json"), "utf8"));
const land = feature(topo, topo.objects.land);

const WIDTH = 1000; // The drawing area; the printed size is trimmed to the land.
const HEIGHT = 480;
const STEP = 8;
const SOUTH = -56; // Leaves out Antarctica.
const NORTH = 83;

const projection = geoNaturalEarth1().fitExtent(
  [
    [0, 0],
    [WIDTH, HEIGHT],
  ],
  {
    type: "MultiPoint",
    coordinates: [
      [-180, SOUTH],
      [180, SOUTH],
      [-180, NORTH],
      [180, NORTH],
      [0, NORTH],
      [0, SOUTH],
      // The map is widest at the equator; without these its east and west
      // edges, New Zealand included, would fall outside the drawing.
      [-180, 0],
      [180, 0],
    ],
  },
);

const points = [];
for (let y = STEP / 2; y < HEIGHT; y += STEP) {
  for (let x = STEP / 2; x < WIDTH; x += STEP) {
    const point = projection.invert([x, y]);
    if (!point || point[1] < SOUTH) continue;
    // Outside the globe's outline invert() still answers; such points do not
    // project back to where they came from.
    const [backX, backY] = projection(point);
    if (Math.hypot(backX - x, backY - y) > 0.01) continue;
    if (geoContains(land, point)) points.push([x, y]);
  }
}

// Trim the empty margins around the land. The sides keep a wider margin so a
// campus on the coast at either edge, such as Auckland, stays inside.
const SIDE = STEP * 1.5;
const left = Math.min(...points.map(([x]) => x)) - SIDE;
const top = Math.min(...points.map(([, y]) => y)) - STEP / 2;
const width = Math.max(...points.map(([x]) => x)) - left + SIDE;
const height = Math.max(...points.map(([, y]) => y)) - top + STEP / 2;
const [translateX, translateY] = projection.translate();

console.log(JSON.stringify({ width, height, step: STEP, scale: projection.scale(), translate: [translateX - left, translateY - top], dots: points.length }));
console.log(points.map(([x, y]) => `M${x - left} ${y - top}h0`).join(""));

// Regenerates components/site/world-dots.ts, the dot-grid world map.
//
// The three packages it needs are not site dependencies. Run it with:
//   npx -y -p world-atlas@2 -p topojson-client@3 -p d3-geo@3 -c "node scripts/generate-world-dots.mjs"
// then paste the printed path into components/site/world-dots.ts along with
// the printed scale and translate.

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { feature } from "topojson-client";
import { geoNaturalEarth1, geoContains } from "d3-geo";

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve("world-atlas/land-110m.json"), "utf8"));
const land = feature(topo, topo.objects.land);

const WIDTH = 1000;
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
    ],
  },
);

let path = "";
let dots = 0;
for (let y = STEP / 2; y < HEIGHT; y += STEP) {
  for (let x = STEP / 2; x < WIDTH; x += STEP) {
    const point = projection.invert([x, y]);
    if (!point || point[1] < SOUTH) continue;
    if (geoContains(land, point)) {
      path += `M${x} ${y}h0`;
      dots += 1;
    }
  }
}

console.log(JSON.stringify({ width: WIDTH, height: HEIGHT, step: STEP, scale: projection.scale(), translate: projection.translate(), dots }));
console.log(path);

// Build compact server-only derivatives from downloaded public cover originals.
// Never put these in public/. The cover route checks the current publication,
// access and asset ID before serving a derivative.
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const directory = process.argv[2];
if (!directory) throw new Error("Supply a directory of published covers named by asset ID.");
const previews = {};
for (const file of (await readdir(directory)).sort()) {
  if (!/^[a-f0-9-]{36}\.webp$/.test(file)) continue;
  const preview = await sharp(join(directory, file)).rotate()
    .resize({width: 640, withoutEnlargement: true}).webp({quality: 79, effort: 5}).toBuffer();
  previews[file] = preview.toString("base64");
  console.log(file, preview.length);
}
await writeFile("lib/cover-previews.json", JSON.stringify(previews, null, 2) + "\n");

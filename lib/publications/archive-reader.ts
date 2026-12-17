import { unzipSync } from "fflate";
import fingerprints from "./squarespace-digests.json";
import { digest } from "./web-import";

export async function readArchive(file: File) {
  const invalid = "Choose the original M&A Watch Archive.zip from 17 December.";
  if (file.size > 20 * 1024 * 1024) throw new Error(invalid);
  const bytes = await file.arrayBuffer();
  // Authenticate the exact ZIP before decompression. Ignore HTML, plain text and unrelated files.
  if (await digest(bytes) !== fingerprints.archive) throw new Error(invalid);
  const root = "M&A Watch Archive/";
  const files = unzipSync(new Uint8Array(bytes), {
    filter: entry => entry.name.startsWith(root+"data/") || entry.name.startsWith(root+"media/"),
  });
  const get = (name: string) => {
    const file = files[root + name];
    if (!file) throw new Error(invalid);
    return file;
  };
  return Object.keys(fingerprints.records).sort().map(id => {
    const record = get("data/"+id+".json");
    const report: {title: string; collection: string; images: {file: string}[]; cover: {file: string} | null} =
      JSON.parse(new TextDecoder().decode(record));
    const assets = new Set(report.images.map(i => i.file));
    if (report.cover) assets.add(report.cover.file);
    return {
      id, title: report.title, collection: report.collection,
      form() {
        const body = new FormData();
        body.set("record", new Blob([new Uint8Array(record)], { type: "application/json" }), id+".json");
        for (const path of assets) {
          const type = path.endsWith(".jpg") ? "image/jpeg" : path.endsWith(".png") ? "image/png" : "image/webp";
          body.set(path, new Blob([new Uint8Array(get(path))], {type}), path.split("/").pop());
        }
        return body;
      },
    };
  });
}

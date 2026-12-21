export const CARD_WIDTH = 640;
export const MAX_CARD_BYTES = 192 * 1024;

export function coverThumbnail(src: string) {
  return /^\/api\/publications\/[^/]+\/cover\/[0-9a-f-]{36}\.(webp|jpg|png)$/i.test(src)
    ? src + "?size=card" : src;
}

// Resize once in the editor's browser. The original file is never re-encoded.
export async function makeCoverCard(file: Blob): Promise<Blob | null> {
  if (!file.size || file.size > 5 * 1024 * 1024) return null;
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width <= CARD_WIDTH || bitmap.width * bitmap.height > 24_000_000) return null;
    const canvas = document.createElement("canvas");
    canvas.width = CARD_WIDTH;
    canvas.height = Math.max(1, Math.round(bitmap.height * CARD_WIDTH / bitmap.width));
    if (canvas.height > 1280) return null;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encode = (type: string, quality: number) =>
      new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));
    let card = await encode("image/webp", .79);
    if (card?.type !== "image/webp") {
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      card = await encode("image/jpeg", .78);
    }
    return card && card.size <= MAX_CARD_BYTES && card.size < file.size ? card : null;
  } finally {
    bitmap.close();
  }
}

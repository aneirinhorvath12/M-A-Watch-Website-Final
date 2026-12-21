// Only managed publication covers offer a compact variant.
export function coverThumbnail(src: string) {
  return /^\/api\/publications\/[^/]+\/cover\/[0-9a-f-]{36}\.webp$/i.test(src)
    ? src + "?size=card" : src;
}

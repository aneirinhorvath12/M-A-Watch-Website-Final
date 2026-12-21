import { getDraft } from "@/lib/publications/live-draft";
import { ensureDatabase } from "@/db/bootstrap";
import { getAdminActor } from "@/lib/admin-auth";
import {
  parsePublicationCoverReference,
  publicationCoverKey,
  safeManagedImageContentType,
} from "@/lib/managed-images";
import { database, privateFiles } from "@/lib/platform";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; assetId: string }> },
) {
  await ensureDatabase();
  const { slug, assetId } = await params;
  const publication = await database()
    .prepare("SELECT id, status, cover_image_key FROM publications WHERE slug = ? OR id = ? LIMIT 1")
    .bind(slug, slug)
    .first<{ id: string; status: string; cover_image_key: string | null }>();
  if (!publication) return notFound();
  let reference = parsePublicationCoverReference(publication.cover_image_key);
  const isPublic = publication.status === "published" && reference?.assetId === assetId;
  if (!isPublic) {
    if (!(await getAdminActor())) return notFound();
    if (publication.status === "published") {
      const draft = await getDraft(publication.id);
      reference = draft && parsePublicationCoverReference(JSON.parse(draft.details).cover_image_key);
    }
  }
  if (!reference || reference.assetId !== assetId) return notFound();
  const key = publicationCoverKey(publication.id, assetId);
  if (!key) return notFound();
  const card = isPublic && new URL(request.url).searchParams.get("size") === "card";
  if (card && reference.cardId) {
    const cardKey = publicationCoverKey(publication.id, reference.cardId);
    const preview = cardKey && await privateFiles().get(cardKey).catch(() => null);
    if (preview && preview.customMetadata?.original === assetId &&
        (preview.httpMetadata?.contentType === "image/webp" || preview.httpMetadata?.contentType === "image/jpeg")) {
      return imageResponse(preview.body, preview.size, preview.httpMetadata.contentType, true);
    }
  }
  // Keep the original six version 31 previews available during migration.
  if (card && !reference.cardId && reference.contentType === "image/webp") {
    const previews: Record<string, string> = (await import("@/lib/cover-previews.json")).default;
    if (previews[assetId]) {
      const bytes = Uint8Array.from(atob(previews[assetId]), c => c.charCodeAt(0));
      return imageResponse(bytes, bytes.byteLength, "image/webp", true);
    }
  }
  const object = await privateFiles().get(key);
  const contentType = object?.httpMetadata?.contentType;
  if (
    !object ||
    !safeManagedImageContentType(contentType) ||
    contentType !== reference.contentType
  ) return notFound();
  return imageResponse(object.body, object.size, contentType, isPublic);
}

function imageResponse(body: BodyInit, size: number, contentType: string, isPublic: boolean) {
  return new Response(body, {
    headers: {
      "Cache-Control": isPublic
        ? "public, max-age=300, s-maxage=300, must-revalidate"
        : "private, no-store, max-age=0",
      "Content-Length": String(size),
      "Content-Type": contentType,
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function notFound(): Response {
  return new Response("Not found", {
    status: 404,
    headers: { "Cache-Control": "private, no-store" },
  });
}

import { ensureDatabase } from "@/db/bootstrap";
import { apiError, authorizeAdminRequest } from "@/lib/admin-api";
import { database, privateFiles } from "@/lib/platform";
import { readBoundedMultipartForm } from "@/lib/security";
import { ImportError, importDraft } from "@/lib/publications/import-draft";

export const dynamic = "force-dynamic";

// This idempotent upload is a route handler. Vinext treats multipart POSTs
// as potential Server Actions and caps those at 1 MiB before routing.
export async function PUT(request: Request) {
  const auth = await authorizeAdminRequest(request, { mutation: true, superUser: true });
  if (!auth.ok) return auth.response;
  const upload = await readBoundedMultipartForm(request, {
    maxBytes: 2 * 1024 * 1024,
    invalidMessage: "The report could not be read.",
    tooLargeMessage: "This report exceeds the archive upload limit.",
  });
  if (!upload.ok) return apiError(upload.error, upload.status);
  await ensureDatabase();
  try {
    const result = await importDraft(upload.form, auth.actor.id, database(), privateFiles());
    return Response.json({ ok: true, ...result }, { status: result.created ? 201 : 200 });
  } catch (error) {
    if (error instanceof ImportError) return apiError(error.message, 422);
    return apiError("Could not save this draft. Retry the import to continue.", 503);
  }
}

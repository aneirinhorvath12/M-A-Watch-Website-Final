import { authorizeAdminRequest } from "@/lib/admin-api";

export const dynamic = "force-dynamic";

/** Generates the administration user guide as a PDF for a signed-in administrator. */
export async function GET(request: Request) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.ok) return auth.response;
  // Loaded on demand so the PDF library stays out of every other route.
  const { renderAdminGuidePdf } = await import("@/lib/admin-guide-pdf");
  const now = new Date();
  const pdf = await renderAdminGuidePdf({ generatedAt: now });
  const disposition = new URL(request.url).searchParams.get("download") === "1" ? "attachment" : "inline";
  return new Response(pdf as BodyInit, {
    headers: {
      "content-type": "application/pdf",
      "content-length": String(pdf.byteLength),
      "content-disposition": `${disposition}; filename="ma-watch-admin-guide-${now.toISOString().slice(0, 10)}.pdf"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

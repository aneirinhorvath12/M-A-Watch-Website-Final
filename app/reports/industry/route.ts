import { parsePublicationSearchParams, publicationQueryString } from "@/lib/publications/service";

export const dynamic = "force-dynamic";

// Old bookmarks can include a division. Keep only recognised report filters.
export function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = publicationQueryString(parsePublicationSearchParams(params));
  return new Response(null, { status: 308, headers: { location: "/reports" + query } });
}

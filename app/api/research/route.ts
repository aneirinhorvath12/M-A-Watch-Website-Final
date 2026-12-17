import { getLivePublicPublication, getLivePublishedPublications } from "@/lib/publications";
import { excerpt, storyFor } from "@/lib/publications/front-page";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("report");
  const headers = { "Cache-Control": "no-store" };
  if (path !== null) {
    const match = /^\/(?:reports\/(strategic|legal)|markets)\/([^/?#]+)$/.exec(path);
    const type = match?.[1] ?? "markets";
    if (!match || (type !== "strategic" && type !== "legal" && type !== "markets")) {
      return new Response(null, { status: 404, headers });
    }
    const report = await getLivePublicPublication(type, match[2]);
    if (!report) return new Response(null, { status: 404, headers });
    return Response.json({ text: excerpt(report), authors: report.authors }, { headers });
  }

  const reports = await getLivePublishedPublications();
  return Response.json(reports.map(report => ({
    story: storyFor(report),
    terms: [report.title, ...report.authors, report.chapter, ...(report.advisors ?? [])].join(" "),
  })), { headers });
}

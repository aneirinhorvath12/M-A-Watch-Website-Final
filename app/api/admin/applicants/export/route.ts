import { authorizeAdminRequest } from "@/lib/admin-api";
import { listApplicants } from "@/lib/admin-data";
import { writeAudit } from "@/lib/audit";
import {
  financeIndustryLabel,
  formatDivisions,
  storedDivisions,
  storedIndustryPreferences,
  yearsToGraduationLabel,
} from "@/lib/application-options";

export const dynamic = "force-dynamic";

function csvCell(value: string | number | null | undefined): string {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);
  const ids = url.searchParams.get("ids")?.split(",").map((value) => value.trim()).filter(Boolean).slice(0, 100);
  const filters = {
    q: url.searchParams.get("q") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    division: url.searchParams.get("division") ?? undefined,
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
    sort: url.searchParams.get("sort") ?? undefined,
    ids,
    limit: 500,
  };
  const applicants = await listApplicants(filters);
  const header = [
    "Application ID", "Name", "University", "Email", "Divisions", "Years until graduation",
    "Industry preferences", "Team lead preference", "Status", "Submitted at", "Privacy version", "Possible duplicate",
  ];
  const rows = applicants.map((item) => [
    item.id,
    item.name,
    item.university,
    item.email,
    formatDivisions(storedDivisions(item.divisions, item.division)),
    item.years_to_graduation === null || item.years_to_graduation === undefined ? "" : yearsToGraduationLabel(item.years_to_graduation),
    storedIndustryPreferences(item.industry_preferences).map((slug, index) => `${index + 1}. ${financeIndustryLabel(slug)}`).join("; "),
    item.team_lead_preference ?? "",
    item.status,
    new Date(item.submitted_at).toISOString(),
    item.privacy_policy_version,
    item.duplicate_count > 1 ? "Yes" : "No",
  ]);
  const csv = `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  await writeAudit({
    actorId: auth.actor.id,
    action: "applicant.exported",
    entityType: "applicant_export",
    metadata: { recordCount: applicants.length, filtered: Boolean(filters.q || filters.status || filters.division || filters.from || filters.to || ids?.length) },
  });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mna-watch-applicants-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Download-Options": "noopen",
    },
  });
}

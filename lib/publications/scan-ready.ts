import { jobPublicationSql } from "@/lib/job-payload";
import { database, privateFiles } from "@/lib/platform";

export async function scanReady(id: string, key: string | null): Promise<{ ok: boolean; error?: string }> {
  if (!key) return { ok: false, error: "Upload a source PDF before publishing." };
  const object = await privateFiles().head(key);
  if (!object) return { ok: false, error: "The source PDF could not be found in private storage." };
  const job = await database().prepare(
    `SELECT status FROM background_jobs
     WHERE type = 'file_scan' AND ${jobPublicationSql()} = ?
     ORDER BY created_at DESC LIMIT 1`,
  ).bind(id).first<{ status: string }>();
  if (job?.status !== "succeeded" || object.customMetadata?.scanStatus !== "clean") {
    return {
      ok: false,
      error: job?.status === "failed" || object.customMetadata?.scanStatus === "rejected"
        ? "The source PDF did not pass its external malware scan. Replace the file before publishing."
        : "The source PDF scan is pending or being finalised. Publishing remains locked until both the scan job and stored-file status report clean.",
    };
  }
  return { ok: true };
}

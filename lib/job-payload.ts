/**
 * The record a background job belongs to. SQLite uses the expression indexes
 * from migration 0015 only when a query repeats the indexed expression exactly,
 * so every lookup by record must use these. The json_valid guard makes a
 * malformed payload match nothing instead of failing the whole statement.
 */
export function jobPublicationSql(table = "background_jobs"): string {
  return `CASE WHEN json_valid(${table}.payload) THEN json_extract(${table}.payload, '$.publicationId') END`;
}

/** File scans and deletions hold the ID at the top level, older emails in `data`. */
export function jobApplicantSql(table = "background_jobs"): string {
  return `CASE WHEN json_valid(${table}.payload) THEN COALESCE(json_extract(${table}.payload, '$.applicationId'), json_extract(${table}.payload, '$.data.applicationId')) END`;
}

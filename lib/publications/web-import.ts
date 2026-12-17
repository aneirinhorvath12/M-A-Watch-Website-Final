export const IMPORT_VERSION = "squarespace-20261217";

export function isWebImport(row: { id: string; source_pdf_key: string | null; parser_version: string | null }) {
  return row.source_pdf_key === null && row.parser_version === IMPORT_VERSION &&
    /^publication_20261217-0000-8000-8000-000000000\d{3}$/.test(row.id);
}

export async function digest(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

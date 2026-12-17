import { env } from "cloudflare:workers";
import { resolvePublicationContentMode } from "@/lib/publications/content-mode";

/**
 * Where former members went after M&A Watch, shown on the Team page.
 *
 * Firms are shown by name only, set in the site's own type. Never add a firm's
 * logo, wordmark artwork, colours or lettering style: a plain name says where
 * someone works, a logo can read as the firm endorsing M&A Watch.
 */
export type AlumniSector = "Investment banking" | "Law";

export type AlumniDestination = {
  firm: string;
  sector: AlumniSector;
  /** Three-letter city code shown on the board, airport style (LDN, NYC). */
  city: string;
};

export const ALUMNI_SECTORS: readonly AlumniSector[] = ["Investment banking", "Law"];

/**
 * Made-up demonstration list. These are not real alumni placements, so they
 * are shown only when PUBLICATION_CONTENT_MODE=demo (local and preview).
 * Production shows the section only once real destinations replace this.
 */
const SAMPLE_DESTINATIONS: readonly AlumniDestination[] = [
  { firm: "Goldman Sachs", sector: "Investment banking", city: "LDN" },
  { firm: "J.P. Morgan", sector: "Investment banking", city: "NYC" },
  { firm: "Morgan Stanley", sector: "Investment banking", city: "HKG" },
  { firm: "Lazard", sector: "Investment banking", city: "PAR" },
  { firm: "Evercore", sector: "Investment banking", city: "NYC" },
  { firm: "Rothschild & Co", sector: "Investment banking", city: "LDN" },
  { firm: "Centerview Partners", sector: "Investment banking", city: "LDN" },
  { firm: "PJT Partners", sector: "Investment banking", city: "NYC" },
  { firm: "Freshfields", sector: "Law", city: "LDN" },
  { firm: "Linklaters", sector: "Law", city: "HKG" },
  { firm: "Clifford Chance", sector: "Law", city: "LDN" },
  { firm: "Slaughter and May", sector: "Law", city: "LDN" },
  { firm: "A&O Shearman", sector: "Law", city: "LDN" },
  { firm: "Kirkland & Ellis", sector: "Law", city: "NYC" },
  { firm: "Latham & Watkins", sector: "Law", city: "SGP" },
  { firm: "Davis Polk", sector: "Law", city: "NYC" },
];

/** Confirmed destinations. Empty until real ones are agreed. */
const CONFIRMED_DESTINATIONS: readonly AlumniDestination[] = [];

type AlumniRuntimeEnv = { PUBLICATION_CONTENT_MODE?: string };

export function getAlumniDestinations(): readonly AlumniDestination[] {
  if (CONFIRMED_DESTINATIONS.length > 0) return CONFIRMED_DESTINATIONS;
  const mode = resolvePublicationContentMode(
    (env as unknown as AlumniRuntimeEnv).PUBLICATION_CONTENT_MODE,
  );
  return mode === "demo" ? SAMPLE_DESTINATIONS : [];
}

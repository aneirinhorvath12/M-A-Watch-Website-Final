import { resolveEmailProvider } from "@/lib/email-provider";
import { validatedIntegrationUrl } from "@/lib/integration-security";
import {
  missingMaintenanceMonitoringConfiguration,
  type MaintenanceMonitoringEnv,
} from "@/lib/maintenance-monitoring";
import { resolveMalwareProvider } from "@/lib/malware-provider";
import { analyticsEnabled } from "@/lib/analytics-policy";
import { resolveTurnstile } from "@/lib/turnstile";
import {
  resolveParserProvider,
  type ParserProviderEnv,
} from "@/lib/parser/provider";

export type ProductionReadinessEnv = MaintenanceMonitoringEnv & ParserProviderEnv & {
  REQUIRE_PRODUCTION_SERVICES?: string;
  ADMIN_IDENTITY_HOSTS?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  MAINTENANCE_SCHEDULER_ENABLED?: string;
  ANALYTICS_ENABLED?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  INITIAL_SUPER_USER_EMAIL?: string;
  EMAIL_WEBHOOK_URL?: string;
  EMAIL_WEBHOOK_TOKEN?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_REPLY_TO?: string;
  MALWARE_SCAN_WEBHOOK_URL?: string;
  MALWARE_SCAN_WEBHOOK_TOKEN?: string;
  CLOUDMERSIVE_API_KEY?: string;
};

export function productionServicesAreRequired(
  runtime: ProductionReadinessEnv,
): boolean {
  return runtime.REQUIRE_PRODUCTION_SERVICES?.trim().toLowerCase() === "true";
}

/**
 * A deployed environment has explicitly enforced production services or an
 * HTTPS canonical URL on a public host. Local http://localhost stays exempt.
 */
export function isDeployedEnvironment(
  runtime: Pick<ProductionReadinessEnv, "REQUIRE_PRODUCTION_SERVICES" | "NEXT_PUBLIC_SITE_URL">,
): boolean {
  return (
    productionServicesAreRequired(runtime) ||
    isCanonicalProductionUrl(runtime.NEXT_PUBLIC_SITE_URL)
  );
}

/** One lower-case hostname: no scheme, path, port, wildcard or whitespace. */
export function isBareHostname(value: string): boolean {
  return (
    value.length <= 253 &&
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(value)
  );
}

/** Comma-separated entries, trimmed and lower-cased; empty entries ignored. */
export function identityHostEntries(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

/** The trusted sign-in hosts, or null when the list is empty or any entry is malformed. */
export function validIdentityHosts(value: string | undefined): string[] | null {
  const entries = identityHostEntries(value);
  return entries.length && entries.every(isBareHostname) ? entries : null;
}

/** Return configuration labels only; never return secret values. */
export function missingProductionServiceConfiguration(
  runtime: ProductionReadinessEnv,
): string[] {
  const missing: string[] = [];
  if (!isCanonicalProductionUrl(runtime.NEXT_PUBLIC_SITE_URL)) {
    missing.push("canonical_site_url");
  }
  const identityHosts = validIdentityHosts(runtime.ADMIN_IDENTITY_HOSTS);
  if (!identityHosts) {
    missing.push("admin_identity_hosts");
  } else if (
    isCanonicalProductionUrl(runtime.NEXT_PUBLIC_SITE_URL) &&
    !identityHosts.includes(new URL(runtime.NEXT_PUBLIC_SITE_URL!).hostname)
  ) {
    missing.push("admin_identity_site_host");
  }
  if (!looksLikeEmail(runtime.INITIAL_SUPER_USER_EMAIL)) {
    missing.push("initial_super_user");
  }
  if (!analyticsEnabled(runtime.ANALYTICS_ENABLED)) {
    missing.push("first_party_analytics");
  }
  if (runtime.MAINTENANCE_SCHEDULER_ENABLED?.trim().toLowerCase() !== "true") {
    missing.push("maintenance_scheduler");
  }

  const email = resolveEmailProvider(runtime);
  if (!email?.token || !validatedIntegrationUrl(email.endpoint)) {
    missing.push("transactional_email");
  }

  const malware = resolveMalwareProvider(runtime);
  if (
    !malware ||
    (malware.kind === "webhook" &&
      (!malware.bearerToken || !validatedIntegrationUrl(malware.endpoint)))
  ) {
    missing.push("malware_scanner");
  }
  if (!resolveTurnstile(runtime)) {
    missing.push("application_form_challenge");
  }
  if (!resolveParserProvider(runtime)) {
    missing.push("pdf_parser");
  }
  missing.push(...missingMaintenanceMonitoringConfiguration(runtime));
  return missing;
}

function isCanonicalProductionUrl(value: string | undefined): boolean {
  if (!value?.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !isLoopback(url.hostname);
  } catch {
    return false;
  }
}

function looksLikeEmail(value: string | undefined): boolean {
  const email = value?.trim() ?? "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isLoopback(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { trackAnalytics } from "./analytics-tracker";
import { APPLICANT_RETENTION_DAYS } from "@/lib/data-policy";
import {
  APPLICATION_DIVISIONS,
  FINANCE_INDUSTRIES,
  INDUSTRY_RANKING_ERROR,
  MAX_TEAM_LEAD_PREFERENCE_LENGTH,
  YEARS_TO_GRADUATION,
  industryRankFieldName,
  parseDivisions,
  parseIndustryRanking,
  parseYearsToGraduation,
  type FinanceIndustry,
} from "@/lib/application-options";
import {
  TURNSTILE_ACTION,
  TURNSTILE_RESPONSE_FIELD,
  TURNSTILE_SCRIPT_URL,
} from "@/lib/turnstile";

type FieldName =
  | "name"
  | "university"
  | "email"
  | "yearsToGraduation"
  | "divisions"
  | "industryRanking"
  | "teamLeadPreference"
  | "cv"
  | "privacyConsent"
  | "challenge";
type FieldErrors = Partial<Record<FieldName, string>>;

const MAX_FILE_BYTES = 10 * 1024 * 1024;

const subscribeToNothing = () => () => undefined;

type TurnstileApi = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
  getResponse(widgetId: string): string | undefined;
};
type ChallengeState = "loading" | "ready" | "failed";
const CHALLENGE_LOAD_FAILED =
  "The security check could not load. Please reload the page and try again. Reloading clears the form, so note your answers first.";

function turnstileApi(): TurnstileApi | undefined {
  return (window as { turnstile?: TurnstileApi }).turnstile;
}

export function ApplicationForm({ turnstileSiteKey }: { turnstileSiteKey?: string }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  // Set synchronously when the form mounts in the browser; always sent with the
  // submission (the server requires formStartedAt for its timing check).
  const sessionRef = useRef<{ submissionKey: string; formStartedAt: string } | null>(null);
  // False during SSR and until hydration, so the submit button stays disabled
  // until the handler (and the session values above) are in place.
  const hydrated = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [financeSelected, setFinanceSelected] = useState(false);
  const [ranks, setRanks] = useState<Partial<Record<FinanceIndustry, string>>>({});
  const challengeRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [challenge, setChallenge] = useState<ChallengeState>("loading");

  useEffect(() => {
    sessionRef.current ??= {
      submissionKey: crypto.randomUUID(),
      formStartedAt: String(Date.now()),
    };
  }, []);

  // Turnstile is loaded only when the server supplied a site key, and only by
  // this form. Managed mode stays invisible for most applicants.
  useEffect(() => {
    if (!turnstileSiteKey) return;
    let cancelled = false;
    const render = () => {
      const api = turnstileApi();
      if (cancelled || !api || !challengeRef.current || widgetIdRef.current) return;
      try {
        widgetIdRef.current = api.render(challengeRef.current, {
          sitekey: turnstileSiteKey,
          action: TURNSTILE_ACTION,
          "response-field-name": TURNSTILE_RESPONSE_FIELD,
          "refresh-expired": "auto",
          "error-callback": () => {
            setErrors((current) => ({ ...current, challenge: "The security check could not be completed. It will retry automatically." }));
          },
          callback: () => {
            setErrors((current) => (current.challenge ? { ...current, challenge: undefined } : current));
          },
        });
        setChallenge("ready");
      } catch {
        setChallenge("failed");
      }
    };
    const fail = () => {
      if (!cancelled && !widgetIdRef.current) setChallenge("failed");
    };
    if (turnstileApi()) {
      render();
    } else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SCRIPT_URL}"]`);
      if (!script) {
        script = document.createElement("script");
        script.src = TURNSTILE_SCRIPT_URL;
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", render);
      script.addEventListener("error", fail);
    }
    const timeout = window.setTimeout(fail, 20_000);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      const widgetId = widgetIdRef.current;
      widgetIdRef.current = null;
      if (widgetId) turnstileApi()?.remove(widgetId);
    };
  }, [turnstileSiteKey]);

  const resetChallenge = () => {
    const widgetId = widgetIdRef.current;
    if (widgetId) turnstileApi()?.reset(widgetId);
  };

  const validate = (form: FormData): FieldErrors => {
    const next: FieldErrors = {};
    const value = (field: FieldName) => String(form.get(field) ?? "").trim();
    const email = value("email");
    const cv = form.get("cv");

    if (value("name").length < 2) next.name = "Enter your full name.";
    if (value("university").length < 2) next.university = "Enter your university.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = "Enter a valid email address.";
    if (parseYearsToGraduation(value("yearsToGraduation")) === null) {
      next.yearsToGraduation = "Select how many years you have until graduation.";
    }
    const divisions = parseDivisions(form.getAll("divisions"));
    if (!divisions.length) next.divisions = "Select at least one division.";
    if (divisions.includes("finance") && !parseIndustryRanking((field) => form.get(field))) {
      next.industryRanking = INDUSTRY_RANKING_ERROR;
    }
    if (!(cv instanceof File) || cv.size === 0) {
      next.cv = "Attach your CV as a PDF.";
    } else if (cv.size > MAX_FILE_BYTES) {
      next.cv = "Your CV must be 10 MB or smaller.";
    } else if (cv.type !== "application/pdf" && !cv.name.toLowerCase().endsWith(".pdf")) {
      next.cv = "Upload a PDF file.";
    }
    if (!form.get("privacyConsent")) {
      next.privacyConsent = "You must acknowledge the privacy policy.";
    }
    return next;
  };

  const focusFirstError = (nextErrors: FieldErrors) => {
    const first = Object.keys(nextErrors)[0];
    if (!first) return;
    window.requestAnimationFrame(() => {
      formRef.current
        ?.querySelector<HTMLElement>(`[name="${first}"], [data-error-field="${first}"]`)
        ?.focus();
    });
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const session = sessionRef.current;
    if (!session) {
      setMessage("The form is still loading. Please try again in a moment.");
      return;
    }
    const form = new FormData(event.currentTarget);
    form.set("submissionKey", session.submissionKey);
    form.set("formStartedAt", session.formStartedAt);
    const clientErrors = validate(form);
    setErrors(clientErrors);
    setMessage("");
    if (turnstileSiteKey && !Object.keys(clientErrors).length) {
      const token = widgetIdRef.current ? turnstileApi()?.getResponse(widgetIdRef.current) : undefined;
      if (!token) {
        const challengeError = challenge === "failed" ? CHALLENGE_LOAD_FAILED : "Complete the security check, then submit again.";
        setErrors({ challenge: challengeError });
        setMessage(challengeError);
        return;
      }
      form.set(TURNSTILE_RESPONSE_FIELD, token);
    }
    if (Object.keys(clientErrors).length) {
      trackAnalytics({
        event: "application_validation_failure",
        value: clientErrors.cv ? "upload_validation" : "client_validation",
      });
      setMessage("Please check the highlighted fields.");
      focusFirstError(clientErrors);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/applications", {
        method: "POST",
        body: form,
      });
      const result = (await response.json()) as {
        ok?: boolean;
        error?: string;
        fields?: FieldErrors;
      };

      if (!response.ok || !result.ok) {
        const serverErrors = result.fields ?? {};
        trackAnalytics({
          event: "application_validation_failure",
          value:
            response.status === 409 || response.status === 503
              ? "policy_unavailable"
              : serverErrors.cv
                ? "upload_validation"
                : "server_validation",
        });
        setErrors(serverErrors);
        setMessage(result.error ?? "We could not submit your application. Please try again.");
        focusFirstError(serverErrors);
        // A token is single use: fetch a fresh one for the next attempt. The
        // entered answers and chosen CV file stay in the form.
        resetChallenge();
        return;
      }

      trackAnalytics({ event: "application_submit_success" });
      router.replace("/apply/confirmation");
    } catch {
      trackAnalytics({
        event: "application_validation_failure",
        value: "network",
      });
      setMessage("We could not connect to the application service. Please try again shortly.");
      resetChallenge();
    } finally {
      setSubmitting(false);
    }
  }

  const errorProps = (field: FieldName) => ({
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${field}-error` : undefined,
  });

  return (
    <form ref={formRef} className="application-form" onSubmit={handleSubmit} noValidate encType="multipart/form-data">
      <div className="form-honeypot" aria-hidden="true">
        <label htmlFor="website">Leave this field empty</label>
        <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="form-section-heading">
        <span>01</span>
        <div>
          <h2>About you</h2>
          <p>All fields are required.</p>
        </div>
      </div>

      <div className="form-grid form-grid--two">
        <div className="form-field">
          <label htmlFor="name">Full name</label>
          <input id="name" name="name" type="text" autoComplete="name" required {...errorProps("name")} />
          {errors.name ? <p className="form-error" id="name-error">{errors.name}</p> : null}
        </div>
        <div className="form-field">
          <label htmlFor="university">University</label>
          <input id="university" name="university" type="text" autoComplete="organization" required {...errorProps("university")} />
          {errors.university ? <p className="form-error" id="university-error">{errors.university}</p> : null}
        </div>
        <div className="form-field form-field--wide">
          <label htmlFor="email">Email address</label>
          <input id="email" name="email" type="email" autoComplete="email" inputMode="email" required {...errorProps("email")} />
          {errors.email ? <p className="form-error" id="email-error">{errors.email}</p> : null}
        </div>
      </div>

      <fieldset className="form-field division-field choice-field" {...errorProps("yearsToGraduation")}>
        <legend>Years until graduation</legend>
        <div className="division-options choice-options--four">
          {YEARS_TO_GRADUATION.map((option) => (
            <label key={option.value}>
              <input type="radio" name="yearsToGraduation" value={option.value} required />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
        {errors.yearsToGraduation ? <p className="form-error" id="yearsToGraduation-error">{errors.yearsToGraduation}</p> : null}
      </fieldset>

      <div className="form-section-heading">
        <span>02</span>
        <div>
          <h2>Your application</h2>
          <p>Apply to one division, or tick every box to apply to all three.</p>
        </div>
      </div>

      <fieldset className="form-field division-field" {...errorProps("divisions")}>
        <legend>Divisions</legend>
        <div className="division-options">
          {APPLICATION_DIVISIONS.map((division) => (
            <label key={division.value}>
              <input
                type="checkbox"
                name="divisions"
                value={division.value}
                onChange={
                  division.value === "finance"
                    ? (event) => setFinanceSelected(event.currentTarget.checked)
                    : undefined
                }
              />
              <span>{division.label}</span>
            </label>
          ))}
        </div>
        {errors.divisions ? <p className="form-error" id="divisions-error">{errors.divisions}</p> : null}
      </fieldset>

      {financeSelected ? (
        <div className="finance-preferences">
          <fieldset
            className="form-field division-field industry-ranking"
            aria-describedby={errors.industryRanking ? "industryRanking-help industryRanking-error" : "industryRanking-help"}
          >
            <legend>Industry preferences (Finance applicants)</legend>
            <p className="form-hint" id="industryRanking-help">
              Rank every industry from 1 (most preferred) to 8 (least preferred). Each number can be used once.
            </p>
            <ol className="industry-ranking__list">
              {FINANCE_INDUSTRIES.map((industry, index) => {
                const fieldName = industryRankFieldName(industry.slug);
                const taken = new Set(
                  Object.entries(ranks)
                    .filter(([slug, rank]) => slug !== industry.slug && rank)
                    .map(([, rank]) => rank),
                );
                return (
                  <li key={industry.slug}>
                    <label htmlFor={fieldName}>
                      <span aria-hidden="true">{industry.letter}.</span> {industry.label}
                    </label>
                    <select
                      id={fieldName}
                      name={fieldName}
                      value={ranks[industry.slug] ?? ""}
                      onChange={(event) => {
                        const rank = event.currentTarget.value;
                        setRanks((current) => ({ ...current, [industry.slug]: rank }));
                      }}
                      required
                      data-error-field={index === 0 ? "industryRanking" : undefined}
                      aria-invalid={errors.industryRanking && !ranks[industry.slug] ? true : undefined}
                    >
                      <option value="">Rank</option>
                      {FINANCE_INDUSTRIES.map((_, rankIndex) => {
                        const rank = String(rankIndex + 1);
                        return (
                          <option key={rank} value={rank} disabled={taken.has(rank)}>
                            {rank}
                          </option>
                        );
                      })}
                    </select>
                  </li>
                );
              })}
            </ol>
            {errors.industryRanking ? <p className="form-error" id="industryRanking-error">{errors.industryRanking}</p> : null}
          </fieldset>

          <div className="form-field">
            <label htmlFor="teamLeadPreference">Team lead preference (Finance applicants)</label>
            <p className="form-hint" id="teamLeadPreference-help">Optional. Tell us if there is a team lead you would particularly like to work with.</p>
            <input
              id="teamLeadPreference"
              name="teamLeadPreference"
              type="text"
              maxLength={MAX_TEAM_LEAD_PREFERENCE_LENGTH}
              aria-describedby={errors.teamLeadPreference ? "teamLeadPreference-help teamLeadPreference-error" : "teamLeadPreference-help"}
              aria-invalid={errors.teamLeadPreference ? true : undefined}
            />
            {errors.teamLeadPreference ? <p className="form-error" id="teamLeadPreference-error">{errors.teamLeadPreference}</p> : null}
          </div>
        </div>
      ) : null}

      <div className="form-field file-field">
        <label htmlFor="cv">CV</label>
        <p id="cv-help">PDF only, up to 10 MB. Your file is stored privately.</p>
        <input id="cv" name="cv" type="file" accept="application/pdf,.pdf" required aria-describedby={errors.cv ? "cv-help cv-error" : "cv-help"} aria-invalid={errors.cv ? true : undefined} />
        {errors.cv ? <p className="form-error" id="cv-error">{errors.cv}</p> : null}
      </div>

      <div className="consent-field">
        <input id="privacyConsent" name="privacyConsent" type="checkbox" required {...errorProps("privacyConsent")} />
        <label htmlFor="privacyConsent">
          I have read and understand the <Link href="/privacy" target="_blank">privacy policy</Link> and <Link href="/retention" target="_blank">data retention policy</Link>, including that M&amp;A Watch will use my information for recruitment for up to {APPLICANT_RETENTION_DAYS} days.
        </label>
      </div>
      {errors.privacyConsent ? <p className="form-error consent-error" id="privacyConsent-error">{errors.privacyConsent}</p> : null}

      {turnstileSiteKey ? (
        <div className="form-field" data-error-field="challenge" tabIndex={-1}>
          <div ref={challengeRef} data-turnstile-container="" />
          {challenge === "failed" && !errors.challenge ? <p className="form-hint">{CHALLENGE_LOAD_FAILED}</p> : null}
          {errors.challenge ? <p className="form-error" id="challenge-error">{errors.challenge}</p> : null}
        </div>
      ) : null}

      <div className="form-submit-row">
        <p className="form-status" role="status" aria-live="polite">{message}</p>
        <button className="button button--primary" type="submit" disabled={submitting || !hydrated}>
          {submitting ? "Submitting…" : "Submit application"}
          {!submitting ? <span aria-hidden="true">→</span> : null}
        </button>
      </div>
    </form>
  );
}

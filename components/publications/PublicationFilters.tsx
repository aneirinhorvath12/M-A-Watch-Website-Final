import Link from "next/link";
import type {
  PublicationFilters as AvailableFilters,
  PublicationQuery, PublicationSearchResult,
} from "@/lib/publications";
import styles from "./publications.module.css";

export interface PublicationFiltersProps {
  action: string;
  query: PublicationQuery;
  filters: AvailableFilters;
  industries: PublicationSearchResult["industries"];
  hasFilters: boolean;
  showType?: boolean;
  showAttribution?: boolean;
}

export function PublicationFilters({
  action,
  query,
  filters, industries, hasFilters,
  showType = false,
  showAttribution = true,
}: PublicationFiltersProps) {
  const count = industries.reduce((sum, group) => sum + group.count, 0);
  const collection =
    action === "/reports/strategic"
      ? "strategic"
      : action === "/reports/legal"
        ? "legal"
        : action === "/markets"
          ? "markets"
          : "all";

  return (
    <form
      action={action}
      className={styles.filterForm}
      data-analytics-publication-filters={collection}
      method="get"
      role="search"
    >
      <label className={styles.searchField}>
        <span>Search publications</span>
        <span className={styles.searchInputWrap}>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="m21 21-4.35-4.35m2.35-5.15a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z" />
          </svg>
          <input
            defaultValue={query.q}
            maxLength={160}
            name="q"
            placeholder="Title, author, topic…"
            type="search"
          />
        </span>
      </label>
      <label className={styles.selectField}>
        <span>Year</span>
        <select defaultValue={query.year ?? ""} name="year">
          <option value="">All years</option>
          {filters.years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </label>
      {showType ? (
        <label className={styles.selectField}>
          <span>Publication type</span>
          <select defaultValue={query.type ?? ""} name="type">
            <option value="">All publications</option>
            <option value="strategic">Finance</option>
            <option value="legal">Legal</option>
            <option value="markets">Markets</option>
          </select>
        </label>
      ) : null}
      <label className={styles.selectField}>
        <span>Industry</span>
        <select name="industry" defaultValue={query.industry ?? ""}>
          <option value="">{`All industries (${count})`}</option>
          {industries.map(group => (
            <option key={group.slug} value={group.slug}>{`${group.label} (${group.count})`}</option>
          ))}
        </select>
      </label>
      {showAttribution && filters.attributions.length ? (
        <label className={styles.selectField}>
          <span>Author or team</span>
          <select defaultValue={query.by ?? ""} name="by">
            <option value="">All contributors</option>
            {filters.attributions.map((attribution) => (
              <option key={attribution} value={attribution}>
                {attribution}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {([
        ["financialAdvisor", "Financial advisor", filters.financialAdvisors],
        ["legalAdvisor", "Legal advisor", filters.legalAdvisors],
      ] as const).map(([key, label, firms]) => {
        const value = query[key];
        if (!firms.length && !value) return null;
        return (
          <label className={styles.selectField} key={key}>
            <span>{label}</span>
            <select defaultValue={value ?? ""} name={key}>
              <option value="">All {label.toLowerCase()}s</option>
              {value && !firms.includes(value) && <option value={value}>{value}</option>}
              {firms.map(firm => <option key={firm} value={firm}>{firm}</option>)}
            </select>
          </label>
        );
      })}
      {query.advisor && (
        <label className={styles.selectField}>
          <span>Advisor</span>
          <select name="advisor" defaultValue={query.advisor}>
            <option value="">All advisors</option>
            <option value={query.advisor}>{query.advisor}</option>
          </select>
        </label>
      )}
      <div className={styles.filterActions}>
        <button className={styles.filterSubmit} type="submit">
          Apply filters
        </button>
        {hasFilters ? (
          <Link
            className={styles.filterReset}
            data-analytics-event="publication_filter"
            data-analytics-value={`reset:${collection}`}
            href={action}
          >
            Clear
          </Link>
        ) : null}
      </div>
    </form>
  );
}

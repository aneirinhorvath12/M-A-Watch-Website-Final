import { creditSlugs } from "@/lib/team-directory";
import { Byline, ProfileLink } from "@/components/site/profile-link";
import Link from "next/link";
import { formatPublicationDate, getPublicationTypeLabel, type Publication } from "@/lib/publications";
import { CREDIT_ROLES } from "@/lib/publications/credits";
import { storyFor } from "@/lib/publications/front-page";
import { ExpandableCover } from "./ExpandableCover";
import { PdfActions } from "./PdfActions";
import styles from "./reader.module.css";

export async function ReportHeader({ publication }: { publication: Publication }) {
  const { type, authors, chapter, cover, publicationDate, pdfUrl, pdfFilename, body } = publication;
  const profiles = await creditSlugs([...authors, ...(publication.contributors ?? []).map(person => person.name)]);
  const story = storyFor(publication);
  const words = body?.reduce((count, block) => {
    const parts = block.type === "list" ? block.items.flat() : "content" in block ? block.content : [];
    return count + (parts.map(part => part.text).join("").match(/\S+/g)?.length ?? 0);
  }, 0);
  const deck = publication.summary || story.deck;
  const href = type === "markets" ? "/markets" : "/reports/" + type;
  return (
    <header className={styles.hero} data-cover={Boolean(cover)} data-type={type}>
      <div className={styles.head}>
        <div>
          <Link className={styles.series} href={href}>
            {type === "strategic" ? "Finance report" : type === "markets" ? "Markets" : getPublicationTypeLabel(type)}
          </Link>
          <h1 data-long={publication.title.length > 62}>{publication.title}</h1>
          {deck && <p>{deck}</p>}
          <div className={styles.credits}>
            {authors.length > 0 && <strong><Byline names={authors} profiles={profiles.slice(0, authors.length)} /></strong>}
            {chapter && <span>{chapter}</span>}
            <time dateTime={publicationDate}>{formatPublicationDate(publicationDate)}</time>
            {words ? <span>{Math.ceil(words / 220)} min read</span> : null}
          </div>
          {publication.contributors && publication.contributors.length > 0 && (
            <dl className={styles.contributors} aria-label="Additional credits">
              {publication.contributors.map(({ role, name, chapter: university }, index) => (
                <div key={index}>
                  <dt>{CREDIT_ROLES[role]}</dt>
                  <dd><ProfileLink name={name} slug={profiles[authors.length + index]} />{university && <span> · {university}</span>}</dd>
                </div>
              ))}
            </dl>
          )}
          {pdfUrl && <PdfActions filename={pdfFilename} pdfUrl={pdfUrl} publicationType={type} />}
        </div>
      </div>
      {cover && <ExpandableCover cover={cover} position={story.position} />}
    </header>
  );
}

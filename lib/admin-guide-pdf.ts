import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import {
  ADMIN_GUIDE,
  ADMIN_GUIDE_INTRODUCTION,
  ADMIN_GUIDE_TITLE,
  type GuideSection,
} from "@/lib/admin-guide";

// A4 in PDF points.
const WIDTH = 595.28;
const HEIGHT = 841.89;
const MARGIN = 56;
const TOP = HEIGHT - 72;
const BOTTOM = 60;
const CONTENT_WIDTH = WIDTH - MARGIN * 2;

// The administration palette from components/admin/admin.module.css.
const NAVY = rgb(0x1e / 255, 0x2e / 255, 0x3b / 255);
const INK = rgb(0x16 / 255, 0x21 / 255, 0x2b / 255);
const MUTED = rgb(0x5a / 255, 0x67 / 255, 0x73 / 255);
const ACCENT = rgb(0x20 / 255, 0x5f / 255, 0x9f / 255);
const ACCENT_SOFT = rgb(0xe8 / 255, 0xf1 / 255, 0xfa / 255);
const LINE = rgb(0xe2 / 255, 0xe7 / 255, 0xec / 255);
const WHITE = rgb(1, 1, 1);

const BODY = 10.5;
const LEADING = 15;

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(candidate, size) > width) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function longDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London",
  }).format(date);
}

export type AdminGuidePdfOptions = {
  generatedAt?: Date;
  sections?: GuideSection[];
};

/** Builds the administration user guide as a PDF from the shared guide content. */
export async function renderAdminGuidePdf(options: AdminGuidePdfOptions = {}): Promise<Uint8Array> {
  const generatedAt = options.generatedAt ?? new Date();
  const sections = options.sections ?? ADMIN_GUIDE;
  const generated = longDate(generatedAt);

  const pdf = await PDFDocument.create();
  pdf.setTitle(`M&A Watch ${ADMIN_GUIDE_TITLE}`);
  pdf.setAuthor("M&A Watch");
  pdf.setSubject("How to use the M&A Watch administration area");
  pdf.setLanguage("en-GB");
  pdf.setCreationDate(generatedAt);
  pdf.setModificationDate(generatedAt);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  // Cover.
  const cover = pdf.addPage([WIDTH, HEIGHT]);
  cover.drawRectangle({ x: 0, y: 0, width: WIDTH, height: HEIGHT, color: NAVY });
  cover.drawText("M&A WATCH", { x: MARGIN, y: HEIGHT - 96, size: 11, font: bold, color: WHITE });
  cover.drawRectangle({ x: MARGIN, y: 470, width: 44, height: 3, color: rgb(0x5b / 255, 0xa3 / 255, 0xe6 / 255) });
  let coverY = 420;
  for (const line of wrap(ADMIN_GUIDE_TITLE, bold, 38, CONTENT_WIDTH)) {
    cover.drawText(line, { x: MARGIN, y: coverY, size: 38, font: bold, color: WHITE });
    coverY -= 44;
  }
  coverY -= 4;
  for (const line of wrap(ADMIN_GUIDE_INTRODUCTION, regular, 12, CONTENT_WIDTH - 90)) {
    cover.drawText(line, { x: MARGIN, y: coverY, size: 12, font: regular, color: rgb(0.82, 0.86, 0.9) });
    coverY -= 18;
  }
  cover.drawText(`Generated ${generated}`, { x: MARGIN, y: 84, size: 10, font: regular, color: rgb(0.82, 0.86, 0.9) });
  cover.drawText("For administrators only. Do not share outside the team.", {
    x: MARGIN, y: 68, size: 10, font: regular, color: rgb(0.62, 0.68, 0.74),
  });

  // The contents page is drawn last, once every section's page number is known.
  const contents = pdf.addPage([WIDTH, HEIGHT]);

  let page: PDFPage = contents;
  let y = 0;
  const sectionPages: number[] = [];

  function newPage() {
    page = pdf.addPage([WIDTH, HEIGHT]);
    y = TOP;
  }
  function ensure(height: number) {
    if (y - height < BOTTOM) newPage();
  }
  function lines(
    text: string,
    { font = regular, size = BODY, leading = LEADING, color = INK, x = MARGIN, width = CONTENT_WIDTH } = {},
  ) {
    for (const line of wrap(text, font, size, width)) {
      ensure(leading);
      page.drawText(line, { x, y: y - size, size, font, color });
      y -= leading;
    }
  }
  function item(marker: string, text: string) {
    const indent = 20;
    const wrapped = wrap(text, regular, BODY, CONTENT_WIDTH - indent);
    wrapped.forEach((line, index) => {
      ensure(LEADING);
      if (index === 0) page.drawText(marker, { x: MARGIN + 2, y: y - BODY, size: BODY, font: bold, color: ACCENT });
      page.drawText(line, { x: MARGIN + indent, y: y - BODY, size: BODY, font: regular, color: INK });
      y -= LEADING;
    });
    y -= 3.5;
  }

  sections.forEach((section, index) => {
    newPage();
    sectionPages.push(pdf.getPageCount());
    page.drawText(`${index + 1}`.padStart(2, "0"), { x: MARGIN, y: y - 11, size: 11, font: bold, color: ACCENT });
    y -= 24;
    lines(section.title, { font: bold, size: 24, leading: 29 });
    y -= 5;
    lines(section.location.toUpperCase(), { font: bold, size: 8, leading: 12, color: MUTED });
    y -= 8;
    lines(section.summary, { size: 12.5, leading: 18, color: MUTED });
    y -= 8;
    page.drawRectangle({ x: MARGIN, y, width: CONTENT_WIDTH, height: 0.75, color: LINE });
    y -= 16;

    for (const block of section.blocks) {
      if (block.type === "heading") {
        // Keep a heading with at least the first lines that follow it.
        y -= 6;
        ensure(18 + LEADING * 3);
        lines(block.text, { font: bold, size: 12.5, leading: 18 });
        y -= 3;
      } else if (block.type === "paragraph") {
        lines(block.text);
        y -= 8;
      } else if (block.type === "steps") {
        block.items.forEach((text, step) => item(`${step + 1}.`, text));
        y -= 5;
      } else if (block.type === "list") {
        for (const text of block.items) item("\u2022", text);
        y -= 5;
      } else {
        const padding = 12;
        const wrapped = wrap(block.text, regular, BODY, CONTENT_WIDTH - padding * 2 - 4);
        const height = wrapped.length * LEADING + padding * 2 + 13;
        ensure(height + 4);
        page.drawRectangle({ x: MARGIN, y: y - height, width: CONTENT_WIDTH, height, color: ACCENT_SOFT });
        page.drawRectangle({ x: MARGIN, y: y - height, width: 3, height, color: ACCENT });
        let noteY = y - padding;
        page.drawText("GOOD TO KNOW", { x: MARGIN + padding + 4, y: noteY - 8, size: 8, font: bold, color: ACCENT });
        noteY -= 15;
        for (const line of wrapped) {
          page.drawText(line, { x: MARGIN + padding + 4, y: noteY - BODY, size: BODY, font: regular, color: INK });
          noteY -= LEADING;
        }
        y -= height + 14;
      }
    }
  });

  // Contents.
  contents.drawText("Contents", { x: MARGIN, y: TOP - 24, size: 24, font: bold, color: INK });
  let contentsY = TOP - 70;
  sections.forEach((section, index) => {
    const number = `${index + 1}`.padStart(2, "0");
    const pageLabel = String(sectionPages[index]);
    contents.drawText(number, { x: MARGIN, y: contentsY, size: 11, font: bold, color: ACCENT });
    contents.drawText(section.title, { x: MARGIN + 30, y: contentsY, size: 11.5, font: regular, color: INK });
    contents.drawText(pageLabel, {
      x: WIDTH - MARGIN - bold.widthOfTextAtSize(pageLabel, 11), y: contentsY, size: 11, font: bold, color: MUTED,
    });
    contents.drawRectangle({ x: MARGIN, y: contentsY - 12, width: CONTENT_WIDTH, height: 0.75, color: LINE });
    contentsY -= 34;
  });

  // Running footer on every page after the cover.
  const pages = pdf.getPages();
  pages.slice(1).forEach((current, index) => {
    const label = `${index + 2} of ${pages.length}`;
    current.drawText(`M&A Watch  |  ${ADMIN_GUIDE_TITLE}  |  Generated ${generated}`, {
      x: MARGIN, y: 36, size: 8, font: regular, color: MUTED,
    });
    current.drawText(label, {
      x: WIDTH - MARGIN - regular.widthOfTextAtSize(label, 8), y: 36, size: 8, font: regular, color: MUTED,
    });
  });

  return pdf.save();
}

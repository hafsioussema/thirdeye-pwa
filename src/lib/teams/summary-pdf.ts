import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from 'pdf-lib';
import { formatWorked } from './attendance';
import type { MissionSummary } from './schemas';

/** The wording comes from messages (namespace App.teams.missionSummary.pdf), like the contract PDF. */
type Translate = (key: string, values?: Record<string, string | number>) => string;

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 48;
const INK = rgb(0.1, 0.14, 0.13);
const MUTED = rgb(0.35, 0.4, 0.39);
const LINE = rgb(0.82, 0.85, 0.84);

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const pct = (v: number | null) => (v === null ? '-' : `${v}%`);
/** Helvetica only has Latin-1: anything else (an emoji in a note) becomes "?" rather than breaking the file. */
const safe = (s: string) => s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of safe(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The end-of-mission summary as a PDF for the brand or the agency: who, where and when, attendance and hours, what
 * was sold against the goals, store checks, the evaluation, then one line per day. Continues on new pages as needed.
 */
export async function buildSummaryPdf(t: Translate, s: MissionSummary, generatedOn: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(safe(t('title', { name: s.promoter.name })));
  doc.setCreator('ThirdEye');
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const width = A4.width - 2 * MARGIN;
  let page: PDFPage = doc.addPage([A4.width, A4.height]);
  let y = A4.height - MARGIN;

  const room = (h: number) => {
    if (y - h >= MARGIN) return;
    page = doc.addPage([A4.width, A4.height]);
    y = A4.height - MARGIN;
  };
  const write = (text: string, o: { font?: PDFFont; size?: number; color?: typeof INK; gap?: number; x?: number } = {}) => {
    const font = o.font ?? regular;
    const size = o.size ?? 10.5;
    for (const line of wrap(text, font, size, width - (o.x ?? 0))) {
      room(size * 1.5);
      page.drawText(line, { x: MARGIN + (o.x ?? 0), y: y - size, size, font, color: o.color ?? INK });
      y -= size * 1.45;
    }
    y -= o.gap ?? 4;
  };
  const heading = (text: string) => {
    room(40);
    y -= 8;
    write(text, { font: bold, size: 12.5, gap: 6 });
  };
  /** Label and value pairs in two columns. */
  const facts = (rows: [string, string][]) => {
    const col = width / 2;
    for (let i = 0; i < rows.length; i += 2) {
      room(30);
      rows.slice(i, i + 2).forEach(([label, value], k) => {
        page.drawText(safe(label), { x: MARGIN + k * col, y: y - 9, size: 8.5, font: regular, color: MUTED });
        page.drawText(safe(value), { x: MARGIN + k * col, y: y - 23, size: 12, font: bold, color: INK });
      });
      y -= 32;
    }
  };

  write(t('title', { name: s.promoter.name }), { font: bold, size: 19, gap: 2 });
  write([s.storeName, s.place].filter(Boolean).join(', ') || t('noStore'), { size: 11.5, gap: 2 });
  write(t('period', { from: day(s.startsAt), to: day(s.endsAt), shiftFrom: s.shift.from, shiftTo: s.shift.to }), { color: MUTED, gap: 2 });
  write(s.over ? t('final') : t('soFar'), { color: MUTED, size: 9 });
  write(t('generatedOn', { date: generatedOn }), { color: MUTED, size: 9, gap: 10 });

  heading(t('attendance'));
  const came = s.attendance.present + s.attendance.late;
  facts([
    [t('daysWorked'), `${came} / ${s.plannedDays}`],
    [t('hours'), formatWorked(s.workedMin)],
    [t('onTime'), pct(s.attendance.punctuality)],
    [t('absences'), String(s.attendance.absent + s.attendance.reported)],
  ]);

  heading(t('results'));
  facts([
    [t('sales'), String(s.totals.sales)],
    [t('contacts'), String(s.totals.contacts)],
    [t('samples'), String(s.totals.samples)],
    [t('goal'), s.goalDays.withGoal ? t('goalValue', { reached: s.goalDays.reached, days: s.goalDays.withGoal, pct: pct(s.salesVsGoal) }) : t('noGoal')],
  ]);
  if (s.totals.stockAlerts) write(t('stockAlerts', { count: s.totals.stockAlerts }), { color: MUTED });
  write(t('photos', { count: s.photoCount }), { color: MUTED });

  heading(t('checks'));
  write(s.checks.visits ? t('checksValue', { visits: s.checks.visits, issues: s.checks.issues }) : t('noChecks'));
  for (const n of s.checks.notes) write(`${day(n.day)}: "${n.note}"`, { color: MUTED, x: 10 });

  heading(t('evaluation'));
  if (!s.evaluation) write(t('noEvaluation'), { color: MUTED });
  else {
    write(s.evaluation.attended ? t('rating', { rating: s.evaluation.rating }) : t('noShow'));
    if (s.evaluation.comment) write(`"${s.evaluation.comment}"`, { color: MUTED });
  }

  if (s.days.length) {
    heading(t('days'));
    const cols = [0, 92, 170, 230, 290, 345, 400];
    const head = [t('cols.day'), t('cols.attendance'), t('cols.arrival'), t('cols.departure'), t('cols.hours'), t('cols.sales'), t('cols.contacts')];
    const row = (cells: string[], font: PDFFont, color = INK) => {
      room(18);
      cells.forEach((c, i) => page.drawText(safe(c), { x: MARGIN + cols[i], y: y - 9, size: 9, font, color }));
      y -= 16;
      page.drawLine({ start: { x: MARGIN, y: y + 4 }, end: { x: MARGIN + width, y: y + 4 }, thickness: 0.5, color: LINE });
    };
    row(head, bold, MUTED);
    for (const d of s.days) {
      row([day(d.day), t(`presence.${d.presence}`), d.arrival ?? '-', d.departure ?? '-', d.paidMin ? formatWorked(d.paidMin) : '-', d.report ? `${d.report.sales}${d.report.goal ? ` / ${d.report.goal}` : ''}` : '-', d.report ? String(d.report.contacts) : '-'], regular);
    }
  }
  return doc.save();
}

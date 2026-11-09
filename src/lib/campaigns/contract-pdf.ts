import { PDFDocument, type PDFFont, type PDFPage, rgb, type RGB, StandardFonts } from 'pdf-lib';
import { fitText, makeWinAnsiSafe, wrapText } from '@/lib/pdf/text';

/** Everything the contract states; the wording comes from messages (namespace ContractPdf). */
export type ContractPdfData = {
  reference: string;
  brandName: string;
  client: string;
  campaignName: string;
  standName: string;
  storeName: string;
  city: string;
  from: string;
  to: string;
  days: number;
  price: string;
  taxDetails?: {
    ht: string;
    tva: string;
    timbre: string;
    ttc: string;
    fiscalId: string;
  };
  /** The rental's own StandAgreement address, when contracts are configured. */
  contractAddress: string | null;
  network: string;
  generatedOn: string;
};

type Translate = (key: string, values?: Record<string, string | number>) => string;

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 48;
const WIDTH = A4.width - 2 * MARGIN;
const HEADER_HEIGHT = 92;
const INDENT = 12; // section content sits right of the accent bar

// Brand teal (--primary #0F6B63) and its tints.
const PRIMARY = rgb(15 / 255, 107 / 255, 99 / 255);
const PRIMARY_SOFT = rgb(0.92, 0.965, 0.958);
const ON_PRIMARY = rgb(1, 1, 1);
const ON_PRIMARY_MUTED = rgb(0.82, 0.93, 0.91);
const INK = rgb(0.1, 0.14, 0.13);
const MUTED = rgb(0.38, 0.43, 0.42);
const RULE = rgb(0.85, 0.88, 0.87);
const CARD_BG = rgb(0.975, 0.98, 0.98);

/**
 * The stand rental contract as a one-page PDF. Its exact bytes are hashed (SHA-256) and the hash registered on chain,
 * so the file is generated once and stored: never regenerated for an existing contract. Changing this layout only
 * affects contracts generated from now on.
 */
export async function buildContractPdf(t: Translate, d: ContractPdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(t('title'));
  doc.setCreator('ThirdEye');
  const page: PDFPage = doc.addPage([A4.width, A4.height]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = makeWinAnsiSafe(regular); // Helvetica and Helvetica-Bold share the same character set
  let y = A4.height;

  /** One line of text at a baseline; cut with "..." to `maxWidth`, right-aligned in it if asked. */
  const text = (
    raw: string,
    x: number,
    baseline: number,
    o: { font?: PDFFont; size?: number; color?: RGB; maxWidth?: number; align?: 'left' | 'right' } = {},
  ) => {
    const font = o.font ?? regular;
    const size = o.size ?? 10.5;
    let s = safe(raw);
    if (o.maxWidth) s = fitText(s, font, size, o.maxWidth);
    const dx = o.align === 'right' && o.maxWidth ? o.maxWidth - font.widthOfTextAtSize(s, size) : 0;
    page.drawText(s, { x: x + dx, y: baseline, size, font, color: o.color ?? INK });
  };

  const lines = (raw: string, font: PDFFont, size: number, width: number) => wrapText(safe(raw), font, size, width);

  /** A wrapped paragraph from the current `y`, moving `y` below it. */
  const paragraph = (raw: string, x: number, width: number, o: { font?: PDFFont; size?: number; color?: RGB; after?: number } = {}) => {
    const font = o.font ?? regular;
    const size = o.size ?? 10.5;
    for (const line of lines(raw, font, size, width)) {
      page.drawText(line, { x, y: y - size, size, font, color: o.color ?? INK });
      y -= size * 1.45;
    }
    y -= o.after ?? 0;
  };

  /** Section title with the brand accent bar on its left. */
  const section = (title: string) => {
    page.drawRectangle({ x: MARGIN, y: y - 13, width: 3, height: 14, color: PRIMARY });
    text(title.toUpperCase(), MARGIN + INDENT, y - 11, { font: bold, size: 10, color: PRIMARY });
    y -= 22;
  };

  // 1. Header band, full bleed
  page.drawRectangle({ x: 0, y: A4.height - HEADER_HEIGHT, width: A4.width, height: HEADER_HEIGHT, color: PRIMARY });
  text('THIRDEYE', MARGIN, A4.height - 32, { font: bold, size: 10, color: ON_PRIMARY_MUTED });
  text(t('title'), MARGIN, A4.height - 60, { font: bold, size: 20, color: ON_PRIMARY, maxWidth: WIDTH * 0.62 });
  const metaWidth = WIDTH * 0.36;
  const metaX = MARGIN + WIDTH - metaWidth;
  text(t('reference', { reference: d.reference }), metaX, A4.height - 46, { size: 8.5, color: ON_PRIMARY, maxWidth: metaWidth, align: 'right' });
  text(t('generatedOn', { date: d.generatedOn }), metaX, A4.height - 60, { size: 8.5, color: ON_PRIMARY_MUTED, maxWidth: metaWidth, align: 'right' });
  y = A4.height - HEADER_HEIGHT - 22;

  // 2. The parties, as two cards
  section(t('partiesTitle'));
  const gap = 14;
  const cardWidth = (WIDTH - gap) / 2;
  const cardHeight = 66;
  const card = (x: number, label: string, name: string, detail: string) => {
    page.drawRectangle({ x, y: y - cardHeight, width: cardWidth, height: cardHeight, color: CARD_BG, borderColor: RULE, borderWidth: 0.8 });
    page.drawRectangle({ x, y: y - cardHeight, width: 3, height: cardHeight, color: PRIMARY });
    const inner = cardWidth - 28;
    text(label.toUpperCase(), x + 16, y - 18, { font: bold, size: 8, color: MUTED, maxWidth: inner });
    text(name, x + 16, y - 36, { font: bold, size: 12.5, maxWidth: inner });
    text(detail, x + 16, y - 53, { size: 9.5, color: MUTED, maxWidth: inner });
  };
  card(MARGIN, t('brandLabel'), d.brandName || '-', t('clientLine', { client: d.client }));
  card(MARGIN + cardWidth + gap, t('hypermarketLabel'), d.storeName, d.city);
  y -= cardHeight + 22;

  // 3. Object and period
  section(t('objectTitle'));
  paragraph(t('object', { stand: d.standName, store: d.storeName, city: d.city, campaign: d.campaignName }), MARGIN + INDENT, WIDTH - INDENT, { after: 12 });

  section(t('periodTitle'));
  paragraph(t('period', { from: d.from, to: d.to, days: d.days }), MARGIN + INDENT, WIDTH - INDENT, { after: 12 });

  // 4. Price: a table with the total highlighted
  section(t('priceTitle'));
  const tableX = MARGIN + INDENT;
  const tableWidth = WIDTH - INDENT;
  const rowHeight = 22;
  const row = (label: string, value: string, total = false) => {
    if (total) page.drawRectangle({ x: tableX, y: y - rowHeight, width: tableWidth, height: rowHeight, color: PRIMARY });
    else page.drawLine({ start: { x: tableX, y: y - rowHeight }, end: { x: tableX + tableWidth, y: y - rowHeight }, thickness: 0.6, color: RULE });
    const font = total ? bold : regular;
    const color = total ? ON_PRIMARY : INK;
    const size = total ? 11.5 : 10.5;
    text(label, tableX + 12, y - 15, { font, size, color, maxWidth: tableWidth * 0.6 });
    text(value, tableX + tableWidth * 0.6, y - 15, { font: bold, size, color, maxWidth: tableWidth * 0.4 - 12, align: 'right' });
    y -= rowHeight;
  };
  if (d.taxDetails) {
    page.drawLine({ start: { x: tableX, y }, end: { x: tableX + tableWidth, y }, thickness: 0.6, color: RULE });
    row(t('priceHt'), d.taxDetails.ht);
    row(t('priceTva'), d.taxDetails.tva);
    row(t('priceTimbre'), d.taxDetails.timbre);
    row(t('priceTtc'), d.taxDetails.ttc, true);
    y -= 8;
    paragraph(t('fiscalMention', { fiscalId: d.taxDetails.fiscalId }), tableX, tableWidth, { size: 8.5, color: MUTED, after: 10 });
  } else {
    row(t('priceTtc'), d.price, true);
    y -= 8;
    paragraph(t('price', { price: d.price }), tableX, tableWidth, { size: 8.5, color: MUTED, after: 10 });
  }

  // 5. Numbered terms
  section(t('termsTitle'));
  ['terms1', 'terms2', 'terms3'].forEach((key, i) => {
    text(`${i + 1}.`, MARGIN + INDENT, y - 10.5, { font: bold, size: 10.5, color: PRIMARY });
    paragraph(t(key), MARGIN + INDENT + 18, WIDTH - INDENT - 18, { after: 3 });
  });
  y -= 14;

  // 6. Two signature boxes
  const signHeight = 56;
  const signBox = (x: number, label: string) => {
    page.drawRectangle({ x, y: y - signHeight, width: cardWidth, height: signHeight, borderColor: RULE, borderWidth: 0.8, borderDashArray: [3, 3] });
    text(label, x + 12, y - 18, { font: bold, size: 10, maxWidth: cardWidth - 24 });
    text(t('signHint'), x + 12, y - signHeight + 12, { size: 8, color: MUTED, maxWidth: cardWidth - 24 });
  };
  signBox(MARGIN, t('signBrand'));
  signBox(MARGIN + cardWidth + gap, t('signStore'));
  y -= signHeight + 16;

  // 7. Electronic signature and blockchain proof, in a tinted box sized to its text
  const pad = 12;
  const boxInner = WIDTH - 2 * pad;
  const proof = lines(t('signature', { network: d.network }), regular, 8.5, boxInner);
  const address = d.contractAddress ? lines(t('contractAddress', { address: d.contractAddress }), regular, 8, boxInner) : [];
  const boxHeight = pad + 14 + proof.length * 12 + (address.length ? 4 + address.length * 11 : 0) + pad - 4;
  page.drawRectangle({ x: MARGIN, y: y - boxHeight, width: WIDTH, height: boxHeight, color: PRIMARY_SOFT });
  text(t('signatureTitle'), MARGIN + pad, y - pad - 9, { font: bold, size: 10, color: PRIMARY, maxWidth: boxInner });
  let by = y - pad - 14;
  for (const l of proof) {
    page.drawText(l, { x: MARGIN + pad, y: by - 10, size: 8.5, font: regular, color: INK });
    by -= 12;
  }
  if (address.length) {
    by -= 4;
    for (const l of address) {
      page.drawText(l, { x: MARGIN + pad, y: by - 9, size: 8, font: regular, color: MUTED });
      by -= 11;
    }
  }

  // 8. Footer
  const footerY = 28;
  page.drawLine({ start: { x: MARGIN, y: footerY + 12 }, end: { x: MARGIN + WIDTH, y: footerY + 12 }, thickness: 0.6, color: RULE });
  text(t('footer', { reference: d.reference }), MARGIN, footerY, { size: 8, color: MUTED, maxWidth: WIDTH - 40 });
  text('1 / 1', MARGIN + WIDTH - 40, footerY, { size: 8, color: MUTED, maxWidth: 40, align: 'right' });

  return doc.save();
}

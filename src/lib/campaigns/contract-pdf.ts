import { PDFDocument, type PDFFont, rgb, StandardFonts } from 'pdf-lib';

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
  /** BookingContract's address, when contracts are configured. */
  contractAddress: string | null;
  network: string;
  generatedOn: string;
};

type Translate = (key: string, values?: Record<string, string | number>) => string;

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 56;
const INK = rgb(0.1, 0.14, 0.13);
const MUTED = rgb(0.35, 0.4, 0.39);

/** Splits text into lines that fit `width` at `size`, on spaces (long words such as addresses are broken). */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    while (font.widthOfTextAtSize(line, size) > width) {
      let cut = line.length - 1;
      while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > width) cut--;
      lines.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The stand rental contract as a one-page PDF. Its exact bytes are hashed (SHA-256) and the hash registered on chain,
 * so the file is generated once and stored: never regenerated for an existing contract.
 */
export async function buildContractPdf(t: Translate, d: ContractPdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(t('title'));
  doc.setCreator('ThirdEye');
  const page = doc.addPage([A4.width, A4.height]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const width = A4.width - 2 * MARGIN;
  let y = A4.height - MARGIN;

  const write = (text: string, opts: { font?: PDFFont; size?: number; color?: typeof INK; gap?: number } = {}) => {
    const font = opts.font ?? regular;
    const size = opts.size ?? 11;
    for (const line of wrap(text, font, size, width)) {
      page.drawText(line, { x: MARGIN, y: y - size, size, font, color: opts.color ?? INK });
      y -= size * 1.45;
    }
    y -= opts.gap ?? 6;
  };
  const heading = (text: string) => write(text, { font: bold, size: 12, gap: 4 });

  write(t('title'), { font: bold, size: 20, gap: 4 });
  write(t('reference', { reference: d.reference }), { size: 9, color: MUTED });
  write(t('generatedOn', { date: d.generatedOn }), { size: 9, color: MUTED, gap: 16 });

  heading(t('partiesTitle'));
  write(t('brand', { brand: d.brandName, client: d.client }));
  write(t('hypermarket', { store: d.storeName, city: d.city }), { gap: 14 });

  heading(t('objectTitle'));
  write(t('object', { stand: d.standName, store: d.storeName, city: d.city, campaign: d.campaignName }), { gap: 14 });

  heading(t('periodTitle'));
  write(t('period', { from: d.from, to: d.to, days: d.days }), { gap: 14 });

  heading(t('priceTitle'));
  if (d.taxDetails) {
    write(t('priceDetails', {
      ht: d.taxDetails.ht,
      tva: d.taxDetails.tva,
      timbre: d.taxDetails.timbre,
      ttc: d.taxDetails.ttc,
    }));
    write(t('fiscalMention', { fiscalId: d.taxDetails.fiscalId }), { size: 9, color: MUTED, gap: 14 });
  } else {
    write(t('price', { price: d.price }), { gap: 14 });
  }

  heading(t('termsTitle'));
  for (const key of ['terms1', 'terms2', 'terms3']) write(`- ${t(key)}`, { gap: 2 });
  y -= 12;

  heading(t('signatureTitle'));
  write(t('signature', { network: d.network }));
  if (d.contractAddress) write(t('contractAddress', { address: d.contractAddress }), { size: 9, color: MUTED });

  return doc.save();
}

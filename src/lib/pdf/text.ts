import type { PDFFont } from 'pdf-lib';

/**
 * The standard Helvetica font only encodes WinAnsi (Latin-1 and a few extras): any other character (Arabic, emoji,
 * "ő"...) makes pdf-lib throw and the whole export fail. Keep what the font can draw, strip accents it cannot draw
 * ("ő" -> "o"), and replace the rest with "?". Full Arabic rendering needs an embedded Unicode font (fontkit).
 */
export function makeWinAnsiSafe(font: PDFFont): (raw: string) => string {
  const supported = new Set(font.getCharacterSet());
  const ok = (s: string) => [...s].every((c) => supported.has(c.codePointAt(0)!));
  return (raw: string) => {
    let out = '';
    for (const ch of raw.replace(/\s+/g, ' ')) {
      if (supported.has(ch.codePointAt(0)!)) {
        out += ch;
        continue;
      }
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      out += base && ok(base) ? base : '?';
    }
    return out;
  };
}

/** Cuts `text` with "..." so it fits in `maxWidth` points. */
export function fitText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  const ellipsis = '...';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (font.widthOfTextAtSize(text.slice(0, mid) + ellipsis, size) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + ellipsis;
}

/** Splits text into lines that fit `width` at `size`, on spaces (long words such as addresses are broken). */
export function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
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

import { getDocumentProxy } from 'unpdf';

type Item = { str: string; x: number; y: number; width: number; height: number };

/** Two pieces of text belong to the same line when their baselines are this close (pdfplumber's default tolerance). */
const LINE_TOLERANCE = 3;

/**
 * Plain text of a PDF, one line of text per line of the page, pages separated by a newline: the shape the CV rules
 * expect (they look at the first lines for the name, at labelled lines for the city...). `unpdf` runs pdf.js without a
 * worker, so it works inside a route handler (a regular pdf.js setup crashes there trying to start one).
 */
export async function pdfText(data: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(data, { verbosity: 0 }); // errors only: font warnings are noise for text
  try {
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const items: Item[] = [];
      for (const it of content.items) {
        if (!('str' in it) || !it.str) continue;
        items.push({ str: it.str, x: it.transform[4], y: it.transform[5], width: it.width, height: it.height || Math.abs(it.transform[3]) });
      }
      pages.push(toLines(items));
      page.cleanup();
    }
    return pages.join('\n').trim();
  } finally {
    await pdf.cleanup();
  }
}

/** Groups text pieces into lines (top to bottom, then left to right) and puts a space where there is a visible gap. */
function toLines(items: Item[]): string {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Item[][] = [];
  for (const it of sorted) {
    const line = lines.at(-1);
    if (line && Math.abs(line[0].y - it.y) <= LINE_TOLERANCE) line.push(it);
    else lines.push([it]);
  }
  return lines
    .map((line) => {
      line.sort((a, b) => a.x - b.x);
      let out = '';
      let end = -Infinity;
      for (const it of line) {
        // A gap wider than a fifth of the text height is a space between words, as on paper.
        const gap = it.x - end > Math.max(1, it.height * 0.2);
        if (out && gap && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' ';
        out += it.str;
        end = it.x + it.width;
      }
      return out.replace(/[ \t]+/g, ' ').trim();
    })
    .filter(Boolean)
    .join('\n');
}

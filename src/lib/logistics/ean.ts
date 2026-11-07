/**
 * A product barcode (EAN-13, or EAN-8), from what a scanner or a person typed, or null. The last digit is a check digit:
 * a misread barcode is refused instead of counting the wrong product. A 12-digit UPC-A reads as its EAN-13 (a leading 0).
 */
export function eanFrom(raw: string): string | null {
  let s = raw.replace(/[\s-]/g, '');
  if (/^\d{12}$/.test(s)) s = `0${s}`;
  if (!/^(\d{8}|\d{13})$/.test(s)) return null;
  const digits = [...s].map(Number);
  const check = digits.pop()!;
  // From the right, the digits weigh 3, 1, 3, 1...
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check ? s : null;
}

const checkDigit = (twelve: string) => (10 - ([...twelve].reverse().reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 3 : 1), 0) % 10)) % 10;

/**
 * A new EAN-13 for a brand's own product (lot 5), printed on its cartons to count them by scan. It starts with 2: the
 * range kept for in-house codes, so it never matches a product sold in shops.
 */
export function newEan(random: () => number = Math.random) {
  const twelve = `2${Array.from({ length: 11 }, () => Math.floor(random() * 10)).join('')}`;
  return `${twelve}${checkDigit(twelve)}`;
}

// EAN-13 bars: each digit is 7 modules. The first digit is not drawn, it picks which of the left digits use the G set.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const R = L.map((c) => [...c].map((b) => (b === '0' ? '1' : '0')).join(''));
const G = R.map((c) => [...c].reverse().join(''));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** The 95 modules of an EAN-13 ('1' black, '0' white), to draw it; null if it is not a valid EAN-13. */
export function eanBars(ean: string) {
  if (!/^\d{13}$/.test(ean) || eanFrom(ean) !== ean) return null;
  const d = [...ean].map(Number);
  const left = d.slice(1, 7).map((n, i) => (PARITY[d[0]][i] === 'L' ? L : G)[n]).join('');
  const right = d.slice(7).map((n) => R[n]).join('');
  return `101${left}01010${right}101`;
}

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

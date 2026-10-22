/** No 0/O or 1/I: a code read off a scratched label or typed by hand cannot be misread. 32 symbols, 6 long: ~1 billion codes. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 6;
export const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** Web Crypto (Node and browsers). 256 is a multiple of 32, so `byte % 32` has no bias. */
export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** What a person or a scanner gives us: a bare code, any case, or the passport URL printed in the QR label. */
export function codeFrom(input: string): string | null {
  const raw = input.trim();
  const fromUrl = raw.match(/\/m\/([A-Za-z0-9]+)\/?(?:[?#].*)?$/)?.[1];
  const code = (fromUrl ?? raw).toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

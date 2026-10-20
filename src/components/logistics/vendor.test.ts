import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The scanner serves zxing's reader from public/vendor on phones without a native BarcodeDetector (iPhone), see
// scanner.tsx. After upgrading barcode-detector / zxing-wasm, copy the file again into
// public/vendor/zxing-wasm-<version>/, or this test fails.
describe('vendored zxing reader', () => {
  it('matches the installed zxing-wasm', () => {
    const { version } = JSON.parse(readFileSync('node_modules/zxing-wasm/package.json', 'utf8')) as { version: string };
    const served = readFileSync(`public/vendor/zxing-wasm-${version}/zxing_reader.wasm`);
    expect(served.equals(readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm'))).toBe(true);
  });
});

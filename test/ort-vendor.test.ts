import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ORT_VERSION } from '@/lib/layouts/plan-model';

// The studio loads ONNX Runtime from public/vendor. After upgrading onnxruntime-web, copy the two files again
// into public/vendor/onnxruntime-web-<version>/ and update ORT_VERSION, or this test fails.
describe('vendored onnxruntime-web', () => {
  it('matches the installed package', () => {
    const { version } = JSON.parse(readFileSync('node_modules/onnxruntime-web/package.json', 'utf8')) as { version: string };
    expect(version).toBe(ORT_VERSION);
    for (const file of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) {
      expect(readFileSync(`public/vendor/onnxruntime-web-${version}/${file}`).equals(readFileSync(`node_modules/onnxruntime-web/dist/${file}`)), file).toBe(true);
    }
  });
});

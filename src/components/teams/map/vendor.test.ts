import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The Team map serves MapLibre's worker from public/vendor (see store-map.tsx). After upgrading maplibre-gl, copy the
// two files again into public/vendor/maplibre-gl-<version>/, or this test fails.
describe('MapLibre worker files', () => {
  it('match the installed maplibre-gl version', () => {
    const { version } = JSON.parse(readFileSync('node_modules/maplibre-gl/package.json', 'utf8')) as { version: string };
    for (const file of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) {
      const served = readFileSync(`public/vendor/maplibre-gl-${version}/${file}`);
      expect(served.equals(readFileSync(`node_modules/maplibre-gl/dist/${file}`)), file).toBe(true);
    }
  });
});

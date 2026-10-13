import { readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GUARDED } from '@/lib/http/route';
import { registry } from '@/lib/openapi/registry';

const API_DIR = join(process.cwd(), 'src', 'app', 'api');
const HTTP_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

const routeFiles = readdirSync(API_DIR, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith(`${sep}route.ts`) || f === 'route.ts')
  .map((f) => ({ file: join(API_DIR, f), url: '/api/' + f.split(sep).slice(0, -1).join('/') }));

describe('every API route is closed by default', () => {
  it('finds the route files', () => {
    expect(routeFiles.length).toBeGreaterThan(5);
  });

  it.each(routeFiles)('$url only exports handlers created with route()', async ({ file }) => {
    const mod = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
    const exports = Object.keys(mod).filter((k) => k !== 'default');
    expect(exports.length).toBeGreaterThan(0);
    for (const name of exports) {
      expect(HTTP_METHODS, `${file} exports "${name}", which is not an HTTP method`).toContain(name);
      const handler = mod[name] as Record<symbol, unknown>;
      expect(handler[GUARDED], `${name} in ${file} must be created with route({ access: ... }, handler)`).toBeTruthy();
    }
  });

  it('documents every route in the OpenAPI registry (hidden ones excepted)', async () => {
    const documented = new Set(registry.map((r) => r.path));
    for (const { file, url } of routeFiles) {
      const mod = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, Record<symbol, { hidden?: boolean }>>;
      const hidden = Object.values(mod).every((h) => h[GUARDED]?.hidden);
      const normalized = url.replace(/\[(\w+)\]/g, '[$1]');
      expect(hidden || documented.has(normalized), `${normalized} is missing from src/lib/openapi/registry.ts`).toBe(true);
    }
  });
});

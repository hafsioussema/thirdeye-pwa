import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A missing message key only shows up at runtime as a raw key on screen. This reads every Module 6 screen, finds the
// translator variables and the keys they use, and checks the French catalogue (and the English one for the screens a
// project manager can open) has them.
const ROOTS = ['src/components/engagement', 'src/app/(app)/app/engagement', 'src/app/participer', 'src/app/coupon'];
const OPERATOR_FILES = ['session-panels.tsx', 'redeem-screen.tsx', 'engagement-nav.tsx', 'ui.tsx', 'capture-app.tsx', 'offline-engagement.tsx'];

type Tree = { [k: string]: string | Tree };
const fr = JSON.parse(readFileSync('messages/fr.json', 'utf8')) as Tree;
const en = JSON.parse(readFileSync('messages/en.json', 'utf8')) as Tree;
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(f) ? [p] : []; });
const has = (tree: Tree, path: string) => path.split('.').reduce<Tree | string | undefined>((t, k) => (t && typeof t === 'object' ? t[k] : undefined), tree) !== undefined;

function keysOf(file: string): { ns: string; key: string; dynamic: boolean }[] {
  const src = readFileSync(file, 'utf8');
  const out: { ns: string; key: string; dynamic: boolean }[] = [];
  const decl = /const (\w+) = (?:await )?(?:useTranslations|getTranslations)\(\s*(?:\{[^}]*namespace:\s*)?"([\w.]+)"/g;
  const found = [...src.matchAll(decl)];
  for (const m of found) {
    const [, v, ns] = m;
    // a translator variable is used from its declaration until the same name is declared again (next component)
    const next = found.find((o) => o.index! > m.index! && o[1] === v)?.index ?? src.length;
    const scope = src.slice(m.index!, next);
    for (const k of scope.matchAll(new RegExp(`\\b${v}\\(\\s*"([\\w.]+)"`, 'g'))) out.push({ ns, key: k[1], dynamic: false });
    for (const k of scope.matchAll(new RegExp(`\\b${v}\\(\\s*\`([\\w.]+?)\\.?\\$\\{`, 'g'))) out.push({ ns, key: k[1], dynamic: true });
  }
  return out;
}

describe('Module 6 messages', () => {
  const files = ROOTS.flatMap(walk);
  it('finds the screens', () => expect(files.length).toBeGreaterThan(20));

  it.each(files)('%s only uses keys that exist in fr.json', (file) => {
    const missing = keysOf(file).filter((k) => k.key && !has(fr, `${k.ns}.${k.key}`)).map((k) => `${k.ns}.${k.key}`);
    expect(missing).toEqual([]);
  });

  it.each(files.filter((f) => OPERATOR_FILES.some((o) => f.endsWith(o))))('%s (opened by project managers) is translated in en.json', (file) => {
    const OWNER_ONLY = /^(Engagement\.session\.(access|share\.rotate|share\.confirmRotate))/;
    const missing = keysOf(file).filter((k) => k.key && !has(en, `${k.ns}.${k.key}`) && !OWNER_ONLY.test(`${k.ns}.${k.key}`)).map((k) => `${k.ns}.${k.key}`);
    expect(missing).toEqual([]);
  });
});

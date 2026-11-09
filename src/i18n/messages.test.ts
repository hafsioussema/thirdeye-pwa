import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The Project Manager area renders with messages/en.json (src/i18n/locale.ts). Any key it can reach in the
// shared namespaces must exist in English too, or the PM would see a raw key instead of text.
// Plus the brand's and the hypermarket's areas, which follow the device's language (src/i18n/locale.ts).
const SHARED = ['Common', 'Brand', 'App', 'recruitment', 'Campaigns', 'Finance', 'Twin', 'Maintenance', 'Phase2', 'Confirm'];

type Tree = { [k: string]: string | string[] | Tree };
const load = (f: string) => JSON.parse(readFileSync(`messages/${f}.json`, 'utf8')) as Tree;
const fr = load('fr');
const en = load('en');

/** path -> string, for every leaf. */
function leaves(o: Tree | string | string[], path = ''): [string, string][] {
  if (typeof o === 'string') return [[path, o]];
  if (Array.isArray(o)) return o.map((v, i) => [`${path}[${i}]`, v]);
  return Object.entries(o).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
}
// A placeholder is `{name}` or `{name, plural|select ...}`; the words of a plural branch (`{# contrats}`, `{Un contrat}`)
// are translated text, not placeholders.
const placeholders = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]))].sort();

describe('English messages (Project Manager area)', () => {
  const enLeaves = new Map(leaves(en));

  it('translates every shared key, with the same placeholders', () => {
    const shared = leaves(fr).filter(([p]) => SHARED.includes(p.split('.')[0]));
    expect(shared.length).toBeGreaterThan(50);
    const missing = shared.filter(([p]) => typeof enLeaves.get(p) !== 'string').map(([p]) => p);
    expect(missing).toEqual([]);
    const mismatched = shared.filter(([p, v]) => placeholders(v).join() !== placeholders(enLeaves.get(p)!).join()).map(([p]) => p);
    expect(mismatched).toEqual([]);
  });

  it('has no empty strings and no em or en dashes', () => {
    expect([...enLeaves].filter(([, v]) => !v.trim()).map(([p]) => p)).toEqual([]);
    expect(readFileSync('messages/en.json', 'utf8').match(/[—–]/g)).toBeNull();
  });
});

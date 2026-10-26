/**
 * Customer comments are untrusted data and may contain personal details nobody asked for. Before any comment is shown
 * to the model it loses e-mails, links, phone-like numbers, @handles and long digit runs, and is cut short.
 */
export function redactComment(s: string, max = 240): string {
  return s
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail]')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[lien]')
    .replace(/(?:\+?\d[\d\s().-]{6,}\d)/g, '[numéro]')
    .replace(/@\w{2,}/g, '[compte]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Compact JSON for a tool result: arrays are cut until it fits, and the model is told what was left out. */
export function boundJson<T extends Record<string, unknown>>(value: T, maxChars = 6000): T & { truncated?: boolean } {
  let out: Record<string, unknown> = { ...value };
  if (JSON.stringify(out).length <= maxChars) return out as T;
  out.truncated = true;
  for (let guard = 0; guard < 40 && JSON.stringify(out).length > maxChars; guard++) {
    const key = Object.keys(out).filter((k) => Array.isArray(out[k]) && (out[k] as unknown[]).length > 1).sort((a, b) => JSON.stringify(out[b]).length - JSON.stringify(out[a]).length)[0];
    if (!key) break;
    const arr = out[key] as unknown[];
    out = { ...out, [key]: arr.slice(0, Math.ceil(arr.length / 2)) };
  }
  return out as T & { truncated?: boolean };
}

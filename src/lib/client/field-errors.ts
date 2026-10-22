/**
 * Which form fields an API 400 points at. route() answers `{ message: ["name: Too small...", "location.lat: ..."] }`
 * (src/lib/http/route.ts); the first segment of each path is the field. Forms show their own translated message under
 * those fields, and a general one when nothing matches.
 */
export function fieldErrors(body: unknown): Set<string> {
  const messages = (body as { message?: unknown } | null)?.message;
  const list = Array.isArray(messages) ? messages : typeof messages === "string" ? [messages] : [];
  const fields = new Set<string>();
  for (const m of list) {
    const field = typeof m === "string" ? m.match(/^([A-Za-z]\w*)(?:[.\w]*)?:/)?.[1] : undefined;
    if (field && field !== "body") fields.add(field);
  }
  return fields;
}

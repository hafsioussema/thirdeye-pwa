// Every auth-relevant decision goes through here: who, what, outcome.
// One JSON line per event on stdout so it can be grepped/shipped as-is. Never pass passwords, tokens or hashes.
export function audit(event: string, fields: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ level: 'audit', ts: new Date().toISOString(), event, ...fields }));
}

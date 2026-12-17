/**
 * Idempotency keys for submissions. crypto.randomUUID only exists in secure
 * contexts (https, localhost); opening the dev server from a phone over the
 * LAN is not one, so fall back to getRandomValues, which is always present.
 */
export function newRequestKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * What an IPC audit line is allowed to contain.
 *
 * The audit (`handle.ts`, off by default) records every invocation so the IPC
 * layer stays traceable. That makes it the one place where a *credential* could
 * reach the archive — several channels take a token as an argument, and users
 * paste their archive into issues. Two rules keep it clean:
 *
 * - **positional**: a channel that takes a bare secret (`setGithubToken(token)`)
 *   names the positions to blank, because a bare string has no key to match on;
 * - **structural**: inside any object, a key that *looks* like a credential is
 *   replaced regardless of which channel carried it, so a nested field added
 *   later is safe by default.
 *
 * The key pattern deliberately errs toward redaction: over-blanking an audit
 * field costs a little debugging detail, while under-blanking leaks a token.
 * Everything else keeps the old treatment — long strings truncated, structure
 * preserved.
 */

/** Keys whose value is never written, at any depth. */
const SECRET_KEY = /token|secret|password|passwd|cipher|credential|authorization|api-?key/i

/** Channels whose bare-string arguments are credentials, by position. */
const SECRET_POSITIONS: Record<string, readonly number[]> = {
  'settings:setGithubToken': [0],
  'market:setToken': [0],
  // (id, value)
  'market:setCatalogToken': [1],
  // (name, value)
  'ext:mcpSecretSet': [1],
}

/** What replaces a credential. */
export const REDACTED = '‹redacted›'

/** Longest string kept as-is; the rest is elided but the length stays readable. */
const CAP = 120

const truncate = (text: string): string =>
  text.length > CAP ? `${text.slice(0, CAP)}…(+${String(text.length - CAP)})` : text

/** Recursively blank credential-looking keys and shrink long strings. */
export function redactAuditValue(value: unknown): unknown {
  if (typeof value === 'string') return truncate(value)
  if (Array.isArray(value)) return value.map(redactAuditValue)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SECRET_KEY.test(key) ? REDACTED : redactAuditValue(inner)
    }
    return out
  }
  return value
}

/** One audit line's argument list, safe to write. */
export function auditArgs(channel: string, args: readonly unknown[]): unknown[] {
  const secret = SECRET_POSITIONS[channel] ?? []
  return args.map((arg, index) => (secret.includes(index) ? REDACTED : redactAuditValue(arg)))
}

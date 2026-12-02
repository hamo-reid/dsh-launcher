/**
 * Renderer error reports: what gets logged, and how often.
 *
 * A renderer crash arrives as untrusted text over IPC, and a crashed view can
 * throw on every render — so this module owns the two things that keep the
 * report path from becoming a disk flood:
 *
 * - **normalise**: every field is bounded (4 KB) and defaults are filled in, so
 *   one malformed payload cannot write an arbitrary amount into the archive;
 * - **gate**: repeats of the same message inside a window are counted and
 *   emitted once with `repeat: N`, so a render loop writes one line, not 10 000.
 *
 * Pure (no Electron, no logger): the caller turns the result into a log line.
 */

/** Longest accepted string per field, characters. */
export const REPORT_FIELD_CAP = 4096

/** The normalised shape that reaches the log. */
export interface LoggedRendererError {
  kind: 'boundary' | 'error' | 'rejection'
  message: string
  stack?: string
  componentStack?: string
  scope?: string
}

/** Cut a value down to `REPORT_FIELD_CAP`, or `undefined` when unusable. */
function capped(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (text === '') return undefined
  return text.length > REPORT_FIELD_CAP ? `${text.slice(0, REPORT_FIELD_CAP)}…(truncated)` : text
}

const KINDS = new Set(['boundary', 'error', 'rejection'])

/** Normalise one payload. Anything unusable still produces a loggable line: a
 * report channel that silently drops its input hides the very bug it is for. */
export function normalizeReport(payload: unknown): LoggedRendererError {
  const record = (payload !== null && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
  const kind = typeof record.kind === 'string' && KINDS.has(record.kind)
    ? record.kind as LoggedRendererError['kind']
    : 'error'
  const out: LoggedRendererError = {
    kind,
    message: capped(record.message) ?? 'renderer reported an error without a message',
  }
  const stack = capped(record.stack)
  if (stack !== undefined) out.stack = stack
  const componentStack = capped(record.componentStack)
  if (componentStack !== undefined) out.componentStack = componentStack
  const scope = capped(record.scope)
  if (scope !== undefined) out.scope = scope
  return out
}

/** One report's fate: write it now (with how many were suppressed since the last
 * write), or stay quiet because the same message just went in. */
export interface GateDecision {
  log: boolean
  /** Same-message reports suppressed since the previous write. */
  repeats: number
}

/** What `createReportGate` returns. */
export interface ReportGate {
  note: (key: string, now: number) => GateDecision
  /** Live entries — for a test, and to bound memory. */
  size: () => number
}

/** Track one entry per distinct message; prune anything stale so a long session
 * with many one-off errors cannot grow it without bound. */
export function createReportGate(opts: { windowMs: number }): ReportGate {
  const entries = new Map<string, { lastLogged: number; suppressed: number }>()
  return {
    note(key, now) {
      // Prune first: cheap, and keeps the map proportional to *recent* errors.
      if (entries.size > 256) {
        for (const [k, v] of entries) if (now - v.lastLogged > opts.windowMs * 10) entries.delete(k)
      }
      const entry = entries.get(key)
      if (entry === undefined) {
        entries.set(key, { lastLogged: now, suppressed: 0 })
        return { log: true, repeats: 0 }
      }
      if (now - entry.lastLogged >= opts.windowMs) {
        const repeats = entry.suppressed
        entry.lastLogged = now
        entry.suppressed = 0
        return { log: true, repeats }
      }
      entry.suppressed += 1
      return { log: false, repeats: 0 }
    },
    size: () => entries.size,
  }
}

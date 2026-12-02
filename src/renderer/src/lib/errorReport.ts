/**
 * Turn a caught renderer error into the payload `logs:report` takes.
 *
 * Kept out of the boundary component so it can be tested without a DOM: what
 * matters is that NOTHING the renderer throws — an Error, a bare string, a
 * rejected plain object — can produce a payload the main process has to guess at.
 * The same 4 KB ceiling as `core/shared/report.ts`; the main side caps again.
 */
import type { RendererErrorReport } from '../../../shared/types.ts'

/** Longest string per field, characters. */
const CAP = 4096

const cap = (value: string | undefined): string | undefined => {
  if (value === undefined) return undefined
  const text = value.trim()
  if (text === '') return undefined
  return text.length > CAP ? `${text.slice(0, CAP)}…(truncated)` : text
}

/** A one-line message for any thrown value. */
export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message === '' ? error.name : error.message
  if (typeof error === 'string') return error
  if (error !== null && typeof error === 'object') {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message !== '') return message
  }
  return String(error)
}

/** The stack of a thrown Error-like value, when it has one. */
export function stackOf(error: unknown): string | undefined {
  if (error instanceof Error) return error.stack
  if (error !== null && typeof error === 'object') {
    const stack = (error as { stack?: unknown }).stack
    if (typeof stack === 'string' && stack !== '') return stack
  }
  return undefined
}

/** Build the report payload: bounded fields, always a message. */
export function toRendererErrorPayload(
  error: unknown,
  kind: RendererErrorReport['kind'],
  scope: string,
  componentStack?: string | null,
): RendererErrorReport {
  const payload: RendererErrorReport = {
    kind,
    message: cap(describeError(error)) ?? 'unknown renderer error',
    scope,
  }
  const stack = cap(stackOf(error))
  if (stack !== undefined) payload.stack = stack
  const component = cap(componentStack ?? undefined)
  if (component !== undefined) payload.componentStack = component
  return payload
}

/** Send one report. Fire-and-forget on purpose: the fallback UI is already on
 * screen, and a failed report must not become a second failure. */
export function reportRendererError(payload: RendererErrorReport): void {
  try {
    void window.api.logs.report(payload).catch(() => { /* nothing left to report to */ })
  } catch { /* the bridge is gone (a torn-down renderer): stay quiet */ }
}

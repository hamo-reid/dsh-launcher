import { describe, expect, it } from 'vitest'
import { REPORT_FIELD_CAP, createReportGate, normalizeReport } from './report.ts'

describe('normalizeReport', () => {
  it('keeps the fields it knows and passes them through', () => {
    const out = normalizeReport({
      kind: 'boundary', message: 'boom', stack: 'Error: boom\n  at x', componentStack: '\n  in View', scope: 'plugins',
    })
    expect(out).toEqual({
      // Values are trimmed on the way in: a stack that starts with a newline is
      // the same stack, and file hygiene beats preserving it.
      kind: 'boundary', message: 'boom', stack: 'Error: boom\n  at x', componentStack: 'in View', scope: 'plugins',
    })
  })

  it('fills in a message rather than dropping a malformed report', () => {
    // A report channel that silently drops its input hides the bug it exists for.
    const out = normalizeReport({ kind: 'nonsense' })
    expect(out.kind).toBe('error')
    expect(out.message).toBe('renderer reported an error without a message')
    expect(normalizeReport(undefined).kind).toBe('error')
    expect(normalizeReport('a string').message).toBe('renderer reported an error without a message')
  })

  it('accepts only the three known kinds', () => {
    for (const kind of ['boundary', 'error', 'rejection'] as const) {
      expect(normalizeReport({ kind, message: 'x' }).kind).toBe(kind)
    }
    expect(normalizeReport({ kind: 'trace', message: 'x' }).kind).toBe('error')
  })

  it('bounds every string so one payload cannot flood the archive', () => {
    const out = normalizeReport({ message: 'm'.repeat(REPORT_FIELD_CAP * 2), stack: 's'.repeat(REPORT_FIELD_CAP * 2) })
    expect(out.message.length).toBeLessThan(REPORT_FIELD_CAP + 32)
    expect(out.message.endsWith('…(truncated)')).toBe(true)
    expect(out.stack?.length).toBeLessThan(REPORT_FIELD_CAP + 32)
  })

  it('drops blank optional fields instead of logging empty keys', () => {
    const out = normalizeReport({ message: 'x', stack: '   ', scope: '' })
    expect(out.stack).toBeUndefined()
    expect(out.scope).toBeUndefined()
  })
})

describe('report gate', () => {
  it('writes the first report and stays quiet inside the window', () => {
    const gate = createReportGate({ windowMs: 5000 })
    expect(gate.note('boom', 1000)).toEqual({ log: true, repeats: 0 })
    expect(gate.note('boom', 1500)).toEqual({ log: false, repeats: 0 })
    expect(gate.note('boom', 2000)).toEqual({ log: false, repeats: 0 })
    expect(gate.size()).toBe(1)
  })

  it('writes again after the window, carrying the suppressed count', () => {
    const gate = createReportGate({ windowMs: 5000 })
    gate.note('boom', 0)
    gate.note('boom', 100)
    gate.note('boom', 200)
    expect(gate.note('boom', 5000)).toEqual({ log: true, repeats: 2 })
    // The counter resets with the write, so the next window reports its own.
    gate.note('boom', 5100)
    expect(gate.note('boom', 10000)).toEqual({ log: true, repeats: 1 })
  })

  it('tracks distinct messages separately', () => {
    const gate = createReportGate({ windowMs: 5000 })
    expect(gate.note('a', 0).log).toBe(true)
    expect(gate.note('b', 1).log).toBe(true)
    expect(gate.note('a', 2).log).toBe(false)
    expect(gate.size()).toBe(2)
  })

  it('prunes stale entries so a long session cannot grow without bound', () => {
    const gate = createReportGate({ windowMs: 1000 })
    for (let i = 0; i < 300; i += 1) gate.note(`m${String(i)}`, i)
    // A much later report prunes everything whose last write is far behind.
    gate.note('later', 100000)
    expect(gate.size()).toBeLessThan(300)
  })
})

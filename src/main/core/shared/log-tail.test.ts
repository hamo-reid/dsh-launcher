import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseProblems, recentProblems } from './log-tail.ts'

let dirs: string[] = []
function mk(): string {
  const d = mkdtempSync(join(tmpdir(), 'pm-log-tail-'))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
  dirs = []
})

/** One line the logger would have written. */
const line = (level: string, message: string, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ level, message, timestamp: '2026-12-02T10:00:00.000', ...extra })

describe('parseProblems', () => {
  it('keeps only warn and error, in order, capped at the limit', () => {
    const out = parseProblems([
      line('info', 'starting'),
      line('warn', 'first warning'),
      line('debug', 'noise'),
      line('error', 'a failure', { domain: 'renderer' }),
      line('warn', 'second warning'),
    ], 2)
    expect(out.map(p => p.message)).toEqual(['a failure', 'second warning'])
    expect(out[0].domain).toBe('renderer')
    expect(out[0].level).toBe('error')
  })

  it('skips malformed and partial lines instead of failing the read', () => {
    // A live sink can be read mid-write; one bad line must not hide the rest.
    const out = parseProblems(['{"level":"error","message":"cut', 'not json', '', line('error', 'real')], 5)
    expect(out.map(p => p.message)).toEqual(['real'])
  })

  it('carries the merged repeat count when a line has one', () => {
    const out = parseProblems([line('error', 'loop', { repeat: 9 })], 5)
    expect(out[0].repeat).toBe(9)
  })

  it('drops a line with no message', () => {
    expect(parseProblems([JSON.stringify({ level: 'error', message: '' })], 5)).toEqual([])
  })
})

describe('recentProblems', () => {
  const now = new Date('2026-12-02T18:00:00')

  it('returns [] for an unconfigured or missing directory', () => {
    expect(recentProblems('', 5, now)).toEqual([])
    expect(recentProblems(join(tmpdir(), 'pm-no-such-log-dir'), 5, now)).toEqual([])
  })

  it('reads today segments oldest-first, so the newest line wins', () => {
    const d = mk()
    // The sink rotates the live file to `.1`: base name is the newest.
    writeFileSync(join(d, 'main-2026-12-02.1.log'), line('error', 'older failure') + '\n')
    writeFileSync(join(d, 'main-2026-12-02.log'), line('error', 'newer failure') + '\n')
    const out = recentProblems(d, 1, now)
    expect(out.map(p => p.message)).toEqual(['newer failure'])
  })

  it('ignores other days entirely', () => {
    const d = mk()
    writeFileSync(join(d, 'main-2026-12-01.log'), line('error', 'yesterday') + '\n')
    writeFileSync(join(d, 'main-2026-12-02.log'), line('warn', 'today') + '\n')
    expect(recentProblems(d, 5, now).map(p => p.message)).toEqual(['today'])
  })

  it('tolerates a tail that starts mid-line', () => {
    const d = mk()
    // One huge line before the targets forces the byte-window to start inside it.
    writeFileSync(join(d, 'main-2026-12-02.log'), JSON.stringify({ level: 'info', message: 'x'.repeat(300 * 1024) }) + '\n' + line('error', 'after the big one') + '\n')
    expect(recentProblems(d, 5, now).map(p => p.message)).toEqual(['after the big one'])
  })
})

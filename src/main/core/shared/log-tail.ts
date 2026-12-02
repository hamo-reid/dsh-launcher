/**
 * The tail of today's archive, reduced to the lines a person can act on.
 *
 * Reading a whole day (up to ten megabytes of JSON) to answer "what just went
 * wrong" would be a needless read on a click, so only the last chunk of each of
 * today's files is parsed, and only `warn` / `error` lines survive. Everything
 * here tolerates a half-written line: the sink is live while this runs.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { LogProblem } from '../../../shared/types.ts'

/** How much of a file's tail is examined, bytes. */
const TAIL_BYTES = 256 * 1024

/** Local `YYYY-MM-DD`, the way the rotating sink names a day. */
function dayStamp(now: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Keep the last `limit` warn/error lines out of JSON lines. Malformed or
 * incomplete lines are skipped rather than failing the whole read. */
export function parseProblems(lines: readonly string[], limit: number): LogProblem[] {
  const out: LogProblem[] = []
  for (const line of lines) {
    const text = line.trim()
    if (text === '' || !text.startsWith('{')) continue
    let record: Record<string, unknown>
    try {
      record = JSON.parse(text) as Record<string, unknown>
    } catch {
      continue
    }
    const level = record.level
    if (level !== 'warn' && level !== 'error') continue
    const message = typeof record.message === 'string' ? record.message : ''
    if (message === '') continue
    out.push({
      time: typeof record.timestamp === 'string' ? record.timestamp : '',
      level,
      ...(typeof record.domain === 'string' && record.domain !== '' ? { domain: record.domain } : {}),
      message,
      ...(typeof record.repeat === 'number' ? { repeat: record.repeat } : {}),
    })
  }
  return out.slice(-limit)
}

/** Today's log segments, oldest first. The sink rotates the live file to `.1`,
 * `.2`, … so the base name is the NEWEST and sorts last. */
function todaySegments(dir: string, now: Date): string[] {
  const prefix = `main-${dayStamp(now)}`
  let names: string[] = []
  try {
    names = readdirSync(dir)
  } catch {
    return []
  }
  return names
    .filter(name => name.startsWith(prefix) && name.endsWith('.log'))
    .sort()
    .map(name => join(dir, name))
}

/** The last `limit` warn/error lines written today. `[]` when nothing is there
 * yet (a fresh install) — a missing directory is not an error. */
export function recentProblems(dir: string, limit: number, now: Date = new Date()): LogProblem[] {
  if (dir === '' || limit <= 0) return []
  const lines: string[] = []
  for (const file of todaySegments(dir, now)) {
    let buffer: Buffer
    try {
      buffer = readFileSync(file)
    } catch {
      continue
    }
    let text = buffer.length > TAIL_BYTES
      ? buffer.subarray(buffer.length - TAIL_BYTES).toString('utf8')
      : buffer.toString('utf8')
    // A tail always starts mid-line: drop that fragment.
    if (buffer.length > TAIL_BYTES) {
      const newline = text.indexOf('\n')
      text = newline < 0 ? '' : text.slice(newline + 1)
    }
    lines.push(...text.split(/\r?\n/))
  }
  return parseProblems(lines, limit)
}

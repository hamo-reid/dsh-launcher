/**
 * Event-loop stall watchdog (`{domain:"perf"}`).
 *
 * The main process shares one thread with every IPC handler, the tray menu and
 * the window events, so a long synchronous task (a deep disk walk, a big
 * directory copy) leaves no trace in the logs but is very visible to the person
 * waiting on the window. This measures the gap directly: a `setInterval` that
 * records how late it actually ran.
 *
 * Numbers first, by design — it costs two `Date.now()` per tick, it logs only
 * when a tick is late, and it turns "the window felt stuck" into a `lagMs`
 * figure a fix can be measured against.
 *
 * The caller decides whether to run it (dev builds, or `DSH_PERF_WATCH=1` in a
 * packaged one). This module never imports `electron`, so it stays testable.
 */
import { child } from './logger.ts'

const plog = child('perf')

/** How often the watchdog expects to run, ms. */
const TICK_MS = 50
/** A lag above this is reported, ms. Above one frame (~16 ms) is ordinary
 * jitter; a few hundred ms is what a person reads as a freeze. */
const STALL_MS = 200
/** Ticks ignored right after start: startup work is expected to be slow. */
const WARMUP_TICKS = 3

export interface PerfWatchOptions {
  /** Expected tick interval, ms. */
  tickMs?: number
  /** Report a lag above this, ms. */
  stallMs?: number
  /** Ticks to discard before reporting, so startup is not a false positive. */
  warmupTicks?: number
  /** Where a detected stall goes. Tests inject theirs. */
  onStall?: (stallMs: number) => void
  /** Clock the watchdog measures with; `Date.now` in production, a controlled
   * counter in tests (so a simulated stall needs no fake-clock gymnastics). */
  now?: () => number
}

/** Start the watchdog; returns the stop function (call it on quit). A disabled
 * watch still returns one, so call sites stay uniform. */
export function startPerfWatch(enabled: boolean, opts: PerfWatchOptions = {}): () => void {
  if (!enabled) return () => {}

  const tickMs = opts.tickMs ?? TICK_MS
  const stallMs = opts.stallMs ?? STALL_MS
  const warmupTicks = opts.warmupTicks ?? WARMUP_TICKS
  const onStall = opts.onStall
    ?? ((lag: number): void => { plog.warn('event loop blocked', { lagMs: lag }) })
  const now = opts.now ?? ((): number => Date.now())

  // Expected time of the NEXT tick. A late entry means the loop was busy.
  let expected = now() + tickMs
  let warmup = 0
  const timer = setInterval(() => {
    const at = now()
    const lag = at - expected
    expected = at + tickMs
    if (warmup < warmupTicks) {
      warmup += 1
      return
    }
    if (lag > stallMs) onStall(lag)
  }, tickMs)

  return () => { clearInterval(timer) }
}

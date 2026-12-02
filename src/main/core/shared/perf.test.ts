import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startPerfWatch } from './perf.ts'

/** Drive the watchdog with an explicit clock: advancing the timers and the clock
 * by the same amount is an on-time tick; moving only the clock is a stall. */
function bench(overrides: { tickMs: number; stallMs: number; warmupTicks?: number }): {
  onStall: ReturnType<typeof vi.fn>
  tick: (advanceMs?: number) => void
  stop: () => void
} {
  let clock = 0
  const onStall = vi.fn()
  const stop = startPerfWatch(true, {
    ...overrides,
    // The production default (3) would swallow the first two ticks of every case
    // here; the warmup rule gets its own test below.
    warmupTicks: overrides.warmupTicks ?? 0,
    onStall,
    now: () => clock,
  })
  const tick = (advanceMs = overrides.tickMs): void => {
    clock += advanceMs
    vi.advanceTimersByTime(overrides.tickMs)
  }
  return { onStall, tick, stop }
}

describe('perf watch', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('is inert when disabled, and still returns a stop function', () => {
    const onStall = vi.fn()
    const stop = startPerfWatch(false, { onStall })
    vi.advanceTimersByTime(2000)
    expect(onStall).not.toHaveBeenCalled()
    expect(() => stop()).not.toThrow()
  })

  it('says nothing while every tick arrives on time', () => {
    const b = bench({ tickMs: 50, stallMs: 200 })
    for (let i = 0; i < 20; i++) b.tick()
    expect(b.onStall).not.toHaveBeenCalled()
    b.stop()
  })

  it('reports how late a blocked tick actually ran', () => {
    const b = bench({ tickMs: 50, stallMs: 200 })
    b.tick()
    expect(b.onStall).not.toHaveBeenCalled()

    // The loop is busy: 500 ms of wall clock pass before the tick runs.
    b.tick(500)
    expect(b.onStall).toHaveBeenCalledTimes(1)
    expect(b.onStall.mock.calls[0][0]).toBeGreaterThanOrEqual(450)
    b.stop()
  })

  it('discards the warmup ticks, then reports', () => {
    const b = bench({ tickMs: 10, stallMs: 5, warmupTicks: 2 })
    b.tick(1000) // discarded
    b.tick(1000) // discarded
    expect(b.onStall).not.toHaveBeenCalled()
    b.tick(1000) // reported
    expect(b.onStall).toHaveBeenCalledTimes(1)
    b.stop()
  })

  it('stops reporting after the stop function runs', () => {
    const b = bench({ tickMs: 10, stallMs: 1 })
    b.tick(1000)
    const seen = b.onStall.mock.calls.length
    expect(seen).toBeGreaterThan(0)
    b.stop()
    b.tick(5000)
    expect(b.onStall).toHaveBeenCalledTimes(seen)
  })
})

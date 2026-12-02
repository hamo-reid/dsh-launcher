import { describe, expect, it } from 'vitest'
import { PACKAGED_FLOOR, rendererEchoFloor, shouldEchoRendererConsole } from './log-echo.ts'

describe('renderer console echo', () => {
  it('keeps the full stream in a dev build', () => {
    const floor = rendererEchoFloor(false, undefined)
    expect(floor).toBe(0)
    for (const level of ['verbose', 'debug', 'info', 'warning', 'error']) {
      expect(shouldEchoRendererConsole(level, floor)).toBe(true)
    }
  })

  it('keeps only warnings and errors in a packaged build', () => {
    const floor = rendererEchoFloor(true, undefined)
    expect(floor).toBe(PACKAGED_FLOOR)
    expect(shouldEchoRendererConsole('verbose', floor)).toBe(false)
    expect(shouldEchoRendererConsole('debug', floor)).toBe(false)
    expect(shouldEchoRendererConsole('info', floor)).toBe(false)
    expect(shouldEchoRendererConsole('warning', floor)).toBe(true)
    expect(shouldEchoRendererConsole('error', floor)).toBe(true)
  })

  it('lets DSH_LOG_RENDERER=debug restore the full stream when packaged', () => {
    const floor = rendererEchoFloor(true, 'debug')
    expect(floor).toBe(0)
    expect(shouldEchoRendererConsole('debug', floor)).toBe(true)
  })

  it('treats an unknown level as info', () => {
    expect(shouldEchoRendererConsole('something-new', 0)).toBe(true)
    expect(shouldEchoRendererConsole('something-new', PACKAGED_FLOOR)).toBe(false)
  })
})

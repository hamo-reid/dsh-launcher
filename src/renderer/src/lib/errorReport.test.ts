import { describe, expect, it } from 'vitest'
import { describeError, stackOf, toRendererErrorPayload } from './errorReport.ts'

describe('error report payload', () => {
  it('takes the message and stack from an Error', () => {
    const error = new Error('boom')
    const payload = toRendererErrorPayload(error, 'boundary', 'plugins', '\n  in View')
    expect(payload.kind).toBe('boundary')
    expect(payload.message).toBe('boom')
    expect(payload.stack).toContain('Error: boom')
    expect(payload.componentStack).toBe('in View')
    expect(payload.scope).toBe('plugins')
  })

  it('produces a message for anything thrown', () => {
    expect(describeError('plain string')).toBe('plain string')
    expect(describeError({ message: 'object message' })).toBe('object message')
    expect(describeError(undefined)).toBe('undefined')
    expect(toRendererErrorPayload({ message: 'x' }, 'rejection', 'window').message).toBe('x')
  })

  it('omits blank fields instead of logging empty keys', () => {
    const payload = toRendererErrorPayload('no stack here', 'error', 'app', '   ')
    expect(payload.stack).toBeUndefined()
    expect(payload.componentStack).toBeUndefined()
  })

  it('bounds long values so one error cannot bloat the payload', () => {
    const payload = toRendererErrorPayload('m'.repeat(9000), 'error', 'app')
    expect(payload.message.length).toBeLessThan(4200)
    expect(payload.message.endsWith('…(truncated)')).toBe(true)
  })

  it('reads the stack only when the thrown value really has one', () => {
    expect(stackOf('nope')).toBeUndefined()
    expect(stackOf({ stack: 'fake stack' })).toBe('fake stack')
  })
})

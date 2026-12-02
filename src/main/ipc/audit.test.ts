import { describe, expect, it } from 'vitest'
import { REDACTED, auditArgs, redactAuditValue } from './audit.ts'

describe('audit redaction', () => {
  it('blanks a bare credential by channel position', () => {
    expect(auditArgs('settings:setGithubToken', ['ghp_secretvalue'])).toEqual([REDACTED])
    expect(auditArgs('market:setToken', ['npm_secret'])).toEqual([REDACTED])
    // (id, value) and (name, value) keep the identifier, blank the secret.
    expect(auditArgs('market:setCatalogToken', ['catalog-a', 'tok'])).toEqual(['catalog-a', REDACTED])
    expect(auditArgs('ext:mcpSecretSet', ['API_KEY', 'tok'])).toEqual(['API_KEY', REDACTED])
  })

  it('blanks a credential nested in an object, whatever the channel', () => {
    expect(auditArgs('settings:saveRegistry', [{
      label: 'mirror', url: 'https://npm.example', scopes: ['@co'], token: 'npm_abc',
    }])).toEqual([{
      label: 'mirror', url: 'https://npm.example', scopes: ['@co'], token: REDACTED,
    }])
    // A catalog carries the credential under the same key.
    expect(auditArgs('market:saveCatalog', [{ id: 'a', name: 'A', url: 'u', token: 'x' }]))
      .toEqual([{ id: 'a', name: 'A', url: 'u', token: REDACTED }])
  })

  it('matches the key patterns a real call site uses', () => {
    for (const key of ['token', 'githubToken', 'registryToken', 'secret', 'mcpSecret', 'password', 'apiKey', 'api-key', 'authorization', 'secretCipher']) {
      expect(redactAuditValue({ [key]: 'value' })).toEqual({ [key]: REDACTED })
    }
  })

  it('keeps ordinary arguments, shrinking only long strings', () => {
    expect(auditArgs('dsh:rename', ['id', 'name'])).toEqual(['id', 'name'])
    const long = 'C:/'.padEnd(400, 'x')
    const [kept] = auditArgs('profile:reveal', [long]) as [string]
    expect(kept.startsWith('C:/')).toBe(true)
    expect(kept).toContain('…(+280)')
  })

  it('redacts at depth, including arrays of objects', () => {
    expect(redactAuditValue({ list: [{ token: 'a', keep: 'b' }] })).toEqual({ list: [{ token: REDACTED, keep: 'b' }] })
  })
})

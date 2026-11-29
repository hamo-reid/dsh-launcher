/**
 * The BOM-tolerant JSON readers: one leading U+FEFF is dropped, everything else
 * parses exactly as `JSON.parse` would.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseJsonText, readJsonFile, stripBom } from './json-file.ts'

const BOM = '\ufeff'

describe('stripBom', () => {
  it('drops one leading mark', () => {
    expect(stripBom(`${BOM}{}`)).toBe('{}')
  })

  it('leaves text without a mark alone', () => {
    expect(stripBom('{}')).toBe('{}')
    expect(stripBom('')).toBe('')
  })

  it('keeps a mark that is part of the document', () => {
    expect(stripBom(`{"a":"x${BOM}y"}`)).toBe(`{"a":"x${BOM}y"}`)
    expect(stripBom(` ${BOM}{}`)).toBe(` ${BOM}{}`)
  })
})

describe('parseJsonText', () => {
  it('parses a document that opens with a mark', () => {
    expect(parseJsonText(`${BOM}{"name":"p"}`)).toEqual({ name: 'p' })
  })

  it('parses the same document without one', () => {
    expect(parseJsonText('{"name":"p"}')).toEqual({ name: 'p' })
  })

  it('keeps a mark inside a string value', () => {
    expect(parseJsonText(`{"label":"a${BOM}b"}`)).toEqual({ label: `a${BOM}b` })
  })

  it('still rejects a malformed document', () => {
    expect(() => parseJsonText(`${BOM}{`)).toThrow(SyntaxError)
    expect(() => parseJsonText('{')).toThrow(SyntaxError)
  })

  it('rejects a file that is nothing but a mark', () => {
    expect(() => parseJsonText(BOM)).toThrow(SyntaxError)
  })
})

describe('readJsonFile', () => {
  let root: string
  const file = (name: string): string => join(root, name)

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'pm-json-file-'))
  })

  afterAll(() => rmSync(root, { recursive: true, force: true }))

  it('reads a BOM-prefixed file', () => {
    writeFileSync(file('bom.json'), `${BOM}{\r\n  "name": "hamo-use"\r\n}\r\n`)
    expect(readJsonFile(file('bom.json'))).toEqual({ name: 'hamo-use' })
    expect(readJsonFile<{ name: string }>(file('bom.json')).name).toBe('hamo-use')
  })

  it('reads a plain file', () => {
    writeFileSync(file('plain.json'), '{"name":"p"}')
    expect(readJsonFile(file('plain.json'))).toEqual({ name: 'p' })
  })

  it('propagates a missing file', () => {
    expect(() => readJsonFile(file('absent.json'))).toThrow(/ENOENT/)
  })
})

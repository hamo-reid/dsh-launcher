/**
 * Reading JSON the launcher did not necessarily write itself.
 *
 * A UTF-8 byte-order mark (`EF BB BF`, U+FEFF) is legal in a UTF-8 file but not
 * in JSON: `JSON.parse('\ufeff{}')` throws `Unexpected token '\ufeff'`. Windows
 * tooling emits one by default — PowerShell 5.1's `Out-File` and `>` — and a
 * profile manifest, a settings export or a profile export may have been written
 * that way, so a strict parse turns an otherwise valid file into a startup error.
 *
 * Tolerating the mark is not leniency about malformed JSON: exactly one leading
 * U+FEFF is dropped, and a mark that is part of a value is untouched.
 */
import { readFileSync } from 'node:fs'

/** Drop one leading U+FEFF. A mark anywhere else is data and stays. */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

/** `JSON.parse` for text that may open with a BOM. Throws exactly where
 * `JSON.parse` would — a genuinely broken document is still an error. */
export function parseJsonText<T = unknown>(text: string): T {
  return JSON.parse(stripBom(text)) as T
}

/** Read one UTF-8 JSON file, tolerating a leading BOM. */
export function readJsonFile<T = unknown>(path: string): T {
  return parseJsonText<T>(readFileSync(path, 'utf8'))
}

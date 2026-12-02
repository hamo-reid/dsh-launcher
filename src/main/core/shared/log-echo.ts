/**
 * Which renderer console lines get echoed into the main archive.
 *
 * The FILE sink runs at `debug`, so echoing every renderer line turned a chatty
 * view into megabytes of JSON. The echo is a breadcrumb for a bug report, not a
 * mirror of DevTools, so a packaged build keeps only the levels worth reading
 * later. The rule lives here rather than inline in `main/index.ts` because that
 * file is pure wiring (no tests): this way the packaged behaviour is pinned.
 */

/** Severity rank of Electron's `console-message` levels. */
const RANK: Record<string, number> = { verbose: 1, debug: 1, info: 2, warning: 3, error: 4 }

/** Rank assumed for a level Electron adds later: treat it as `info`. */
const INFO = 2

/** Floor applied to a packaged build: warnings and errors. */
export const PACKAGED_FLOOR = 3

/**
 * The lowest rank still echoed.
 * @param packaged - `app.isPackaged`.
 * @param rendererLevel - `DSH_LOG_RENDERER`; `'debug'` restores the full stream.
 */
export function rendererEchoFloor(packaged: boolean, rendererLevel: string | undefined): number {
  if (!packaged) return 0
  return rendererLevel === 'debug' ? 0 : PACKAGED_FLOOR
}

/** Whether one `console-message` level clears the floor. */
export function shouldEchoRendererConsole(level: string, floor: number): boolean {
  return (RANK[level] ?? INFO) >= floor
}

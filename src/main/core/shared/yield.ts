/**
 * Cooperative yield for long walks.
 *
 * A deep disk walk shares one thread with every IPC handler, the tray menu and
 * the window events, so a synchronous sweep of a 39k-entry home withholds the
 * loop for seconds (the measurement behind `DEADLINE_MS` in
 * `core/dsh/home-usage.ts`). A `setImmediate` between slices hands the loop
 * back: the window keeps painting and a second request is not stuck behind the
 * scan. One yield costs a macrotask, which is why callers slice by a few hundred
 * entries rather than per entry.
 */
export const yieldToLoop = (): Promise<void> => new Promise(resolve => { setImmediate(resolve) })

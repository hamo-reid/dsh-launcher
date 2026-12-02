/** IPC for the log system (`logs:*`) — reveal the log directory in the OS
 * file explorer, and take a renderer crash report. */

import { shell } from 'electron'
import { handle } from '../handle.ts'
import { logsDirectory, logSinkError, child } from '../../core/shared/logger.ts'
import { createReportGate, normalizeReport } from '../../core/shared/report.ts'
import { recentProblems } from '../../core/shared/log-tail.ts'
import type { IpcResult, LogProblem } from '../../../shared/types.ts'

/** Domain-tagged logger for renderer-sourced reports (`{domain:"renderer"}`). */
const rlog = child('renderer')

/** One write per distinct message per window; repeats ride along as `repeat`.
 * A crashed view can throw on every render, and this is the only thing between
 * that and an archive full of the same line. */
const reportGate = createReportGate({ windowMs: 5000 })

export function registerLogsIpc(): void {
  handle('logs:reveal', async (): Promise<IpcResult<boolean>> => {
    try {
      const dir = logsDirectory()
      if (dir === '') return { ok: false, code: 'logs.notInitialized', error: 'logs dir not initialized' }
      const error = await shell.openPath(dir)
      return error === '' ? { ok: true, value: true } : { ok: false, code: 'shell.openPath', params: { detail: error }, error }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      return { ok: false, code: 'internal', params: { detail }, error: detail }
    }
  })

  // The last few warn/error lines, for the Settings page. Capped here as well as
  // in the UI: the channel is public to the renderer, so it cannot ask for more.
  handle('logs:recent', (_event, limit: unknown): IpcResult<LogProblem[]> => {
    // An unusable sink is NOT "no problems": say so, or a silent empty list reads
    // as "everything is fine" while nothing has been recorded at all.
    const sinkError = logSinkError()
    if (sinkError !== null) return { ok: false, code: 'logs.sinkUnavailable', params: { detail: sinkError }, error: sinkError }
    const dir = logsDirectory()
    if (dir === '') return { ok: false, code: 'logs.notInitialized', error: 'logs dir not initialized' }
    const cap = typeof limit === 'number' && Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 20) : 5
    return { ok: true, value: recentProblems(dir, cap, new Date()) }
  })

  // A renderer-side crash. Never throws back at the renderer: the fallback UI is
  // already on screen, and a failed report must not turn into a second failure.
  handle('logs:report', (_event, payload: unknown): IpcResult<boolean> => {
    const report = normalizeReport(payload)
    const decision = reportGate.note(`${report.kind}\u0000${report.message}`, Date.now())
    if (decision.log) {
      rlog.error(`renderer ${report.kind}: ${report.message}`, {
        ...(report.scope !== undefined ? { scope: report.scope } : {}),
        ...(report.stack !== undefined ? { stack: report.stack } : {}),
        ...(report.componentStack !== undefined ? { componentStack: report.componentStack } : {}),
        ...(decision.repeats > 0 ? { repeat: decision.repeats } : {}),
      })
    }
    return { ok: true, value: decision.log }
  })
}

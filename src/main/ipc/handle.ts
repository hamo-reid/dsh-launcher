import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { IpcResult } from '../../shared/types.ts'
import { failFromError } from '../core/shared/errors.ts'
import { child } from '../core/shared/logger.ts'
import { auditArgs } from './audit.ts'

/** Domain-tagged audit logger for the IPC boundary (`{domain:"ipc"}`). */
const ipclog = child('ipc')

/** Whether every request invocation is logged (Debug). On with `DSH_IPC_AUDIT=1`
 * or any pinned sink at `debug` — the kind of high-frequency trace that should
 * be opt-in, not on by default. */
function ipcAuditInvoke(): boolean {
  if (process.env.DSH_IPC_AUDIT === '1') return true
  return [process.env.DSH_LOG_CONSOLE_LEVEL, process.env.DSH_LOG_LEVEL, process.env.DSH_LOG_FILE_LEVEL]
    .some(level => level === 'debug')
}

/** Register an `ipcMain.handle` whose body runs without try/catch. Any thrown
 * error is normalized into a `failFromError` envelope — so handlers stay lean and
 * a missed catch can't leak an uncaught exception across the IPC boundary. The
 * wrapper also audits the boundary: every invocation (when `DSH_IPC_AUDIT` /
 * debug is on) and every non-ok return is logged under the `ipc` domain, making
 * the IPC layer fully traceable without scattering `logger` calls in handlers. */
export function handle<TArgs extends unknown[], T>(
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: TArgs) => IpcResult<T> | Promise<IpcResult<T>>,
): void {
  ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<IpcResult<T>> => {
    if (ipcAuditInvoke()) ipclog.debug(`ipc invoke: ${channel}`, { args: auditArgs(channel, args) })
    try {
      const result = await (fn as (e: IpcMainInvokeEvent, ...a: unknown[]) => IpcResult<T> | Promise<IpcResult<T>>)(
        event, ...args,
      )
      // A deliberate business failure returned without a throw — record at debug
      // so failures are auditable without warning-spamming everyday denials.
      if (result !== undefined && result !== null && !result.ok) {
        ipclog.debug(`ipc fail: ${channel}`, { code: result.code })
      }
      return result
    } catch (error) {
      // An unexpected throw is a BUG, not a business failure: the renderer only
      // ever sees the envelope, so the archive is the only place the cause can
      // survive. (Handlers return `fail(...)` for the expected refusals.)
      ipclog.error(`ipc threw: ${channel}`, error)
      return failFromError(error)
    }
  })
}
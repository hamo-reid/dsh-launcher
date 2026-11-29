/** IPC for DSH data export / import / cross-version migration (`data:*`).
 * Thin wrapper over `core/home-data`: pick a file with the native dialog, then
 * archive / restore / mirror the dsh's migratable home data + profiles. */

import { dialog } from 'electron'
import { handle } from '../handle.ts'
import AdmZip from 'adm-zip'
import { contextForEntry, dshEntryById, type DshContext } from '../../core/profile/appState.ts'
import { exportDshData, importDshData, mirrorDshData } from '../../core/profile/home-data.ts'
import { fail, failFromError, E } from '../../core/shared/errors.ts'
import { parseJsonText } from '../../core/shared/json-file.ts'
import { dialogFilter, dialogTitle } from '../../core/shared/dialog-text.ts'
import type { DshDataImportResult, DshDataManifest, DshEntry, IpcResult } from '../../../shared/types.ts'

/** The archive the last `data:inspectImport` dialog actually returned. `data:import`
 * only accepts THIS path — a main-process-issued token — so a compromised
 * renderer cannot force-import an arbitrary (attacker-controlled) archive into a
 * dsh home. Replaced on each pick, cleared on cancel and consumed by an import. */
let inspectedImportFile: string | null = null

/** The registered entry + its context for `id`, or `undefined`. */
function entryFor(id: string): { entry: DshEntry; ctx: DshContext } | undefined {
  const entry = dshEntryById(id)
  if (entry === undefined) return undefined
  return { entry, ctx: contextForEntry(entry) }
}

export function registerHomeDataIpc(): void {
  // Export a dsh's migratable data to a user-chosen zip. `''` when cancelled.
  handle('data:export', async (_event, id: string): Promise<IpcResult<string>> => {
    try {
      const s = entryFor(id)
      if (s === undefined) return fail(E.dshNotFound)
      const picked = await dialog.showSaveDialog({
        title: dialogTitle('exportDshData'),
        defaultPath: `dsh-data-${s.entry.name}.zip`,
        filters: [dialogFilter('exportDshData', ['zip'])],
      })
      if (picked.canceled || picked.filePath === '') return { ok: true, value: '' }
      exportDshData(s.ctx, picked.filePath)
      return { ok: true, value: picked.filePath }
    } catch (error) {
      return failFromError(error)
    }
  })

  // Let the user pick an archive and read its manifest (for the cross-version
  // gate before import). `file` is `''` when cancelled.
  handle('data:inspectImport', async (): Promise<IpcResult<{ file: string; manifest: DshDataManifest | null }>> => {
    try {
      const picked = await dialog.showOpenDialog({
        title: dialogTitle('importDshData'),
        properties: ['openFile'],
        filters: [dialogFilter('importDshData', ['zip'])],
      })
      if (picked.canceled || picked.filePaths.length === 0) {
        inspectedImportFile = null
        return { ok: true, value: { file: '', manifest: null } }
      }
      const file = picked.filePaths[0]
      inspectedImportFile = file
      let manifest: DshDataManifest | null = null
      const entry = new AdmZip(file).getEntry('data-manifest.json')
      if (entry !== undefined && entry !== null) {
        try { manifest = parseJsonText<DshDataManifest>(entry.getData().toString('utf8')) } catch { /* unreadable */ }
      }
      return { ok: true, value: { file, manifest } }
    } catch (error) {
      return failFromError(error)
    }
  })

  // Import an archive into a dsh's home. Cross-major requires `forceDsh`.
  handle('data:import', (_event, id: string, file: string, forceDsh?: boolean): IpcResult<DshDataImportResult> => {
    try {
      const s = entryFor(id)
      if (s === undefined) return fail(E.dshNotFound)
      // Only the archive the native dialog just returned may be imported; the
      // token is one-shot, so a later direct call can't reuse or forge a path.
      if (inspectedImportFile === null || file !== inspectedImportFile) return fail(E.dataNotSelected)
      inspectedImportFile = null
      return { ok: true, value: importDshData(s.ctx, file, { forceDsh }) }
    } catch (error) {
      return failFromError(error)
    }
  })

  // Directly mirror one dsh's data into another dsh's home (no zip). The UI
  // gates the cross-major confirmation against both versions beforehand.
  handle('data:mirror', (_event, sourceId: string, targetId: string): IpcResult<DshDataImportResult> => {
    try {
      const src = entryFor(sourceId)
      const tgt = entryFor(targetId)
      if (src === undefined || tgt === undefined) return fail(E.dshNotFound)
      return { ok: true, value: mirrorDshData(src.ctx, tgt.ctx) }
    } catch (error) {
      return failFromError(error)
    }
  })
}
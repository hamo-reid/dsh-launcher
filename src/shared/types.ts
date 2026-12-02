/**
 * Shared types across the main-process service, preload/IPC boundary, and the
 * renderer — the single source of truth for cross-process shapes.
 *
 * Main/core re-exports these (see `src/main/core/types.ts` and the domain
 * modules) so existing import paths stay valid; renderer and preload should
 * import directly from here.
 */

import type { PresetModel, PresetRowKind, PresetRowState } from './preset.ts'

export type { PresetModel, PresetRowKind, PresetRowState }

// ── patch / profile layering ────────────────────────────────────────────────

/** One plugin row visible in the UI: a `- id: ...` entry in a cordis patch layer. */
export interface PluginRow {
  /** Row id (the `- id:` value). */
  id: string
  /** Whether this layer row is disabled. */
  disabled: boolean
}

/** One patch row classified for the layer stack: its block's shape. */
export interface ClassifiedRow {
  id: string
  /** Package name the row mounts, when the block declares one. */
  name?: string
  disabled: boolean
  hasConfig: boolean
  hasInsert: boolean
}

/** One patch file inside a composed layer. A bundle may declare several. */
export interface ProfileLayerFile {
  /** The file's path inside its bundle, present only when that bundle declares
   * MORE than one patch file — a single-file layer needs no qualifier, and
   * leaving it off keeps its label and keys exactly as they were. */
  file?: string
  rows: ClassifiedRow[]
}

/** A layer within the composed profile stack (application order). */
export interface ProfileLayer {
  /** Where this layer comes from. */
  source: 'bundle' | 'profile' | 'home'
  /** Bundle package name when `source === 'bundle'`. */
  bundle?: string
  /** Profile name when `source === 'profile'`. */
  label?: string
  /**
   * The layer's patch files, in application order: one per declared file for a
   * bundle, exactly one for the profile's own and for the home layer.
   *
   * The unit is the BUNDLE, not the file, for two reasons. It is dsh's own unit
   * — `profile.layers` is one entry per bundle package carrying a `patchPaths`
   * list, and only the row-provenance comments of `--dump-config` go finer. And
   * the bundle is what a person can act on: enable, disable and remove all
   * happen on `dsh.profile.bundles`. Once 0.2.0-rc.1's web-app bundle declared
   * five patch files, a file-per-layer list showed one bundle as five layers
   * with the same name — five cards nobody could tell apart or act on
   * separately.
   */
  files: ProfileLayerFile[]
}

/** One layer of a profile's composed stack, for insert-conflict reporting. */
export interface InsertConflictLayer {
  source: 'bundle' | 'profile' | 'home' | 'patch'
  /** Bundle package name (`source === 'bundle'`). */
  bundle?: string
  /** Profile name (`source === 'profile'`) or overlay filename (`source === 'patch'`). */
  label?: string
  /** The bundle-relative patch file that inserted the id. Set when its bundle
   * declares several files, which is exactly when the bundle name alone cannot
   * say which file to fix. */
  file?: string
}

/** A loader entry id inserted by more than one layer of a profile's composed
 * patch stack. The host applies each layer's inserts in order and hard-fails on
 * a repeated entry id (`duplicate loader entry id`), so this profile cannot boot. */
export interface InsertConflict {
  id: string
  /** Every layer that inserts this id, in application order. */
  layers: InsertConflictLayer[]
}

/** A raw, user-editable file of a profile (source mode). */
export type ProfileFileKind = 'manifest' | 'patch'

/** Pre-launch composition check for one profile. */
export interface ProfileValidation {
  /** True when nothing blocks a boot. */
  ok: boolean
  /** `package.json` parse/shape error, when malformed (a profile that does not
   * exist at all lands here — an absent manifest is never "clean"). */
  manifestError?: string
  /** The first `cordis.patch.yml` parse/shape error — the one to show inline. */
  patchError?: string
  /** Every patch file a boot reads that does not parse, prefixed with the bundle
   * that ships it. One broken bundle file is one line here; a check that stops at
   * the first would make repairing a profile a guessing game. */
  patchErrors?: string[]
  /** Entry ids inserted by more than one layer (boot-blocking). */
  conflicts: InsertConflict[]
  /** Listed bundles whose patch cannot be resolved (missing install). */
  missingBundles: string[]
  /** Installed bundles not activated as a layer. */
  unclaimedBundles: string[]
}

/** Input for creating/updating a row in the profile layer's patch. */
export interface RowCreateInput {
  id: string
  disabled?: boolean
  config?: string
  insert?: string[]
}

/** The user patch-file lifecycle a profile manifest declares
 * (`dsh.profile.patchReload`): `live` watches and hot-reloads the patch file,
 * `startup` reads it once at boot. */
export type ProfilePatchReload = 'live' | 'startup'

/** One point where a plugin is in use: a profile under some dsh. */
export interface PluginUsagePoint {
  dsh: string
  /** The dsh entry id, so a caller can ask the run registry whether THIS profile
   * has a live process — the dsh NAME is a label, not an identity. */
  dshId: string
  dshVersion?: string
  profile: string
  /** The resolved version of this plugin actually installed in the profile's
   * `node_modules` (read from its `package.json`). Absent when the profile has
   * not been installed yet, or the plugin isn't resolved into its node_modules. */
  version?: string
  /** The profile's raw dependency spec, when it declares one. */
  spec?: string
  /** The profile declares or holds a reference that no longer resolves: a
   * `link:` to a vanished source dir, a `file:` into a deleted archive, or a
   * dangling entry in its node_modules. A usage point that is broken still has to
   * be shown — it is the one state that needs a person to do something. */
  broken?: boolean
}

/** A profile that currently has a live dsh process. */
export interface RunningProfileRef {
  dsh: string
  /** The dsh entry id, so a caller can address the run rather than only show it. */
  dshId: string
  profile: string
}

/** Why a plugin write stopped before touching anything.
 *
 * `replaces-dev-link` — the profile is on a dev link and the write would replace
 * it; `force` answers that. `profiles-running` — a profile the write would affect
 * has a live dsh process; stop it, or answer `acknowledgeRunning` to go on. */
export type PluginWriteConfirm = 'replaces-dev-link' | 'profiles-running'

/** The refusal fields a plugin write may carry. Present only when the write
 * stopped for a question and NOTHING was written; the payload also carries its
 * empty result arrays, so a caller never has to tell "refused" from "nothing
 * affected". */
export interface PluginWritePending {
  needsConfirm?: PluginWriteConfirm
  /** Set for `profiles-running`: which live profiles the write would affect. */
  profiles?: RunningProfileRef[]
}

/** What a guarded patch-layer write answers with. `written: false` means the
 * write stopped for a question and nothing changed. */
export interface LayerWrite extends PluginWritePending {
  written: boolean
}

/** What the caller has already accepted, so a write stops offering.
 *
 * Every flag answers a refusal the same call returned earlier — nothing here
 * pre-empts a check. That ordering is the point: the main process decides, the
 * person is told, and only then does the retry carry the answer. */
export interface PluginWriteConsent {
  /** The user saw the running-profile warning and chose to continue. */
  acknowledgeRunning?: boolean
}

/** How an archived plugin version got into the store. `dsh` = shipped with the
 * harness (never archived); `store` = archived but its origin predates source
 * tracking (unresolved). The git forges are kept apart rather than folded into
 * `github` so the UI can say where a version really came from. */
export type PluginSource =
  | 'github' | 'gitlab' | 'gitea' | 'gitee' | 'npm' | 'local' | 'dsh' | 'store'

/** The origin dimension, distinct from the kind/role dimension: how a plugin
 * entered the store. `unknown` = archived before origin tracking existed. */
export type PluginOrigin = 'npm' | 'github' | 'gitlab' | 'gitea' | 'gitee' | 'local' | 'unknown'

/** What role a plugin currently plays for profiles.
 * - `template`   — a dsh-shipped bundle (used but never in the store)
 * - `bundle`     — activated as a `dsh.profile.bundles` layer somewhere
 * - `dependency` — used (installed into a profile) but not a bundle layer
 * - `store-only` — archived in the store but used by no profile */
export type PluginKind = 'template' | 'bundle' | 'dependency' | 'store-only'

/** The management/source axis, orthogonal to `PluginKind` (role): how a plugin
 * is sourced for the profiles that use it.
 * - `store`      — archived in the launcher plugin store (manageable)
 * - `official`   — shipped by the dsh install (resolved from its install anchor)
 * - `sub-bundle` — child package of an aggregate bundle (reserved; not yet detected)
 * - `local-link` — profile dependency is a link:/file: outside the store
 * - `external`   — resolved from node_modules but not launcher-managed */
export type PluginProvenance = 'store' | 'official' | 'sub-bundle' | 'local-link' | 'external'

/** Per-plugin update check result. npm-backed plugins compare against the
 * registry's `latest` dist-tag; github-only / local origins have no reliable
 * version source and are reported as `manual`. */
export interface PluginUpdateInfo {
  name: string
  origin: PluginOrigin
  /** Versions resolved in profiles (unique, non-empty). */
  applied: string[]
  /** Versions archived in the store (unique). */
  archived: string[]
  /** Latest installable version (npm `latest`), when known. */
  latest?: string
  /** True when `latest` is newer than every applied/archived version. */
  updateAvailable: boolean
  /** True when the origin cannot be auto-checked (github / local). */
  manual: boolean
}

/** Outcome of applying one plugin version update to a profile. */
export interface PluginApplyResult {
  name: string
  version: string
  ok: boolean
  text: string
}

/** Outcome of applying a plugin version to one profile. */
export interface PluginApplyTarget {
  /** The dsh id the profile belongs to. */
  dsh: string
  profile: string
  ok: boolean
  text: string
}

/** Result of a one-plugin update across profiles. */
export interface PluginUpdateResult {
  /** True when the version had to be archived into the store first. */
  downloaded: boolean
  results: PluginApplyTarget[]
  /** Older versions dropped from the store when the caller asked not to keep them. */
  removed?: string[]
}

/** Result of garbage-collecting a plugin's unused archived versions. */
export interface PluginCleanupResult {
  removed: string[]
}

/** Result of migrating a deprecated plugin to its replacement. */
export interface PluginMigrationResult {
  /** The package name the profiles were migrated to. */
  target: string
  /** Profiles that received the replacement. */
  installed: number
  /** Profiles the deprecated plugin was detached from. */
  detached: number
}

/** One plugin's catalog-derived annotations (category + deprecation). */
export interface MarketAnnotation {
  category: string
  /** Catalog entry name (the repo package name), for display. */
  name?: string
  deprecated?: boolean
  replacement?: string
}

/** Catalog annotations keyed by npm name (falling back to the catalog name),
 * for decorating the installed-plugin overview with category / deprecation. */
export interface MarketAnnotations {
  categories: Record<string, Record<string, string>>
  plugins: Record<string, MarketAnnotation>
}

/** Lifecycle state of a download task. */
export type DownloadStatus = 'running' | 'done' | 'failed' | 'cancelled'

/** What kind of install a download session represents. */
export type DownloadKind = 'plugin' | 'dsh'

/** Per-step state of a task that has visible multi-stage progress (dsh install). */
type DownloadStepStatus = 'running' | 'ok' | 'error'

/** One progress step of a multi-stage task (e.g. dsh install: version→install→register). */
export interface DownloadStep {
  /** Step key — maps to a localized label (`dsh.official.step.<key>` for dsh). */
  key: string
  status: DownloadStepStatus
  detail?: string
  /** Optional short tag, e.g. the resolved version number. */
  meta?: string
}

/** One download task (plugin or dsh), visible to the renderer's global download panel. */
export interface DownloadSessionInfo {
  id: string
  kind: DownloadKind
  /** Display/install name (package name, or dsh install name). */
  name: string
  /** The pnpm source spec (`name@ver`, `github:owner/repo`, `file:…`) — plugin only. */
  source: string
  /** Secondary line: plugin = the source spec; dsh = target version / description. */
  detail?: string
  status: DownloadStatus
  /** One-line failure/cancel summary, safe to render in a row: the cause, not the
   * log (see `download.cause.*`). The raw output lives in `log`. */
  message?: string
  /** Live progress steps (dsh only; plugins run as a single front-and-back step). */
  steps?: DownloadStep[]
  /** What went wrong, classified — present only for a failed session. */
  failure?: DownloadFailure
  /** The COMPLETE pnpm output of the attempt, verbatim (ANSI stripped). Absent
   * while running and on success. Kept whole so the detail view can answer "why"
   * instead of quoting whichever four lines happened to be last. */
  log?: string
  /** The exact command that was run, for copying into a shell. */
  command?: string
  /** When the session started (ISO) and how long the attempt took, in ms. */
  startedAt?: string
  durMs?: number
}

/** A classified failure. `kind` and `advice` are keys the renderer localizes;
 * `evidence` is the verbatim pnpm lines the verdict was read from. */
export interface DownloadFailure {
  kind: string
  /** i18n key for the headline (`download.cause.*`). */
  headlineKey: string
  /** Interpolation for the headline, when it names the offending thing. */
  params?: Record<string, string>
  /** Concrete next steps, most-likely-fix first (`download.advice.*`). */
  advice: string[]
  /** Verbatim lines from the log that led to this verdict. */
  evidence: string[]
  /** pnpm's own error identifier, when it printed one (`ERR_PNPM_*`). */
  code?: string
}

/** One row of the installed-plugin overview. */
export interface InstalledOverviewRow {
  name: string
  versions: string[]
  usage: PluginUsagePoint[]
  inStore: boolean
  /** Distinct origins of the archived versions (GitHub / npm / local folder),
   * plus `dsh` when it is a built-in template. Empty when nothing resolved. */
  sources: PluginSource[]
  /** The origin dimension derived from the archived versions. */
  origin?: PluginOrigin
  /** The role this plugin currently plays for profiles. */
  kind?: PluginKind
  /** Every distinct management source observed across usage points + the store,
   * ordered most-manageable first (see `primary` = `provenances[0]`). */
  provenances?: PluginProvenance[]
  /** True for a dsh-bundled template (used by a profile but not in the store):
   * shown as built-in, not a manageable plugin. */
  builtin?: boolean
  /** Real on-disk bytes of this plugin's own files (inode-dedup across its archive
   * versions / profile copy). Absent when nothing resolved on disk. */
  sizeBytes?: number
  /** Which identity the profiles are bound to for this name. `mixed` means they
   * disagree - some run a dev link, others the archived version. Mirrors
   * `store/binding.ts`; the union is repeated here because shared types cannot
   * import from the main process. */
  binding?: 'dev' | 'store' | 'external' | 'missing' | 'mixed'
  /** The label of the configured registry the archived version came from. Absent
   * when it came from the public registry (or before the origin was recorded).
   * Shown wherever "which source" is the question: with several registries
   * configured, an update that starts failing is usually about the registry, and
   * "npm" says nothing. */
  registry?: string
}

/** Where a profile bundle layer's version comes from — decides whether it can be
 * re-versioned from the launcher. */
export type ProfileBundleSource = 'dsh' | 'store' | 'npm' | 'local'

/** One bundle layer's version provenance, for the "replace version" UI. */
export interface ProfileBundleInfo {
  /** The profile manifest's dependency spec, when it declares one. */
  spec?: string
  /** Version resolved in the profile's `node_modules`, when installed. */
  version?: string
  /** `dsh`   = in-box, follows the dsh install (read-only);
   *  `store` = archived in the launcher plugin store;
   *  `npm`   = a plain npm version spec;
   *  `local` = a `link:`/`file:` target outside the store (read-only).
   * Only `store`/`npm` layers can be re-versioned. */
  source: ProfileBundleSource
}

/** How a dev plugin is attached to a profile. `link` = live junction to the
 * source dir (edits picked up, no copy); `copy` = snapshot into the store and
 * real-install a fixed version. */
export type DevLinkMode = 'link' | 'copy'

/** Where a dev-plugin build script runs: the package itself, or its workspace
 * root (a monorepo often puts the aggregate `build` on the root). */
export type DevBuildScope = 'package' | 'workspace'

/** A remembered dev build target. */
export interface DevBuildTarget {
  script: string
  scope: DevBuildScope
}

/** The scripts available to a dev plugin, per scope. */
export interface DevScriptOptions {
  package: string[]
  workspace: string[]
}

/** A local development plugin: a package dir the launcher links (never copies)
 * into profiles, managed separately from the plugin store. */
export interface DevPlugin {
  /** `package.json` name — also the profile dependency key. */
  name: string
  /** Package dir, the `link:` target. */
  dir: string
  /** Nearest pnpm workspace root (walked up for `pnpm-workspace.yaml`). */
  workspaceRoot?: string
  /** Version at registration (display only). */
  version?: string
  /** Whether it declares `dsh.bundle.patch` (so it joins the bundle layer). */
  bundle: boolean
  /** Remembered build target (which script, and where). */
  build?: DevBuildTarget
  /** Peer names currently satisfied by a launcher-installed shim junction. */
  shims?: string[]
  addedAt: string
}

/** Which root satisfied a dev-plugin reference, for the diagnosis UI. */
export type DevResolveRoot = 'monorepo' | 'host' | 'profile' | 'host-fallback' | 'home'

/** Whether a resolved entry is usable. `dangling` = the directory entry exists (a
 * symlink/junction) but its target is gone: every `existsSync` check reads it as
 * missing, while replacing it needs to know it is there. */
export type DevResolveState = 'ok' | 'dangling'

/** One `id → package` binding harvested from a patch layer. */
interface ModuleBinding {
  id: string
  name: string
  /** The layer that declared it (a bundle package name, 'profile' or 'home'). */
  source: string
}

/** The id → package map a diagnosis resolved against, and what fed it. */
export interface ModuleIndexInfo {
  /** In composition order; an id is bound by the FIRST layer that names it. */
  bindings: ModuleBinding[]
  /** An id claimed with different names by more than one layer — the host's hard
   * `duplicate loader entry id` failure, named here instead of at boot. */
  conflicts: { id: string; names: string[]; sources: string[] }[]
  /** Layers that contributed rows, in composition order. */
  layers: { source: string; rows: number }[]
  /** The profile the index was built for; absent = host layers only. */
  profile?: string
}

/** One row of a dev bundle's patch, resolved to its on-disk package dir. */
export interface DevPatchRow {
  id: string
  /** The package the row loads: its own `name:`, else the id's host binding. */
  name: string
  /** Whether `name` was written in the row or looked up in the index. */
  nameFrom: 'row' | 'index'
  /** The package part, when `name` is a subpath import (`pkg/sub`). */
  pkg?: string
  /** Resolved package dir when the resolution chain finds it. */
  dir?: string
  /** Which root satisfied it (`monorepo` = the dev package's own tree). */
  root?: DevResolveRoot
  /** `dangling` when the entry exists but its link target is gone. */
  state?: DevResolveState
  /** The link's (broken) target, when `state` is `dangling`. */
  link?: string
  /** The layer that supplied an index name (bundle package / 'profile' / 'home'). */
  from?: string
  /** Where a PROFILE-scoped resolution found it, when that differs from `dir`. */
  profileDir?: string
  /** The patch file the row came from. A bundle may declare several. */
  file: string
}

/** One peer the dev package needs, with its resolution result. */
export interface DevPeer {
  name: string
  /** The package part, when `name` is a subpath import. */
  pkg?: string
  dir?: string
  root?: DevResolveRoot
  state?: DevResolveState
  /** The link's (broken) target, when `state` is `dangling`. */
  link?: string
}

/** Provenance of one report: which chain it ran against, and when. Shown with
 * the verdicts so a cached one is never mistaken for a fresh one elsewhere. */
export interface DevDiagnosisMeta {
  dshId: string
  dshName: string
  dshVersion: string
  profile?: string
  /** ISO timestamp of when this report was computed. */
  at: string
}

/** Target of a dev-plugin diagnosis: the chain to resolve against. `profile`
 * adds that profile's composition and `node_modules`; without it only the
 * non-profile host layers are consulted. */
export interface DevDiagnoseOptions {
  dshId?: string
  profile?: string
  /** Bypass the caches (the dialog's 「重新诊断」). */
  refresh?: boolean
}

/** Resolution diagnosis for one dev plugin. */
export interface DevDiagnosis {
  /** The package's `exports`/`main` target is missing → needs a build. */
  entryMissing: boolean
  entry?: string
  /** The first declared patch file (the bundle's identity for caching). */
  patch?: string
  /** Every declared patch file, when the bundle declares more than one. */
  patches?: string[]
  /** Patch rows (the modules dsh actually loads), each resolved or not. */
  patchRows: DevPatchRow[]
  missingPatchRows: string[]
  /** Peers, each resolved or not. */
  peers: DevPeer[]
  missingPeers: string[]
  /** Peers currently satisfied by a launcher-installed shim junction. */
  shimmed: string[]
  /** The id → package map this diagnosis resolved against. */
  index: ModuleIndexInfo
  /** Ids the dev patch addresses that no layer names. */
  unknownIds: string[]
  meta: DevDiagnosisMeta
}

/** Result of a dev-package command (build / install): pnpm's output plus the
 * exact invocation, so the UI can show it and the user can reproduce it. */
export interface DevRunResult {
  ok: boolean
  text: string
  command: string
  cwd: string
}

/** Result of archiving a dev package into the store ("graduating" it). */
export interface DevSnapshotResult extends DevRunResult {
  /** The archived version, once it landed. */
  version?: string
  /** An archive of the same version was replaced rather than kept. */
  replaced?: boolean
  /** Profiles switched from a `link:` to the archived copy. */
  installed?: { profile: string; text: string }[]
  /** The dev repo's own dependencies must be installed before it can be packed. */
  needsInstall?: boolean
  /** Non-blocking notes (e.g. peers the host provides and the archive omits). */
  warnings?: string[]
}

/** What `profile:load` returns for one profile. */
export interface ProfileDetail {
  /** Ordered `dsh.profile.bundles` layer list. */
  bundles: string[]
  /** Profile manifest `dependencies` (package names). */
  dependencies: string[]
  /** Manifest `dependencies` with their version/source specs, for editing. */
  dependencySpecs: Record<string, string>
  /** Per-bundle version provenance, keyed by bundle name. */
  bundleInfo: Record<string, ProfileBundleInfo>
  /** Manifest display name (`name`), falling back to the profile name. */
  displayName: string
  /** Manifest `dsh.profile.patchReload`, defaulting to `live`. */
  patchReload: ProfilePatchReload
  /** The profile's own user-patch rows (from its `cordis.patch.yml`). */
  rows: PluginRow[]
  /** The profile's `cordis.patch.yml` content (view-only). */
  patchText: string
}

/** Uniform IPC result envelope. The failure side carries a stable error `code`
 * (mapped to localized text in the renderer via `t('errors.<code>')`) plus the
 * raw `error` string as a fallback/detail. */
export type IpcResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; params?: Record<string, string> | string[]; error: string; conflicts?: InsertConflict[] }

/** Launch mode for a profile runtime: embedded console (`app`) or a visible OS
 * terminal window (`shell`). Both are owned/tracked by the main process. */
export type RunMode = 'app' | 'shell'

/** Per-profile launch parameters, persisted as defaults and overridable per run.
 * All fields optional; the main process normalizes/validates them. */
export interface LaunchOptions {
  /** Extra argv appended AFTER `--profile <name>` — passed through to the booted
   * app (e.g. `--resume abc`). Launcher flags (`--profile`/`--patch`/…) rejected. */
  args?: string[]
  /** Repeatable `--patch <file>` overlays applied after the profile's own layers. */
  patches?: string[]
  /** Extra child environment variables. Reserved keys are rejected. */
  env?: Record<string, string>
  /** Convenience web server port; compiled to `--port <n>` in the pass-through
   * args (web profiles only). `0` lets the OS pick a free port. */
  port?: number
}

/** Serializable snapshot of one profile runtime. Logs are NOT included (they can
 * be large) — fetch them on demand with `run.logs(id)`. */
export interface RunInfo {
  /** Stable run id (`<profile>#<seq>`); survives renderer reloads. */
  id: string
  /** The dsh install that owns this run — runs may span several dsh. */
  dshId: string
  dshName: string
  profile: string
  mode: RunMode
  /** Epoch ms the run started — drives the elapsed-time display. */
  startedAt: number
  /** Joined launch argv, for diagnostics. */
  command: string
  status: 'running' | 'exited'
  /** Exit code / signal, present once `status === 'exited'`. */
  code?: number | null
  signal?: NodeJS.Signals | null
}

/** Saved per-profile run defaults: the mode to launch with plus its launch
 * parameters. Stored under `<dshId>::<profile>` in app settings. */
export interface RunDefaults {
  mode: RunMode
  options: LaunchOptions
}

/** Streamed status of a profile runtime (main → renderer via `run:event`). Every
 * event carries the run `id` so the renderer can demultiplex concurrent runs. */
export type RunEvent =
  | { type: 'started'; run: RunInfo }
  | { type: 'output'; id: string; line: string }
  | { type: 'exited'; run: RunInfo }

// ── dsh installs ────────────────────────────────────────────────────────────

/** One registered/detected dsh install. */
export interface DshEntry {
  id: string
  name: string
  execPath: string
  version: string
  /** This dsh's own data home (profiles live under `<home>/profiles`). */
  home: string
  /** Effective (resolved) profiles directory, computed at read time: always
   * `<home>/profiles`. */
  profileDir?: string
  /** A legacy profiles-dir override still persisted in settings. Ignored for
   * every operation (profiles always live at `<home>/profiles`); present only so
   * the DSH page can point the user at data that predates the fix. */
  legacyProfilesDir?: string
  /** Persisted app-managed marker (set on official install; the read side merges
   * it with a path-derived check so a clobbered marker still leaves an app
   * install deletable). System/globally-installed dsh are never managed. */
  managed?: boolean
  /** The version-repo root this install landed in (official installs only).
   * Lets delete/cleanup anchor to the actual install dir even when the current
   * `dshVersionDir` setting has since changed. Absent on legacy entries. */
  versionDir?: string
  /** User-friendly base launch command (e.g. `pnpm dsh`), derived at read time. */
  launch?: string
  /** Directory holding this dsh's executable (derived, for reveal-in-explorer). */
  dir?: string
}

// ── dsh home disk usage ─────────────────────────────────────────────────────

/**
 * What a top-level entry of a dsh home is, for labelling a usage row.
 *
 * This is a LABEL, never a filter: a dsh owns its home and its layout changes
 * between dsh versions (`attachments` / `cache` / `plugin-data` did not always
 * exist), so anything the launcher does not know is reported as `unknown`
 * rather than hidden. A row the page never shows is a size the user cannot
 * account for.
 */
export type HomeEntryRole =
  | 'profiles' | 'sessions' | 'attachments' | 'storages' | 'skills' | 'cache'
  | 'logs' | 'plugin-data' | 'agent-presets' | 'deps' | 'config' | 'unknown'

/** One top-level entry of a dsh home, measured. */
export interface HomeEntryUsage {
  /** The entry's own name (the directory / file the home actually holds). */
  name: string
  kind: 'dir' | 'file'
  role: HomeEntryRole
  /**
   * Sum of every file's reported length. Over-counts: pnpm hard-links one body
   * into the store, the dsh install and every profile, and each link reports
   * the full size.
   */
  apparentBytes: number
  /**
   * Bytes whose EVERY hard link lives inside this home — what deleting the home
   * actually frees. The honest headline number.
   */
  reclaimableBytes: number
  /** Bytes that also have links outside this home (plugin store, dsh install,
   * another home). Deleting this home does not necessarily free them. */
  sharedBytes: number
  /** Files counted (hard links inside this home included). */
  files: number
  /**
   * Bytes that live under a `node_modules` directory inside this entry. Only
   * meaningful for `profiles`, where those bodies are hard links into the
   * launcher's plugin store: their real cost is the store's, not the home's.
   */
  nodeModulesBytes?: number
}

/**
 * One managed home and the dsh that share it — identity only, no measurement.
 *
 * The page asks for these first, then measures one home at a time, so a scan of
 * several homes reports progress instead of freezing on a single call.
 */
export interface DshHomeTarget {
  /** The `DSH_HOME` (absolute). */
  home: string
  /** Ids of the registered MANAGED dsh that share this home. */
  dshIds: string[]
}

/** Disk usage of one dsh home (`DSH_HOME`) — never of the dsh install itself. */
export interface DshHomeUsage {
  /** The `DSH_HOME` measured (absolute). */
  home: string
  /** Ids of the registered MANAGED dsh that share this home. */
  dshIds: string[]
  /** False when the home directory is absent (normal before the first run). */
  exists: boolean
  apparentBytes: number
  reclaimableBytes: number
  sharedBytes: number
  files: number
  /** Entries whose `readdir`/`stat` failed (permissions, locks) — not counted. */
  errors: number
  /** True when the walk stopped at the entry/deadline budget: the numbers only
   * cover what was visited, and the page must say so. */
  truncated: boolean
  /** ISO timestamp of the scan. */
  scannedAt: string
  durationMs: number
  /** Top-level entries, largest first. */
  entries: HomeEntryUsage[]
}

/**
 * One level of a dsh home, for the structure browser.
 *
 * One level at a time: a home is deep, and measuring the whole tree to paint a
 * collapsed one would cost more than the folder actually opened. Same
 * read-only contract and the same three numbers as {@link DshHomeUsage}.
 */
export interface HomeBrowseResult {
  /** The home root this level belongs to (absolute). */
  home: string
  /** The listed directory, relative to the home, `/`-separated ('' = the root). */
  relPath: string
  /** The listed directory (absolute). */
  path: string
  exists: boolean
  apparentBytes: number
  reclaimableBytes: number
  sharedBytes: number
  files: number
  /** Children whose `readdir`/`stat` failed — not counted. */
  errors: number
  /** Children measured but NOT returned, because of the row limit. Reported so
   * a truncated list never reads as a complete one. */
  omitted: number
  /** True when the scan budget stopped the walk: the numbers cover part of it. */
  truncated: boolean
  scannedAt: string
  durationMs: number
  /** Children, largest first. */
  entries: HomeEntryUsage[]
}

// ── launcher data root ───────────────────────────────────────────────────────

/** A launcher-owned directory that a data-root change relocates. Profiles are
 * deliberately absent: they stay at `<home>/profiles` and are never derived
 * from the data root (see `docs/specs/profile.md` P5). */
export type DataRootItemKey = 'plugins' | 'skillLibrary' | 'dshVersions'

/** The live state the settings page renders. */
export interface DataRootState {
  /** The configured root, or `''` when unset — the field renders empty rather
   * than adopting (and thereby persisting) the effective default. */
  configured: string
  /** The effective root: the configured one, else the Electron `userData` dir. */
  effective: string
  /** The three directories the root derives, whether or not it is set. */
  derived: { plugins: string; skillLibrary: string; dshVersions: string }
  /** Single-dir settings still on disk but no longer consulted because a root
   * is configured. Lets the page point at data left in the old location. */
  legacy: { key: 'pluginDir' | 'dshVersionDir'; path: string }[]
}

/** What relocating one item would cost, for the confirmation dialog. */
export interface DataRootPlanItem {
  key: DataRootItemKey
  from: string
  to: string
  /** The source is missing — there is nothing to move. */
  absent: boolean
  /** Top-level entries under `from` (0 when absent). */
  entries: number
  /** The destination already holds data; it is renamed aside before the copy. */
  occupied: boolean
}

/** The dry run the user confirms. A non-empty `blockers` means "not now". */
export interface DataRootPlan {
  target: string
  items: DataRootPlanItem[]
  blockers: string[]
}

export type DataRootMoveStatus = 'moved' | 'already-there' | 'absent' | 'failed'

/** The outcome of relocating one item. Items are independent: one failure does
 * not stop the others, but it does stop the settings from being switched. */
export interface DataRootMoveResult {
  key: DataRootItemKey
  status: DataRootMoveStatus
  from: string
  to: string
  /** The destination renamed aside to make room, when one was. */
  archived?: string
  /** Why it failed (only on a `failed` status). */
  detail?: string
}

export interface DataRootApplyResult {
  /** The root in effect after the call — the new one, or the old one on failure. */
  effective: string
  /** Whether the settings were switched. False when any requested item failed,
   * which is what keeps a half-migrated root from ever being pointed at. */
  applied: boolean
  moved: DataRootMoveResult[]
  /** Keys that failed; the settings deliberately stayed on the old root. */
  failed: DataRootItemKey[]
}

// ── health check (disk ↔ app sync) ───────────────────────────────────────────

/** What a health check flagged on the disk vs. the app's recorded state. */
type HealthIssueKind =
  /** A registered dsh's executable no longer exists on disk. */
  | 'dsh-exec'
  /** The dsh executable exists but its launch entry is unresolvable (incomplete install). */
  | 'dsh-broken'
  /** No plugin store location is configured. */
  | 'store-unconfigured'
  /** The plugin store dir is configured but does not exist on disk. */
  | 'store-missing'
  /** A catalogued store plugin's node_modules dir is missing on disk. */
  | 'plugin-missing'

/** One flagged discrepancy, surfaced by `settings:checkHealth`. */
export interface HealthIssue {
  kind: HealthIssueKind
  /** Dsh name / plugin name / 'plugin store'. */
  label: string
  path?: string
  missing: boolean
}

// ── node runtime detection ───────────────────────────────────────────────────

/** Which node the launcher will run dsh with, + the versions it detected. */
export interface NodeEnvironment {
  /** The app's bundled Node version (process.versions.node). */
  bundled: string
  /** A system `node` on PATH, if any. */
  system: { installed: boolean; version: string }
  /** The user's explicit choice (`'system'` = use system node when usable). */
  preference: 'system' | 'bundled'
  /** The node actually used to run dsh (after fallback if the choice is unusable). */
  prefer: 'system' | 'bundled'
}

// ── launcher self-update (GitHub releases) ───────────────────────────────────

/** One launcher GitHub release (normalised; leading `v` stripped). */
export interface AppRelease {
  /** Tag without the leading `v` (e.g. `0.2.0-beta2`). */
  tag: string
  /** Alias of `tag` kept explicit for display. */
  version: string
  /** The release page URL to open when a newer one exists. */
  url: string
  /** ISO publish timestamp, when the API provides one. */
  publishedAt?: string
}

/** Result of `app:checkUpdate`: the installed version and a newer release, if any. */
export interface AppUpdateInfo {
  current: string
  /** The highest newer release, or `null` when already up to date. */
  latest: AppRelease | null
}

// ── GitHub API authentication (update detection) ─────────────────────────────

/** Where the effective GitHub token comes from. */
export type GithubTokenSource = 'settings' | 'env' | 'none'
/** How a saved token is protected at rest. `none` = no token saved yet. */
export type GithubEncryption = 'safe' | 'plaintext' | 'none'

/** GitHub API authentication status. Unauthenticated `api.github.com` allows
 * 60 requests/hour per IP; a token raises that to 5000. */
export interface GithubAuthState {
  /** True when a token (from settings or the environment) is in effect. */
  authenticated: boolean
  /** Where the effective token came from. */
  source: GithubTokenSource
  /** How the saved token is protected at rest. */
  encryption: GithubEncryption
  /** True when the most recent GitHub API call was rejected by the rate limiter. */
  rateLimited: boolean
}

/** Result of probing `api.github.com/rate_limit` with the current token. */
export interface GithubRateLimit {
  /** False when the request itself failed (offline / invalid token). */
  ok: boolean
  /** The authenticated login, when the token is valid. */
  login?: string
  /** Requests allowed per hour for the current auth mode. */
  limit: number
  /** Requests left in the current window. */
  remaining: number
  /** ISO timestamp when the window resets. */
  resetAt?: string
}

/** One configured npm registry, as the renderer sees it: the credential is
 * reduced to whether it exists and how it is protected. There is no single
 * "the" registry — a machine may point at several — so this is the list the
 * settings editor and the download page both render. */
export interface RegistryEntryView {
  id: string
  label: string
  url: string
  /** The package scopes this registry owns. Empty = it owns nothing and takes
   * part in no lookup. */
  scopes: string[]
  /** Mirror mode: this registry proxies npm and answers for every package no
   * scope claims. */
  catchAll?: boolean
  /** True when a token is saved for this entry. The value never crosses. */
  hasToken: boolean
  /** How that token is protected at rest. */
  encryption: 'none' | 'safe' | 'plaintext'
}

/** Which registry a lookup should ask.
 *
 * - `auto` — the routing: the scope decides, which is what installs use.
 * - `public` — the public catalogue, asserted.
 * - `reg:<id>` — one configured registry, asserted by the download page.
 *
 * Assertions are not derived from settings on purpose: a name outside every
 * scope is an answer to give back ("not in the source you chose"), not a reason
 * to quietly ask somewhere else. */
export type RegistrySource = 'auto' | 'public' | `reg:${string}`

/** What the settings editor sends to add or update one registry.
 *
 * `token` is tri-state on purpose: absent = leave the saved one alone (editing a
 * label must not wipe a credential), `''` = clear it, anything else = replace. */
export interface RegistryEntryInput {
  /** Absent = add a new entry. */
  id?: string
  label: string
  url: string
  /** At least one scope; each must be unique across entries. Empty when
   * catchAll is set (the two are mutually exclusive). */
  scopes: string[]
  /** Mirror mode: proxy every package. At most one entry may set it. */
  catchAll?: boolean
  token?: string
}

/** Result of reaching a registry (Settings "test" button).
 *
 * Split into the two questions a person actually has: did the address answer, and
 * did the credential work. They have different fixes, so they get different
 * answers — `unknown` is a real answer for a source with no `/-/whoami`. */
export interface RegistryProbe {
  /** The registry that was asked, already normalized. */
  registry: string
  /** False when the request never completed (offline, bad host, TLS). */
  reachable: boolean
  /** How the credential checked out. `required` = no token configured and the
   * source wants one; `rejected` = a token was sent and refused. */
  auth: 'ok' | 'rejected' | 'required' | 'unknown'
  /** The authenticated user, when the source names one. */
  user?: string
  /** The HTTP status behind the verdict, when a response came back. */
  status?: number
  /** Whether the registry proxies npm (mirror mode only). unknown when the
   * check itself failed - 'could not tell' is not 'does not proxy'. */
  proxy?: 'ok' | 'missing' | 'unknown'
  /** The transport error, when `reachable` is false. */
  detail?: string
}

// ── dsh official install ─────────────────────────────────────────────────────

/** Successful official-install payload, returned to the renderer so the dialog
 * can show the installed version + paths. */
export interface DshInstallResult {
  /** Directory name under the version repo (e.g. `official`). */
  name: string
  /** Actual npm version installed (read from the installed package.json). */
  version: string
  /** Executable path (`.bin/dsh.cmd` shim). */
  execPath: string
  /** Dedicated home (`<versionRepo>/../homes/<name>`). */
  home: string
  /** Install root directory (`<versionRepo>/<name>`). */
  dir: string
}

/** Streamed per-step progress of an official dsh install, emitted from the
 * background dsh download session (see `core/store/downloads.ts`) and surfaced
 * through the global download center's `steps` list. Mirrors `ImportStep`:
 * resolve the version first, then `pnpm add`, then register. */
export type DshInstallStep =
  | { kind: 'version'; state: 'running' | 'ok' | 'error'; version?: string; detail?: string }
  | { kind: 'install'; state: 'running' | 'ok' | 'error'; version?: string; detail?: string }
  | { kind: 'register'; state: 'running' | 'ok' | 'error'; version?: string; detail?: string }

/** One available update track for a managed dsh. */
export interface DshUpdateTrack {
  /** The version to install (a dist-tag value: `latest` or `next`). */
  version: string
  /** Whether this track crosses a major version from the current install
   * (breaking-change warning). */
  majorBump: boolean
}

/** Update availability for a managed dsh, from `dsh:checkUpdate`. `latest` and
 * `next` are the dist-tag tracks that are newer than the current install;
 * either may be absent. At least one is present when non-`null`. */
export interface DshUpdateInfo {
  /** Currently installed version. */
  current: string
  /** Newer stable release (dist-tag `latest`), when available. */
  latest?: DshUpdateTrack
  /** Newer prerelease (dist-tag `next`), when available; distinct from `latest`. */
  next?: DshUpdateTrack
}

/** Result of a completed in-place dsh update. */
export interface DshUpdateResult {
  /** Where the home was backed up before the update. */
  backupDir: string
  /** The version actually installed. */
  version: string
}

// ── dsh data export / migration ─────────────────────────────────────────────

/** Manifest carried inside a DSH data archive (`data-manifest.json`). */
export interface DshDataManifest {
  schemaVersion: 1
  /** The dsh version the data was exported from. */
  dshVersion: string
  /** UTC export timestamp. */
  exportedAt: string
  /** Per KV-storage-domain `version` (best-effort probe; informational for the
   * cross-version warning — the Launcher never rewrites these files). */
  storageVersions: Record<string, number>
}

/** Result of importing / mirroring DSH data. */
export interface DshDataImportResult {
  ok: boolean
  text: string
  /** True when the archive's dsh major differed from the target and was refused
   * (or explicitly acknowledged via `forceDsh`). */
  dshMismatch: boolean
}

// ── npm search ──────────────────────────────────────────────────────────────

/** One hit from the npm registry search. */
export interface NpmSearchHit {
  name: string
  description: string
  version: string
  /** Author name when the registry provides one. */
  author?: string
  /** ISO publish/update timestamp of the matched version. */
  date?: string
  keywords?: string[]
}

/** A package's downloadable versions + dist-tags (for the download picker). */
export interface PackageVersionInfo {
  /** dist-tags, e.g. `{ latest: '1.2.3' }`. */
  distTags: Record<string, string>
  /** Available version strings. */
  versions: string[]
}

// ── profile instance management ─────────────────────────────────────────────

/** List summary for one profile. */
export interface ProfileSummary {
  name: string
  bundles: number
  plugins: number
  patchRows: number
  /** Whether a live runtime currently runs this profile (a delete is refused). */
  running?: boolean
}

/** Lightweight profile listing under an explicit dsh (Run page launcher) —
 * names plus manifest counts, read without touching the globally active dsh. */
export interface DshProfileInfo {
  name: string
  bundles: number
  dependencies: number
}

/** Result of a profile import — `ok` only means the profile was created. */
export interface ImportProfileResult {
  ok: boolean
  text: string
  dshMismatch: boolean
  /** bundle plugins restored into the store. */
  installed: string[]
  /** bundles that could not be downloaded (local-only, no packaged copy). */
  missing: string[]
}

/** One bundle's install origin, for display. */
export type ImportBundleSource = 'local' | 'reuse' | 'npm'

/** Streamed per-step progress of a profile import, pushed main → renderer
 * (`import:event`) so the dialog can render the steps grouped + with origin and
 * version detail: bundle installs first, then the final `pnpm install`. */
export type ImportStep =
  | { kind: 'create' }
  | {
      kind: 'bundle'
      name: string
      /** How the bundle is being fulfilled: offline pack / store reuse / npm. */
      source: ImportBundleSource
      state: 'running' | 'ok' | 'error'
      /** Resolved version once the bundle is in the store (for display). */
      version?: string
      detail?: string
    }
  | { kind: 'install'; state: 'running' | 'ok' }

// ── composed plugin lists ───────────────────────────────────────────────────

/** One composed plugin row (bundle-built, with effective disabled state). */
export interface ComboPlugin {
  /** Row id as declared by the bundle (the `- id:` value). */
  id: string
  /** Package name the row mounts (when the bundle declares one). */
  name: string
  /** Owning bundle. */
  bundle: string
  /** Effective disabled state (bundle default overridden by the user patch). */
  disabled: boolean
}

/** One store-installed plugin row (`plugins:list`). */
export interface InstalledPlugin {
  name: string
  version: string
}

// ── trash (`<home>/profiles/.trash`) ────────────────────────────────────────

/** One soft-deleted profile sitting in the trash, for `trash:list`. */
export interface TrashItem {
  name: string
  /** Manifest `dsh.profile.bundles` layer list. */
  bundles: string[]
  /** Manifest `dependencies` names. */
  deps: string[]
  /** `cordis.patch.yml` row count. */
  patchRows: number
  /** On-disk size of the directory tree, in bytes. */
  sizeBytes: number
  /** When the profile was moved to trash (ISO), derived from the dir mtime. */
  deletedAt: string
}

// ── onboarding (first-run wizard) ────────────────────────────────────────────

/** Onboarding state + the effective default directories, for `settings:getOnboardingState`. */
export interface OnboardingState {
  /** True when a fresh install should show the wizard. */
  required: boolean
  /** The current effective defaults the wizard seeds its fields with. */
  defaults: {
    dataRoot: string
    derived: { plugins: string; skillLibrary: string; dshVersions: string }
  }
}

/** The values the wizard saves on completion, for `settings:completeOnboarding`. */
export interface OnboardingPayload {
  uiLanguage?: string
  /** The single launcher data root; the three launcher dirs derive from it. */
  dataRoot?: string
  /** Preferred node for launching dsh (`'system'` | `'bundled'`). */
  nodePreference?: 'system' | 'bundled'
}

// ── community market (awesome-dsh-plugin catalog) ────────────────────────────

/**
 * One plugin entry from the curated community catalog (`/plugins.json`),
 * as published by awesome-dsh-plugin and refreshed daily by its CI.
 *
 * The `null`-vs-0 rule is load-bearing: `stars`/`downloads` of `null` mean
 * "the upstream has no value" (a coverage gap), NEVER a popularity of zero —
 * sorting must treat them as unknown, not as bottom-of-the-leaderboard.
 */
export interface MarketPlugin {
  name: string
  owner: string
  /** Canonical identity key — the GitHub repo URL. Stable across renames; the
   * unique field to use when matching installed/installed names. */
  url: string
  category: string
  /** Bilingual description, keyed by locale code (`en`/`zh`…). */
  description: Record<string, string>
  /** Published npm package name, when the repo publishes one (installation
   * prefers this over a raw GitHub download). `null`/absent → GitHub-only. */
  npm?: string | null
  /** Star count as refreshed by upstream CI (not live). `null` = unknown. */
  stars?: number | null
  /** npm downloads in the last 30 days. `null` = unknown (not zero). */
  downloads?: number | null
  /** The one-line install command the catalog prints for this plugin. */
  install: string
  /** ISO date the entry was added to the catalog. */
  added?: string
  /** Catalog-side deprecation flag; when true, `replacement` names the successor. */
  deprecated?: boolean
  /** Catalog name of the suggested replacement plugin, when deprecated. */
  replacement?: string
}

/** The whole curated catalog: categories + the plugin list. */
export interface MarketCatalog {
  /** ISO date the upstream last refreshed the list. */
  updated: string
  count: number
  /** Category id → localized label, e.g. `{ ui: { en: 'UI', zh: 'UI 增强' } }`. */
  categories: Record<string, Record<string, string>>
  plugins: MarketPlugin[]
}

/** Which origin the market catalog is loaded from — a user-chosen pipeline. */
export type MarketSource = 'official' | 'custom'

/** The market's current loading route + any custom URL, for the UI picker. */
/** One catalog as the picker shows it. The public catalog is not in this list. */
export interface MarketCatalogView {
  id: string
  name: string
  url: string
  /** True when the host is CNB: its raw-file URL has a shape worth naming. */
  isCnb: boolean
  hasToken: boolean
}

export interface MarketSourceState {
  /** True when a token is saved for a private catalog. The value never crosses. */
  hasToken?: boolean
  source: MarketSource
  /** Custom `plugins.json` URL, only meaningful when `source === 'custom'`. */
  url: string
  /** The catalog the market shows; null = the public one. */
  activeId?: string | null
  /** The catalogs the picker offers (the public one is implicit). */
  catalogs?: MarketCatalogView[]
}

/** Sort orders for the market list. */
export type MarketSort = 'stars' | 'downloads' | 'newest'

/** One page of the market list, filtered + sorted + sliced in the main process.
 *
 * The market is paginated end-to-end so the first paint never pulls or renders
 * the whole catalog: `market:list` applies the query (q/category/sort), then
 * hands back `pageSize` items + a `total` to drive the pagination control. */
export interface MarketPage {
  /** ISO date the upstream last refreshed the catalog. */
  updated: string
  /** Matched plugins after the filter, BEFORE slicing — the pagination total. */
  total: number
  /** Category id → localized label, re-sent so the filter dropdown survives a reload. */
  categories: Record<string, Record<string, string>>
  /** The rows on this page. */
  items: MarketPlugin[]
  /** 1-based page actually served (clamped into [1, lastPage]). */
  page: number
  pageSize: number
}

/** Query + pagination for `market:list`. Everything except `source` narrows the
 * rows before slicing; `source` selects the loading route. */
export interface MarketListOpts {
  source?: MarketSourceState
  /** Force a network revalidation. When omitted/false, the main process serves
   * the memoized catalog for the route — so pagination, search and sort become
   * instant local slices. Pass true for a manual refresh / on a failed first load. */
  refresh?: boolean
  page?: number
  pageSize?: number
  /** Free-text search across name / owner / npm / descriptions. */
  q?: string
  /** Category id to restrict to; empty/absent = all. */
  category?: string
  sort?: MarketSort
}

// ── MCP servers (extensions) ─────────────────────────────────────────────────

/** Transport an MCP row declares. */
export type McpTransport = 'stdio' | 'streamable-http'

/** How one `env` / `headers` value is written into the patch. */
export type McpValueMode = 'plain' | 'env' | 'js'

/** One `env` / `headers` entry. */
export interface McpKV {
  /** Environment-variable / header name. */
  name: string
  /**
   * `env` (the default) writes `!!js process.env.<name>`: the patch file holds
   * only the variable NAME, so a profile export or backup cannot leak the
   * secret. `plain` writes the literal value. `js` writes a raw `!!js`
   * expression (for header templates such as a bearer prefix).
   */
  mode: McpValueMode
  /** The literal value (`plain`) or the raw expression (`js`). */
  value?: string
}

/** Reconnect policy of one MCP server. */
export interface McpReconnect {
  enabled?: boolean
  initialDelayMs?: number
  maxDelayMs?: number
  maxAttempts?: number
}

/** Which composed layer a row was read from. */
export type McpLayer = 'bundle' | 'profile' | 'home'

/** A problem the launcher can name before dsh fails at load. */
export interface McpIssue {
  kind:
    | 'bad-server-name'
    | 'missing-transport'
    | 'unknown-transport'
    | 'missing-command'
    | 'missing-url'
    | 'duplicate-server-name'
    | 'unparsable-config'
  /** Short English summary; the UI localizes from `kind`. */
  message: string
  /** Offending value (`serverName`, `transport`, …) when there is one. */
  detail?: string
  /** For `duplicate-server-name`: the other row claiming the same name. */
  other?: { layer: McpLayer; bundle?: string; id: string }
}

/** One MCP server row found in a composed patch layer. */
export interface McpServer {
  /** Loader entry id of the row. */
  id: string
  /** Namespace for its tool names (`mcp__<serverName>__<tool>`); `''` when the
   * config could not be read. */
  serverName: string
  transport: McpTransport | string
  command?: string
  args?: string[]
  env?: McpKV[]
  cwd?: string
  url?: string
  headers?: McpKV[]
  toolCallTimeoutMs?: number
  failOnStartupError?: boolean
  reconnect?: McpReconnect
  /** Layer the row was read from. */
  layer: McpLayer
  /** Bundle package name when `layer === 'bundle'`. */
  bundle?: string
  disabled: boolean
  /** Raw `config` body when it could not be parsed into the typed shape. */
  rawConfig?: string
  /** Problems found while reading this row. */
  issues: McpIssue[]
}

/** Create/update input for one MCP row. */
export interface McpServerInput {
  /** Row id; `''` derives one from `serverName`. */
  id: string
  serverName: string
  transport: McpTransport
  command?: string
  args?: string[]
  env?: McpKV[]
  cwd?: string
  url?: string
  headers?: McpKV[]
  toolCallTimeoutMs?: number
  failOnStartupError?: boolean
  reconnect?: McpReconnect
  disabled?: boolean
}

/** Every MCP row a profile resolves, plus which layers were read. */
export interface McpListing {
  servers: McpServer[]
  /** Layers actually read, in application order. */
  layers: McpLayer[]
}

/** Which leg of a probe failed — the UI localizes the label from this. */
export type McpProbeStage = 'config' | 'spawn' | 'handshake' | 'timeout' | 'protocol' | 'http'

/** The verdict of one MCP connectivity probe. A dead server is NOT an IPC
 * failure — the call succeeded and the answer is "no": so this is returned as
 * `IpcResult.value`, and `ok:false` carries the reason inline on the card
 * (mirrors `GithubRateLimit`, and keeps the error-code table for request-level
 * failures only). `elapsedMs` is always set, so the UI can answer
 * "成/败 + 原因 + 耗时" without a second call. */
export interface McpProbeResult {
  ok: boolean
  elapsedMs: number
  /** Which leg failed; absent on success. */
  stage?: McpProbeStage
  /** Human-readable reason — the server's own message when it gave one. */
  reason?: string
  /** Server identity from the initialize result (proof of a real handshake). */
  serverName?: string
  serverVersion?: string
  /** The protocol version the server actually negotiated. */
  protocolVersion?: string
  /** What we asked for, when the server negotiated down to something else. */
  requestedProtocolVersion?: string
  /** stderr tail (stdio) or `HTTP <status>` (http) — the diagnostic detail line. */
  detail?: string
  /** `js` env/header entries the launcher could not evaluate (best-effort). */
  unevaluated?: string[]
}

// ── launcher-global libraries (dsh/profile-agnostic) ─────────────────────────

/** One launcher-global MCP server definition. Applying it materializes a full
 * row into a patch layer — dsh only reads configuration from patch files — so
 * the `serverName` is the link between an applied row and its entry. */
export interface McpLibEntry {
  serverName: string
  input: McpServerInput
  updatedAt: string
}

/** Where a library entry has been applied, with its drift state. */
export interface McpLibUsage {
  dshId: string
  dshName: string
  target: { kind: 'profile'; profile: string } | { kind: 'home' }
  /** The applied row's id. */
  id: string
  disabled: boolean
  /** The row's config differs from the library entry — syncable. */
  stale: boolean
  /** Raw/unparsable config: shown, but never auto-synced. */
  handwritten: boolean
}

/** Library overview row: the entry plus a summary of where it is applied. */
export interface McpLibOverviewRow {
  entry: McpLibEntry
  applied: number
  stale: number
  handwritten: number
}

/** Where to materialize a library entry. */
export interface McpApplyTarget {
  dshId: string
  layer: 'profile' | 'home'
  /** Required when `layer === 'profile'`. */
  profile?: string
}

/** Origin bucket for a skill contribution (mirrors dsh's `SkillSource`).
 * Project roots are cwd-dependent and therefore not managed by the launcher.
 * `preset` is not a host bucket: it marks a root a PRESET contributes, which dsh
 * registers through the same `customSkillDirs` key and therefore at custom rank. */
export type SkillSource = 'user-dsh' | 'user-agents' | 'custom' | 'bundled' | 'preset'

/** One filesystem root dsh scans for skills, with the launcher's read/write view. */
export interface SkillRootInfo {
  /** Stable label for the UI (`user-dsh`, `user-agents`, `custom:<i>`, `runtime:<i>`, `bundled`). */
  root: string
  source: SkillSource
  /** dsh's precedence rank (custom 300 < user-dsh 400 < user-agents 500 < bundled 600). */
  rank: number
  /** Absolute path to the root. NOT a path when `runtime` is set — see below. */
  path: string
  exists: boolean
  /** The launcher may create/edit/delete entries here (only the user-dsh root). */
  writable: boolean
  /**
   * A root dsh resolves at RUN time from a `!!js` expression, which the launcher
   * deliberately does not evaluate: `patch/yaml.ts` only carries such a value
   * through as a sentinel-prefixed string, so resolving it here produced a path
   * built from JavaScript source. Such a root is reported so it is not mistaken
   * for "this deployment has no such root" — `path` then holds the expression
   * source verbatim, `exists` is always false, and nothing ever scans it.
   */
  runtime?: true
}

/** A discovered skill, mirroring dsh's catalog entry. */
export interface SkillEntry {
  name: string
  description: string
  whenToUse?: string
  modelInvocable: boolean
  userInvocable: boolean
  source: SkillSource
  rank: number
  /** Absolute path to the file that carries the skill (`SKILL.md` or `<name>.md`). */
  path: string
  /** Directory holding the entry (the bundle dir for a bundle, the root for a flat file). */
  dir: string
  /** `bundle` = `<name>/SKILL.md`; `flat` = `<name>.md`. */
  shape: 'bundle' | 'flat'
  /** Whether the launcher may edit/delete this entry. */
  editable: boolean
}

/** A skill-like file dsh would silently ignore; the launcher surfaces it. */
export interface SkillIssue {
  path: string
  source: SkillSource
  reason: string
}

/** Full skill listing for a dsh: roots scanned, discovered catalog, problems. */
export interface SkillListing {
  roots: SkillRootInfo[]
  skills: SkillEntry[]
  issues: SkillIssue[]
}

/** One launcher-global skill definition (always a `<name>/SKILL.md` bundle).
 * Installing copies the bundle into a dsh's writable root. */
export interface SkillLibEntry {
  name: string
  description: string
  whenToUse?: string
  modelInvocable: boolean
  userInvocable: boolean
  path: string
  dir: string
}

/** A skill-like file in the library that would not load, with the reason. */
export interface SkillLibIssue {
  path: string
  reason: string
}

/** The install state of one library skill on one dsh. */
export interface SkillLibInstall {
  dshId: string
  dshName: string
  installed: boolean
  /** The installed copy's SKILL.md differs from the library — reinstallable. */
  stale: boolean
  /** The installed entry, when present (path/source for the UI). */
  entry?: SkillEntry
  /** Why this cell could not be judged, when a read failed. Absent means a real
   * answer: a library scan touches every skill on every dsh, so one unreadable
   * file degrades its own cell instead of the whole overview. A degraded cell is
   * reported `stale`, because "we cannot tell" and "it is current" are different
   * answers and only one of them justifies leaving the copy alone. */
  problem?: string
}

/** Library overview row: the entry plus where it is installed. */
export interface SkillLibOverviewRow {
  entry: SkillLibEntry
  installs: SkillLibInstall[]
}

// ── agent presets (one profile's roster, from either preset model) ───────────

/** Which root a preset was discovered under. A `system` preset ships with the
 * deployment; a `user` one was authored locally, and is the only writable kind. */
export type PresetTrust = 'system' | 'user'

/** One directory a dsh's preset roster is composed from (directory model). */
export interface PresetRootInfo {
  path: string
  trust: PresetTrust
  exists: boolean
  /** The launcher may create/edit/delete presets here (only the user root). */
  writable: boolean
}

/** One discovered preset directory (directory model). */
export interface PresetRow {
  /** Stable identity: the preset directory's name. */
  id: string
  trust: PresetTrust
  dir: string
  /** Absolute path of the `agent.cordis.yml` that makes the directory a preset. */
  compositionPath: string
  /** Display name from `preset.yml`; absent falls back to the id. */
  name?: string
  description?: string
  /** Declared priority within its own root; absent sorts last, then by id. */
  order?: number
  /** Whether the launcher may edit this preset's metadata here. */
  editable: boolean
  /** Why the preset cannot mount (composition missing/unloadable), when it can't. */
  broken?: string
}

/** Which layer supplies one preset's definition. The two models name the same
 * distinction differently, and this is the page's vocabulary for both. */
export type PresetSource =
  /** The shipped set, inside the installed presets package (directory model). */
  | 'package'
  /** A bundle layer's declaration (declaration model). */
  | 'bundle'
  /** This profile's own patch layer (declaration model). */
  | 'profile'
  /** The machine-level home patch layer (declaration model). */
  | 'home'
  /** `<home>/.agent-presets` (directory model). */
  | 'user-dir'

/** One preset the page renders, from either model. */
export interface PresetListItem {
  id: string
  /** `system` for a preset the deployment supplies, `user` for a local one. */
  trust: PresetTrust
  /** Where the definition lives. */
  source: PresetSource
  /** The bundle that declares it, on a bundle layer. */
  bundle?: string
  name?: string
  description?: string
  order?: number
  /** Why dsh cannot use this preset, when it cannot. */
  broken?: string
  /** Whether the launcher may edit this preset's display text HERE — from this
   * profile's page. On the declaration model only the profile's own layer
   * qualifies: a bundle declaration belongs to the deployment, and a home-layer
   * one is shared by every profile of the machine, so this page offers neither. */
  editable: boolean
  /** What "open" targets: a preset directory, or the file that declares it. */
  location: string
  /** Whether `location` is a directory or a file. */
  locationKind: 'dir' | 'file'
  /** The loader row id that declares this preset (declaration model only). The
   * host loads THAT row, so it is what a person edits in the patch file. */
  rowId?: string
  /** The row's `config.id` is absent, so its identity is borrowed from the loader
   * row id. Such a row is kept in the roster with a reason and never takes the id
   * away from a preset that names itself (docs/presets.md section 3.2). */
  idFromRow?: boolean
}

/** One place a profile's roster can come from, for the page's location list. */
export interface PresetPlace {
  source: PresetSource
  /** Absolute path: a preset root directory, or a patch file. */
  path: string
  bundle?: string
  exists: boolean
  /** The launcher may write here. */
  writable: boolean
}

/** One preset directory the retired root still holds, which a declaration-model
 * dsh no longer reads. */
export interface PresetLegacyItem {
  id: string
  /** The directory on disk — untouched until a person removes it. */
  dir: string
  name?: string
  description?: string
  /** Why it cannot be migrated as it stands. */
  problem?: string
  /** Whether the id is already taken, so a migration would collide. */
  taken: boolean
}

/** How well one preset fits one profile. */
export type PresetGradeLevel = 'ok' | 'incomplete' | 'unusable'

/** One composition row whose module no resolver on that profile could find. */
export interface PresetMissingRow {
  /** `row "id"` / `row N` — the wording the host itself reports. */
  label: string
  name: string
}

/**
 * One row of a preset's composition, as one profile judges it.
 *
 * These rows ARE the preset: the host starts them in order, so this is what the
 * contents view lists. `label` keeps the host's own wording for where the row
 * sits (`row "id"`, else `row N`, a group's path prefixed) — the launcher flattens
 * groups the way the host applies them, so nesting is visible there and nowhere
 * else. The row's `config` is deliberately absent: it is plugin-private data
 * (docs/presets.md section 4.1), not something this page reports on.
 */
export interface PresetCompositionRow {
  /**
   * The specifier exactly as the row wrote it. A `!!js` row carries its
   * expression back in its own spelling (`!!js pickTool()`), not the private
   * sentinel the parser holds it as: that encoding is main's business, and this
   * string is displayed.
   */
  name: string
  label: string
  /** Which base the specifier belongs to, or `null` when the specifier is a
   * `!!js` expression — the loader decides what it names, so neither the base nor
   * the kind is decidable from here, and claiming one would be a guess. */
  kind: PresetRowKind | null
  state: PresetRowState
}

/** One preset's usability under one profile. */
export interface PresetGrade {
  presetId: string
  profile: string
  level: PresetGradeLevel
  /** Enabled, statically decidable rows that were judged. */
  checked: number
  /** Rows the host would not start (`disabled:` truthy). */
  skipped: number
  /** Rows whose gate is a `!!js` expression only the loader can decide. */
  conditional: number
  missing: PresetMissingRow[]
  /** Why the preset is unusable, set on an `unusable` grade. */
  reason?: string
  /**
   * Every row of the composition, in composition order, as THIS profile judges
   * it — the whole contents view, read with the grade so no second resolution
   * pass (and no second verdict) is needed.
   *
   * The four counts above are PROJECTIONS of this one array, computed from it in
   * the same pass that builds it: `checked` is `found` plus `missing`, `missing`
   * repeats those rows as label/name pairs, and `skipped` / `conditional` are the
   * other two states. They are kept because the list tag and its hover read them
   * without walking the rows. Empty on an `unusable` grade, where there are no
   * rows to judge — the `reason` is the answer there.
   *
   * A preset's rows are the same in every profile's cell (they are the
   * composition); only the `state` differs. The one caller grades a single
   * profile, so this costs one copy per preset.
   */
  rows: PresetCompositionRow[]
}

/** Everything the presets tab renders for one profile, read in one call. */
export interface PresetListing {
  /** The profile this listing is for. */
  profile: string
  /** Which preset model that profile's composition mounts. */
  model: PresetModel
  presets: PresetListItem[]
  /** One grade per preset, for this profile. */
  grades: PresetGrade[]
  /** The definition sources, in the order dsh applies them. Empty when the
   * profile mounts no preset model: nothing reads a preset then, so there is no
   * source to name — the retired root and an unmounted package are not places a
   * roster comes from. */
  places: PresetPlace[]
  /** Directories the retired root still holds; empty on a directory-model dsh,
   * where those directories ARE the roster. */
  legacy: PresetLegacyItem[]
  /** Roster-level diagnostics the page cannot show as a row. */
  warnings: string[]
}

/** The editable half of a preset's metadata. `''` and `null` clear the key. */
export interface PresetMetaInput {
  name: string
  description: string
  order: number | null
}

/** One renderer-side failure, as it crosses the IPC boundary for the log.
 *
 * Trimmed by the caller (`lib/errorReport.ts`) and again by the receiver
 * (`core/shared/report.ts`): the renderer is untrusted text, so every field is
 * bounded before it reaches a file. `scope` names the boundary that caught it
 * (a tab name, or `app` for the root one). */
export interface RendererErrorReport {
  kind: 'boundary' | 'error' | 'rejection'
  message: string
  stack?: string
  componentStack?: string
  scope?: string
}

/** One warn/error line from today's log, as the Settings page shows it. */
export interface LogProblem {
  /** Local timestamp as the logger writes it (`2026-12-02T16:20:31.412`). */
  time: string
  level: 'warn' | 'error'
  /** Domain tag, when the line carried one. */
  domain?: string
  message: string
  /** Suppressed repeats merged into this line (renderer reports only). */
  repeat?: number
}

/** One progress push while a home is being measured (`home:scan:progress`).
 *
 * The scan is a single request, so without this the page has nothing to show
 * but an indeterminate spinner — for seconds on a cold cache. Counts only: the
 * page does not need to know which path is being visited. */
export interface DshHomeScanProgress {
  home: string
  /** Entries visited so far (files + directories). */
  visited: number
  /** Top-level rows finished so far. */
  entries: number
}

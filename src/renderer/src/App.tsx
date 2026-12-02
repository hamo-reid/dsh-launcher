import { lazy, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Alert, Button, ConfigProvider, Layout, message, Modal, Space, Spin, Tabs, theme, Typography } from 'antd'
import {
  ApiOutlined, AppstoreOutlined, CloseOutlined, ExperimentOutlined, FullscreenExitOutlined,
  FullscreenOutlined, InfoOutlined, MinusOutlined, PlayCircleOutlined, ProfileOutlined,
  RobotOutlined, SettingOutlined,
} from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { useAppLang } from './i18n'
import { LAYOUT } from './theme.ts'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import OnboardingModal from './components/OnboardingModal.tsx'
import CloseConfirmModal from './components/CloseConfirmModal.tsx'
import DownloadPanel from './components/DownloadPanel.tsx'
import { HEALTH_DIRTY_EVENT } from './lib/ipc.ts'
import type { HealthIssue, OnboardingState } from '../../shared/types.ts'

// Views are lazy so a tab's heavy deps (markdown renderer, dnd-kit) only parse
// when that section is first opened, keeping the initial bundle + startup lean.
const RunsSection = lazy(() => import('./views/RunsSection.tsx'))
const ProfileSection = lazy(() => import('./views/ProfileSection.tsx'))
const PresetsSection = lazy(() => import('./views/PresetsSection.tsx'))
const PluginsSection = lazy(() => import('./views/PluginsSection.tsx'))
const ExtensionsSection = lazy(() => import('./views/ExtensionsSection.tsx'))
const SettingsSection = lazy(() => import('./views/SettingsSection.tsx'))
const DshSection = lazy(() => import('./views/DshSection.tsx'))
const AboutView = lazy(() => import('./views/AboutView.tsx'))

type Tab = 'run' | 'profile' | 'presets' | 'plugins' | 'extensions' | 'settings' | 'dsh' | 'about'

const { Content } = Layout

export default function App() {
  const { t } = useTranslation()
  const { antdLocale } = useAppLang()
  const [tab, setTab] = useState<Tab>('run')
  const [onboarding, setOnboarding] = useState<'loading' | 'open' | 'done'>('loading')
  const [onboardDefaults, setOnboardDefaults] = useState<OnboardingState['defaults']>({
    dataRoot: '',
    derived: { plugins: '', skillLibrary: '', dshVersions: '' },
  })
  // One-time legacy → versioned store migration is never silent: ask first.
  const [migration, setMigration] = useState<'checking' | 'needed' | 'running' | 'skip'>('checking')
  // Bumped after a store migration so the plugins view remounts and re-reads the
  // new (archive) layout without page navigation / reload.
  const [pluginsEpoch, setPluginsEpoch] = useState(0)
  const { token } = theme.useToken()
  const [maximized, setMaximized] = useState(false)
  const [issues, setIssues] = useState<HealthIssue[]>([])
  // Shown when the main process asks us to pick minimize-to-tray vs quit on close.
  const [closePrompt, setClosePrompt] = useState<{ running: string[] } | null>(null)

  // Decide once whether the first-run wizard is required (fresh install).
  useEffect(() => {
    let alive = true
    void window.api.settings.getOnboardingState().then((r) => {
      if (!alive) return
      if (!r.ok) { setOnboarding('done'); return }
      setOnboardDefaults(r.value.defaults)
      setOnboarding(r.value.required ? 'open' : 'done')
    })
    return () => { alive = false }
  }, [])

  // Mirror the window's maximize state for the custom title-bar icon.
  useEffect(() => {
    void window.api.window.isMaximized().then(r => { if (r.ok) setMaximized(r.value) })
    return window.api.window.onMaximizeState(setMaximized)
  }, [])

  // Show the minimize-vs-quit prompt when the window close is intercepted.
  useEffect(() => window.api.window.onAskClose(info => setClosePrompt(info)), [])

  // Disk-vs-app sync health: stale/missing dsh + store paths. Check on mount,
  // and again when entering the DSH / plugins views so a fix shows up promptly.
  const refreshHealth = async (): Promise<void> => {
    const r = await window.api.settings.checkHealth()
    if (r.ok) setIssues(r.value)
  }

  // Ask (not silently migrate): a legacy store is detected on mount; the user
  // consents to migrate or quits. Probing is read-only.
  useEffect(() => {
    let alive = true
    void window.api.store.needsMigration().then((r) => {
      if (!alive) return
      setMigration(r.ok && r.value ? 'needed' : 'skip')
    })
    return () => { alive = false }
  }, [])

  const doMigrate = async (): Promise<void> => {
    setMigration('running')
    let migratedOk = false
    try {
      // Bail out of an IPC that lingers (migration is idempotent): a ceiling
      // guarantees the dialog never spins forever. Reload always runs, so the
      // next mount re-detects (migrated → no prompt; partial → re-asks).
      const r = await Promise.race([
        window.api.store.migrate(),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 5000)),
      ])
      migratedOk = r !== null && r.ok === true && r.value.migrated === true
    } finally {
      if (migratedOk) void message.success(t('store.migration.done'))
      // Do NOT window.location.reload(): the page is served at
      // http://localhost:5173 in dev, and the main process delegates any http(s)
      // navigation to the system browser — a reload would open the page in the
      // browser and never remount here. Instead remount the plugins view via a
      // key bump (it re-reads the store on mount) and close the dialog.
      setMigration('skip')
      setPluginsEpoch(epoch => epoch + 1)
    }
  }

  // Jump to the page that can actually act on the current issues: store/plugin
  // issues land on the plugins page, executable issues on the DSH page.
  const goFix = (): void => {
    const target = issues.find(x => x.kind === 'store-unconfigured' || x.kind === 'store-missing' || x.kind === 'plugin-missing')
    setTab(target !== undefined ? 'plugins' : 'dsh')
  }
  useEffect(() => { void refreshHealth() }, [])
  useEffect(() => {
    if (tab === 'dsh' || tab === 'plugins') void refreshHealth()
  }, [tab])
  // Sections that change dsh/store state dispatch this so the banner updates
  // immediately, without waiting for a tab switch.
  useEffect(() => {
    const handler = (): void => { void refreshHealth() }
    window.addEventListener(HEALTH_DIRTY_EVENT, handler)
    return () => window.removeEventListener(HEALTH_DIRTY_EVENT, handler)
  }, [])

  // A file dropped outside a drop zone (sider, header, …) must not navigate
  // the whole app to that file — swallow the browser default globally.
  useEffect(() => {
    const guard = (e: DragEvent): void => { e.preventDefault() }
    window.addEventListener('dragover', guard)
    window.addEventListener('drop', guard)
    return () => {
      window.removeEventListener('dragover', guard)
      window.removeEventListener('drop', guard)
    }
  }, [])

  const TABS: { key: Tab; label: string; icon: ReactNode }[] = [
    { key: 'dsh', label: t('app.tab.dsh'), icon: <RobotOutlined /> },
    { key: 'run', label: t('app.tab.run'), icon: <PlayCircleOutlined /> },
    { key: 'profile', label: t('app.tab.profile'), icon: <ProfileOutlined /> },
    { key: 'presets', label: t('app.tab.presets'), icon: <ExperimentOutlined /> },
    { key: 'plugins', label: t('app.tab.plugins'), icon: <AppstoreOutlined /> },
    { key: 'extensions', label: t('app.tab.extensions'), icon: <ApiOutlined /> },
    { key: 'settings', label: t('app.tab.settings'), icon: <SettingOutlined /> },
    { key: 'about', label: t('app.tab.about'), icon: <InfoOutlined /> },
  ]

  return (
    <ConfigProvider locale={antdLocale}>
    <Layout style={{ height: '100vh', overflow: 'hidden', background: token.colorBgLayout }}>
      {/* App chrome: unified main header (brand + nav tabs), divided from the
          canvas below by a clear border + a soft drop shadow so the header reads
          as one distinct block sitting above the content. */}
      <div
        style={{
          background: token.colorBgContainer,
          borderBottom: `1px solid ${token.colorSplit}`,
          flexShrink: 0,
        }}
      >
        {/* Brand row doubles as the frameless drag handle; the window controls
            and the tabs below opt out (no-drag) so they stay clickable. */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingLeft: 16,
            height: LAYOUT.headerHeight,
            borderBottom: `1px solid ${token.colorBorder}`,
            WebkitAppRegion: 'drag',
          } as CSSProperties}
          onDoubleClick={() => void window.api.window.toggleMaximize()}
        >
          <Typography.Text strong style={{ fontSize: 15 }}>
            DSH Launcher
          </Typography.Text>
          {/* Download entrance (only when downloads exist) + window controls.
              Kept inside its own no-drag row so the header stays draggable. */}
          <div style={{ display: 'flex', alignItems: 'center', WebkitAppRegion: 'no-drag' } as CSSProperties}>
            <DownloadPanel />
            <WindowControls maximized={maximized} />
          </div>
        </div>
        <Tabs
          activeKey={tab}
          onChange={key => setTab(key as Tab)}
          items={TABS.map(entry => ({ key: entry.key, label: entry.label, icon: entry.icon }))}
          tabBarStyle={{ marginBottom: 0, padding: '0 16px', background: token.colorBgContainer, WebkitAppRegion: 'no-drag' } as CSSProperties}
        />
      </div>

      {/* Disk-vs-app sync banner: non-blocking summary of stale/ missing paths. */}
      {issues.length > 0 && (
        <div style={{ padding: '8px 16px', borderBottom: `1px solid ${token.colorSplit}` }}>
          <Alert type="warning" showIcon closable onClose={() => setIssues([])}
            title={(
              <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                <span>{t('health.summary', { count: issues.length })}</span>
                <Space>
                  <Button size="small" onClick={() => void refreshHealth()}>{t('health.refresh')}</Button>
                  <Button size="small" onClick={() => goFix()}>{t('health.goFix')}</Button>
                </Space>
              </Space>
            )}
            description={(
              <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
                {issues.map((it, i) => (
                  <li key={i}>
                    {t(`health.kind.${it.kind}`)}：{it.label}
                    {it.path !== undefined ? <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }}> — {it.path}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          />
        </div>
      )}

      <Content style={{ flex: 1, overflow: 'hidden', background: token.colorBgLayout }}>
        <Suspense fallback={(
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Spin />
          </div>
        )}>
          {/* Scoped per tab: a crashed view keeps its own fallback while the tab
              bar and every other section stay usable, and switching tabs clears it. */}
          <ErrorBoundary scope={tab}>
            {tab === 'run' && <RunsSection />}
            {tab === 'profile' && <ProfileSection />}
            {tab === 'presets' && <PresetsSection />}
            {tab === 'plugins' && <PluginsSection key={pluginsEpoch} />}
            {tab === 'extensions' && <ExtensionsSection />}
            {tab === 'settings' && <SettingsSection />}
            {tab === 'dsh' && <DshSection />}
            {tab === 'about' && <AboutView />}
          </ErrorBoundary>
        </Suspense>
      </Content>
    </Layout>
    {onboarding === 'open' && (
      <OnboardingModal
        defaults={onboardDefaults}
        onComplete={() => setOnboarding('done')}
      />
    )}
    {(migration === 'needed' || migration === 'running') && (
      <Modal
        open
        closable={false}
        mask={{ closable: false }}
        keyboard={false}
        title={t('store.migration.title')}
        okText={t('store.migration.ok')}
        cancelText={t('store.migration.exit')}
        okButtonProps={{ disabled: migration === 'running' }}
        confirmLoading={migration === 'running'}
        onOk={() => void doMigrate()}
        onCancel={() => void window.api.window.quit()}
        width={440}
      >
        <div style={{ color: 'inherit' }}>{t('store.migration.body')}</div>
      </Modal>
    )}
    <CloseConfirmModal
      open={closePrompt !== null}
      running={closePrompt?.running}
      onClose={() => setClosePrompt(null)}
      onResolve={(action, remember) => {
        void window.api.window.chooseClose(action, remember)
      }}
    />
    </ConfigProvider>
  )
}

/** One title-bar window-control button (min/max/close). */
function WindowButton(props: {
  label: string
  danger?: boolean
  onClick: () => void
  children: ReactNode
}): JSX.Element {
  const { token } = theme.useToken()
  const [hover, setHover] = useState(false)
  const danger = props.danger === true
  const background = hover ? (danger ? token.colorError : token.colorFillTertiary) : 'transparent'
  const color = danger && hover ? '#fff' : token.colorTextSecondary
  return (
    <button
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        appearance: 'none',
        border: 'none',
        cursor: 'default',
        background,
        color,
        width: 46,
        height: 32,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        WebkitAppRegion: 'no-drag',
        fontSize: 13,
      } as CSSProperties}
    >
      {props.children}
    </button>
  )
}

/** Frameless title-bar window controls (minimize / maximize-restore / close). */
function WindowControls({ maximized }: { maximized: boolean }): JSX.Element {
  return (
    <div style={{ display: 'flex', alignItems: 'center', WebkitAppRegion: 'no-drag', height: '100%' } as CSSProperties}>
      <WindowButton label="Minimize" onClick={() => void window.api.window.minimize()}>
        <MinusOutlined />
      </WindowButton>
      <WindowButton label={maximized ? 'Restore' : 'Maximize'} onClick={() => void window.api.window.toggleMaximize()}>
        {maximized ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
      </WindowButton>
      <WindowButton label="Close" danger onClick={() => void window.api.window.close()}>
        <CloseOutlined />
      </WindowButton>
    </div>
  )
}
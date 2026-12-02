/**
 * The last few warnings/errors from today's log, next to the "open log folder"
 * button: the one thing a person wants after something went wrong, without
 * opening a directory full of JSON.
 *
 * Fetched on mount (the Settings page is already the place you go to look), and
 * refreshable — the sink is live while the app runs, so a stale list is common.
 */
import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Space, Tag, Typography, theme } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { apiErrorText } from '../lib/ipc.ts'
import type { LogProblem } from '../../../shared/types.ts'

interface Props {
  /** How many lines to ask for; the main process caps this at 20 anyway. */
  limit?: number
}

export default function RecentProblems({ limit = 5 }: Props): JSX.Element {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const [loaded, setLoaded] = useState(false)
  const [items, setItems] = useState<LogProblem[]>([])
  const [error, setError] = useState('')

  const load = useCallback(async (): Promise<void> => {
    setError('')
    try {
      const result = await window.api.logs.recent(limit)
      setLoaded(true)
      if (!result.ok) { setError(apiErrorText(result)); return }
      setItems(result.value)
    } catch (thrown) {
      // The IPC wrapper turns a throw into an envelope; this is belt and braces so
      // a broken log channel cannot break the Settings page.
      setLoaded(true)
      setError(thrown instanceof Error ? thrown.message : String(thrown))
    }
  }, [limit])

  useEffect(() => { void load() }, [load])

  return (
    <div style={{ marginTop: token.paddingSM }}>
      <Space size={4} style={{ marginBottom: token.paddingXS }}>
        <Typography.Text strong style={{ fontSize: token.fontSizeSM }}>{t('settings.logs.recent')}</Typography.Text>
        <Button
          size="small"
          type="text"
          icon={<ReloadOutlined />}
          onClick={() => void load()}
          aria-label={t('common.refresh')}
        />
      </Space>

      {error !== '' && <Alert type="error" showIcon title={error} />}

      {error === '' && loaded && items.length === 0 && (
        <div style={{ color: token.colorTextTertiary, fontSize: token.fontSizeSM }}>{t('settings.logs.recentEmpty')}</div>
      )}

      {items.length > 0 && (
        <ul style={{ margin: 0, paddingInlineStart: token.padding, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {items.map((item, index) => (
            <li key={`${item.time}:${String(index)}`} style={{ fontSize: token.fontSizeSM, lineHeight: 1.5 }}>
              <Tag color={item.level === 'error' ? 'red' : 'gold'} style={{ marginInlineEnd: 6 }}>{item.level}</Tag>
              <Typography.Text type="secondary" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {item.time.slice(11, 19)}
              </Typography.Text>
              {item.domain !== undefined && (
                <Typography.Text type="secondary">{` · ${item.domain}`}</Typography.Text>
              )}
              <span style={{ marginInlineStart: 6, wordBreak: 'break-word' }}>{item.message}</span>
              {item.repeat !== undefined && (
                <Typography.Text type="secondary">{` ×${String(item.repeat + 1)}`}</Typography.Text>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

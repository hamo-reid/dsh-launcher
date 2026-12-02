/**
 * The screen a crashed view shows instead of a blank window.
 *
 * Presentational and exported on purpose: a server-render test can pin the copy
 * and the three actions without a DOM, which the class boundary next door
 * (the glue that catches and reports) cannot be.
 */
import { useState } from 'react'
import { Button, Result, Space, Typography, theme } from 'antd'
import { useTranslation } from 'react-i18next'

interface Props {
  /** The boundary's scope: a tab name, or `app` for the root one. */
  scope: string
  message: string
  /** Re-mount the crashed subtree. */
  onRetry: () => void
}

export default function ErrorFallback({ scope, message, onRetry }: Props): JSX.Element {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const [copied, setCopied] = useState(false)

  // Clipboard is best-effort: a failed copy must not interrupt the recovery path.
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(`[${scope}] ${message}`)
      setCopied(true)
    } catch { /* clipboard unavailable */ }
  }

  return (
    <div style={{ height: '100%', overflow: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: token.paddingLG }}>
      <Result
        status="error"
        title={t('error.boundary.title')}
        subTitle={t('error.boundary.desc')}
        extra={(
          <Space orientation="vertical" size={token.paddingSM} style={{ width: '100%', alignItems: 'center' }}>
            <Space wrap>
              <Button type="primary" onClick={onRetry}>{t('error.boundary.reload')}</Button>
              <Button onClick={() => void copy()}>{copied ? t('error.boundary.copied') : t('error.boundary.copy')}</Button>
              <Button onClick={() => void window.api.logs.reveal()}>{t('error.boundary.openLogs')}</Button>
            </Space>
            <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
              {t('error.boundary.scope', { scope })}
            </Typography.Text>
            <Typography.Paragraph
              type="secondary"
              style={{
                maxWidth: 640, marginBottom: 0, wordBreak: 'break-word',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                fontSize: token.fontSizeSM,
              }}
            >
              {message}
            </Typography.Paragraph>
          </Space>
        )}
      />
    </div>
  )
}

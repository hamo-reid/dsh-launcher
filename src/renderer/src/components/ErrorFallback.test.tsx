/**
 * The crash fallback, as rendered by `react-dom/server` — no DOM, no effects.
 *
 * What it pins is the RECOVERY PATH a person sees when a view throws: what
 * happened, where, and the three things they can do about it. The boundary that
 * produces this state is glue (it needs a live React root to catch), so the copy
 * and the actions are verified here instead.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import en from '../i18n/locales/en'
import ErrorFallback from './ErrorFallback.tsx'

const render = (): string => renderToStaticMarkup(
  <I18nextProvider i18n={i18next}>
    <ErrorFallback scope="plugins" message="Cannot read properties of undefined (reading 'value')" onRetry={() => {}} />
  </I18nextProvider>,
)

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    resources: { en },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  })
})

describe('the crash fallback', () => {
  it('says what happened and where', () => {
    const html = render()
    expect(html).toContain('This page hit an error')
    expect(html).toContain('Failed in: plugins')
  })

  it('offers all three recovery actions', () => {
    const html = render()
    expect(html).toContain('Reopen this page')
    expect(html).toContain('Copy error')
    expect(html).toContain('Open log folder')
  })

  it('shows the message the boundary caught, not a generic one', () => {
    expect(render()).toContain('Cannot read properties of undefined')
  })
})

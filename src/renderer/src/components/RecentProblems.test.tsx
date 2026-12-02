/**
 * The recent-problems block on the Settings page.
 *
 * A server render runs no effects, so what this pins is the block's SHELL: it
 * appears (title + refresh) even when the log channel has not answered yet, which
 * is exactly the state a person sees first.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import en from '../i18n/locales/en'
import RecentProblems from './RecentProblems.tsx'

const render = (): string => renderToStaticMarkup(
  <I18nextProvider i18n={i18next}>
    <RecentProblems />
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

describe('recent problems', () => {
  it('renders its shell before any log line arrives', () => {
    const html = render()
    expect(html).toContain('Recent problems')
    expect(html).toContain('Refresh')
  })

  it('does not try to load anything during a server render', () => {
    // No effects on the server: the block must not reach for `window.api` here.
    expect(render()).not.toContain('undefined')
  })
})

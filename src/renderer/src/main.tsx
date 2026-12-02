import React, { Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import './styles/global.css'
import { ThemeProvider } from './ThemeProvider.tsx'
import { initI18n } from './i18n'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { reportRendererError, toRendererErrorPayload } from './lib/errorReport.ts'

// Errors React's boundaries cannot see — event handlers, timers, rejected
// promises — still have to reach the archive: React only owns render/lifecycle.
window.addEventListener('error', (event) => {
  reportRendererError(toRendererErrorPayload(event.error ?? event.message, 'error', 'window'))
})
window.addEventListener('unhandledrejection', (event) => {
  reportRendererError(toRendererErrorPayload(event.reason, 'rejection', 'window'))
})

// Boot i18n (from persisted language) before first render.
void initI18n().then(() => {
  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
      <Suspense fallback={null}>
        <ThemeProvider>
          {/* Root boundary: the worst case is a recoverable card, never a blank window. */}
          <ErrorBoundary scope="app">
            <App />
          </ErrorBoundary>
        </ThemeProvider>
      </Suspense>
    </React.StrictMode>,
  )
})

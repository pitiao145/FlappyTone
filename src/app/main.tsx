import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import { initAnalytics } from '../analytics/client'
import AuthGate from './AuthGate.tsx'
import { watchWebViewShortfall } from './webViewShortfall.ts'

// Before the first render: the login gate's own events (auth screen, signup,
// magic-link login) and GameApp's first screen view are tracked from effects
// that run before any GameApp effect, and an event sent before this is lost.
// `waitForAccount`: nothing is sent until AuthGate (signed out) or
// `syncAccount()` (signed in) has settled the "Usage analytics" switch.
initAnalytics(undefined, { waitForAccount: true })

// Installed iPhone app: trim the home-bar padding when iOS's own web view
// already stops short of the screen bottom (see webViewShortfall.ts).
watchWebViewShortfall()

// Preview deploys only: the viewport diagnostics panel (viewportDiag.ts).
if (import.meta.env.VITE_VERCEL_ENV === 'preview') {
  void import('./viewportDiag.ts').then((m) => m.mountViewportDiag())
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate />
  </StrictMode>,
)

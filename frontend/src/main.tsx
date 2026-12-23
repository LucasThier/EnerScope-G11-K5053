import { LoadingState } from './components/ui/LoadingState'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

// The public entry has no session bootstrap and does not download the workspace.
// Ingresar is a document navigation to /login, where the application router takes over.
const Entry = lazy(() => window.location.pathname === '/' ? import('./landing/LandingPage') : import('./App'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<LoadingState what="página" fullScreen />}>
      <Entry />
    </Suspense>
  </StrictMode>,
)

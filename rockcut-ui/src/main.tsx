import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider, createBrowserRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import queryClient from './lib/queryClient'
import './index.css'
import App from './App.tsx'
import EnvBanner from './components/EnvBanner.tsx'
import UpdatePrompt from './components/UpdatePrompt.tsx'
import WidthReadout from './components/WidthReadout.tsx'
import AppErrorBoundary from './components/AppErrorBoundary.tsx'
import ThemeRoot from './ThemeRoot.tsx'

// D45: which build this is (VITE_BUILD_ID, if the build set one), for the update tests and devtools.
if (import.meta.env.VITE_BUILD_ID) document.documentElement.dataset.build = import.meta.env.VITE_BUILD_ID
// D51 (task 4669): the commit it was built from (VITE_GIT_SHA), the same way.
if (import.meta.env.VITE_GIT_SHA) document.documentElement.dataset.sha = import.meta.env.VITE_GIT_SHA

// D66 Stop 1 (6503): a data router, so a page can ask before leaving
// (`useBlocker`). One splat route: App's own <Routes> do the routing as before.
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <QueryClientProvider client={queryClient}>
        <ThemeRoot>
          <AppErrorBoundary>
            <App />
          </AppErrorBoundary>
          <EnvBanner />
          <UpdatePrompt />
          {/* D72 Stop 1: `?w=1` width readout (L1); Stop 5 removes it. */}
          <WidthReadout />
        </ThemeRoot>
      </QueryClientProvider>
    ),
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ApiError } from '@/api/client'
import { App } from '@/app/App'
import { ToastProvider } from '@/shared/ui/Toast'
import './index.css'

// Monitoramento de erros (Sentry): só carrega quando configurado no build.
const sentryDsn = import.meta.env.VITE_SENTRY_DSN as string | undefined
if (sentryDsn) {
  import('@sentry/react')
    .then((Sentry) => Sentry.init({ dsn: sentryDsn, environment: import.meta.env.MODE, dataCollection: { userInfo: false, cookies: false } }))
    .catch(() => undefined)
}

/** Sessão expirada em qualquer chamada: volta para a tela de login. */
const onError = (error: unknown) => {
  if (error instanceof ApiError && error.status === 401) {
    queryClient.setQueryData(['me'], null)
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)

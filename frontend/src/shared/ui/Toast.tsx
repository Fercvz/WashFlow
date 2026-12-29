import clsx from 'clsx'
import { CheckCircle2, CircleAlert, Undo2 } from 'lucide-react'
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

type ToastAction = { label: string; icon?: ReactNode; onClick: () => void }

type Toast = {
  id: number
  kind: 'success' | 'error'
  text: string
  undo?: () => void
  action?: ToastAction
  /** Avisos com a mesma etiqueta (ex.: a mesma OS) se substituem: só vale o último "Desfazer". */
  tag?: string
}

type ToastApi = {
  success: (text: string, undo?: () => void, action?: ToastAction, tag?: string) => void
  error: (text: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

/** Avisos rápidos. Com "Desfazer", o aviso fica alguns segundos para o toque de correção. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const seq = useRef(0)

  const remove = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), [])

  const push = useCallback(
    (toast: Omit<Toast, 'id'>) => {
      const id = ++seq.current
      setToasts((all) => [...all.filter((t) => !toast.tag || t.tag !== toast.tag).slice(-2), { ...toast, id }])
      setTimeout(() => remove(id), toast.action ? 12000 : toast.undo ? 7000 : toast.kind === 'error' ? 6000 : 3500)
    },
    [remove],
  )

  const api: ToastApi = {
    success: (text, undo, action, tag) => push({ kind: 'success', text, undo, action, tag }),
    error: (text) => push({ kind: 'error', text }),
  }

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={clsx(
              'pointer-events-auto flex w-full max-w-md flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-float animate-up',
              t.kind === 'success' ? 'bg-slate-900' : 'bg-red-600',
            )}
          >
            {t.kind === 'success' ? <CheckCircle2 className="size-6 shrink-0 text-emerald-400" /> : <CircleAlert className="size-6 shrink-0" />}
            <p className="min-w-0 flex-1 text-[15px] font-medium">{t.text}</p>
            {t.undo && (
              <button
                onClick={() => {
                  t.undo?.()
                  remove(t.id)
                }}
                className="flex h-11 items-center gap-1.5 rounded-xl bg-white/15 px-4 font-bold hover:bg-white/25"
              >
                <Undo2 className="size-5" /> Desfazer
              </button>
            )}
            {/* Próximo passo do aviso: botão grande, na largura toda, embaixo do texto. */}
            {t.action && (
              <button
                onClick={() => {
                  t.action?.onClick()
                  remove(t.id)
                }}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-lg font-bold text-white hover:bg-emerald-800"
              >
                {t.action.icon} {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('ToastProvider ausente')
  return ctx
}

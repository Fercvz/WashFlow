import clsx from 'clsx'
import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Janela que sobe da parte de baixo (no celular) ou aparece no centro (tablet/computador). */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
  subtitle,
  icon,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  /** Linha menor embaixo do título. */
  subtitle?: string
  /** Ícone em destaque ao lado do título. */
  icon?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={clsx(
          'relative flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-float animate-up sm:rounded-3xl',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
      >
        {icon ? (
          <div className="rounded-t-3xl bg-slate-50 px-5 pt-2 pb-4 sm:px-6 sm:pt-5">
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-300 sm:hidden" aria-hidden="true" />
            <div className="flex items-center gap-4">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-brand-100 text-brand-600">{icon}</span>
              <div className="min-w-0 flex-1">
                <h2 className="text-2xl leading-tight font-extrabold tracking-tight">{title}</h2>
                {subtitle && <p className="text-base text-slate-500">{subtitle}</p>}
              </div>
              <button onClick={onClose} aria-label="Fechar" className="grid size-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-200/60">
                <X className="size-7" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
            <div className="min-w-0">
              <h2 className="text-xl font-bold">{title}</h2>
              {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
            </div>
            <button onClick={onClose} aria-label="Fechar" className="grid size-10 place-items-center rounded-full text-slate-500 hover:bg-slate-100">
              <X className="size-6" />
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="border-t border-line px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

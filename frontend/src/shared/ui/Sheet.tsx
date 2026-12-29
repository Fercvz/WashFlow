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
  full,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  /** Ocupa a tela inteira em qualquer aparelho. */
  full?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  // Tela inteira no tablet/computador: o conteúdo fica numa coluna no meio.
  const inner = full ? 'mx-auto w-full max-w-2xl' : undefined
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={clsx(
          'relative flex w-full flex-col bg-white animate-up',
          full ? 'h-full pt-[env(safe-area-inset-top)]' : 'max-h-[92vh] rounded-t-3xl shadow-float sm:rounded-3xl',
          !full && (wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'),
        )}
      >
        <div className={clsx('border-b border-line', full ? 'px-4 py-3' : 'px-6 py-4')}>
          <div className={clsx('flex items-center justify-between gap-4', inner)}>
            <h2 className="text-xl font-bold">{title}</h2>
            <button onClick={onClose} aria-label="Fechar" className="grid size-10 place-items-center rounded-full text-slate-500 hover:bg-slate-100">
              <X className="size-6" />
            </button>
          </div>
        </div>
        <div className={clsx('flex-1 overflow-y-auto', full ? 'overscroll-contain p-4' : 'px-6 py-5')}>
          <div className={inner}>{children}</div>
        </div>
        {footer && (
          <div className={clsx('border-t border-line py-4 pb-[max(1rem,env(safe-area-inset-bottom))]', full ? 'px-4' : 'px-6')}>
            <div className={inner}>{footer}</div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

import clsx from 'clsx'
import { CircleCheck, CircleX, Hourglass, Loader, Sparkles, Wallet, type LucideIcon } from 'lucide-react'

/** As seis situações, com a mesma cor e o mesmo ícone em todas as telas. */
export type StatusKind = 'waiting' | 'progress' | 'ready' | 'done' | 'receivable' | 'cancelled'

export const STATUS_STYLE: Record<StatusKind, { className: string; icon: LucideIcon }> = {
  waiting: { className: 'bg-slate-100 text-slate-600', icon: Hourglass },
  progress: { className: 'bg-brand-50 text-brand-700', icon: Loader },
  ready: { className: 'bg-cyan-50 text-cyan-700', icon: Sparkles },
  done: { className: 'bg-green-50 text-green-700', icon: CircleCheck },
  receivable: { className: 'bg-orange-50 text-orange-700', icon: Wallet },
  cancelled: { className: 'bg-red-50 text-red-700', icon: CircleX },
}

/** Selo de situação: fundo suave, texto forte e ícone, para bater o olho e saber. */
export function StatusPill({ kind, children, size = 'md', className }: { kind: StatusKind; children: string; size?: 'md' | 'lg'; className?: string }) {
  const { className: tone, icon: Icon } = STATUS_STYLE[kind]
  return (
    <span
      className={clsx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-lg font-semibold whitespace-nowrap',
        size === 'lg' ? 'px-3 py-1.5 text-base' : 'px-2 py-1 text-sm',
        tone,
        className,
      )}
    >
      <Icon className={size === 'lg' ? 'size-5' : 'size-4'} />
      {children}
    </span>
  )
}

import clsx from 'clsx'
import { ArrowLeft, ChevronRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card } from './primitives'

/**
 * Padrão de tela do WashFlow. Toda tela é montada com estas peças, sempre do mesmo jeito:
 *  - PageTitle: título grande; nas telas de detalhe, botão de voltar quadrado à esquerda.
 *  - Stat: número da tela (ícone colorido + rótulo, valor grande, nota pequena).
 *  - CardHeader: topo de um cartão (ícone colorido, título, explicação curta, ação à direita).
 *  - List + ListRow: lista num cartão só, com divisórias; a linha tocável tem a seta à direita.
 */

/** Cores dos ícones por assunto (fixas no app todo). */
export const ICON_TONES = {
  brand: 'bg-brand-50 text-brand-700',
  subscription: 'bg-violet-100 text-violet-700',
  package: 'bg-cyan-100 text-cyan-800',
  loyalty: 'bg-rose-100 text-rose-700',
  money: 'bg-orange-50 text-orange-600',
  done: 'bg-green-50 text-green-700',
  neutral: 'bg-slate-100 text-slate-600',
} as const
export type IconTone = keyof typeof ICON_TONES

export function IconTile({ icon: Icon, tone = 'brand', size = 'md' }: { icon: LucideIcon; tone?: IconTone; size?: 'sm' | 'md' }) {
  return (
    <span className={clsx('grid shrink-0 place-items-center rounded-xl', size === 'sm' ? 'size-9' : 'size-11', ICON_TONES[tone])}>
      <Icon className={size === 'sm' ? 'size-5' : 'size-6'} />
    </span>
  )
}

export function PageTitle({ title, subtitle, back, action }: { title: ReactNode; subtitle?: ReactNode; back?: string; action?: ReactNode }) {
  const navigate = useNavigate()
  return (
    <div className="mb-5 flex items-center gap-3">
      {back && (
        <button
          type="button"
          onClick={() => navigate(back)}
          aria-label="Voltar"
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-slate-600 shadow-sm ring-1 ring-line active:scale-[0.97]"
        >
          <ArrowLeft className="size-6" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-extrabold tracking-tight break-words lg:text-3xl">{title}</h1>
        {subtitle && <p className="text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Stat({
  icon: Icon,
  tone = 'brand',
  label,
  value,
  note,
  warn,
  onClick,
  centered,
}: {
  icon: LucideIcon
  tone?: IconTone
  label: string
  value: string
  note?: ReactNode
  warn?: boolean
  onClick?: () => void
  /** Três lado a lado no celular: ícone em cima, tudo centralizado (como era na tela do cliente). */
  centered?: boolean
}) {
  const centeredBody = (
    <Card className={clsx('flex h-full min-w-0 flex-col items-center gap-1 px-2 py-3 text-center sm:p-4', warn && 'ring-2 ring-orange-200', onClick && 'transition active:bg-slate-50')}>
      <span className={clsx('grid size-8 shrink-0 place-items-center rounded-lg', ICON_TONES[warn ? 'money' : tone])}>
        <Icon className="size-5" />
      </span>
      <span className="w-full truncate text-xs text-muted sm:text-sm">{label}</span>
      <span className={clsx('tabular w-full truncate text-[15px] font-extrabold sm:text-xl', warn && 'text-orange-700')} title={value}>
        {value}
      </span>
      {note && <span className="w-full text-xs leading-tight text-muted sm:text-sm">{note}</span>}
    </Card>
  )
  // Tamanho compacto (o mesmo dos cartões da tela Hoje): ícone pequeno junto do nome.
  const body = (
    <Card className={clsx('flex h-full min-w-0 flex-col gap-1 p-3.5 text-left sm:p-5', warn && 'ring-2 ring-orange-200', onClick && 'transition active:bg-slate-50')}>
      <span className="flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap text-slate-500">
        <span className={clsx('grid size-6 shrink-0 place-items-center rounded-lg', ICON_TONES[warn ? 'money' : tone])}>
          <Icon className="size-3.5" />
        </span>
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <span className={clsx('tabular truncate text-xl font-extrabold tracking-tight sm:text-2xl', warn && 'text-orange-700')} title={value}>
        {value}
      </span>
      {note && <span className="truncate text-sm text-muted">{note}</span>}
    </Card>
  )
  const card = centered ? centeredBody : body
  return onClick ? (
    <button type="button" onClick={onClick} className="min-w-0 text-left">
      {card}
    </button>
  ) : (
    card
  )
}

export function CardHeader({ icon, tone, title, text, action }: { icon: LucideIcon; tone?: IconTone; title: ReactNode; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 p-4 sm:p-5">
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{title}</p>
        {text && <p className="text-sm text-muted">{text}</p>}
      </div>
      {action}
    </div>
  )
}

export function List({ children, className }: { children: ReactNode; className?: string }) {
  return <Card className={clsx('divide-y divide-line overflow-hidden', className)}>{children}</Card>
}

export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  onClick,
  muted,
}: {
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  trailing?: ReactNode
  onClick?: () => void
  muted?: boolean
}) {
  const inner = (
    <>
      {leading}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-bold">{title}</span>
        {subtitle && <span className="truncate text-sm text-muted">{subtitle}</span>}
      </span>
      {trailing && <span className="flex shrink-0 flex-col items-end gap-1 text-right">{trailing}</span>}
      {onClick && <ChevronRight className="size-5 shrink-0 text-slate-300" />}
    </>
  )
  const cls = clsx('flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left sm:px-5', muted && 'opacity-55')
  return onClick ? (
    <button type="button" onClick={onClick} className={clsx(cls, 'hover:bg-slate-50 active:bg-slate-50')}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  )
}

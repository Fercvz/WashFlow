import clsx from 'clsx'
import { Loader2 } from 'lucide-react'
import type { HTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react'

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx('rounded-2xl bg-white shadow-card ring-1 ring-slate-900/[0.04]', className)} {...rest} />
}

type Tone = 'progress' | 'ready' | 'done' | 'receivable' | 'neutral' | 'danger' | 'brand'
const TONES: Record<Tone, string> = {
  progress: 'bg-brand-50 text-brand-700 ring-brand-200',
  ready: 'bg-cyan-50 text-cyan-700 ring-cyan-200',
  done: 'bg-green-50 text-green-700 ring-green-200',
  receivable: 'bg-orange-50 text-orange-700 ring-orange-200',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
  danger: 'bg-red-50 text-red-700 ring-red-200',
  brand: 'bg-brand-600 text-white ring-brand-600',
}

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset', TONES[tone], className)}>
      {children}
    </span>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('animate-spin text-brand-600', className ?? 'size-6')} />
}

export function PageLoader() {
  return (
    <div className="flex h-full min-h-[40vh] items-center justify-center">
      <Spinner className="size-8" />
    </div>
  )
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-600">{icon}</div>
      <p className="text-lg font-semibold">{title}</p>
      {text && <p className="max-w-sm text-muted">{text}</p>}
      {action}
    </div>
  )
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  hint?: string
  error?: string | null
  big?: boolean
  /** Rótulo e campo na mesma linha (o campo fica à direita, com largura fixa). */
  inline?: boolean
}

export function Field({ label, hint, error, big, inline, className, id, ...rest }: FieldProps) {
  const inputId = id ?? `f-${label.replace(/\s+/g, '-').toLowerCase()}`
  if (inline)
    return (
      <label htmlFor={inputId} className={clsx('flex items-center gap-3', className)}>
        <span className="min-w-0 flex-1 text-sm font-semibold text-slate-700">
          {label}
          {hint && <span className="ml-1.5 font-normal text-muted">{hint}</span>}
        </span>
        <input
          id={inputId}
          {...rest}
          className={clsx(
            'h-11 w-32 shrink-0 rounded-xl bg-white px-3 text-right text-base ring-1 ring-line transition placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500',
            error && 'ring-2 ring-red-400',
          )}
        />
      </label>
    )
  return (
    <label htmlFor={inputId} className={clsx('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      <input
        id={inputId}
        {...rest}
        className={clsx(
          'w-full rounded-xl bg-white px-4 ring-1 ring-line transition placeholder:text-slate-400',
          'focus:ring-2 focus:ring-brand-500',
          big ? 'h-14 text-lg' : 'h-12 text-base',
          error && 'ring-2 ring-red-400',
        )}
      />
      {error ? <span className="text-sm text-red-600">{error}</span> : hint && <span className="text-sm text-muted">{hint}</span>}
    </label>
  )
}

export function TextArea({ label, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className={clsx('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      <textarea
        {...rest}
        className="min-h-24 w-full rounded-xl bg-white px-4 py-3 text-base ring-1 ring-line placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500"
      />
    </label>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[15px] font-bold tracking-wide text-slate-500 uppercase">{children}</h2>
      {action}
    </div>
  )
}

/** Placa desenhada como a placa real: faixa azul em cima, letras grandes. */
export function PlateBadge({ plate, size = 'md' }: { plate: string | null | undefined; size?: 'sm' | 'card' | 'md' | 'lg' }) {
  const noPlate = !plate || plate.startsWith('Sem placa')
  const sizes = {
    sm: 'text-sm px-2 pt-2.5 pb-0.5 min-w-[84px]',
    card: 'text-sm px-1.5 pt-2.5 pb-0.5 min-w-[84px] min-[390px]:min-w-[104px] min-[390px]:px-2 min-[390px]:text-base',
    md: 'text-lg px-3 pt-3 pb-1 min-w-[112px]',
    lg: 'text-3xl px-5 pt-5 pb-2 min-w-[190px]',
  }
  if (noPlate) {
    return <span className="inline-flex items-center rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600">Sem placa</span>
  }
  return (
    <span
      className={clsx(
        'relative inline-flex items-center justify-center overflow-hidden rounded-lg bg-white font-bold text-slate-900 ring-[1.5px] ring-slate-800',
        size === 'card' ? 'tracking-[0.06em] whitespace-nowrap' : 'font-mono tracking-[0.12em]',
        sizes[size],
      )}
    >
      <span className={clsx('absolute inset-x-0 top-0 bg-[#1E40AF]', size === 'lg' ? 'h-3.5' : size === 'md' ? 'h-2' : 'h-1.5')} />
      {plate}
    </span>
  )
}

export function Logo({ light }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/icon.svg" alt="" className="size-9 rounded-xl shadow-sm" />
      <span className={clsx('text-xl font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>
        Wash<span className={light ? 'text-aqua-400' : 'text-brand-600'}>Flow</span>
      </span>
    </div>
  )
}

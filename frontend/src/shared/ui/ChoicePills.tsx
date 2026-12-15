import clsx from 'clsx'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'

export type Choice<T extends string> = { value: T; label: string }

/** Botão de escolha do app (filtros, janelas, entrada): o escolhido fica azul cheio com ✓. */
export function Pill({ on, onClick, children, className }: { on: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={clsx(
        'flex min-h-12 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-center text-[15px] leading-tight font-semibold transition active:scale-[0.98]',
        on ? 'bg-brand-600 text-white' : 'bg-white text-slate-700 ring-1 ring-line',
        className,
      )}
    >
      {on && <Check className="size-4 shrink-0" strokeWidth={3} />}
      <span className="min-w-0">{children}</span>
    </button>
  )
}

/** Rótulo dos campos e das escolhas (o mesmo do Field). */
export function ChoiceLabel({ children }: { children: ReactNode }) {
  return <span className="text-sm font-semibold text-slate-700">{children}</span>
}

/** Escolha de uma opção entre poucas: botões em grade, o escolhido fica azul cheio. */
export function ChoicePills<T extends string>({
  label,
  options,
  value,
  onChange,
  row,
}: {
  label: string
  options: Choice<T>[]
  value: T
  onChange: (v: T) => void
  /** Todas as opções numa linha só, do mesmo tamanho. */
  row?: boolean
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-1.5">
      <ChoiceLabel>{label}</ChoiceLabel>
      <div className={row ? 'grid auto-cols-fr grid-flow-col gap-2' : 'grid grid-cols-2 gap-2 sm:grid-cols-3'}>
        {options.map((o) => (
          <Pill key={o.value} on={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </Pill>
        ))}
      </div>
    </div>
  )
}

export type Gender = '' | 'F' | 'M'

export const GENDER_OPTIONS: Choice<Gender>[] = [
  { value: 'M', label: 'Homem' },
  { value: 'F', label: 'Mulher' },
]

/** Sexo do cliente (opcional, tocar de novo desmarca): serve para promoções e campanhas. */
export function GenderPicker({ value, onChange }: { value: Gender; onChange: (v: Gender) => void }) {
  return <ChoicePills row label="Sexo (opcional)" options={GENDER_OPTIONS} value={value} onChange={(v) => onChange(v === value ? '' : v)} />
}

export const genderOf = (v: string | null | undefined): Gender => (v === 'F' || v === 'M' ? v : '')
export const genderLabel = (v: string | null | undefined) => (v === 'F' ? 'Mulher' : v === 'M' ? 'Homem' : null)

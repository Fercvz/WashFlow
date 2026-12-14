import clsx from 'clsx'
import { Check } from 'lucide-react'

export type Choice<T extends string> = { value: T; label: string }

/** Escolha de uma opção entre poucas: botões lado a lado, o escolhido fica azul cheio. */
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
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      <div className={row ? 'grid auto-cols-fr grid-flow-col gap-2' : 'flex flex-wrap gap-2'}>
        {options.map((o) => {
          const on = o.value === value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={clsx(
                'flex h-14 min-w-0 items-center justify-center gap-2 rounded-xl px-4 font-semibold transition active:scale-[0.98]',
                on ? 'bg-brand-600 text-white shadow-[0_6px_16px_-8px_rgb(27_89_237/0.7)]' : 'bg-white text-slate-700 ring-1 ring-line hover:bg-slate-50',
              )}
            >
              {on && <Check className="size-5 shrink-0" strokeWidth={3} />}
              <span className="truncate">{o.label}</span>
            </button>
          )
        })}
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

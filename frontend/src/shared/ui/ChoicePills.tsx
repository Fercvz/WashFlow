import clsx from 'clsx'
import { Check } from 'lucide-react'

export type Choice<T extends string> = { value: T; label: string }

/** Escolha de uma opção entre poucas, lado a lado, com a bolinha de marcar. */
export function ChoicePills<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Choice<T>[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      <div className="flex flex-wrap gap-2">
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
                'flex h-14 items-center gap-2 rounded-xl px-4 font-semibold transition',
                on ? 'bg-brand-50 text-brand-800 ring-2 ring-brand-500' : 'bg-white text-slate-700 ring-1 ring-line',
              )}
            >
              <span className={clsx('grid size-5 place-items-center rounded-full', on ? 'bg-brand-600 text-white' : 'ring-2 ring-slate-300')}>
                {on && <Check className="size-3.5" strokeWidth={3} />}
              </span>
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export type Gender = '' | 'F' | 'M'

export const GENDER_OPTIONS: Choice<Gender>[] = [
  { value: 'F', label: 'Mulher' },
  { value: 'M', label: 'Homem' },
  { value: '', label: 'Não informar' },
]

/** Sexo do cliente (opcional): serve para promoções e campanhas com público. */
export function GenderPicker({ value, onChange }: { value: Gender; onChange: (v: Gender) => void }) {
  return <ChoicePills label="Sexo (opcional)" options={GENDER_OPTIONS} value={value} onChange={onChange} />
}

export const genderOf = (v: string | null | undefined): Gender => (v === 'F' || v === 'M' ? v : '')
export const genderLabel = (v: string | null | undefined) => (v === 'F' ? 'Mulher' : v === 'M' ? 'Homem' : null)

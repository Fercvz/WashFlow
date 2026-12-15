import clsx from 'clsx'
import { Check, FilterX, Search, SlidersHorizontal, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'

/** Peças únicas de filtro do app: o mesmo botão, a mesma janela e a mesma faixa de "Filtro aplicado"
 *  em todas as listas (Clientes, Clube, Ordens). */

export function FilterPill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={clsx(
        'flex min-h-12 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-center text-[15px] leading-tight font-semibold transition active:scale-[0.98]',
        on ? 'bg-brand-600 text-white' : 'bg-white text-slate-700 ring-1 ring-line',
      )}
    >
      {on && <Check className="size-4 shrink-0" strokeWidth={3} />}
      <span className="min-w-0">{children}</span>
    </button>
  )
}

/** Um bloco da janela de filtros: título em caixa alta e o conteúdo. */
export function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 py-5 first:pt-0 last:pb-0">
      <h3 className="text-sm font-bold tracking-wide text-slate-500 uppercase">{title}</h3>
      {children}
    </section>
  )
}

export function FilterGroup<T>({
  title,
  options,
  value,
  onChange,
  cols = 2,
}: {
  title: string
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  /** Colunas no celular: 3 para opções curtas, 2 para frases. */
  cols?: 2 | 3
}) {
  return (
    <FilterSection title={title}>
      <div role="radiogroup" aria-label={title} className={clsx('grid gap-2', cols === 3 ? 'grid-cols-3' : 'grid-cols-2', 'sm:grid-cols-3')}>
        {options.map((o) => (
          <FilterPill key={String(o.value)} on={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </FilterPill>
        ))}
      </div>
    </FilterSection>
  )
}

/** Campo da janela de filtros (texto, data, número), na mesma altura das opções. */
export const filterField =
  'h-12 w-full min-w-0 rounded-xl bg-white px-3 text-base font-medium ring-1 ring-line placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500 focus:outline-none'

/** Rodapé da janela: Limpar à esquerda e "Ver N ..." aplicando. */
export function FilterFooter({ onClear, onApply, label }: { onClear: () => void; onApply: () => void; label: string }) {
  return (
    <div className="flex gap-2">
      <Button size="lg" variant="secondary" onClick={onClear} icon={<FilterX className="size-5" />}>
        Limpar
      </Button>
      <Button size="lg" className="min-w-0 flex-1" onClick={onApply}>
        {label}
      </Button>
    </div>
  )
}

/** Botão quadrado de filtro, ao lado da busca. Fica azul e com o número quando há filtro. */
export function FilterButton({ active, onClick }: { active: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={active ? `Filtros (${active})` : 'Filtros'}
      className={clsx(
        'relative grid size-12 shrink-0 place-items-center rounded-xl ring-1 transition active:scale-[0.97]',
        active ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-brand-600 ring-line',
      )}
    >
      <SlidersHorizontal className="size-6" />
      {active > 0 && (
        <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-white text-xs font-bold text-brand-700 ring-1 ring-brand-200">
          {active}
        </span>
      )}
    </button>
  )
}

/** Faixa azul com o que está filtrado: tocar num item tira só ele; Limpar tira tudo. */
export function ActiveFilters({
  shown,
  total,
  chips,
  onClear,
  onRemove,
}: {
  shown: number
  total: number
  chips: { key: string; label: string }[]
  onClear: () => void
  onRemove: (key: string) => void
}) {
  if (!chips.length) return null
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-brand-50 p-3 ring-1 ring-brand-200" role="status">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-brand-800">
          Filtro aplicado: {shown} de {total}
        </p>
        <button type="button" onClick={onClear} className="flex h-10 items-center gap-1 rounded-lg px-2 font-semibold text-brand-700 hover:bg-brand-100">
          <FilterX className="size-4" /> Limpar
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onRemove(c.key)}
            className="flex h-9 items-center gap-1 rounded-full bg-white px-3 text-sm font-semibold text-brand-800 ring-1 ring-brand-200"
            aria-label={`Tirar filtro ${c.label}`}
          >
            {c.label} <X className="size-3.5" />
          </button>
        ))}
      </div>
    </div>
  )
}

/** Busca da lista, sempre ao lado do botão de filtro. */
export function SearchField({ value, onChange, placeholder, label = 'Buscar' }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string }) {
  return (
    <label className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="h-12 w-full rounded-xl bg-white pr-3 pl-10 text-base ring-1 ring-line placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500 focus:outline-none"
      />
    </label>
  )
}

import clsx from 'clsx'
import { Check, FilterX, SlidersHorizontal, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/shared/ui/Button'
import { Sheet } from '@/shared/ui/Sheet'
import {
  applyClub,
  AWAY_OPTIONS,
  CLUB_OPTIONS,
  clearChip,
  EMPTY_FILTER,
  filterChips,
  MISSING_OPTIONS,
  SORT_OPTIONS,
  type ClubFilter,
  type ClubRow,
  type ClubScope,
} from './club'

export type Names = { plans: { id: string; name: string }[]; packages: { id: string; name: string }[]; loyalty: boolean }

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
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

function Group<T>({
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
    <section className="flex flex-col gap-2 py-5 first:pt-0 last:pb-0">
      <h3 className="text-sm font-bold tracking-wide text-slate-500 uppercase">{title}</h3>
      <div role="radiogroup" aria-label={title} className={clsx('grid gap-2', cols === 3 ? 'grid-cols-3' : 'grid-cols-2', 'sm:grid-cols-3')}>
        {options.map((o) => (
          <Pill key={String(o.value)} on={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </Pill>
        ))}
      </div>
    </section>
  )
}

/** Tela de filtros: escolhe tudo e só aplica no OK (a lista de trás não muda enquanto escolhe). */
export function FilterSheet({
  open,
  onClose,
  value,
  onApply,
  rows,
  scope,
  names,
  manager = true,
}: {
  open: boolean
  onClose: () => void
  value: ClubFilter
  onApply: (f: ClubFilter) => void
  rows: ClubRow[]
  scope: ClubScope
  names: Names
  /** Dono: filtra e ordena por quem deve. A equipe não vê cobrança. */
  manager?: boolean
}) {
  const [draft, setDraft] = useState(value)
  const [lastOpen, setLastOpen] = useState(open)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) setDraft(value)
  }
  const set = (p: Partial<ClubFilter>) => setDraft((d) => ({ ...d, ...p }))
  const count = applyClub(rows, draft, scope).length
  const all = scope.kind === 'all'
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filtros"
      footer={
        <div className="flex gap-2">
          <Button size="lg" variant="secondary" onClick={() => setDraft(EMPTY_FILTER)} icon={<FilterX className="size-5" />}>
            Limpar
          </Button>
          <Button size="lg" className="flex-1" onClick={() => (onApply(draft), onClose())}>
            {count === 1 ? 'Ver 1 cliente' : `Ver ${count} clientes`}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col divide-y divide-line">
        {all && <Group title="Clube" options={CLUB_OPTIONS} value={draft.club} onChange={(club) => set({ club })} />}
        {all && names.plans.length > 0 && (
          <Group
            title="Assinatura"
            options={[{ value: '', label: 'Todas' }, ...names.plans.map((p) => ({ value: p.id, label: p.name }))]}
            value={draft.subscriptionPlanId}
            onChange={(subscriptionPlanId) => set({ subscriptionPlanId })}
          />
        )}
        {all && names.packages.length > 0 && (
          <Group
            title="Pacote"
            options={[{ value: '', label: 'Todos' }, ...names.packages.map((p) => ({ value: p.id, label: p.name }))]}
            value={draft.packagePlanId}
            onChange={(packagePlanId) => set({ packagePlanId })}
          />
        )}
        {names.loyalty && (
          <Group
            title="Fidelidade: faltam para a grátis"
            cols={3}
            options={[{ value: null as number | null, label: 'Tanto faz' }, ...MISSING_OPTIONS.map((n) => ({ value: n as number | null, label: n === 1 ? 'Só 1' : `Até ${n}` }))]}
            value={draft.loyaltyMissingMax}
            onChange={(loyaltyMissingMax) => set({ loyaltyMissingMax })}
          />
        )}
        {manager && <Group
          title="Pagamento"
          options={[
            { value: '' as ClubFilter['debt'], label: 'Todos' },
            { value: 'yes' as ClubFilter['debt'], label: 'Devendo' },
            { value: 'no' as ClubFilter['debt'], label: 'Em dia' },
          ]}
          value={draft.debt}
          onChange={(debt) => set({ debt })}
          cols={3}
        />}
        <Group
          title="Sem vir há"
          options={[{ value: null as number | null, label: 'Tanto faz' }, ...AWAY_OPTIONS.map((n) => ({ value: n as number | null, label: `+${n} dias` }))]}
          value={draft.awayDays}
          onChange={(awayDays) => set({ awayDays })}
          cols={3}
        />
        <Group
          title="Sexo"
          options={[
            { value: '' as ClubFilter['gender'], label: 'Todos' },
            { value: 'M' as ClubFilter['gender'], label: 'Homens' },
            { value: 'F' as ClubFilter['gender'], label: 'Mulheres' },
          ]}
          value={draft.gender}
          onChange={(gender) => set({ gender })}
          cols={3}
        />
        <Group title="Ordenar a lista" options={manager ? SORT_OPTIONS : SORT_OPTIONS.filter((o) => o.value !== 'debt')} value={draft.sort} onChange={(sort) => set({ sort })} />
      </div>
    </Sheet>
  )
}

/** Botão "Filtros" com a contagem e, quando há filtro, a faixa azul que deixa claro o que está aplicado. */
export function FilterBar({
  value,
  onChange,
  onOpen,
  shown,
  total,
  names,
  children,
}: {
  value: ClubFilter
  onChange: (f: ClubFilter) => void
  onOpen: () => void
  shown: number
  total: number
  names: Names
  children?: ReactNode
}) {
  const chips = filterChips(value, {
    plan: (id) => names.plans.find((p) => p.id === id)?.name ?? 'assinatura',
    pkg: (id) => names.packages.find((p) => p.id === id)?.name ?? 'pacote',
  })
  return (
    <div className="flex flex-col gap-2">
      {children ? (
        <div className="flex items-center gap-2">
          {children}
          <button
            type="button"
            onClick={onOpen}
            aria-label={chips.length ? `Filtros (${chips.length})` : 'Filtros'}
            className={clsx(
              'relative grid size-12 shrink-0 place-items-center rounded-xl ring-1 transition active:scale-[0.97]',
              chips.length ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-brand-600 ring-line',
            )}
          >
            <SlidersHorizontal className="size-6" />
            {chips.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-white text-xs font-bold text-brand-700 ring-1 ring-brand-200">
                {chips.length}
              </span>
            )}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Button variant={chips.length ? 'primary' : 'secondary'} onClick={onOpen} icon={<SlidersHorizontal className="size-5" />}>
            Filtros{chips.length ? ` (${chips.length})` : ''}
          </Button>
        </div>
      )}
      {chips.length > 0 && (
        <div className="flex flex-col gap-2 rounded-2xl bg-brand-50 p-3 ring-1 ring-brand-200" role="status">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-brand-800">
              Filtro aplicado: {shown} de {total}
            </p>
            <button type="button" onClick={() => onChange(EMPTY_FILTER)} className="flex h-10 items-center gap-1 rounded-lg px-2 font-semibold text-brand-700 hover:bg-brand-100">
              <FilterX className="size-4" /> Limpar
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => onChange(clearChip(value, c.key))}
                className="flex h-9 items-center gap-1 rounded-full bg-white px-3 text-sm font-semibold text-brand-800 ring-1 ring-brand-200"
                aria-label={`Tirar filtro ${c.label}`}
              >
                {c.label} <X className="size-3.5" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

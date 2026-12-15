import { useState, type ReactNode } from 'react'
import { ActiveFilters, FilterButton, FilterFooter, FilterGroup as Group } from '@/shared/ui/Filters'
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
        <FilterFooter
          onClear={() => setDraft(EMPTY_FILTER)}
          onApply={() => (onApply(draft), onClose())}
          label={count === 1 ? 'Ver 1 cliente' : `Ver ${count} clientes`}
        />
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
  /** A busca da lista, ao lado do botão. */
  children: ReactNode
}) {
  const chips = filterChips(value, {
    plan: (id) => names.plans.find((p) => p.id === id)?.name ?? 'assinatura',
    pkg: (id) => names.packages.find((p) => p.id === id)?.name ?? 'pacote',
  })
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {children}
        <FilterButton active={chips.length} onClick={onOpen} />
      </div>
      <ActiveFilters
        shown={shown}
        total={total}
        chips={chips}
        onClear={() => onChange(EMPTY_FILTER)}
        onRemove={(key) => onChange(clearChip(value, key as Parameters<typeof clearChip>[1]))}
      />
    </div>
  )
}

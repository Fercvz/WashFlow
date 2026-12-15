import clsx from 'clsx'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { ActiveFilters, FilterButton, FilterFooter, FilterGroup, FilterPill, FilterSection, filterField, SearchField } from './Filters'
import { Sheet } from './Sheet'
import {
  applyFilters,
  applySort,
  datePreset,
  filterLabel,
  nextSort,
  type Filters,
  type FilterColumn,
  type Range,
  type Sort,
} from './tableFilters'

export interface Column<T> extends FilterColumn<T> {
  title: string
  render?: (row: T) => ReactNode
  align?: 'left' | 'right' | 'center'
  /** Largura mínima da coluna, para a tabela não espremer no celular. */
  minWidth?: number
}

/** Tabela com título, ordenação e filtro em cada coluna. Os filtros ficam com a página
 *  (controlados), para que um filtro possa ir ao servidor (coluna `remote`). */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  filters,
  onFiltersChange,
  onRowClick,
  empty,
  footer,
  initialSort = null,
  mobileCard,
  hideFilters,
  mobileSearch,
}: {
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T) => string
  filters: Filters
  onFiltersChange: (f: Filters) => void
  onRowClick?: (row: T) => void
  empty: ReactNode
  footer?: ReactNode
  initialSort?: Sort
  /** No celular, cada linha vira um cartão (a tabela larga não cabe na tela). */
  mobileCard?: (row: T) => ReactNode
  /** A página tem a própria tela de filtros: a tabela só ordena e mostra. */
  hideFilters?: boolean
  /** No celular: busca e botão de filtro em cima da lista, a contagem logo abaixo, e cartões soltos. */
  mobileSearch?: { value: string; onChange: (v: string) => void; placeholder: string; count: (n: number) => string; apply?: (n: number) => string }
}) {
  const [sort, setSort] = useState<Sort>(initialSort)
  const [showFilters, setShowFilters] = useState(false)
  const visible = useMemo(() => applySort(applyFilters(rows, columns, filters), columns, sort), [rows, columns, filters, sort])
  const align = (c: Column<T>) => (c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left')

  const activeChips = hideFilters
    ? []
    : columns.flatMap((c) => {
        const label = c.filter && filterLabel(c.title, c.filter, filters[c.key])
        return label ? [{ key: c.key, label }] : []
      })

  // Busca + o mesmo botão de filtro do app (celular e computador); a janela de filtros abre por cima.
  const toolbar = (mobileSearch || !hideFilters) && (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {mobileSearch ? (
          <div className="flex min-w-0 flex-1">
            <SearchField value={mobileSearch.value} onChange={mobileSearch.onChange} placeholder={mobileSearch.placeholder} />
          </div>
        ) : (
          <p className="flex-1 text-muted">{visible.length === rows.length ? `${rows.length} na lista` : `${visible.length} de ${rows.length} na lista`}</p>
        )}
        {!hideFilters && <FilterButton active={activeChips.length} onClick={() => setShowFilters(true)} />}
      </div>
      {mobileSearch && <p className="text-muted">{mobileSearch.count(visible.length)}</p>}
      <ActiveFilters
        shown={visible.length}
        total={rows.length}
        chips={activeChips}
        onClear={() => onFiltersChange({})}
        onRemove={(key) => onFiltersChange({ ...filters, [key]: undefined })}
      />
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
    {toolbar}
    <div className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-900/[0.05]">
      {mobileCard && (
        <ul className="divide-y divide-line md:hidden">
          {visible.map((row) => (
            <li key={rowKey(row)}>
              {onRowClick ? (
                <button onClick={() => onRowClick(row)} className={clsx('flex w-full items-center gap-2 text-left active:bg-slate-50', mobileSearch ? 'p-4' : 'px-4 py-3')}>
                  <div className="min-w-0 flex-1">{mobileCard(row)}</div>
                  {!mobileSearch && <ChevronRight className="size-5 shrink-0 text-slate-300" />}
                </button>
              ) : (
                <div className="px-4 py-3">{mobileCard(row)}</div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className={clsx('overflow-x-auto', mobileCard && 'hidden md:block')}>
        <table className="w-full border-collapse text-[15px]">
          <thead className="border-b border-line bg-slate-50 align-top">
            <tr>
              {columns.map((c) => {
                const dir = sort?.key === c.key ? sort.dir : null
                return (
                  <th key={c.key} scope="col" className={clsx('px-1.5 py-3', align(c))} style={{ minWidth: c.minWidth }}>
                    <button
                      onClick={() => setSort(nextSort(sort, c.key))}
                      className={clsx('inline-flex items-center gap-1 text-left text-xs font-bold tracking-wide uppercase', dir ? 'text-brand-700' : 'text-slate-500')}
                      aria-label={`Ordenar por ${c.title}`}
                    >
                      {c.title}
                      {dir === 'asc' ? <ArrowUp className="size-3.5" /> : dir === 'desc' ? <ArrowDown className="size-3.5" /> : <ArrowUpDown className="size-3.5 opacity-40" />}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={clsx(onRowClick && 'cursor-pointer hover:bg-slate-50')}
              >
                {columns.map((c) => (
                  <td key={c.key} className={clsx('px-1.5 py-3 align-middle', align(c))}>
                    {c.render ? c.render(row) : (c.value(row) ?? '—')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length && <div className="p-4">{empty}</div>}
      {footer && <div className="border-t border-line px-4 py-3 text-sm text-muted">{footer}</div>}
    </div>
    {!hideFilters && (
      <TableFilterSheet
        open={showFilters}
        onClose={() => setShowFilters(false)}
        rows={rows}
        columns={columns}
        filters={filters}
        sort={sort}
        onApply={(f, s) => {
          onFiltersChange(f)
          setSort(s)
        }}
        countLabel={(n) => mobileSearch?.apply?.(n) ?? `Ver ${n === 1 ? '1 resultado' : `${n} resultados`}`}
      />
    )}
    </div>
  )
}

/** Janela de filtros das tabelas no celular, no mesmo jeito da de Clientes: opções em botões,
 *  escolhe tudo e só aplica no "Ver N". */
function TableFilterSheet<T>({
  open,
  onClose,
  rows,
  columns,
  filters,
  sort,
  onApply,
  countLabel,
}: {
  open: boolean
  onClose: () => void
  rows: T[]
  columns: Column<T>[]
  filters: Filters
  sort: Sort
  onApply: (f: Filters, s: Sort) => void
  countLabel: (n: number) => string
}) {
  const [draft, setDraft] = useState(filters)
  const [draftSort, setDraftSort] = useState(sort)
  const [lastOpen, setLastOpen] = useState(open)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) {
      setDraft(filters)
      setDraftSort(sort)
    }
  }
  const set = (key: string, v: Filters[string]) => setDraft((d) => ({ ...d, [key]: v }))
  // A contagem usa o que já está carregado (inclusive para filtros que vão ao servidor).
  const count = applyFilters(rows, columns.map((c) => ({ ...c, remote: false })), draft).length
  const byKind = (kind: string) => columns.filter((c) => c.filter?.kind === kind)
  const presets = [
    { days: 1, label: 'Hoje' },
    { days: 7, label: '7 dias' },
    { days: 30, label: '30 dias' },
  ]
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filtros"
      footer={
        <FilterFooter
          onClear={() => {
            setDraft({})
            setDraftSort(null)
          }}
          onApply={() => (onApply(draft, draftSort), onClose())}
          label={countLabel(count)}
        />
      }
    >
      <div className="flex flex-col divide-y divide-line">
        {byKind('select').map((c) => (
          <FilterGroup
            key={c.key}
            title={c.title}
            options={[{ value: '', label: 'Todos' }, ...(c.filter?.kind === 'select' ? c.filter.options : [])]}
            value={(draft[c.key] as string) ?? ''}
            onChange={(v) => set(c.key, v)}
          />
        ))}
        {byKind('dateRange').map((c) => {
          const range = (draft[c.key] as Range) ?? {}
          const preset = presets.find((p) => {
            const r = datePreset(p.days)
            return r.from === range.from && r.to === range.to
          })
          const current = !range.from && !range.to ? 'all' : preset ? String(preset.days) : 'custom'
          return (
            <FilterSection key={c.key} title={c.title}>
              <div role="radiogroup" aria-label={c.title} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <FilterPill on={current === 'all'} onClick={() => set(c.key, undefined)}>Tanto faz</FilterPill>
                {presets.map((p) => (
                  <FilterPill key={p.days} on={current === String(p.days)} onClick={() => set(c.key, datePreset(p.days))}>{p.label}</FilterPill>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-sm font-semibold text-slate-600">
                  De
                  <input type="date" className={filterField} value={range.from ?? ''} max={range.to || undefined} onChange={(e) => set(c.key, { ...range, from: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1 text-sm font-semibold text-slate-600">
                  Até
                  <input type="date" className={filterField} value={range.to ?? ''} min={range.from || undefined} onChange={(e) => set(c.key, { ...range, to: e.target.value })} />
                </label>
              </div>
            </FilterSection>
          )
        })}
        {byKind('numberRange').map((c) => {
          const range = (draft[c.key] as Range) ?? {}
          return (
            <FilterSection key={c.key} title={c.title}>
              <div className="grid grid-cols-2 gap-2">
                <input inputMode="decimal" className={filterField} placeholder="Mínimo" aria-label={`${c.title} mínimo`} value={range.from ?? ''} onChange={(e) => set(c.key, { ...range, from: e.target.value })} />
                <input inputMode="decimal" className={filterField} placeholder="Máximo" aria-label={`${c.title} máximo`} value={range.to ?? ''} onChange={(e) => set(c.key, { ...range, to: e.target.value })} />
              </div>
            </FilterSection>
          )
        })}
        {byKind('text').map((c) => (
          <FilterSection key={c.key} title={c.title}>
            <input
              className={filterField}
              value={(draft[c.key] as string) ?? ''}
              onChange={(e) => set(c.key, e.target.value)}
              placeholder={c.filter?.kind === 'text' ? (c.filter.placeholder ?? 'Digite para filtrar') : undefined}
              aria-label={`Filtrar ${c.title.toLowerCase()}`}
            />
          </FilterSection>
        ))}
        <FilterGroup
          title="Ordenar a lista por"
          options={[{ value: '', label: 'Padrão' }, ...columns.map((c) => ({ value: c.key, label: c.title }))]}
          value={draftSort?.key ?? ''}
          onChange={(key) => setDraftSort(key ? { key, dir: draftSort?.dir ?? 'asc' } : null)}
        />
        {draftSort && (
          <FilterGroup
            title="Ordem"
            options={[
              { value: 'asc' as const, label: 'Menor primeiro (A→Z)' },
              { value: 'desc' as const, label: 'Maior primeiro (Z→A)' },
            ]}
            value={draftSort.dir}
            onChange={(dir) => setDraftSort({ key: draftSort.key, dir })}
          />
        )}
      </div>
    </Sheet>
  )
}


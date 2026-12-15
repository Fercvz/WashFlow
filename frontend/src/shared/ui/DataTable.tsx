import clsx from 'clsx'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, FilterX, Search, SlidersHorizontal } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import {
  applyFilters,
  applySort,
  isActive,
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

const input =
  'h-10 w-full min-w-0 rounded-lg bg-white px-2 text-sm font-medium ring-1 ring-line focus:ring-2 focus:ring-brand-500 focus:outline-none'

function FilterInput<T>({ column, value, onChange }: { column: Column<T>; value: Filters[string]; onChange: (v: Filters[string]) => void }) {
  const f = column.filter
  if (!f) return null
  const label = `Filtrar ${column.title.toLowerCase()}`
  if (f.kind === 'text')
    return (
      <input
        className={input}
        value={(value as string) ?? ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={f.placeholder ?? 'Filtrar'}
        aria-label={label}
      />
    )
  if (f.kind === 'select')
    return (
      <select className={input} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        <option value="">Todos</option>
        {f.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    )
  const range = (value as Range) ?? {}
  const date = f.kind === 'dateRange'
  const set = (part: Partial<Range>) => onChange({ ...range, ...part })
  return (
    <div className="flex flex-col gap-1">
      <input
        className={input}
        type={date ? 'date' : 'text'}
        inputMode={date ? undefined : 'decimal'}
        value={range.from ?? ''}
        max={date ? range.to || undefined : undefined}
        onChange={(e) => set({ from: e.target.value })}
        placeholder="mín."
        aria-label={`${column.title} de`}
        title="De"
      />
      <input
        className={input}
        type={date ? 'date' : 'text'}
        inputMode={date ? undefined : 'decimal'}
        value={range.to ?? ''}
        min={date ? range.from || undefined : undefined}
        onChange={(e) => set({ to: e.target.value })}
        placeholder="máx."
        aria-label={`${column.title} até`}
        title="Até"
      />
    </div>
  )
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
  mobileSearch?: { value: string; onChange: (v: string) => void; placeholder: string; count: (n: number) => string }
}) {
  const [sort, setSort] = useState<Sort>(initialSort)
  const [showFilters, setShowFilters] = useState(false)
  const visible = useMemo(() => applySort(applyFilters(rows, columns, filters), columns, sort), [rows, columns, filters, sort])
  const anyFilter = !hideFilters && columns.some((c) => isActive(filters[c.key]))
  const align = (c: Column<T>) => (c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left')

  const toolbar = mobileSearch && mobileCard && (
    <div className="flex flex-col gap-3 md:hidden">
      <div className="flex items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
          <input
            value={mobileSearch.value}
            onChange={(e) => mobileSearch.onChange(e.target.value)}
            placeholder={mobileSearch.placeholder}
            aria-label="Buscar"
            className="h-12 w-full rounded-xl bg-white pr-3 pl-10 text-base ring-1 ring-line focus:ring-2 focus:ring-brand-500 focus:outline-none"
          />
        </label>
        {!hideFilters && (
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-label="Filtrar e ordenar"
            className={clsx(
              'grid size-12 shrink-0 place-items-center rounded-xl ring-1 transition active:scale-[0.97]',
              anyFilter ? 'bg-brand-600 text-white ring-brand-600' : showFilters ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'bg-white text-brand-600 ring-line',
            )}
          >
            <SlidersHorizontal className="size-6" />
          </button>
        )}
      </div>
      <div className="flex min-h-6 items-center justify-between gap-2">
        <p className="text-muted">{mobileSearch.count(visible.length)}</p>
        {anyFilter && (
          <button onClick={() => onFiltersChange({})} className="flex h-10 items-center gap-1.5 rounded-lg px-2 font-semibold text-brand-700">
            <FilterX className="size-4" /> Limpar filtros
          </button>
        )}
      </div>
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
    {toolbar}
    <div className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-900/[0.05]">
      {!hideFilters && <div className={clsx('flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm', mobileSearch ? 'hidden md:flex' : 'flex')}>
        <span className="font-semibold text-muted">
          {visible.length === rows.length ? `${rows.length} na lista` : `${visible.length} de ${rows.length} na lista`}
        </span>
        {mobileCard && !mobileSearch && (
          <button
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={clsx(
              'flex h-10 items-center gap-1.5 rounded-lg px-3 font-semibold md:hidden',
              showFilters || anyFilter ? 'bg-brand-50 text-brand-700' : 'text-slate-600 ring-1 ring-line',
            )}
          >
            <SlidersHorizontal className="size-4" /> Filtrar e ordenar
          </button>
        )}
        {anyFilter && (
          <button onClick={() => onFiltersChange({})} className="flex h-10 items-center gap-1.5 rounded-lg px-3 font-semibold text-brand-700 hover:bg-brand-50">
            <FilterX className="size-4" /> Limpar filtros
          </button>
        )}
      </div>}
      {mobileCard && showFilters && !hideFilters && (
        <div className="grid gap-3 border-b border-line bg-slate-50 p-4 md:hidden">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold tracking-wide text-slate-500 uppercase">Ordenar por</span>
            <select
              className={input}
              value={sort ? `${sort.key}:${sort.dir}` : ''}
              onChange={(e) => {
                const [key, dir] = e.target.value.split(':')
                setSort(key && (dir === 'asc' || dir === 'desc') ? { key, dir } : null)
              }}
            >
              <option value="">Padrão</option>
              {columns.flatMap((c) => [
                <option key={`${c.key}:asc`} value={`${c.key}:asc`}>
                  {c.title} (crescente)
                </option>,
                <option key={`${c.key}:desc`} value={`${c.key}:desc`}>
                  {c.title} (decrescente)
                </option>,
              ])}
            </select>
          </label>
          {columns
            .filter((c) => c.filter)
            .map((c) => (
              <div key={c.key} className="flex flex-col gap-1">
                <span className="text-xs font-bold tracking-wide text-slate-500 uppercase">{c.title}</span>
                <FilterInput column={c} value={filters[c.key]} onChange={(v) => onFiltersChange({ ...filters, [c.key]: v })} />
              </div>
            ))}
        </div>
      )}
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
          <thead className="bg-slate-50 align-top">
            <tr>
              {columns.map((c) => {
                const dir = sort?.key === c.key ? sort.dir : null
                return (
                  <th key={c.key} scope="col" className={clsx('px-1.5 pt-3 pb-1.5', align(c))} style={{ minWidth: c.minWidth }}>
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
            <tr className={clsx('border-b border-line', hideFilters && 'hidden')}>
              {columns.map((c) => (
                <th key={c.key} className="px-1 pb-3 font-normal" style={{ minWidth: c.minWidth }}>
                  <FilterInput column={c} value={filters[c.key]} onChange={(v) => onFiltersChange({ ...filters, [c.key]: v })} />
                </th>
              ))}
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
    </div>
  )
}

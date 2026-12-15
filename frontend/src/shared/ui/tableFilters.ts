/** Filtros e ordenação das tabelas do painel (Clientes, Ordens). Funções puras. */

export type Range = { from?: string; to?: string }
export type FilterValue = string | Range
export type Filters = Record<string, FilterValue | undefined>

export type ColumnFilter =
  | { kind: 'text'; placeholder?: string }
  | { kind: 'select'; options: { value: string; label: string }[] }
  | { kind: 'dateRange' }
  | { kind: 'numberRange' }

export type Cell = string | number | null | undefined

export interface FilterColumn<T> {
  key: string
  /** Valor usado para filtrar e ordenar (datas em ISO; dinheiro já em reais). */
  value: (row: T) => Cell
  filter?: ColumnFilter
  /** O filtro desta coluna é aplicado pelo servidor (ex.: datas das OS). */
  remote?: boolean
}

export const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-.\s()]/g, '')

/** Dia (AAAA-MM-DD) no fuso do aparelho. */
export function localDay(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const toNumber = (text?: string) => {
  if (!text?.trim()) return null
  const n = Number(text.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export function isActive(value: FilterValue | undefined): boolean {
  if (value === undefined) return false
  if (typeof value === 'string') return value.trim() !== ''
  return Boolean(value.from || value.to)
}

export function matches(filter: ColumnFilter, cell: Cell, value: FilterValue | undefined): boolean {
  if (!isActive(value)) return true
  switch (filter.kind) {
    case 'text':
      return normalize(String(cell ?? '')).includes(normalize(value as string))
    case 'select':
      return String(cell ?? '') === value
    case 'dateRange': {
      if (!cell) return false
      const day = localDay(String(cell))
      const { from, to } = value as Range
      return (!from || day >= from) && (!to || day <= to)
    }
    case 'numberRange': {
      const n = typeof cell === 'number' ? cell : toNumber(String(cell ?? ''))
      if (n === null) return false
      const min = toNumber((value as Range).from)
      const max = toNumber((value as Range).to)
      return (min === null || n >= min) && (max === null || n <= max)
    }
  }
}

export function applyFilters<T>(rows: T[], columns: FilterColumn<T>[], filters: Filters): T[] {
  const active = columns.filter((c) => c.filter && !c.remote && isActive(filters[c.key]))
  if (!active.length) return rows
  return rows.filter((row) => active.every((c) => matches(c.filter!, c.value(row), filters[c.key])))
}

export type Sort = { key: string; dir: 'asc' | 'desc' } | null

export function applySort<T>(rows: T[], columns: FilterColumn<T>[], sort: Sort): T[] {
  if (!sort) return rows
  const col = columns.find((c) => c.key === sort.key)
  if (!col) return rows
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = col.value(a)
    const y = col.value(b)
    if (x === y) return 0
    if (x === null || x === undefined || x === '') return 1 // vazios sempre no fim
    if (y === null || y === undefined || y === '') return -1
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * sign
    return String(x).localeCompare(String(y), 'pt-BR', { numeric: true }) * sign
  })
}

/** Clique no título: crescente → decrescente → sem ordenação. */
export function nextSort(sort: Sort, key: string): Sort {
  if (!sort || sort.key !== key) return { key, dir: 'asc' }
  return sort.dir === 'asc' ? { key, dir: 'desc' } : null
}

const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`

/** Texto do filtro na faixa "Filtro aplicado" (ex.: "Entrada: de 01/12 a 15/12"). */
export function filterLabel(title: string, filter: ColumnFilter, value: FilterValue | undefined): string | null {
  if (!isActive(value)) return null
  if (filter.kind === 'text') return `${title}: ${(value as string).trim()}`
  if (filter.kind === 'select') return `${title}: ${filter.options.find((o) => o.value === value)?.label ?? value}`
  const { from, to } = value as Range
  const show = filter.kind === 'dateRange' ? shortDay : (v: string) => v
  if (from && to) return from === to ? `${title}: ${show(from)}` : `${title}: de ${show(from)} a ${show(to)}`
  return from ? `${title}: a partir de ${show(from)}` : `${title}: até ${show(to!)}`
}

/** Atalhos de período: hoje, últimos 7 e 30 dias (dias no fuso do aparelho). */
export function datePreset(days: number, now = new Date()): Range {
  const to = localDay(now.toISOString())
  const start = new Date(now)
  start.setDate(start.getDate() - (days - 1))
  return { from: localDay(start.toISOString()), to }
}

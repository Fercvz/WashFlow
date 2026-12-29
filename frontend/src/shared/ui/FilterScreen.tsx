import clsx from 'clsx'
import { ArrowDownUp, CalendarDays, Check, ChevronDown, Search, SlidersHorizontal } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { Column } from './DataTable'
import { FilterFooter, filterField } from './Filters'
import { Sheet } from './Sheet'
import { applyFilters, datePreset, isActive, type Filters, type Range, type Sort } from './tableFilters'

const PRESETS = [
  { days: 0, label: 'Todo período' },
  { days: 1, label: 'Hoje' },
  { days: 7, label: '7 dias' },
  { days: 30, label: '30 dias' },
]

/** Tela inteira de filtros das tabelas: um filtro por linha, listas que abrem no toque.
 *  Escolhe tudo e só aplica no "Ver N". */
export function FilterScreen<T>({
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
  /** `null`: ainda não dá para contar (o período escolhido não está carregado). */
  countLabel: (n: number | null) => string
}) {
  const [draft, setDraft] = useState(filters)
  const [draftSort, setDraftSort] = useState(sort)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [lastOpen, setLastOpen] = useState(open)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) {
      setDraft(filters)
      setDraftSort(sort)
      setExpanded(null)
    }
  }
  const set = (key: string, v: Filters[string]) => setDraft((d) => ({ ...d, [key]: v }))
  const toggle = (key: string) => setExpanded((e) => (e === key ? null : key))

  // Com um período já aplicado no servidor, só as linhas dele estão aqui: trocar o período não dá para contar.
  const unknown = columns.some((c) => c.remote && isActive(filters[c.key]) && JSON.stringify(filters[c.key]) !== JSON.stringify(draft[c.key]))
  const count = unknown ? null : applyFilters(rows, columns.map((c) => ({ ...c, remote: false })), draft).length

  const filterable = columns
    .filter((c) => c.filter)
    .sort((a, b) => (a.filterOrder ?? columns.length) - (b.filterOrder ?? columns.length))
  const sortColumn = columns.find((c) => c.key === draftSort?.key)

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filtros"
      full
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
      <div className="flex flex-col">
        {filterable
          .filter((c) => c.filter?.kind === 'dateRange')
          .map((c) => (
            <DateFilter key={c.key} title={c.filterTitle ?? c.title} range={(draft[c.key] as Range) ?? {}} onChange={(r) => set(c.key, r)} />
          ))}

        {filterable.map((c) => {
          const f = c.filter!
          const title = c.filterTitle ?? c.title
          const value = draft[c.key]
          if (f.kind === 'multi') {
            const chosen = (value as string[]) ?? []
            return (
              <DropRow
                key={c.key}
                icon={c.filterIcon}
                title={title}
                summary={chosen.length ? chosen.join(', ') : f.all}
                active={chosen.length > 0}
                open={expanded === c.key}
                onToggle={() => toggle(c.key)}
              >
                <Option multi on={!chosen.length} onClick={() => set(c.key, undefined)}>{f.all}</Option>
                {f.options.map((o) => (
                  <Option
                    key={o}
                    multi
                    on={chosen.includes(o)}
                    onClick={() => set(c.key, chosen.includes(o) ? chosen.filter((x) => x !== o) : [...chosen, o])}
                  >
                    {o}
                  </Option>
                ))}
              </DropRow>
            )
          }
          if (f.kind === 'select') {
            const pick = (v: string | undefined) => {
              set(c.key, v)
              setExpanded(null)
            }
            return (
              <DropRow
                key={c.key}
                icon={c.filterIcon}
                title={title}
                summary={f.options.find((o) => o.value === value)?.label ?? f.all ?? 'Todos'}
                active={isActive(value)}
                open={expanded === c.key}
                onToggle={() => toggle(c.key)}
              >
                <Option on={!isActive(value)} onClick={() => pick(undefined)}>{f.all ?? 'Todos'}</Option>
                {f.options.map((o) => (
                  <Option key={o.value} on={o.value === value} onClick={() => pick(o.value)}>{o.label}</Option>
                ))}
              </DropRow>
            )
          }
          if (f.kind === 'text')
            return (
              <Row key={c.key} icon={c.filterIcon}>
                <label className="flex min-h-16 cursor-text items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{title}</span>
                    <input
                      value={(value as string) ?? ''}
                      onChange={(e) => set(c.key, e.target.value)}
                      placeholder={f.placeholder ?? 'Digite para filtrar'}
                      autoComplete="off"
                      className="w-full bg-transparent text-base text-brand-700 placeholder:text-slate-500 focus:outline-none"
                    />
                  </span>
                  <Search className="size-5 shrink-0 text-slate-500" />
                </label>
              </Row>
            )
          if (f.kind === 'numberRange') {
            const range = (value as Range) ?? {}
            return (
              <Row key={c.key} icon={c.filterIcon}>
                <div className="flex min-h-16 items-center gap-3 py-2">
                  <span className="flex-1 font-bold">{title}</span>
                  <input inputMode="decimal" className={clsx(filterField, 'max-w-24')} placeholder="Mínimo" aria-label={`${title} mínimo`} value={range.from ?? ''} onChange={(e) => set(c.key, { ...range, from: e.target.value })} />
                  <input inputMode="decimal" className={clsx(filterField, 'max-w-24')} placeholder="Máximo" aria-label={`${title} máximo`} value={range.to ?? ''} onChange={(e) => set(c.key, { ...range, to: e.target.value })} />
                </div>
              </Row>
            )
          }
          return null
        })}

        <div className="mt-4 overflow-hidden rounded-2xl bg-brand-50">
          <button type="button" onClick={() => toggle('sort')} aria-expanded={expanded === 'sort'} className="flex min-h-14 w-full items-center gap-3 px-4 text-left">
            <ArrowDownUp className="size-5 shrink-0 text-brand-600" />
            <span className="flex-1 font-bold">Ordenar por</span>
            <span className="font-bold text-brand-700">{sortColumn?.filterTitle ?? sortColumn?.title ?? 'Padrão'}</span>
            <Chevron open={expanded === 'sort'} />
          </button>
          {expanded === 'sort' && (
            <div className="border-t border-brand-100 px-4 pb-2">
              {draftSort && (
                <div className="pt-3 pb-1">
                  <Segments
                    label="Ordem"
                    options={[
                      { value: 'asc', label: 'Menor primeiro' },
                      { value: 'desc', label: 'Maior primeiro' },
                    ]}
                    value={draftSort.dir}
                    onChange={(dir) => setDraftSort({ key: draftSort.key, dir: dir as 'asc' | 'desc' })}
                  />
                </div>
              )}
              <Option on={!draftSort} onClick={() => setDraftSort(null)}>Padrão</Option>
              {columns.map((c) => (
                <Option key={c.key} on={draftSort?.key === c.key} onClick={() => setDraftSort({ key: c.key, dir: draftSort?.dir ?? 'asc' })}>
                  {c.filterTitle ?? c.title}
                </Option>
              ))}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  )
}

const Chevron = ({ open }: { open: boolean }) => <ChevronDown className={clsx('size-5 shrink-0 text-brand-600 transition', open && 'rotate-180')} />

/** Linha do filtro: ícone no quadrado azul-claro e o conteúdo, com o traço só embaixo do conteúdo. */
function Row({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-3 grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 [&>svg]:size-5">{icon ?? <SlidersHorizontal />}</span>
      <div className="min-w-0 flex-1 border-b border-line">{children}</div>
    </div>
  )
}

/** Linha que abre a lista de opções logo abaixo. */
function DropRow({ icon, title, summary, active, open, onToggle, children }: { icon?: ReactNode; title: string; summary: string; active: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Row icon={icon}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{title}</span>
          <span className={clsx('block truncate', active ? 'font-semibold text-brand-700' : 'text-slate-500')}>{summary}</span>
        </span>
        <Chevron open={open} />
      </button>
      {open && (
        <div role="group" aria-label={title} className="mb-3 max-h-80 divide-y divide-line overflow-y-auto overscroll-contain rounded-xl px-3 ring-1 ring-line">
          {children}
        </div>
      )}
    </Row>
  )
}

function Option({ on, multi, onClick, children }: { on: boolean; multi?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} onClick={onClick} className="flex min-h-14 w-full items-center gap-3 text-left">
      <span className={clsx('grid size-6 shrink-0 place-items-center rounded-full', on ? 'bg-brand-600 text-white' : 'bg-white ring-2 ring-slate-300')}>
        {on && <Check className="size-4" strokeWidth={3} />}
      </span>
      <span className={clsx('min-w-0 flex-1', on && 'font-semibold')}>{children}</span>
    </button>
  )
}

/** Opções curtas numa barra só; a escolhida fica branca com o texto azul. */
function Segments({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-xl bg-brand-100/60 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={clsx(
            'min-h-12 flex-auto rounded-lg px-1.5 text-[15px] font-semibold whitespace-nowrap transition',
            o.value === value ? 'bg-white text-brand-700 shadow-sm ring-1 ring-brand-200' : 'text-slate-700',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function DateFilter({ title, range, onChange }: { title: string; range: Range; onChange: (r: Range | undefined) => void }) {
  const empty = !range.from && !range.to
  const preset = PRESETS.find((p) => {
    if (!p.days) return empty
    const r = datePreset(p.days)
    return r.from === range.from && r.to === range.to
  })
  return (
    <section className="flex flex-col gap-3 border-b border-line pb-4">
      <h3 className="font-bold">{title}</h3>
      <Segments
        label={title}
        options={PRESETS.map((p) => ({ value: String(p.days), label: p.label }))}
        value={preset ? String(preset.days) : ''}
        onChange={(d) => onChange(d === '0' ? undefined : datePreset(Number(d)))}
      />
      <div className="grid grid-cols-2 gap-2">
        <DateField label="De" value={range.from} max={range.to} onChange={(from) => onChange({ ...range, from })} />
        <DateField label="Até" value={range.to} min={range.from} onChange={(to) => onChange({ ...range, to })} />
      </div>
    </section>
  )
}

/** Data com o nome dentro do campo. O campo do aparelho fica por cima, invisível: o toque abre o calendário. */
function DateField({ label, value, min, max, onChange }: { label: string; value?: string; min?: string; max?: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const openCalendar = () => {
    try {
      ref.current?.showPicker()
    } catch {
      ref.current?.focus()
    }
  }
  return (
    <label className="relative flex h-14 min-w-0 items-center gap-1.5 rounded-xl bg-white px-2.5 ring-1 sm:px-3 ring-line focus-within:ring-2 focus-within:ring-brand-500">
      <span className="font-bold">{label}</span>
      <span className={clsx('tabular min-w-0 flex-1 truncate text-sm sm:text-[15px]', value ? 'font-semibold text-brand-700' : 'text-slate-500')}>
        {value ? value.split('-').reverse().join('/') : 'dd/mm/aaaa'}
      </span>
      <CalendarDays className="size-4 shrink-0 sm:size-5 text-slate-500" />
      <input
        ref={ref}
        type="date"
        aria-label={label}
        value={value ?? ''}
        min={min || undefined}
        max={max || undefined}
        onClick={openCalendar}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </label>
  )
}

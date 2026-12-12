import clsx from 'clsx'
import { useState } from 'react'
import { Check, ChevronDown, Lightbulb, Minus, Plus } from 'lucide-react'
import type { Catalog, VehicleCard } from '@/api/client'
import { money } from '@/lib/format'
import { isSingleChoice } from './draft'

/** Serviços já com o preço do tipo do veículo. Serviços não oferecidos para o tipo não aparecem. */
export function StepServices({
  catalog,
  vehicleTypeId,
  card,
  selected,
  products,
  onToggle,
  onProduct,
}: {
  catalog: Catalog
  vehicleTypeId: string
  card: VehicleCard | null
  selected: string[]
  products: Record<string, number>
  onToggle: (id: string) => void
  onProduct: (id: string, qty: number) => void
}) {
  const offered = catalog.services
    .filter((s) => s.active && s.prices[vehicleTypeId] != null)
    .sort((a, b) => a.sort_order - b.sort_order)
  const categories = [...new Set(offered.map((s) => s.category))]
  const suggested = new Map(card?.suggestions.map((s) => [s.service_id, s.days_since]) ?? [])
  // Grupos recolhíveis: abre o primeiro e os que já têm serviço escolhido.
  const [open, setOpen] = useState<Set<string>>(
    () => new Set([...categories.slice(0, 1), ...offered.filter((s) => selected.includes(s.id)).map((s) => s.category)]),
  )
  const toggleCat = (cat: string) =>
    setOpen((cur) => {
      const next = new Set(cur)
      if (next.has(cat)) next.delete(cat)
      else next.add(cat)
      return next
    })

  return (
    <div className="flex flex-col gap-3">
      {categories.map((cat) => {
        const items = offered.filter((s) => s.category === cat)
        const count = items.filter((s) => selected.includes(s.id)).length
        const isOpen = open.has(cat)
        return (
        <section key={cat} className="rounded-2xl bg-slate-100/70 p-1.5">
          <button
            type="button"
            onClick={() => toggleCat(cat)}
            aria-expanded={isOpen}
            className="flex min-h-14 w-full items-center gap-2 rounded-xl px-2.5 text-left"
          >
            <span className="flex-1 text-[15px] font-bold tracking-wide text-slate-700 uppercase">
              {cat}
              {isSingleChoice(cat) && <span className="ml-2 text-sm font-semibold tracking-normal normal-case text-slate-400">· escolha uma</span>}
            </span>
            {count > 0 && (
              <span className="grid h-7 min-w-7 place-items-center rounded-full bg-brand-600 px-2 text-sm font-bold text-white">{count}</span>
            )}
            <ChevronDown className={clsx('size-6 shrink-0 text-slate-500 transition', isOpen && 'rotate-180')} />
          </button>
          {isOpen && (
          <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((s) => {
                const on = selected.includes(s.id)
                const days = suggested.get(s.id)
                return (
                  <button
                    key={s.id}
                    onClick={() => onToggle(s.id)}
                    aria-pressed={on}
                    className={clsx(
                      'flex min-h-14 items-center gap-2.5 rounded-xl px-3 py-1.5 text-left transition active:scale-[0.98]',
                      on ? 'bg-brand-600 text-white shadow-[0_8px_20px_-10px_rgb(27_89_237/0.7)]' : 'bg-white shadow-sm ring-1 ring-slate-900/[0.06]',
                    )}
                  >
                    <span
                      className={clsx(
                        'grid size-6 shrink-0 place-items-center rounded-full',
                        on ? 'bg-white text-brand-600' : 'ring-2 ring-slate-300',
                      )}
                    >
                      {on && <Check className="size-3.5" strokeWidth={3} />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[15px] leading-tight font-bold">{s.name}</span>
                      {days != null && (
                        <span className={clsx('flex items-center gap-1 text-xs font-semibold', on ? 'text-amber-200' : 'text-amber-700')}>
                          <Lightbulb className="size-3.5" /> última há {days} dias
                        </span>
                      )}
                    </span>
                    <span className="tabular shrink-0 text-base font-extrabold">{money(s.prices[vehicleTypeId] ?? 0)}</span>
                  </button>
                )
              })}
          </div>
          )}
        </section>
        )
      })}

      {catalog.products.some((p) => p.active) && (
        <section>
          <h3 className="mb-2 text-sm font-bold tracking-wide text-slate-500 uppercase">Produtos do balcão</h3>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {catalog.products
              .filter((p) => p.active)
              .map((p) => {
                const qty = products[p.id] ?? 0
                return (
                  <div key={p.id} className={clsx('flex items-center gap-2 rounded-2xl bg-white py-1.5 pr-1.5 pl-3 shadow-sm ring-1 ring-slate-900/[0.06]', qty && 'ring-2 ring-brand-400')}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate leading-tight font-bold">{p.name}</p>
                      <p className="tabular text-sm text-muted">{money(p.price_cents)}</p>
                    </div>
                    <button
                      onClick={() => onProduct(p.id, Math.max(0, qty - 1))}
                      disabled={!qty}
                      className="grid size-12 place-items-center rounded-xl bg-slate-100 disabled:opacity-40"
                      aria-label={`Menos ${p.name}`}
                    >
                      <Minus className="size-5" />
                    </button>
                    <span className="tabular w-6 text-center text-xl font-bold">{qty}</span>
                    <button
                      onClick={() => onProduct(p.id, qty + 1)}
                      className="grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-700"
                      aria-label={`Mais ${p.name}`}
                    >
                      <Plus className="size-5" />
                    </button>
                  </div>
                )
              })}
          </div>
        </section>
      )}
    </div>
  )
}

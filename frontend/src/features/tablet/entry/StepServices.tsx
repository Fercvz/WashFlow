import clsx from 'clsx'
import { Check, Clock3, Lightbulb, Minus, Plus } from 'lucide-react'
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
  const typeName = catalog.vehicle_types.find((t) => t.id === vehicleTypeId)?.name

  return (
    <div className="flex flex-col gap-8">
      <p className="text-lg text-muted">
        Preços para <strong className="text-ink">{typeName}</strong>. Escolha uma lavagem e, se quiser, um acabamento e outros serviços.
      </p>
      {categories.map((cat) => (
        <section key={cat}>
          <h3 className="mb-3 text-sm font-bold tracking-wide text-slate-500 uppercase">
            {cat}
            {isSingleChoice(cat) && <span className="ml-2 font-semibold tracking-normal normal-case text-slate-400">· escolha uma</span>}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {offered
              .filter((s) => s.category === cat)
              .map((s) => {
                const on = selected.includes(s.id)
                const days = suggested.get(s.id)
                return (
                  <button
                    key={s.id}
                    onClick={() => onToggle(s.id)}
                    className={clsx(
                      'relative flex min-h-28 flex-col justify-between rounded-2xl p-5 text-left transition active:scale-[0.98]',
                      on ? 'bg-brand-600 text-white shadow-[0_10px_24px_-10px_rgb(27_89_237/0.7)]' : 'bg-white shadow-card ring-1 ring-slate-900/[0.04]',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-lg leading-snug font-bold">{s.name}</span>
                      <span
                        className={clsx(
                          'grid size-8 shrink-0 place-items-center rounded-full',
                          on ? 'bg-white text-brand-600' : 'ring-2 ring-slate-200',
                        )}
                      >
                        {on && <Check className="size-5" strokeWidth={3} />}
                      </span>
                    </div>
                    <div className="mt-3 flex items-end justify-between gap-2">
                      <span className={clsx('flex items-center gap-1 text-sm', on ? 'text-white/80' : 'text-muted')}>
                        <Clock3 className="size-4" /> {s.estimated_minutes} min
                      </span>
                      <span className="tabular text-2xl font-extrabold">{money(s.prices[vehicleTypeId] ?? 0)}</span>
                    </div>
                    {days != null && (
                      <span className="absolute -top-2.5 left-4 flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-xs font-bold text-amber-950 shadow-sm">
                        <Lightbulb className="size-3.5" /> Sugestão · última há {days} dias
                      </span>
                    )}
                  </button>
                )
              })}
          </div>
        </section>
      ))}

      {catalog.products.some((p) => p.active) && (
        <section>
          <h3 className="mb-3 text-sm font-bold tracking-wide text-slate-500 uppercase">Produtos do balcão</h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {catalog.products
              .filter((p) => p.active)
              .map((p) => {
                const qty = products[p.id] ?? 0
                return (
                  <div key={p.id} className={clsx('flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card', qty && 'ring-2 ring-brand-400')}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{p.name}</p>
                      <p className="tabular text-muted">{money(p.price_cents)}</p>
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

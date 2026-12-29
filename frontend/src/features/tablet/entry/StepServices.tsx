import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, CirclePlus, Gift, Lightbulb, Minus, Package, PenLine, Plus, Repeat } from 'lucide-react'
import type { Catalog, VehicleCard } from '@/api/client'
import { useEntryBenefits } from '@/features/recurring/api'
import { money } from '@/lib/format'
import { Field } from '@/shared/ui/primitives'
import { isSingleChoice, otherMissing, type OtherService } from './draft'

/** Serviços já com o preço do tipo do veículo. Serviços não oferecidos para o tipo não aparecem. */
export function StepServices({
  catalog,
  vehicleTypeId,
  card,
  selected,
  other,
  onOther,
  products,
  onToggle,
  onProduct,
}: {
  catalog: Catalog
  vehicleTypeId: string
  card: VehicleCard | null
  selected: string[]
  other: OtherService | null
  onOther: (other: OtherService | null) => void
  products: Record<string, number>
  onToggle: (id: string) => void
  onProduct: (id: string, qty: number) => void
}) {
  const available = catalog.services
    .filter((s) => s.active && s.prices[vehicleTypeId] != null)
    .sort((a, b) => a.sort_order - b.sort_order)
  const offered = available.filter((s) => !s.is_fee)
  const fees = available.filter((s) => s.is_fee)
  const categories = [...new Set(offered.map((s) => s.category))]
  const suggested = new Map(card?.suggestions.map((s) => [s.service_id, s.days_since]) ?? [])
  // Assinatura e pacote já na escolha dos serviços, para não descobrir só na hora de pagar.
  const benefits = useEntryBenefits(card?.customer_id, card?.vehicle.id).data
  const sub = benefits?.subscription && benefits.subscription.state !== 'cancelled' ? benefits.subscription : null
  const today = new Date().toLocaleDateString('sv-SE')
  const packs = (benefits?.packages ?? []).filter(
    (p) => p.balance > 0 && p.vehicle_type_id === vehicleTypeId && (!p.expires_on || p.expires_on >= today),
  )
  const freeWash = benefits?.loyalty.enabled && benefits.loyalty.rewards_available > 0 ? benefits.loyalty : null
  const coveredBy = new Map<string, string>()
  for (const p of packs) coveredBy.set(p.service_id, 'No pacote')
  for (const id of sub?.service_ids ?? []) coveredBy.set(id, 'Na assinatura')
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
      {(sub || packs.length > 0 || freeWash) && (
        <div className="flex flex-col gap-2 rounded-2xl bg-emerald-50 p-3 ring-1 ring-emerald-200" aria-label="Clube do cliente">
          {sub && (
            <p className="flex items-center gap-2.5 text-lg font-bold text-emerald-900">
              <Repeat className="size-6 shrink-0 text-done" />
              <span className="min-w-0 flex-1">
                Assinante · {sub.plan_name}
                <span className="block text-sm font-semibold text-emerald-800">
                  {sub.state === 'overdue'
                    ? 'Mensalidade atrasada: cobre antes de usar'
                    : sub.washes_per_cycle
                      ? `Usou ${sub.used_in_cycle} de ${sub.washes_per_cycle} lavagens no mês`
                      : 'Lavagens à vontade'}
                </span>
              </span>
            </p>
          )}
          {packs.map((p) => (
            <p key={p.id} className="flex items-center gap-2.5 text-lg font-bold text-emerald-900">
              <Package className="size-6 shrink-0 text-done" />
              <span className="min-w-0 flex-1">
                Pacote · {p.name}
                <span className="block text-sm font-semibold text-emerald-800">Restam {p.balance} de {p.quantity}</span>
              </span>
            </p>
          ))}
          {freeWash && (
            <p className="flex items-center gap-2.5 text-lg font-bold text-emerald-900">
              <Gift className="size-6 shrink-0 text-done" /> Tem lavagem grátis{freeWash.reward_name ? ` · ${freeWash.reward_name}` : ''}
            </p>
          )}
        </div>
      )}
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
            <span className="flex-1 text-[15px] font-bold tracking-wide text-slate-500 uppercase">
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
                const club = coveredBy.get(s.id)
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
                      {club && (
                        <span className={clsx('text-xs font-bold', on ? 'text-emerald-200' : 'text-done')}>{club}</span>
                      )}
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

      <OtherCard other={other} onChange={onOther} />

      {/* Taxas opcionais (ex.: barro): sempre à vista, um toque marca e outro desmarca. */}
      {fees.map((s) => {
        const on = selected.includes(s.id)
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onToggle(s.id)}
            aria-pressed={on}
            className={clsx(
              'flex min-h-16 items-center gap-3 rounded-2xl px-4 py-2 text-left transition active:scale-[0.98]',
              on ? 'bg-brand-600 text-white shadow-[0_8px_20px_-10px_rgb(27_89_237/0.7)]' : 'bg-white shadow-sm ring-1 ring-slate-900/[0.06]',
            )}
          >
            {on ? <Check className="size-6 shrink-0" strokeWidth={3} /> : <CirclePlus className="size-6 shrink-0 text-slate-400" />}
            <span className="min-w-0 flex-1">
              <span className="block text-lg leading-tight font-bold">{s.name}</span>
              <span className={clsx('block text-sm font-semibold', on ? 'text-white/90' : 'text-muted')}>{on ? 'Somada ao total' : 'Opcional · toque para somar'}</span>
            </span>
            <span className="tabular shrink-0 text-lg font-extrabold">+ {money(s.prices[vehicleTypeId] ?? 0)}</span>
          </button>
        )
      })}

      {catalog.products.some((p) => p.active) && (
        <section>
          <h3 className="mb-2 text-[15px] font-bold tracking-wide text-slate-500 uppercase">Produtos do balcão</h3>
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

/** "Outros": serviço que não está no catálogo. Um toque abre os campos, outro desmarca. */
function OtherCard({ other, onChange }: { other: OtherService | null; onChange: (other: OtherService | null) => void }) {
  // Ao marcar, sobe a tela para os campos não ficarem atrás da barra do total.
  const box = useRef<HTMLElement>(null)
  const justOpened = !!other && !other.name && !other.price
  useEffect(() => {
    if (justOpened) box.current?.scrollIntoView({ block: 'center' })
  }, [justOpened])
  return (
    <section ref={box} className={clsx('rounded-2xl bg-white shadow-sm', other ? 'ring-2 ring-brand-600' : 'ring-1 ring-slate-900/[0.06]')}>
      <button
        type="button"
        onClick={() => onChange(other ? null : { name: '', price: '' })}
        aria-pressed={!!other}
        className={clsx(
          'flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left transition active:scale-[0.98]',
          other ? 'rounded-t-xl bg-brand-600 text-white' : 'rounded-2xl',
        )}
      >
        {other ? <Check className="size-6 shrink-0" strokeWidth={3} /> : <PenLine className="size-6 shrink-0 text-slate-400" />}
        <span className="min-w-0 flex-1">
          <span className="block text-lg leading-tight font-bold">Outros</span>
          <span className={clsx('block text-sm font-semibold', other ? 'text-white/90' : 'text-muted')}>
            {other ? otherMissing(other) || 'Somado ao total' : 'Escreva o serviço e o valor'}
          </span>
        </span>
      </button>
      {other && (
        <div className="grid gap-3 p-4 sm:grid-cols-[1fr_12rem]">
          <Field
            label="Qual serviço?"
            big
            autoFocus={!other.name}
            maxLength={80}
            autoComplete="off"
            autoCapitalize="sentences"
            placeholder="Ex.: Lavar tapete"
            value={other.name}
            onChange={(e) => onChange({ ...other, name: e.target.value })}
          />
          <Field
            label="Valor (R$)"
            big
            inputMode="decimal"
            maxLength={10}
            autoComplete="off"
            placeholder="0,00"
            value={other.price}
            onChange={(e) => onChange({ ...other, price: e.target.value })}
          />
        </div>
      )}
    </section>
  )
}

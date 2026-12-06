import clsx from 'clsx'
import { MessageCircle, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isOwner, useMe } from '@/features/auth/useMe'
import { isoDate } from '@/features/insights/api'
import { openWhatsApp, useCatalog } from '@/features/orders/api'
import { WEEKDAYS } from '@/features/scheduling/api'
import { centsToInput, dateBR, money, parseMoney } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Badge, Card, EmptyState, Field, PageLoader, PlateBadge, SectionTitle } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import {
  MONEY_METHODS,
  useLoyalty,
  useOverdue,
  usePackagePlans,
  usePlans,
  usePromotions,
  useRecurringActions,
  useSubscriptions,
  type PackagePlan,
  type Plan,
  type Promotion,
} from './api'

type Tab = 'subs' | 'plans' | 'loyalty' | 'promos'
const TABS: { key: Tab; label: string }[] = [
  { key: 'subs', label: 'Assinaturas' },
  { key: 'plans', label: 'Planos e pacotes' },
  { key: 'loyalty', label: 'Fidelidade e indicação' },
  { key: 'promos', label: 'Promoções' },
]

/** Clube: o que faz o cliente voltar e pagar antes. */
export function ClubPage() {
  const { data: me } = useMe()
  const owner = isOwner(me)
  const [tab, setTab] = useState<Tab>('subs')
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-3xl font-extrabold tracking-tight">Clube</h1>
      <div className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={clsx('h-10 shrink-0 rounded-xl px-4 text-sm font-semibold', tab === t.key ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-line')}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {tab === 'subs' && <SubscriptionsTab />}
        {tab === 'plans' && <PlansTab canEdit={owner} />}
        {tab === 'loyalty' && <LoyaltyTab canEdit={owner} />}
        {tab === 'promos' && <PromotionsTab canEdit={owner} />}
      </div>
    </div>
  )
}

// ---- Assinaturas e cobranças -----------------------------------------------------------

function SubscriptionsTab() {
  const subs = useSubscriptions()
  const overdue = useOverdue()
  const actions = useRecurringActions()
  const toast = useToast()
  const charge = async (id: string) => {
    try {
      openWhatsApp((await actions.chargeMessage(id)).whatsapp_url)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const pay = (id: string, method: (typeof MONEY_METHODS)[number]['method']) =>
    actions.payCharge.mutate({ id, method }, { onSuccess: () => toast.success('Mensalidade recebida.'), onError: (e) => toast.error(e.message) })
  if (subs.isLoading) return <PageLoader />
  const open = (subs.data ?? []).flatMap((s) =>
    s.charges.filter((c) => !c.paid_at && c.due_date >= isoDate(new Date())).map((c) => ({ s, c })),
  )
  return (
    <div className="flex flex-col gap-6">
      {!!overdue.data?.length && (
        <section>
          <SectionTitle>Mensalidades vencidas</SectionTitle>
          <div className="flex flex-col gap-3">
            {overdue.data.map((o) => (
              <Card key={o.charge.id} className="flex flex-col gap-3 p-4 ring-2 ring-orange-200">
                <div className="flex flex-wrap items-center gap-3">
                  <PlateBadge plate={o.plate} size="sm" />
                  <span className="font-bold">{o.customer_name}</span>
                  <span className="text-muted">{o.plan_name}</span>
                  <Badge tone="receivable">{o.days_late} dias de atraso</Badge>
                  <span className="tabular ml-auto text-lg font-extrabold">{money(o.charge.amount_cents)}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="warning" onClick={() => charge(o.charge.id)} icon={<MessageCircle className="size-5" />}>
                    Cobrar no WhatsApp
                  </Button>
                  {MONEY_METHODS.map((m) => (
                    <Button key={m.method} variant="secondary" onClick={() => pay(o.charge.id, m.method)}>
                      Recebi no {m.label}
                    </Button>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
      {open.length > 0 && (
        <section>
          <SectionTitle>Mensalidades do dia</SectionTitle>
          <Card className="divide-y divide-line">
            {open.map(({ s, c }) => (
              <div key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="font-semibold">{s.customer_name}</span>
                <span className="text-muted">vence {dateBR(c.due_date)}</span>
                <span className="tabular ml-auto font-bold">{money(c.amount_cents)}</span>
                {MONEY_METHODS.map((m) => (
                  <Button key={m.method} size="md" variant="ghost" onClick={() => pay(c.id, m.method)}>
                    {m.label}
                  </Button>
                ))}
              </div>
            ))}
          </Card>
        </section>
      )}
      <section>
        <SectionTitle>Assinantes</SectionTitle>
        {!subs.data?.length ? (
          <Card>
            <EmptyState icon={<Plus className="size-7" />} title="Nenhuma assinatura" text="Assine um cliente pela ficha dele, em Clientes." />
          </Card>
        ) : (
          <Card className="divide-y divide-line">
            {subs.data.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <PlateBadge plate={s.plate} size="sm" />
                <span className="font-semibold">{s.customer_name}</span>
                <span className="text-muted">{s.plan_name}</span>
                <Badge tone={s.state === 'ok' ? 'ready' : 'receivable'}>{s.state === 'ok' ? 'Em dia' : 'Atrasada'}</Badge>
                <span className="ml-auto text-sm text-muted">
                  {s.washes_per_cycle ? `${s.used_in_cycle} de ${s.washes_per_cycle} no mês` : `${s.used_in_cycle} no mês`} · {money(s.price_cents)}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  )
}

// ---- Planos e pacotes ------------------------------------------------------------------

function PlansTab({ canEdit }: { canEdit: boolean }) {
  const plans = usePlans()
  const packages = usePackagePlans()
  const catalog = useCatalog()
  const [plan, setPlan] = useState<Plan | 'new' | null>(null)
  const [pkg, setPkg] = useState<PackagePlan | 'new' | null>(null)
  const services = new Map(catalog.data?.services.map((s) => [s.id, s.name]))
  const types = new Map(catalog.data?.vehicle_types.map((t) => [t.id, t.name]))
  return (
    <div className="flex flex-col gap-6">
      <section>
        <SectionTitle action={canEdit && <Button size="md" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setPlan('new')}>Novo plano</Button>}>
          Planos de assinatura
        </SectionTitle>
        <Card className="divide-y divide-line">
          {plans.data?.length === 0 && <p className="p-5 text-muted">Nenhum plano ainda.</p>}
          {plans.data?.map((p) => (
            <button key={p.id} disabled={!canEdit} onClick={() => setPlan(p)} className={clsx('flex w-full flex-wrap items-center gap-3 px-5 py-3.5 text-left hover:bg-slate-50', !p.active && 'opacity-50')}>
              <span className="font-semibold">{p.name}</span>
              <span className="text-sm text-muted">{p.service_ids.map((id) => services.get(id)).join(', ')}</span>
              <span className="text-sm text-muted">{p.washes_per_cycle ? `${p.washes_per_cycle} por mês` : 'ilimitado'}</span>
              <span className="ml-auto text-sm">{p.prices.map((x) => `${types.get(x.vehicle_type_id)}: ${money(x.price_cents)}`).join(' · ')}</span>
            </button>
          ))}
        </Card>
      </section>
      <section>
        <SectionTitle action={canEdit && <Button size="md" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setPkg('new')}>Novo pacote</Button>}>
          Pacotes pré-pagos
        </SectionTitle>
        <Card className="divide-y divide-line">
          {packages.data?.length === 0 && <p className="p-5 text-muted">Nenhum pacote ainda.</p>}
          {packages.data?.map((p) => (
            <button key={p.id} disabled={!canEdit} onClick={() => setPkg(p)} className={clsx('flex w-full flex-wrap items-center gap-3 px-5 py-3.5 text-left hover:bg-slate-50', !p.active && 'opacity-50')}>
              <span className="font-semibold">{p.name}</span>
              <span className="text-sm text-muted">
                {p.quantity}× {services.get(p.service_id)} · {types.get(p.vehicle_type_id)}
              </span>
              <span className="tabular ml-auto font-bold">{money(p.price_cents)}</span>
            </button>
          ))}
        </Card>
      </section>
      {plan && <PlanSheet plan={plan === 'new' ? null : plan} onClose={() => setPlan(null)} />}
      {pkg && <PackageSheet plan={pkg === 'new' ? null : pkg} onClose={() => setPkg(null)} />}
    </div>
  )
}

function PlanSheet({ plan, onClose }: { plan: Plan | null; onClose: () => void }) {
  const catalog = useCatalog()
  const actions = useRecurringActions()
  const toast = useToast()
  const [name, setName] = useState(plan?.name ?? '')
  const [limit, setLimit] = useState(plan?.washes_per_cycle ? String(plan.washes_per_cycle) : '')
  const [serviceIds, setServiceIds] = useState<string[]>(plan?.service_ids ?? [])
  const [prices, setPrices] = useState<Record<string, string>>(
    Object.fromEntries((plan?.prices ?? []).map((p) => [p.vehicle_type_id, centsToInput(p.price_cents)])),
  )
  const [active, setActive] = useState(plan?.active ?? true)
  const save = () =>
    actions.savePlan.mutate(
      {
        id: plan?.id,
        body: {
          name,
          washes_per_cycle: limit ? Number(limit) : null,
          service_ids: serviceIds,
          prices: Object.entries(prices)
            .map(([vehicle_type_id, v]) => ({ vehicle_type_id, price_cents: parseMoney(v) ?? 0 }))
            .filter((p) => p.price_cents > 0),
          active,
        },
      },
      { onSuccess: () => (toast.success('Plano salvo.'), onClose()), onError: (e) => toast.error(e.message) },
    )
  return (
    <Sheet open onClose={onClose} title={plan ? 'Editar plano' : 'Novo plano'} wide footer={<Button block size="lg" loading={actions.savePlan.isPending} onClick={save}>Salvar</Button>}>
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome" placeholder="Ex.: Lavagem ilimitada" value={name} onChange={(e) => setName(e.target.value)} />
          <Field label="Lavagens por mês" hint="Vazio = ilimitado" type="number" min={1} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </div>
        <p className="text-sm font-semibold">Serviços incluídos</p>
        <div className="flex flex-wrap gap-2">
          {catalog.data?.services.filter((s) => s.active).map((s) => {
            const on = serviceIds.includes(s.id)
            return (
              <button key={s.id} onClick={() => setServiceIds(on ? serviceIds.filter((x) => x !== s.id) : [...serviceIds, s.id])} className={clsx('h-11 rounded-xl px-4 font-semibold', on ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}>
                {s.name}
              </button>
            )
          })}
        </div>
        <p className="text-sm font-semibold">Mensalidade por tipo de veículo (vazio = não oferecido)</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {catalog.data?.vehicle_types.filter((t) => t.active).map((t) => (
            <Field key={t.id} label={t.name} inputMode="decimal" placeholder="0,00" value={prices[t.id] ?? ''} onChange={(e) => setPrices({ ...prices, [t.id]: e.target.value })} />
          ))}
        </div>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand-600" checked={active} onChange={(e) => setActive(e.target.checked)} /> Plano à venda
        </label>
      </div>
    </Sheet>
  )
}

function PackageSheet({ plan, onClose }: { plan: PackagePlan | null; onClose: () => void }) {
  const catalog = useCatalog()
  const actions = useRecurringActions()
  const toast = useToast()
  const [form, setForm] = useState({
    name: plan?.name ?? '',
    service_id: plan?.service_id ?? '',
    vehicle_type_id: plan?.vehicle_type_id ?? '',
    quantity: String(plan?.quantity ?? 5),
    price: plan ? centsToInput(plan.price_cents) : '',
    valid_days: plan?.valid_days ? String(plan.valid_days) : '',
    active: plan?.active ?? true,
  })
  const save = () =>
    actions.savePackagePlan.mutate(
      {
        id: plan?.id,
        body: {
          name: form.name,
          service_id: form.service_id,
          vehicle_type_id: form.vehicle_type_id,
          quantity: Number(form.quantity),
          price_cents: parseMoney(form.price) ?? 0,
          valid_days: form.valid_days ? Number(form.valid_days) : null,
          active: form.active,
        },
      },
      { onSuccess: () => (toast.success('Pacote salvo.'), onClose()), onError: (e) => toast.error(e.message) },
    )
  const select = 'h-12 w-full rounded-xl bg-white px-3 ring-1 ring-line'
  return (
    <Sheet open onClose={onClose} title={plan ? 'Editar pacote' : 'Novo pacote'} footer={<Button block size="lg" loading={actions.savePackagePlan.isPending} onClick={save}>Salvar</Button>}>
      <div className="flex flex-col gap-3">
        <Field label="Nome" placeholder="Ex.: 5 lavagens completas" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Serviço
          <select className={select} value={form.service_id} onChange={(e) => setForm({ ...form, service_id: e.target.value })}>
            <option value="">Escolha</option>
            {catalog.data?.services.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Tipo de veículo
          <select className={select} value={form.vehicle_type_id} onChange={(e) => setForm({ ...form, vehicle_type_id: e.target.value })}>
            <option value="">Escolha</option>
            {catalog.data?.vehicle_types.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Lavagens" type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          <Field label="Preço" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <Field label="Validade (dias)" type="number" value={form.valid_days} onChange={(e) => setForm({ ...form, valid_days: e.target.value })} />
        </div>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand-600" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Pacote à venda
        </label>
      </div>
    </Sheet>
  )
}

// ---- Fidelidade e indicação ------------------------------------------------------------

function LoyaltyTab({ canEdit }: { canEdit: boolean }) {
  const loyalty = useLoyalty()
  const catalog = useCatalog()
  const actions = useRecurringActions()
  const toast = useToast()
  const [form, setForm] = useState(loyalty.data)
  const [referral, setReferral] = useState('')
  useEffect(() => {
    if (loyalty.data) {
      setForm(loyalty.data)
      setReferral(loyalty.data.referral_discount_cents ? centsToInput(loyalty.data.referral_discount_cents) : '')
    }
  }, [loyalty.data])
  if (!form) return <PageLoader />
  const services = catalog.data?.services.filter((s) => s.active) ?? []
  const save = () =>
    actions.saveLoyalty.mutate(
      { ...form, referral_discount_cents: parseMoney(referral) ?? 0 },
      { onSuccess: () => toast.success('Fidelidade salva.'), onError: (e) => toast.error(e.message) },
    )
  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4 p-5">
        <label className="flex items-center gap-3 text-lg font-semibold">
          <input type="checkbox" disabled={!canEdit} className="size-6 accent-brand-600" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
          Cartela de fidelidade ligada
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Lavagens pagas para ganhar uma grátis" type="number" min={2} disabled={!canEdit} value={form.washes_required} onChange={(e) => setForm({ ...form, washes_required: Number(e.target.value) })} />
          <Field label="Carimbo vale por (dias, opcional)" type="number" disabled={!canEdit} value={form.valid_days ?? ''} onChange={(e) => setForm({ ...form, valid_days: e.target.value ? Number(e.target.value) : null })} />
        </div>
        <p className="text-sm font-semibold">Serviços que contam carimbo</p>
        <div className="flex flex-wrap gap-2">
          {services.map((s) => {
            const on = form.counted_service_ids?.includes(s.id)
            return (
              <button key={s.id} disabled={!canEdit} onClick={() => setForm({ ...form, counted_service_ids: on ? form.counted_service_ids?.filter((x) => x !== s.id) : [...(form.counted_service_ids ?? []), s.id] })} className={clsx('h-11 rounded-xl px-4 font-semibold', on ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}>
                {s.name}
              </button>
            )
          })}
        </div>
        <p className="text-sm font-semibold">Prêmio</p>
        <div className="flex flex-wrap gap-2">
          {services.map((s) => (
            <button key={s.id} disabled={!canEdit} onClick={() => setForm({ ...form, reward_service_id: s.id })} className={clsx('h-11 rounded-xl px-4 font-semibold', form.reward_service_id === s.id ? 'bg-ready text-white' : 'bg-white ring-1 ring-line')}>
              {s.name}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">Lavagens grátis e de assinatura não contam carimbo; as de pacote contam.</p>
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <p className="text-lg font-semibold">Indicação</p>
        <Field label="Desconto para quem indica e para quem foi indicado (R$)" hint="Vazio = indicação desligada" inputMode="decimal" disabled={!canEdit} value={referral} onChange={(e) => setReferral(e.target.value)} />
        <p className="text-sm text-muted">Cada cliente tem um código no link pessoal. O cliente novo informa o código na primeira visita; os dois ganham o desconto na próxima lavagem.</p>
      </Card>
      {canEdit && (
        <Button size="lg" className="self-start" loading={actions.saveLoyalty.isPending} onClick={save}>
          Salvar
        </Button>
      )}
    </div>
  )
}

// ---- Promoções -------------------------------------------------------------------------

function PromotionsTab({ canEdit }: { canEdit: boolean }) {
  const promos = usePromotions()
  const [editing, setEditing] = useState<Promotion | 'new' | null>(null)
  return (
    <section>
      <SectionTitle action={canEdit && <Button size="md" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Nova promoção</Button>}>
        Descontos por dia e horário
      </SectionTitle>
      <Card className="divide-y divide-line">
        {promos.data?.length === 0 && <p className="p-5 text-muted">Nenhuma promoção. Ex.: 15% de terça a quinta, das 8h às 11h.</p>}
        {promos.data?.map((p) => (
          <button key={p.id} disabled={!canEdit} onClick={() => setEditing(p)} className={clsx('flex w-full flex-wrap items-center gap-3 px-5 py-3.5 text-left hover:bg-slate-50', !p.active && 'opacity-50')}>
            <span className="font-semibold">{p.name}</span>
            <Badge tone="brand">{p.percent}%</Badge>
            <span className="text-sm text-muted">
              {p.weekdays.map((d) => WEEKDAYS[d]?.slice(0, 3)).join(', ')} · {p.starts.slice(0, 5)} às {p.ends.slice(0, 5)}
            </span>
          </button>
        ))}
      </Card>
      <p className="mt-3 text-sm text-muted">A promoção entra sozinha na entrada do carro e no agendamento, só sobre os serviços. Não acumula com outra promoção.</p>
      {editing && <PromotionSheet promo={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  )
}

function PromotionSheet({ promo, onClose }: { promo: Promotion | null; onClose: () => void }) {
  const actions = useRecurringActions()
  const toast = useToast()
  const [form, setForm] = useState({
    name: promo?.name ?? '',
    weekdays: promo?.weekdays ?? [1, 2, 3],
    starts: promo?.starts.slice(0, 5) ?? '08:00',
    ends: promo?.ends.slice(0, 5) ?? '11:00',
    percent: promo?.percent ?? 10,
    active: promo?.active ?? true,
  })
  const save = () =>
    actions.savePromotion.mutate(
      { id: promo?.id, body: form },
      { onSuccess: () => (toast.success('Promoção salva.'), onClose()), onError: (e) => toast.error(e.message) },
    )
  return (
    <Sheet open onClose={onClose} title={promo ? 'Editar promoção' : 'Nova promoção'} footer={<Button block size="lg" loading={actions.savePromotion.isPending} onClick={save}>Salvar</Button>}>
      <div className="flex flex-col gap-4">
        <Field label="Nome" placeholder="Ex.: Manhã de terça" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((d, i) => {
            const on = form.weekdays.includes(i)
            return (
              <button key={d} onClick={() => setForm({ ...form, weekdays: on ? form.weekdays.filter((x) => x !== i) : [...form.weekdays, i] })} className={clsx('h-11 rounded-xl px-3 font-semibold', on ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}>
                {d.slice(0, 3)}
              </button>
            )
          })}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Das" type="time" value={form.starts} onChange={(e) => setForm({ ...form, starts: e.target.value })} />
          <Field label="Às" type="time" value={form.ends} onChange={(e) => setForm({ ...form, ends: e.target.value })} />
          <Field label="Desconto (%)" type="number" min={1} max={100} value={form.percent} onChange={(e) => setForm({ ...form, percent: Number(e.target.value) })} />
        </div>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand-600" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Promoção ligada
        </label>
      </div>
    </Sheet>
  )
}

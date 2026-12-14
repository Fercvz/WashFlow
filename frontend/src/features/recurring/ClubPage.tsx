import clsx from 'clsx'
import { MessageCircle, Pencil, Plus, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { isOwner, useMe } from '@/features/auth/useMe'
import { isoDate } from '@/features/insights/api'
import { openWhatsApp, useCatalog } from '@/features/orders/api'
import { WEEKDAYS } from '@/features/scheduling/api'
import { centsToInput, dateBR, money, parseMoney } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { BottomBar } from '@/shared/ui/BottomBar'
import { Badge, Card, EmptyState, Field, PageLoader, PlateBadge, SectionTitle } from '@/shared/ui/primitives'
import { CheckList } from '@/shared/ui/CheckList'
import { genderOf } from '@/shared/ui/ChoicePills'
import { AudiencePicker, audienceText, type AudienceValue } from './AudiencePicker'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { CLUB_TABS } from '@/features/panel/nav'
import { PageHeader, usePageTab } from '@/features/panel/PageTabs'
import {
  MONEY_METHODS,
  useLoyalty,
  useLoyaltyMembers,
  usePackageHolders,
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

/** Clube: o que faz o cliente voltar e pagar antes. */
export function ClubPage() {
  const { data: me } = useMe()
  const owner = isOwner(me)
  const [tab] = usePageTab(CLUB_TABS)
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      <PageHeader title="Clube" tabs={CLUB_TABS} current={tab} />
      <div className="mt-6">
        {tab === 'subs' && <SubscriptionsTab canEdit={owner} />}
        {tab === 'packages' && <PackagesTab canEdit={owner} />}
        {tab === 'loyalty' && <LoyaltyTab part="loyalty" canEdit={owner} />}
        {tab === 'referral' && <LoyaltyTab part="referral" canEdit={owner} />}
        {tab === 'promos' && <PromotionsTab canEdit={owner} />}
      </div>
    </div>
  )
}

// ---- Assinaturas: cobranças e quem assina cada uma ---------------------------------------

function SubscriptionsTab({ canEdit }: { canEdit: boolean }) {
  const subs = useSubscriptions()
  const plans = usePlans()
  const overdue = useOverdue()
  const actions = useRecurringActions()
  const toast = useToast()
  const [plan, setPlan] = useState<Plan | 'new' | null>(null)
  const charge = async (id: string) => {
    try {
      openWhatsApp((await actions.chargeMessage(id)).whatsapp_url)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const pay = (id: string, method: (typeof MONEY_METHODS)[number]['method']) =>
    actions.payCharge.mutate({ id, method }, { onSuccess: () => toast.success('Mensalidade recebida.'), onError: (e) => toast.error(e.message) })
  if (subs.isLoading || plans.isLoading) return <PageLoader />
  const open = (subs.data ?? []).flatMap((s) =>
    (s.state === 'cancelled' ? [] : s.charges).filter((c) => !c.paid_at && c.due_date === isoDate(new Date())).map((c) => ({ s, c })),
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
          <SectionTitle>Mensalidades de hoje</SectionTitle>
          <Card className="divide-y divide-line">
            {open.map(({ s, c }) => (
              <div key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="font-semibold">{s.customer_name}</span>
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
      {plans.data?.length === 0 && (
        <Card>
          <EmptyState icon={<Plus className="size-7" />} title="Nenhuma assinatura criada" text="Crie a assinatura (o que inclui e o preço). Depois venda pela ficha do cliente." />
        </Card>
      )}
      {plans.data?.map((p) => {
        const people = (subs.data ?? []).filter((s) => s.plan_id === p.id && s.state !== 'cancelled')
        return (
          <Group
            key={p.id}
            title={p.name}
            muted={!p.active}
            detail={`${p.washes_per_cycle ? `${p.washes_per_cycle} lavagens por mês` : 'Lavagens à vontade'}${p.active ? '' : ' · fora de venda'}`}
            count={people.length}
            onEdit={canEdit ? () => setPlan(p) : undefined}
            empty="Ninguém assinou ainda. Venda pela ficha do cliente."
          >
            {people.map((s) => (
              <Person key={s.id} id={s.customer_id} name={s.customer_name} plate={s.plate}>
                <Badge tone={s.state === 'ok' ? 'ready' : 'receivable'}>{s.state === 'ok' ? 'Em dia' : 'Atrasada'}</Badge>
                <span className="text-sm text-muted">
                  {s.washes_per_cycle ? `${s.used_in_cycle} de ${s.washes_per_cycle} no mês` : `${s.used_in_cycle} no mês`} · {money(s.price_cents)}
                </span>
              </Person>
            ))}
          </Group>
        )
      })}
      {canEdit && (
        <BottomBar>
          <Button size="lg" onClick={() => setPlan('new')} icon={<Plus className="size-6" />}>Nova assinatura</Button>
        </BottomBar>
      )}
      {plan && <PlanSheet plan={plan === 'new' ? null : plan} onClose={() => setPlan(null)} />}
    </div>
  )
}

// ---- Grupo com as pessoas dentro (assinatura, pacote, fidelidade) -----------------------

function Group({
  title,
  detail,
  count,
  muted,
  onEdit,
  empty,
  children,
}: {
  title: string
  detail: string
  count: number
  muted?: boolean
  onEdit?: () => void
  empty: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <Card className={clsx('flex items-center gap-3 px-4 py-3', muted && 'opacity-60')}>
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-bold">{title}</p>
        <p className="text-sm text-muted">{detail}</p>
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Ver quem está em ${title}: ${count}`}
        title="Ver as pessoas"
        className={clsx(
          'flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-base font-bold active:scale-95',
          count > 0 ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500',
        )}
      >
        <Users className="size-5" /> {count}
      </button>
      {onEdit && (
        <button type="button" onClick={onEdit} aria-label={`Editar ${title}`} title="Editar" className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-50">
          <Pencil className="size-5" />
        </button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={`${title} · ${count} ${count === 1 ? 'pessoa' : 'pessoas'}`}>
        <div className="-mx-6 -mt-5 divide-y divide-line">{count === 0 ? <p className="px-6 py-3 text-muted">{empty}</p> : children}</div>
      </Sheet>
    </Card>
  )
}

function Person({ id, name, plate, children }: { id: string; name: string; plate?: string | null; children?: ReactNode }) {
  return (
    <Link to={`/painel/clientes/${id}`} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-6 py-3 hover:bg-slate-50 active:bg-slate-100">
      {plate && <PlateBadge plate={plate} size="sm" />}
      <span className="font-semibold">{name}</span>
      {children}
    </Link>
  )
}

// ---- Pacotes ---------------------------------------------------------------------------

function PackagesTab({ canEdit }: { canEdit: boolean }) {
  const packages = usePackagePlans()
  const holders = usePackageHolders()
  const catalog = useCatalog()
  const [pkg, setPkg] = useState<PackagePlan | 'new' | null>(null)
  if (packages.isLoading) return <PageLoader />
  const typeName = (id: string) => catalog.data?.vehicle_types.find((t) => t.id === id)?.name ?? ''
  return (
    <div className="flex flex-col gap-6">
      {packages.data?.length === 0 && (
        <Card>
          <EmptyState icon={<Plus className="size-7" />} title="Nenhum pacote criado" text="Crie o pacote (quantas lavagens e o preço). Depois venda pela ficha do cliente." />
        </Card>
      )}
      {packages.data?.map((p) => {
        const people = (holders.data ?? []).filter((h) => h.package_plan_id === p.id)
        return (
          <Group
            key={p.id}
            title={p.name}
            muted={!p.active}
            detail={`${p.quantity} lavagens · ${typeName(p.vehicle_type_id)} · ${money(p.price_cents)}${p.active ? '' : ' · fora de venda'}`}
            count={people.length}
            onEdit={canEdit ? () => setPkg(p) : undefined}
            empty="Ninguém com este pacote. Venda pela ficha do cliente."
          >
            {people.map((h) => (
              <Person key={h.id} id={h.customer_id} name={h.customer_name}>
                <span className="text-sm text-muted">
                  restam {h.balance} de {h.quantity}
                  {h.expires_on ? ` · vale até ${dateBR(h.expires_on)}` : ''}
                </span>
                {h.expired && <Badge tone="danger">Vencido</Badge>}
              </Person>
            ))}
          </Group>
        )
      })}
      {canEdit && (
        <BottomBar>
          <Button size="lg" onClick={() => setPkg('new')} icon={<Plus className="size-6" />}>Novo pacote</Button>
        </BottomBar>
      )}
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
      { onSuccess: () => (toast.success('Assinatura salva.'), onClose()), onError: (e) => toast.error(e.message) },
    )
  return (
    <Sheet open onClose={onClose} title={plan ? 'Editar assinatura' : 'Nova assinatura'} wide footer={<Button block size="lg" loading={actions.savePlan.isPending} onClick={save}>Salvar</Button>}>
      <div className="flex flex-col gap-4">
        <Field label="Nome" placeholder="Ex.: Lavagem ilimitada" value={name} onChange={(e) => setName(e.target.value)} />
        <Field inline label="Lavagens por mês" placeholder="Ilimitado" type="number" min={1} value={limit} onChange={(e) => setLimit(e.target.value)} />
        <CheckList
          title="Serviços incluídos"
          items={(catalog.data?.services ?? []).filter((s) => s.active).map((s) => ({ id: s.id, label: s.name }))}
          selected={serviceIds}
          onToggle={(id) => setServiceIds(serviceIds.includes(id) ? serviceIds.filter((x) => x !== id) : [...serviceIds, id])}
        />
        <p className="text-sm font-semibold">
          Mensalidade por tipo de veículo
        </p>
        <div className="flex flex-col gap-2">
          {catalog.data?.vehicle_types.filter((t) => t.active).map((t) => (
            <Field inline key={t.id} label={t.name} inputMode="decimal" placeholder="Não oferecido" value={prices[t.id] ?? ''} onChange={(e) => setPrices({ ...prices, [t.id]: e.target.value })} />
          ))}
        </div>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand-600" checked={active} onChange={(e) => setActive(e.target.checked)} /> Assinatura à venda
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
  return (
    <Sheet open onClose={onClose} title={plan ? 'Editar pacote' : 'Novo pacote'} footer={<Button block size="lg" loading={actions.savePackagePlan.isPending} onClick={save}>Salvar</Button>}>
      <div className="flex flex-col gap-3">
        <Field label="Nome" placeholder="Ex.: 5 lavagens completas" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <CheckList
          single
          title="Serviço"
          items={(catalog.data?.services ?? []).filter((s) => s.active).map((s) => ({ id: s.id, label: s.name }))}
          selected={[form.service_id]}
          onToggle={(id) => setForm({ ...form, service_id: id })}
        />
        <CheckList
          single
          title="Tipo de veículo"
          items={(catalog.data?.vehicle_types ?? []).filter((t) => t.active).map((t) => ({ id: t.id, label: t.name }))}
          selected={[form.vehicle_type_id]}
          onToggle={(id) => setForm({ ...form, vehicle_type_id: id })}
        />
        <Field inline label="Lavagens" type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
        <Field inline label="Preço" inputMode="decimal" placeholder="0,00" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        <Field inline label="Validade (dias)" placeholder="Sem prazo" type="number" value={form.valid_days} onChange={(e) => setForm({ ...form, valid_days: e.target.value })} />
        <label className="flex items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand-600" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Pacote à venda
        </label>
      </div>
    </Sheet>
  )
}

// ---- Fidelidade e indicação ------------------------------------------------------------

/** Fidelidade e indicação em abas separadas; as duas salvam a mesma configuração. */
function LoyaltyTab({ part, canEdit }: { part: 'loyalty' | 'referral'; canEdit: boolean }) {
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
      { onSuccess: () => toast.success(part === 'loyalty' ? 'Fidelidade salva.' : 'Indicação salva.'), onError: (e) => toast.error(e.message) },
    )
  return (
    <div className="flex flex-col gap-5">
      {part === 'loyalty' && form.enabled && <LoyaltyMembers required={form.washes_required} />}
      {part === 'loyalty' && (
      <Card className="flex flex-col gap-4 p-5">
        <label className="flex items-center gap-3 text-lg font-semibold">
          <input type="checkbox" disabled={!canEdit} className="size-6 accent-brand-600" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
          Cartela de fidelidade ligada
        </label>
        <Field inline label="Lavagens pagas para ganhar uma grátis" type="number" min={2} disabled={!canEdit} value={form.washes_required} onChange={(e) => setForm({ ...form, washes_required: Number(e.target.value) })} />
        <CheckList
          title="Serviços que contam"
          disabled={!canEdit}
          items={services.map((s) => ({ id: s.id, label: s.name }))}
          selected={form.counted_service_ids ?? []}
          onToggle={(id) => {
            const cur = form.counted_service_ids ?? []
            setForm({ ...form, counted_service_ids: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] })
          }}
        />
        <CheckList
          single
          title="Prêmio"
          disabled={!canEdit}
          items={services.map((s) => ({ id: s.id, label: s.name }))}
          selected={form.reward_service_id ? [form.reward_service_id] : []}
          onToggle={(id) => setForm({ ...form, reward_service_id: id })}
        />
        <p className="text-sm text-muted">Lavagens grátis e de assinatura não contam; as de pacote contam.</p>
      </Card>
      )}
      {part === 'referral' && (
      <Card className="flex flex-col gap-3 p-5">
        <Field label="Desconto para quem indica e para quem foi indicado (R$)" placeholder="Desligada" inputMode="decimal" disabled={!canEdit} value={referral} onChange={(e) => setReferral(e.target.value)} />
        <p className="text-sm text-muted">Cada cliente tem um código no link pessoal. O cliente novo informa o código na primeira visita; os dois ganham o desconto na próxima lavagem.</p>
      </Card>
      )}
      {canEdit && (
        <Button size="lg" className="self-start" loading={actions.saveLoyalty.isPending} onClick={save}>
          Salvar
        </Button>
      )}
    </div>
  )
}

/** Quem está na cartela, de quem está mais perto do prêmio para o mais longe. */
function LoyaltyMembers({ required }: { required: number }) {
  const members = useLoyaltyMembers()
  const list = members.data ?? []
  return (
    <Group title="Na cartela" detail={`${required} lavagens pagas dão uma grátis`} count={list.length} empty="Ninguém com carimbo ainda. Cada lavagem paga de um serviço que conta vira um carimbo.">
      {list.map((m) => (
        <Person key={m.customer_id} id={m.customer_id} name={m.customer_name}>
          <span className="text-sm text-muted">
            {m.stamps % required} de {required}
          </span>
          {m.rewards_available > 0 && <Badge tone="ready">{m.rewards_available === 1 ? 'Lavagem grátis disponível' : `${m.rewards_available} lavagens grátis`}</Badge>}
        </Person>
      ))}
    </Group>
  )
}

// ---- Promoções -------------------------------------------------------------------------

function PromotionsTab({ canEdit }: { canEdit: boolean }) {
  const promos = usePromotions()
  const catalog = useCatalog()
  const typeName = (id: string) => catalog.data?.vehicle_types.find((t) => t.id === id)?.name
  const [editing, setEditing] = useState<Promotion | 'new' | null>(null)
  return (
    <section>
      {canEdit && (
        <BottomBar>
          <Button size="lg" onClick={() => setEditing('new')} icon={<Plus className="size-6" />}>Nova promoção</Button>
        </BottomBar>
      )}
      <SectionTitle>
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
            <span className="w-full text-sm font-semibold text-brand-700">
              {audienceText(p.gender, p.vehicle_type_ids, typeName) || 'Para todos'}
            </span>
          </button>
        ))}
      </Card>
      <p className="mt-3 text-sm text-muted">A promoção entra sozinha na entrada do carro e no agendamento, só sobre os serviços, para o público escolhido. Não acumula com outra promoção.</p>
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
  const [audience, setAudience] = useState<AudienceValue>({ gender: genderOf(promo?.gender), vehicle_type_ids: promo?.vehicle_type_ids ?? [] })
  const save = () =>
    actions.savePromotion.mutate(
      { id: promo?.id, body: { ...form, gender: audience.gender || null, vehicle_type_ids: audience.vehicle_type_ids } },
      { onSuccess: () => (toast.success('Promoção salva.'), onClose()), onError: (e) => toast.error(e.message) },
    )
  return (
    <Sheet open onClose={onClose} title={promo ? 'Editar promoção' : 'Nova promoção'} footer={<Button block size="lg" loading={actions.savePromotion.isPending} onClick={save}>Salvar</Button>}>
      <div className="flex flex-col gap-4">
        <Field label="Nome" placeholder="Ex.: Manhã de terça" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <CheckList
          title="Dias da semana"
          items={WEEKDAYS.map((d, i) => ({ id: String(i), label: d }))}
          selected={form.weekdays.map(String)}
          onToggle={(id) => {
            const i = Number(id)
            setForm({ ...form, weekdays: form.weekdays.includes(i) ? form.weekdays.filter((x) => x !== i) : [...form.weekdays, i].sort() })
          }}
        />
        <Field inline label="Das" type="time" value={form.starts} onChange={(e) => setForm({ ...form, starts: e.target.value })} />
        <Field inline label="Às" type="time" value={form.ends} onChange={(e) => setForm({ ...form, ends: e.target.value })} />
        <Field inline label="Desconto (%)" type="number" min={1} max={100} value={form.percent} onChange={(e) => setForm({ ...form, percent: Number(e.target.value) })} />
        <AudiencePicker value={audience} onChange={setAudience} />
        <label className="flex items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand-600" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Promoção ligada
        </label>
      </div>
    </Sheet>
  )
}

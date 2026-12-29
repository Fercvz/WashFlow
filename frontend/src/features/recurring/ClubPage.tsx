import clsx from 'clsx'
import { Award, CalendarDays, Car, Check, CheckCircle2, ChevronDown, ChevronRight, Gift, Info, MessageCircle, Minus, Pause, Plus, Ticket, Trash2, Users } from 'lucide-react'
import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { S } from '@/api/client'
import { isOwner, useMe } from '@/features/auth/useMe'
import { isoDate } from '@/features/insights/api'
import { useCatalog } from '@/features/orders/api'
import { useWhatsApp } from '@/features/orders/useWhatsApp'
import { WEEKDAYS } from '@/features/scheduling/api'
import { centsToInput, money, parseMoney } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { BottomBar } from '@/shared/ui/BottomBar'
import { Badge, Card, EmptyState, Field, PageLoader, SectionTitle } from '@/shared/ui/primitives'
import { CheckList } from '@/shared/ui/CheckList'
import { Collapsible } from '@/shared/ui/Collapsible'
import { genderOf } from '@/shared/ui/ChoicePills'
import { AudiencePicker, audienceText, type AudienceValue } from './AudiencePicker'
import { CampaignsTab } from './CampaignsTab'
import { loyaltySaved, weekdaysText } from './club'
import { clubPeopleHref } from './ClubPeoplePage'
import { Sheet } from '@/shared/ui/Sheet'
import { Switch, SwitchRow } from '@/shared/ui/Switch'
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
  const [params] = useSearchParams()
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      <PageHeader title="Clube" tabs={CLUB_TABS} current={tab} />
      <div className="mt-6">
        {tab === 'subs' && <SubscriptionsTab canEdit={owner} />}
        {tab === 'packages' && <PackagesTab canEdit={owner} />}
        {tab === 'loyalty' && <LoyaltyTab part="loyalty" canEdit={owner} />}
        {tab === 'referral' && <LoyaltyTab part="referral" canEdit={owner} />}
        {tab === 'promos' && <PromotionsTab canEdit={owner} />}
        {tab === 'campaigns' && owner && <CampaignsTab inactiveDays={Number(params.get('inativos')) || null} />}
      </div>
    </div>
  )
}

// ---- Assinaturas: cobranças e quem assina cada uma ---------------------------------------

function SubscriptionsTab({ canEdit }: { canEdit: boolean }) {
  const subs = useSubscriptions()
  const plans = usePlans()
  const overdue = useOverdue(canEdit)
  const actions = useRecurringActions()
  const toast = useToast()
  const sendWhatsApp = useWhatsApp()
  const [plan, setPlan] = useState<Plan | 'new' | null>(null)
  const charge = async (id: string) => {
    try {
      sendWhatsApp((await actions.chargeMessage(id)).whatsapp_url)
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
        <Collapsible
          id="clube.vencidas"
          title={
            <span className="flex min-w-0 items-center gap-2">
              Mensalidades vencidas
              <span className="tabular rounded-full bg-orange-100 px-2.5 py-0.5 text-sm tracking-normal text-orange-800 normal-case">
                {overdue.data.length} · {money(overdue.data.reduce((t, o) => t + o.charge.amount_cents, 0))}
              </span>
            </span>
          }
        >
          <Card className="divide-y divide-line overflow-hidden ring-orange-200">
            {overdue.data.map((o) => (
              <div key={o.charge.id} className="flex items-center gap-3 py-3 pr-2 pl-4">
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate font-bold">{o.customer_name}</span>
                    <span className="tabular shrink-0 font-extrabold">{money(o.charge.amount_cents)}</span>
                  </p>
                  <p className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate text-muted">{o.plan_name}</span>
                    <span className="shrink-0 font-semibold text-orange-700">{o.days_late === 1 ? '1 dia de atraso' : `${o.days_late} dias de atraso`}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => charge(o.charge.id)}
                  aria-label={`Cobrar ${o.customer_name} no WhatsApp`}
                  title="Cobrar no WhatsApp"
                  className="grid size-12 shrink-0 place-items-center rounded-xl hover:bg-emerald-50 active:bg-emerald-100"
                >
                  <MessageCircle className="size-6 text-emerald-600" />
                </button>
              </div>
            ))}
          </Card>
        </Collapsible>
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
            paused={p.active ? undefined : 'Pausada'}
            detail={planPrice(p.prices.map((x) => x.price_cents))}
            count={people.length}
            onEdit={canEdit ? () => setPlan(p) : undefined}
            to={clubPeopleHref('assinatura', p.id)}
          />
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

/** Preço da assinatura: um valor só ou "desde" o menor, quando muda pelo tipo de veículo. */
const planPrice = (cents: number[]) =>
  !cents.length ? 'Sem preço' : Math.min(...cents) === Math.max(...cents) ? `${money(cents[0]!)}/mês` : `desde ${money(Math.min(...cents))}/mês`

function Group({
  title,
  detail,
  count,
  paused,
  onEdit,
  to,
}: {
  title: string
  detail: string
  count: number
  /** Rótulo quando está fora de venda. */
  paused?: string
  /** Dono: tocar no cartão abre a edição. A equipe só vê as pessoas. */
  onEdit?: () => void
  /** Tela inteira com as pessoas, filtros e mensagens. */
  to: string
}) {
  const body = (
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-x-2 text-base leading-snug font-bold sm:text-lg">
        <span className="min-w-0 break-words">{title}</span>
        {paused && <Badge tone="receivable">{paused}</Badge>}
      </p>
      <p className="text-sm text-muted sm:text-base">{detail}</p>
    </div>
  )
  return (
    <Card className={clsx('flex items-center gap-2 py-3 pr-1 pl-4', paused && 'bg-slate-50')}>
      {onEdit ? (
        <button type="button" onClick={onEdit} aria-label={`Editar ${title}`} className="flex min-w-0 flex-1 text-left">
          {body}
        </button>
      ) : (
        <Link to={to} className="flex min-w-0 flex-1">
          {body}
        </Link>
      )}
      {/* Largura fixa: "1 cliente" e "23 clientes" ocupam o mesmo espaço. */}
      <Link
        to={to}
        aria-label={`Ver quem está em ${title}: ${count}`}
        className={clsx(
          'tabular flex h-10 w-[7.5rem] shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-bold whitespace-nowrap active:scale-95',
          count > 0 ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500',
        )}
      >
        <Users className="size-[18px] shrink-0" /> {count === 1 ? '1 cliente' : `${count} clientes`}
      </Link>
      <button
        type="button"
        onClick={onEdit}
        disabled={!onEdit}
        aria-hidden={!onEdit}
        tabIndex={onEdit ? 0 : -1}
        aria-label={`Editar ${title}`}
        className={clsx('grid h-10 w-8 shrink-0 place-items-center rounded-xl text-slate-400', !onEdit && 'invisible')}
      >
        <ChevronRight className="size-6" />
      </button>
    </Card>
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
            paused={p.active ? undefined : 'Pausado'}
            detail={`${money(p.price_cents)} · ${p.quantity} lavagens · ${typeName(p.vehicle_type_id)}`}
            count={people.length}
            onEdit={canEdit ? () => setPkg(p) : undefined}
            to={clubPeopleHref('pacote', p.id)}
          />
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

type PlanStatus = 'active' | 'paused' | 'delete'
type Loyalty = S['LoyaltySettingsIO']

/** Caixa com título, como na edição: serviços, valores e status. */
function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl ring-1 ring-line">
      <h3 className="flex min-h-12 items-center bg-slate-50 px-4 text-[15px] font-bold">{title}</h3>
      <div className="divide-y divide-line bg-white px-4">{children}</div>
    </section>
  )
}

/** Linha com rótulo à esquerda e campo à direita (valor, quantidade, prazo). */
function ValueRow({ label, prefix, ...rest }: { label: string; prefix?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex min-h-14 items-center gap-3 py-1.5">
      <span className="min-w-0 flex-1 font-semibold text-slate-700">{label}</span>
      <span className="flex h-11 w-36 shrink-0 items-center rounded-xl bg-white px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-brand-500">
        {prefix && <span className="mr-1 text-slate-500">{prefix}</span>}
        <input {...rest} className="w-full min-w-0 bg-transparent text-right text-base outline-none placeholder:text-slate-400" />
      </span>
    </label>
  )
}

const STATUS_OPTIONS: { key: PlanStatus; label: string; icon: ReactNode; on: string; off: string }[] = [
  { key: 'active', label: 'Ativa', icon: <CheckCircle2 className="size-5" />, on: 'bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500', off: 'text-emerald-700' },
  { key: 'paused', label: 'Pausar', icon: <Pause className="size-5" />, on: 'bg-orange-50 text-orange-700 ring-2 ring-orange-500', off: 'text-orange-600' },
  { key: 'delete', label: 'Excluir', icon: <Trash2 className="size-5" />, on: 'bg-red-50 text-red-600 ring-2 ring-red-500', off: 'text-red-600' },
]

/** Ativa (à venda), Pausar (fora de venda, quem tem continua) e Excluir (some da lista). */
function StatusPicker({ title, value, onChange, canDelete, deleteNote }: { title: string; value: PlanStatus; onChange: (s: PlanStatus) => void; canDelete: boolean; deleteNote: string }) {
  const options = canDelete ? STATUS_OPTIONS : STATUS_OPTIONS.filter((o) => o.key !== 'delete')
  return (
    <section className="overflow-hidden rounded-2xl ring-1 ring-line">
      <h3 className="flex min-h-12 items-center bg-slate-50 px-4 text-[15px] font-bold">{title}</h3>
      <div className="bg-white p-3">
        <div role="radiogroup" aria-label={title} className={clsx('grid gap-2', options.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
          {options.map((o) => (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={value === o.key}
              onClick={() => onChange(o.key)}
              className={clsx(
                'flex h-12 items-center justify-center gap-1.5 rounded-xl font-bold transition active:scale-[0.98]',
                value === o.key ? o.on : clsx('bg-white ring-1 ring-line', o.off),
              )}
            >
              {o.icon}
              {o.label}
            </button>
          ))}
        </div>
        {value === 'paused' && <p className="mt-3 text-sm text-slate-600">Sai da venda. Quem já tem continua usando normalmente.</p>}
        {value === 'delete' && <p className="mt-3 text-sm font-semibold text-red-700">{deleteNote}</p>}
      </div>
    </section>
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
  const [status, setStatus] = useState<PlanStatus>(plan && !plan.active ? 'paused' : 'active')
  const done = (msg: string) => (toast.success(msg), onClose())
  const fail = (e: Error) => toast.error(e.message)
  const save = () => {
    if (plan && status === 'delete') return actions.deletePlan.mutate(plan.id, { onSuccess: () => done('Assinatura excluída.'), onError: fail })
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
          active: status === 'active',
        },
      },
      { onSuccess: () => done('Assinatura salva.'), onError: fail },
    )
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={plan ? 'Editar assinatura' : 'Nova assinatura'}
      wide
      footer={
        <Button icon={status === 'delete' ? <Trash2 className="size-5" /> : <Check className="size-5" />} block size="lg" variant={status === 'delete' ? 'danger' : 'primary'} loading={actions.savePlan.isPending || actions.deletePlan.isPending} onClick={save}>
          {status === 'delete' ? 'Excluir assinatura' : 'Salvar'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome" placeholder="Ex.: Lavagem ilimitada" value={name} onChange={(e) => setName(e.target.value)} />
        <Field inline label="Lavagens por mês" placeholder="Ilimitado" type="number" min={1} value={limit} onChange={(e) => setLimit(e.target.value)} />
        <CheckList
          title="Serviços incluídos"
          items={(catalog.data?.services ?? []).filter((s) => s.active).map((s) => ({ id: s.id, label: s.name }))}
          selected={serviceIds}
          onToggle={(id) => setServiceIds(serviceIds.includes(id) ? serviceIds.filter((x) => x !== id) : [...serviceIds, id])}
        />
        <Box title="Mensalidade por tipo de veículo">
          {catalog.data?.vehicle_types.filter((t) => t.active).map((t) => (
            <ValueRow key={t.id} label={t.name} prefix="R$" inputMode="decimal" placeholder="—" value={prices[t.id] ?? ''} onChange={(e) => setPrices({ ...prices, [t.id]: e.target.value })} />
          ))}
        </Box>
        <StatusPicker
          title="Status da assinatura"
          value={status}
          onChange={setStatus}
          canDelete={!!plan}
          deleteNote="Ao tocar em Excluir assinatura, ela sai da lista. Só dá para excluir quando ninguém mais assina."
        />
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
  })
  const [status, setStatus] = useState<PlanStatus>(plan && !plan.active ? 'paused' : 'active')
  const done = (msg: string) => (toast.success(msg), onClose())
  const fail = (e: Error) => toast.error(e.message)
  const save = () => {
    if (plan && status === 'delete') return actions.deletePackagePlan.mutate(plan.id, { onSuccess: () => done('Pacote excluído.'), onError: fail })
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
          active: status === 'active',
        },
      },
      { onSuccess: () => done('Pacote salvo.'), onError: fail },
    )
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={plan ? 'Editar pacote' : 'Novo pacote'}
      wide
      footer={
        <Button icon={status === 'delete' ? <Trash2 className="size-5" /> : <Check className="size-5" />} block size="lg" variant={status === 'delete' ? 'danger' : 'primary'} loading={actions.savePackagePlan.isPending || actions.deletePackagePlan.isPending} onClick={save}>
          {status === 'delete' ? 'Excluir pacote' : 'Salvar'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome" placeholder="Ex.: 5 lavagens completas" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <CheckList
          single
          title="Serviço"
          items={(catalog.data?.services ?? []).filter((s) => s.active).map((s) => ({ id: s.id, label: s.name }))}
          selected={[form.service_id]}
          onToggle={(id) => setForm({ ...form, service_id: id })}
          defaultOpen={!plan}
        />
        <CheckList
          single
          title="Tipo de veículo"
          items={(catalog.data?.vehicle_types ?? []).filter((t) => t.active).map((t) => ({ id: t.id, label: t.name }))}
          selected={[form.vehicle_type_id]}
          onToggle={(id) => setForm({ ...form, vehicle_type_id: id })}
          defaultOpen={!plan}
        />
        <Box title="Valores do pacote">
          <ValueRow label="Lavagens" type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          <ValueRow label="Preço" prefix="R$" inputMode="decimal" placeholder="0,00" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <ValueRow label="Validade (dias)" type="number" min={1} placeholder="Sem prazo" value={form.valid_days} onChange={(e) => setForm({ ...form, valid_days: e.target.value })} />
        </Box>
        <StatusPicker
          title="Status do pacote"
          value={status}
          onChange={setStatus}
          canDelete={!!plan}
          deleteNote="Ao tocar em Excluir pacote, ele sai da lista e da venda. Quem já comprou continua com as lavagens que sobraram."
        />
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
  const [resetting, setResetting] = useState(false)
  useEffect(() => {
    if (loyalty.data) {
      setForm(loyalty.data)
      setReferral(loyalty.data.referral_discount_cents ? centsToInput(loyalty.data.referral_discount_cents) : '')
    }
  }, [loyalty.data])
  if (!form) return <PageLoader />
  const services = catalog.data?.services.filter((s) => s.active) ?? []
  const reset = () =>
    actions.saveLoyalty.mutate(
      { ...form, enabled: false, washes_required: 10, reward_service_id: null, counted_service_ids: [], referral_discount_cents: parseMoney(referral) ?? 0 },
      { onSuccess: () => (toast.success('Fidelidade excluída.'), setResetting(false)), onError: (e) => toast.error(e.message) },
    )
  const save = () => {
    if (part === 'referral' && form.referral_enabled && !parseMoney(referral)) return toast.error('Coloque o valor do cupom.')
    actions.saveLoyalty.mutate(
      { ...form, referral_enabled: form.referral_enabled ?? form.referral_discount_cents > 0, referral_discount_cents: parseMoney(referral) ?? 0 },
      { onSuccess: (r) => toast.success(part === 'loyalty' ? loyaltySaved(r.stamps_added) : 'Indicação salva.'), onError: (e) => toast.error(e.message) },
    )
  }
  return (
    <div className="flex flex-col gap-5">
      {part === 'loyalty' && form.enabled && <LoyaltyMembers required={form.washes_required} />}
      {part === 'loyalty' && (
        <LoyaltyForm form={form} setForm={setForm} services={services} canEdit={canEdit} />
      )}
      {part === 'referral' && (
        <ReferralForm
          enabled={form.referral_enabled ?? form.referral_discount_cents > 0}
          onToggle={(referral_enabled) => setForm({ ...form, referral_enabled })}
          value={referral}
          onValue={setReferral}
          canEdit={canEdit}
        />
      )}
      {canEdit && part === 'referral' && (
        <BottomBar>
          <Button size="lg" block loading={actions.saveLoyalty.isPending} onClick={save} icon={<Check className="size-5" strokeWidth={3} />}>
            Salvar
          </Button>
        </BottomBar>
      )}
      {canEdit && part === 'loyalty' && (
        <BottomBar>
          <Button size="lg" variant="danger" onClick={() => setResetting(true)} icon={<Trash2 className="size-5" />}>
            Excluir
          </Button>
          <Button size="lg" loading={actions.saveLoyalty.isPending} onClick={save} icon={<Check className="size-5" strokeWidth={3} />}>
            Salvar
          </Button>
        </BottomBar>
      )}
      <Sheet
        open={resetting}
        onClose={() => setResetting(false)}
        title="Excluir a fidelidade?"
        footer={
          <Button size="lg" variant="danger" block loading={actions.saveLoyalty.isPending} onClick={reset} icon={<Trash2 className="size-5" />}>
            Excluir fidelidade
          </Button>
        }
      >
        <p className="text-[15px] text-slate-700">
          A cartela é desligada e a regra volta ao início. Os carimbos que os clientes já ganharam ficam guardados.
        </p>
      </Sheet>
    </div>
  )
}

/** Cartela de fidelidade: liga/desliga, regra, prêmio e serviços que contam. */
function LoyaltyForm({
  form,
  setForm,
  services,
  canEdit,
}: {
  form: Loyalty
  setForm: (f: Loyalty) => void
  services: { id: string; name: string }[]
  canEdit: boolean
}) {
  const [open, setOpen] = useState(true)
  const counted = form.counted_service_ids ?? []
  const step = (d: number) => setForm({ ...form, washes_required: Math.min(50, Math.max(2, form.washes_required + d)) })
  return (
    <div className="flex flex-col gap-3">
      <Card className="flex items-center gap-3 p-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-rose-100 text-rose-700">
          <Gift className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold sm:text-lg">Cartela de fidelidade</p>
          <p className="text-sm text-muted">Recompense seus clientes com lavagens grátis.</p>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1">
          <Switch checked={form.enabled} disabled={!canEdit} onChange={(enabled) => setForm({ ...form, enabled })} label="Cartela de fidelidade" />
          <span className={clsx('rounded-full px-2 py-0.5 text-xs font-bold', form.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
            {form.enabled ? 'Ativada' : 'Desativada'}
          </span>
        </div>
      </Card>

      <Card className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
        <p className="w-full font-bold text-slate-700 sm:w-auto">Regra da fidelidade</p>
        <div className="flex items-center gap-2">
          <button type="button" disabled={!canEdit} onClick={() => step(-1)} aria-label="Menos uma lavagem" className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700 active:bg-brand-100 disabled:opacity-50">
            <Minus className="size-5" strokeWidth={2.5} />
          </button>
          <span className="tabular grid h-11 w-12 place-items-center rounded-xl bg-slate-50 text-2xl font-extrabold" aria-live="polite">
            {form.washes_required}
          </span>
          <button type="button" disabled={!canEdit} onClick={() => step(1)} aria-label="Mais uma lavagem" className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700 active:bg-brand-100 disabled:opacity-50">
            <Plus className="size-5" strokeWidth={2.5} />
          </button>
        </div>
        <p className="border-l border-line pl-3 text-sm leading-tight text-slate-600 sm:text-base">
          lavagens pagas
          <br />
          dão <span className="font-extrabold text-brand-700">1 grátis</span>
        </p>
      </Card>

      <Card className="flex items-start gap-3 p-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
          <Award className="size-6" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div>
            <p className="font-bold">Serviço que ganha</p>
            <p className="text-sm text-muted">Ao completar a cartela, o cliente ganha este serviço.</p>
          </div>
          <label className="relative flex h-12 items-center rounded-xl bg-brand-50/60 ring-1 ring-brand-200 focus-within:ring-2 focus-within:ring-brand-500">
            <Car className="pointer-events-none absolute left-3 size-5 text-brand-700" />
            <select
              aria-label="Serviço que ganha"
              disabled={!canEdit}
              value={form.reward_service_id ?? ''}
              onChange={(e) => setForm({ ...form, reward_service_id: e.target.value || null })}
              className="h-full w-full appearance-none bg-transparent pr-10 pl-11 font-semibold outline-none"
            >
              <option value="">Escolha o serviço</option>
              {services.map((sv) => (
                <option key={sv.id} value={sv.id}>
                  {sv.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 size-5 text-slate-500" />
          </label>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
            <Car className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">Serviços que contam</span>
            <span className="block text-sm text-muted">
              {open ? 'Escolha quais serviços ganham carimbo.' : counted.length === 1 ? '1 selecionado' : `${counted.length} selecionados`}
            </span>
          </span>
          <ChevronDown className={clsx('size-5 shrink-0 text-slate-500 transition', open && 'rotate-180')} />
        </button>
        {open && (
          <div className="flex flex-col gap-3 px-4 pb-4">
            <div className="grid grid-cols-2 gap-2">
              {services.map((sv) => {
                const on = counted.includes(sv.id)
                return (
                  <button
                    key={sv.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={!canEdit}
                    onClick={() => setForm({ ...form, counted_service_ids: on ? counted.filter((x) => x !== sv.id) : [...counted, sv.id] })}
                    className={clsx(
                      'flex min-h-12 items-center gap-2 rounded-xl px-3 text-left text-[15px] leading-tight ring-1 transition active:scale-[0.98] disabled:opacity-60',
                      on ? 'bg-brand-50 font-semibold ring-brand-200' : 'bg-white ring-line',
                    )}
                  >
                    <span className={clsx('grid size-5 shrink-0 place-items-center rounded-full', on ? 'bg-brand-600 text-white' : 'ring-2 ring-slate-300')}>
                      {on && <Check className="size-3.5" strokeWidth={3.5} />}
                    </span>
                    <span className="min-w-0">{sv.name}</span>
                  </button>
                )
              })}
            </div>
            <p className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2.5 text-sm text-brand-800">
              <Info className="size-5 shrink-0" />
              <span>
                Lavagens grátis e de assinatura não contam; as de pacote contam. Serviço marcado depois também vale para as lavagens já pagas.
              </span>
            </p>
          </div>
        )}
      </Card>
    </div>
  )
}

/** Indicação: ligar e desligar fica separado do valor, para pausar sem perder o cupom. */
function ReferralForm({
  enabled,
  onToggle,
  value,
  onValue,
  canEdit,
}: {
  enabled: boolean
  onToggle: (on: boolean) => void
  value: string
  onValue: (v: string) => void
  canEdit: boolean
}) {
  return (
    <Card className="divide-y divide-line">
      <div className="flex items-center gap-3 p-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
          <Users className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="leading-tight font-bold sm:text-lg">Programa de indicação</p>
          <p className={clsx('text-sm font-semibold', enabled ? 'text-emerald-700' : 'text-muted')}>{enabled ? 'Ativado' : 'Desativado'}</p>
        </div>
        <Switch checked={enabled} disabled={!canEdit} onChange={onToggle} label="Programa de indicação" />
      </div>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
            <Ticket className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold">Valor do cupom</p>
            <p className="text-sm text-muted">Quem indica e quem foi indicado ganham este desconto na próxima lavagem.</p>
          </div>
        </div>
        <label className="flex h-14 items-center gap-2 rounded-xl px-4 ring-1 ring-line focus-within:ring-2 focus-within:ring-brand-500">
          <span className="text-lg font-bold text-slate-500">R$</span>
          <input
            aria-label="Valor do cupom"
            inputMode="decimal"
            placeholder="0,00"
            disabled={!canEdit}
            value={value}
            onChange={(e) => onValue(e.target.value)}
            className="tabular h-full min-w-0 flex-1 bg-transparent text-xl font-bold outline-none"
          />
        </label>
        {!enabled && value && <p className="text-sm text-muted">Desligado: o valor fica guardado para quando você ligar de novo.</p>}
        <p className="flex items-start gap-2 rounded-xl bg-brand-50 px-3 py-2.5 text-sm text-brand-800">
          <Info className="mt-0.5 size-5 shrink-0" />
          <span>
            Cada cliente ganha um código próprio, que aparece no link dele para mandar aos amigos. O amigo fala o código na primeira visita e o
            atendente digita na entrada do carro.
          </span>
        </p>
      </div>
    </Card>
  )
}

/** Quem está na cartela: abre a tela inteira com as pessoas. */
function LoyaltyMembers({ required }: { required: number }) {
  const members = useLoyaltyMembers()
  return <Group title="Na cartela" detail={`${required} lavagens pagas dão uma grátis`} count={(members.data ?? []).length} to={clubPeopleHref('fidelidade')} />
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
      <SectionTitle>Descontos por dia e horário</SectionTitle>
      <div className="flex flex-col gap-3">
        {promos.data?.length === 0 && (
          <Card>
            <p className="p-5 text-muted">Nenhuma promoção. Ex.: 15% de terça a quinta, das 8h às 11h.</p>
          </Card>
        )}
        {promos.data?.map((p) => (
          <Card key={p.id}>
            <button
              disabled={!canEdit}
              onClick={() => setEditing(p)}
              className="flex w-full items-center gap-3 p-3 text-left active:bg-slate-50 disabled:cursor-default"
            >
              <span className={clsx('grid size-16 shrink-0 place-content-center rounded-2xl text-center min-[380px]:size-[4.5rem]', p.active ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500')}>
                <span className="tabular text-xl leading-none font-extrabold min-[380px]:text-2xl">{p.percent}%</span>
                <span className="mt-1 text-xs font-bold tracking-wide">OFF</span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 font-bold leading-tight">{p.name}</span>
                  {!p.active && <Badge tone="receivable">Pausada</Badge>}
                </span>
                <span className="flex items-start gap-1.5 text-sm text-slate-600">
                  <CalendarDays className="mt-0.5 size-4 shrink-0 text-slate-400" />
                  <span className="min-w-0">
                    {weekdaysText(p.weekdays)} · <span className="whitespace-nowrap">{p.starts.slice(0, 5)} às {p.ends.slice(0, 5)}</span>
                  </span>
                </span>
                <span className="flex items-start gap-1.5 text-sm text-slate-600">
                  <Users className="mt-0.5 size-4 shrink-0 text-slate-400" />
                  <span className="min-w-0">{audienceText(p.gender, p.vehicle_type_ids, typeName) || 'Para todos'}</span>
                </span>
              </span>
              {canEdit && <ChevronRight className="size-5 shrink-0 text-slate-400" />}
            </button>
          </Card>
        ))}
      </div>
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
    <Sheet open onClose={onClose} title={promo ? 'Editar promoção' : 'Nova promoção'} footer={<Button icon={<Check className="size-5" />} block size="lg" loading={actions.savePromotion.isPending} onClick={save}>Salvar</Button>}>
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
        <SwitchRow label="Promoção ligada" checked={form.active} onChange={(active) => setForm({ ...form, active })} />
      </div>
    </Sheet>
  )
}

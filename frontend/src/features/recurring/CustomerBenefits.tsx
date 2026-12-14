import clsx from 'clsx'
import { Check, Gift, MessageCircle, Package, Repeat, XCircle } from 'lucide-react'
import { useRef, useState } from 'react'
import { newKey, type S } from '@/api/client'
import { isOwner, useMe } from '@/features/auth/useMe'
import { isoDate } from '@/features/insights/api'
import { openWhatsApp, useCatalog } from '@/features/orders/api'
import { dateBR, money } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { DeleteButton } from '@/shared/ui/DeleteButton'
import { Badge, Card } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { ClubIcon } from './ClubIcons'
import { MONEY_METHODS, useBenefits, useClubMessages, usePackagePlans, usePlans, useRecurringActions, type MoneyMethod, type Subscription } from './api'

const STATE = { ok: ['Em dia', 'ready'], overdue: ['Atrasada', 'receivable'], cancelled: ['Cancelada', 'neutral'] } as const

type Vehicle = S['VehicleOut']
const plateOf = (v: Vehicle) => v.plate_display ?? v.provisional_label ?? ''

/** Mensalidade em aberto que já venceu ou vence hoje. */
const openCharge = (s: Subscription) => s.charges.find((c) => !c.paid_at && c.due_date <= isoDate(new Date()))

/** Na ficha do cliente: tudo do clube num lugar só, com vender e receber na mesma tela. */
export function CustomerBenefits({ customerId, vehicles, canMessage = true }: { customerId: string; vehicles: Vehicle[]; canMessage?: boolean }) {
  const benefits = useBenefits(customerId)
  const { data: me } = useMe()
  const [sheet, setSheet] = useState<null | 'package' | 'subscribe'>(null)
  const [receiving, setReceiving] = useState<{ sub: Subscription; chargeId: string; amount: number } | null>(null)
  const b = benefits.data
  if (!b) return null
  const subs = b.subscriptions ?? (b.subscription ? [b.subscription] : [])
  const free = vehicles.filter((v) => !subs.some((s) => s.vehicle_id === v.id))
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Button size="lg" onClick={() => setSheet('subscribe')} disabled={free.length === 0} icon={<Repeat className="size-5" />}>
          Vender assinatura
        </Button>
        <Button size="lg" variant="secondary" onClick={() => setSheet('package')} icon={<Package className="size-5" />}>
          Vender pacote
        </Button>
      </div>
      {vehicles.length === 0 && <p className="text-sm text-muted">Para vender assinatura, inclua o carro do cliente em Veículos.</p>}

      <Card className="divide-y divide-line">
        <section className="flex flex-col gap-3 p-4">
          <h3 className="flex items-center gap-2 font-bold">
            <Repeat className="size-5 text-brand-600" /> Assinatura
          </h3>
          {subs.length === 0 && <p className="text-muted">Nenhuma assinatura.</p>}
          {subs.map((s) => (
            <SubscriptionRow key={s.id} s={s} manyCars={subs.length > 1} onReceive={(chargeId, amount) => setReceiving({ sub: s, chargeId, amount })} />
          ))}
        </section>
        <section className="flex flex-col gap-2 p-4">
          <h3 className="flex items-center gap-2 font-bold">
            <Package className="size-5 text-brand-600" /> Pacotes
          </h3>
          {b.packages.length === 0 && <p className="text-muted">Nenhum pacote com lavagens.</p>}
          {b.packages.map((p) => (
            <div key={p.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold">{p.name}</span>
              <span className="text-sm text-muted">
                restam {p.balance} de {p.quantity}
                {p.expires_on ? ` · vale até ${dateBR(p.expires_on)}` : ''}
              </span>
            </div>
          ))}
        </section>
        {b.loyalty.enabled && (
          <section className="flex flex-col gap-2 p-4">
            <h3 className="flex items-center gap-2 font-bold">
              <Gift className="size-5 text-brand-600" /> Fidelidade
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <span>
                Cartela: {b.loyalty.stamps} de {b.loyalty.required}
              </span>
              {b.loyalty.rewards_available > 0 && <Badge tone="ready">Lavagem grátis disponível</Badge>}
            </div>
          </section>
        )}
      </Card>
      {canMessage && isOwner(me) && <ReadyMessages customerId={customerId} />}
      {sheet === 'package' && <SellPackageSheet customerId={customerId} vehicles={vehicles} onClose={() => setSheet(null)} />}
      {sheet === 'subscribe' && <SubscribeSheet vehicles={free} onClose={() => setSheet(null)} />}
      {receiving && <ReceiveSheet {...receiving} onClose={() => setReceiving(null)} />}
    </div>
  )
}

const MESSAGE_ICON: Record<string, 'subscription' | 'package' | 'loyalty' | undefined> = {
  subscription_use: 'subscription',
  offer_subscriptions: 'subscription',
  package_use: 'package',
  offer_packages: 'package',
  loyalty_progress: 'loyalty',
  reward_ready: 'loyalty',
}

/** Mensagens prontas para este cliente (mesma ideia do link pessoal: um toque abre o WhatsApp). */
function ReadyMessages({ customerId }: { customerId: string }) {
  const q = useClubMessages(customerId)
  if (!q.data?.length) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-bold tracking-wide text-slate-500 uppercase">Enviar no WhatsApp</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {q.data.map((m) => {
          const kind = MESSAGE_ICON[m.key]
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => openWhatsApp(m.whatsapp_url)}
              className={clsx(
                'flex min-h-14 items-center gap-3 rounded-xl px-4 text-left font-semibold ring-1 active:scale-[0.99]',
                m.key === 'debt' ? 'bg-orange-50 text-orange-900 ring-orange-200' : 'bg-white ring-line hover:bg-slate-50',
              )}
            >
              {kind ? <ClubIcon kind={kind} /> : <MessageCircle className="size-6 shrink-0 text-orange-600" />}
              <span className="min-w-0 flex-1">{m.label}</span>
              <MessageCircle className="size-5 shrink-0 text-emerald-600" />
            </button>
          )
        })}
      </div>
    </div>
  )
}

function SubscriptionRow({ s, manyCars, onReceive }: { s: Subscription; manyCars: boolean; onReceive: (chargeId: string, amount: number) => void }) {
  const actions = useRecurringActions()
  const toast = useToast()
  const { data: me } = useMe()
  const due = openCharge(s)
  const charge = async (id: string) => {
    try {
      openWhatsApp((await actions.chargeMessage(id)).whatsapp_url)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const cancel = () =>
    actions.cancelSubscription.mutate(s.id, {
      onSuccess: () => toast.success('Assinatura cancelada. As mensalidades em aberto não serão cobradas.'),
      onError: (e) => toast.error(e.message),
    })
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{s.plan_name}</span>
        <Badge tone={STATE[s.state][1]}>{STATE[s.state][0]}</Badge>
      </div>
      <p className="text-sm text-slate-600">
        {money(s.price_cents)} por mês{manyCars ? ` · ${s.vehicle_model}` : ''}
      </p>
      <p className="text-sm font-semibold text-slate-700">
        {s.washes_per_cycle ? `Usou ${s.used_in_cycle} de ${s.washes_per_cycle} lavagens neste mês` : `Usou ${s.used_in_cycle} lavagens neste mês`}
      </p>
      {due ? (
        <div className="flex flex-col gap-2 rounded-xl bg-orange-50 p-3 ring-1 ring-orange-200">
          <p className="font-semibold text-orange-900">
            Mensalidade de {dateBR(due.due_date)}: {money(due.amount_cents)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="warning" onClick={() => onReceive(due.id, due.amount_cents)} icon={<Check className="size-5" strokeWidth={3} />}>
              Receber
            </Button>
            {isOwner(me) && (
              <Button variant="secondary" onClick={() => charge(due.id)} icon={<MessageCircle className="size-5" />}>
                Cobrar no WhatsApp
              </Button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm font-semibold text-emerald-700">Mensalidade paga. Próxima em {dateBR(s.cycle_end)}.</p>
      )}
      <DeleteButton block size="lg" icon={<XCircle className="size-5" />} label="Cancelar assinatura" armedLabel="Toque de novo para cancelar" loading={actions.cancelSubscription.isPending} onConfirm={cancel} />
    </div>
  )
}

/** Forma de pagamento: botões grandes, um toque. */
function MethodPicker({ value, onChange, withLater }: { value: MoneyMethod | 'later'; onChange: (m: MoneyMethod | 'later') => void; withLater?: boolean }) {
  const options = [...MONEY_METHODS.map((m) => ({ key: m.method as MoneyMethod | 'later', label: m.label })), ...(withLater ? [{ key: 'later' as const, label: 'Receber depois' }] : [])]
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((m) => (
        <button
          key={m.key}
          type="button"
          role="radio"
          aria-checked={value === m.key}
          onClick={() => onChange(m.key)}
          className={clsx('h-14 rounded-xl font-semibold', value === m.key ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line', m.key === 'later' && 'col-span-2')}
        >
          {m.label}
        </button>
      ))}
    </div>
  )
}

function Option({ on, onClick, title, detail, price }: { on: boolean; onClick: () => void; title: string; detail: string; price: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={clsx('flex items-center gap-3 rounded-xl p-4 text-left ring-2', on ? 'bg-brand-50 ring-brand-500' : 'ring-line')}
    >
      <span className={clsx('grid size-6 shrink-0 place-items-center rounded-full', on ? 'bg-brand-600 text-white' : 'ring-2 ring-slate-300')}>
        {on && <Check className="size-4" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="text-sm text-muted">{detail}</span>
      </span>
      <span className="tabular shrink-0 font-bold">{price}</span>
    </button>
  )
}

function SellPackageSheet({ customerId, vehicles, onClose }: { customerId: string; vehicles: Vehicle[]; onClose: () => void }) {
  const plans = usePackagePlans()
  const catalog = useCatalog()
  const actions = useRecurringActions()
  const toast = useToast()
  const key = useRef(newKey())
  const [planId, setPlanId] = useState('')
  const [method, setMethod] = useState<MoneyMethod | 'later'>('pix')
  const typeName = (id: string) => catalog.data?.vehicle_types.find((t) => t.id === id)?.name ?? ''
  const serviceName = (id: string) => catalog.data?.services.find((s) => s.id === id)?.name ?? ''
  const mine = new Set(vehicles.map((v) => v.vehicle_type_id))
  // Primeiro os pacotes do tipo do carro do cliente.
  const list = (plans.data ?? []).filter((p) => p.active).sort((a, b) => Number(mine.has(b.vehicle_type_id)) - Number(mine.has(a.vehicle_type_id)))
  const chosen = list.find((p) => p.id === planId)
  const sell = () =>
    actions.sellPackage.mutate(
      { idempotency_key: key.current, package_plan_id: planId, customer_id: customerId, method: method as MoneyMethod },
      {
        onSuccess: () => {
          key.current = newKey()
          toast.success('Pacote vendido. O valor entrou no faturamento de hoje.')
          onClose()
        },
        onError: (e) => toast.error(e.message),
      },
    )
  return (
    <Sheet
      open
      onClose={onClose}
      title="Vender pacote"
      footer={
        <Button block size="lg" disabled={!chosen} loading={actions.sellPackage.isPending} onClick={sell}>
          {chosen ? `Receber ${money(chosen.price_cents)} e vender` : 'Escolha o pacote'}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm font-semibold text-slate-700">Pacote</p>
        {list.map((p) => (
          <Option
            key={p.id}
            on={planId === p.id}
            onClick={() => setPlanId(p.id)}
            title={p.name}
            detail={`${p.quantity}× ${serviceName(p.service_id)} · ${typeName(p.vehicle_type_id)}${p.valid_days ? ` · vale ${p.valid_days} dias` : ''}`}
            price={money(p.price_cents)}
          />
        ))}
        {plans.data && list.length === 0 && <p className="text-muted">Nenhum pacote à venda. Cadastre em Clube › Pacotes.</p>}
        <p className="mt-2 text-sm font-semibold text-slate-700">Forma de pagamento</p>
        <MethodPicker value={method} onChange={setMethod} />
      </div>
    </Sheet>
  )
}

function SubscribeSheet({ vehicles, onClose }: { vehicles: Vehicle[]; onClose: () => void }) {
  const plans = usePlans()
  const catalog = useCatalog()
  const { data: me } = useMe()
  const actions = useRecurringActions()
  const toast = useToast()
  const key = useRef(newKey())
  const today = isoDate(new Date())
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id ?? '')
  const [planId, setPlanId] = useState('')
  const [dueDay, setDueDay] = useState(Math.min(new Date().getDate(), 28))
  const [method, setMethod] = useState<MoneyMethod | 'later'>('pix')
  const vehicle = vehicles.find((v) => v.id === vehicleId)
  const priceOf = (p: (typeof offered)[number]) => p.prices.find((x) => x.vehicle_type_id === vehicle?.vehicle_type_id)?.price_cents ?? 0
  const offered = (plans.data ?? []).filter((p) => p.active && p.prices.some((x) => x.vehicle_type_id === vehicle?.vehicle_type_id))
  const chosen = offered.find((p) => p.id === planId)
  const serviceNames = (ids: string[]) => ids.map((id) => catalog.data?.services.find((s) => s.id === id)?.name).filter(Boolean).join(', ')
  const save = () =>
    actions.subscribe.mutate(
      {
        plan_id: planId,
        vehicle_id: vehicleId,
        started_on: today,
        due_day: dueDay,
        pay_now_method: method === 'later' ? null : method,
        idempotency_key: method === 'later' ? null : key.current,
      },
      {
        onSuccess: () => {
          key.current = newKey()
          toast.success(method === 'later' ? 'Assinatura criada. A 1ª mensalidade ficou para receber.' : 'Assinatura criada e 1ª mensalidade recebida.')
          onClose()
        },
        onError: (e) => toast.error(e.message),
      },
    )
  return (
    <Sheet
      open
      onClose={onClose}
      title="Vender assinatura"
      footer={
        <Button block size="lg" disabled={!chosen || !vehicleId} loading={actions.subscribe.isPending} onClick={save}>
          {!chosen ? 'Escolha o plano' : method === 'later' ? 'Vender assinatura' : `Receber ${money(priceOf(chosen))} e vender`}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {vehicles.length > 1 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-slate-700">Carro</p>
            {vehicles.map((v) => (
              <Option key={v.id} on={v.id === vehicleId} onClick={() => (setVehicleId(v.id), setPlanId(''))} title={v.model || plateOf(v)} detail={v.model ? plateOf(v) : ''} price="" />
            ))}
          </div>
        )}
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-slate-700">Plano</p>
          {offered.map((p) => (
            <Option
              key={p.id}
              on={planId === p.id}
              onClick={() => setPlanId(p.id)}
              title={p.name}
              detail={`${p.washes_per_cycle ? `${p.washes_per_cycle} lavagens por mês` : 'Lavagens à vontade'} · ${serviceNames(p.service_ids)}`}
              price={`${money(priceOf(p))}/mês`}
            />
          ))}
          {plans.data && offered.length === 0 && (
            <p className="text-muted">{isOwner(me) ? 'Nenhum plano para o tipo deste carro. Cadastre em Clube › Assinaturas.' : 'Nenhum plano para o tipo deste carro.'}</p>
          )}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-slate-700">Vence todo dia</span>
          <select
            value={dueDay}
            onChange={(e) => setDueDay(Number(e.target.value))}
            className="h-14 rounded-xl bg-white px-4 text-lg font-semibold ring-1 ring-line focus:ring-2 focus:ring-brand-500"
          >
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                Dia {d}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-slate-700">1ª mensalidade (hoje)</p>
          <MethodPicker value={method} onChange={setMethod} withLater />
        </div>
      </div>
    </Sheet>
  )
}

function ReceiveSheet({ sub, chargeId, amount, onClose }: { sub: Subscription; chargeId: string; amount: number; onClose: () => void }) {
  const actions = useRecurringActions()
  const toast = useToast()
  const [method, setMethod] = useState<MoneyMethod | 'later'>('pix')
  const pay = () =>
    actions.payCharge.mutate(
      { id: chargeId, method: method as MoneyMethod },
      { onSuccess: () => (toast.success('Mensalidade recebida.'), onClose()), onError: (e) => toast.error(e.message) },
    )
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Receber mensalidade · ${sub.plan_name}`}
      footer={
        <Button block size="lg" variant="success" loading={actions.payCharge.isPending} onClick={pay}>
          Recebi {money(amount)}
        </Button>
      }
    >
      <MethodPicker value={method} onChange={setMethod} />
    </Sheet>
  )
}

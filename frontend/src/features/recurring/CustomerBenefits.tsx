import clsx from 'clsx'
import { Check, MessageCircle, Package, Repeat, Trash2 } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { newKey, type S } from '@/api/client'
import { isOwner, useMe } from '@/features/auth/useMe'
import { isoDate } from '@/features/insights/api'
import { openWhatsApp, useCatalog } from '@/features/orders/api'
import { dateBR, money } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Badge, Card } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { ClubIcon } from './ClubIcons'
import { MONEY_METHODS, useBenefits, useClubMessages, usePackagePlans, usePlans, useRecurringActions, type MoneyMethod, type ReadyMessage, type Subscription } from './api'

const STATE = { ok: ['Em dia', 'ready'], overdue: ['Atrasada', 'receivable'], cancelled: ['Cancelada', 'neutral'] } as const

type Vehicle = S['VehicleOut']
const plateOf = (v: Vehicle) => v.plate_display ?? v.provisional_label ?? ''

/** Mensalidade em aberto que já venceu ou vence hoje. */
const openCharge = (s: Subscription) => s.charges.find((c) => !c.paid_at && c.due_date <= isoDate(new Date()))

/** Na ficha do cliente: tudo do clube num lugar só, com vender, receber e mandar mensagem na mesma tela. */
export function CustomerBenefits({ customerId, vehicles, canMessage = true }: { customerId: string; vehicles: Vehicle[]; canMessage?: boolean }) {
  const benefits = useBenefits(customerId)
  const { data: me } = useMe()
  const owner = isOwner(me)
  const messages = useClubMessages(customerId, canMessage && owner)
  const [sheet, setSheet] = useState<null | 'package' | 'subscribe'>(null)
  const [receiving, setReceiving] = useState<{ sub: Subscription; chargeId: string; amount: number } | null>(null)
  const [cancelling, setCancelling] = useState<Subscription | null>(null)
  const b = benefits.data
  if (!b) return null
  const subs = b.subscriptions ?? (b.subscription ? [b.subscription] : [])
  const free = vehicles.filter((v) => !subs.some((s) => s.vehicle_id === v.id))
  // Só o dono manda mensagem do clube; cada linha leva a mensagem certa para o momento do cliente.
  const pick = (...keys: string[]) => (canMessage && owner ? messages.data?.find((m) => keys.includes(m.key)) : undefined)
  const debt = pick('debt')
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <Button size="lg" className="px-2 text-[15px] sm:px-6 sm:text-base" onClick={() => setSheet('subscribe')} disabled={free.length === 0} icon={<Repeat className="size-5" />}>
          Vender assinatura
        </Button>
        <Button size="lg" variant="secondary" className="px-2 text-[15px] sm:px-6 sm:text-base" onClick={() => setSheet('package')} icon={<Package className="size-5" />}>
          Vender pacote
        </Button>
      </div>
      {vehicles.length === 0 && <p className="text-sm text-muted">Para vender assinatura, inclua o carro do cliente em Veículos.</p>}

      <Card className="divide-y divide-line">
        <ClubLine kind="subscription" label="Assinatura" message={subs.length ? pick('subscription_use') : pick('offer_subscriptions')}>
          {subs.length === 0 && <p className="text-muted">Nenhuma assinatura.</p>}
          {subs.map((s) => (
            <SubscriptionRow
              key={s.id}
              s={s}
              manyCars={subs.length > 1}
              onReceive={(chargeId, amount) => setReceiving({ sub: s, chargeId, amount })}
              onCancel={() => setCancelling(s)}
            />
          ))}
        </ClubLine>
        <ClubLine kind="package" label="Pacotes" message={b.packages.length ? pick('package_use') : pick('offer_packages')}>
          {b.packages.length === 0 && <p className="text-muted">Nenhum pacote.</p>}
          {b.packages.map((p) => (
            <div key={p.id}>
              <p className="font-semibold">{p.name}</p>
              <p className="text-sm text-muted">
                restam {p.balance} de {p.quantity}
                {p.expires_on ? ` · vale até ${dateBR(p.expires_on)}` : ''}
              </p>
            </div>
          ))}
        </ClubLine>
        {b.loyalty.enabled && (
          <ClubLine kind="loyalty" label="Fidelidade" message={pick('reward_ready', 'loyalty_progress')}>
            <p>
              Cartela: {b.loyalty.stamps} de {b.loyalty.required}
            </p>
            {b.loyalty.rewards_available > 0 && <Badge tone="ready">Lavagem grátis disponível</Badge>}
          </ClubLine>
        )}
        {debt && (
          <button type="button" onClick={() => openWhatsApp(debt.whatsapp_url)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left font-semibold text-orange-900 hover:bg-orange-50">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-orange-100 text-orange-700">
              <MessageCircle className="size-4" strokeWidth={2.5} />
            </span>
            <span className="min-w-0 flex-1">{debt.label}</span>
            <WhatsAppMark />
          </button>
        )}
      </Card>
      {sheet === 'package' && <SellPackageSheet customerId={customerId} vehicles={vehicles} onClose={() => setSheet(null)} />}
      {sheet === 'subscribe' && <SubscribeSheet vehicles={free} onClose={() => setSheet(null)} />}
      {receiving && <ReceiveSheet {...receiving} onClose={() => setReceiving(null)} />}
      <CancelSubscriptionSheet sub={cancelling} onClose={() => setCancelling(null)} />
    </div>
  )
}

function WhatsAppMark() {
  return <MessageCircle className="size-6 shrink-0 text-emerald-600" />
}

/** Uma linha do clube: ícone e nome à esquerda, o que o cliente tem no meio e o WhatsApp à direita. */
function ClubLine({ kind, label, message, children }: { kind: 'subscription' | 'package' | 'loyalty'; label: string; message?: ReadyMessage; children: ReactNode }) {
  return (
    // No celular o nome fica em cima e o detalhe embaixo (três colunas não cabem); do tablet em diante, lado a lado.
    <section className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1.5 px-4 py-3 sm:grid-cols-[9rem_1fr_auto] sm:gap-x-3">
      <div className="flex items-center gap-2 sm:self-stretch sm:border-r sm:border-line">
        <ClubIcon kind={kind} />
        <span className="font-bold">{label}</span>
      </div>
      <div className="col-start-1 row-start-2 flex min-w-0 flex-col gap-2 sm:col-start-2 sm:row-start-1">{children}</div>
      {message && (
        <button
          type="button"
          onClick={() => openWhatsApp(message.whatsapp_url)}
          className="col-start-2 row-span-2 row-start-1 grid size-12 place-items-center rounded-xl hover:bg-emerald-50 active:bg-emerald-100 sm:col-start-3 sm:row-span-1"
          aria-label={`${message.label} no WhatsApp`}
          title={message.label}
        >
          <WhatsAppMark />
        </button>
      )}
    </section>
  )
}

function SubscriptionRow({
  s,
  manyCars,
  onReceive,
  onCancel,
}: {
  s: Subscription
  manyCars: boolean
  onReceive: (chargeId: string, amount: number) => void
  onCancel: () => void
}) {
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
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-1">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{s.plan_name}</span>
          <Badge tone={STATE[s.state][1]}>{STATE[s.state][0]}</Badge>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="-mt-2 -mr-1 grid size-10 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-red-600"
          aria-label={`Cancelar assinatura ${s.plan_name}`}
          title="Cancelar assinatura"
        >
          <Trash2 className="size-5" />
        </button>
      </div>
      <p className="text-sm text-slate-600">
        {money(s.price_cents)} por mês{manyCars ? ` · ${s.vehicle_model}` : ''}
      </p>
      <p className="text-sm text-slate-600">
        {s.washes_per_cycle ? `Usou ${s.used_in_cycle} de ${s.washes_per_cycle} lavagens neste mês` : `Usou ${s.used_in_cycle} lavagens neste mês`}
      </p>
      {due ? (
        <div className="mt-1 flex flex-col gap-2 rounded-xl bg-orange-50 p-3 ring-1 ring-orange-200">
          <p className="font-semibold text-orange-900">
            Mensalidade de {dateBR(due.due_date)}: {money(due.amount_cents)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="warning" onClick={() => onReceive(due.id, due.amount_cents)} icon={<Check className="size-5" strokeWidth={3} />}>
              Receber
            </Button>
            {isOwner(me) && (
              <Button variant="secondary" onClick={() => charge(due.id)} icon={<MessageCircle className="size-5" />}>
                Cobrar
              </Button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm font-semibold text-emerald-700">Próxima em {dateBR(s.cycle_end)}</p>
      )}
    </div>
  )
}

/** Cancelar assinatura pede confirmação: some do dia a dia do cliente e para de cobrar. */
function CancelSubscriptionSheet({ sub, onClose }: { sub: Subscription | null; onClose: () => void }) {
  const actions = useRecurringActions()
  const toast = useToast()
  const cancel = () =>
    sub &&
    actions.cancelSubscription.mutate(sub.id, {
      onSuccess: () => {
        toast.success('Assinatura cancelada. As mensalidades em aberto não serão cobradas.')
        onClose()
      },
      onError: (e) => toast.error(e.message),
    })
  return (
    <Sheet
      open={!!sub}
      onClose={onClose}
      title="Cancelar assinatura?"
      footer={
        <div className="flex gap-2">
          <Button size="lg" variant="secondary" className="flex-1" onClick={onClose}>
            Voltar
          </Button>
          <Button size="lg" variant="danger" className="flex-1" loading={actions.cancelSubscription.isPending} onClick={cancel} icon={<Trash2 className="size-5" />}>
            Cancelar assinatura
          </Button>
        </div>
      }
    >
      {sub && (
        <p className="text-[15px] text-slate-700">
          {sub.plan_name}
          {sub.vehicle_model ? ` · ${sub.vehicle_model}` : ''}. O cliente deixa de ter as lavagens da assinatura e as mensalidades em aberto não serão cobradas.
        </p>
      )}
    </Sheet>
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

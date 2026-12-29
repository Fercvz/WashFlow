import clsx from 'clsx'
import { Check, MessageCircle, Package, Repeat, Trash2 } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { newKey, type S } from '@/api/client'
import { isOwner, useMe } from '@/features/auth/useMe'
import { isoDate } from '@/features/insights/api'
import { openWhatsApp, useCatalog } from '@/features/orders/api'
import { useWhatsApp } from '@/features/orders/useWhatsApp'
import { dateBR, money } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Badge, Card } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { ClubIcon } from './ClubIcons'
import { MONEY_METHODS, useBenefits, useClubMessages, usePackagePlans, usePlans, useRecurringActions, type MoneyMethod, type ReadyMessage, type Subscription } from './api'
import { Pill } from '@/shared/ui/ChoicePills'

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
        <SellButton kind="subscription" onClick={() => setSheet('subscribe')} disabled={free.length === 0}>
          Vender assinatura
        </SellButton>
        <SellButton kind="package" onClick={() => setSheet('package')}>
          Vender pacote
        </SellButton>
      </div>
      {vehicles.length === 0 && <p className="text-sm text-muted">Para vender assinatura, inclua o carro do cliente em Veículos.</p>}

      <Card className="divide-y divide-line">
        <ClubLine kind="subscription" label="Assinatura">
          {subs.length === 0 && (
            <LastLine message={pick('offer_subscriptions')}>
              <p className="text-muted">Nenhuma assinatura.</p>
            </LastLine>
          )}
          {subs.map((s, i) => (
            <SubscriptionRow
              key={s.id}
              s={s}
              message={i === subs.length - 1 ? pick('subscription_use') : undefined}
              manyCars={subs.length > 1}
              onReceive={(chargeId, amount) => setReceiving({ sub: s, chargeId, amount })}
              onCancel={() => setCancelling(s)}
            />
          ))}
        </ClubLine>
        <ClubLine kind="package" label="Pacotes">
          {b.packages.length === 0 && (
            <LastLine message={pick('offer_packages')}>
              <p className="text-muted">Nenhum pacote.</p>
            </LastLine>
          )}
          {b.packages.map((p, i) => (
            <div key={p.id}>
              <p className="font-semibold">{p.name}</p>
              <LastLine message={i === b.packages.length - 1 ? pick('package_use') : undefined}>
                <p className="text-sm text-muted">
                  restam {p.balance} de {p.quantity}
                  {p.expires_on ? ` · vale até ${dateBR(p.expires_on)}` : ''}
                </p>
              </LastLine>
            </div>
          ))}
        </ClubLine>
        {b.loyalty.enabled && (
          <ClubLine kind="loyalty" label="Fidelidade">
            <LastLine message={pick('reward_ready', 'loyalty_progress')}>
              <p className="flex flex-wrap items-center gap-2">
                Cartela: {b.loyalty.stamps} de {b.loyalty.required}
                {b.loyalty.rewards_available > 0 && <Badge tone="done">Lavagem grátis disponível</Badge>}
              </p>
            </LastLine>
          </ClubLine>
        )}
        {debt && (
          <button type="button" onClick={() => openWhatsApp(debt.whatsapp_url)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left font-semibold text-orange-900 hover:bg-orange-50">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-orange-100 text-orange-700">
              <MessageCircle className="size-4" strokeWidth={2.5} />
            </span>
            <span className="min-w-0 flex-1">{debt.label}</span>
            <span className="-my-2 -mr-2 grid size-12 shrink-0 place-items-center">
              <WhatsAppMark />
            </span>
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

const SELL_TONES = {
  subscription: 'text-violet-600',
  package: 'text-cyan-600',
} as const

/** Vender: botão branco como os demais secundários; só o ícone leva a cor (roxo assinatura, ciano pacote). */
function SellButton({ kind, onClick, disabled, children }: { kind: keyof typeof SELL_TONES; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  const Icon = kind === 'subscription' ? Repeat : Package
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'flex h-14 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-white px-1 text-[15px] font-bold whitespace-nowrap text-ink ring-1 ring-line transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 max-[380px]:text-sm sm:text-base',
      )}
    >
      <Icon className={clsx('size-5 shrink-0', SELL_TONES[kind])} strokeWidth={2.5} />
      <span className="min-w-0">{children}</span>
    </button>
  )
}

/** Uma parte do clube: ícone e nome em cima, o que o cliente tem embaixo. */
function ClubLine({ kind, label, children }: { kind: 'subscription' | 'package' | 'loyalty'; label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex items-center gap-2">
        <ClubIcon kind={kind} />
        <span className="font-bold">{label}</span>
      </div>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </section>
  )
}

/** Última linha de informação, com o WhatsApp (só o dono) alinhado à direita. */
function LastLine({ message, children }: { message?: ReadyMessage; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">{children}</div>
      {message && (
        <button
          type="button"
          onClick={() => openWhatsApp(message.whatsapp_url)}
          className="-my-2 -mr-2 grid size-12 shrink-0 place-items-center rounded-xl hover:bg-emerald-50 active:bg-emerald-100"
          aria-label={`${message.label} no WhatsApp`}
          title={message.label}
        >
          <WhatsAppMark />
        </button>
      )}
    </div>
  )
}

function SubscriptionRow({
  s,
  message,
  manyCars,
  onReceive,
  onCancel,
}: {
  s: Subscription
  message?: ReadyMessage
  manyCars: boolean
  onReceive: (chargeId: string, amount: number) => void
  onCancel: () => void
}) {
  const actions = useRecurringActions()
  const toast = useToast()
  const sendWhatsApp = useWhatsApp()
  const { data: me } = useMe()
  const due = openCharge(s)
  const charge = async (id: string) => {
    try {
      sendWhatsApp((await actions.chargeMessage(id)).whatsapp_url)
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
          className="-my-2 -mr-2 grid size-12 shrink-0 place-items-center rounded-xl text-red-500 hover:bg-red-50 active:bg-red-100"
          aria-label={`Cancelar assinatura ${s.plan_name}`}
          title="Cancelar assinatura"
        >
          <Trash2 className="size-6" />
        </button>
      </div>
      <p className="text-sm text-slate-600">
        {money(s.price_cents)} por mês{manyCars ? ` · ${s.vehicle_model}` : ''}
      </p>
      {(() => {
        const usage = (
          <p className="text-sm text-slate-600">
            {s.washes_per_cycle ? `Usou ${s.used_in_cycle} de ${s.washes_per_cycle} lavagens neste mês` : `Usou ${s.used_in_cycle} lavagens neste mês`}
          </p>
        )
        return due ? <LastLine message={message}>{usage}</LastLine> : usage
      })()}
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
        <LastLine message={message}>
          <p className="text-sm font-semibold text-emerald-700">Próxima em {dateBR(s.cycle_end)}</p>
        </LastLine>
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
        <Button size="lg" variant="danger" block loading={actions.cancelSubscription.isPending} onClick={cancel} icon={<Trash2 className="size-5" />}>
          Cancelar assinatura
        </Button>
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
        <Pill key={m.key} on={value === m.key} onClick={() => onChange(m.key)} className={m.key === 'later' ? 'col-span-2' : undefined}>
          {m.label}
        </Pill>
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
        <Button icon={<Check className="size-5" />} block size="lg" disabled={!chosen} loading={actions.sellPackage.isPending} onClick={sell}>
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
        <Button icon={<Check className="size-5" />} block size="lg" disabled={!chosen || !vehicleId} loading={actions.subscribe.isPending} onClick={save}>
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
        <Button icon={<Check className="size-5" />} block size="lg" variant="success" loading={actions.payCharge.isPending} onClick={pay}>
          Recebi {money(amount)}
        </Button>
      }
    >
      <MethodPicker value={method} onChange={setMethod} />
    </Sheet>
  )
}

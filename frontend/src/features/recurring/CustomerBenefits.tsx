import clsx from 'clsx'
import { Gift, Package, Repeat } from 'lucide-react'
import { useRef, useState } from 'react'
import { newKey, type S } from '@/api/client'
import { isOwner, useMe } from '@/features/auth/useMe'
import { isoDate } from '@/features/insights/api'
import { dateBR, money } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Badge, Card, Field, SectionTitle } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { MONEY_METHODS, useBenefits, usePackagePlans, usePlans, useRecurringActions, type MoneyMethod } from './api'

const STATE = { ok: ['Em dia', 'ready'], overdue: ['Atrasada', 'receivable'], cancelled: ['Cancelada', 'neutral'] } as const

/** Na ficha do cliente: assinatura, pacotes, cartela de fidelidade e indicação. */
export function CustomerBenefits({ customerId, vehicles }: { customerId: string; vehicles: S['VehicleOut'][] }) {
  const benefits = useBenefits(customerId)
  const [sheet, setSheet] = useState<null | 'package' | 'subscribe'>(null)
  const b = benefits.data
  if (!b) return null
  return (
    <div>
      <SectionTitle>Benefícios</SectionTitle>
      <Card className="flex flex-col gap-4 p-5">
        {b.subscription ? (
          <div className="flex flex-wrap items-center gap-2">
            <Repeat className="size-5 text-brand-600" />
            <span className="font-semibold">{b.subscription.plan_name}</span>
            <Badge tone={STATE[b.subscription.state][1]}>{STATE[b.subscription.state][0]}</Badge>
            <span className="text-sm text-muted">
              {money(b.subscription.price_cents)}/mês · vence dia {b.subscription.due_day}
              {b.subscription.washes_per_cycle ? ` · ${b.subscription.used_in_cycle} de ${b.subscription.washes_per_cycle} no mês` : ''}
            </span>
          </div>
        ) : (
          <p className="text-muted">Sem assinatura.</p>
        )}
        {b.packages.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2">
            <Package className="size-5 text-brand-600" />
            <span className="font-semibold">{p.name}</span>
            <span className="text-sm text-muted">
              restam {p.balance} de {p.quantity}
              {p.expires_on ? ` · vale até ${dateBR(p.expires_on)}` : ''}
            </span>
          </div>
        ))}
        {b.loyalty.enabled && (
          <div className="flex items-center gap-2">
            <Gift className="size-5 text-brand-600" />
            <span className="font-semibold">
              Fidelidade: {b.loyalty.stamps} de {b.loyalty.required}
            </span>
            {b.loyalty.rewards_available > 0 && <Badge tone="ready">Lavagem grátis disponível</Badge>}
          </div>
        )}
        {b.referral_code && (
          <p className="text-sm">
            Código de indicação: <span className="font-mono font-bold tracking-wider">{b.referral_code}</span>
            {b.referral_rewards.length > 0 && ` · ${b.referral_rewards.length} desconto(s) para usar`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setSheet('package')} icon={<Package className="size-4" />}>
            Vender pacote
          </Button>
          {!b.subscription && (
            <Button variant="secondary" onClick={() => setSheet('subscribe')} icon={<Repeat className="size-4" />}>
              Assinar plano
            </Button>
          )}
        </div>
      </Card>
      <SellPackageSheet open={sheet === 'package'} customerId={customerId} onClose={() => setSheet(null)} />
      <SubscribeSheet open={sheet === 'subscribe'} vehicles={vehicles} onClose={() => setSheet(null)} />
    </div>
  )
}

function MethodPicker({ value, onChange }: { value: MoneyMethod; onChange: (m: MoneyMethod) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {MONEY_METHODS.map((m) => (
        <button
          key={m.method}
          onClick={() => onChange(m.method)}
          className={clsx('h-12 rounded-xl font-semibold', value === m.method ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
        >
          {m.label}
        </button>
      ))}
    </div>
  )
}

function SellPackageSheet({ open, customerId, onClose }: { open: boolean; customerId: string; onClose: () => void }) {
  const plans = usePackagePlans()
  const actions = useRecurringActions()
  const toast = useToast()
  const key = useRef(newKey())
  const [planId, setPlanId] = useState('')
  const [method, setMethod] = useState<MoneyMethod>('pix')
  const sell = () =>
    actions.sellPackage.mutate(
      { idempotency_key: key.current, package_plan_id: planId, customer_id: customerId, method },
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
      open={open}
      onClose={onClose}
      title="Vender pacote"
      footer={
        <Button block size="lg" disabled={!planId} loading={actions.sellPackage.isPending} onClick={sell}>
          Registrar venda
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        {(plans.data ?? []).filter((p) => p.active).map((p) => (
          <button
            key={p.id}
            onClick={() => setPlanId(p.id)}
            className={clsx('flex items-center justify-between rounded-xl p-4 text-left ring-2', planId === p.id ? 'ring-brand-500' : 'ring-line')}
          >
            <span className="font-semibold">
              {p.name} <span className="text-sm text-muted">({p.quantity} lavagens)</span>
            </span>
            <span className="tabular font-bold">{money(p.price_cents)}</span>
          </button>
        ))}
        {plans.data?.length === 0 && <p className="text-muted">Nenhum pacote cadastrado. Cadastre em Clube › Planos.</p>}
        <p className="mt-2 text-sm font-semibold">Forma de pagamento</p>
        <MethodPicker value={method} onChange={setMethod} />
      </div>
    </Sheet>
  )
}

function SubscribeSheet({ open, vehicles, onClose }: { open: boolean; vehicles: S['VehicleOut'][]; onClose: () => void }) {
  const plans = usePlans()
  const { data: me } = useMe()
  const actions = useRecurringActions()
  const toast = useToast()
  const today = isoDate(new Date())
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id ?? '')
  const [planId, setPlanId] = useState('')
  const [start, setStart] = useState(today)
  const [dueDay, setDueDay] = useState(Math.min(new Date().getDate(), 28))
  const vehicle = vehicles.find((v) => v.id === vehicleId)
  const offered = (plans.data ?? []).filter((p) => p.active && p.prices.some((x) => x.vehicle_type_id === vehicle?.vehicle_type_id))
  const save = () =>
    actions.subscribe.mutate(
      { plan_id: planId, vehicle_id: vehicleId, started_on: start, due_day: dueDay },
      {
        onSuccess: () => {
          toast.success('Assinatura criada. Receba a primeira mensalidade em Clube › Assinaturas.')
          onClose()
        },
        onError: (e) => toast.error(e.message),
      },
    )
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Assinar plano"
      footer={
        <Button block size="lg" disabled={!planId || !vehicleId} loading={actions.subscribe.isPending} onClick={save}>
          Criar assinatura
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {vehicles.map((v) => (
            <button
              key={v.id}
              onClick={() => (setVehicleId(v.id), setPlanId(''))}
              className={clsx('h-12 rounded-xl px-4 font-semibold', v.id === vehicleId ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
            >
              {v.plate_display ?? v.provisional_label} · {v.model}
            </button>
          ))}
        </div>
        {offered.map((p) => (
          <button
            key={p.id}
            onClick={() => setPlanId(p.id)}
            className={clsx('flex items-center justify-between rounded-xl p-4 text-left ring-2', planId === p.id ? 'ring-brand-500' : 'ring-line')}
          >
            <span className="font-semibold">
              {p.name} <span className="text-sm text-muted">({p.washes_per_cycle ? `${p.washes_per_cycle} por mês` : 'ilimitado'})</span>
            </span>
            <span className="tabular font-bold">{money(p.prices.find((x) => x.vehicle_type_id === vehicle?.vehicle_type_id)?.price_cents ?? 0)}/mês</span>
          </button>
        ))}
        {offered.length === 0 && (
          <p className="text-muted">{isOwner(me) ? 'Nenhum plano para este veículo. Cadastre em Clube › Planos.' : 'Nenhum plano para este veículo.'}</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Início" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          <Field label="Vencimento (dia)" type="number" min={1} max={28} value={dueDay} onChange={(e) => setDueDay(Number(e.target.value))} />
        </div>
      </div>
    </Sheet>
  )
}

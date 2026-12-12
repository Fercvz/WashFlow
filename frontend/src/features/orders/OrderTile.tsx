import clsx from 'clsx'
import { Check, CircleCheckBig, Clock3, GripVertical, HandCoins, Sparkles, TriangleAlert, User } from 'lucide-react'
import { useEffect, useState, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import type { OrderCard } from '@/api/client'
import { clock, money, shortName, timeAgo } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { PlateBadge } from '@/shared/ui/primitives'

function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  return now
}

/** Serviços e produtos, um por linha com o valor, e o total com o risco de conta em cima. */
function Bill({ order }: { order: OrderCard }) {
  // Um serviço só, sem desconto: a própria linha já é o total.
  const single = order.lines.length === 1 && order.discount_cents === 0
  return (
    <div className="flex flex-col gap-1 text-[15px]">
      {order.lines.map((l, i) => (
        <div key={i} className="flex items-center justify-between gap-3">
          <span className="min-w-0 font-semibold text-slate-800">
            {l.quantity > 1 && <span className="font-semibold">{l.quantity}× </span>}
            {l.description}
          </span>
          <span className={clsx('tabular shrink-0', single ? 'text-xl font-extrabold' : 'font-semibold text-slate-700')}>{money(l.total_cents)}</span>
        </div>
      ))}
      {order.discount_cents > 0 && (
        <div className="flex items-baseline justify-between gap-3 text-emerald-700">
          <span>Desconto</span>
          <span className="tabular">− {money(order.discount_cents)}</span>
        </div>
      )}
      {!single && (
        <div className="mt-1.5 flex items-baseline justify-between gap-3 border-t-2 border-slate-800 pt-1.5">
          <span className="font-bold">Total</span>
          <span className="tabular text-xl font-extrabold">{money(order.total_cents)}</span>
        </div>
      )}
    </div>
  )
}

/** Cartão de um carro no pátio: placa, cliente, a conta e o botão da próxima ação. */
export function OrderTile({
  order,
  onReady,
  onPay,
  busy,
  to,
  onDragStart,
  dragging,
}: {
  order: OrderCard
  onReady?: () => void
  onPay?: () => void
  busy?: boolean
  to: string
  /** Segurar e arrastar pela alça leva o carro para outra coluna. */
  onDragStart?: (e: PointerEvent<HTMLElement>) => void
  dragging?: boolean
}) {
  const now = useNow()
  const ready = order.status === 'ready'
  const delivered = order.status === 'delivered'
  const since = ready && order.ready_at ? order.ready_at : order.created_at
  return (
    <div
      className={clsx(
        'group flex flex-col overflow-hidden rounded-3xl bg-white shadow-card ring-1 transition animate-pop',
        ready ? 'ring-emerald-200' : 'ring-slate-900/[0.05]',
        dragging && 'opacity-40',
      )}
    >
      {/* Placa, carro e cliente; embaixo o tempo e o número da OS; depois a conta. */}
      <div className="flex items-start gap-3 px-4 pt-4">
        <Link to={to} className="flex min-w-0 flex-1 items-center gap-3">
          <PlateBadge plate={order.plate} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[17px] font-bold" title={`${order.vehicle_model} · ${order.vehicle_color}`}>
              {order.vehicle_model} <span className="text-[15px] font-medium text-muted">· {order.vehicle_color}</span>
            </p>
            <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[15px] text-slate-600">
              <User className="size-4 shrink-0" /> <span className="truncate">{shortName(order.customer_name)}</span>
            </p>
          </div>
        </Link>
        {onDragStart && (
          <button
            type="button"
            onPointerDown={onDragStart}
            className="-mt-1 -mr-2 grid h-12 w-9 shrink-0 cursor-grab touch-none place-items-center rounded-xl text-slate-400 hover:bg-slate-50 active:cursor-grabbing"
            aria-label="Arrastar para outra coluna"
          >
            <GripVertical className="size-5" />
          </button>
        )}
      </div>
      <Link to={to} className="mx-4 mt-3 flex items-center justify-between gap-2 border-b border-line pb-3 text-sm font-medium text-muted">
        <span className={clsx('flex items-center gap-1.5', ready && 'text-ready')}>
          <Clock3 className="size-4" />
          {delivered && order.delivered_at
            ? `Retirado às ${clock(order.delivered_at)}`
            : `${ready ? 'Pronto' : 'Entrou'} ${timeAgo(since, now)}`}
        </span>
        <span>OS {order.number}</span>
      </Link>
      <Link to={to} className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-3 active:bg-slate-50">
        <Bill order={order} />
        {order.extra_status === 'pending' && (
          <span className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">
            <Sparkles className="size-4" /> Serviço extra aguardando o cliente
          </span>
        )}
        {order.extra_status === 'approved' && (
          <span className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
            <Check className="size-4" /> Cliente aprovou o serviço extra
          </span>
        )}
        {order.cancel_pending && (
          <span className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
            <TriangleAlert className="size-4" /> Cancelamento pedido, aguardando o dono
          </span>
        )}
      </Link>
      <div className="mt-auto px-4 pb-4">
        {delivered ? (
          <p
            className={clsx(
              'flex h-12 items-center justify-center gap-2 rounded-xl text-base font-bold',
              order.payment_status === 'receivable' ? 'bg-orange-50 text-receivable' : 'bg-emerald-50 text-emerald-700',
            )}
          >
            {order.payment_status === 'receivable' ? (
              <>
                <HandCoins className="size-5" /> A receber
              </>
            ) : (
              <>
                <Check className="size-5" /> Pago
              </>
            )}
          </p>
        ) : ready ? (
          <Button size="lg" block onClick={onPay} disabled={busy} icon={<HandCoins className="size-6" />}>
            Pago e retirado
          </Button>
        ) : (
          <Button size="lg" variant="success" block onClick={onReady} disabled={busy} icon={<CircleCheckBig className="size-6" />}>
            Pronto
          </Button>
        )}
      </div>
    </div>
  )
}

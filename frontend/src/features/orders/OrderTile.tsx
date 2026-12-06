import clsx from 'clsx'
import { Check, CircleCheckBig, Clock3, HandCoins, Sparkles, TriangleAlert, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { OrderCard } from '@/api/client'
import { firstName, money, timeAgo } from '@/lib/format'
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

/** Cartão de um carro no pátio: placa grande e o botão da próxima ação. */
export function OrderTile({
  order,
  onReady,
  onPay,
  busy,
  to,
}: {
  order: OrderCard
  onReady?: () => void
  onPay?: () => void
  busy?: boolean
  to: string
}) {
  const now = useNow()
  const ready = order.status === 'ready'
  const since = ready && order.ready_at ? order.ready_at : order.created_at
  return (
    <div
      className={clsx(
        'group flex flex-col overflow-hidden rounded-3xl bg-white shadow-card ring-1 transition animate-pop',
        ready ? 'ring-emerald-200' : 'ring-slate-900/[0.05]',
      )}
    >
      <Link to={to} className="flex flex-1 flex-col gap-3 p-5 active:bg-slate-50">
        <div className="flex items-start justify-between gap-3">
          <PlateBadge plate={order.plate} />
          <span className="tabular text-xl font-extrabold">{money(order.total_cents)}</span>
        </div>
        <div>
          <p className="text-lg font-bold">
            {order.vehicle_model} <span className="font-medium text-muted">· {order.vehicle_color}</span>
          </p>
          <p className="mt-0.5 line-clamp-1 text-[15px] text-slate-600">{order.services.join(' + ')}</p>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium text-muted">
          <span className="flex items-center gap-1.5">
            <User className="size-4" /> {firstName(order.customer_name)}
          </span>
          <span className={clsx('flex items-center gap-1.5', ready && 'text-ready')}>
            <Clock3 className="size-4" /> {ready ? 'pronto ' : 'entrou '}
            {timeAgo(since, now)}
          </span>
          <span className="text-slate-400">OS {order.number}</span>
        </div>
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
      <div className="px-4 pb-4">
        {ready ? (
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

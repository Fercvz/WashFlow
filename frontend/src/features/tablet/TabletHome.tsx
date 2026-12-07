import clsx from 'clsx'
import { Car, CircleCheckBig, HandCoins, Plus, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { OrderCard } from '@/api/client'
import { useBoard } from '@/features/orders/api'
import { OrderTile } from '@/features/orders/OrderTile'
import { PaymentSheet } from '@/features/orders/PaymentSheet'
import { TabletAppointments } from '@/features/scheduling/AppointmentCards'
import { useQuickActions } from '@/features/orders/useQuickActions'
import { Button } from '@/shared/ui/Button'
import { PageLoader, PlateBadge } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'
import { shortName } from '@/lib/format'
import { dropAction, useCardDrag, type Lane } from './useCardDrag'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

function Column({
  title,
  count,
  tone,
  icon,
  empty,
  children,
  laneRef,
  highlight,
}: {
  title: string
  count: number
  tone: string
  icon: ReactNode
  empty: string
  children: ReactNode
  laneRef: (el: HTMLElement | null) => void
  highlight: 'ok' | 'no' | null
}) {
  return (
    <section
      ref={laneRef}
      className={clsx(
        'flex min-w-0 flex-col gap-4 rounded-3xl p-2 transition',
        highlight === 'ok' && 'bg-brand-50 ring-2 ring-brand-300 ring-dashed',
        highlight === 'no' && 'bg-slate-100',
      )}
    >
      <div className="flex items-center gap-3">
        <span className={`grid size-10 place-items-center rounded-xl ${tone}`}>{icon}</span>
        <h2 className="text-2xl font-extrabold">{title}</h2>
        <span className="tabular rounded-full bg-slate-200/70 px-3 py-0.5 text-lg font-bold text-slate-600">{count}</span>
      </div>
      {count === 0 ? (
        <div className="flex h-40 items-center justify-center rounded-3xl border-2 border-dashed border-slate-200 text-lg font-medium text-slate-400">
          {empty}
        </div>
      ) : (
        <div className="flex flex-col gap-4">{children}</div>
      )}
    </section>
  )
}

/** Início do tablet: três colunas, cada carro com o botão da próxima ação (ou arrastado). */
export function TabletHome() {
  const board = useBoard()
  const navigate = useNavigate()
  const quick = useQuickActions()
  const toast = useToast()
  const { drag, start, laneRef } = useCardDrag((order, from, to) => {
    const action = dropAction(from, to)
    if (action === 'ready') void quick.markReady(order)
    if (action === 'pay') quick.openPay(order)
    if (action === 'back') quick.backToProgress(order)
    if (action === 'not_ready') toast.error('Primeiro arraste para Prontos.')
  })

  if (board.isLoading || !board.data) return <PageLoader />
  const { in_progress, ready, delivered } = board.data
  const tile = (lane: Lane) => (o: OrderCard) => (
    <OrderTile
      key={o.id}
      order={o}
      to={`/patio/os/${o.id}`}
      busy={quick.readyBusy || quick.payBusy}
      onReady={() => quick.markReady(o)}
      onPay={() => quick.openPay(o)}
      onDragStart={lane === 'delivered' ? undefined : start(o, lane)}
      dragging={drag?.order.id === o.id}
    />
  )
  const highlight = (lane: Lane): 'ok' | 'no' | null => {
    if (!drag || drag.over !== lane || lane === drag.from) return null
    const action = dropAction(drag.from, lane)
    return action && action !== 'not_ready' ? 'ok' : 'no'
  }

  return (
    <div className="mx-auto max-w-[1400px] px-5 py-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-lg font-medium text-muted">{greeting()}!</p>
          <h1 className="text-3xl font-extrabold tracking-tight">
            {in_progress.length + ready.length === 0 ? 'Pátio livre' : `${in_progress.length + ready.length} carros no pátio`}
          </h1>
        </div>
        <Button size="xl" onClick={() => navigate('/patio/entrada')} icon={<Plus className="size-7" strokeWidth={3} />}>
          Nova entrada
        </Button>
      </div>

      <TabletAppointments />

      <div className="-mx-2 grid gap-4 md:grid-cols-3">
        <Column
          title="Em andamento"
          count={in_progress.length}
          tone="bg-brand-50 text-brand-600"
          icon={<Sparkles className="size-6" />}
          empty="Nenhum carro sendo lavado"
          laneRef={laneRef('in_progress')}
          highlight={highlight('in_progress')}
        >
          {in_progress.map(tile('in_progress'))}
        </Column>
        <Column
          title="Prontos"
          count={ready.length}
          tone="bg-emerald-50 text-ready"
          icon={<CircleCheckBig className="size-6" />}
          empty="Nenhum carro aguardando retirada"
          laneRef={laneRef('ready')}
          highlight={highlight('ready')}
        >
          {ready.map(tile('ready'))}
        </Column>
        <Column
          title="Retirados hoje"
          count={delivered.length}
          tone="bg-slate-100 text-slate-600"
          icon={<HandCoins className="size-6" />}
          empty="Nenhum carro retirado hoje"
          laneRef={laneRef('delivered')}
          highlight={highlight('delivered')}
        >
          {delivered.map(tile('delivered'))}
        </Column>
      </div>

      {drag && (
        <div
          className="pointer-events-none fixed z-50 w-72 -translate-x-1/2 -translate-y-1/2 rotate-2 rounded-2xl bg-white p-4 shadow-float ring-2 ring-brand-400"
          style={{ left: drag.x, top: drag.y }}
        >
          <PlateBadge plate={drag.order.plate} size="sm" />
          <p className="mt-2 font-bold">{drag.order.vehicle_model}</p>
          <p className="text-sm text-muted">{shortName(drag.order.customer_name)}</p>
        </div>
      )}

      {in_progress.length + ready.length === 0 && (
        <p className="mt-10 flex items-center justify-center gap-2 text-lg text-slate-400">
          <Car className="size-6" /> Toque em Nova entrada quando o próximo carro chegar.
        </p>
      )}

      <PaymentSheet
        open={!!quick.paying}
        onClose={quick.closePay}
        onPick={quick.pay}
        total={quick.paying?.total_cents ?? 0}
        plate={quick.paying?.plate ?? null}
        busy={quick.payBusy}
        orderId={quick.paying?.id}
      />
    </div>
  )
}

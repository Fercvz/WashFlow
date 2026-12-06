import { Car, CircleCheckBig, Plus, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { OrderCard } from '@/api/client'
import { useBoard } from '@/features/orders/api'
import { OrderTile } from '@/features/orders/OrderTile'
import { PaymentSheet } from '@/features/orders/PaymentSheet'
import { TabletAppointments } from '@/features/scheduling/AppointmentCards'
import { useQuickActions } from '@/features/orders/useQuickActions'
import { Button } from '@/shared/ui/Button'
import { PageLoader } from '@/shared/ui/primitives'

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
}: {
  title: string
  count: number
  tone: string
  icon: ReactNode
  empty: string
  children: ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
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
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">{children}</div>
      )}
    </section>
  )
}

/** Início do tablet: duas listas, cada carro com o botão da próxima ação. */
export function TabletHome() {
  const board = useBoard()
  const navigate = useNavigate()
  const quick = useQuickActions()

  if (board.isLoading || !board.data) return <PageLoader />
  const { in_progress, ready } = board.data
  const tile = (o: OrderCard) => (
    <OrderTile
      key={o.id}
      order={o}
      to={`/patio/os/${o.id}`}
      busy={quick.readyBusy || quick.payBusy}
      onReady={() => quick.markReady(o)}
      onPay={() => quick.openPay(o)}
    />
  )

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

      <div className="grid gap-8 lg:grid-cols-2">
        <Column
          title="Em andamento"
          count={in_progress.length}
          tone="bg-brand-50 text-brand-600"
          icon={<Sparkles className="size-6" />}
          empty="Nenhum carro sendo lavado"
        >
          {in_progress.map(tile)}
        </Column>
        <Column
          title="Prontos"
          count={ready.length}
          tone="bg-emerald-50 text-ready"
          icon={<CircleCheckBig className="size-6" />}
          empty="Nenhum carro aguardando retirada"
        >
          {ready.map(tile)}
        </Column>
      </div>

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

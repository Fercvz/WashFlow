import clsx from 'clsx'
import { Car, ChevronDown, CircleCheckBig, HandCoins, Plus, Search, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { OrderCard } from '@/api/client'
import { useBoard } from '@/features/orders/api'
import { OrderTile } from '@/features/orders/OrderTile'
import { PaymentSheet } from '@/features/orders/PaymentSheet'
import { TabletAppointments } from '@/features/scheduling/AppointmentCards'
import { useQuickActions } from '@/features/orders/useQuickActions'
import { Button } from '@/shared/ui/Button'
import { CarWashIcon } from '@/shared/ui/icons'
import { PageLoader, PlateBadge } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'
import { shortName } from '@/lib/format'
import { matchesSearch } from './search'
import { dropAction, useCardDrag, type Lane } from './useCardDrag'

const COLLAPSED_KEY = 'washflow.patio.recolhido'

/** Colunas recolhidas: o aparelho lembra a escolha. */
function useCollapsed() {
  const [collapsed, setCollapsed] = useState<Lane[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]') as Lane[]
    } catch {
      return []
    }
  })
  const toggle = (lane: Lane) =>
    setCollapsed((c) => {
      const next = c.includes(lane) ? c.filter((l) => l !== lane) : [...c, lane]
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next))
      return next
    })
  return { collapsed, toggle }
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
  collapsed,
  onToggle,
}: {
  title: string
  count: number
  collapsed: boolean
  onToggle: () => void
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
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="flex min-h-14 items-center gap-3 rounded-2xl px-1 text-left active:bg-slate-100"
      >
        <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}>{icon}</span>
        <h2 className="text-xl font-extrabold sm:text-2xl">{title}</h2>
        <span className="tabular rounded-full bg-slate-200/70 px-3 py-0.5 text-lg font-bold text-slate-600">{count}</span>
        <span className="ml-auto flex items-center gap-1 text-sm font-semibold text-slate-500">
          {collapsed ? 'Mostrar' : 'Recolher'}
          <ChevronDown className={clsx('size-6 transition', !collapsed && 'rotate-180')} />
        </span>
      </button>
      {collapsed ? null : count === 0 ? (
        <div className="flex h-28 items-center justify-center rounded-3xl border-2 border-dashed border-slate-200 px-4 text-center text-lg font-medium text-slate-400 md:h-40">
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
  const [query, setQuery] = useState('')
  const { collapsed, toggle } = useCollapsed()
  const { drag, start, laneRef } = useCardDrag((order, from, to) => {
    const action = dropAction(from, to)
    if (action === 'ready') void quick.markReady(order)
    if (action === 'pay') quick.openPay(order)
    if (action === 'back') quick.backToProgress(order)
    if (action === 'not_ready') toast.error('Primeiro arraste para Prontos.')
  })

  if (board.isLoading || !board.data) return <PageLoader />
  const onYard = board.data.in_progress.length + board.data.ready.length
  const anyCar = onYard + board.data.delivered.length > 0
  const pick = (list: OrderCard[]) => list.filter((o) => matchesSearch(o, query))
  const in_progress = pick(board.data.in_progress)
  const ready = pick(board.data.ready)
  const delivered = pick(board.data.delivered)
  const searching = query.trim().length > 0
  const nothingFound = searching && in_progress.length + ready.length + delivered.length === 0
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
    <div className="mx-auto max-w-[1400px] px-4 pt-5 pb-32 sm:px-5 lg:px-8">
      <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          {onYard === 0 ? 'Pátio livre' : `${onYard} ${onYard === 1 ? 'carro' : 'carros'} no pátio`}
        </h1>
        {anyCar && (
          <div className="relative md:w-96">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar placa, carro ou cliente"
              aria-label="Buscar no pátio"
              autoComplete="off"
              className="h-14 w-full rounded-2xl bg-white pr-12 pl-12 text-lg shadow-sm ring-1 ring-line placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500 [&::-webkit-search-cancel-button]:hidden"
            />
            {searching && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-slate-500"
                aria-label="Limpar busca"
              >
                <X className="size-5" />
              </button>
            )}
          </div>
        )}
      </div>

      <TabletAppointments />

      <div className="-mx-2 grid gap-4 md:grid-cols-3">
        <Column
          title="Em andamento"
          count={in_progress.length}
          tone="bg-brand-50 text-brand-600"
          icon={<CarWashIcon className="size-6" />}
          empty={searching ? 'Nada encontrado aqui' : 'Nenhum carro sendo lavado'}
          collapsed={collapsed.includes('in_progress')}
          onToggle={() => toggle('in_progress')}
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
          empty={searching ? 'Nada encontrado aqui' : 'Nenhum carro aguardando retirada'}
          collapsed={collapsed.includes('ready')}
          onToggle={() => toggle('ready')}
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
          empty={searching ? 'Nada encontrado aqui' : 'Nenhum carro retirado hoje'}
          collapsed={collapsed.includes('delivered')}
          onToggle={() => toggle('delivered')}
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

      {nothingFound && (
        <p className="mt-6 text-center text-lg text-slate-500">Nenhum carro com “{query.trim()}” hoje.</p>
      )}
      {onYard === 0 && !searching && (
        <p className="mt-10 flex items-center justify-center gap-2 text-center text-lg text-slate-400">
          <Car className="size-6 shrink-0" /> Toque em Nova entrada quando o próximo carro chegar.
        </p>
      )}

      {/* Botão no rodapé, na largura toda: fácil de alcançar com o polegar. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:px-5">
        <Button
          size="xl"
          block
          className="mx-auto max-w-[1400px]"
          onClick={() => navigate('/patio/entrada')}
          icon={<Plus className="size-7" strokeWidth={3} />}
        >
          Nova entrada
        </Button>
      </div>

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

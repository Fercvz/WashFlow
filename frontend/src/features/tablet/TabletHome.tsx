import clsx from 'clsx'
import { ChevronDown, CircleCheckBig, HandCoins, Plus, Search, X } from 'lucide-react'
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
import { PageLoader } from '@/shared/ui/primitives'
import { matchesSearch } from './search'

type Lane = 'in_progress' | 'ready' | 'delivered'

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
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-2xl p-1 md:gap-4 md:p-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="flex min-h-12 items-center gap-2 rounded-xl px-1 text-left active:bg-slate-100"
      >
        <span className={clsx('shrink-0 [&>svg]:size-5', tone)}>{icon}</span>
        <h2 className="text-lg font-bold sm:text-xl">{title}</h2>
        {/* Contagem e Recolher juntos à direita, em letra pequena. */}
        <span className="tabular ml-auto grid min-w-7 place-items-center rounded-full bg-slate-200/70 px-2 text-sm font-bold text-slate-600">{count}</span>
        {/* Largura fixa: os números das três seções ficam alinhados. */}
        <span className="flex w-[5.25rem] shrink-0 items-center justify-end gap-0.5 text-sm font-semibold text-slate-500">
          {collapsed ? 'Mostrar' : 'Recolher'}
          <ChevronDown className={clsx('size-4 transition', !collapsed && 'rotate-180')} />
        </span>
      </button>
      {collapsed ? null : count === 0 ? (
        <div className="flex h-12 items-center rounded-xl border border-dashed border-slate-300 px-3 text-base text-slate-500 md:h-28 md:justify-center">
          {empty}
        </div>
      ) : (
        <div className="flex flex-col gap-4">{children}</div>
      )}
    </section>
  )
}

/** Início do tablet: três colunas, cada carro com o botão da próxima ação. */
export function TabletHome() {
  const board = useBoard()
  const navigate = useNavigate()
  const quick = useQuickActions()
  const [query, setQuery] = useState('')
  const { collapsed, toggle } = useCollapsed()

  if (board.isLoading || !board.data) return <PageLoader />
  const pick = (list: OrderCard[]) => list.filter((o) => matchesSearch(o, query))
  const in_progress = pick(board.data.in_progress)
  const ready = pick(board.data.ready)
  const delivered = pick(board.data.delivered)
  const searching = query.trim().length > 0
  const nothingFound = searching && in_progress.length + ready.length + delivered.length === 0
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
    <div className="mx-auto max-w-[1400px] px-4 pt-5 pb-32 sm:px-5 lg:px-8">
      <div className="mb-3 flex flex-col gap-3 md:mb-5 md:flex-row md:items-center md:justify-between">
        {/* Busca sempre à mostra, mesmo com o pátio livre (os retirados de hoje também contam). */}
        <div className="relative md:w-96">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar placa, carro ou cliente"
            aria-label="Buscar no pátio"
            autoComplete="off"
            className="h-12 w-full rounded-xl bg-white pr-12 pl-11 text-base shadow-sm ring-1 ring-line placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500 [&::-webkit-search-cancel-button]:hidden"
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
      </div>

      <TabletAppointments />

      <div className="-mx-1 grid gap-2 md:-mx-2 md:grid-cols-3 md:gap-4">
        <Column
          title="Em andamento"
          count={in_progress.length}
          tone="text-brand-600"
          icon={<CarWashIcon className="size-6" />}
          empty={searching ? 'Nada encontrado aqui' : 'Nenhum carro sendo lavado'}
          collapsed={collapsed.includes('in_progress')}
          onToggle={() => toggle('in_progress')}
        >
          {in_progress.map(tile)}
        </Column>
        <Column
          title="Prontos"
          count={ready.length}
          tone="text-ready"
          icon={<CircleCheckBig className="size-6" />}
          empty={searching ? 'Nada encontrado aqui' : 'Nenhum carro aguardando retirada'}
          collapsed={collapsed.includes('ready')}
          onToggle={() => toggle('ready')}
        >
          {ready.map(tile)}
        </Column>
        <Column
          title="Retirados hoje"
          count={delivered.length}
          tone="text-slate-600"
          icon={<HandCoins className="size-6" />}
          empty={searching ? 'Nada encontrado aqui' : 'Nenhum carro retirado hoje'}
          collapsed={collapsed.includes('delivered')}
          onToggle={() => toggle('delivered')}
        >
          {delivered.map(tile)}
        </Column>
      </div>


      {nothingFound && (
        <p className="mt-6 text-center text-lg text-slate-500">Nenhum carro com “{query.trim()}” hoje.</p>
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

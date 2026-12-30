import clsx from 'clsx'
import { CircleCheck, CircleCheckBig, Droplets, HandCoins, Hourglass, MessageSquareText, Phone, Play, Plus, Search, Sparkles, TriangleAlert, User, Wallet, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ComponentType, type SVGProps } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { OrderCard } from '@/api/client'
import { useBoard } from '@/features/orders/api'
import { PaymentSheet } from '@/features/orders/PaymentSheet'
import { showsPickup } from '@/features/orders/pickup'
import { PickupLine } from '@/features/orders/PickupPicker'
import { TabletAppointments, useAppointmentBeep } from '@/features/scheduling/AppointmentCards'
import { useQuickActions } from '@/features/orders/useQuickActions'
import { useReadyLinks } from '@/features/orders/useReadyLinks'
import { money, phoneBR } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { CarWashIcon } from '@/shared/ui/icons'
import { PageLoader, PlateBadge } from '@/shared/ui/primitives'
import { matchesSearch } from './search'

export type Lane = 'queue' | 'in_progress' | 'ready' | 'delivered'

const LANE_KEY = 'washflow.patio.aba'

/** As quatro abas do pátio, com as cores fixas de cada situação. */
const LANES: {
  key: Lane
  label: string
  icon: LucideIcon | ComponentType<SVGProps<SVGSVGElement>>
  on: string
  iconTone: string
  countTone: string
  empty: [string, string]
}[] = [
  { key: 'queue', label: 'Na fila', icon: Hourglass, on: 'bg-slate-600 text-white', iconTone: 'text-waiting', countTone: 'bg-slate-100 text-slate-700', empty: ['Nenhum carro na fila', 'Os carros que entram e os agendados de hoje aparecem aqui.'] },
  { key: 'in_progress', label: 'Lavando', icon: CarWashIcon, on: 'bg-progress text-white', iconTone: 'text-progress', countTone: 'bg-brand-50 text-brand-700', empty: ['Nenhum carro sendo lavado', 'Toque em Iniciar num carro da fila.'] },
  { key: 'ready', label: 'Pronto', icon: Sparkles, on: 'bg-ready text-white', iconTone: 'text-ready', countTone: 'bg-cyan-50 text-cyan-700', empty: ['Nenhum carro pronto', 'Os carros lavados esperam a retirada aqui.'] },
  { key: 'delivered', label: 'Finalizado', icon: CircleCheckBig, on: 'bg-done text-white', iconTone: 'text-done', countTone: 'bg-green-50 text-green-700', empty: ['Nenhum carro finalizado hoje', 'Os carros retirados hoje aparecem aqui.'] },
]

function readLane(asked?: unknown): Lane {
  if (asked === 'queue' || asked === 'in_progress' || asked === 'ready' || asked === 'delivered') {
    try {
      localStorage.setItem(LANE_KEY, asked)
    } catch {
      /* sem armazenamento */
    }
    return asked
  }
  try {
    const v = localStorage.getItem(LANE_KEY)
    return v === 'queue' || v === 'ready' || v === 'delivered' ? v : 'in_progress'
  } catch {
    return 'in_progress'
  }
}

/** Início do tablet: abas por situação e, em cada carro, o botão da próxima ação. */
export function TabletHome() {
  const board = useBoard()
  const pending = useAppointmentBeep()
  const navigate = useNavigate()
  const location = useLocation()
  const quick = useQuickActions()
  const readyLinks = useReadyLinks(board.data?.in_progress ?? [])
  const [query, setQuery] = useState('')
  const [lane, setLaneState] = useState<Lane>(() => readLane((location.state as { lane?: unknown } | null)?.lane))
  // O tempo que falta para a retirada anda mesmo sem carro novo na lista.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])
  const setLane = (l: Lane) => {
    setLaneState(l)
    try {
      localStorage.setItem(LANE_KEY, l)
    } catch {
      /* sem armazenamento: só não lembra */
    }
  }

  if (board.isLoading || !board.data) return <PageLoader />
  const pick = (list: OrderCard[]) => list.filter((o) => matchesSearch(o, query))
  const lists: Record<Lane, OrderCard[]> = {
    queue: pick(board.data.queued),
    in_progress: pick(board.data.in_progress),
    ready: pick(board.data.ready),
    delivered: pick(board.data.delivered),
  }
  const requests = pending.data?.pending.length ?? 0
  const appointments = requests + (pending.data?.today.length ?? 0)
  const counts: Record<Lane, number> = { queue: lists.queue.length + appointments, in_progress: lists.in_progress.length, ready: lists.ready.length, delivered: lists.delivered.length }
  const searching = query.trim().length > 0
  const current = LANES.find((l) => l.key === lane) ?? LANES[1]!
  const rows = lists[lane]
  const showAppointments = lane === 'queue' && appointments > 0

  return (
    <div className="mx-auto max-w-[1400px] px-4 pt-4 pb-32 sm:px-5 lg:px-8">
      <div className="mb-3 grid grid-cols-4 gap-1.5 min-[390px]:gap-2" role="tablist" aria-label="Situação dos carros">
        {LANES.map((l) => {
          const on = l.key === lane
          const Icon = l.icon
          return (
            <button
              key={l.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setLane(l.key)}
              className={clsx(
                'relative flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1.5 py-2 transition active:scale-[0.98] sm:flex-row sm:gap-2',
                on ? clsx(l.on, 'shadow-sm') : 'bg-white text-ink shadow-sm ring-1 ring-line',
              )}
            >
              <span className="flex items-center gap-1.5">
                <Icon className={clsx('size-6 shrink-0', !on && l.iconTone)} />
                <span className={clsx('tabular grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-sm font-bold', on ? 'bg-white/25' : l.countTone)}>
                  {counts[l.key]}
                </span>
              </span>
              <span className="text-center text-[11px] leading-tight font-bold whitespace-nowrap min-[360px]:text-xs min-[400px]:text-[13px] sm:text-sm">{l.label}</span>
              {l.key === 'queue' && requests > 0 && <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-red-500 ring-2 ring-white" aria-label="Pedido de agendamento" />}
            </button>
          )
        })}
      </div>

      <div className="relative mb-4 md:w-96">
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

      {rows.length === 0 && !showAppointments ? (
        <Empty title={searching ? `Nada com “${query.trim()}” aqui` : current.empty[0]} text={searching ? 'Veja as outras abas.' : current.empty[1]} />
      ) : rows.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
          {rows.map((o) => (
            <CarRow
              key={o.id}
              order={o}
              now={now}
              onOpen={() => navigate(`/patio/os/${o.id}`)}
              busy={quick.startBusy || quick.readyBusy || quick.payBusy}
              onStart={() => quick.start(o)}
              onReady={() => quick.markReady(o, readyLinks.get(o.id))}
              onPay={() => quick.openPay(o)}
            />
          ))}
        </div>
      )}
      {/* Na fila: primeiro os carros que já entraram, depois os agendamentos. */}
      {showAppointments && (
        <div className={clsx(rows.length > 0 && 'mt-6')}>
          <TabletAppointments />
        </div>
      )}

      {/* Botão no rodapé, na largura toda: fácil de alcançar com o polegar. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:px-5">
        <Button size="xl" block className="mx-auto max-w-[1400px]" onClick={() => navigate('/patio/entrada')} icon={<Plus className="size-7" strokeWidth={3} />}>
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

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-slate-200 px-6 py-14 text-center">
      <CarWashIcon className="size-16 text-brand-200" />
      <p className="mt-2 text-xl font-extrabold">{title}</p>
      <p className="text-muted">{text}</p>
    </div>
  )
}

/**
 * Um carro no pátio. À direita, uma coluna de largura fixa: valor, telefone e o botão da próxima ação
 * terminam na mesma borda. O cartão todo abre a OS; só o botão da ação fica por cima.
 */
export function CarRow({ order: o, now, onOpen, onStart, onReady, onPay, busy }: { order: OrderCard; now: Date; onOpen: () => void; onStart: () => void; onReady: () => void; onPay: () => void; busy: boolean }) {
  const services = o.services.join(' + ')
  const pickup = showsPickup(o)
  const notes = o.notes?.trim()
  const servicesLine = services && (
    <span className={clsx('flex min-w-0 items-start gap-1.5 text-slate-600', services.length > 60 ? 'text-xs/5' : 'text-sm')}>
      <Droplets className="mt-0.5 size-4 shrink-0 text-brand-500" />
      {/* Todos os serviços por inteiro: quebra em quantas linhas precisar, com letra menor quando são muitos. */}
      <span className="min-w-0 break-words">{services}</span>
    </span>
  )
  return (
    <div className="relative flex flex-col gap-1.5 rounded-2xl bg-white p-3.5 shadow-card ring-1 ring-slate-900/[0.04]">
      <div className={COLUMNS}>
        <span className="flex min-w-0">
          <PlateBadge plate={o.plate} size="card" />
        </span>
        <span className="tabular text-right text-lg font-extrabold whitespace-nowrap">{money(o.total_cents)}</span>
      </div>
      <span className="mt-0.5 flex min-w-0 items-baseline gap-1.5">
        <span className="truncate font-bold">{o.vehicle_model}</span>
        {o.vehicle_color && <span className="shrink-0 text-sm font-medium text-muted">· {o.vehicle_color}</span>}
      </span>
      <div className={clsx(COLUMNS, 'text-sm text-slate-600')}>
        <span className={clsx('flex min-w-0 items-center gap-1.5', !o.customer_whatsapp && 'col-span-2')}>
          <User className="size-4 shrink-0 text-brand-500" />
          <span className="truncate">{o.customer_name}</span>
        </span>
        {o.customer_whatsapp && (
          <span className="flex items-center justify-end gap-1.5 whitespace-nowrap">
            <Phone className="size-4 shrink-0 text-brand-500" />
            <span className="tabular">{phoneBR(o.customer_whatsapp)}</span>
          </span>
        )}
      </div>
      {pickup && servicesLine}
      {notes && (
        <p className="flex items-start gap-2 rounded-xl bg-slate-100 px-3 py-2 text-[15px]/5 font-semibold text-ink">
          <MessageSquareText className="size-5 shrink-0 text-slate-500" aria-label="Observação" />
          {/* Até 4 linhas, para um texto enorme não empurrar os outros carros; o resto está na OS. */}
          <span className="line-clamp-4 min-w-0 break-words whitespace-pre-line">{notes}</span>
        </p>
      )}
      {o.extra_status === 'pending' && (
        <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-600">
          <Sparkles className="size-4 shrink-0" /> Extra aguardando o cliente
        </span>
      )}
      {o.cancel_pending && (
        <span className="flex items-center gap-1.5 text-sm font-semibold text-orange-700">
          <TriangleAlert className="size-4 shrink-0" /> Cancelamento pedido
        </span>
      )}
      <div className={clsx(COLUMNS, 'mt-auto border-t border-line pt-2.5')}>
        {pickup ? <PickupLine order={o} now={now} /> : <span className="min-w-0">{servicesLine}</span>}
        <NextAction order={o} onStart={onStart} onReady={onReady} onPay={onPay} busy={busy} />
      </div>
      <button type="button" onClick={onOpen} aria-label={`Abrir OS ${o.number}, ${o.plate ?? 'sem placa'}, ${o.vehicle_model}`} className="absolute inset-0 rounded-2xl" />
    </div>
  )
}

/** A coluna da direita tem a largura do telefone com o ícone, a mesma dos botões. */
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_9.125rem] items-center gap-x-2 min-[390px]:gap-x-3'

/** O botão da próxima ação, com ícone e palavra: Iniciar → Pronto → Pago; depois só o resultado, do mesmo tamanho. */
function NextAction({ order: o, onStart, onReady, onPay, busy }: { order: OrderCard; onStart: () => void; onReady: () => void; onPay: () => void; busy: boolean }) {
  const base = 'flex h-12 w-full items-center justify-center gap-2 rounded-xl text-base font-bold'
  const button = clsx(base, 'relative z-10 text-white shadow-sm transition active:scale-95 disabled:opacity-50')
  if (o.status === 'queued')
    return (
      <button type="button" onClick={onStart} disabled={busy} className={clsx(button, 'bg-progress')}>
        <Play className="size-5 fill-current" /> Iniciar
      </button>
    )
  if (o.status === 'in_progress')
    return (
      <button type="button" onClick={onReady} disabled={busy} className={clsx(button, 'bg-ready')}>
        <Sparkles className="size-5" /> Pronto
      </button>
    )
  if (o.status === 'ready')
    return (
      <button type="button" onClick={onPay} disabled={busy} className={clsx(button, 'bg-brand-600')}>
        <HandCoins className="size-5" /> Pago
      </button>
    )
  return o.payment_status === 'receivable' ? (
    <span className={clsx(base, 'bg-orange-50 text-orange-700')}>
      <Wallet className="size-5" /> Pendente
    </span>
  ) : (
    <span className={clsx(base, 'bg-green-50 text-green-700')}>
      <CircleCheck className="size-5" /> Pago
    </span>
  )
}

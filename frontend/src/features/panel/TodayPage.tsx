import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Ban, Calendar, Car, ChevronDown, ChevronUp, CircleCheckBig, Clock3, HandCoins, Receipt, Sparkles, Wallet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, unwrap } from '@/api/client'
import { useMe } from '@/features/auth/useMe'
import { DailyActions, useDailyActionCount } from '@/features/insights/DailyActions'
import { keys } from '@/features/orders/api'
import { money, timeAgo } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Card, PageLoader, PlateBadge, SectionTitle } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'

function Tile({ label, value, sub, icon, tone }: { label: string; value: string; sub: string; icon: ReactNode; tone: string }) {
  return (
    <Card className="flex min-w-0 flex-col gap-1 p-3.5 sm:p-5">
      <p className="flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap text-slate-500">
        <span className={clsx('grid size-6 shrink-0 place-items-center rounded-lg', tone)}>{icon}</span>
        {label}
      </p>
      <p className="tabular truncate text-xl font-extrabold tracking-tight sm:text-2xl">{value}</p>
      <p className="truncate text-sm text-muted">{sub}</p>
    </Card>
  )
}

/** Valor curto para as barras: 170, 1,2 mil. */
function short(cents: number) {
  const reais = Math.round(cents / 100)
  if (reais < 1000) return String(reais)
  return `${(reais / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
}

/** Faturamento do dia em destaque, com a semana em barras logo abaixo. */
function RevenueHero({ today, days }: { today: number; days: { day: string; revenue_cents: number; washes: number }[] }) {
  const max = Math.max(1, ...days.map((x) => x.revenue_cents))
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-brand-900 p-5 text-white shadow-card sm:p-6">
      <p className="text-sm font-semibold whitespace-nowrap text-white/70">Faturamento hoje</p>
      <p className="tabular mt-1 text-4xl font-extrabold tracking-tight whitespace-nowrap sm:text-5xl">{money(today)}</p>
      <div className="mt-6 flex h-28 items-end gap-2 sm:gap-3">
        {days.map((day, i) => {
          const isToday = i === days.length - 1
          const h = Math.max(6, Math.round((day.revenue_cents / max) * 100))
          return (
            <div key={day.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={`${money(day.revenue_cents)} · ${day.washes} lavagens`}>
              <span className={clsx('tabular text-[11px] font-bold whitespace-nowrap', isToday ? 'text-emerald-300' : 'text-white/60')}>
                {day.revenue_cents ? short(day.revenue_cents) : ''}
              </span>
              <div className={clsx('w-full rounded-md', isToday ? 'bg-emerald-400' : 'bg-white/20')} style={{ height: `${h}%` }} />
              <span className={clsx('text-xs font-semibold whitespace-nowrap', isToday ? 'text-white' : 'text-white/50')}>
                {isToday ? 'hoje' : new Date(day.day + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Primeira tela do dono: números do dia e o que precisa de ação agora. */
export function TodayPage() {
  const { data: me } = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const dash = useQuery({ queryKey: keys.dashboard, queryFn: () => unwrap(api.GET('/api/dashboard')), refetchInterval: 30_000 })
  const cancels = useQuery({ queryKey: ['cancel-requests'], queryFn: () => unwrap(api.GET('/api/cancel-requests')), refetchInterval: 30_000 })
  const receivables = useQuery({
    queryKey: ['orders', 'receivable'],
    queryFn: () => unwrap(api.GET('/api/orders', { params: { query: { payment_status: 'receivable', limit: 20 } } })),
  })
  const extraActions = useDailyActionCount()
  const [actionsOpen, setActionsOpen] = useState(() => localStorage.getItem('wf.today.actions') !== 'closed')
  const toggleActions = () =>
    setActionsOpen((open) => {
      localStorage.setItem('wf.today.actions', open ? 'closed' : 'open')
      return !open
    })
  const board = useQuery({ queryKey: keys.board, queryFn: () => unwrap(api.GET('/api/orders/board')), refetchInterval: 30_000 })
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) =>
      unwrap(api.POST('/api/cancel-requests/{request_id}/decide', { params: { path: { request_id: id } }, body: { approve } })),
    onSuccess: (_d, v) => {
      toast.success(v.approve ? 'Cancelamento aprovado.' : 'Pedido recusado. A OS continua.')
      qc.invalidateQueries({ queryKey: ['cancel-requests'] })
      qc.invalidateQueries({ queryKey: keys.dashboard })
      qc.invalidateQueries({ queryKey: keys.board })
    },
    onError: (e) => toast.error(e.message),
  })

  if (!dash.data) return <PageLoader />
  const d = dash.data
  const ready = board.data?.ready ?? []
  const yard = d.queued + d.in_progress + d.ready
  const topService = Math.max(1, ...d.services_today.map((x) => x.amount_cents))
  const actionsCount = (cancels.data?.length ?? 0) + (receivables.data?.length ?? 0) + ready.length + extraActions

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-8">
      <div className="mb-5 flex items-baseline justify-between gap-3">
        <h1 className="truncate text-2xl font-extrabold tracking-tight lg:text-3xl">Olá, {me?.name.split(' ')[0]}</h1>
        <p className="shrink-0 text-sm font-semibold whitespace-nowrap text-muted first-letter:uppercase">
          {new Date(d.today + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')}
        </p>
      </div>

      <div className="grid gap-3 sm:gap-4 lg:grid-cols-[1.3fr_1fr]">
        <RevenueHero today={d.revenue_today_cents} days={d.last_7_days} />
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Tile label="Lavagens" value={String(d.washes_today)} sub={yard ? `${yard} no pátio` : 'pátio vazio'} icon={<Sparkles className="size-3.5" />} tone="bg-brand-50 text-brand-600" />
          <Tile label="Ticket médio" value={money(d.average_ticket_cents)} sub="por carro" icon={<Receipt className="size-3.5" />} tone="bg-violet-50 text-violet-600" />
          <Tile label="A receber" value={money(d.receivable_cents)} sub={d.receivable_count === 1 ? '1 OS' : `${d.receivable_count} OS`} icon={<Wallet className="size-3.5" />} tone="bg-orange-50 text-receivable" />
          <Tile label="No mês" value={money(d.revenue_month_cents)} sub="faturamento" icon={<Calendar className="size-3.5" />} tone="bg-green-50 text-done" />
        </div>
      </div>

      <section className="mt-8 min-w-0" aria-label="Ações do dia">
        <button
          onClick={toggleActions}
          aria-expanded={actionsOpen}
          aria-controls="acoes-do-dia"
          className="mb-3 flex h-12 w-full items-center gap-2 rounded-xl text-left"
        >
          <span className="text-sm font-bold tracking-wide text-slate-500 uppercase">
            Ações do dia {actionsCount > 0 && <span className="ml-1 text-brand-600">({actionsCount})</span>}
          </span>
          <span className="ml-auto flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">
            {actionsOpen ? (
              <>
                Recolher <ChevronUp className="size-4" />
              </>
            ) : (
              <>
                Mostrar <ChevronDown className="size-4" />
              </>
            )}
          </span>
        </button>
        {actionsOpen && (
            <div id="acoes-do-dia" className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
              {actionsCount === 0 && (
                <Card className="flex items-center gap-4 p-5">
                  <CircleCheckBig className="size-8 text-done" />
                  <p className="font-semibold">Tudo em dia por aqui.</p>
                </Card>
              )}
              {cancels.data?.map((c) => (
                <Card key={c.id} className="flex flex-col gap-3 p-5 ring-2 ring-amber-200">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-700">
                      <Ban className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">Pedido de cancelamento · OS {c.order_number}</p>
                      <p className="text-sm text-muted">
                        {c.requested_by} · {timeAgo(c.created_at)} · {money(c.total_cents)}
                      </p>
                    </div>
                    <PlateBadge plate={c.plate} size="sm" />
                  </div>
                  <p className="rounded-xl bg-slate-50 px-4 py-2.5">“{c.reason}”</p>
                  <div className="flex gap-2">
                    <Button variant="danger" className="flex-1" onClick={() => decide.mutate({ id: c.id, approve: true })} loading={decide.isPending}>
                      Aprovar cancelamento
                    </Button>
                    <Button variant="secondary" className="flex-1" onClick={() => decide.mutate({ id: c.id, approve: false })}>
                      Recusar
                    </Button>
                  </div>
                </Card>
              ))}
              <DailyActions />
              {receivables.data?.map((o) => (
                <Link key={o.id} to={`/painel/os/${o.id}`} className="block min-w-0">
                  <Card className="flex items-center gap-4 p-4 transition hover:ring-orange-200">
                    <span className="grid size-10 place-items-center rounded-xl bg-orange-50 text-receivable">
                      <HandCoins className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{o.customer_name}</p>
                      <p className="truncate text-sm text-muted">
                        A receber {o.delivered_at ? timeAgo(o.delivered_at).replace(/^ontem$/, 'desde ontem') : ''}
                      </p>
                    </div>
                    <span className="tabular shrink-0 text-lg font-extrabold whitespace-nowrap text-receivable">{money(o.total_cents)}</span>
                  </Card>
                </Link>
              ))}
              {ready.map((o) => (
                <Link key={o.id} to={`/painel/os/${o.id}`} className="block min-w-0">
                  <Card className="flex items-center gap-4 p-4">
                    <span className="grid size-10 place-items-center rounded-xl bg-cyan-50 text-ready">
                      <Car className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{o.customer_name}</p>
                      <p className="flex items-center gap-1 text-sm whitespace-nowrap text-muted">
                        <Clock3 className="size-3.5 shrink-0" /> Pronto {o.ready_at ? timeAgo(o.ready_at) : ''}
                      </p>
                    </div>
                    <span className="shrink-0">
                      <PlateBadge plate={o.plate} size="sm" />
                    </span>
                  </Card>
                </Link>
              ))}
            </div>
        )}
      </section>
      <section className="mt-8 min-w-0" aria-label="Serviços de hoje">
        <SectionTitle>Serviços de hoje</SectionTitle>
        <Card className="divide-y divide-line">
          {d.services_today.length === 0 && <p className="p-5 text-muted">Nenhum serviço hoje ainda.</p>}
          {[...d.services_today].sort((a, b) => b.amount_cents - a.amount_cents).map((s) => (
            <div key={s.name} className="px-4 py-3 sm:px-5">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate font-semibold whitespace-nowrap">{s.name}</span>
                <span className="tabular shrink-0 text-sm font-semibold text-muted">{s.count}×</span>
                <span className="tabular shrink-0 font-bold whitespace-nowrap">{money(s.amount_cents)}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.max(4, Math.round((s.amount_cents / topService) * 100))}%` }} />
              </div>
            </div>
          ))}
        </Card>
      </section>
    </div>
  )
}

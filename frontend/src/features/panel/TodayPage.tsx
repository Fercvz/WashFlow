import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Ban, Car, ChevronDown, ChevronUp, CircleCheckBig, Clock3, HandCoins, Receipt, Sparkles, TrendingUp, Wallet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, unwrap } from '@/api/client'
import { useMe } from '@/features/auth/useMe'
import { DailyActions, useDailyActionCount } from '@/features/insights/DailyActions'
import { keys } from '@/features/orders/api'
import { money, PAYMENT_LABELS, timeAgo } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Card, PageLoader, PlateBadge, SectionTitle } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'

function Kpi({ label, value, sub, icon, tone }: { label: string; value: string; sub?: string; icon: ReactNode; tone: string }) {
  return (
    <Card className="flex min-w-0 flex-col gap-2 p-4 sm:gap-3 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-500 sm:text-base">{label}</p>
        <span className={clsx('grid size-9 shrink-0 place-items-center rounded-xl sm:size-10', tone)}>{icon}</span>
      </div>
      <p className="tabular truncate text-2xl font-extrabold tracking-tight sm:text-3xl">{value}</p>
      {sub && <p className="text-sm text-muted">{sub}</p>}
    </Card>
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
  const maxDay = Math.max(1, ...d.last_7_days.map((x) => x.revenue_cents))
  const ready = board.data?.ready ?? []
  const actionsCount = (cancels.data?.length ?? 0) + (receivables.data?.length ?? 0) + ready.length + extraActions

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Olá, {me?.name.split(' ')[0]}</h1>
        <p className="pb-1 font-medium text-muted first-letter:uppercase">
          {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Faturamento hoje" value={money(d.revenue_today_cents)} sub={`${money(d.revenue_month_cents)} no mês`} icon={<TrendingUp className="size-5" />} tone="bg-emerald-50 text-ready" />
        <Kpi label="Lavagens hoje" value={String(d.washes_today)} sub={`${d.in_progress} em andamento · ${d.ready} prontas`} icon={<Sparkles className="size-5" />} tone="bg-brand-50 text-brand-600" />
        <Kpi label="Ticket médio" value={money(d.average_ticket_cents)} sub="por carro pago hoje" icon={<Receipt className="size-5" />} tone="bg-violet-50 text-violet-600" />
        <Kpi label="A receber" value={money(d.receivable_cents)} sub={`${d.receivable_count} OS`} icon={<Wallet className="size-5" />} tone="bg-orange-50 text-receivable" />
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
            <div id="acoes-do-dia" className="grid items-start gap-3 lg:grid-cols-2">
              {actionsCount === 0 && (
                <Card className="flex items-center gap-4 p-5">
                  <CircleCheckBig className="size-8 text-ready" />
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
                <Link key={o.id} to={`/painel/os/${o.id}`}>
                  <Card className="flex items-center gap-4 p-4 transition hover:ring-orange-200">
                    <span className="grid size-10 place-items-center rounded-xl bg-orange-50 text-receivable">
                      <HandCoins className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">Receber de {o.customer_name}</p>
                      <p className="text-sm text-muted">
                        OS {o.number} · retirado {o.delivered_at ? timeAgo(o.delivered_at) : ''}
                      </p>
                    </div>
                    <span className="tabular text-lg font-extrabold text-receivable">{money(o.total_cents)}</span>
                  </Card>
                </Link>
              ))}
              {ready.map((o) => (
                <Link key={o.id} to={`/painel/os/${o.id}`}>
                  <Card className="flex items-center gap-4 p-4">
                    <span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-ready">
                      <Car className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">Pronto, aguardando {o.customer_name.split(' ')[0]}</p>
                      <p className="flex items-center gap-1 text-sm text-muted">
                        <Clock3 className="size-3.5" /> pronto {o.ready_at ? timeAgo(o.ready_at) : ''}
                      </p>
                    </div>
                    <PlateBadge plate={o.plate} size="sm" />
                  </Card>
                </Link>
              ))}
            </div>
        )}
      </section>
      <section className="mt-8 rounded-3xl bg-white/60 p-4 ring-1 ring-line sm:p-6" aria-label="Hoje e últimos 7 dias">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-extrabold tracking-tight">Hoje e últimos 7 dias</h2>
          <p className="text-sm font-medium text-muted">O movimento da semana e o detalhe de hoje</p>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="min-w-0 lg:col-span-2">
            <SectionTitle>Últimos 7 dias</SectionTitle>
            <Card className="p-5">
              <div className="flex h-52 items-end gap-1.5 sm:gap-3">
                {d.last_7_days.map((day, i) => {
                  const today = i === d.last_7_days.length - 1
                  const h = Math.max(4, Math.round((day.revenue_cents / maxDay) * 100))
                  return (
                    <div key={day.day} className="group flex h-full flex-1 flex-col items-center justify-end gap-2" title={`${money(day.revenue_cents)} · ${day.washes} lavagens`}>
                      <span className={clsx('tabular flex flex-col items-center text-[10px] leading-tight font-bold sm:text-xs', today ? 'text-brand-700' : 'text-slate-600')}>
                        <span>R$</span>
                        <span>{money(day.revenue_cents).replace(/^R\$\s?/, '')}</span>
                      </span>
                      <div className={clsx('w-full rounded-t-lg transition-all', today ? 'bg-brand-600' : 'bg-brand-200')} style={{ height: `${h}%` }} />
                      <span className={clsx('text-xs font-semibold', today ? 'text-brand-700' : 'text-slate-400')}>
                        {new Date(day.day + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
                      </span>
                    </div>
                  )
                })}
              </div>
            </Card>
          </div>
          <div className="min-w-0">
            <SectionTitle>Serviços feitos hoje</SectionTitle>
            <Card className="divide-y divide-line">
              {d.services_today.length === 0 && <p className="p-5 text-muted">Nenhum serviço hoje ainda.</p>}
              {d.services_today.map((s) => (
                <div key={s.name} className="flex items-center gap-3 px-5 py-3.5">
                  <span className="min-w-0 flex-1 font-semibold">{s.name}</span>
                  <span className="text-muted">{s.count}×</span>
                  <span className="tabular w-28 text-right font-bold">{money(s.amount_cents)}</span>
                </div>
              ))}
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <div>
              <SectionTitle>Carros por tipo hoje</SectionTitle>
              <Card className="flex flex-wrap gap-2 p-4">
                {d.vehicle_types_today.length === 0 && <p className="p-1 text-muted">Nenhum carro hoje ainda.</p>}
                {d.vehicle_types_today.map((t) => (
                  <span key={t.name} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-line">
                    <Car className="size-4 text-slate-500" />
                    <span className="font-semibold">{t.name}</span>
                    <span className="tabular rounded-full bg-brand-600 px-2 text-sm font-bold text-white">{t.count}</span>
                  </span>
                ))}
              </Card>
            </div>
            <div>
              <SectionTitle>Hoje por forma de pagamento</SectionTitle>
              <Card className="divide-y divide-line">
                {d.by_method_today.length === 0 && <p className="p-5 text-muted">Nenhum pagamento registrado hoje.</p>}
                {d.by_method_today.map((m) => (
                  <div key={m.method} className="flex items-center justify-between px-5 py-3.5">
                    <span className="font-semibold">{PAYMENT_LABELS[m.method] ?? m.method}</span>
                    <span className="text-muted">{m.count}×</span>
                    <span className="tabular font-bold">{money(m.amount_cents)}</span>
                  </div>
                ))}
              </Card>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

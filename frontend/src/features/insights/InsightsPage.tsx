import clsx from 'clsx'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { money } from '@/lib/format'
import { Card, PageLoader, SectionTitle } from '@/shared/ui/primitives'
import { ClubIcon } from '@/features/recurring/ClubIcons'
import { delta, HEAT_STEPS, heatStep, presetRange, useInsights, type Insights, type Preset } from './api'

/** Indicadores do dono: faturamento, clube, clientes e operação do período. */
export function InsightsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-8">
      <NumbersTab />
    </div>
  )
}

const PRESETS: { key: Preset; label: string }[] = [
  { key: '7d', label: '7 dias' },
  { key: '30d', label: '30 dias' },
  { key: 'month', label: 'Este mês' },
  { key: 'last-month', label: 'Mês passado' },
]

const fmtDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

function NumbersTab() {
  const [preset, setPreset] = useState<Preset | 'custom'>('30d')
  const [range, setRange] = useState<[string, string]>(() => presetRange('30d'))
  const q = useInsights(range[0], range[1])
  const pick = (p: Preset) => {
    setPreset(p)
    setRange(presetRange(p))
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid w-full grid-cols-4 gap-1.5 sm:flex sm:w-auto sm:gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            onClick={() => pick(p.key)}
            className={clsx('h-11 min-w-0 rounded-full px-1 text-sm leading-tight font-semibold sm:px-4 sm:text-base', preset === p.key ? 'bg-ink text-white' : 'bg-white text-slate-600 ring-1 ring-line')}
          >
            {p.label}
          </button>
        ))}
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
        <label className="flex flex-col text-xs font-semibold text-slate-500">
          De
          <input
            type="date"
            value={range[0]}
            max={range[1]}
            onChange={(e) => e.target.value && (setPreset('custom'), setRange([e.target.value, range[1]]))}
            className="h-11 w-full min-w-0 rounded-xl bg-white px-3 text-base text-ink ring-1 ring-line"
          />
        </label>
        <label className="flex flex-col text-xs font-semibold text-slate-500">
          Até
          <input
            type="date"
            value={range[1]}
            min={range[0]}
            onChange={(e) => e.target.value && (setPreset('custom'), setRange([range[0], e.target.value]))}
            className="h-11 w-full min-w-0 rounded-xl bg-white px-3 text-base text-ink ring-1 ring-line"
          />
        </label>
        </div>
      </div>
      {q.isError && <Card className="p-5 text-red-700">{(q.error as Error).message}</Card>}
      {q.isLoading || !q.data ? !q.isError && <PageLoader /> : <Report data={q.data} />}
    </div>
  )
}

function Delta({ cur, prev, inverse = false }: { cur: number; prev: number; inverse?: boolean }) {
  const d = delta(cur, prev)
  if (d === null) return <span className="text-sm text-muted">sem comparação</span>
  if (d === 0) return <span className="text-sm text-muted">igual</span>
  const good = inverse ? d < 0 : d > 0
  const Icon = d > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={clsx('inline-flex items-center gap-0.5 text-sm font-semibold', good ? 'text-emerald-700' : 'text-red-700')}>
      <Icon className="size-4" />
      {d > 0 ? '+' : ''}
      {d}%
    </span>
  )
}

function Tile({ label, value, cur, prev, prevText, inverse }: { label: string; value: string; cur: number; prev: number; prevText: string; inverse?: boolean }) {
  return (
    <Card className="flex min-w-0 flex-col gap-1 p-3 sm:p-5">
      <p className="truncate text-sm font-semibold text-slate-500">{label}</p>
      <p className="tabular truncate text-xl font-extrabold tracking-tight sm:text-3xl" title={value}>
        {value}
      </p>
      <p className="flex flex-wrap items-center gap-x-2">
        <Delta cur={cur} prev={prev} inverse={inverse} />
        <span className="hidden text-xs text-muted sm:inline">antes: {prevText}</span>
      </p>
    </Card>
  )
}

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v}%`)
const num = (v: number | null | undefined, unit = '') => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}${unit}`)

function Report({ data }: { data: Insights }) {
  const c = data.current
  const p = data.previous
  return (
    <>
      <p className="-mt-3 text-sm text-muted">
        {fmtDay(data.start)} a {fmtDay(data.end)} · comparado com {fmtDay(data.previous_start)} a {fmtDay(data.previous_end)}
      </p>
      <Revenue c={c} p={p} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
        <Tile label="Lavagens" value={String(c.washes)} cur={c.washes} prev={p.washes} prevText={String(p.washes)} />
        <Tile label="Ticket médio" value={money(c.average_ticket_cents)} cur={c.average_ticket_cents} prev={p.average_ticket_cents} prevText={money(p.average_ticket_cents)} />
        <Tile label="Clientes novos" value={String(c.new_customers)} cur={c.new_customers} prev={p.new_customers} prevText={String(p.new_customers)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <SectionTitle action={<Link to="/painel/clube" className="text-sm font-semibold text-brand-700">Abrir o Clube</Link>}>Clube</SectionTitle>
          <Card className="flex flex-col gap-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Big icon={<ClubIcon kind="subscription" />} label="Assinantes" value={String(data.active_subscriptions)} />
              <Big icon={<ClubIcon kind="package" />} label="Recebido do clube" value={money(c.recurring_revenue_cents)} />
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center">
              <Mini label="Assinatura" value={c.subscription_washes} />
              <Mini label="Pacote" value={c.package_washes} />
              <Mini label="Grátis" value={c.loyalty_rewards} />
            </div>
            <Row label="Campanhas: enviadas → voltaram" value={`${c.campaign_messages} → ${c.campaign_returns}`} />
          </Card>
        </div>
        <div>
          <SectionTitle>Clientes</SectionTitle>
          <Card className="flex flex-col gap-4 p-5">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-medium">Voltaram em até 60 dias</p>
                <p className="tabular text-xl font-extrabold">{pct(c.return_rate_pct)}</p>
              </div>
              <div className="mt-2 h-2.5 rounded-full bg-slate-100">
                <div className="h-2.5 rounded-full bg-brand-500" style={{ width: `${Math.min(100, c.return_rate_pct ?? 0)}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted">antes: {pct(p.return_rate_pct)}</p>
            </div>
            <Row label="Novos × recorrentes" value={`${c.new_customers} × ${c.returning_customers}`} />
            <Row label="Intervalo médio entre visitas" value={num(c.average_interval_days, ' dias')} />
            <div className="flex items-center justify-between gap-3 rounded-xl bg-orange-50 p-3 ring-1 ring-orange-200">
              <div>
                <p className="font-semibold text-orange-900">{data.inactive_customers} sem vir há +60 dias</p>
              </div>
              <Link to="/painel/clube?aba=campanhas&inativos=60" className="flex h-11 shrink-0 items-center rounded-xl bg-receivable px-4 font-semibold text-white">
                Chamar de volta
              </Link>
            </div>
          </Card>
        </div>
      </div>

      <div>
        <SectionTitle>Operação</SectionTitle>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Small label="Tempo até ficar pronto" value={num(c.average_service_minutes, ' min')} hint={`antes: ${num(p.average_service_minutes, ' min')}`} />
          <Small label="Agendamentos (faltas)" value={`${c.appointments} (${c.no_shows})`} hint={`antes: ${p.appointments} (${p.no_shows})`} />
          <Small label="Extras aprovados" value={money(c.extras_cents)} hint={`${c.extras_count} ${c.extras_count === 1 ? 'serviço' : 'serviços'}`} />
          <Small label="Descontos dados" value={money(c.discounts_cents)} hint={`antes: ${money(p.discounts_cents)}`} />
        </div>
      </div>

      <div>
        <SectionTitle>Movimento por dia e hora</SectionTitle>
        <Heatmap grid={data.heatmap} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <RankList
          title="Serviços mais feitos"
          empty="Nenhum serviço no período."
          rows={data.top_services.map((s) => ({ key: s.service_id, label: s.name, value: s.count, text: `${s.count}× · ${money(s.amount_cents)}` }))}
        />
        <RankList
          title="Faturamento por tipo de veículo"
          empty="Nenhum pagamento no período."
          rows={data.by_vehicle_type.map((t) => ({ key: t.name, label: t.name, value: t.amount_cents, text: money(t.amount_cents) }))}
        />
        <RankList
          title="Clientes mais fiéis"
          empty="Nenhum cliente no período."
          rows={data.top_customers.map((t) => ({
            key: t.customer_id,
            label: t.name,
            value: t.washes,
            text: `${t.washes} ${t.washes === 1 ? 'lavagem' : 'lavagens'}`,
            to: `/painel/clientes/${t.customer_id}`,
          }))}
        />
      </div>
    </>
  )
}

/** Faturamento em destaque, com a parte das lavagens e a do clube numa barra só. */
function Revenue({ c, p }: { c: Insights['current']; p: Insights['previous'] }) {
  const total = Math.max(1, c.revenue_cents)
  const parts = [
    { key: 'Lavagens', cents: c.order_revenue_cents, color: 'bg-brand-600' },
    { key: 'Clube', cents: c.recurring_revenue_cents, color: 'bg-violet-500' },
  ]
  return (
    <Card className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-500">Faturamento</p>
          <p className="tabular text-4xl font-extrabold tracking-tight sm:text-5xl">{money(c.revenue_cents)}</p>
        </div>
        <p className="flex items-center gap-2">
          <Delta cur={c.revenue_cents} prev={p.revenue_cents} />
          <span className="text-sm text-muted">antes: {money(p.revenue_cents)}</span>
        </p>
      </div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-slate-100">
        {parts.map((x) =>
          x.cents > 0 ? <div key={x.key} title={`${x.key}: ${money(x.cents)}`} className={clsx('h-3 first:rounded-l-full last:rounded-r-full', x.color)} style={{ width: `${(x.cents / total) * 100}%` }} /> : null,
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {parts.map((x) => (
          <p key={x.key} className="flex items-center justify-between gap-2 text-[15px]">
            <span className="flex min-w-0 items-center gap-2">
              <span className={clsx('size-3 shrink-0 rounded-sm', x.color)} />
              <span className="truncate text-slate-600">{x.key}</span>
            </span>
            <span className="tabular shrink-0 font-bold">
              {money(x.cents)} <span className="font-normal text-muted">· {Math.round((x.cents * 100) / total)}%</span>
            </span>
          </p>
        ))}
      </div>
    </Card>
  )
}

function Big({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="flex items-center gap-2 text-sm text-slate-500">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <span className="tabular truncate text-2xl font-extrabold">{value}</span>
    </div>
  )
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="tabular text-xl font-extrabold">{value}</p>
      <p className="text-xs text-muted">lavagens {label === 'Grátis' ? 'grátis' : `de ${label.toLowerCase()}`}</p>
    </div>
  )
}

function Small({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card className="flex min-w-0 flex-col gap-1 p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="tabular truncate text-xl font-extrabold">{value}</p>
      <p className="truncate text-xs text-muted">{hint}</p>
    </Card>
  )
}

function Row({ label, value, hint, link }: { label: string; value: string; hint?: string; link?: { to: string; text: string } }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      <div className="text-right">
        <p className="tabular font-bold">{value}</p>
        {link && (
          <Link to={link.to} className="text-sm font-semibold text-brand-700">
            {link.text}
          </Link>
        )}
      </div>
    </div>
  )
}

type RankRow = { key: string; label: string; value: number; text: string; to?: string }

function RankList({ title, rows, empty }: { title: string; rows: RankRow[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div>
      <SectionTitle>{title}</SectionTitle>
      <Card className="flex flex-col gap-3 p-5">
        {rows.length === 0 && <p className="text-muted">{empty}</p>}
        {rows.map((r) => {
          const label = r.to ? (
            <Link to={r.to} className="truncate font-semibold hover:text-brand-700">
              {r.label}
            </Link>
          ) : (
            <span className="truncate font-semibold">{r.label}</span>
          )
          return (
            <div key={r.key} title={`${r.label}: ${r.text}`}>
              <div className="flex items-baseline justify-between gap-2">
                {label}
                <span className="tabular shrink-0 text-sm text-slate-600">{r.text}</span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-slate-100">
                <div className="h-2 rounded-full bg-brand-500" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
              </div>
            </div>
          )
        })}
      </Card>
    </div>
  )
}

const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

function Heatmap({ grid }: { grid: number[][] }) {
  // Só as horas com algum movimento (mais uma de folga em cada ponta).
  const used = grid[0]?.map((_, h) => grid.some((row) => (row[h] ?? 0) > 0)) ?? []
  const first = Math.max(0, used.indexOf(true) - 1)
  const last = used.lastIndexOf(true) === -1 ? -1 : Math.min(23, used.lastIndexOf(true) + 1)
  if (last === -1) return <Card className="p-5 text-muted">Nenhuma lavagem no período.</Card>
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const max = Math.max(...grid.flat())
  return (
    <Card className="overflow-x-auto p-5">
      <table className="border-separate border-spacing-0.5 text-xs">
        <thead>
          <tr>
            <th />
            {hours.map((h) => (
              <th key={h} className="w-9 font-semibold text-slate-500">
                {h}h
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row, d) => (
            <tr key={DAYS[d]}>
              <th className="pr-2 text-left font-semibold text-slate-500">{DAYS[d]}</th>
              {hours.map((h) => {
                const v = row[h] ?? 0
                const step = heatStep(v, max)
                return (
                  <td
                    key={h}
                    title={`${DAYS[d]}, ${h}h: ${v} ${v === 1 ? 'carro' : 'carros'}`}
                    className={clsx('h-8 w-9 rounded-md text-center tabular font-semibold', HEAT_STEPS[step], step >= 3 ? 'text-white' : 'text-slate-600')}
                  >
                    {v || ''}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 flex items-center gap-2 text-xs text-muted">
        Menos
        {HEAT_STEPS.map((s) => (
          <span key={s} className={clsx('size-4 rounded', s)} />
        ))}
        Mais carros entrando
      </p>
    </Card>
  )
}

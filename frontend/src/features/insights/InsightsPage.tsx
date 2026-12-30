import clsx from 'clsx'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  CalendarDays,
  Car,
  ChevronDown,
  ChevronRight,
  CirclePlus,
  Clock,
  HardHat,
  Megaphone,
  Percent,
  PieChart,
  ReceiptText,
  Timer,
  Trophy,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { money } from '@/lib/format'
import { Stat } from '@/shared/ui/Layout'
import { Card, PageLoader, SectionTitle } from '@/shared/ui/primitives'
import { INSIGHTS_TABS } from '@/features/panel/nav'
import { usePageTab } from '@/features/panel/PageTabs'
import { WagesReport } from '@/features/wages/WagesReport'
import { CLUB_ICONS } from '@/features/recurring/ClubIcons'
import { busiestSlot, delta, HEAT_STEPS, heatStep, presetRange, shortTime, useInsights, type Insights, type Preset, type StageRow } from './api'

/** Indicadores do dono: faturamento, clube, clientes e operação do período. */
export function InsightsPage() {
  const [tab] = usePageTab(INSIGHTS_TABS)
  const [preset, setPreset] = useState<Preset | 'custom'>('30d')
  const [range, setRange] = useState<[string, string]>(() => presetRange('30d'))
  // As duas abas usam o mesmo período: trocar de aba não perde a escolha.
  const picker = (compare?: ReactNode) => <PeriodPicker preset={preset} range={range} onChange={(p, r) => (setPreset(p), setRange(r))} compare={compare} />
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-8">
      {tab === 'wages' ? (
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          {picker()}
          <WagesReport start={range[0]} end={range[1]} />
        </div>
      ) : (
        <NumbersTab range={range} picker={picker} />
      )}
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

function NumbersTab({ range, picker }: { range: [string, string]; picker: (compare?: ReactNode) => ReactNode }) {
  const q = useInsights(range[0], range[1])
  return (
    <div className="flex flex-col gap-4">
      {picker(
        q.data && (
          <span className="block text-sm text-muted">
            Comparado com {fmtDay(q.data.previous_start)} a {fmtDay(q.data.previous_end)}
          </span>
        ),
      )}
      {q.isError && <Card className="p-5 text-red-700">{(q.error as Error).message}</Card>}
      {q.isLoading || !q.data ? !q.isError && <PageLoader /> : <Report data={q.data} />}
    </div>
  )
}

function PeriodPicker({ preset, range, onChange, compare }: { preset: Preset | 'custom'; range: [string, string]; onChange: (p: Preset | 'custom', r: [string, string]) => void; compare?: ReactNode }) {
  const [picking, setPicking] = useState(false)
  return (
    <>
      <div className="grid grid-cols-4 gap-2 sm:flex">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            onClick={() => onChange(p.key, presetRange(p.key))}
            className={clsx(
              'h-12 min-w-0 rounded-2xl px-1 text-sm leading-tight font-semibold sm:px-5 sm:text-base',
              preset === p.key ? 'bg-brand-600 text-white shadow-sm' : 'bg-white text-slate-600 ring-1 ring-line',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <Card className="overflow-hidden">
        <button type="button" onClick={() => setPicking(!picking)} aria-expanded={picking} className="flex w-full items-center gap-3 px-4 py-3 text-left">
          <CalendarDays className="size-6 shrink-0 text-brand-600" />
          <span className="min-w-0 flex-1">
            <span className="tabular block font-semibold">
              {fmtFull(range[0])} – {fmtFull(range[1])}
            </span>
            {compare}
          </span>
          <ChevronDown className={clsx('size-5 shrink-0 text-slate-500 transition', picking && 'rotate-180')} />
        </button>
        {picking && (
          <div className="grid grid-cols-2 gap-2 px-4 pb-4">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
              De
              <input
                type="date"
                value={range[0]}
                max={range[1]}
                onChange={(e) => e.target.value && onChange('custom', [e.target.value, range[1]])}
                className="h-12 w-full min-w-0 rounded-xl bg-white px-3 text-base text-ink ring-1 ring-line"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
              Até
              <input
                type="date"
                value={range[1]}
                min={range[0]}
                onChange={(e) => e.target.value && onChange('custom', [range[0], e.target.value])}
                className="h-12 w-full min-w-0 rounded-xl bg-white px-3 text-base text-ink ring-1 ring-line"
              />
            </label>
          </div>
        )}
      </Card>
    </>
  )
}

const fmtFull = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR')

function Delta({ cur, prev, inverse = false, dark = false }: { cur: number; prev: number; inverse?: boolean; dark?: boolean }) {
  const d = delta(cur, prev)
  if (d === null) return <span className={clsx('text-sm', dark ? 'text-slate-400' : 'text-muted')}>Sem comparação</span>
  if (d === 0) return <span className={clsx('text-sm', dark ? 'text-slate-400' : 'text-muted')}>Igual</span>
  const good = inverse ? d < 0 : d > 0
  const Icon = d > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={clsx('inline-flex items-center gap-0.5 text-sm font-semibold', good ? (dark ? 'text-emerald-300' : 'text-emerald-700') : dark ? 'text-red-300' : 'text-red-700')}>
      <Icon className="size-4" />
      {d > 0 ? '+' : ''}
      {d}%
    </span>
  )
}

/** Quadradinho colorido do ícone: a mesma linguagem do resto do app. */
function IconTile({ icon: Icon, tone, size = 'md' }: { icon: LucideIcon; tone: string; size?: 'sm' | 'md' }) {
  return (
    <span className={clsx('grid shrink-0 place-items-center rounded-xl', size === 'sm' ? 'size-9' : 'size-11', tone)}>
      <Icon className={size === 'sm' ? 'size-5' : 'size-6'} />
    </span>
  )
}

const TONE = {
  blue: 'bg-brand-50 text-brand-700',
  violet: 'bg-violet-100 text-violet-700',
  green: 'bg-emerald-50 text-emerald-700',
  orange: 'bg-orange-50 text-orange-600',
  cyan: 'bg-cyan-100 text-cyan-800',
  rose: 'bg-rose-100 text-rose-700',
}


const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v}%`)
const num = (v: number | null | undefined, unit = '') => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}${unit}`)

function Report({ data }: { data: Insights }) {
  const c = data.current
  const p = data.previous
  return (
    <>
      <Revenue c={c} p={p} />
      <TeamCost c={c} />
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat centered icon={Car} tone="brand" label="Lavagens" value={String(c.washes)} note={<Delta cur={c.washes} prev={p.washes} />} />
        <Stat centered icon={ReceiptText} tone="subscription" label="Ticket médio" value={money(c.average_ticket_cents)} note={<Delta cur={c.average_ticket_cents} prev={p.average_ticket_cents} />} />
        <Stat centered icon={UserPlus} tone="done" label="Novos clientes" value={String(c.new_customers)} note={<Delta cur={c.new_customers} prev={p.new_customers} />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <div>
          <SectionTitle
            action={
              <Link to="/painel/clube" className="flex items-center gap-0.5 text-sm font-semibold text-brand-700">
                Abrir Clube <ChevronRight className="size-4" />
              </Link>
            }
          >
            Clube
          </SectionTitle>
          <Card className="divide-y divide-line">
            <div className="grid grid-cols-2 gap-3 p-4">
              <Headline icon={CLUB_ICONS.subscription} tone={TONE.violet} label="Assinantes" value={String(data.active_subscriptions)} />
              <Headline icon={Wallet} tone={TONE.cyan} label="Recebido do clube" value={money(c.recurring_revenue_cents)} />
            </div>
            <div className="p-4">
              <div className="grid grid-cols-3 gap-2">
                <ClubCount kind="subscription" label="Assinatura" value={c.subscription_washes} />
                <ClubCount kind="package" label="Pacote" value={c.package_washes} />
                <ClubCount kind="loyalty" label="Grátis" value={c.loyalty_rewards} />
              </div>
              <p className="mt-2 text-center text-sm text-muted">Lavagens feitas pelo Clube</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 p-4">
              <Megaphone className="size-5 shrink-0 text-slate-500" />
              <span className="font-semibold">Campanhas</span>
              <span className="ml-auto flex shrink-0 items-center gap-1.5 text-sm text-slate-600">
                <span className="tabular text-base font-bold text-ink">{c.campaign_messages}</span> enviadas
                <ArrowRight className="size-4 text-slate-400" />
                <span className="tabular text-base font-bold text-ink">{c.campaign_returns}</span> voltaram
              </span>
            </div>
          </Card>
        </div>
        <div>
          <SectionTitle>Clientes</SectionTitle>
          <Card className="divide-y divide-line">
            <div className="p-4">
              <div className="flex items-center gap-3">
                <IconTile icon={Users} tone={TONE.green} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-tight">Retorno em até 60 dias</p>
                  <p className="text-sm text-muted">Anterior: {pct(p.return_rate_pct)}</p>
                </div>
                <p className="tabular text-2xl font-extrabold text-emerald-700 min-[380px]:text-3xl">{pct(c.return_rate_pct)}</p>
              </div>
              <div className="mt-3 h-2.5 rounded-full bg-slate-100">
                <div className="h-2.5 rounded-full bg-emerald-500" style={{ width: `${Math.min(100, c.return_rate_pct ?? 0)}%` }} />
              </div>
            </div>
            <div className="flex flex-col gap-3 p-4">
              <Row label="Novos clientes" value={String(c.new_customers)} />
              <Row label="Clientes recorrentes" value={String(c.returning_customers)} />
              <Row label="Intervalo médio entre visitas" value={num(c.average_interval_days, ' dias')} />
            </div>
            <div className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="font-semibold">Ausentes há +60 dias</p>
                <p className="tabular text-2xl font-extrabold">{data.inactive_customers}</p>
              </div>
              {data.inactive_customers > 0 ? (
                <Link to="/painel/clube?aba=campanhas&inativos=60" className="flex h-12 shrink-0 items-center rounded-xl bg-receivable px-3 font-semibold text-white">
                  Chamar de volta
                </Link>
              ) : (
                <span className="flex h-12 shrink-0 items-center rounded-xl bg-slate-100 px-3 font-semibold text-slate-400">Chamar de volta</span>
              )}
            </div>
          </Card>
        </div>
      </div>

      <div>
        <SectionTitle>Operação</SectionTitle>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat icon={Timer} tone="brand" label="Lavagem" value={shortTime(c.average_service_minutes)} note={`Anterior: ${shortTime(p.average_service_minutes)}`} />
          <Stat
            icon={CalendarCheck}
            tone="subscription"
            label="Agendamentos"
            value={String(c.appointments)}
            note={`${c.no_shows} ${c.no_shows === 1 ? 'falta' : 'faltas'} · Antes: ${p.appointments} (${p.no_shows})`}
          />
          <Stat icon={CirclePlus} tone="done" label="Extras aprovados" value={money(c.extras_cents)} note={`${c.extras_count} ${c.extras_count === 1 ? 'serviço' : 'serviços'}`} />
          <Stat icon={Percent} tone="money" label="Descontos dados" value={money(c.discounts_cents)} note={`Anterior: ${money(p.discounts_cents)}`} />
        </div>
        <StageMatrix times={data.stage_times} />
      </div>

      <div>
        <SectionTitle>Desempenho</SectionTitle>
        <div className="flex flex-col gap-3">
          <Heatmap grid={data.heatmap} />
          <div className="grid gap-3 lg:grid-cols-3 [&>*]:min-w-0">
            <RankList
              icon={Car}
              title="Serviços mais realizados"
              empty="Nenhum serviço no período."
              rows={data.top_services.slice(0, 5).map((s) => ({ key: s.service_id ?? 'outros', label: s.name, sub: `${s.count} ${s.count === 1 ? 'serviço' : 'serviços'}`, value: s.count, text: money(s.amount_cents) }))}
            />
            <RankList
              icon={PieChart}
              title="Faturamento por veículo"
              empty="Nenhum pagamento no período."
              rows={data.by_vehicle_type.map((t) => ({ key: t.name, label: t.name, value: t.amount_cents, text: money(t.amount_cents) }))}
            />
            <RankList
              icon={Trophy}
              iconClass="text-orange-500"
              title="Clientes mais fiéis"
              empty="Nenhum cliente no período."
              numbered
              rows={data.top_customers.map((t) => ({
                key: t.customer_id,
                label: t.name,
                value: t.washes,
                text: `${t.washes} ${t.washes === 1 ? 'lavagem' : 'lavagens'}`,
                to: `/painel/clientes/${t.customer_id}`,
              }))}
            />
          </div>
        </div>
      </div>
    </>
  )
}

/** Faturamento em destaque num cartão escuro, com a parte das lavagens e a do clube numa barra só. */
function Revenue({ c, p }: { c: Insights['current']; p: Insights['previous'] }) {
  const total = Math.max(1, c.revenue_cents)
  const parts = [
    { key: 'Lavagens', cents: c.order_revenue_cents, color: 'bg-brand-400' },
    { key: 'Clube', cents: c.recurring_revenue_cents, color: 'bg-violet-400' },
  ]
  return (
    <div className="flex flex-col gap-4 rounded-3xl bg-[#0f1a3a] p-5 text-white shadow-sm sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium text-slate-300">Faturamento no período</p>
        <Wallet className="size-6 shrink-0 text-slate-300" />
      </div>
      <div>
        <p className="tabular text-4xl font-extrabold tracking-tight sm:text-5xl">{money(c.revenue_cents)}</p>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-slate-400">
          Período anterior: {money(p.revenue_cents)}
          <Delta cur={c.revenue_cents} prev={p.revenue_cents} dark />
        </p>
      </div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-white/10">
        {parts.map((x) =>
          x.cents > 0 ? <div key={x.key} title={`${x.key}: ${money(x.cents)}`} className={clsx('h-3 first:rounded-l-full last:rounded-r-full', x.color)} style={{ width: `${(x.cents / total) * 100}%` }} /> : null,
        )}
      </div>
      <div className="flex flex-col gap-2">
        {parts.map((x) => (
          <p key={x.key} className="flex items-center gap-2 text-[15px]">
            <span className={clsx('size-3 shrink-0 rounded-full', x.color)} />
            <span className="min-w-0 flex-1 truncate">{x.key}</span>
            <span className="tabular shrink-0 font-bold">{money(x.cents)}</span>
            <span className="tabular w-11 shrink-0 text-right text-sm text-slate-400">{Math.round((x.cents * 100) / total)}%</span>
          </p>
        ))}
      </div>
    </div>
  )
}

/** Quanto custou a equipe e quanto sobra do faturamento depois das diárias. */
function TeamCost({ c }: { c: Insights['current'] }) {
  const left = c.revenue_cents - c.daily_wages_cents
  return (
    <Card>
      <Link to="/painel/numeros?aba=diarias" className="flex items-center gap-3 rounded-2xl p-4 active:bg-slate-50">
        <IconTile icon={HardHat} tone={TONE.orange} />
        <span className="grid min-w-0 flex-1 grid-cols-2 gap-3">
          <span className="min-w-0">
            <span className="block text-sm text-slate-600">Diárias da equipe</span>
            <span className="tabular block text-lg font-extrabold">{money(c.daily_wages_cents)}</span>
          </span>
          <span className="min-w-0">
            <span className="block text-sm text-slate-600">Sobra após diárias</span>
            <span className={clsx('tabular block text-lg font-extrabold', left < 0 ? 'text-red-700' : 'text-emerald-700')}>{money(left)}</span>
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-slate-300" />
      </Link>
    </Card>
  )
}

function Headline({ icon, tone, label, value }: { icon: LucideIcon; tone: string; label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="flex items-center gap-2 text-sm leading-tight text-slate-600">
        <IconTile icon={icon} tone={tone} size="sm" />
        <span className="min-w-0">{label}</span>
      </span>
      <span className="tabular truncate text-xl font-extrabold min-[380px]:text-2xl" title={value}>
        {value}
      </span>
    </div>
  )
}

function ClubCount({ kind, label, value }: { kind: keyof typeof CLUB_ICONS; label: string; value: number }) {
  const tone = kind === 'subscription' ? TONE.violet : kind === 'package' ? TONE.cyan : TONE.rose
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl bg-slate-50 py-3">
      <IconTile icon={CLUB_ICONS[kind]} tone={tone} size="sm" />
      <p className="tabular text-2xl font-extrabold">{value}</p>
      <p className="text-sm text-slate-600">{label}</p>
    </div>
  )
}


function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-slate-600">{label}</p>
      <p className="tabular shrink-0 font-bold">{value}</p>
    </div>
  )
}

const STAGES = [
  { key: 'queue', label: 'Na fila', dot: 'bg-slate-400' },
  { key: 'washing', label: 'Lavando', dot: 'bg-brand-500' },
  { key: 'waiting', label: 'Pronto', dot: 'bg-ready' },
] as const

/** Tempo médio por tipo de veículo (linhas) em cada etapa (colunas), da entrada até a retirada. */
function StageMatrix({ times }: { times: Insights['stage_times'] }) {
  const cells = (r: StageRow, strong?: boolean) => (
    <>
      {STAGES.map((s) => (
        <td key={s.key} className={clsx('tabular px-0.5 py-3 text-center whitespace-nowrap', r[s.key] === null ? 'text-slate-300' : strong ? 'font-bold' : 'text-slate-700')}>
          {shortTime(r[s.key])}
        </td>
      ))}
      <td className={clsx('tabular rounded-r-lg py-3 pr-1 pl-0.5 text-right whitespace-nowrap', r.total === null ? 'text-slate-300' : 'font-extrabold')}>{shortTime(r.total)}</td>
    </>
  )
  const name = (r: StageRow) => (
    <th scope="row" className="py-3 pr-1 text-left leading-tight font-semibold break-words">
      {r.name}
      <span className="block text-xs font-normal text-muted">
        {r.cars} {r.cars === 1 ? 'veículo' : 'veículos'}
      </span>
    </th>
  )
  return (
    <Card className="mt-3 p-4">
      <p className="flex items-center gap-2 text-lg font-bold">
        <Timer className="size-5 shrink-0 text-brand-600" />
        Tempo médio por veículo
      </p>
      <table className="mt-2 w-full table-fixed text-sm sm:text-base">
        <thead>
          <tr className="text-xs text-slate-500 sm:text-sm">
            <th className="w-[32%]">
              <span className="sr-only">Veículo</span>
            </th>
            {STAGES.map((s) => (
              <th key={s.key} scope="col" className="px-0.5 pb-1 font-semibold">
                <span className={clsx('mx-auto mb-1 block size-2 rounded-full', s.dot)} />
                {s.label}
              </th>
            ))}
            <th scope="col" className="pr-1 pb-1 text-right align-bottom font-semibold">
              Total
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-t border-line">
          {times.rows.map((r) => (
            <tr key={r.name}>
              {name(r)}
              {cells(r)}
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-slate-300">
          <tr>
            {name(times.overall)}
            {cells(times.overall, true)}
          </tr>
        </tfoot>
      </table>
      <p className="mt-2 text-sm text-muted">
        Só veículos já retirados.
        {times.left_out > 0 &&
          ` ${times.left_out} ${times.left_out === 1 ? 'ficou' : 'ficaram'} fora da média: sem passar por fila e lavagem, ou com mais de 10h no total.`}
      </p>
    </Card>
  )
}

type RankRow = { key: string; label: string; sub?: string; value: number; text: string; to?: string }

function RankList({ icon: Icon, iconClass, title, rows, empty, numbered }: { icon: LucideIcon; iconClass?: string; title: string; rows: RankRow[]; empty: string; numbered?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <Card className="flex flex-col gap-4 p-4">
      <p className="flex items-center gap-2 text-lg font-bold">
        <Icon className={clsx('size-5 shrink-0', iconClass ?? 'text-brand-600')} />
        {title}
      </p>
      {rows.length === 0 && <p className="text-muted">{empty}</p>}
      {rows.map((r, i) => {
        const label = r.to ? (
          <Link to={r.to} className="min-w-0 truncate font-semibold hover:text-brand-700">
            {r.label}
          </Link>
        ) : (
          <span className="min-w-0 leading-snug font-semibold break-words">{r.label}</span>
        )
        return (
          <div key={r.key} title={`${r.label}: ${r.text}`}>
            <div className="flex items-center gap-2">
              {numbered && <span className="tabular w-6 shrink-0 font-bold text-brand-600">{String(i + 1).padStart(2, '0')}</span>}
              <div className="flex min-w-0 flex-1 flex-col">
                {label}
                {r.sub && <span className="text-sm text-muted">{r.sub}</span>}
              </div>
              <span className="tabular shrink-0 text-slate-700">{r.text}</span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-brand-600" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
            </div>
          </div>
        )
      })}
    </Card>
  )
}

const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

function Heatmap({ grid }: { grid: number[][] }) {
  // Só as horas com algum movimento (mais uma de folga em cada ponta).
  const used = grid[0]?.map((_, h) => grid.some((row) => (row[h] ?? 0) > 0)) ?? []
  const first = Math.max(0, used.indexOf(true) - 1)
  const last = used.lastIndexOf(true) === -1 ? -1 : Math.min(23, used.lastIndexOf(true) + 1)
  const title = (
    <p className="flex items-center gap-2 text-lg font-bold">
      <Clock className="size-5 shrink-0 text-brand-600" />
      Movimento por dia e hora
    </p>
  )
  if (last === -1)
    return (
      <Card className="flex flex-col gap-3 p-4">
        {title}
        <p className="text-muted">Nenhuma lavagem no período.</p>
      </Card>
    )
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const max = Math.max(...grid.flat())
  const peak = busiestSlot(grid)
  return (
    <Card className="flex flex-col gap-4 p-4">
      {title}
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th className="w-10" />
              {hours.map((h) => (
                <th key={h} className="min-w-8 font-semibold text-slate-500">
                  {h}h
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, d) => (
              <tr key={DAYS[d]}>
                <th className="pr-1 text-left font-semibold text-slate-500">{DAYS[d]}</th>
                {hours.map((h) => {
                  const v = row[h] ?? 0
                  const step = heatStep(v, max)
                  return (
                    <td
                      key={h}
                      title={`${DAYS[d]}, ${h}h: ${v} ${v === 1 ? 'carro' : 'carros'}`}
                      className={clsx('h-7 min-w-8 rounded-md text-center tabular font-semibold', step === 0 ? 'bg-slate-100' : HEAT_STEPS[step], step >= 3 ? 'text-white' : 'text-slate-600')}
                    >
                      {v || ''}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex items-center justify-center gap-1.5 text-sm text-muted">
        Menos
        {HEAT_STEPS.map((s, i) => (
          <span key={s} className={clsx('size-4 rounded-full', i === 0 ? 'bg-slate-100' : s)} />
        ))}
        Mais
      </p>
      {peak && (
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <span className="text-slate-600">Maior movimento</span>
          <span className="font-bold">{peak}</span>
        </div>
      )}
    </Card>
  )
}

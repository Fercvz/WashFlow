import { CalendarDays, CalendarRange, Check, ChevronRight, Sun, UserRound, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { firstName, money } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { IconTile, List, ListRow } from '@/shared/ui/Layout'
import { Badge, Card, PageLoader, SectionTitle } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'
import { PRESENCE_LABELS, useWageActions, useWagesReport, type Wage, type WagesReport as Report } from './api'
import { byDay, daysText } from './wages'
import { PaidBadge } from './WagesPage'

/** Indicadores → Diárias: quanto custou a equipe, quanto falta pagar e o histórico de cada um. */
export function WagesReport({ start, end }: { start: string; end: string }) {
  const [person, setPerson] = useState('')
  const q = useWagesReport(start, end, person)
  if (q.isError) return <Card className="p-5 text-red-700">{q.error.message}</Card>
  if (!q.data) return <PageLoader />
  const data = q.data
  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-slate-700">Funcionário</span>
        <select value={person} onChange={(e) => setPerson(e.target.value)} className="h-14 w-full rounded-2xl bg-white px-4 text-base font-semibold ring-1 ring-line">
          <option value="">Todos</option>
          {data.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>

      {/* Uma linha para cada: valores grandes cabem inteiros em qualquer celular. */}
      <Card className="divide-y divide-line">
        <Total icon={Sun} label="Hoje" cents={data.today_cents} />
        <Total icon={CalendarRange} label="Esta semana" cents={data.week_cents} />
        <Total icon={CalendarDays} label="Este mês" cents={data.month_cents} />
      </Card>

      {data.due.length > 0 && <Due due={data.due} />}

      <div>
        <SectionTitle>No período escolhido</SectionTitle>
        <Card className="divide-y divide-line">
          <div className="p-4">
            <p className="text-slate-600">Gasto com diárias</p>
            <p className="tabular text-3xl font-extrabold tracking-tight">{money(data.total_cents)}</p>
            <p className="mt-1 text-sm text-muted">
              {money(data.paid_cents)} pagos · {money(data.total_cents - data.paid_cents)} a pagar
            </p>
          </div>
          {data.people.map((p) => (
            <ListRow
              key={p.employee_id}
              onClick={person ? undefined : () => setPerson(p.employee_id)}
              leading={<IconTile icon={UserRound} size="sm" />}
              title={p.name}
              subtitle={<span className="whitespace-normal">{daysText(p)}</span>}
              trailing={<span className="tabular font-bold">{money(p.total_cents)}</span>}
            />
          ))}
        </Card>
      </div>

      <div>
        <SectionTitle
          action={
            <Link to="/painel/equipe" className="flex items-center gap-0.5 text-sm font-semibold text-brand-700">
              Lançar diárias <ChevronRight className="size-4" />
            </Link>
          }
        >
          Dia a dia
        </SectionTitle>
        <History wages={data.wages} />
      </div>
    </>
  )
}

function Total({ icon, label, cents }: { icon: LucideIcon; label: string; cents: number }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <IconTile icon={icon} size="sm" />
      <span className="flex-1 font-semibold">{label}</span>
      <span className="tabular text-xl font-extrabold">{money(cents)}</span>
    </div>
  )
}

/** Tudo o que está em aberto, de qualquer data: um toque marca o acerto da pessoa. */
function Due({ due }: { due: Report['due'] }) {
  const { settle } = useWageActions()
  const toast = useToast()
  const onError = (e: Error) => toast.error(e.message)
  const pay = (d: Report['due'][number]) =>
    settle.mutate(
      { ids: d.ids, paid: true },
      { onSuccess: () => toast.success(`${firstName(d.name)}: ${money(d.amount_cents)} pago.`, () => settle.mutate({ ids: d.ids, paid: false }, { onError })), onError },
    )
  return (
    <div>
      <SectionTitle>Falta pagar</SectionTitle>
      <Card className="divide-y divide-line ring-2 ring-orange-200">
        <div className="flex items-center justify-between gap-3 p-4">
          <span className="text-slate-600">Total em aberto</span>
          <span className="tabular text-2xl font-extrabold text-orange-700">{money(due.reduce((sum, d) => sum + d.amount_cents, 0))}</span>
        </div>
        {due.map((d) => (
          <div key={d.employee_id} className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{d.name}</span>
              <span className="tabular block text-sm text-muted">
                {money(d.amount_cents)} · {d.ids.length} {d.ids.length === 1 ? 'diária' : 'diárias'}
              </span>
            </span>
            <Button variant="success" className="h-14" icon={<Check className="size-5" />} onClick={() => pay(d)} disabled={settle.isPending} aria-label={`Marcar ${d.name} como pago`}>
              Já paguei
            </Button>
          </div>
        ))}
      </Card>
    </div>
  )
}

function History({ wages }: { wages: Wage[] }) {
  if (!wages.length) return <Card className="p-5 text-muted">Nenhuma diária lançada no período.</Card>
  return (
    <div className="flex flex-col gap-3">
      {byDay(wages).map((g) => (
        <List key={g.day}>
          <div className="flex items-center justify-between gap-3 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-600 sm:px-5">
            <span className="first-letter:uppercase">
              {new Date(g.day + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}
            </span>
            <span className="tabular font-bold text-ink">{money(g.total)}</span>
          </div>
          {g.wages.map((w) => (
            <div key={w.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
              <span className="min-w-0 flex-1">
                <span className="block font-bold break-words">{w.employee_name}</span>
                <span className="block text-sm text-muted">{PRESENCE_LABELS[w.presence]}</span>
                {w.extra_cents !== 0 && (
                  <span className="block text-sm break-words text-slate-600">
                    Diária {money(w.amount_cents)} {w.extra_cents > 0 ? '+' : '−'} {money(Math.abs(w.extra_cents))}
                    {w.extra_note && ` (${w.extra_note})`}
                  </span>
                )}
              </span>
              {w.total_cents > 0 ? (
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="tabular font-bold">{money(w.total_cents)}</span>
                  <PaidBadge paid={w.paid} />
                </span>
              ) : (
                w.presence !== 'absent' && <Badge>Sem valor</Badge>
              )}
            </div>
          ))}
        </List>
      ))}
    </div>
  )
}
